// Знімки екранів для перегляду очима: node scripts/shots.mjs [фільтр]. Потрібен запущений preview на 4173.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { mockApis, SONGS } from '../tests/e2e/mocks.mjs';
mkdirSync('shots', { recursive: true });
const only = process.argv[2] ?? '';
const SIZES = { v: [440, 956, 3], h: [956, 440, 3], d: [1920, 1080, 1] };
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const cases = {
  home: async () => {},
  text: async (p) => start(p, 'text'),
  textidle: async (p) => { await start(p, 'text'); await p.waitForTimeout(4600); },
  cover: async (p) => start(p, 'cover'),
  settings: async (p) => { await start(p, 'cover'); await p.getByRole('button', { name: 'Налаштування' }).click(); await p.waitForTimeout(900); },
  spotify: async (p) => { await p.getByRole('button', { name: /^Spotify/ }).click(); await p.waitForTimeout(900); },
  white: async (p) => { await start(p, 'cover', SONGS.plain, '.plain'); },
  none: async (p) => { await start(p, 'cover', SONGS.none, '.message-box'); },
  song: async (p) => { await start(p, 'text'); await p.getByRole('button', { name: 'Текст пісні' }).click(); await p.waitForTimeout(900); },
  search: async (p) => { await p.getByRole('button', { name: /^Знайти/ }).click(); await p.getByLabel('Назва').fill('пісня'); await p.keyboard.press('Enter'); await p.waitForTimeout(1200); },
  sync: async (p) => {
    await p.getByRole('button', { name: /^Тексти/ }).click();
    await p.getByRole('button', { name: 'Додати текст' }).click();
    await p.getByLabel('Назва').fill('Моя пісня');
    await p.getByLabel('Слова').fill('перший рядок\nдругий рядок, трохи довший за інші, щоб перенісся\nтретій рядок\nчетвертий\nп’ятий\nшостий');
    await p.screenshot({ path: `shots/add-${p.viewportSize().width}.png` });
    await p.getByRole('button', { name: 'Зберегти й синхронізувати' }).click();
    const d = p.getByRole('dialog', { name: 'Синхронізація' });
    await d.getByRole('button', { name: 'Грати' }).click();
    await p.waitForTimeout(900);
    await d.locator('.sync-tap').click();
    await p.waitForTimeout(600);
    await d.locator('.sync-tap').click();
    await p.waitForTimeout(900);
  },
  demo: async (p) => { await p.getByRole('button', { name: /^Приклад/ }).click(); await p.waitForTimeout(2600); },
};
let api;
async function start(p, mode, song, sel = '.row.on') {
  if (song) api.state.song = song;
  await p.evaluate((m) => localStorage.setItem('spivnyk.settings', JSON.stringify({ mode: m })), mode);
  await p.reload();
  await p.locator(sel).first().waitFor({ timeout: 9000 });
  await p.waitForTimeout(1800);
}
for (const [name, run] of Object.entries(cases)) {
  for (const [s, [width, height, dpr]] of Object.entries(SIZES)) {
    const id = `${name}-${s}`;
    if (!id.includes(only)) continue;
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Math.min(dpr, 2), hasTouch: s !== 'd', isMobile: s !== 'd', locale: 'uk-UA', serviceWorkers: 'block' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(id, 'ПОМИЛКА', e.message));
    api = await mockApis(p, { signedIn: !['home', 'spotify', 'demo', 'search', 'sync'].includes(name) });
    api.state.position = 24.4;
    await p.goto('http://127.0.0.1:4173/lyrics/');
    await run(p).catch((e) => console.log(id, e.message.split('\n')[0]));
    await p.screenshot({ path: `shots/${id}.png` });
    await ctx.close();
  }
}
await browser.close();
