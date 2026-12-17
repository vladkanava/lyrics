// Знімки панелі налаштувань і готових стилів: node scripts/looks.mjs [фільтр]. Потрібен запущений preview на 4173.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { mockApis } from '../tests/e2e/mocks.mjs';
mkdirSync('shots', { recursive: true });
const only = process.argv[2] ?? '';
const SIZES = { v: [440, 956], h: [956, 440], d: [1920, 1080] };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [s, [width, height]] of Object.entries(SIZES)) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: s !== 'd', isMobile: s !== 'd', locale: 'uk-UA', serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(s, 'ПОМИЛКА', e.message));
  const api = await mockApis(p, {});
  const start = async (look) => {
    api.state.position = 24.4;
    await p.goto('http://127.0.0.1:4173/lyrics/');
    await p.evaluate((l) => localStorage.setItem('spivnyk.settings', JSON.stringify({ hideAfter: 0, ...l })), look);
    await p.reload();
    await p.locator('.row.on').first().waitFor({ timeout: 9000 });
    await p.waitForTimeout(1500);
  };
  for (const [id, label] of [['styles', 'Стилі'], ['layout', 'Екран'], ['text', 'Текст'], ['lines', 'Рядки'], ['back', 'Тло'], ['control', 'Керування'], ['more', 'Інше']]) {
    if (!`tab-${id}-${s}`.includes(only)) continue;
    await start({ mode: s === 'v' ? 'text' : 'cover' });
    await p.getByRole('button', { name: 'Налаштування' }).click();
    await p.getByRole('tab', { name: label }).click();
    await p.waitForTimeout(1100);
    await p.screenshot({ path: `shots/tab-${id}-${s}.png` });
  }
  for (const [i, name] of ['Типовий', 'Кіно', 'Караоке', 'Платівка', 'Книжка', 'Ніч'].entries()) {
    if (!`style-${i}-${s}`.includes(only)) continue;
    await start({ mode: s === 'v' ? 'text' : 'cover' });
    await p.getByRole('button', { name: 'Налаштування' }).click();
    await p.getByRole('tab', { name: 'Стилі' }).click();
    await p.getByRole('button', { name }).click();
    await p.getByRole('button', { name: 'Закрити' }).click();
    await p.waitForTimeout(1300);
    await p.screenshot({ path: `shots/style-${i}-${s}.png` });
  }
  await ctx.close();
}
await browser.close();
