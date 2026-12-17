import { parseFileName, songKey, skeleton } from '../core/names';
import type { Capabilities, PlaybackState, Track } from '../types';
import { BaseSource } from './base';

interface Entry {
  file: File;
  track: Track;
  /** Читання тегів, розпочате один раз; чекати на нього може кілька місць. */
  tags?: Promise<void>;
}

const AUDIO = /\.(mp3|m4a|m4b|aac|flac|wav|ogg|oga|opus|aif|aiff|caf|weba|webm|mp4)$/i;
const LYRICS = /\.(lrc|txt)$/i;

export const isAudioFile = (f: File) => f.type.startsWith('audio/') || AUDIO.test(f.name);
export const isLyricsFile = (f: File) => LYRICS.test(f.name) || f.type === 'text/plain';

let nextId = 1;

export class LocalSource extends BaseSource {
  readonly name = 'local';
  readonly audio = new Audio();
  queue: Entry[] = [];
  index = -1;
  private url = '';
  private active = false;
  private wants = false;
  onError: (message: string) => void = () => {};

  constructor() {
    super();
    const a = this.audio;
    a.preload = 'auto';
    for (const e of ['play', 'pause', 'playing', 'waiting', 'seeked', 'durationchange', 'ratechange']) {
      a.addEventListener(e, () => this.changed());
    }
    a.addEventListener('ended', () => {
      if (this.index < this.queue.length - 1) void this.next();
      else this.changed();
    });
    a.addEventListener('error', () => {
      if (a.getAttribute('src')) this.onError('Цей файл не вдалося відтворити: формат не підтримується або файл захищений.');
    });
    this.bindMediaSession();
  }

  /** Додає файли; .lrc з такою самою назвою прив'язується до пісні. */
  async add(files: File[], play = true): Promise<number> {
    const audio = files.filter(isAudioFile).sort((a, b) => a.name.localeCompare(b.name, 'uk', { numeric: true }));
    const texts = new Map<string, File>();
    const stem = (n: string) => skeleton(n.replace(/\.[^.]+$/, ''));
    for (const f of files) if (LYRICS.test(f.name)) texts.set(stem(f.name), f);
    if (!audio.length) return 0;
    const start = this.queue.length;
    for (const file of audio) {
      const guess = parseFileName(file.name);
      this.queue.push({
        file,
        track: {
          id: `local:${nextId++}`, title: guess.title, artists: guess.artist ? [guess.artist] : [], album: '', duration: 0,
          cover: null, kind: 'song', embedded: await texts.get(stem(file.name))?.text(),
        },
      });
    }
    if (play) await this.open(start);
    else for (const e of this.queue.slice(start)) await this.tagsOf(e);
    return audio.length;
  }

  async open(index: number, autoplay = true): Promise<void> {
    const entry = this.queue[index];
    if (!entry) return;
    this.index = index;
    this.wants = autoplay;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(entry.file);
    this.audio.src = this.url;
    // play() викликаємо одразу, поки діє дозвіл від дотику.
    const started = autoplay ? this.audio.play().catch(() => {}) : Promise.resolve();
    await this.tagsOf(entry);
    if (!entry.track.duration) await this.waitDuration(entry);
    if (this.index !== index) return;
    this.track = entry.track;
    this.emit('track');
    this.updateMediaSession();
    await started;
    this.changed();
  }

  /** Наступна пісня в черзі з уже прочитаними тегами. */
  async peekNext(): Promise<Track | null> {
    const e = this.queue[this.index + 1];
    if (!e) return null;
    await this.tagsOf(e);
    return e.track;
  }

  private waitDuration(entry: Entry): Promise<void> {
    const a = this.audio;
    const take = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) entry.track.duration = a.duration;
    };
    if (a.readyState >= 1) return Promise.resolve(take());
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(t);
        a.removeEventListener('loadedmetadata', done);
        a.removeEventListener('error', done);
        take();
        resolve();
      };
      const t = setTimeout(done, 2500);
      a.addEventListener('loadedmetadata', done);
      a.addEventListener('error', done);
    });
  }

  private tagsOf(entry: Entry): Promise<void> {
    return (entry.tags ??= this.readTags(entry));
  }

  private async readTags(entry: Entry): Promise<void> {
    try {
      const { parseBlob, selectCover } = await import('music-metadata');
      const meta = await parseBlob(entry.file, { duration: false });
      const c = meta.common;
      const t = entry.track;
      if (c.title) t.title = c.title;
      if (c.artist || c.artists?.length) t.artists = c.artists?.length ? c.artists : [c.artist!];
      if (c.album) t.album = c.album;
      if (meta.format.duration) t.duration = meta.format.duration;
      const pic = selectCover(c.picture);
      if (pic) t.cover = URL.createObjectURL(new Blob([pic.data as Uint8Array<ArrayBuffer>], { type: pic.format || 'image/jpeg' }));
      if (!t.embedded) t.embedded = lyricsFromTags(c.lyrics);
    } catch (e) {
      console.warn('Теги не прочитано', e);
    }
  }

  remove(index: number): void {
    if (index === this.index) return;
    const [gone] = this.queue.splice(index, 1);
    if (gone?.track.cover) URL.revokeObjectURL(gone.track.cover);
    if (index < this.index) this.index--;
    this.emit('caps');
  }

  state(): PlaybackState {
    const a = this.audio;
    return {
      playing: !a.paused && !a.ended && a.readyState >= 3,
      position: a.currentTime,
      duration: Number.isFinite(a.duration) && a.duration > 0 ? a.duration : (this.track?.duration ?? 0),
    };
  }

  caps(): Capabilities {
    return { control: true, seek: true, skip: this.queue.length > 1 };
  }

  async play(): Promise<void> {
    this.wants = true;
    await this.audio.play().catch(() => {});
  }
  pause(): void {
    this.wants = false;
    this.audio.pause();
  }
  seek(seconds: number): void {
    const d = this.state().duration;
    this.audio.currentTime = Math.max(0, d ? Math.min(seconds, d - 0.05) : seconds);
    this.changed();
  }
  async next(): Promise<void> {
    if (this.index < this.queue.length - 1) await this.open(this.index + 1, true);
  }
  async previous(): Promise<void> {
    if (this.audio.currentTime > 4 || this.index <= 0) this.seek(0);
    else await this.open(this.index - 1, true);
  }

  activate(): void {
    this.active = true;
    this.updateMediaSession();
  }
  deactivate(): void {
    this.active = false;
    this.wants = false;
    this.audio.pause();
  }

  /** Чи той самий запис уже в черзі. */
  has(title: string, artist: string): boolean {
    const k = songKey(title, artist);
    return this.queue.some((e) => songKey(e.track.title, e.track.artists[0] ?? '') === k);
  }

  private changed(): void {
    this.emit('state');
    const ms = navigator.mediaSession;
    if (!ms || !this.active) return;
    ms.playbackState = this.wants && !this.audio.paused ? 'playing' : 'paused';
    const s = this.state();
    if (s.duration && ms.setPositionState) {
      try {
        ms.setPositionState({ duration: s.duration, position: Math.min(s.position, s.duration), playbackRate: 1 });
      } catch {
        /* ще нема тривалості */
      }
    }
  }

  private updateMediaSession(): void {
    const t = this.track;
    if (!navigator.mediaSession || !t || !this.active) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title, artist: t.artists.join(', '), album: t.album,
      artwork: t.cover ? [{ src: t.cover, sizes: '512x512' }] : [],
    });
  }

  private bindMediaSession(): void {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const bind = (a: MediaSessionAction, fn: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(a, fn);
      } catch {
        /* дія не підтримується */
      }
    };
    bind('play', () => void this.play());
    bind('pause', () => this.pause());
    bind('nexttrack', () => void this.next());
    bind('previoustrack', () => void this.previous());
    bind('seekto', (d) => d.seekTime !== undefined && this.seek(d.seekTime));
  }
}

interface TagLyrics {
  text?: string;
  syncText?: { text: string; timestamp?: number }[];
}

function lyricsFromTags(tags: TagLyrics[] | undefined): string | undefined {
  if (!tags?.length) return undefined;
  const synced = tags.find((l) => (l.syncText?.filter((x) => x.timestamp !== undefined).length ?? 0) > 1);
  if (synced) {
    return synced
      .syncText!.filter((x) => x.timestamp !== undefined)
      .map((x) => {
        const s = x.timestamp! / 1000;
        return `[${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}]${x.text.replace(/\s+/g, ' ').trim()}`;
      })
      .join('\n');
  }
  return tags.find((l) => l.text?.trim())?.text;
}
