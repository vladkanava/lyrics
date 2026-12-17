/**
 * Годинник пісні: рахує позицію від останнього виміру через performance.now().
 * Дрібні розбіжності з новим виміром згладжує, великі вважає перемоткою.
 */
export class SongClock {
  private base = 0;
  private at = 0;
  private drift = 0;
  private driftAt = 0;
  playing = false;

  constructor(private now: () => number = () => performance.now()) {}

  /** Позиція в секундах. */
  position(t = this.now()): number {
    if (!this.playing) return Math.max(0, this.base);
    return Math.max(0, this.base + (t - this.at) / 1000 + this.correction(t));
  }

  private correction(t: number): number {
    if (!this.drift) return 0;
    // Не швидше, щоб рядки ніколи не бігли назад.
    const span = Math.max(900, Math.abs(this.drift) * 2500);
    const k = Math.max(0, Math.min(1, (t - this.driftAt) / span));
    return this.drift * k;
  }

  /** Жорстко ставить позицію: новий трек, перемотка, пауза. */
  set(position: number, playing: boolean, at = this.now()): void {
    this.base = position;
    this.at = at;
    this.drift = 0;
    this.playing = playing;
  }

  /**
   * Новий вимір позиції з джерела. Повертає true, якщо це стрибок.
   * trust 0…1: наскільки вимір точний (повільна відповідь мережі — менше).
   */
  measure(position: number, playing: boolean, at: number, trust = 1): boolean {
    if (!playing || !this.playing) {
      const jump = Math.abs(position - this.position(at)) > JUMP_S;
      this.set(position, playing, at);
      return jump;
    }
    const diff = position - this.position(at);
    if (Math.abs(diff) > JUMP_S) {
      this.set(position, true, at);
      return true;
    }
    const here = this.now();
    const current = this.position(here);
    this.set(current, true, here);
    this.drift = diff * trust;
    this.driftAt = here;
    return false;
  }
}

const JUMP_S = 1.2;
