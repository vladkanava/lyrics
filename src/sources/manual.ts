import { SongClock } from '../core/clock';
import type { Capabilities, PlaybackState, Track } from '../types';
import { BaseSource } from './base';

/** Пісня без звуку: лише годинник, щоб іти за музикою, яка грає деінде. */
export class ManualSource extends BaseSource {
  readonly name = 'manual';
  private clock = new SongClock(() => Date.now()); // іде далі, навіть коли телефон спав
  private endTimer = 0;

  open(track: Track, autoplay: boolean): void {
    this.track = track;
    this.clock.set(0, autoplay);
    this.arm();
    this.emit('track');
  }

  state(): PlaybackState {
    const d = this.track?.duration ?? 0;
    const p = this.clock.position();
    return { playing: this.clock.playing, position: d ? Math.min(p, d) : p, duration: d };
  }

  caps(): Capabilities {
    return { control: true, seek: true, skip: false };
  }

  play(): void {
    const s = this.state();
    this.clock.set(s.duration && s.position >= s.duration - 0.05 ? 0 : s.position, true);
    this.changed();
  }

  pause(): void {
    this.clock.set(this.state().position, false);
    this.changed();
  }

  seek(seconds: number): void {
    this.clock.set(Math.max(0, seconds), this.clock.playing);
    this.changed();
  }

  deactivate(): void {
    clearTimeout(this.endTimer);
    if (this.clock.playing) this.clock.set(this.state().position, false);
  }

  private changed(): void {
    this.arm();
    this.emit('state');
  }

  private arm(): void {
    clearTimeout(this.endTimer);
    const s = this.state();
    if (s.playing && s.duration) {
      this.endTimer = window.setTimeout(() => {
        const now = this.state();
        if (now.position >= now.duration - 0.05) {
          this.clock.set(now.duration, false);
          this.emit('state');
        } else this.arm();
      }, Math.max(50, (s.duration - s.position) * 1000 + 20));
    }
  }
}
