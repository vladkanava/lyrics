import { SongClock } from '../core/clock';
import type { Capabilities, PlaybackState, Track } from '../types';
import { BaseSource } from './base';
import { accessToken, AuthError, isSignedIn } from './spotify-auth';

const API = 'https://api.spotify.com/v1/me/player';

interface SpotifyImage { url: string; width: number | null }
interface SpotifyItem {
  id: string | null;
  uri: string;
  type: 'track' | 'episode';
  name: string;
  duration_ms: number;
  artists?: { name: string }[];
  album?: { name: string; images: SpotifyImage[] };
  show?: { name: string; publisher?: string };
  images?: SpotifyImage[];
}
interface PlayerResponse {
  is_playing: boolean;
  progress_ms: number | null;
  item: SpotifyItem | null;
  currently_playing_type?: string;
  device?: { name: string; is_restricted?: boolean };
  actions?: { disallows?: Record<string, boolean> };
}

export type SpotifyStatus =
  | { kind: 'off' }
  | { kind: 'connecting' }
  | { kind: 'idle' }
  | { kind: 'ok' }
  | { kind: 'offline' }
  | { kind: 'limited'; until: number }
  | { kind: 'forbidden' }
  | { kind: 'signin'; message: string };

const POLL_PLAYING = 3000;
const POLL_PAUSED = 4000;
const POLL_IDLE = 6000;

export class SpotifySource extends BaseSource {
  readonly name = 'spotify';
  status: SpotifyStatus = { kind: isSignedIn() ? 'connecting' : 'off' };
  device = '';
  onStatus: (s: SpotifyStatus) => void = () => {};
  onMessage: (text: string) => void = () => {};
  private clock = new SongClock();
  private timer = 0;
  private running = false;
  private polling = false;
  private again = false;
  private inflight: AbortController | null = null;
  private controllable = true;
  private disallows: Record<string, boolean> = {};
  /** Після власної команди старі відповіді ще якийсь час ігноруємо. */
  private holdUntil = 0;
  /** Після «далі/назад» деякий час питаємо частіше, щоб швидше показати нову пісню. */
  private eagerUntil = 0;
  private failures = 0;
  private generation = 0;

  constructor() {
    super();
    document.addEventListener('visibilitychange', () => {
      if (!this.running || document.visibilityState !== 'visible') return;
      // Запит, розпочатий перед згортанням, iOS могла приспати: не чекаємо його.
      this.inflight?.abort();
      this.pollSoon(0);
    });
    window.addEventListener('online', () => this.running && this.pollSoon(0));
  }

  start(): void {
    if (!isSignedIn()) return this.setStatus({ kind: 'off' });
    this.running = true;
    this.controllable = true;
    this.failures = 0;
    if (this.status.kind !== 'ok') this.setStatus({ kind: 'connecting' });
    this.pollSoon(0);
  }

  stop(): void {
    this.running = false;
    this.generation++;
    clearTimeout(this.timer);
    this.track = null;
    this.clock.set(0, false);
    this.setStatus({ kind: 'off' });
    this.emit('track');
  }

  private setStatus(s: SpotifyStatus): void {
    const same = s.kind === this.status.kind;
    this.status = s;
    if (!same) this.onStatus(s);
  }

  private pollSoon(ms: number): void {
    clearTimeout(this.timer);
    if (this.running) this.timer = window.setTimeout(() => void this.poll(), ms);
  }

  private async poll(): Promise<void> {
    if (this.polling) {
      this.again = true;
      return;
    }
    if (document.visibilityState === 'hidden') return; // продовжимо, коли екран знову видно
    this.polling = true;
    const gen = this.generation;
    const ctl = (this.inflight = new AbortController());
    let wait = POLL_IDLE;
    try {
      const sent = performance.now();
      const res = await this.call('GET', '?additional_types=track,episode', ctl.signal);
      const got = performance.now();
      if (gen !== this.generation) return;
      this.failures = 0;
      if (res.status === 204) {
        this.takeNothing();
      } else if (res.status === 200) {
        wait = this.take((await res.json()) as PlayerResponse, sent, got);
      } else if (res.status === 429) {
        wait = Math.max(5, Number(res.headers.get('Retry-After')) || 10) * 1000;
        this.setStatus({ kind: 'limited', until: Date.now() + wait });
      } else if (res.status === 403) {
        wait = 30_000;
        this.setStatus({ kind: 'forbidden' });
      } else {
        wait = 8000;
        this.setStatus({ kind: 'offline' });
      }
    } catch (e) {
      if (gen !== this.generation) return;
      if (e instanceof AuthError) {
        this.running = false;
        this.setStatus({ kind: 'signin', message: e.message });
        return;
      }
      if (ctl.signal.aborted) {
        wait = 0;
        return;
      }
      this.failures++;
      wait = Math.min(30_000, 2000 * 2 ** Math.min(this.failures, 4));
      if (this.failures > 1) this.setStatus({ kind: 'offline' });
    } finally {
      this.polling = false;
      if (this.again) {
        this.again = false;
        wait = 0;
      }
      if (gen === this.generation) this.pollSoon(wait);
    }
  }

  private async call(method: string, path: string, signal?: AbortSignal): Promise<Response> {
    const go = (token: string) =>
      fetch(API + path, {
        method, headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
      });
    const token = await accessToken();
    const res = await go(token);
    return res.status === 401 ? go(await accessToken(token)) : res;
  }

  private takeNothing(): void {
    this.setStatus({ kind: 'idle' });
    if (this.clock.playing) {
      this.clock.set(this.clock.position(), false);
      this.emit('state');
    }
  }

  private take(r: PlayerResponse, sent: number, got: number): number {
    this.device = r.device?.name ?? '';
    const progress = (r.progress_ms ?? 0) / 1000;
    const rtt = got - sent;
    // Сервер зафіксував позицію приблизно посередині обміну.
    const at = sent + rtt / 2;

    const track = toTrack(r);
    if (!track) {
      this.takeNothing();
      return POLL_IDLE;
    }
    this.setStatus({ kind: 'ok' });
    const caps = JSON.stringify(this.caps());
    this.disallows = r.actions?.disallows ?? {};
    if (r.device?.is_restricted) this.disallows = { ...this.disallows, pausing: true, resuming: true, seeking: true, skipping_next: true, skipping_prev: true };

    if (track.id !== this.track?.id) {
      this.eagerUntil = 0;
      this.track = track;
      this.holdUntil = 0;
      this.clock.set(progress + (r.is_playing ? (performance.now() - at) / 1000 : 0), r.is_playing);
      this.emit('track');
    } else if (performance.now() >= this.holdUntil) {
      const was = this.clock.playing;
      const trust = rtt < 250 ? 1 : rtt < 700 ? 0.7 : 0.4;
      const jumped = this.clock.measure(progress, r.is_playing, at, trust);
      if (jumped || was !== r.is_playing) this.emit('state');
    }
    if (caps !== JSON.stringify(this.caps())) this.emit('caps');

    if (performance.now() < this.eagerUntil) return 700;
    if (!r.is_playing) return POLL_PAUSED;
    // Перед кінцем пісні питаємо точно на стику, щоб одразу підхопити наступну.
    const left = (track.duration - this.clock.position()) * 1000 + 350;
    // Плавний перехід у Spotify перемикає пісню до 12 секунд раніше, тож під кінець питаємо частіше.
    return Math.min(left < 13_000 ? 1500 : POLL_PLAYING, Math.max(500, left));
  }

  state(): PlaybackState {
    const d = this.track?.duration ?? 0;
    const p = this.clock.position();
    return { playing: this.clock.playing, position: d ? Math.min(p, d) : p, duration: d };
  }

  caps(): Capabilities {
    const d = this.disallows;
    const ok = this.controllable;
    const toggling = this.clock.playing ? d.pausing : d.resuming;
    return { control: ok && !toggling, seek: ok && !d.seeking, skip: ok && !(d.skipping_next && d.skipping_prev) };
  }

  private async command(method: string, path: string, optimistic: () => void, revert?: () => void): Promise<void> {
    optimistic();
    this.holdUntil = performance.now() + 1500;
    try {
      const res = await this.call(method, path);
      if (res.status === 403 || res.status === 404) {
        const reason = ((await res.json().catch(() => null)) as { error?: { reason?: string; message?: string } } | null)?.error;
        this.holdUntil = 0;
        revert?.();
        if (reason?.reason === 'PREMIUM_REQUIRED' || /premium/i.test(reason?.message ?? '')) {
          this.controllable = false;
          this.emit('caps');
          this.onMessage('Керувати відтворенням можна лише зі Spotify Premium, тому кнопки сховано. Текст іде далі.');
        } else if (res.status === 404) {
          this.onMessage('Spotify не бачить активного пристрою. Увімкни музику в самому Spotify.');
        } else {
          this.onMessage('Spotify зараз не дозволяє цю дію.');
        }
      } else if (res.status === 429) {
        this.holdUntil = 0;
        revert?.();
        this.onMessage('Spotify просить зачекати: забагато запитів поспіль.');
      } else if (!res.ok) throw new Error(String(res.status));
    } catch (e) {
      this.holdUntil = 0;
      revert?.();
      this.onMessage(e instanceof AuthError ? e.message : 'Нема зв’язку зі Spotify.');
    }
    this.pollSoon(450);
  }

  /** Наступна пісня в черзі, щоб підготувати її текст заздалегідь. */
  async peekNext(): Promise<Track | null> {
    try {
      const res = await this.call('GET', '/queue');
      if (!res.ok) return null;
      const q = (await res.json()) as { queue?: SpotifyItem[] };
      return q.queue?.[0] ? toTrack({ item: q.queue[0] }) : null;
    } catch {
      return null;
    }
  }

  private setClock(position: number, playing: boolean): void {
    this.clock.set(position, playing);
    this.emit('state');
  }

  play(): Promise<void> {
    const p = this.state().position;
    return this.command('PUT', '/play', () => this.setClock(p, true), () => this.setClock(p, false));
  }
  pause(): Promise<void> {
    const p = this.state().position;
    return this.command('PUT', '/pause', () => this.setClock(p, false), () => this.setClock(p, true));
  }
  seek(seconds: number): Promise<void> {
    const { position, playing } = this.state();
    const to = Math.max(0, seconds);
    return this.command('PUT', `/seek?position_ms=${Math.round(to * 1000)}`, () => this.setClock(to, playing), () => this.setClock(position, playing));
  }
  next(): Promise<void> {
    this.eagerUntil = performance.now() + 4000;
    return this.command('POST', '/next', () => {});
  }
  previous(): Promise<void> {
    const { position, playing } = this.state();
    // Як у самому Spotify: спершу на початок, повторно — попередня пісня.
    if (position > 4 && this.caps().seek) return this.command('PUT', '/seek?position_ms=0', () => this.setClock(0, playing));
    this.eagerUntil = performance.now() + 4000;
    return this.command('POST', '/previous', () => {});
  }
}

function toTrack(r: Pick<PlayerResponse, 'item' | 'currently_playing_type'>): Track | null {
  const it = r.item;
  if (!it) {
    if (r.currently_playing_type === 'ad') {
      return { id: 'spotify:ad', title: 'Реклама', artists: ['Spotify'], album: '', duration: 0, cover: null, kind: 'ad' };
    }
    return null;
  }
  const images = it.album?.images ?? it.images ?? [];
  const cover = [...images].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url ?? null;
  const episode = it.type === 'episode';
  return {
    id: it.uri || it.id || `${it.name}|${it.duration_ms}`,
    title: it.name,
    artists: episode ? [it.show?.name ?? ''].filter(Boolean) : (it.artists ?? []).map((a) => a.name).filter(Boolean),
    album: it.album?.name ?? '',
    duration: it.duration_ms / 1000,
    cover,
    kind: episode ? 'episode' : 'song',
  };
}
