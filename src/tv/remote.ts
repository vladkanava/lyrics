/** Телефонний бік: стежить, чи є телевізор, і шле йому пісню, час і вигляд. Без телевізора не робить нічого. */
import { settings, tv, tvLook } from '../core/settings';
import { native, onNative } from '../ios/native';
import type { Track } from '../types';
import { openLink, type Beat, type Content, type Link, type ToPhone, type ToTv } from './link';

export interface Stage {
  track(): Track | null;
  content(): Content;
  beat(): Omit<Beat, 'at'>;
}

const BEAT_MS = 1000;

export class TvRemote {
  connected = false;
  onChange: (connected: boolean) => void = () => {};
  private link: Link<ToTv, ToPhone> = openLink();
  private timer = 0;
  private queued = false;
  private covers = new Map<string, Promise<string | null>>();
  private sent = 0;

  constructor(private stage: Stage) {
    this.link.on((m) => {
      if (m.t === 'hello') this.hello();
      else if (m.t === 'bye') this.gone();
    });
    if (native) {
      onNative<{ connected: boolean }>('display', (d) => !d.connected && this.gone());
      // Сторінка перезапустилася, а телевізор уже працює: просимо його назватися знову.
      void native.call('display', {}).then((d) => d.connected && this.hello(), () => {});
    }
    const look = () => this.connected && this.link.send({ t: 'look', look: tvLook() });
    settings.on(look);
    tv.on(look);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && this.beat());
  }

  private hello(): void {
    const fresh = !this.connected;
    this.connected = true;
    this.link.send({ t: 'look', look: tvLook() });
    this.show();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.stage.beat().playing && this.beat(), BEAT_MS);
    if (fresh) this.onChange(true);
  }

  private gone(): void {
    if (!this.connected) return;
    this.connected = false;
    clearInterval(this.timer);
    this.onChange(false);
  }

  /** Змінилася пісня або те, що видно на місці тексту. Кілька змін поспіль зливаються в одну. */
  show(): void {
    if (!this.connected || this.queued) return;
    this.queued = true;
    setTimeout(() => {
      this.queued = false;
      void this.sendShow();
    });
  }

  private async sendShow(): Promise<void> {
    const n = ++this.sent;
    const t = this.stage.track();
    const cover = t?.cover ? await this.portable(t.cover) : null;
    // Поки готували обкладинку, пісню могли перемкнути.
    if (n !== this.sent || !this.connected) return;
    this.link.send({ t: 'show', show: { track: t && { title: t.title, artists: t.artists, album: t.album, cover }, content: this.stage.content() } });
    this.beat();
  }

  beat(): void {
    if (this.connected) this.link.send({ t: 'beat', beat: { ...this.stage.beat(), at: Date.now() } });
  }

  /** Обкладинка з файла існує лише в цій сторінці, тому шлемо її самими даними. */
  private portable(url: string): Promise<string | null> {
    if (!url.startsWith('blob:')) return Promise.resolve(url);
    let job = this.covers.get(url);
    if (!job) {
      job = fetch(url).then((r) => r.blob()).then((b) => new Promise<string | null>((done) => {
        const r = new FileReader();
        r.onload = () => done(String(r.result));
        r.onerror = () => done(null);
        r.readAsDataURL(b);
      })).catch(() => null);
      this.covers.clear();
      this.covers.set(url, job);
    }
    return job;
  }
}
