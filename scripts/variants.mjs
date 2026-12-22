// 10 варіантів головної: перевірка верстки на всіх розмірах, кожна кнопка й знімки. node scripts/variants.mjs [номер]
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { audit } from '../tests/e2e/audit.mjs';
mkdirSync('shots/variants', { recursive: true });
const file = new URL('../design/home-variants.html', import.meta.url).href;
const SIZES = [[320, 568], [568, 320], [375, 667], [667, 375], [393, 852], [852, 393], [440, 956], [956, 440], [820, 1180], [1180, 820], [1440, 900]];
const only = Number(process.argv[2] ?? 0);
const browser = await chromium.launch();
let bad = 0;
const page = await browser.newPage();
const say = (t) => { bad++; console.log(t); };
page.on('pageerror', (e) => say(`помилка: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && say(`консоль: ${m.text()}`));
page.on('request', (r) => r.url().startsWith('http') && say(`мережа: ${r.url()}`));
for (const [w, hgt] of SIZES) {
  await page.setViewportSize({ width: w, height: hgt });
  const phone = Math.min(w, hgt) >= 390 && Math.min(w, hgt) < 500;
  for (const live of [1, 0]) for (let n = 1; n <= 10; n++) {
    if (only && n !== only) continue;
    await page.goto('about:blank');
    await page.goto(`${file}?bare=1&live=${live}#${n}`);
    if (phone) await page.addStyleTag({ content: `.full .frame{${w < hgt ? '--st:59px;--sb:34px' : '--sl:59px;--sr:59px;--sb:21px'}}` });
    await page.waitForTimeout(80);
    const tag = `${w}x${hgt} №${n} ${live ? 'грає' : 'без Spotify'}`;
    for (const x of await page.evaluate(audit)) say(`${tag}: ${x}`);
    await page.screenshot({ path: `shots/variants/${n}-${live}-${w}x${hgt}.png` });
    if (w === 393) for (const btn of await page.locator('#app button').all()) {
      await btn.click();
      if (!(await page.locator('.say.on').count())) say(`${tag}: кнопка без дії ${await btn.innerText()}`);
    }
  }
}
await browser.close();
console.log(bad ? `Зауважень: ${bad}` : 'Зауважень нема');
