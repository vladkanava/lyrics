import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { btn, line, still, stored, tab } from './helpers';

const names = async (p: Page) => ((await stored(p, 'spivnyk.styles')) ?? []).map((s: { name: string }) => s.name);
const save = async (p: Page, name: string) => { await p.getByLabel('Назва пресета').fill(name); await btn(p, 'Зберегти').click(); };
const more = (p: Page, name: string) => btn(p, `Дії з пресетом «${name}»`).click();
const sizeNow = (p: Page) => p.evaluate(() => document.documentElement.style.getPropertyValue('--text-size'));
const feed = async (p: Page, body: string) => {
  const pick = p.waitForEvent('filechooser');
  await btn(p, 'Відкрити файл').click();
  await (await pick).setFiles([{ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(body) }]);
};

test('кожен готовий пресет застосовується й позначається', async ({ page }) => {
  const { errors } = await still(page, { mode: 'text' });
  await tab(page, 'Пресети');
  const seen = new Set<string>();
  for (const n of ['Кіно', 'Караоке', 'Платівка', 'Книжка', 'Ніч', 'Захід', 'Плакат', 'Галерея', 'Типовий']) {
    await page.locator('.tile', { hasText: n }).click();
    await expect(page.locator('.tile', { hasText: n })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.tile[aria-pressed="true"]')).toHaveCount(1);
    seen.add(JSON.stringify(await stored(page)));
  }
  expect(seen.size).toBe(9);
  expect(errors).toEqual([]);
});

test('свій пресет: зберегти, застосувати, оновити, перейменувати, дублювати, видалити', async ({ page }) => {
  await still(page, { mode: 'text', size: 1.3, buttons: 1.2 });
  await tab(page, 'Пресети');
  await save(page, 'Вечір');
  expect(await names(page)).toEqual(['Вечір']);
  // Така сама назва не затирає попередній.
  await save(page, 'вечір');
  expect(await names(page)).toEqual(['Вечір', 'вечір 2']);

  await btn(page, 'Ніч').click();
  expect(await sizeNow(page)).toBe('1');
  await btn(page, 'Вечір').click();
  expect(await sizeNow(page)).toBe('1.3');
  await expect(btn(page, 'Вечір')).toHaveAttribute('aria-pressed', 'true');

  // Оновити: записується теперішній вигляд.
  await tab(page, 'Текст');
  await page.getByRole('slider', { name: 'Розмір', exact: true }).fill('0.8');
  await tab(page, 'Пресети');
  await expect(btn(page, 'Вечір')).toHaveAttribute('aria-pressed', 'false');
  await more(page, 'Вечір');
  await btn(page, 'Оновити').click();
  await btn(page, 'Записати вигляд?').click();
  await expect(btn(page, 'Вечір')).toHaveAttribute('aria-pressed', 'true');

  await page.getByLabel('Нова назва').fill('Ранок');
  await btn(page, 'Перейменувати').click();
  expect(await names(page)).toEqual(['Ранок', 'вечір 2']);
  // Зайнята назва дістає номер.
  await page.getByLabel('Нова назва').fill('вечір 2');
  await btn(page, 'Перейменувати').click();
  await expect(page.locator('.toast')).toContainText('Така назва вже є');
  await page.getByLabel('Нова назва').fill('Ранок');
  await btn(page, 'Перейменувати').click();
  expect(await names(page)).toEqual(['Ранок', 'вечір 2']);

  await btn(page, 'Дублювати').click();
  expect(await names(page)).toEqual(['Ранок', 'Ранок копія', 'вечір 2']);

  // Видалення питає підтвердження і без нього нічого не робить.
  await btn(page, 'Видалити').click();
  expect(await names(page)).toHaveLength(3);
  await page.waitForTimeout(3700);
  await expect(btn(page, 'Видалити')).toBeVisible();
  await btn(page, 'Видалити').click();
  await btn(page, 'Точно видалити?').click();
  expect(await names(page)).toEqual(['Ранок', 'вечір 2']);

  await page.reload();
  await expect(line(page)).toBeVisible({ timeout: 9000 });
  await tab(page, 'Пресети');
  await btn(page, 'вечір 2').click();
  expect(await sizeNow(page)).toBe('1.3');
  await btn(page, 'Ранок').click();
  expect(await sizeNow(page)).toBe('0.8');
  expect((await stored(page)).buttons).toBe(1.2);
});

test('експорт і імпорт файлом; пошкоджені й чужі файли відхиляються', async ({ page }) => {
  await still(page, { mode: 'text', size: 1.3 });
  await tab(page, 'Пресети');
  await save(page, 'Перший');
  await btn(page, 'Плакат').click();
  await save(page, 'Другий');
  let wait = page.waitForEvent('download');
  await btn(page, 'Усі у файл').click();
  const all = await wait;
  expect(all.suggestedFilename()).toBe('Пресети Співника.json');
  const body = readFileSync((await all.path())!, 'utf8');
  await more(page, 'Перший');
  wait = page.waitForEvent('download');
  await btn(page, 'У файл').click();
  expect(JSON.parse(readFileSync((await (await wait).path())!, 'utf8')).presets).toHaveLength(1);

  await page.evaluate(() => localStorage.removeItem('spivnyk.styles'));
  await page.reload();
  await expect(line(page)).toBeVisible({ timeout: 9000 });
  await tab(page, 'Пресети');
  await feed(page, body);
  await expect(page.locator('.toast')).toContainText('Додано пресетів: 2.');
  await btn(page, 'Перший').click();
  expect(await sizeNow(page)).toBe('1.3');

  for (const [text, says] of [
    [body.slice(0, 200), 'Файл пошкоджено'],
    ['', 'Файл пошкоджено'],
    ['{"app":"інше"}', 'Це не файл пресетів'],
    ['[1,2]', 'Це не файл пресетів'],
    ['null', 'Це не файл пресетів'],
    ['{"app":"spivnyk","version":1,"own":[]}', 'Це копія текстів'],
    ['{"app":"spivnyk","kind":"presets","presets":[{"name":""},5,null]}', 'жодного цілого'],
  ]) {
    await feed(page, text);
    await expect(page.locator('.toast')).toContainText(says);
    expect(await names(page)).toHaveLength(2);
  }
  // Частково пошкоджений: ціле беремо, решту пропускаємо, шкідливі значення відкидаємо.
  await feed(page, JSON.stringify({ app: 'spivnyk', kind: 'presets', presets: [{ name: 'Цілий', look: { size: 99, colorOwn: 'url(x)', mode: 'text' } }, { name: 'Битий' }] }));
  await expect(page.locator('.toast')).toContainText('Додано пресетів: 1. Пропущено: 1.');
  await btn(page, 'Цілий').click();
  expect(await sizeNow(page)).toBe('2.5');
});

test('код пресета переноситься', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await still(page, { mode: 'text', size: 1.3 });
  await tab(page, 'Пресети');
  await save(page, 'Мій');
  await more(page, 'Мій');
  await btn(page, 'Копіювати код').click();
  test.skip(browserName !== 'chromium', 'буфер обміну читаємо лише в Chromium');
  const code = await page.evaluate(() => navigator.clipboard.readText());
  await btn(page, 'Ніч').click();
  await page.getByLabel('Код пресета').fill(code);
  await btn(page, 'Додати').click();
  expect(await sizeNow(page)).toBe('1.3');
  expect(await names(page)).toEqual(['Мій', 'Мій 2']);
});

test('пресет пам’ятає обидва положення', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await still(page, { mode: 'text' });
  await tab(page, 'Екран');
  await page.getByRole('switch', { name: 'Окремо для горизонтального' }).click();
  await page.setViewportSize({ width: 852, height: 393 });
  await page.getByRole('radio', { name: 'Обкладинка + текст' }).click();
  await tab(page, 'Пресети');
  await save(page, 'Два');
  await tab(page, 'Інше');
  await btn(page, 'Скинути всі налаштування').click();
  await btn(page, 'Точно скинути все?').click();
  await tab(page, 'Пресети');
  await btn(page, 'Два').click();
  await expect(page.locator('.player')).toHaveAttribute('data-mode', 'cover');
  await page.setViewportSize({ width: 393, height: 852 });
  await expect(page.locator('.player')).toHaveAttribute('data-mode', 'text');
});

test('налаштування й стилі з попередньої версії не губляться', async ({ page }) => {
  // Саме такі записи лишала версія від 17.12.2026.
  await still(page, {}, { raw: {
    'spivnyk.settings': { mode: 'cover', side: 'end', shape: 'vinyl', size: 1.25, weight: 600, color: 'own', colorOwn: '#ffd9a0', bgStyle: 'black', hideAfter: 0, keepTools: true, split: true, latency: 120, buttons: 1.1 },
    'spivnyk.settings.wide': { mode: 'text', align: 'center', size: 0.9 },
    'spivnyk.styles': [{ name: 'Старий стиль', look: { mode: 'text', size: 1.7, font: 'serif' } }],
  } });
  await expect(page.locator('.player')).toHaveAttribute('data-shape', 'vinyl');
  await expect(line(page)).toHaveCSS('color', 'rgb(255, 217, 160)');
  await tab(page, 'Рядки');
  await page.getByRole('slider', { name: 'Відстань між рядками' }).fill('2');
  expect(await stored(page)).toMatchObject({ side: 'end', shape: 'vinyl', weight: 600, bgStyle: 'black', keepTools: true, split: true, latency: 120, buttons: 1.1, colorOwn: '#ffd9a0' });
  expect(await stored(page, 'spivnyk.settings.wide')).toMatchObject({ align: 'center' });
  await tab(page, 'Пресети');
  await btn(page, 'Старий стиль').click();
  expect(await sizeNow(page)).toBe('1.7');
  // Звичок старий стиль не чіпає.
  expect(await stored(page)).toMatchObject({ latency: 120, keepTools: true, buttons: 1.1 });
});

test('зіпсовані налаштування не ламають застосунок', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('spivnyk.settings', '{"size":'); localStorage.setItem('spivnyk.styles', '{"a":1}'); });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.getByText('Мої тексти')).toBeVisible();
  expect(errors).toEqual([]);
});
