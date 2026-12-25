// Решта кнопок із TESTING.md: вікно Spotify, черга, картка своїх файлів, синхронізація.
import { expect, test } from '@playwright/test';
import { btn, line, watch } from './helpers';
import { mockApis } from './mocks.mjs';

const CLIENT = '0'.repeat(32);

test('вікно Spotify: стан, від’єднання, адреса, вхід за посиланням з іншого вікна', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors = watch(page);
  const api = await mockApis(page);
  api.state.mode = 'empty';
  await page.goto('./');
  await page.locator('.poster button', { hasText: 'Spotify' }).first().click();
  await expect(page.getByText('Підключено, музика не грає')).toBeVisible({ timeout: 7000 });
  await btn(page, 'Від’єднати').click();
  await btn(page, 'Точно від’єднати?').click();
  await expect(page.getByLabel('Client ID')).toHaveValue(CLIENT);
  expect(await page.evaluate(() => localStorage.getItem('spivnyk.spotify.tokens'))).toBeNull();
  if (browserName === 'chromium') {
    await btn(page, 'Скопіювати').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('http://127.0.0.1:4173/lyrics/');
  }
  // Посилання після входу, відкритого в іншому вікні.
  await page.getByText('Вхід відкрився в іншому вікні?').click();
  await page.getByLabel('Посилання після входу').fill('https://example.com/');
  await btn(page, 'Завершити вхід').click();
  await expect(page.getByText('Це посилання не підходить')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('spivnyk.spotify.pending', JSON.stringify({ verifier: 'v'.repeat(50), state: 'abc' })));
  await page.getByLabel('Посилання після входу').fill('http://127.0.0.1:4173/lyrics/?code=1&state=abc');
  await btn(page, 'Завершити вхід').click();
  await expect(page.locator('.toast')).toContainText('Spotify підключено');
  expect(errors).toEqual([]);
});

test('черга: прибрати, додати, наступна й попередня; картка повертає до своїх файлів', async ({ page }) => {
  const errors = watch(page);
  await mockApis(page, { signedIn: false });
  await page.addInitScript(() => localStorage.setItem('spivnyk.settings', '{"hideAfter":0}'));
  await page.goto('./');
  let choose = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^Музика/ }).click();
  await (await choose).setFiles(['tests/fixtures/one.mp3', 'tests/fixtures/two.mp3']);
  const title = page.locator('.player .title');
  await expect(title).toHaveText('Вигадана пісня', { timeout: 8000 });
  await btn(page, 'Наступна').click();
  await expect(title).toHaveText('Друга пісня');
  await btn(page, 'Попередня').click();
  await expect(title).toHaveText('Вигадана пісня');
  await btn(page, 'Черга').click();
  await expect(page.locator('.own-row')).toHaveCount(2);
  await btn(page, 'Прибрати «Друга пісня»').click();
  await expect(page.locator('.own-row')).toHaveCount(1);
  choose = page.waitForEvent('filechooser');
  await btn(page, 'Додати ще файли').click();
  await (await choose).setFiles(['tests/fixtures/two.mp3']);
  await expect(page.locator('.own-row')).toHaveCount(2);
  await btn(page, 'Закрити').click();
  await btn(page, 'На головну').click();
  await page.locator('.poster button', { hasText: 'Назад' }).click();
  await expect(title).toHaveText('Вигадана пісня');
  await expect(btn(page, 'Черга')).toBeVisible();
  expect(errors).toEqual([]);
});

test('синхронізація: пауза ставить кінець рядка, −3 с, повернення до рядка', async ({ page }) => {
  await mockApis(page, { signedIn: false });
  await page.goto('./');
  await page.getByRole('button', { name: /^Тексти/ }).click();
  await btn(page, 'Додати текст').click();
  await page.getByLabel('Назва').fill('Пауза');
  await page.getByLabel('Слова').fill('один\nдва');
  await btn(page, 'Зберегти й синхронізувати').click();
  const d = page.getByRole('dialog', { name: 'Синхронізація' });
  await d.locator('.sync-tap').click();
  await expect(page.locator('.toast')).toContainText('Спершу ввімкни пісню');
  await d.getByRole('button', { name: 'Грати' }).click();
  await page.waitForTimeout(500);
  await d.locator('.sync-tap').click();
  await page.waitForTimeout(400);
  await d.getByRole('button', { name: 'Пауза', exact: true }).last().click();
  await expect(d.getByRole('button', { name: 'Пауза', exact: true }).last()).toBeDisabled();
  await page.waitForTimeout(600);
  await d.locator('.sync-tap').click();
  await d.locator('.sync-row').first().click();
  await expect(d.locator('.sync-row').first()).toHaveClass(/next/);
  await page.waitForTimeout(300);
  await d.locator('.sync-tap').click();
  await page.waitForTimeout(500);
  await d.getByRole('button', { name: 'Пауза', exact: true }).last().click();
  await page.waitForTimeout(500);
  await d.locator('.sync-tap').click();
  // У повільному браузері могло минути більше трьох секунд.
  for (let i = 0; i < 6; i++) await d.getByRole('button', { name: '−3 с' }).click();
  await expect(d.locator('.sync-clock')).toHaveText('0:00');
  await d.getByRole('button', { name: 'Зберегти' }).click();
  await expect(page.locator('.toast')).toContainText('Пісня тепер іде в такт');
  const saved = await page.evaluate(() => new Promise<string>((r) => { const q = indexedDB.open('spivnyk'); q.onsuccess = () => { const g = q.result.transaction('own').objectStore('own').getAll(); g.onsuccess = () => r(g.result[0].synced); }; }));
  expect(saved.trim().split('\n').map((l) => l.replace(/^\[.*?\] ?/, ''))).toEqual(['один', '', 'два']);
  await expect(line(page)).toBeVisible();
});
