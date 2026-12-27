import { expect, test, type Page } from '@playwright/test';
import { mockApis, LYRICS, SONGS } from './mocks.mjs';

const line = (p: Page) => p.locator('.row.on');
const btn = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });

/** Різниця між позицією «Spotify» і часом, який показує застосунок. */
async function open(p: Page, o: Parameters<typeof mockApis>[1] & { position?: number; settings?: object; song?: unknown; mode?: string } = {}) {
  const api = await mockApis(p, o);
  if (o.position !== undefined) api.state.position = o.position;
  if (o.song) (api.state as { song: unknown }).song = o.song;
  if (o.mode) api.state.mode = o.mode;
  await p.addInitScript((s) => {
    if (s && !localStorage.getItem('spivnyk.settings')) localStorage.setItem('spivnyk.settings', JSON.stringify(s));
  }, o.settings ?? null);
  const errors: string[] = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('./');
  return { api, errors };
}

test.describe('Spotify', () => {
  test('рядки йдуть за часом, перемотка, пауза і зміна пісні', async ({ page, browserName }) => {
    const { api, errors } = await open(page, { position: 18.5 });
    await expect(line(page)).toHaveText('Ми малюємо море на стінах', { timeout: 8000 });
    // Чекаємо в самій сторінці, щокадру: опитування ззовні додає до часу свої паузи.
    await page.waitForFunction(() => document.querySelector('.row.on')?.textContent === 'І воно починає шуміти', null, { timeout: 6000, polling: 'raf' });
    // Рядок змінився там, де мав: 24-та секунда. WebKit у CI малює програмно, по кілька кадрів за секунду.
    expect(Math.abs(api.state.now() - 24)).toBeLessThan(browserName === 'webkit' ? 1.2 : 0.35);

    // Перемотали в самому Spotify.
    api.state.set({ position: 40.2 });
    await expect(line(page)).toHaveText('Він приходить завжди без стуку', { timeout: 4500 });
    // Пауза в самому Spotify: рядок стоїть.
    api.state.set({ playing: false });
    await expect(btn(page, 'Грати')).toBeVisible({ timeout: 5000 });
    const before = await line(page).textContent();
    await page.waitForTimeout(4500);
    expect(await line(page).textContent()).toBe(before);

    api.state.set({ playing: true, song: SONGS.second, position: 0.5 });
    await expect(page.locator('.title')).toHaveText('Друга пісня', { timeout: 6000 });
    await expect(line(page)).toHaveText(/Друга пісня починається/);
    expect(errors).toEqual([]);
  });

  test('кнопки й дотик по рядку керують програвачем', async ({ page }) => {
    const { api } = await open(page, { position: 21 });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await btn(page, 'Пауза').click();
    await expect(btn(page, 'Грати')).toBeVisible();
    await btn(page, 'Грати').click();
    await page.getByText('Хай сусіди шукають причину').click();
    await expect(line(page)).toHaveText('Хай сусіди шукають причину', { timeout: 1500 });
    await expect.poll(() => api.state.log.join(' ')).toContain('seek?position_ms=28000');
    await btn(page, 'Наступна').click();
    await expect(page.locator('.title')).toHaveText('Друга пісня', { timeout: 2500 });
    expect(api.state.log.slice(0, 2)).toEqual(['PUT /pause', 'PUT /play']);
  });

  test('без Premium кнопки ховаються, а текст іде далі', async ({ page }) => {
    const { api } = await open(page, { position: 19 });
    api.state.premium = false;
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await btn(page, 'Пауза').click();
    await expect(page.locator('.toast')).toContainText('Premium');
    await expect(page.locator('.buttons')).toBeHidden();
    await expect(line(page)).toHaveText('І воно починає шуміти', { timeout: 8000 });
  });

  test('оновлює токен і тримає його новим', async ({ page }) => {
    const { api } = await open(page, { position: 21, mode: 'expired' });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    expect(api.tokens).toBe(1);
    expect(api.tokenBody.get('grant_type')).toBe('refresh_token');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('spivnyk.spotify.tokens')!).refresh)).toBe('refresh-1');
  });

  test('застарілий вхід просить увійти знову', async ({ page }) => {
    const api = await mockApis(page);
    api.tokenStatus = 400;
    api.state.mode = 'expired';
    await page.goto('./');
    await expect(page.locator('.toast')).toContainText('Увійди ще раз');
    await expect(page.getByRole('button', { name: /^Spotify/ })).toBeVisible();
  });

  test('реклама, тиша й чужий акаунт', async ({ page }) => {
    const { api } = await open(page, { mode: 'ad' });
    await expect(page.getByText('Реклама у Spotify')).toBeVisible({ timeout: 6000 });
    api.state.mode = 'ok';
    api.state.set({ position: 20 });
    await expect(line(page)).toHaveText('Ми малюємо море на стінах', { timeout: 8000 });
    await page.mouse.move(50, 50);
    await btn(page, 'На головну').click();
    api.state.mode = 'forbidden';
    await expect(page.getByText(/User Management/)).toBeVisible({ timeout: 8000 });
  });

  test('вхід PKCE від кнопки до музики', async ({ page }) => {
    const { api } = await open(page, { signedIn: false, position: 21 });
    let asked = new URL('http://x');
    await page.route('https://accounts.spotify.com/authorize**', (r) => {
      asked = new URL(r.request().url());
      // Не 302: WebKit у Playwright не вміє підміняти переадресацію.
      const back = `${asked.searchParams.get('redirect_uri')}?code=abc&state=${asked.searchParams.get('state')}`;
      return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` });
    });
    await page.getByRole('button', { name: /^Spotify/ }).click();
    await page.getByLabel('Client ID').fill('коротко');
    await btn(page, 'Увійти у Spotify').click();
    await expect(page.getByText('Client ID має 32 символи')).toBeVisible();
    await page.getByLabel('Client ID').fill('a1'.repeat(16));
    await btn(page, 'Увійти у Spotify').click();
    await expect(line(page)).toBeVisible({ timeout: 10_000 });
    expect(asked.searchParams.get('code_challenge_method')).toBe('S256');
    expect(asked.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:4173/lyrics/');
    expect(asked.searchParams.get('scope')).toContain('user-modify-playback-state');
    expect(api.tokenBody.get('code_verifier')!.length).toBeGreaterThanOrEqual(43);
    expect(api.tokenBody.has('client_secret')).toBe(false);
    expect(page.url()).toBe('http://127.0.0.1:4173/lyrics/');
  });

  test('повернення входу в чужому вікні', async ({ page }) => {
    await open(page, { signedIn: false });
    await page.goto('./?code=abc&state=zzz');
    await expect(page.getByText('Майже готово')).toBeVisible();
  });
});

test.describe('тексти', () => {
  test('латиниця, feat. і ремастер знаходять українську пісню', async ({ page }) => {
    await open(page, { song: SONGS.latin, position: 21 });
    await expect(line(page)).toHaveText('Ми малюємо море на стінах', { timeout: 9000 });
  });

  test('текст без часу гортається', async ({ page }) => {
    await open(page, { song: SONGS.plain });
    await expect(page.locator('.plain').first()).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Синхронізувати самому')).toBeAttached();
    const top = await page.locator('.lyrics').evaluate((e) => { e.scrollTop = 300; return e.scrollTop; });
    expect(top).toBeGreaterThan(200);
  });

  test('крапки заповнюються протягом вступу і програшу', async ({ page }) => {
    const { api } = await open(page, { position: 0.5 });
    const dots = page.locator('.gap.on .dots i');
    await expect(dots).toHaveCount(3, { timeout: 8000 });
    const fill = () => dots.evaluateAll((d) => d.map((x) => Number((x as HTMLElement).style.getPropertyValue('--f'))));
    await expect.poll(async () => (await fill())[0], { timeout: 4000 }).toBe(1);
    const f = await fill();
    expect(f[0]).toBeGreaterThanOrEqual(f[1]);
    expect(f[2]).toBeLessThan(1);
    await expect(line(page)).toHaveText('Паперовий літак над кварталом', { timeout: 6000 });
    api.state.set({ position: 15 });
    await expect(page.locator('.gap.on')).toHaveCount(1, { timeout: 4000 });
  });

  test('нема тексту: порожній стан, свій текст, редагування й видалення', async ({ page }) => {
    await open(page, { song: SONGS.none, position: 3 });
    await expect(page.getByText('Тексту поки немає')).toBeVisible({ timeout: 9000 });
    await btn(page, 'Додати свій текст').click();
    await page.getByLabel('Слова').fill('[00:01.00]Мій рядок');
    await btn(page, 'Зберегти').click();
    await expect(line(page)).toHaveText('Мій рядок', { timeout: 4000 });
    await page.reload();
    await expect(page.getByText('Мій рядок')).toBeVisible({ timeout: 8000 });
    await page.mouse.move(60, 60);
    await btn(page, 'Текст пісні').click();
    await expect(page.getByText('Власний, з часом')).toBeVisible();
    await btn(page, 'Видалити свій текст').click();
    await btn(page, 'Точно видалити?').click();
    await expect(page.getByText('Тексту поки немає')).toBeVisible({ timeout: 9000 });
  });

  test('зсув зберігається для пісні', async ({ page }) => {
    await open(page, { position: 21 });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await btn(page, 'Текст пісні').click();
    for (let i = 0; i < 2; i++) await btn(page, 'Раніше на 0,5 секунди').click();
    await expect(page.getByText('Раніше на 1,0 с')).toBeVisible();
    await page.reload();
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await btn(page, 'Текст пісні').click();
    await expect(page.getByText('Раніше на 1,0 с')).toBeVisible();
  });

  test('збережений текст працює без LRCLIB', async ({ page }) => {
    const { api } = await open(page, { position: 21 });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    api.lrclibDown = true;
    await page.reload();
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    api.state.set({ song: SONGS.second, position: 1 });
    await expect(page.getByText('Не вдалося дістати текст')).toBeVisible({ timeout: 9000 });
    api.lrclibDown = false;
    await btn(page, 'Спробувати ще').click();
    await expect(line(page)).toBeVisible({ timeout: 8000 });
  });

  test('вибір вручну для пісні, що грає', async ({ page }) => {
    await open(page, { song: SONGS.none, position: 21 });
    await btn(page, 'Знайти вручну').click({ timeout: 9000 });
    await page.getByLabel('Назва').fill('море на стінах');
    await page.getByLabel('Виконавець').fill('');
    await btn(page, 'Шукати').click();
    await page.locator('.result').first().click();
    await expect(line(page)).toBeVisible({ timeout: 4000 });
    await page.reload();
    await expect(line(page)).toBeVisible({ timeout: 8000 });
  });
});

test.describe('інші джерела', () => {
  test('ручний пошук запускає годинник без звуку', async ({ page }) => {
    await open(page, { signedIn: false });
    await page.getByRole('button', { name: /^Знайти/ }).click();
    await page.getByLabel('Назва').fill('Друга пісня');
    await page.keyboard.press('Enter');
    await page.locator('.result').first().click();
    await expect(line(page)).toHaveText(/Друга пісня починається/, { timeout: 5000 });
    await expect(line(page)).toHaveText('І не питає дозволу', { timeout: 6000 });
    await expect(btn(page, 'Наступна')).toBeHidden();
  });

  test('свої файли: теги, обкладинка, текст, черга', async ({ page }) => {
    const { errors } = await open(page, { signedIn: false });
    const choose = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /^Музика/ }).click();
    await (await choose).setFiles(['tests/fixtures/one.mp3', 'tests/fixtures/two.mp3']);
    await expect(page.locator('.title')).toHaveText('Вигадана пісня', { timeout: 8000 });
    await expect(page.locator('.artist')).toHaveText('Тестовий гурт');
    await expect(page.locator('.cover img')).toHaveCount(1);
    await expect(line(page)).toHaveText('Паперовий літак над кварталом', { timeout: 12_000 });
    const at = await page.evaluate(() => document.querySelector('.times time')!.textContent);
    expect(at).toMatch(/0:0[56]/);
    expect(await page.evaluate(() => navigator.mediaSession.metadata?.title)).toBe('Вигадана пісня');
    await page.mouse.move(80, 80);
    await page.mouse.move(90, 120);
    await btn(page, 'Черга').click();
    await page.locator('.result', { hasText: 'two' }).or(page.locator('.result', { hasText: 'Друга' })).click();
    await expect(page.locator('.title')).toHaveText('Друга пісня');
    expect(errors).toEqual([]);
  });

  test('файл .lrc поруч із музикою', async ({ page }) => {
    await open(page, { signedIn: false });
    const choose = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /^Музика/ }).click();
    await (await choose).setFiles([
      { name: 'Мій запис.mp3', mimeType: 'audio/mpeg', buffer: (await import('node:fs')).readFileSync('tests/fixtures/two.mp3') },
      { name: 'Мій запис.lrc', mimeType: '', buffer: Buffer.from('[00:00.00]Рядок із файлу поруч') },
    ]);
    await expect(line(page)).toHaveText('Рядок із файлу поруч', { timeout: 8000 });
  });

  test('редактор синхронізації створює власний LRC', async ({ page }) => {
    await open(page, { signedIn: false });
    await page.getByRole('button', { name: /^Тексти/ }).click();
    await btn(page, 'Додати текст').click();
    await page.getByLabel('Назва').fill('Моя пісня');
    await page.getByLabel('Виконавець').fill('Я');
    await page.getByLabel('Слова').fill('перший рядок\nдругий рядок\nтретій рядок');
    await btn(page, 'Зберегти й синхронізувати').click();
    const dialog = page.getByRole('dialog', { name: 'Синхронізація' });
    await dialog.getByRole('button', { name: 'Грати' }).click();
    const tap = dialog.locator('.sync-tap');
    await page.waitForTimeout(700);
    await tap.click();
    await page.waitForTimeout(800);
    await tap.click();
    await dialog.getByRole('button', { name: 'Рядок назад' }).click();
    await page.waitForTimeout(900);
    await tap.click();
    await page.waitForTimeout(600);
    await tap.click();
    await expect(tap).toHaveText('Готово');
    await dialog.getByRole('button', { name: 'Зберегти' }).click();
    await expect(page.locator('.row')).not.toHaveCount(0);
    const saved = await page.evaluate(() => new Promise<string>((r) => {
      const q = indexedDB.open('spivnyk');
      q.onsuccess = () => { const g = q.result.transaction('own').objectStore('own').getAll(); g.onsuccess = () => r(g.result[0].synced); };
    }));
    const times = [...saved.matchAll(/\[00:(\d\d\.\d\d)\] (\S+)/g)].map((m) => [Number(m[1]), m[2]] as const);
    expect(times.map((t) => t[1])).toEqual(['перший', 'другий', 'третій']);
    expect(times[0][0]).toBeGreaterThan(0.5);
    expect(times[1][0]).toBeGreaterThan(times[0][0]);
    expect(times[2][0]).toBeGreaterThan(times[1][0]);
  });

  test('незбережений текст не губиться від випадкового закриття', async ({ page }) => {
    await open(page, { signedIn: false });
    await page.getByRole('button', { name: /^Тексти/ }).click();
    await btn(page, 'Додати текст').click();
    await page.getByLabel('Слова').fill('довго набирав');
    await page.keyboard.press('Escape');
    await expect(page.locator('.toast')).toContainText('Не збережено');
    await expect(page.getByLabel('Слова')).toHaveValue('довго набирав');
    await page.getByRole('dialog', { name: 'Додати свій текст' }).getByRole('button', { name: 'Закрити' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('копія текстів і відновлення', async ({ page }) => {
    await open(page, { signedIn: false });
    await page.getByRole('button', { name: /^Тексти/ }).click();
    const pick = page.waitForEvent('filechooser');
    await btn(page, 'Імпортувати файли').click();
    await (await pick).setFiles([{ name: 'Гурт - Пісня.txt', mimeType: 'text/plain', buffer: Buffer.from('слова') }]);
    await expect(page.locator('.result')).toContainText('Пісня');
    const dl = page.waitForEvent('download');
    await btn(page, 'Зберегти копію всіх').click();
    const path = await (await dl).path();
    await page.getByRole('button', { name: 'Видалити «Пісня»' }).click();
    await expect(page.locator('.result')).toHaveCount(0);
    const back = page.waitForEvent('filechooser');
    await btn(page, 'Відновити з копії').click();
    await (await back).setFiles(path);
    await expect(page.locator('.result')).toContainText('Гурт');
  });
});

test.describe('вигляд', () => {
  for (const [name, w, hgt] of [['вертикально', 440, 956], ['горизонтально', 956, 440], ['комп’ютер', 1920, 1080]] as const) {
    test(`обидва режими, ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: hgt });
      await open(page, { position: 24.5, settings: { mode: 'cover' } });
      await expect(line(page)).toBeVisible({ timeout: 8000 });
      await page.waitForTimeout(1100);
      const box = async (s: string) => (await page.locator(s).first().boundingBox())!;
      const cover = await box('.cover');
      const text = await box('.row.on');
      const tr = await box('.transport');
      expect(tr.y + tr.height).toBeLessThanOrEqual(hgt + 1);
      if (w > hgt) expect(text.x).toBeGreaterThan(cover.x + cover.width);
      else expect(text.y).toBeGreaterThan(cover.y + cover.height);
      // Поточний рядок стоїть близько до середини свого поля.
      const stage = await box('.stage');
      const mid = (text.y + text.height / 2 - stage.y) / stage.height;
      expect(mid).toBeGreaterThan(0.36);
      expect(mid).toBeLessThan(0.48);
      await page.mouse.move(w / 2, hgt / 2);
      await page.mouse.move(w / 2 + 20, hgt / 2);
      await btn(page, 'Лише текст').click();
      await page.waitForTimeout(1000);
      expect((await box('.stage')).width).toBeGreaterThan(w - 5);
      const on = await box('.row.on');
      expect(on.x).toBeGreaterThanOrEqual(0);
      expect(on.x + on.width).toBeLessThanOrEqual(w + 1);
    });
  }

  for (const mode of ['text', 'cover']) {
    test(`кнопки, смужка часу й верх лишаються окремо, ${mode}`, async ({ page }) => {
      await open(page, { position: 21, settings: { mode, hideAfter: 1 } });
      await expect(line(page)).toBeVisible({ timeout: 8000 });
      const parts = { keepButtons: '.buttons', keepProgress: '.scrub', keepTools: '.tools', ...(mode === 'text' ? { keepMeta: '.meta' } : {}) };
      const seen = (sel: string) => page.locator(sel).evaluate((e) => {
        let o = 1;
        for (let n: Element | null = e; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
        return o;
      });
      for (const keep of [[], ...Object.keys(parts).map((k) => [k]), ['keepButtons', 'keepProgress']]) {
        await page.evaluate((s) => localStorage.setItem('spivnyk.settings', JSON.stringify(s)), { mode, hideAfter: 1, ...Object.fromEntries(keep.map((k) => [k, true])) });
        await page.reload();
        await expect(line(page)).toBeVisible({ timeout: 8000 });
        await expect(page.locator('#app')).toHaveClass(/idle/, { timeout: 7000 });
        for (const [k, sel] of Object.entries(parts)) await expect.poll(() => seen(sel), { message: `${sel} при ${keep}` }).toBe(keep.includes(k) ? 1 : 0);
      }
    });
  }

  test('керування ховається й повертається, жест міняє режим', async ({ page }) => {
    await open(page, { position: 21, settings: { mode: 'text' } });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await expect(page.locator('#app')).toHaveClass(/idle/, { timeout: 7000 });
    await page.mouse.move(200, 300);
    await page.mouse.move(230, 330);
    await expect(page.locator('#app')).not.toHaveClass(/idle/);
    await page.mouse.down();
    await page.mouse.move(120, 335, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('.player')).toHaveAttribute('data-mode', 'cover');
  });

  test('вільне гортання і повернення до поточного рядка', async ({ page }) => {
    await open(page, { position: 21 });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    const b = (await page.locator('.stage').boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 200, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('.lyrics')).toHaveClass(/free/);
    await expect(page.locator('.lyrics')).not.toHaveClass(/free/, { timeout: 8000 });
  });

  const openTab = async (page: Page, name: string) => {
    if (!(await page.getByRole('tab', { name }).isVisible())) await btn(page, 'Налаштування').click();
    await page.getByRole('tab', { name }).click();
  };
  const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, k) => getComputedStyle(e).getPropertyValue(k), prop);

  test('налаштування діють одразу й зберігаються', async ({ page }) => {
    await open(page, { position: 21 });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await openTab(page, 'Текст');
    const size = () => line(page).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    const before = await size();
    await page.getByRole('slider', { name: 'Розмір' }).fill('1.5');
    await expect.poll(size).toBeGreaterThan(before * 1.4);
    await page.getByRole('radio', { name: 'По центру' }).click();
    await page.getByRole('radio', { name: 'Із засічками' }).click();
    await expect(line(page)).toHaveCSS('font-family', /serif/);
    await page.getByRole('radio', { name: 'Свій', exact: true }).first().click();
    await page.getByLabel('Свій колір тексту').fill('#12ab34');
    await expect(line(page)).toHaveCSS('color', 'rgb(18, 171, 52)');
    await openTab(page, 'Рядки');
    await page.getByRole('slider', { name: 'Сусідніх рядків видно' }).fill('1');
    const seen = () => page.locator('.row').evaluateAll((r) => r.filter((x) => Number((x as HTMLElement).style.opacity) > 0).length);
    await expect.poll(seen).toBeLessThanOrEqual(3);
    await page.getByRole('switch', { name: 'Ховати проспівані' }).click();
    await expect.poll(seen).toBeLessThanOrEqual(2);
    await page.reload();
    await expect(line(page)).toHaveCSS('text-align', 'center', { timeout: 8000 });
    await expect(line(page)).toHaveCSS('color', 'rgb(18, 171, 52)');
  });

  test('пресети: готовий, повернення, свій і код', async ({ page }) => {
    await open(page, { position: 21, settings: { mode: 'text', size: 1.3 } });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await openTab(page, 'Пресети');
    await page.getByRole('button', { name: 'Платівка' }).click();
    await expect(page.locator('.player')).toHaveAttribute('data-mode', 'cover');
    await expect(page.locator('.player')).toHaveAttribute('data-shape', 'vinyl');
    await expect(page.getByRole('button', { name: 'Платівка' })).toHaveAttribute('aria-pressed', 'true');
    await btn(page, 'Повернути, як було').click();
    await expect(page.locator('.player')).toHaveAttribute('data-mode', 'text');
    expect(await css(page, ':root', '--text-size')).toBe('1.3');
    await page.getByLabel('Назва пресета').fill('Для брата');
    await btn(page, 'Зберегти').click();
    await btn(page, 'Ніч').click();
    await btn(page, 'Для брата').click();
    expect(await css(page, ':root', '--text-size')).toBe('1.3');
    await page.getByLabel('Код пресета').fill('щось не те');
    await btn(page, 'Додати').click();
    await expect(page.locator('.toast')).toContainText('не схоже на код');
    await btn(page, 'Дії з пресетом «Для брата»').click();
    await btn(page, 'Видалити').click();
    await btn(page, 'Точно видалити?').click();
    await expect(btn(page, 'Для брата')).toHaveCount(0);
  });

  test('окреме розташування для горизонтального положення', async ({ page }) => {
    await page.setViewportSize({ width: 440, height: 956 });
    await open(page, { position: 21, settings: { mode: 'text' } });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await openTab(page, 'Екран');
    await page.getByRole('switch', { name: 'Окремо для горизонтального' }).click();
    await page.setViewportSize({ width: 956, height: 440 });
    await page.getByRole('radio', { name: 'Обкладинка + текст' }).click();
    await page.getByRole('radiogroup', { name: 'Де обкладинка' }).getByRole('radio', { name: 'Праворуч' }).click();
    const box = async (s: string) => (await page.locator(s).first().boundingBox())!;
    await expect.poll(async () => (await box('.cover')).x).toBeGreaterThan(478);
    await page.setViewportSize({ width: 440, height: 956 });
    await expect(page.locator('.player')).toHaveAttribute('data-mode', 'text');
    await page.setViewportSize({ width: 956, height: 440 });
    await expect(page.locator('.player')).toHaveAttribute('data-mode', 'cover');
  });

  for (const [name, w, hgt] of [['вертикально', 440, 956], ['горизонтально', 956, 440], ['комп’ютер', 1920, 1080]] as const) {
    test(`крайні налаштування не ламають екран, ${name}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: hgt });
      await open(page, { position: 24.5, settings: { mode: 'cover' } });
      await expect(line(page)).toBeVisible({ timeout: 8000 });
      const cases: object[] = [];
      for (const side of ['start', 'end']) for (const stack of [false, true]) for (const coverSize of [0.4, 1.6])
        cases.push({ mode: 'cover', side, stack, coverSize, metaSize: coverSize, buttons: coverSize > 1 ? 1.3 : 0.8 });
      for (const vAlign of ['top', 'bottom']) for (const metaAlign of ['center', 'right'])
        cases.push({ mode: 'cover', vAlign, metaAlign, btnAlign: metaAlign, coverSize: 1.6, metaSize: 1.6, buttons: 1.3 }, { mode: 'cover', vAlign, metaAlign, btnAlign: 'left', showProgress: false, stack: true });
      cases.push({ mode: 'cover', showCover: false }, { mode: 'cover', showMeta: false, showButtons: false }, { mode: 'cover', showCover: false, showMeta: false, showButtons: false, showProgress: false });
      cases.push({ mode: 'text', showCover: false }, { mode: 'text', showButtons: false, showProgress: false }, { mode: 'text', showCover: false, showMeta: false, showButtons: false, showProgress: false }, { mode: 'text', showCover: false, showMeta: false, buttons: 1.3 });
      for (const look of cases) {
        await page.evaluate((s) => localStorage.setItem('spivnyk.settings', JSON.stringify({ hideAfter: 0, ...s })), look);
        // Налаштування вже записано: перезавантаження їх підхоплює.
        await page.reload();
        await expect(line(page)).toBeVisible({ timeout: 8000 });
        const r = await page.evaluate(() => {
          const b = (s: string) => { const e = document.querySelector(s); const q = e?.getBoundingClientRect(); return q && q.width && q.height ? { l: q.left, t: q.top, r: q.right, b: q.bottom } : null; };
          return { cover: b('.cover'), meta: b('.meta'), buttons: b('.buttons'), scrub: b('.scrub'), stage: b('.stage'), w: innerWidth, h: innerHeight };
        });
        const tag = JSON.stringify(look);
        for (const k of ['cover', 'meta', 'buttons', 'scrub', 'stage'] as const) {
          const q = r[k];
          if (!q) continue;
          expect(q.l, `${k} ліворуч ${tag}`).toBeGreaterThanOrEqual(-1);
          expect(q.t, `${k} вгорі ${tag}`).toBeGreaterThanOrEqual(-1);
          expect(q.r, `${k} праворуч ${tag}`).toBeLessThanOrEqual(r.w + 1);
          expect(q.b, `${k} внизу ${tag}`).toBeLessThanOrEqual(r.h + 1);
        }
        expect(r.stage!.b - r.stage!.t, `місце для тексту ${tag}`).toBeGreaterThan(110);
        const apart = (a: { l: number; t: number; r: number; b: number } | null, b: typeof a) => !a || !b || a.r <= b.l + 1 || b.r <= a.l + 1 || a.b <= b.t + 1 || b.b <= a.t + 1;
        expect(apart(r.cover, r.buttons), `обкладинка й кнопки ${tag}`).toBe(true);
        expect(apart(r.cover, r.scrub), `обкладинка й смужка ${tag}`).toBe(true);
        expect(apart(r.cover, r.meta), `обкладинка й назва ${tag}`).toBe(true);
        if ((look as { mode: string }).mode === 'cover') expect(apart(r.cover, r.stage), `обкладинка й текст ${tag}`).toBe(true);
      }
    });
  }

  test('«Зменшити рух» вимикає рух рядків', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, { position: 21 });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    expect(await line(page).evaluate((e) => getComputedStyle(e).transitionProperty)).not.toContain('transform');
  });

  test('на весь екран', async ({ page }) => {
    await open(page, { position: 21 });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    const b = btn(page, 'На весь екран');
    test.skip(!(await b.isVisible()), 'Fullscreen API недоступний');
    await b.click();
    await expect(btn(page, 'Вийти з повного екрана')).toBeVisible();
  });
});

test.describe('офлайн', () => {
  test.use({ serviceWorkers: 'allow' });
  test('застосунок і збережений текст відкриваються без мережі', async ({ page, context, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit у Playwright не вміє setOffline зі service worker');
    await open(page, { signedIn: false });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.getByRole('button', { name: /^Тексти/ }).click();
    await btn(page, 'Додати текст').click();
    await page.getByLabel('Назва').fill('Офлайн');
    await page.getByLabel('Слова').fill('[00:00.00]Працює без мережі');
    await btn(page, 'Зберегти').click();
    await expect(page.locator('.toast')).toContainText('Збережено');
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button', { name: /^Тексти/ }).click();
    await page.locator('.result', { hasText: 'Офлайн' }).click();
    await expect(line(page)).toHaveText('Працює без мережі', { timeout: 6000 });
    expect(await page.evaluate(() => fetch('assets/nope.js').then(() => 'ok', () => 'fail'))).toBe('fail');
  });
});
void LYRICS;
