// Малює PNG-іконки з public/icons/icon.svg: node scripts/icons.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const svg = readFileSync('public/icons/icon.svg', 'utf8');
const square = svg.replace('rx="114"', 'rx="0"');
const browser = await chromium.launch();
for (const [name, size, art, scale] of [
  ['apple-touch-icon', 180, square, 1], ['icon-192', 192, svg, 1], ['icon-512', 512, svg, 1], ['maskable-512', 512, square, 1],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size * scale}px;height:${size * scale}px}</style>${art}`);
  await page.screenshot({ path: `public/icons/${name}.png`, omitBackground: true });
}
await browser.close();
