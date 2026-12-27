import { describe, expect, it } from 'vitest';
import { coverSpan, zoomOver, type Spot } from '../../src/ui/background';

/** Найдальша точка екрана в координатах обкладинки; 1 — рівно край. Рахуємо повним перетворенням, як у шейдері. */
function reach(w: number, h: number, s: Spot, angle: number, span: number): number {
  const [px, py] = [(s.px / 100 - 0.5) * w, (0.5 - s.py / 100) * h];
  const [cx, cy] = [(s.cx / 100 - 0.5) * w, (0.5 - s.cy / 100) * h];
  let far = 0;
  for (const x of [-w / 2, 0, w / 2]) for (const y of [-h / 2, 0, h / 2]) {
    const [dx, dy] = [x - px, y - py];
    // GLSL mat2(c,-s,s,c) * d: стовпці (c,-s) і (s,c).
    const qx = Math.cos(angle) * dx + Math.sin(angle) * dy - (cx - px);
    const qy = -Math.sin(angle) * dx + Math.cos(angle) * dy - (cy - py);
    far = Math.max(far, Math.abs(qx) / span, Math.abs(qy) / span);
  }
  return far;
}

const SCREENS: [string, number, number][] = [['iPhone SE', 320 / 568, 1], ['iPhone Pro Max', 440 / 956, 1], ['Pro Max боком', 1, 440 / 956], ['телевізор', 1, 9 / 16], ['квадрат', 1, 1]];
const POINTS = [0, 13, 50, 88, 100];

describe('фон закриває весь екран', () => {
  it.each(SCREENS)('%s: за будь-якого положення й кута', (_, w, h) => {
    for (const px of POINTS) for (const py of POINTS) for (const cx of POINTS) for (const cy of POINTS) {
      const s = { px, py, cx, cy };
      for (let a = 0; a < 360; a += 15) {
        const r = (a / 180) * Math.PI;
        for (const turning of [0, 0.4, 1]) {
          const got = reach(w, h, s, r, coverSpan(w, h, s, r, turning) * zoomOver(0.4));
          if (got > 1.000001) throw new Error(`видно край: ${JSON.stringify(s)}, кут ${a}°, ${turning}: ${got}`);
        }
      }
    }
  });

  it('під час обертання розмір не залежить від кута, тож обкладинка не дихає', () => {
    const s = { px: 0, py: 100, cx: 80, cy: 10 };
    const at = [0, 1, 2, 4].map((a) => coverSpan(1, 0.5, s, a, 1));
    for (const v of at) expect(v).toBeCloseTo(at[0], 9);
  });

  it('масштаб росте без стрибків і ніколи не менший за потрібний', () => {
    let last = 0;
    for (let z = 0.4; z <= 2.5; z += 0.05) {
      const v = zoomOver(z);
      expect(v).toBeGreaterThanOrEqual(Math.max(0.999, last));
      expect(v - last).toBeLessThan(last ? 0.1 : 2);
      last = v;
    }
  });
});
