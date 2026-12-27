// Екран телевізора: друге вікно з ?tv=1. У браузері зв'язок іде через BroadcastChannel, в iOS — через місток.
import { expect, test, type Page } from '@playwright/test';
import { btn, line, still, stored, tab, watch, type Api } from './helpers';
import { mockApis, SONGS } from './mocks.mjs';

async function plug(phone: Page, size = { width: 1920, height: 1080 }): Promise<{ page: Page; errors: string[] }> {
  const page = await phone.context().newPage();
  const errors = watch(page);
  await mockApis(page);
  await page.setViewportSize(size);
  await page.goto('./?tv=1');
  return { page, errors };
}
const change = async (page: Page, api: Api, patch: object) => {
  Object.assign(api.state, patch);
  await page.evaluate(() => dispatchEvent(new Event('online')));
};

test('телевізор показує той самий рядок без кнопок; відключення посеред пісні нічого не ламає', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit від Playwright пригальмовує сторінку, що не спереду; у WebKit синхронність перевіряє ios/Tests');
  const { api, errors } = await still(page, { mode: 'text' });
  const tv = await plug(page);
  await expect(line(tv.page)).toHaveText((await line(page).textContent())!, { timeout: 9000 });
  await expect(page.getByText('Текст показано на телевізорі.')).toBeVisible();
  expect(await tv.page.locator('button, input, .tools, .transport').count()).toBe(0);
  await expect(tv.page.locator('.title')).toHaveText('Море на стінах');

  // Перемотка й відтворення: рядки міняються разом.
  api.state.set({ playing: true, position: 40.2 });
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect.poll(async () => (await line(page).getAttribute('data-i')) === (await line(tv.page).getAttribute('data-i')), { timeout: 9000 }).toBe(true);
  let same = 0;
  for (let i = 0; i < 20; i++) {
    const [a, b] = await Promise.all([page, tv.page].map((p) => p.evaluate(() => document.querySelector<HTMLElement>('.row.on')?.dataset.i ?? 'пауза')));
    if (a === b) same++;
    await page.waitForTimeout(250);
  }
  expect(same).toBeGreaterThanOrEqual(18);

  await tv.page.close();
  await expect(page.getByText('Телевізор відключено')).toBeVisible();
  await expect(line(page)).toBeVisible();
  const again = await plug(page);
  await expect(line(again.page)).toBeVisible({ timeout: 9000 });
  expect([...errors, ...tv.errors, ...again.errors]).toEqual([]);
});

test('окремі налаштування телевізора: розмір, макет і фон не чіпають телефона', async ({ page }) => {
  await still(page, { mode: 'text', size: 0.8 });
  const tv = await plug(page);
  await expect(line(tv.page)).toBeVisible({ timeout: 9000 });
  const size = (p: Page) => line(p).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const [phone, before] = [await size(page), await size(tv.page)];
  await tab(page, 'Телевізор');
  await expect(page.getByText('Підключено', { exact: true })).toBeVisible();
  await page.getByRole('slider', { name: 'Розмір тексту' }).fill('1.6');
  await expect.poll(() => size(tv.page)).toBeGreaterThan(before * 1.2);
  expect(await size(page)).toBeCloseTo(phone, 0);
  await page.getByRole('radiogroup', { name: 'Що видно' }).getByRole('radio', { name: 'Лише текст' }).click();
  await expect(tv.page.locator('.player')).toHaveAttribute('data-mode', 'text');
  await expect(tv.page.locator('.cover')).toBeHidden();

  await page.getByRole('switch', { name: 'Свій фон для телевізора' }).click();
  await btn(page, 'З кута').click();
  expect(await stored(page, 'spivnyk.tv')).toMatchObject({ size: 1.6, mode: 'text', tvBack: true, pivotX: 0, pivotY: 100 });
  expect((await stored(page)).pivotX ?? 50).toBe(50);
  // Телевізор нічого не записує сам: налаштування телефона лишаються як були.
  expect((await stored(page)).size).toBe(0.8);
  await btn(page, 'Скинути розділ').click();
  await expect.poll(() => size(tv.page)).toBeCloseTo(before, 0);
});

test('шрифт і кольори телевізор бере з телефона, а рядки — із зсувом пісні', async ({ page }) => {
  await still(page, { mode: 'text' });
  const tv = await plug(page);
  await expect(line(tv.page)).toBeVisible({ timeout: 9000 });
  await tab(page, 'Текст');
  await page.getByRole('radiogroup', { name: 'Шрифт' }).getByRole('radio', { name: 'Машинка' }).click();
  await expect(line(tv.page)).toHaveCSS('font-family', /mono/);
  await tab(page, 'Інше');
  const was = await line(tv.page).textContent();
  await page.getByRole('slider', { name: 'Затримка звуку' }).fill('1000');
  await expect(line(page)).not.toHaveText(was!);
  await expect(line(tv.page)).toHaveText((await line(page).textContent())!);
});

test('телевізор: зміна пісні, текст без часу, нема тексту, головна', async ({ page }) => {
  const { api } = await still(page, { mode: 'text' });
  const tv = await plug(page);
  await expect(line(tv.page)).toBeVisible({ timeout: 9000 });
  await change(page, api, { song: SONGS.plain });
  await expect(tv.page.locator('.plain').first()).toBeVisible({ timeout: 9000 });
  api.state.set({ playing: true, position: 120 });
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect.poll(() => tv.page.locator('.lyrics').evaluate((e) => e.scrollTop), { timeout: 9000 }).toBeGreaterThan(20);
  await change(page, api, { song: SONGS.none });
  await expect(tv.page.getByText('Тексту поки немає')).toBeVisible({ timeout: 9000 });
  expect(await tv.page.locator('button').count()).toBe(0);
  await page.mouse.move(200, 200);
  await btn(page, 'На головну').click();
  await expect(tv.page.getByText('Увімкни пісню на iPhone')).toBeVisible();
  // Те саме після пісні з рядками: старі рядки не мають лишитися.
  await change(page, api, { song: SONGS.first });
  await btn(page, /^Слова/).click();
  await expect(line(tv.page)).toBeVisible({ timeout: 9000 });
  await page.mouse.move(300, 300);
  await btn(page, 'На головну').click();
  await expect(tv.page.getByText('Увімкни пісню на iPhone')).toBeVisible();
  await expect(tv.page.locator('.row')).toHaveCount(0);
});
