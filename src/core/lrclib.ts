import type { LyricsRecord, Track } from '../types';
import { isLrc, stripLrc } from './lrc';
import {
  artistSimilarity, bareTitle, cleanTitle, isCyrillic, isLatin, splitArtists, songKey, titleSimilarity, toCyrillic, toLatin,
  versionTags,
} from './names';

const BASE = 'https://lrclib.net/api';

export interface LrclibItem {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string | null;
  duration: number | null;
  instrumental: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

export class NetworkError extends Error {}

async function request<T>(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<T | null> {
  const url = `${BASE}${path}?${new URLSearchParams(params)}`;
  for (let attempt = 0; ; attempt++) {
    const timeout = AbortSignal.timeout(12_000);
    let res: Response;
    try {
      res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new NetworkError('LRCLIB недоступний');
    }
    if (res.status === 404 || res.status === 400) return null;
    if (res.ok) return (await res.json()) as T;
    if (attempt >= 1) throw new NetworkError(`LRCLIB відповів ${res.status}`);
    await new Promise((r) => setTimeout(r, 900));
    signal?.throwIfAborted();
  }
}

export function searchLrclib(params: { title: string; artist?: string }, signal?: AbortSignal): Promise<LrclibItem[]> {
  const q: Record<string, string> = params.artist
    ? { track_name: params.title, artist_name: params.artist }
    : { q: params.title };
  return request<LrclibItem[]>('/search', q, signal).then((r) => (Array.isArray(r) ? r : []));
}

/** Найбільша різниця тривалості, за якої час рядків ще вважаємо придатним. */
const SYNC_TOLERANCE = 7;

export interface Scored {
  item: LrclibItem;
  score: number;
  /** Чи можна довіряти часу рядків для саме цього запису. */
  syncUsable: boolean;
}

/** Оцінка кандидата; null, якщо це інша пісня. */
export function scoreItem(item: LrclibItem, track: Pick<Track, 'title' | 'artists' | 'album' | 'duration'>): Scored | null {
  const title = titleSimilarity(track.title, item.trackName);
  if (title < 0.72) return null;
  const artist = track.artists.length ? artistSimilarity(track.artists, item.artistName) : 0.7;
  // У LRCLIB трапляються записи, де виконавець стоїть у назві.
  const named = artist < 0.62 && track.artists.some((a) => titleSimilarity(`${a} ${track.title}`, `${item.trackName}`) > 0.85);
  if (artist < 0.62 && !named) return null;

  const diff = track.duration && item.duration ? Math.abs(track.duration - item.duration) : null;
  const syncUsable = Boolean(item.syncedLyrics) && (diff === null || diff <= SYNC_TOLERANCE);
  let score = title * 40 + (named ? 0.8 : artist) * 30;
  if (diff !== null) score += diff <= 2 ? 20 : diff <= 4 ? 15 : diff <= SYNC_TOLERANCE ? 8 : Math.max(-20, -diff / 3);
  if (syncUsable) score += 25;
  else if (item.plainLyrics || item.syncedLyrics) score += 5;
  else if (!item.instrumental) return null;

  const mine = versionTags(track.title);
  const theirs = versionTags(item.trackName);
  for (const t of new Set([...mine, ...theirs])) if (mine.has(t) !== theirs.has(t)) score -= 14;
  if (track.album && item.albumName && titleSimilarity(track.album, item.albumName) > 0.8) score += 4;
  return { item, score, syncUsable };
}

export function pickBest(items: LrclibItem[], track: Pick<Track, 'title' | 'artists' | 'album' | 'duration'>): Scored | null {
  let best: Scored | null = null;
  for (const item of items) {
    const s = scoreItem(item, track);
    if (s && (!best || s.score > best.score)) best = s;
  }
  return best;
}

/** Запити до пошуку від найточнішого до найширшого. */
export function searchPlan(track: Pick<Track, 'title' | 'artists'>): { title: string; artist?: string }[][] {
  const title = cleanTitle(track.title);
  const bare = bareTitle(track.title);
  const artist = track.artists[0] ?? '';
  const main = splitArtists(artist)[0] ?? artist;
  const seen = new Set<string>();
  const step = (...list: { title: string; artist?: string }[]) =>
    list.filter((q) => {
      const k = `${q.title}|${q.artist ?? ''}`.toLowerCase();
      if (!q.title.trim() || seen.has(k)) return false;
      seen.add(k);
      return true;
    });

  const plan = [
    step({ title, artist: main || undefined }, { title: `${main} ${bare}`.trim() }),
  ];
  const otherTitle = isCyrillic(title) ? toLatin(bare) : toCyrillic(bare);
  const otherArtist = isCyrillic(main) ? toLatin(main) : isLatin(main) ? toCyrillic(main) : main;
  if (isCyrillic(title + main) || looksTransliterated(`${title} ${main}`)) {
    plan.push(
      step(
        { title: `${otherArtist} ${otherTitle}`.trim() },
        { title: otherTitle, artist: main || undefined },
        { title: bare, artist: otherArtist || undefined },
      ),
    );
  }
  plan.push(step({ title: bare, artist: main || undefined }, { title: bare }));
  if (otherTitle !== bare && plan.length > 2) plan.push(step({ title: otherTitle }));
  return plan.filter((s) => s.length);
}

/** Чи схожий латинський запис на транслітеровану українську. */
export function looksTransliterated(s: string): boolean {
  const t = s.toLowerCase();
  if (!isLatin(t) || isCyrillic(t)) return false;
  return /(?:zh|kh|shch|iy|yi|ii|yy|v[yz]|[bdhklmnprstvz]y[a-z]|[iy][aue]|ts|[yi][khmnrstv]\b|ov\b|enko|sk[aiy]|[oaiyu]i\b)/.test(t);
}

function toRecord(item: LrclibItem, track: Track, syncUsable: boolean): LyricsRecord {
  return {
    key: cacheKey(track),
    title: track.title,
    artist: track.artists.join(', '),
    album: track.album,
    duration: track.duration || item.duration || 0,
    source: 'lrclib',
    synced: syncUsable ? item.syncedLyrics : null,
    plain: item.plainLyrics ?? (item.syncedLyrics ? stripLrc(item.syncedLyrics) : null),
    instrumental: item.instrumental,
    lrclibId: item.id,
    savedAt: Date.now(),
  };
}

export function cacheKey(track: Pick<Track, 'title' | 'artists' | 'duration'>): string {
  const tags = [...versionTags(track.title)].sort().join('+');
  return `${songKey(track.title, track.artists[0] ?? '')}|${tags}|${Math.round(track.duration)}`;
}

/** Рукою вибраний результат: довіряємо часу, навіть якщо тривалість інша. */
export function recordFromChoice(item: LrclibItem, track: Track): LyricsRecord {
  const usable = Boolean(item.syncedLyrics && isLrc(item.syncedLyrics));
  return toRecord(item, track, usable);
}

/** Повний пошук тексту для пісні. null, якщо нічого не знайдено. */
export async function findLyrics(track: Track, signal?: AbortSignal): Promise<LyricsRecord | null> {
  const title = cleanTitle(track.title);
  const main = track.artists[0] ?? '';
  const pool = new Map<number, LrclibItem>();
  let failed: unknown = null;
  let answered = false;
  const guard = async <T>(p: Promise<T>): Promise<T | null> => {
    try {
      const r = await p;
      answered = true;
      return r;
    } catch (e) {
      if (signal?.aborted) throw e;
      failed = e;
      return null;
    }
  };

  if (main && track.duration) {
    const params: Record<string, string> = {
      track_name: title,
      artist_name: main,
      album_name: track.album,
      duration: String(Math.round(track.duration)),
    };
    const exact = await guard(request<LrclibItem>('/get', params, signal));
    if (exact) {
      const usable = Boolean(exact.syncedLyrics) && (!exact.duration || Math.abs(exact.duration - track.duration) <= SYNC_TOLERANCE);
      if (usable) return toRecord(exact, track, true);
      pool.set(exact.id, exact);
    }
  }

  for (const step of searchPlan(track)) {
    const results = await Promise.all(step.map((q) => guard(searchLrclib(q, signal))));
    for (const list of results) for (const item of list ?? []) pool.set(item.id, item);
    const best = pickBest([...pool.values()], track);
    if (best?.syncUsable && best.score >= 95) return toRecord(best.item, track, true);
    if (failed && !answered) throw failed;
  }

  const best = pickBest([...pool.values()], track);
  if (!best) {
    if (failed) throw failed;
    return null;
  }
  return toRecord(best.item, track, best.syncUsable);
}
