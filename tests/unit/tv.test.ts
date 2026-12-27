import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsStore, tvLook } from '../../src/core/settings';
import { beatPosition } from '../../src/tv/link';

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
});

describe('телевізор', () => {
  it('рахує позицію від моменту повідомлення, стоїть на паузі й не виходить за кінець', () => {
    const b = { position: 10, at: 1000, playing: true, duration: 20, shift: 0 };
    expect(beatPosition(b, 3500)).toBe(12.5);
    expect(beatPosition(b, 500)).toBe(10);
    expect(beatPosition(b, 99_000)).toBe(20);
    expect(beatPosition({ ...b, playing: false }, 3500)).toBe(10);
  });

  it('розмір і макет — свої, шрифт — із телефона, фон — за перемикачем', () => {
    const phone = new SettingsStore();
    const tv = new SettingsStore('spivnyk.tv', { mode: 'cover' });
    phone.set('size', 0.6);
    phone.set('font', 'serif');
    phone.set('pivotX', 0);
    tv.set('size', 1.8);
    tv.set('pivotX', 100);
    expect(tvLook(phone, tv)).toMatchObject({ mode: 'cover', size: 1.8, font: 'serif', pivotX: 0 });
    tv.set('tvBack', true);
    expect(tvLook(phone, tv).pivotX).toBe(100);
    expect(new SettingsStore().value).toMatchObject({ size: 0.6, pivotX: 0 });
    tv.reset();
    expect(tv.value.mode).toBe('cover');
  });

  it('бере горизонтальний фон телефона, навіть якщо телефон тримають вертикально', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
    const wide = new SettingsStore();
    wide.set('splitBg', true);
    wide.set('pivotY', 5);
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
    const phone = new SettingsStore();
    expect(phone.value.pivotY).toBe(50);
    expect(tvLook(phone, new SettingsStore('spivnyk.tv')).pivotY).toBe(5);
  });
});
