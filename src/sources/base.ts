import type { Capabilities, PlaybackState, Source, SourceEvent, Track } from '../types';

export abstract class BaseSource implements Source {
  abstract readonly name: Source['name'];
  track: Track | null = null;
  private listeners = new Set<(e: SourceEvent, src: Source) => void>();

  on(fn: (e: SourceEvent, src: Source) => void): void {
    this.listeners.add(fn);
  }
  protected emit(e: SourceEvent): void {
    for (const fn of this.listeners) fn(e, this);
  }
  activate(): void {}
  deactivate(): void {}
  abstract state(): PlaybackState;
  abstract caps(): Capabilities;
  abstract play(): void | Promise<void>;
  abstract pause(): void | Promise<void>;
  abstract seek(seconds: number): void | Promise<void>;
  next(): void | Promise<void> {}
  previous(): void | Promise<void> {}
}
