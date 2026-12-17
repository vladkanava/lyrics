// Знімки екранів для перегляду очима: node scripts/shots.mjs [фільтр]. Потрібен запущений preview на 4173.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { mockApis, LYRICS } from '../tests/e2e/mocks.mjs';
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
  spotify: async (p) => { await p.getByText('Підключити Spotify').click(); await p.waitForTimeout(900); },
  demo: async (p) => { await p.getByText('Подивитися, як це виглядає').click(); await p.waitForTimeout(2600); },
};
async function start(p, mode) {
  await p.evaluate((m) => localStorage.setItem('spivnyk.settings', JSON.stringify({ mode: m })), mode);
  await p.reload();
  await p.locator('.row.on').waitFor({ timeout: 9000 });
  await p.waitForTimeout(1800);
}
for (const [name, run] of Object.entries(cases)) {
  for (const [s, [width, height, dpr]] of Object.entries(SIZES)) {
    const id = `${name}-${s}`;
    if (!id.includes(only)) continue;
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Math.min(dpr, 2), hasTouch: s !== 'd', isMobile: s !== 'd', locale: 'uk-UA', serviceWorkers: 'block' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(id, 'ПОМИЛКА', e.message));
    const api = await mockApis(p, { signedIn: !['home', 'spotify', 'demo'].includes(name) });
    api.state.position = 24.4;
    await p.goto('http://127.0.0.1:4173/lyrics/');
    await run(p).catch((e) => console.log(id, e.message.split('\n')[0]));
    await p.screenshot({ path: `shots/${id}.png` });
    await ctx.close();
  }
}
await browser.close();
void LYRICS;
