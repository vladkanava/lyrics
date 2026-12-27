// Застосунок усередині iOS-оболонки: місток підмінено, решта справжня. Сам місток перевіряє ios/Tests.
import { expect, test, type Page } from '@playwright/test';
import { btn, line, stored, watch } from './helpers';
import { mockApis } from './mocks.mjs';

type Call = { name: string; args: Record<string, unknown> };
async function shell(page: Page, o: { backup?: string; auth?: 'ok' | 'cancel' | 'forged' } = {}) {
  const errors = watch(page);
  const api = await mockApis(page, { signedIn: false });
  await page.addInitScript((o) => {
    const calls: unknown[] = [];
    const reply: Record<string, (a: Record<string, string>) => unknown> = {
      restore: () => o.backup ?? null,
      display: () => ({ connected: false }),
      auth: ({ url }) => {
        if (o.auth === 'cancel') throw new Error('cancel');
        const state = o.auth === 'forged' ? 'чужий' : new URL(url).searchParams.get('state')!;
        return `com.vladkanava.lyrics://callback?code=c0de&state=${encodeURIComponent(state)}`;
      },
      token: () => ({ status: 200, text: JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_in: 3600 }) }),
      pick: () => [{ name: 'пісня.lrc', type: 'text/plain', url: 'data:text/plain,%5B00:01.00%5Dabc' }],
    };
    Object.assign(window, { calls, webkit: { messageHandlers: { spivnyk: { postMessage: async (m: { name: string; args: Record<string, string> }) => { calls.push(m); return reply[m.name]?.(m.args) ?? null; } } } } });
  }, o);
  await page.goto('./');
  const calls = (name: string) => page.evaluate((n) => (window as unknown as { calls: Call[] }).calls.filter((c) => c.name === n), name);
  return { api, errors, calls };
}
const signIn = async (page: Page) => {
  await btn(page, /^Spotify/).click();
  await expect(page.getByText('com.vladkanava.lyrics://callback')).toBeVisible();
  await page.getByLabel('Client ID').fill('0123456789abcdef0123456789abcdef');
  await btn(page, 'Увійти у Spotify').click();
};

test('iOS: вхід у Spotify через системне вікно, без виходу зі сторінки', async ({ page }) => {
  const { errors, calls } = await shell(page);
  await signIn(page);
  await expect(line(page)).toBeVisible({ timeout: 12_000 });
  const url = new URL((await calls('auth'))[0].args.url as string);
  expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ redirect_uri: 'com.vladkanava.lyrics://callback', code_challenge_method: 'S256', response_type: 'code' });
  const body = new URLSearchParams((await calls('token'))[0].args.body as string);
  expect(body.get('code')).toBe('c0de');
  expect(body.get('redirect_uri')).toBe('com.vladkanava.lyrics://callback');
  expect(body.get('code_verifier')!.length).toBeGreaterThan(43);
  expect(body.has('client_secret')).toBe(false);
  expect(errors).toEqual([]);
});

test('iOS: скасований вхід і чужа відповідь не впускають', async ({ page }) => {
  const { calls } = await shell(page, { auth: 'cancel' });
  await signIn(page);
  await expect(page.getByText('Вхід у Spotify скасовано.')).toBeVisible();
  expect(await calls('token')).toEqual([]);
});

test('iOS: відповідь із чужим state відкидаємо', async ({ page }) => {
  const { calls } = await shell(page, { auth: 'forged' });
  await signIn(page);
  await page.waitForTimeout(500);
  expect(await calls('token')).toEqual([]);
  expect(await stored(page, 'spivnyk.spotify.tokens')).toBeNull();
  await expect(page.getByText('не від цього входу')).toBeVisible();
});

test('iOS: копія повертає налаштування й тексти на порожній пристрій; згортання зберігає нову без ключів Spotify', async ({ page }) => {
  const own = { key: 'пісня|я', title: 'Пісня', artist: 'Я', album: '', duration: 0, source: 'own', synced: null, plain: 'слова', instrumental: false, savedAt: 1 };
  const { calls } = await shell(page, { backup: JSON.stringify({ version: 1, local: { 'spivnyk.settings': '{"size":1.7}', 'spivnyk.spotify.tokens': '{}' }, own: [own], offsets: [] }) });
  await expect.poll(async () => (await stored(page).catch(() => null))?.size).toBe(1.7);
  await expect(btn(page, /^Тексти/)).toBeVisible();
  await page.evaluate(() => localStorage.setItem('spivnyk.spotify.tokens', '{"access":"таємне"}'));
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(async () => (await calls('backup')).length).toBeGreaterThan(0);
  const text = (await calls('backup')).at(-1)!.args.text as string;
  expect(text).toContain('слова');
  expect(text).not.toContain('таємне');
});
