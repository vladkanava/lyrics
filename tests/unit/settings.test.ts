import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clean, decodeStyle, defaults, encodeStyle, PRESETS, RANGES, SettingsStore, stylesFromFile, stylesToFile } from '../../src/core/settings';

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});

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

  it('файл пресетів: туди й назад, пошкоджене пропускається', () => {
    const one = { name: 'Мій', look: { size: 1.4, hideAfter: 9 }, wide: { mode: 'cover' as const } };
    expect(stylesFromFile(stylesToFile([one]))).toEqual({ styles: [one], skipped: 0 });
    expect(stylesFromFile(JSON.stringify({ app: 'spivnyk', kind: 'presets', presets: [one, null, { name: 'x' }, { name: ' ', look: {} }] }))).toEqual({ styles: [one], skipped: 3 });
    for (const bad of ['', '{', 'null', '[]', '{"app":"spivnyk"}']) expect(stylesFromFile(bad)).toHaveProperty('error');
  });

  it('готовий пресет не чіпає звичок, а свій їх пам’ятає', () => {
    const s = new SettingsStore();
    s.set('hideAfter', 9);
    s.set('latency', 200);
    s.addStyle('Мій');
    s.set('hideAfter', 2);
    s.apply(PRESETS[1].look);
    expect(s.value.hideAfter).toBe(2);
    s.apply(s.styles[0].look);
    expect(s.value).toMatchObject({ hideAfter: 9, latency: 200 });
  });

  it('назви пресетів не повторюються', () => {
    const s = new SettingsStore();
    s.addStyle('Кіно');
    s.addStyle('кіно');
    s.addStyle('');
    expect(s.styles.map((x) => x.name)).toEqual(['Кіно 2', 'кіно 3', 'Мій пресет']);
    expect(s.renameStyle('Кіно 2', 'Мій пресет')).toBe('Мій пресет 2');
    expect(s.duplicateStyle('кіно 3')).toBe('кіно 3 копія');
  });
});
