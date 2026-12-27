/**
 * Копія налаштувань і власних текстів у файлі застосунку. WebKit може стерти сховище сторінки,
 * коли на iPhone закінчується місце; файл оболонки він не чіпає.
 * Ключів входу Spotify в копії нема: у найгіршому разі треба ввійти ще раз.
 */
import { db } from '../core/db';
import type { LyricsRecord } from '../types';
import { native } from './native';

const SECRET = /^spivnyk\.spotify\.(tokens|pending)$/;

export async function collect(): Promise<string> {
  const local: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (k.startsWith('spivnyk.') && !SECRET.test(k)) local[k] = localStorage.getItem(k)!;
  }
  return JSON.stringify({ version: 1, local, own: await db.all('own'), offsets: await db.all('offsets') });
}

/** Повертає дані з копії, лише якщо сховище сторінки зовсім порожнє. */
export async function restore(text: string): Promise<boolean> {
  if (Object.keys(localStorage).some((k) => k.startsWith('spivnyk.')) || (await db.count('own'))) return false;
  const data = JSON.parse(text) as { local?: Record<string, string>; own?: LyricsRecord[]; offsets?: { key: string }[] };
  const local = Object.entries(data.local ?? {}).filter(([k]) => k.startsWith('spivnyk.') && !SECRET.test(k));
  for (const [k, v] of local) localStorage.setItem(k, v);
  for (const r of data.own ?? []) await db.put('own', r);
  for (const r of data.offsets ?? []) await db.put('offsets', r);
  return local.length > 0 || Boolean(data.own?.length);
}

export async function keepBackup(): Promise<void> {
  if (!native) return;
  let last = '';
  const save = async () => {
    const text = await collect();
    if (text === last) return;
    await native!.call('backup', { text });
    last = text;
  };
  const quiet = () => void save().catch((e) => console.warn('Копію не збережено', e));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && quiet());
  setInterval(quiet, 60_000);
}
