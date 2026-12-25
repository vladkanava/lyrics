// Стани, у які застосунок потрапляє в житті: вхід, реклама, розриви, швидкі зміни.
import { expect, test, type Page } from '@playwright/test';
import { audit } from './audit.mjs';
import { btn, line, still, watch } from './helpers';
import { mockApis, SONGS } from './mocks.mjs';

const start = async (page: Page, o: { position?: number; song?: unknown; mode?: string; signedIn?: boolean } = {}) => {
  const errors = watch(page);
  const api = await mockApis(page, { signedIn: o.signedIn ?? true });
  api.state.position = o.position ?? 21;
  if (o.song) (api.state as { song: unknown }).song = o.song;
  if (o.mode) api.state.mode = o.mode;
  await page.addInitScript(() => localStorage.getItem('spivnyk.settings') ?? localStorage.setItem('spivnyk.settings', '{"hideAfter":0}'));
  await page.goto('./');
  return { api, errors };
};
/** Попередня панель зникає з анімацією: чекаємо, доки лишиться одна. */
const settled = async (p: Page) => { await p.waitForTimeout(500); await expect(p.locator('dialog')).toHaveCount(1); };
const title = (p: Page) => p.locator('.player .title');

test('не увійшли: усі картки й посилання головної відкривають своє', async ({ page }) => {
  const { errors } = await start(page, { signedIn: false });
  for (const [card, head] of [['Spotify', 'Spotify'], ['Знайти', 'Знайти пісню'], ['Тексти', 'Мої тексти']]) {
    await page.locator('.poster button', { hasText: card }).click();
    await expect(page.getByRole('dialog', { name: head })).toBeVisible();
    await btn(page, 'Закрити').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await btn(page, 'Налаштування').click();
  await expect(page.getByRole('dialog', { name: 'Налаштування' })).toBeVisible();
  await btn(page, 'Дивитися зміни на прикладі').click();
  await expect(title(page)).toHaveText('Вікна навпроти');
  await expect(page.getByRole('dialog', { name: 'Налаштування' })).toBeVisible();
  await btn(page, 'Закрити').click();
  await btn(page, 'На головну').click();
  await btn(page, /^Приклад/).click();
  await expect(title(page)).toHaveText('Вікна навпроти');
  expect(errors).toEqual([]);
});

test('головна «Плакат»: верстка на всіх розмірах, пісня з довгою назвою, свої файли', async ({ page }) => {
  test.setTimeout(120_000);
  const { errors } = await start(page, { song: SONGS.long, position: 5 });
  await expect(line(page)).toBeVisible({ timeout: 9000 });
  await btn(page, 'На головну').click();
  const bad: string[] = [];
  const all = async (state: string) => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      bad.push(...(await page.evaluate(audit)).map((x: string) => `${width}×${height} ${state}: ${x}`));
      // Рядки заповнюють екран до низу й не лишають порожньої клітинки.
      const hole = await page.evaluate(() => {
        const p = document.querySelector('.poster')!.getBoundingClientRect();
        const area = [...document.querySelectorAll('.poster button')].reduce((s, b) => s + b.getBoundingClientRect().width * b.getBoundingClientRect().height, 0);
        return p.bottom < innerHeight - 1 || area / (p.width * p.height) < 0.93;
      });
      if (hole) bad.push(`${width}×${height} ${state}: порожнє місце`);
    }
  };
  await all('грає');
  const choose = page.waitForEvent('filechooser');
  await btn(page, /^Музика/).click();
  await (await choose).setFiles(['tests/fixtures/one.mp3']);
  await expect(title(page)).toHaveText('Вигадана пісня', { timeout: 8000 });
  await btn(page, 'На головну').click();
  await expect(page.locator('.poster button')).toHaveCount(6);
  await all('грає і свої файли');
  expect(bad).toEqual([]);
  expect(errors).toEqual([]);
});

test('термін входу минув посеред пісні: кнопка веде до входу, Client ID не губиться', async ({ page }) => {
  const { api } = await start(page);
  await expect(line(page)).toBeVisible({ timeout: 8000 });
  api.tokenStatus = 400;
  api.state.mode = 'expired';
  await expect(page.locator('.toast')).toContainText('Увійди ще раз', { timeout: 8000 });
  await page.locator('.toast').getByRole('button', { name: 'Увійти' }).click();
  const d = page.getByRole('dialog', { name: 'Spotify' });
  await expect(d).toContainText('Client ID уже збережено');
  await expect(d.getByRole('button', { name: 'Увійти у Spotify' })).toBeVisible();
  await expect(d.getByLabel('Client ID')).toHaveValue('0'.repeat(32));
});

test('нічого не грає; потім музика вмикається сама', async ({ page }) => {
  const { api, errors } = await start(page, { mode: 'empty' });
  await expect(page.getByText('Увімкни пісню, і текст з’явиться тут')).toBeVisible({ timeout: 6000 });
  api.state.mode = 'ok';
  await expect(line(page)).toBeVisible({ timeout: 9000 });
  api.state.mode = 'empty';
  await expect(btn(page, 'Грати')).toBeVisible({ timeout: 9000 });
  expect(errors).toEqual([]);
});

test('пауза на старті: головна показує пісню, дотик відкриває її', async ({ page }) => {
  const errors = watch(page);
  const api = await mockApis(page);
  api.state.position = 21;
  api.state.playing = false;
  await page.goto('./');
  await page.locator('.poster .live', { hasText: 'Море на стінах' }).click({ timeout: 8000 });
  await expect(line(page)).toHaveText('Ми малюємо море на стінах', { timeout: 6000 });
  expect(errors).toEqual([]);
});

test('швидка зміна треків: лишається текст останнього', async ({ page }) => {
  const { api, errors } = await start(page);
  await expect(line(page)).toBeVisible({ timeout: 8000 });
  // Відповіді бази приходять із різною затримкою: запізніла не повинна перекрити нову.
  await page.route('https://lrclib.net/**', async (r) => { await new Promise((ok) => setTimeout(ok, r.request().url().includes('%D0%94%D1%80') ? 1500 : 100)); await r.fallback(); });
  (api.state as { queue: unknown[] }).queue = [SONGS.second];
  await btn(page, 'Наступна').click();
  await expect(title(page)).toHaveText('Друга пісня', { timeout: 4000 });
  api.state.set({ song: SONGS.plain, position: 0 });
  await expect(title(page)).toHaveText('Без часу', { timeout: 6000 });
  await expect(page.locator('.plain').first()).toBeVisible({ timeout: 6000 });
  await page.waitForTimeout(1800);
  await expect(page.locator('.row')).toHaveCount(0);
  api.state.set({ song: SONGS.first, position: 21 });
  await expect(line(page)).toHaveText('Ми малюємо море на стінах', { timeout: 6000 });
  expect(errors).toEqual([]);
});

test('смужка часу, −/+ клавішами, попередня', async ({ page }) => {
  const { api } = await still(page, { mode: 'cover' });
  await page.locator('.bar').fill('200');
  await expect.poll(() => api.state.log.join()).toContain('position_ms=36000');
  await expect(line(page)).toHaveText('Залишай для вітру кватирку');
  await page.locator('.bar').blur();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => api.state.log.at(-1)).toContain('position_ms=41000');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => api.state.log.at(-1)).toContain('position_ms=36000');
  await page.keyboard.press('ArrowUp');
  await expect(line(page)).toHaveText('Чому пахне у під’їзді літом');
  await page.keyboard.press('ArrowDown');
  await expect(line(page)).toHaveText('Залишай для вітру кватирку');
  await page.keyboard.press('KeyL');
  await expect(page.locator('.player')).toHaveAttribute('data-mode', 'text');
  await page.keyboard.press('Space');
  await expect(btn(page, 'Пауза')).toBeVisible();
  await btn(page, 'Попередня').click();
  await expect.poll(() => api.state.log.at(-1)).toContain('/seek?position_ms=0');
  await page.keyboard.press('KeyN');
  await expect.poll(() => api.state.log.at(-1)).toContain('POST /next');
  await page.keyboard.press('KeyP');
  await expect.poll(() => api.state.log.at(-1)).toMatch(/previous|position_ms=0/);
});

for (const [name, song, mode, says] of [['реклама', SONGS.first, 'ad', 'Реклама у Spotify'], ['подкаст', SONGS.episode, 'ok', 'Грає подкаст']] as const) {
  test(`${name}: пояснення замість тексту, без зайвих кнопок`, async ({ page }) => {
    const { api, errors } = await start(page, { song, mode });
    await expect(page.getByText(says)).toBeVisible({ timeout: 8000 });
    await expect(btn(page, 'Текст пісні')).toBeHidden();
    api.state.mode = 'ok';
    api.state.set({ song: SONGS.second, position: 1 });
    await expect(line(page)).toBeVisible({ timeout: 8000 });
    await expect(btn(page, 'Текст пісні')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('нема обкладинки або вона не завантажилась: малюємо свою', async ({ page }) => {
  const { api, errors } = await start(page, { song: SONGS.none });
  await expect(page.locator('.cover canvas')).toHaveCount(1, { timeout: 8000 });
  await page.route('https://i.scdn.co/**', (r) => r.abort());
  api.state.set({ song: SONGS.second, position: 1 });
  await expect(title(page)).toHaveText('Друга пісня', { timeout: 6000 });
  await expect(page.locator('.cover canvas')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('зник інтернет посеред пісні: текст іде далі, є підказка, потім усе повертається', async ({ page }) => {
  const { api, errors } = await start(page, { position: 21 });
  await expect(line(page)).toHaveText('Ми малюємо море на стінах', { timeout: 8000 });
  api.online = false;
  await expect(page.locator('.toast')).toContainText('Немає зв’язку зі Spotify', { timeout: 14_000 });
  await expect(line(page)).toHaveText('Хай сусіди шукають причину', { timeout: 12_000 });
  api.online = true;
  api.state.set({ song: SONGS.second, position: 1 });
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(title(page)).toHaveText('Друга пісня', { timeout: 8000 });
  expect(errors).toEqual([]);
});

test('сервіс текстів не відповідає: повтор і свій текст', async ({ page }) => {
  const errors = watch(page);
  const api = await mockApis(page);
  api.lrclibDown = true;
  api.state.position = 21;
  await page.goto('./');
  await expect(page.getByText('База LRCLIB зараз не відповідає')).toBeVisible({ timeout: 9000 });
  await btn(page, 'Додати свій текст').click();
  await expect(page.getByLabel('Назва')).toHaveValue('Море на стінах');
  await btn(page, 'Закрити').click();
  await btn(page, 'Знайти вручну').count();
  api.lrclibDown = false;
  await btn(page, 'Спробувати ще').click();
  await expect(line(page)).toBeVisible({ timeout: 8000 });
  expect(errors.filter((e) => !/LRCLIB/.test(e))).toEqual([]);
});

test('власний текст: редагування назви не лишає двійника, вибраний власний оновлюється й видаляється', async ({ page }) => {
  await start(page, { song: SONGS.none, position: 3 });
  await btn(page, 'На головну').click({ timeout: 9000 });
  await page.getByRole('button', { name: /^Тексти/ }).click();
  await btn(page, 'Додати текст').click();
  await settled(page);
  await page.getByLabel('Назва').fill('Чернетка');
  await page.getByLabel('Слова').fill('[00:01.00]Перша версія');
  await btn(page, 'Зберегти').click();
  await settled(page);
  await expect(page.locator('.result')).toHaveCount(1);
  await btn(page, 'Редагувати «Чернетка»').click();
  await settled(page);
  await page.getByLabel('Назва').fill('Готове');
  await btn(page, 'Зберегти').click();
  await settled(page);
  await expect(page.locator('.result')).toHaveCount(1);
  await expect(page.locator('.result')).toContainText('Готове');
  await btn(page, 'Закрити').click();
  // Прив’язуємо власний текст з іншою назвою до пісні, що грає.
  await page.locator('.poster .live').click();
  await btn(page, 'Знайти вручну').click({ timeout: 9000 });
  await page.getByLabel('Назва').fill('Готове');
  await page.getByLabel('Виконавець').fill('');
  await btn(page, 'Шукати').click();
  await page.locator('.result', { hasText: 'Готове' }).click();
  await expect(line(page)).toHaveText('Перша версія', { timeout: 5000 });
  await btn(page, 'Текст пісні').click();
  await btn(page, 'Редагувати свій текст').click();
  await settled(page);
  await page.getByLabel('Слова').fill('[00:01.00]Друга версія');
  await btn(page, 'Зберегти').click();
  await expect(line(page)).toHaveText('Друга версія', { timeout: 5000 });
  await page.reload();
  await expect(line(page)).toHaveText('Друга версія', { timeout: 9000 });
  await btn(page, 'Текст пісні').click();
  await btn(page, 'Видалити свій текст').click();
  await btn(page, 'Точно видалити?').click();
  await expect(page.getByText('Тексту поки немає')).toBeVisible({ timeout: 9000 });
});

test('видалення з бібліотеки можна скасувати; підказка переживає закриття панелі', async ({ page }) => {
  await start(page, { signedIn: false });
  await page.getByRole('button', { name: /^Тексти/ }).click();
  await btn(page, 'Додати текст').click();
  await settled(page);
  await page.getByLabel('Назва').fill('Одна');
  await page.getByLabel('Слова').fill('слова');
  await btn(page, 'Зберегти').click();
  await page.waitForTimeout(700);
  await expect(page.locator('.toast')).toContainText('Збережено');
  await btn(page, 'Видалити «Одна»').click();
  await expect(page.locator('.result')).toHaveCount(0);
  await btn(page, 'Повернути').click();
  await expect(page.locator('.result')).toHaveCount(1);
});

test('зсув часу: усі п’ять кнопок; збереження тексту файлом', async ({ page }) => {
  await still(page, { mode: 'text' });
  await btn(page, 'Текст пісні').click();
  const now = page.locator('output');
  for (const [b, v] of [['Пізніше на 0,5 секунди', 'Пізніше на 0,5 с'], ['Пізніше на 0,1 секунди', 'Пізніше на 0,6 с'], ['Раніше на 0,1 секунди', 'Пізніше на 0,5 с'], ['Скинути', 'Без зсуву'], ['Раніше на 0,5 секунди', 'Раніше на 0,5 с']]) {
    await btn(page, b).click();
    await expect(now).toHaveText(v);
  }
  const file = page.waitForEvent('download');
  await btn(page, 'Зберегти як .lrc').click();
  expect((await file).suggestedFilename().replaceAll('_', ' ')).toBe('Паперові Літаки - Море на стінах.lrc');
  await btn(page, 'Синхронізувати самому').click();
  await expect(page.getByRole('dialog', { name: 'Синхронізація' })).toBeVisible();
});

test('миша, відпущена поза текстом, не блокує подальші жести', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await still(page, { mode: 'cover' });
  await page.mouse.move(1100, 500);
  await page.mouse.down();
  await page.mouse.move(300, 500, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.player')).toHaveAttribute('data-mode', 'text');
  await page.mouse.move(900, 500);
  await page.mouse.down();
  await page.mouse.move(700, 500, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator('.player')).toHaveAttribute('data-mode', 'cover');
});

test('перетягнути файл .lrc на сторінку', async ({ page }) => {
  await start(page, { signedIn: false });
  await page.evaluate(() => {
    const d = new DataTransfer();
    d.items.add(new File(['[ti:Кинута]\n[00:01.00]слово'], 'x.lrc', { type: 'text/plain' }));
    dispatchEvent(new DragEvent('dragover', { dataTransfer: d }));
    dispatchEvent(new DragEvent('drop', { dataTransfer: d }));
  });
  await expect(page.locator('.toast')).toContainText('Додано текстів: 1.');
});

// ---------- верстка ----------

const SIZES = [[320, 568], [568, 320], [375, 667], [667, 375], [393, 852], [852, 393], [440, 956], [956, 440], [820, 1180], [1180, 820], [1440, 900]];
for (const [width, height] of SIZES) {
  test(`верстка ${width}×${height}: обидва макети, довга назва, найменший і найбільший шрифт, кнопки вгорі`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    const { api } = await still(page, { mode: 'cover' }, { song: SONGS.long, position: 5 });
    const bad: string[] = [];
    for (const mode of ['cover', 'text'])
      for (const look of [{}, { size: 0.5 }, { size: 2.5 }, { ctl: 'top', btnStyle: 'glass' }, { side: 'end', ctl: 'top', buttons: 1.3 }, { stack: true, ctl: 'top', metaSize: 1.6, coverSize: 1.6 }, { ctl: 'top', showCover: false, showMeta: false }]) {
        await page.evaluate((s) => localStorage.setItem('spivnyk.settings', JSON.stringify(s)), { hideAfter: 0, mode, ...look });
        api.state.set({ playing: true, position: 5 });
        await page.reload();
        await expect(line(page)).toBeVisible({ timeout: 9000 });
        await page.waitForTimeout(500);
        bad.push(...(await page.evaluate(audit)).map((x: string) => `${mode} ${JSON.stringify(look)}: ${x}`));
      }
    expect(bad).toEqual([]);
  });
}
