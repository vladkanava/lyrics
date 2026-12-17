/** Збірка для попереднього перегляду: без мережі, отже без Spotify і LRCLIB. */
export const PREVIEW = import.meta.env?.MODE === 'preview';

export type Align = 'left' | 'center' | 'right';
export type Mode = 'cover' | 'text';

export interface Settings {
  mode: Mode;
  align: Align;
  /** Множник розміру шрифту. */
  size: number;
  weight: number;
  spacing: number;
  /** Скільки рядків видно з кожного боку від поточного. */
  neighbors: number;
  blur: number;
  bgSpeed: number;
  bgBlur: number;
  bgBrightness: number;
  /** Загальна поправка часу (наприклад, для бездротових навушників), мс. */
  latency: number;
  calm: boolean;
  solid: boolean;
}

export function defaults(): Settings {
  const phone = Math.min(screen.width, screen.height) < 600;
  return {
    mode: phone ? 'text' : 'cover',
    align: 'left',
    size: 1,
    weight: 700,
    spacing: 1,
    neighbors: 5,
    blur: 1,
    bgSpeed: 1,
    bgBlur: 0.6,
    bgBrightness: 0.6,
    latency: 0,
    calm: false,
    solid: false,
  };
}

const KEY = 'spivnyk.settings';
type Listener = (s: Settings, changed: keyof Settings | null) => void;

class SettingsStore {
  value: Settings;
  private listeners = new Set<Listener>();

  constructor() {
    const base = defaults();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
      for (const k of Object.keys(base) as (keyof Settings)[]) {
        if (typeof saved[k] === typeof base[k]) (base as unknown as Record<string, unknown>)[k] = saved[k];
      }
    } catch {
      /* зіпсовані або недоступні налаштування: беремо типові */
    }
    this.value = base;
  }

  set<K extends keyof Settings>(key: K, v: Settings[K]): void {
    if (this.value[key] === v) return;
    this.value[key] = v;
    this.save();
    this.emit(key);
  }

  reset(): void {
    const mode = this.value.mode;
    this.value = { ...defaults(), mode };
    this.save();
    this.emit(null);
  }

  on(fn: Listener): void {
    this.listeners.add(fn);
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.value));
    } catch {
      /* приватний режим */
    }
  }

  private emit(key: keyof Settings | null): void {
    for (const fn of this.listeners) fn(this.value, key);
  }
}

export const settings = new SettingsStore();
