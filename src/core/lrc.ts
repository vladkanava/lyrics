import type { LyricLine } from '../types';

const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const WORD_STAMP = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

function toSeconds(min: string, sec: string, frac?: string): number {
  return Number(min) * 60 + Number(sec) + (frac ? Number(`0.${frac}`) : 0);
}

/** Чи має текст хоча б один рядок із часом. */
export function isLrc(text: string): boolean {
  return /^\s*(?:\[[a-z]+:[^\]]*\]\s*)*\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\]/im.test(text);
}

export function parseLrc(source: string): LyricLine[] {
  const text = source.replace(/^\uFEFF/, '');
  const offsetTag = /^\s*\[offset:\s*([+-]?\d+)\s*\]/im.exec(text);
  // За домовленістю LRC додатний offset показує рядки раніше.
  const shift = offsetTag ? -Number(offsetTag[1]) / 1000 : 0;
  const lines: LyricLine[] = [];
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const stamps = [...raw.matchAll(STAMP)];
    if (!stamps.length) continue;
    const body = raw.replace(STAMP, '').replace(WORD_STAMP, '').replace(/\s+/g, ' ').trim();
    for (const s of stamps) {
      lines.push({ time: Math.max(0, toSeconds(s[1], s[2], s[3]) + shift), text: body });
    }
  }
  return lines
    .map((line, i) => ({ line, i }))
    .sort((a, b) => a.line.time - b.line.time || a.i - b.i)
    .map((x) => x.line);
}

export function formatStamp(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `[${pad(m)}:${pad(s)}.${pad(cs % 100)}]`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLrc(lines: LyricLine[], meta: { title?: string; artist?: string; album?: string } = {}): string {
  const head: string[] = [];
  if (meta.title) head.push(`[ti:${meta.title}]`);
  if (meta.artist) head.push(`[ar:${meta.artist}]`);
  if (meta.album) head.push(`[al:${meta.album}]`);
  return [...head, ...lines.map((l) => `${formatStamp(l.time)} ${l.text}`.trimEnd())].join('\n') + '\n';
}

/** Теги [ti:], [ar:], [al:] з файлу LRC. */
export function lrcMeta(text: string): { title: string; artist: string; album: string } {
  const tag = (name: string) => new RegExp(`^\\s*\\[${name}:\\s*(.*?)\\s*\\]\\s*$`, 'im').exec(text)?.[1] ?? '';
  return { title: tag('ti'), artist: tag('ar'), album: tag('al') };
}

/** Прибирає час і службові теги, лишає самі слова. */
export function stripLrc(text: string): string {
  return text
    .split(/\r\n|\r|\n/)
    .filter((l) => !/^\s*\[(?:ti|ar|al|au|by|re|ve|offset|length|la|id|tool):.*\]\s*$/i.test(l))
    .map((l) => l.replace(STAMP, '').replace(WORD_STAMP, '').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Рядок на екрані: слова або пауза з трьома крапками. */
export interface Cue {
  kind: 'line' | 'gap';
  start: number;
  /** Кінець: початок наступного елемента (Infinity для останнього). */
  end: number;
  text: string;
}

const INTRO_MIN = 3;
const MARKED_GAP_MIN = 4;
const SILENT_GAP_MIN = 11;

/** Скільки приблизно співають рядок, якщо в тексті нема позначки його кінця. */
export function estimateSungTime(text: string): number {
  return Math.min(7, Math.max(2.5, 1.2 + text.length * 0.09));
}

/**
 * Перетворює рядки LRC на послідовність для показу. Порожні рядки з часом
 * означають кінець попереднього; з довгих пауз робимо елементи «gap».
 */
export function buildCues(lines: LyricLine[]): Cue[] {
  const cues: Cue[] = [];
  const first = lines.findIndex((l) => l.text);
  if (first < 0) return cues;
  const startsAt = lines[first].time;
  if (startsAt >= INTRO_MIN) cues.push({ kind: 'gap', start: 0, end: startsAt, text: '' });

  let i = first;
  while (i < lines.length) {
    const line = lines[i];
    let j = i + 1;
    while (j < lines.length && !lines[j].text) j++;
    const next = j < lines.length ? lines[j].time : Infinity;
    const marker = j > i + 1 ? lines[i + 1].time : null;

    let gapFrom: number | null = null;
    if (next !== Infinity) {
      if (marker !== null && next - marker >= MARKED_GAP_MIN) {
        gapFrom = marker;
      } else if (marker === null && next - line.time >= SILENT_GAP_MIN) {
        gapFrom = line.time + estimateSungTime(line.text);
      }
    }
    cues.push({ kind: 'line', start: line.time, end: gapFrom ?? next, text: line.text });
    if (gapFrom !== null) cues.push({ kind: 'gap', start: gapFrom, end: next, text: '' });
    i = j;
  }
  return cues;
}

/** Індекс елемента, активного в момент t; -1 до початку першого. */
export function cueAt(cues: Cue[], t: number): number {
  let lo = 0;
  let hi = cues.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}
