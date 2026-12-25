// Усі екрани на всіх розмірах: знімки в shots/screens і перевірка верстки (tests/e2e/audit.mjs).
// node scripts/screens.mjs [фільтр екрана] [фільтр розміру]. Потрібен запущений preview на 4173.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { audit } from '../tests/e2e/audit.mjs';
import { mockApis, SONGS } from '../tests/e2e/mocks.mjs';

const OUT = 'shots/screens';
mkdirSync(OUT, { recursive: true });
const [only = '', onlySize = ''] = process.argv.slice(2);
export const SIZES = [[320, 568], [568, 320], [375, 667], [667, 375], [393, 852], [852, 393], [440, 956], [956, 440], [820, 1180], [1180, 820], [1440, 900]];
const URL_ = 'http://127.0.0.1:4173/lyrics/';
/** Виріз і нижня смуга, як на iPhone. */
const safe = (w, h) => (Math.min(w, h) >= 390 && Math.min(w, h) < 500 ? (w < h ? '--st:59px;--sb:34px;--sl:0px;--sr:0px' : '--st:0px;--sb:21px;--sl:62px;--sr:62px') : '--st:0px');

const play = (settings, song = SONGS.first, sel = '.row.on', position = 24.4) => ({ settings, song, sel, position, signed: true });
const panel = (tab) => async (p) => { await p.getByRole('button', { name: 'Налаштування' }).click(); await p.getByRole('tab').nth(tab).click(); await p.waitForTimeout(700); };
const long = { cover: play({ mode: 'cover' }, SONGS.long, '.row.on', 5), text: play({ mode: 'text' }, SONGS.long, '.row.on', 5) };
const CASES = {
  home: {},
  'home-live': { signed: true, song: SONGS.long, position: 5, run: async (p) => { await p.locator('.row.on').waitFor(); await p.getByRole('button', { name: 'На головну' }).click(); } },
  cover: play({ mode: 'cover' }),
  text: play({ mode: 'text' }),
  'cover-long': long.cover,
  'text-long': long.text,
  'cover-min': play({ mode: 'cover', size: 0.5 }, SONGS.long, '.row.on', 25),
  'cover-max': play({ mode: 'cover', size: 2.5 }, SONGS.long, '.row.on', 5),
  'text-min': play({ mode: 'text', size: 0.5 }, SONGS.long, '.row.on', 25),
  'text-max': play({ mode: 'text', size: 2.5 }, SONGS.long, '.row.on', 5),
  'cover-white': play({ mode: 'cover' }, { ...SONGS.first, album: { name: 'Біла', images: [{ url: 'https://i.scdn.co/image/cover-white', width: 640 }] } }),
  'text-plain': play({ mode: 'text' }, SONGS.plain, '.plain'),
  'cover-none': play({ mode: 'cover' }, SONGS.none, '.message-box'),
  'text-none': play({ mode: 'text' }, SONGS.none, '.message-box'),
  ...Object.fromEntries(Array.from({ length: Number(process.env.TABS ?? 8) }, (_, i) => [`tab-${i}`, { ...play({ mode: 'cover' }), run: panel(i), scroll: true }])),
  song: { ...play({ mode: 'text' }), run: async (p) => { await p.getByRole('button', { name: 'Текст пісні' }).click(); } },
  spotify: { run: async (p) => { await p.getByRole('button', { name: /^Spotify/ }).click(); }, scroll: true },
  search: { run: async (p) => { await p.getByRole('button', { name: /^Знайти/ }).click(); await p.getByLabel('Назва').fill('перепрограмовування'); await p.keyboard.press('Enter'); await p.locator('.result').first().waitFor(); } },
  add: { run: async (p) => { await p.getByRole('button', { name: /^Тексти/ }).click(); await p.getByRole('button', { name: 'Додати текст' }).click(); }, scroll: true },
  library: { run: async (p) => {
    await p.getByRole('button', { name: /^Тексти/ }).click(); await p.getByRole('button', { name: 'Додати текст' }).click();
    await p.getByLabel('Назва').fill('Електрогідродинамічне перепрограмовування водосховища'); await p.getByLabel('Виконавець').fill('Всеукраїнське Об’єднання Експериментальних Виконавців'); await p.getByLabel('Слова').fill('[00:00.00]слова');
    await p.getByRole('button', { name: 'Зберегти', exact: true }).click(); await p.locator('.result').waitFor();
  } },
  sync: { run: async (p) => {
    await p.getByRole('button', { name: /^Тексти/ }).click(); await p.getByRole('button', { name: 'Додати текст' }).click();
    await p.getByLabel('Назва').fill('Моя пісня'); await p.getByLabel('Слова').fill('перший рядок\nдругий рядок, трохи довший за інші, щоб перенісся\nтретій рядок\nчетвертий\nп’ятий');
    await p.getByRole('button', { name: 'Зберегти й синхронізувати' }).click();
    const d = p.getByRole('dialog', { name: 'Синхронізація' }); await d.getByRole('button', { name: 'Грати' }).click(); await p.waitForTimeout(700); await d.locator('.sync-tap').click();
  } },
};

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0;
const jobs = SIZES.flatMap((s) => Object.entries(CASES).map(([n, c]) => [n, c, s])).filter(([n, , [w, h]]) => (!only || new RegExp(only).test(n)) && `${w}x${h}`.includes(onlySize));
const worker = async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) {
    const [name, c, [width, height]] = job;
    const touch = width !== 1440;
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: touch, isMobile: touch, locale: 'uk-UA', serviceWorkers: 'block' });
    const p = await ctx.newPage();
    const found = [];
    p.on('pageerror', (e) => found.push(`помилка: ${e.message}`));
    p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GL Driver|WebGL|swiftshader|Service Worker|Офлайн-режим|status of 404/i.test(m.text()) && found.push(`консоль: ${m.text()}`));
    const api = await mockApis(p, { signedIn: Boolean(c.signed) });
    if (c.song) api.state.song = c.song;
    api.state.position = c.position ?? 0;
    await p.addInitScript((s) => {
      if (s && !localStorage.getItem('spivnyk.settings')) localStorage.setItem('spivnyk.settings', JSON.stringify({ hideAfter: 0, ...s }));
    }, c.settings ?? null);
    try {
      await p.goto(URL_);
      await p.addStyleTag({ content: `:root{${safe(width, height)}}` });
      if (c.sel) await p.locator(c.sel).first().waitFor({ timeout: 9000 });
      if (c.run) await c.run(p);
      await p.waitForTimeout(1100);
      await p.screenshot({ path: `${OUT}/${name}-${width}x${height}.png` });
      found.push(...(await p.evaluate(audit)));
      if (c.scroll) {
        await p.evaluate(() => { const b = [...document.querySelectorAll('.sheet-body')].at(-1); b.scrollTop = 1e6; });
        await p.waitForTimeout(150);
        await p.screenshot({ path: `${OUT}/${name}-end-${width}x${height}.png` });
        found.push(...(await p.evaluate(audit)));
      }
    } catch (e) {
      found.push(`збій: ${e.message.split('\n')[0]}`);
    }
    for (const f of new Set(found)) { bad++; console.log(`${width}x${height} ${name}: ${f}`); }
    await ctx.close();
  }
};
await Promise.all([worker(), worker()]);
await browser.close();
console.log(bad ? `Зауважень: ${bad}` : 'Зауважень нема');
process.exit(bad ? 1 : 0);
