/**
 * Зв'язок телефона з екраном телевізора. Телефон — єдине джерело правди: він шле, що показувати
 * (Show), коли це стартувало (Beat) і як виглядає (look). Телевізор сам рахує час між повідомленнями.
 */
import type { Cue } from '../core/lrc';
import type { Settings } from '../core/settings';
import { native, onNative } from '../ios/native';
import type { Track } from '../types';

export type Content =
  | { kind: 'synced'; cues: Cue[] }
  | { kind: 'plain'; text: string }
  | { kind: 'message'; head: string; text: string }
  | { kind: 'loading' };

export interface Show {
  /** null — на телефоні відкрито головну. */
  track: Pick<Track, 'title' | 'artists' | 'album' | 'cover'> | null;
  content: Content;
}
export interface Beat {
  /** Позиція в секундах на момент at (Date.now(): обидва екрани живуть на одному пристрої). */
  position: number;
  at: number;
  playing: boolean;
  duration: number;
  /** Зсув тексту: зсув пісні мінус затримка звуку, с. */
  shift: number;
}
export type ToTv = { t: 'show'; show: Show } | { t: 'beat'; beat: Beat } | { t: 'look'; look: Settings };
export type ToPhone = { t: 'hello' } | { t: 'bye' };

export interface Link<Out, In> {
  send(m: Out): void;
  on(fn: (m: In) => void): void;
}

const CHANNEL = 'spivnyk-tv';

export function openLink<Out, In>(): Link<Out, In> {
  if (native) {
    return {
      send: (message) => void native!.call('relay', { message }).catch(() => {}),
      on: (fn) => onNative<In>('relay', fn),
    };
  }
  const ch = new BroadcastChannel(CHANNEL);
  return { send: (m) => ch.postMessage(m), on: (fn) => ch.addEventListener('message', (e) => fn(e.data as In)) };
}

/** Позиція на телевізорі в мить now за останнім повідомленням. */
export const beatPosition = (b: Beat, now: number): number => {
  const p = b.position + (b.playing ? Math.max(0, now - b.at) / 1000 : 0);
  return b.duration ? Math.min(p, b.duration) : p;
};
