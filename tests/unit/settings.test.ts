import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BACK, BACKS, clean, decodeStyle, defaults, encodeStyle, PRESETS, RANGES, SettingsStore, stylesFromFile, stylesToFile } from '../../src/core/settings';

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

describe('фон', () => {
  const turn = (wide: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: wide, addEventListener() {} }));

  it('типово обкладинка обертається навколо центру, а збережені «Плями» лишаються', () => {
    expect(defaults()).toMatchObject({ bgStyle: 'spin', pivotX: 50, pivotY: 50, coverX: 50, coverY: 50 });
    localStorage.setItem('spivnyk.settings', JSON.stringify({ bgStyle: 'flow', bgSpeed: 2, size: 1.4 }));
    expect(new SettingsStore().value).toMatchObject({ bgStyle: 'flow', bgSpeed: 2, size: 1.4, pivotX: 50 });
  });

  it('старий код стилю без виду фону лишається «Плямами»', () => {
    const old = `spivnyk1:${btoa(JSON.stringify({ name: 'Old', look: { mode: 'text', size: 1.2 } })).replace(/=+$/, '')}`;
    expect(decodeStyle(old)?.look.bgStyle).toBe('flow');
    for (const bgStyle of ['spin', 'flow'] as const) expect(decodeStyle(encodeStyle({ name: 'x', look: { bgStyle } }))?.look.bgStyle).toBe(bgStyle);
  });

  it('окремий фон для горизонтального не чіпає вертикального й решти', () => {
    turn(true);
    const s = new SettingsStore();
    s.set('bgSpeed', 2);
    s.set('splitBg', true);
    expect(s.value.bgSpeed).toBe(2);
    s.set('pivotX', 0);
    s.set('size', 1.5);
    expect(new SettingsStore().value).toMatchObject({ pivotX: 0, size: 1.5, bgSpeed: 2 });
    turn(false);
    expect(new SettingsStore().value).toMatchObject({ pivotX: 50, size: 1.5, bgSpeed: 2 });
    turn(true);
    const b = new SettingsStore();
    b.set('splitBg', false);
    expect(b.value.pivotX).toBe(0);
    turn(false);
    expect(new SettingsStore().value.pivotX).toBe(0);
  });

  it('вимкнення одного поділу не губить другого', () => {
    turn(true);
    const s = new SettingsStore();
    s.set('split', true);
    s.set('splitBg', true);
    s.set('mode', 'cover');
    s.set('bgSpeed', 3);
    s.set('split', false);
    turn(false);
    expect(new SettingsStore().value).toMatchObject({ mode: 'cover', bgSpeed: 1 });
    turn(true);
    expect(new SettingsStore().value.bgSpeed).toBe(3);
  });

  it('готовий фон міняє лише фон; власний зберігається, видаляється й скасовується', () => {
    turn(false);
    const s = new SettingsStore();
    s.set('size', 1.6);
    s.applyBack(BACKS[3].look);
    expect(s.value).toMatchObject({ size: 1.6, pivotX: 0, pivotY: 100 });
    expect(s.isBackNow(BACKS[3].look)).toBe(true);
    expect(s.addBack('З кута')).toBe('З кута 2');
    s.back();
    expect(s.value.pivotX).toBe(50);
    const again = new SettingsStore();
    expect(again.backs.map((b) => b.name)).toEqual(['З кута 2']);
    again.applyBack(again.backs[0].look);
    expect(again.value.pivotX).toBe(0);
    again.reset(BACK);
    expect(again.value).toMatchObject({ pivotX: 50, size: 1.6 });
    expect(again.removeBack('З кута 2')).toBe(true);
    expect(new SettingsStore().backs).toEqual([]);
  });

  it('готові фони проходять перевірку', () => {
    for (const b of BACKS) expect(clean(b.look)).toEqual(b.look);
  });
});
