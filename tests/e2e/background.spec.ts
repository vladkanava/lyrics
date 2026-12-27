// Фон з обкладинки: центр обертання, вибір точки, пресети, збереження, поворот екрана.
import { expect, test, type Page } from '@playwright/test';
import { again, btn, still, stored, tab } from './helpers';

const T = { mode: 'text', bgStyle: 'spin' };
const group = (p: Page, name: string) => p.getByRole('radiogroup', { name, exact: true });

/** Кольори фону в заданих точках (у частках екрана), без інтерфейсу. */
async function colors(page: Page, points: [number, number][]): Promise<number[][]> {
  const png = (await page.screenshot({ scale: 'css' })).toString('base64');
  return page.evaluate(async ([b64, pts]) => {
    const i = new Image();
    i.src = `data:image/png;base64,${b64}`;
    await i.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [i.width, i.height];
    const x = c.getContext('2d')!;
    x.drawImage(i, 0, 0);
    return pts.map(([u, v]) => [...x.getImageData(Math.min(c.width - 3, Math.max(0, Math.round(u * c.width - 1))), Math.min(c.height - 3, Math.max(0, Math.round(v * c.height - 1))), 1, 1).data].slice(0, 3));
  }, [png, points] as const);
}
const hide = (page: Page) => page.addStyleTag({ content: '#app, dialog { opacity: 0 !important; transition: none !important } dialog::backdrop { background: none !important }' });
const spread = (v: number[][]) => Math.max(...[0, 1, 2].map((c) => Math.max(...v.map((x) => x[c])) - Math.min(...v.map((x) => x[c]))));

for (const bgStyle of ['spin', 'flow']) {
  for (const [name, x, y] of [['центр', 50, 50], ['кут', 0, 100], ['своя точка', 70, 30]] as const) {
    test(`${bgStyle}: нерухома лише точка обертання — ${name}`, async ({ page, browserName }) => {
      test.skip(browserName === 'webkit', 'WebKit від Playwright на сервері не малює WebGL');
      const { api } = await still(page, { ...T, bgStyle, bgSpeed: 4, bgBlur: 0.1, bgVignette: 0, bgBrightness: 0.8, pivotX: x, pivotY: y });
      api.state.set({ playing: true });
      await hide(page);
      await page.waitForTimeout(2600);
      const far: [number, number] = [x > 50 ? 0.15 : 0.85, y > 50 ? 0.15 : 0.85];
      const seen: number[][][] = [];
      for (let i = 0; i < 8; i++) {
        seen.push(await colors(page, [[x / 100, y / 100], far]));
        await page.waitForTimeout(500);
      }
      const [pivot, other] = [0, 1].map((n) => spread(seen.map((s) => s[n])));
      expect(other, 'далека точка має змінюватися').toBeGreaterThan(25);
      expect(pivot, `центр обертання має стояти (далека: ${other})`).toBeLessThan(Math.min(16, other / 2));
    });
  }
}

test('точка: готові положення, перетягування й повзунки; усе переживає перезапуск', async ({ page }) => {
  const { api, errors } = await still(page, T);
  await tab(page, 'Фон');
  const pad = group(page, 'Центр обертання');
  await expect(pad.getByRole('radio', { name: 'Центр', exact: true })).toBeChecked();
  await pad.getByRole('radio', { name: 'Правий нижній кут' }).click();
  expect(await stored(page)).toMatchObject({ pivotX: 100, pivotY: 100, coverX: 50, coverY: 50 });
  await expect(page.getByRole('slider', { name: 'Центр обертання: X' })).toHaveValue('100');

  await pad.scrollIntoViewIfNeeded();
  const b = (await pad.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.4, { steps: 4 });
  await page.mouse.move(b.x + b.width * 0.25, b.y + b.height * 0.3, { steps: 4 });
  await page.mouse.up();
  const got = await stored(page);
  expect(Math.abs(got.pivotX - 25)).toBeLessThanOrEqual(1);
  expect(Math.abs(got.pivotY - 30)).toBeLessThanOrEqual(1);
  await expect(pad.getByRole('radio', { checked: true })).toHaveCount(0);

  await page.getByRole('slider', { name: 'Розташування обкладинки: Y' }).fill('0');
  await expect(group(page, 'Розташування обкладинки').getByRole('radio', { name: 'Верхній край' })).toBeChecked();
  await group(page, 'Напрямок обертання').getByRole('radio', { name: 'Проти' }).click();
  const before = await stored(page);
  await again(page, api);
  expect(await stored(page)).toEqual(before);
  await tab(page, 'Фон');
  await expect(group(page, 'Напрямок обертання').getByRole('radio', { name: 'Проти' })).toBeChecked();
  await expect(page.getByRole('slider', { name: 'Розташування обкладинки: Y' })).toHaveValue('0');
  expect(errors).toEqual([]);
});

test('готові й власні фони та «Скинути»', async ({ page }) => {
  const { api } = await still(page, { ...T, size: 1.3 });
  await tab(page, 'Фон');
  await btn(page, 'З кута').click();
  await expect(btn(page, 'З кута')).toHaveAttribute('aria-pressed', 'true');
  expect(await stored(page)).toMatchObject({ pivotX: 0, pivotY: 100, size: 1.3 });
  await page.getByLabel('Назва фону').fill('Мій кут');
  await btn(page, 'Зберегти').click();
  await btn(page, 'Скинути розділ').click();
  expect(await stored(page)).toMatchObject({ pivotX: 50, pivotY: 50, size: 1.3 });
  await again(page, api);
  await tab(page, 'Фон');
  await btn(page, 'Мій кут').click();
  expect(await stored(page)).toMatchObject({ pivotX: 0, pivotY: 100 });
  await btn(page, 'Видалити фон «Мій кут»').click();
  await expect(btn(page, 'Мій кут')).toHaveCount(0);
});

test('окремий фон для вертикального й горизонтального', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await still(page, T);
  await tab(page, 'Фон');
  await page.getByRole('switch', { name: 'Окремий фон для горизонтального' }).click();
  await page.setViewportSize({ width: 852, height: 393 });
  await tab(page, 'Фон');
  await group(page, 'Центр обертання').getByRole('radio', { name: 'Лівий край' }).click();
  await expect(page.getByRole('slider', { name: 'Центр обертання: X' })).toHaveValue('0');
  await page.setViewportSize({ width: 393, height: 852 });
  await expect(page.getByRole('slider', { name: 'Центр обертання: X' })).toHaveValue('50');
  await page.setViewportSize({ width: 852, height: 393 });
  await expect(page.getByRole('slider', { name: 'Центр обертання: X' })).toHaveValue('0');
});

test('«Зменшення руху» зупиняє обертання й пояснює це', async ({ page, browserName }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { api } = await still(page, { ...T, bgSpeed: 4 });
  await tab(page, 'Фон');
  await expect(page.getByText('Обертання зараз вимкнено')).toBeVisible();
  if (browserName === 'webkit') return;
  api.state.set({ playing: true });
  await hide(page);
  await page.waitForTimeout(2300);
  const a = await colors(page, [[0.2, 0.2], [0.8, 0.7]]);
  await page.waitForTimeout(1200);
  const b = await colors(page, [[0.2, 0.2], [0.8, 0.7]]);
  for (const i of [0, 1]) expect(spread([a[i], b[i]])).toBeLessThan(3);
});

test('швидка зміна пісень і поворот екрана не дають стрибка фону', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit від Playwright на сервері не малює WebGL');
  const { SONGS } = await import('./mocks.mjs');
  const { api } = await still(page, { ...T, bgSpeed: 1, bgBlur: 0.6 });
  api.state.set({ playing: true });
  await hide(page);
  // Середній колір полотна щокадру: стрибок — це велика різниця між сусідніми кадрами.
  await page.evaluate(() => {
    const w = window as unknown as { jumps: number[]; stop: boolean };
    w.jumps = [];
    const src = document.querySelector('canvas')!;
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    const draw = WebGLRenderingContext.prototype.drawArrays;
    let last: Uint8ClampedArray | null = null;
    let at = 0;
    WebGLRenderingContext.prototype.drawArrays = function (...a) {
      draw.apply(this, a);
      x.drawImage(src, 0, 0, 4, 4);
      const now = x.getImageData(0, 0, 4, 4).data;
      const t = performance.now();
      if (last) w.jumps.push(Math.max(...now.map((v, i) => Math.abs(v - last![i]))) / Math.max(1, (t - at) / 33));
      [last, at] = [now, t];
    };
  });
  const list = Object.values(SONGS) as unknown[];
  for (let i = 1; i < 5; i++) {
    (api.state as { song: unknown }).song = list[i % list.length];
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(2200);
  const jumps = await page.evaluate(() => (window as unknown as { jumps: number[] }).jumps);
  expect(jumps.length).toBeGreaterThan(20);
  expect(Math.max(...jumps)).toBeLessThan(24);
});
