import { describe, expect, it } from 'vitest';
import { clean, decodeStyle, defaults, encodeStyle, PRESETS, RANGES, SettingsStore } from '../../src/core/settings';

describe('налаштування', () => {
  it('типові значення проходять власну перевірку', () => {
    expect(clean(defaults())).toEqual(defaults());
    for (const p of PRESETS) expect(clean(p.look)).toEqual(p.look);
  });

  it('відкидає чуже й тримає числа в межах', () => {
    const got = clean({ size: 99, weight: -5, mode: 'щось', colorOwn: 'red;}', bgOwn: '#A1b2C3', blur: NaN, caps: 'так', __proto__x: 1, constructor: 2 });
    expect(got).toEqual({ size: RANGES.size[1], weight: RANGES.weight[0], bgOwn: '#A1b2C3' });
    expect(clean(null)).toEqual({});
  });

  it('код стилю повертається тим самим', () => {
    const look = { mode: 'cover' as const, size: 1.4, font: 'serif' as const, bgStyle: 'black' as const };
    const code = encodeStyle({ name: 'Нічний їжак', look });
    expect(code).toMatch(/^spivnyk1:[\w-]+$/);
    expect(decodeStyle(` ${code}\n`)).toEqual({ name: 'Нічний їжак', look });
    expect(decodeStyle('spivnyk1:%%%')).toBeNull();
    expect(decodeStyle('привіт')).toBeNull();
  });

  it('стиль не чіпає звичок і його можна скасувати', () => {
    const s = new SettingsStore();
    s.set('latency', 200);
    s.set('swipe', 'skip');
    s.set('size', 1.7);
    s.apply(PRESETS[1].look);
    expect(s.value).toMatchObject({ latency: 200, swipe: 'skip', size: 1.2, align: 'center' });
    s.back();
    expect(s.value).toMatchObject({ size: 1.7, align: 'left' });
  });

  it('скидає лише названі ключі', () => {
    const s = new SettingsStore();
    s.set('size', 1.7);
    s.set('bgSpeed', 3);
    s.reset(['size']);
    expect(s.value).toMatchObject({ size: 1, bgSpeed: 3 });
  });
});
