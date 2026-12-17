import { describe, expect, it } from 'vitest';
import { SongClock } from '../../src/core/clock';

describe('годинник', () => {
  it('іде, стоїть на паузі й стрибає', () => {
    let t = 0;
    const c = new SongClock(() => t);
    c.set(10, true);
    t = 1500;
    expect(c.position()).toBeCloseTo(11.5);
    expect(c.measure(60, true, t)).toBe(true);
    expect(c.position()).toBeCloseTo(60);
    c.measure(61, false, t);
    t = 9000;
    expect(c.position()).toBeCloseTo(61);
  });
  it('згладжує дрібні розбіжності й ніколи не йде назад', () => {
    let t = 0;
    const c = new SongClock(() => t);
    c.set(10, true);
    for (const diff of [0.3, -0.4, 1.1, -1.1]) {
      t += 3000;
      const target = c.position() + diff;
      const from = t;
      expect(c.measure(target, true, t)).toBe(false);
      let prev = c.position();
      for (let i = 0; i < 400; i++) {
        t += 8;
        const p = c.position();
        expect(p).toBeGreaterThanOrEqual(prev);
        prev = p;
      }
      expect(c.position()).toBeCloseTo(target + (t - from) / 1000, 2);
    }
  });
});
