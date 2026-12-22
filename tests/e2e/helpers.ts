import { expect, type Page } from '@playwright/test';
import { mockApis, SONGS } from './mocks.mjs';

export const line = (p: Page) => p.locator('.row.on');
export const btn = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
export type Api = Awaited<ReturnType<typeof mockApis>>;

/** Помилки сторінки й консолі, крім відповіді 404 від LRCLIB («такого запису нема») та обірваних нами самими запитів. */
export function watch(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (/status of (404|401|403|400|429)|Failed to load resource|net::ERR|WebGL|GL Driver|Service Worker|Офлайн-режим|due to access control|Could not connect/i.test(m.text())) return;
    errors.push(m.text());
  });
  return errors;
}

/** Відкриває застосунок із піснею на паузі, щоб рядки не змінювалися під час перевірки. */
export async function still(page: Page, settings: object = {}, o: { position?: number; song?: unknown; raw?: Record<string, unknown> } = {}): Promise<{ api: Api; errors: string[] }> {
  const errors = watch(page);
  const api = await mockApis(page);
  api.state.position = o.position ?? 24.4;
  (api.state as { song: unknown }).song = o.song ?? SONGS.first;
  await page.addInitScript(([s, raw]) => {
    if (localStorage.getItem('spivnyk.settings')) return;
    localStorage.setItem('spivnyk.settings', JSON.stringify(s));
    for (const [k, v] of Object.entries(raw)) localStorage.setItem(k, JSON.stringify(v));
  }, [{ hideAfter: 0, ...settings }, o.raw ?? {}] as const);
  await page.goto('./');
  await expect(page.locator('.player')).toBeVisible({ timeout: 9000 });
  if ((o.song ?? SONGS.first) === SONGS.first) await expect(line(page)).toBeVisible({ timeout: 9000 });
  api.state.set({ playing: false });
  await expect(page.locator('#app')).toHaveClass(/paused/, { timeout: 9000 });
  return { api, errors };
}

/** Перезавантажує сторінку й повертає пісню: на паузі після запуску застосунок лишається на головній. */
export async function again(page: Page, api: Api): Promise<void> {
  api.state.set({ playing: true });
  await page.reload();
  await expect(line(page)).toBeVisible({ timeout: 9000 });
}

export async function tab(page: Page, name: string): Promise<void> {
  if (!(await page.locator('dialog.tune[open]').count())) await btn(page, 'Налаштування').click();
  await page.getByRole('tab', { name, exact: true }).click();
}

export const stored = (page: Page, key = 'spivnyk.settings') => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
