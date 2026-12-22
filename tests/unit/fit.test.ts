import { describe, expect, it } from 'vitest';
import { soften } from '../../src/ui/fit';

const cut = (w: string) => soften(w).split('\u00AD');
describe('перенос довгих слів', () => {
  it('короткі слова не чіпає', () => expect(soften('Море на стінах, User Management')).toBe('Море на стінах, User Management'));
  it('ділить за складами, без шматків коротших за три літери', () => {
    const parts = cut('електрогідродинамічне');
    expect(parts.length).toBeGreaterThan(3);
    expect(Math.min(...parts.map((p) => p.length))).toBeGreaterThanOrEqual(3);
    expect(parts.join('')).toBe('електрогідродинамічне');
  });
});
