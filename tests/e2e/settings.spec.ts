// Кожне налаштування: міняємо його через панель і перевіряємо, що на екрані справді щось змінилося.
import { expect, test, type Page } from '@playwright/test';
import { again, btn, line, still, stored, tab } from './helpers';

type Set = (p: Page) => Promise<void>;
const slide = (label: string, v: number): Set => (p) => p.getByRole('slider', { name: label, exact: true }).fill(String(v));
const flip = (label: string): Set => (p) => p.getByRole('switch', { name: label, exact: true }).click();
const pick = (group: string, label: string): Set => (p) => p.getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name: label, exact: true }).click();
const paint = (label: string, v: string): Set => (p) => p.getByLabel(label, { exact: true }).fill(v);
const spot = (group: string, name: string): Set => (p) => p.getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name, exact: true }).click();
const both = (...s: Set[]): Set => async (p) => { for (const x of s) await x(p); };

type Probe = (p: Page) => Promise<string>;
const css = (sel: string, prop: string): Probe => (p) => p.locator(sel).first().evaluate((e, k) => getComputedStyle(e).getPropertyValue(k), prop);
const box = (sel: string): Probe => (p) => p.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); });
const shown = (sel: string): Probe => async (p) => String(await p.locator(sel).first().isVisible());
const NEXT = '.row.on + .row';
const rows: Probe = (p) => p.locator('.row').evaluateAll((r) => String(r.filter((x) => Number((x as HTMLElement).style.opacity) > 0).length));

/** Середній колір і контраст тла: знімок без інтерфейсу, розкодований у самій сторінці. */
const backdrop: Probe = async (p) => {
  await p.waitForTimeout(150);
  await p.addStyleTag({ content: '.shot #app, .shot dialog { opacity: 0 !important; transition: none !important } .shot dialog::backdrop { background: none !important }' });
  await p.evaluate(() => document.documentElement.classList.add('shot'));
  const png = (await p.screenshot()).toString('base64');
  await p.evaluate(() => document.documentElement.classList.remove('shot'));
  return p.evaluate(async (b64) => {
    const i = new Image();
    i.src = `data:image/png;base64,${b64}`;
    await i.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const x = c.getContext('2d')!;
    x.drawImage(i, 0, 0, 8, 8);
    return [...x.getImageData(0, 0, 8, 8).data].filter((_, n) => n % 4 < 3).join();
  }, png);
};
const apart = (a: string, b: string) => {
  const [x, y] = [a, b].map((s) => s.split(',').map(Number));
  return Math.max(...x.map((v, i) => Math.abs(v - y[i])));
};

const T = { mode: 'text' };
const C = { mode: 'cover' };
const CASES: [tab: string, name: string, start: object, set: Set, probe: Probe, extra?: 'wide' | number][] = [
  ['Текст', 'розмір', T, slide('Розмір', 1.6), css('.row.on', 'font-size')],
  ['Текст', 'жирність', T, slide('Жирність', 300), css('.row.on', 'font-weight')],
  ['Текст', 'вирівнювання', T, pick('Вирівнювання', 'Праворуч'), css('.row.on', 'text-align')],
  ['Текст', 'міжрядковий інтервал', T, slide('Міжрядковий інтервал', 1.7), css('.row.on', 'line-height')],
  ['Текст', 'відстань між літерами', T, slide('Відстань між літерами', 0.1), css('.row.on', 'letter-spacing')],
  ['Текст', 'великими літерами', T, flip('Великими літерами'), css('.row.on', 'text-transform')],
  ['Текст', 'шрифт', T, pick('Шрифт', 'Машинка'), css('.row.on', 'font-family')],
  ['Текст', 'колір активного з обкладинки', T, pick('Активний рядок', 'З обкладинки'), css('.row.on', 'color')],
  ['Текст', 'свій колір активного', T, both(pick('Активний рядок', 'Свій'), paint('Свій колір тексту', '#12ab34')), css('.row.on', 'color')],
  ['Текст', 'колір неактивних з обкладинки', T, pick('Неактивні рядки', 'З обкладинки'), css(NEXT, 'color')],
  ['Текст', 'свій колір неактивних', T, both(pick('Неактивні рядки', 'Свій'), paint('Свій колір неактивних', '#ab1234')), css(NEXT, 'color')],
  ['Текст', 'сяйво', T, slide('Сяйво поточного рядка', 4), css('.row.on', 'text-shadow')],
  ['Текст', 'тінь під текстом', T, slide('Тінь під текстом', 1), css(NEXT, 'text-shadow')],

  ['Рядки', 'скільки сусідніх видно', T, slide('Сусідніх рядків видно', 1), rows],
  ['Рядки', 'відстань між рядками', T, slide('Відстань між рядками', 3), css('.row.on', 'padding-top')],
  ['Рядки', 'яскравість сусідніх', T, slide('Яскравість сусідніх рядків', 1), css(NEXT, 'opacity')],
  ['Рядки', 'розмиття сусідніх', T, slide('Розмиття сусідніх рядків', 0), css(NEXT, 'filter')],
  ['Рядки', 'збільшення поточного', T, slide('Збільшення поточного рядка', 0.5), css(NEXT, 'transform')],
  ['Рядки', 'ховати проспівані', T, flip('Ховати проспівані'), rows],
  ['Рядки', 'крапки', T, flip('Три крапки в паузах'), css('.gap.on .dots', 'visibility'), 15],
  ['Рядки', 'плавна зміна', T, pick('Зміна рядка', 'Плавно'), css('.row.on', 'transition-timing-function')],
  ['Рядки', 'тривалість переходу', T, slide('Тривалість переходу', 2), css('.lyrics-inner', 'transition-duration')],

  ['Обкладинка', 'сховати обкладинку', C, flip('Показувати обкладинку'), shown('.cover')],
  ['Обкладинка', 'форма', C, pick('Форма', 'Коло'), css('.cover', 'border-radius')],
  ['Обкладинка', 'платівка', C, pick('Форма', 'Платівка'), css('.cover > *', 'animation-name')],
  ['Обкладинка', 'заокруглення', C, slide('Заокруглення', 3), css('.cover', 'border-radius')],
  ['Обкладинка', 'розмір', C, slide('Розмір', 1.6), box('.cover')],
  ['Обкладинка', 'тінь', C, slide('Тінь', 0), css('.cover', 'box-shadow')],
  ['Обкладинка', 'місце обкладинки й назви', C, pick('Обкладинка й назва', 'Праворуч'), css('.meta', 'text-align')],
  ['Обкладинка', 'сховати назву', C, flip('Назва й виконавець'), shown('.meta')],
  ['Обкладинка', 'сховати альбом', C, flip('Альбом'), shown('.album')],
  ['Обкладинка', 'розмір назви', C, slide('Розмір назви', 1.6), css('.artist', 'font-size')],

  ['Кнопки', 'сховати кнопки програвача', C, flip('Кнопки програвача'), shown('.buttons')],
  ['Кнопки', 'сховати паузу', C, flip('Пауза'), shown('.buttons .main')],
  ['Кнопки', 'сховати попередню й наступну', C, flip('Попередня й наступна'), shown('.buttons .icon-btn')],
  ['Кнопки', 'сховати смужку часу', C, flip('Смужка часу'), shown('.scrub')],
  ['Кнопки', 'сховати час під смужкою', C, flip('Час під смужкою'), shown('.times')],
  ['Кнопки', 'скільки лишилося', C, flip('Показувати, скільки лишилося'), (p) => p.locator('.times time').nth(1).innerText()],
  ['Кнопки', 'сховати «Текст пісні»', C, flip('Кнопка «Текст пісні»'), shown('.tools [aria-label="Текст пісні"]')],
  ['Кнопки', 'сховати «Розташування»', C, flip('Кнопка «Розташування»'), shown('.tools [aria-label="Лише текст"]')],
  ['Кнопки', 'стиль: скляні', C, pick('Стиль кнопок', 'Скляні'), css('.buttons .main', 'background-color')],
  ['Кнопки', 'стиль: заливка', C, pick('Стиль кнопок', 'Заливка'), css('.buttons .main', 'background-color')],
  ['Кнопки', 'стиль: контур', C, pick('Стиль кнопок', 'Контур'), css('.buttons .main', 'box-shadow')],
  ['Кнопки', 'розмір кнопок', C, slide('Розмір кнопок', 1.3), box('.buttons .main')],
  ['Кнопки', 'вгорі, з обкладинкою', C, (p) => p.getByRole('radiogroup', { name: 'Де кнопки й смужка' }).getByRole('radio').nth(1).click(), box('.scrub')],
  ['Кнопки', 'вгорі, лише текст', T, (p) => p.getByRole('radiogroup', { name: 'Де кнопки й смужка' }).getByRole('radio').nth(1).click(), box('.scrub')],
  ['Кнопки', 'місце кнопок', { ...C, showProgress: false }, pick('Кнопки програвача', 'Праворуч'), box('.buttons .main')],
  ['Кнопки', 'товщина смужки', C, slide('Товщина смужки', 16), css('.player', '--bar-h')],
  ['Кнопки', 'колір смужки', C, pick('Колір смужки', 'З обкладинки'), css('.bar', '--fill')],

  ['Екран', 'режим', C, pick('Режим', 'Лише текст'), (p) => p.locator('.player').getAttribute('data-mode').then(String)],
  ['Екран', 'обкладинка з іншого боку', C, (p) => p.getByRole('radiogroup', { name: 'Де обкладинка' }).getByRole('radio').nth(1).click(), box('.cover')],
  ['Екран', 'висота обкладинки', { ...C, coverSize: 0.6 }, pick('Висота обкладинки на екрані', 'Внизу'), box('.cover'), 'wide'],
  ['Екран', 'висота поточного рядка', T, slide('Висота поточного рядка', 0.75), css('.row.on', 'transform')],
  ['Екран', 'ширина тексту', T, slide('Ширина тексту', 0.5), box('.lyrics-inner')],
  ['Екран', 'колонка тексту', { ...T, textWidth: 0.5 }, pick('Де колонка тексту', 'Праворуч'), box('.lyrics-inner')],
  ['Екран', 'поля', T, slide('Поля по краях', 2.5), box('.lyrics-inner')],
  ['Екран', 'менше руху', T, flip('Менше руху'), css('.row.on', 'transition-property')],
  ['Екран', 'щільність скла', T, slide('Щільність скла', 1), css('.pill', 'background-color')],
  ['Екран', 'непрозорі панелі', T, flip('Непрозорі панелі'), css('.sheet', 'background-color')],
];

for (const [where, name, start, set, probe, extra] of CASES) {
  test(`${where}: ${name}`, async ({ page }) => {
    if (extra === 'wide') await page.setViewportSize({ width: 1180, height: 820 });
    const { errors } = await still(page, start, typeof extra === 'number' ? { position: extra } : {});
    await tab(page, where);
    await page.waitForTimeout(700);
    const before = await probe(page);
    const saved = JSON.stringify(await stored(page));
    await set(page);
    await expect.poll(() => probe(page), { message: 'на екрані нічого не змінилося' }).not.toBe(before);
    expect(JSON.stringify(await stored(page))).not.toBe(saved);
    expect(errors).toEqual([]);
  });
}

test('велика обкладинка над назвою (вертикально)', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await still(page, C);
  await tab(page, 'Екран');
  const before = await box('.cover')(page);
  await flip('Велика обкладинка над назвою')(page);
  await expect.poll(() => box('.cover')(page)).not.toBe(before);
});

const BACK: [string, object, Set][] = [
  ['обкладинка', { bgStyle: 'flow' }, pick('Вид фону', 'Обкладинка')],
  ['градієнт з обкладинки', {}, pick('Вид фону', 'Градієнт')],
  ['один колір', {}, pick('Вид фону', 'Один колір')],
  ['свій колір', { bgStyle: 'own' }, paint('Перший колір', '#ffee00')],
  ['чорне', {}, pick('Вид фону', 'Чорний')],
  ['свої кольори градієнта', { bgStyle: 'grad', bgGrad: 'own' }, both(paint('Перший колір', '#00ff66'), paint('Другий колір', '#ff0033'))],
  ['напрямок градієнта', { bgStyle: 'grad', bgGrad: 'own' }, slide('Напрямок', 0)],
  ['розмиття', { bgBlur: 1 }, slide('Розмиття', 0)],
  ['масштаб', {}, slide('Масштаб', 2.5)],
  ['затемнення', {}, slide('Затемнення', 0.9)],
  ['розташування обкладинки', {}, spot('Розташування обкладинки', 'Лівий верхній кут')],
  ['яскравість', {}, slide('Яскравість', 0.1)],
  ['насиченість', {}, slide('Насиченість', 0)],
  ['затемнення країв', {}, slide('Затемнення країв', 2)],
  ['притишування світлого', { bgStyle: 'own', bgOwn: '#ffffff', bgBrightness: 1 }, flip('Притишувати світлий фон')],
];
for (const [name, start, set] of BACK) {
  test(`Тло: ${name}`, async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit від Playwright на сервері не малює WebGL; у WebKit тло перевіряє tests/webkit');
    await still(page, { ...T, bgMove: false, ...start });
    await tab(page, 'Фон');
    await page.waitForTimeout(2200); // тло ще переходить від попередніх кольорів
    const before = await backdrop(page);
    expect(apart(before, await backdrop(page)), 'без змін тло має стояти').toBeLessThan(3);
    await set(page);
    await page.waitForTimeout(250);
    expect(apart(before, await backdrop(page))).toBeGreaterThan(7);
  });
}

test('Тло: обертання й швидкість', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit від Playwright на сервері не малює WebGL; у WebKit тло перевіряє tests/webkit');
  await still(page, { ...T, bgSpeed: 4, bgStyle: 'spin', bgBlur: 0.1 });
  await tab(page, 'Фон');
  await page.waitForTimeout(2200);
  const moved = async () => { const a = await backdrop(page); await page.waitForTimeout(1200); return apart(a, await backdrop(page)); };
  expect(await moved()).toBeGreaterThan(5);
  await flip('Обертання')(page);
  await expect(page.getByRole('slider', { name: 'Швидкість обертання' })).toBeHidden();
  await page.waitForTimeout(3000); // обкладинка м'яко стає рівно
  expect(await moved()).toBeLessThan(3);
  await flip('Обертання')(page);
  await slide('Швидкість обертання', 0)(page);
  await page.waitForTimeout(3000); // обкладинка м'яко стає рівно
  expect(await moved()).toBeLessThan(3);
});

test('світла обкладинка: білий текст має досить контрасту', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit від Playwright на сервері не малює WebGL; у WebKit тло перевіряє tests/webkit');
  const { SONGS } = await import('./mocks.mjs');
  const white = { ...SONGS.first, album: { name: 'Біла', images: [{ url: 'https://i.scdn.co/image/cover-white', width: 640 }] } };
  await still(page, { ...T, bgBrightness: 1, bgMove: false }, { song: white });
  await page.waitForTimeout(2300);
  const lum = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const v = (await backdrop(page)).split(',').map(Number);
  let worst = 99;
  for (let i = 0; i < v.length; i += 3) worst = Math.min(worst, 1.05 / (0.2126 * lum(v[i]) + 0.7152 * lum(v[i + 1]) + 0.0722 * lum(v[i + 2]) + 0.05));
  expect(worst, v.join()).toBeGreaterThan(4.5);
});

test('Рядки: пружина, проявлення й без анімації відрізняються під час зміни рядка', async ({ page }) => {
  const { api } = await still(page, T);
  /** Чи рухався рядок після перемотки і чи проявлявся весь текст. */
  const jump = async (to: number) => {
    await page.evaluate(() => {
      const w = window as unknown as { seen: { move: boolean; fade: boolean } };
      w.seen = { move: false, fade: false };
      const end = performance.now() + 2500;
      const look = () => {
        for (const a of document.getAnimations()) {
          const t = (a.effect as KeyframeEffect).target;
          if (a instanceof CSSTransition && a.transitionProperty === 'transform' && t?.classList.contains('row')) w.seen.move = true;
          if (!(a instanceof CSSTransition) && t?.classList.contains('lyrics-inner')) w.seen.fade = true;
        }
        if (performance.now() < end) requestAnimationFrame(look);
      };
      look();
    });
    const was = await line(page).textContent();
    api.state.set({ position: to });
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await expect(line(page)).not.toHaveText(was!, { timeout: 6000 });
    await page.waitForTimeout(1500);
    return page.evaluate(() => (window as unknown as { seen: object }).seen);
  };
  expect(await jump(28.5)).toEqual({ move: true, fade: false });
  await tab(page, 'Рядки');
  await pick('Зміна рядка', 'Проявлення')(page);
  expect(await jump(32.5)).toEqual({ move: false, fade: true });
  await pick('Зміна рядка', 'Без анімації')(page);
  await expect(page.getByRole('slider', { name: 'Тривалість переходу' })).toBeHidden();
  expect(await jump(36.5)).toEqual({ move: false, fade: false });
});

test('Рядки: «показувати рядок раніше» і затримка звуку зсувають рядок', async ({ page }) => {
  const { api } = await still(page, T);
  // Рядок «Хай сусіди» починається на 28-й секунді.
  api.state.set({ position: 27.6 });
  await expect(page.locator('.times time').first()).toHaveText('0:27', { timeout: 7000 });
  await expect(line(page)).toHaveText('І воно починає шуміти');
  await tab(page, 'Рядки');
  await slide('Показувати рядок раніше', 600)(page);
  await expect(line(page)).toHaveText('Хай сусіди шукають причину');
  await tab(page, 'Інше');
  await slide('Затримка звуку', 1000)(page);
  await expect(line(page)).toHaveText('І воно починає шуміти');
});

test('Дотики: жест убік і дотик по рядку', async ({ page }) => {
  const { api } = await still(page, T);
  const swipe = async () => {
    const b = (await page.locator('.stage').boundingBox())!;
    const y = b.y + b.height * 0.55;
    await page.mouse.move(b.x + b.width * 0.7, y);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.3, y + 2, { steps: 5 });
    await page.mouse.up();
  };
  const mode = () => page.locator('.player').getAttribute('data-mode');
  await swipe();
  await expect.poll(mode).toBe('cover');
  await tab(page, 'Екран');
  await pick('Провести по тексту вбік', 'Нічого')(page);
  await flip('Дотик по рядку перемотує')(page);
  await btn(page, 'Закрити').click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await swipe();
  expect(await mode()).toBe('cover');
  await page.locator(NEXT).locator('span').click();
  expect(api.state.log.filter((l: string) => l.includes('seek'))).toEqual([]);
  await tab(page, 'Екран');
  await pick('Провести по тексту вбік', 'Інша пісня')(page);
  await flip('Дотик по рядку перемотує')(page);
  await btn(page, 'Закрити').click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await page.locator(NEXT).locator('span').click();
  await expect.poll(() => api.state.log.filter((l: string) => l.includes('seek')).length).toBe(1);
  await swipe();
  await expect.poll(() => api.state.log.join()).toContain('POST /next');
});

test('Не гасити екран: блокування береться під час пісні й знімається', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { locks: string[] };
    w.locks = [];
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { w.locks.push('on'); return { released: false, release: async () => void w.locks.push('off') }; } } });
  });
  const { api } = await still(page, T);
  const locks = () => page.evaluate(() => (window as unknown as { locks: string[] }).locks.at(-1));
  await expect.poll(locks).toBe('off');
  api.state.set({ playing: true });
  await expect.poll(locks, { timeout: 7000 }).toBe('on');
  await tab(page, 'Екран');
  await flip('Не гасити екран')(page);
  await expect.poll(locks).toBe('off');
});

test('Кнопки: автоприховування і «не ховати»', async ({ page }) => {
  const { api } = await still(page, { ...T, hideAfter: 0 });
  api.state.set({ playing: true, position: 20 });
  await expect(page.locator('#app')).not.toHaveClass(/paused/, { timeout: 7000 });
  await page.waitForTimeout(2500);
  await expect(page.locator('#app')).not.toHaveClass(/idle/);
  await tab(page, 'Кнопки');
  await expect(page.getByRole('switch', { name: 'Не ховати кнопки вгорі' })).toBeHidden();
  await slide('Ховати керування через', 1)(page);
  for (const n of ['Не ховати кнопки програвача', 'Не ховати смужку часу', 'Не ховати обкладинку й назву', 'Не ховати кнопки вгорі']) await flip(n)(page);
  await btn(page, 'Закрити').click();
  await expect(page.locator('#app')).toHaveClass(/idle/, { timeout: 6000 });
  await expect(page.locator('.player')).toHaveClass(/keep-buttons keep-progress keep-meta keep-tools|keep-tools/);
  for (const s of ['.tools', '.transport', '.meta']) await expect(page.locator(s)).toHaveCSS('opacity', '1');
});

test('скинути розділ, повернути як було, скинути все', async ({ page }) => {
  await still(page, { ...T, size: 1.5, bgSpeed: 3, latency: 200 });
  await tab(page, 'Текст');
  await btn(page, 'Скинути розділ').click();
  expect(await stored(page)).toMatchObject({ size: 1, bgSpeed: 3 });
  await btn(page, 'Повернути, як було').click();
  expect(await stored(page)).toMatchObject({ size: 1.5, bgSpeed: 3 });
  await tab(page, 'Інше');
  await btn(page, 'Скинути всі налаштування').click();
  expect(await stored(page)).toMatchObject({ size: 1.5 });
  await btn(page, 'Точно скинути все?').click();
  expect(await stored(page)).toMatchObject({ size: 1, bgSpeed: 1, latency: 0 });
});

test('очистити збережені тексти: власні лишаються', async ({ page }) => {
  await still(page, T);
  await tab(page, 'Інше');
  const count = (s: string) => page.locator('.field', { hasText: s }).locator('b');
  await expect(count('Збережені з LRCLIB')).not.toHaveText('0');
  await btn(page, 'Очистити збережені').click();
  await btn(page, 'Точно очистити?').click();
  await expect(count('Збережені з LRCLIB')).toHaveText('0');
});

test('окремо для горизонтального: розташування, а з другим перемикачем і кольори', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  const { api } = await still(page, T);
  await tab(page, 'Екран');
  await flip('Окремо для горизонтального')(page);
  await flip('Окремо також шрифт, кольори й фон')(page);
  await page.setViewportSize({ width: 852, height: 393 });
  await tab(page, 'Текст');
  await slide('Розмір', 0.7)(page);
  await both(pick('Активний рядок', 'Свій'), paint('Свій колір тексту', '#12ab34'))(page);
  await expect(line(page)).toHaveCSS('color', 'rgb(18, 171, 52)');
  await tab(page, 'Кнопки');
  await pick('Стиль кнопок', 'Заливка')(page);
  await page.setViewportSize({ width: 393, height: 852 });
  await expect(line(page)).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(page.locator('.player')).toHaveAttribute('data-btn', 'plain');
  await page.setViewportSize({ width: 852, height: 393 });
  await expect(line(page)).toHaveCSS('color', 'rgb(18, 171, 52)');
  await again(page, api);
  await expect(line(page)).toHaveCSS('color', 'rgb(18, 171, 52)');
  // Вимкнули: лишається те, що на екрані.
  await tab(page, 'Екран');
  await flip('Окремо для горизонтального')(page);
  await page.setViewportSize({ width: 393, height: 852 });
  await expect(line(page)).toHaveCSS('color', 'rgb(18, 171, 52)');
});

test('свій файл шрифту: хибний відхиляється', async ({ page }) => {
  await still(page, T);
  await tab(page, 'Текст');
  await pick('Шрифт', 'Свій файл')(page);
  const choose = page.waitForEvent('filechooser');
  await btn(page, 'Вибрати').click();
  await (await choose).setFiles([{ name: 'x.ttf', mimeType: 'font/ttf', buffer: Buffer.from('не шрифт') }]);
  await expect(page.locator('.toast')).toContainText('не схожий на шрифт');
});
