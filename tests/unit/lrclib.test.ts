import { afterEach, describe, expect, it, vi } from 'vitest';
import { findLyrics, looksTransliterated, pickBest, searchPlan, type LrclibItem } from '../../src/core/lrclib';
import type { Track } from '../../src/types';

const track = (o: Partial<Track> = {}): Track => ({ id: 'x', title: 'Вимір', artists: ['Гурт'], album: '', duration: 200, cover: null, kind: 'song', ...o });
const item = (o: Partial<LrclibItem> = {}): LrclibItem => ({
  id: 1, trackName: 'Вимір', artistName: 'Гурт', albumName: '', duration: 200, instrumental: false, plainLyrics: 'слова', syncedLyrics: '[00:01.00]слова', ...o,
});

describe('вибір найкращого', () => {
  it('синхронізований з близькою тривалістю важливіший', () => {
    const best = pickBest([item({ id: 1, syncedLyrics: null }), item({ id: 2, duration: 201 }), item({ id: 3, duration: 260 })], track());
    expect(best?.item.id).toBe(2);
    expect(best?.syncUsable).toBe(true);
  });
  it('час рядків від іншого запису не беремо', () => {
    expect(pickBest([item({ duration: 260 })], track())?.syncUsable).toBe(false);
  });
  it('концертна версія програє студійній', () => {
    expect(pickBest([item({ id: 1, trackName: 'Вимір (Live)' }), item({ id: 2, duration: 203 })], track())?.item.id).toBe(2);
  });
  it('інша пісня чи інший виконавець не підходять', () => {
    expect(pickBest([item({ trackName: 'Зовсім інше' }), item({ artistName: 'Хтось Далекий' })], track())).toBeNull();
  });
  it('латиниця проти кирилиці', () => {
    expect(pickBest([item()], track({ title: 'Vymir', artists: ['Hurt'] }))?.item.id).toBe(1);
  });
});

describe('план пошуку', () => {
  it('для латинки додає кирилицю', () => {
    const all = searchPlan({ title: '5 vymir', artists: ['Okean Elzy'] }).flat().map((q) => `${q.artist ?? ''} ${q.title}`);
    expect(all.some((q) => q.includes('5 вимір'))).toBe(true);
  });
  it('англійську не транслітерує', () => {
    expect(searchPlan({ title: 'Hello World', artists: ['Some Band'] }).flat().every((q) => !/\p{Script=Cyrillic}/u.test(q.title))).toBe(true);
    expect(looksTransliterated('Bez boyu')).toBe(true);
  });
});

describe('findLyrics', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stub = (fn: (u: URL) => { status?: number; body?: unknown }) => {
    const calls: URL[] = [];
    vi.stubGlobal('fetch', async (u: string) => {
      const url = new URL(u);
      calls.push(url);
      const r = fn(url);
      return new Response(JSON.stringify(r.body ?? null), { status: r.status ?? 200 });
    });
    return calls;
  };
  it('точний збіг не потребує пошуку', async () => {
    const calls = stub(() => ({ body: item() }));
    expect((await findLyrics(track()))?.synced).toContain('слова');
    expect(calls).toHaveLength(1);
    expect(calls[0].searchParams.get('duration')).toBe('200');
  });
  it('точний без часу поступається знайденому з часом', async () => {
    stub((u) => (u.pathname.endsWith('/get') ? { body: item({ syncedLyrics: null }) } : { body: [item({ id: 5 })] }));
    const r = await findLyrics(track());
    expect(r?.lrclibId).toBe(5);
    expect(r?.synced).toBeTruthy();
  });
  it('знаходить кирилицю за латинкою', async () => {
    stub((u) => (u.pathname.endsWith('/get') ? { status: 404 } : { body: /вимір/i.test(u.search + decodeURIComponent(u.search)) ? [item({ trackName: '5 Вимір' })] : [] }));
    expect((await findLyrics(track({ title: '5 vymir', artists: ['Hurt'] })))?.lrclibId).toBe(1);
  });
  it('нема тексту — null, нема мережі — помилка', async () => {
    stub((u) => (u.pathname.endsWith('/get') ? { status: 404 } : { body: [] }));
    expect(await findLyrics(track())).toBeNull();
    vi.stubGlobal('fetch', async () => { throw new TypeError('offline'); });
    await expect(findLyrics(track())).rejects.toThrow();
  });
});
