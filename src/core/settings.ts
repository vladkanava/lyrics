/** Збірка для попереднього перегляду: без мережі, отже без Spotify і LRCLIB. */
export const PREVIEW = import.meta.env?.MODE === 'preview';

/** Допустимі варіанти. Перший — не обов'язково типовий. */
export const CHOICES = {
  mode: ['cover', 'text'],
  side: ['start', 'end'],
  shape: ['square', 'round', 'circle', 'vinyl'],
  metaAlign: ['left', 'center', 'right'],
  btnAlign: ['left', 'center', 'right'],
  vAlign: ['top', 'center', 'bottom'],
  align: ['left', 'center', 'right'],
  font: ['system', 'rounded', 'serif', 'mono', 'own'],
  color: ['white', 'cover', 'own'],
  bgStyle: ['flow', 'spin', 'color', 'own', 'black'],
  swipe: ['mode', 'skip', 'off'],
} as const;
type Choices = { [K in keyof typeof CHOICES]: (typeof CHOICES)[K][number] };
export type Mode = Choices['mode'];
export type Align = Choices['align'];
export type Font = Choices['font'];

/** Межі повзунків: [найменше, найбільше, крок]. */
export const RANGES = {
  coverSize: [0.4, 1.6, 0.05],
  metaSize: [0.7, 1.6, 0.05],
  margins: [0.2, 2.5, 0.1],
  textWidth: [0.4, 1, 0.05],
  anchor: [0.15, 0.8, 0.01],
  size: [0.5, 2.5, 0.05],
  weight: [300, 900, 100],
  spacing: [0, 3, 0.1],
  lineHeight: [0.95, 1.7, 0.05],
  tracking: [-0.04, 0.16, 0.01],
  neighbors: [0, 12, 1],
  dim: [0.05, 1, 0.05],
  blur: [0, 2, 0.1],
  grow: [0, 0.5, 0.01],
  glow: [0, 4, 0.25],
  shadow: [0, 1, 0.05],
  motion: [0.2, 2, 0.1],
  lead: [0, 600, 25],
  bgSpeed: [0, 4, 0.1],
  bgBlur: [0, 1, 0.05],
  bgBrightness: [0.1, 1, 0.05],
  bgColors: [0, 2, 0.1],
  bgZoom: [0.4, 2.5, 0.1],
  bgVignette: [0, 2, 0.1],
  buttons: [0.8, 1.3, 0.05],
  glass: [0, 1, 0.05],
  hideAfter: [0, 20, 1],
  latency: [0, 1000, 20],
} as const;
type Numbers = Record<keyof typeof RANGES, number>;

interface Flags {
  /** Велика обкладинка над назвою, коли телефон вертикально. */
  stack: boolean;
  showCover: boolean;
  showMeta: boolean;
  showAlbum: boolean;
  showButtons: boolean;
  showProgress: boolean;
  caps: boolean;
  hidePast: boolean;
  dots: boolean;
  tapSeek: boolean;
  timeLeft: boolean;
  /** Лишаються на екрані, коли решту керування сховано. */
  keepButtons: boolean;
  keepProgress: boolean;
  keepMeta: boolean;
  keepTools: boolean;
  awake: boolean;
  calm: boolean;
  solid: boolean;
  /** Окреме розташування для горизонтального положення. */
  split: boolean;
}
interface Colors {
  colorOwn: string;
  bgOwn: string;
}
export type Settings = Choices & Numbers & Flags & Colors;
export type Key = keyof Settings;

/** Не входить у стилі: стосується пристрою та звичок, а не вигляду. */
const PERSONAL = ['latency', 'calm', 'solid', 'awake', 'swipe', 'tapSeek', 'hideAfter', 'keepButtons', 'keepProgress', 'keepMeta', 'keepTools', 'timeLeft', 'split', 'lead', 'buttons'] as const satisfies readonly Key[];
/** Те, що може відрізнятися для вертикального й горизонтального положення. */
export const PLACE = [
  'mode', 'side', 'stack', 'shape', 'coverSize', 'metaSize', 'metaAlign', 'btnAlign', 'vAlign', 'showCover', 'showMeta', 'showAlbum', 'showButtons', 'showProgress',
  'margins', 'textWidth', 'anchor', 'align', 'size', 'spacing', 'lineHeight', 'neighbors',
] as const satisfies readonly Key[];

export function defaults(): Settings {
  const phone = typeof screen !== 'undefined' && Math.min(screen.width, screen.height) < 600;
  return {
    mode: phone ? 'text' : 'cover', side: 'start', stack: false, shape: 'round', coverSize: 1, metaSize: 1, metaAlign: 'left', btnAlign: 'center', vAlign: 'center',
    showCover: true, showMeta: true, showAlbum: true, showButtons: true, showProgress: true,
    margins: 1, textWidth: 1, anchor: 0.42,
    align: 'left', font: 'system', size: 1, weight: 700, spacing: 1, lineHeight: 1.15, tracking: -0.02, caps: false,
    color: 'white', colorOwn: '#ffd9a0', neighbors: 5, hidePast: false, dim: 0.45, blur: 1, grow: 0.05, glow: 1, shadow: 0, dots: true, motion: 1, lead: 150,
    bgStyle: 'flow', bgOwn: '#1d3b4a', bgSpeed: 1, bgBlur: 0.6, bgBrightness: 0.6, bgColors: 1, bgZoom: 1, bgVignette: 1,
    buttons: 1, glass: 0.4, hideAfter: 4, keepButtons: false, keepProgress: false, keepMeta: false, keepTools: false, swipe: 'mode', tapSeek: true, timeLeft: false, awake: true,
    latency: 0, calm: false, solid: false, split: false,
  };
}

/** Лишає тільки відомі ключі з правильними значеннями: стиль міг прийти від іншої людини. */
export function clean(raw: unknown): Partial<Settings> {
  const out: Record<string, unknown> = {};
  if (!raw || typeof raw !== 'object') return out;
  const base = defaults() as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(raw)) {
    if (!Object.hasOwn(base, k) || typeof v !== typeof base[k]) continue;
    if (Object.hasOwn(CHOICES, k)) {
      if ((CHOICES[k as keyof Choices] as readonly string[]).includes(v as string)) out[k] = v;
    } else if (Object.hasOwn(RANGES, k)) {
      const [min, max] = RANGES[k as keyof Numbers];
      if (Number.isFinite(v)) out[k] = Math.min(max, Math.max(min, v as number));
    } else if (typeof v !== 'string' || /^#[0-9a-f]{6}$/i.test(v)) out[k] = v;
  }
  return out as Partial<Settings>;
}

const pick = (s: Partial<Settings>, test: (k: Key) => boolean) =>
  Object.fromEntries(Object.entries(s).filter(([k]) => test(k as Key))) as Partial<Settings>;
const personal = (k: Key) => (PERSONAL as readonly Key[]).includes(k);
const placed = (k: Key) => (PLACE as readonly Key[]).includes(k);

export interface Style {
  name: string;
  look: Partial<Settings>;
}

export const PRESETS: Style[] = [
  { name: 'Типовий', look: {} },
  { name: 'Кіно', look: { mode: 'text', align: 'center', size: 1.2, weight: 600, neighbors: 1, blur: 0.5, dim: 0.35, anchor: 0.48, spacing: 1.8, bgBrightness: 0.45, bgVignette: 1.8 } },
  { name: 'Караоке', look: { mode: 'text', align: 'center', size: 1.15, weight: 900, neighbors: 2, blur: 0, dim: 0.55, grow: 0.25, color: 'cover', anchor: 0.45, glow: 2 } },
  { name: 'Платівка', look: { mode: 'cover', shape: 'vinyl', stack: true, metaAlign: 'center', bgStyle: 'spin', bgBlur: 0.35, bgBrightness: 0.45 } },
  { name: 'Книжка', look: { font: 'serif', size: 0.8, weight: 500, lineHeight: 1.3, tracking: 0, spacing: 0.8, neighbors: 10, blur: 0, dim: 0.5, grow: 0, glow: 0, bgStyle: 'color', bgBrightness: 0.45 } },
  { name: 'Ніч', look: { mode: 'text', weight: 600, neighbors: 3, blur: 0.5, dim: 0.3, glow: 0, color: 'cover', bgStyle: 'black' } },
];

const KEY = 'spivnyk.settings';
const WIDE = 'spivnyk.settings.wide';
const STYLES = 'spivnyk.styles';
const MAX_STYLES = 30;
type Listener = (s: Settings, changed: Key | null) => void;

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null; /* зіпсовані або недоступні налаштування: беремо типові */
  }
};

export class SettingsStore {
  /** Те, що діє зараз, з урахуванням положення екрана. */
  value: Settings;
  styles: Style[];
  /** Налаштування до застосування стилю, щоб можна було повернутися. */
  undo: { base: Settings; wide: Partial<Settings> } | null = null;
  private base: Settings;
  private wide: Partial<Settings>;
  private listeners = new Set<Listener>();
  private landscape = typeof matchMedia === 'undefined' ? null : matchMedia('(orientation: landscape)');

  constructor() {
    this.base = { ...defaults(), ...clean(read(KEY)) };
    this.wide = pick(clean(read(WIDE)), placed);
    const saved = read(STYLES);
    this.styles = (Array.isArray(saved) ? saved : [])
      .filter((s) => typeof s?.name === 'string')
      .map((s) => ({ name: s.name.slice(0, 40), look: pick(clean(s.look), (k) => !personal(k)) }));
    this.value = this.merge();
    this.landscape?.addEventListener('change', () => this.base.split && this.refresh(null));
  }

  get isWide(): boolean {
    return this.landscape?.matches ?? false;
  }

  set<K extends Key>(key: K, v: Settings[K]): void {
    if (this.value[key] === v) return;
    if (key === 'split') this.resplit(v as boolean);
    else if (this.base.split && this.isWide && placed(key)) this.wide[key] = v;
    else this.base[key] = v;
    this.save();
    this.refresh(key === 'split' ? null : key);
  }

  /** Стиль міняє лише вигляд; усе, чого в ньому нема, стає типовим. */
  apply(look: Partial<Settings>): void {
    this.remember();
    const mode = this.value.mode;
    const next = { ...pick(defaults(), (k) => !personal(k)), mode, ...pick(clean(look), (k) => !personal(k)) };
    if (this.base.split && this.isWide) {
      Object.assign(this.base, pick(next, (k) => !placed(k)));
      this.wide = pick(next, placed);
    } else Object.assign(this.base, next);
    this.save();
    this.refresh(null);
  }

  reset(keys?: readonly Key[]): void {
    this.remember();
    const std = defaults();
    if (keys) {
      for (const k of keys) {
        if (this.base.split && this.isWide && placed(k)) delete this.wide[k];
        else (this.base as unknown as Record<string, unknown>)[k] = std[k];
      }
      // У горизонтальному профілі типове значення записуємо явно, бо інакше візьметься вертикальне.
      if (this.base.split && this.isWide) this.wide = { ...pick(std, (k) => placed(k) && keys.includes(k)), ...this.wide };
    } else {
      this.base = { ...std, mode: this.value.mode };
      this.wide = {};
    }
    this.save();
    this.refresh(null);
  }

  back(): void {
    if (!this.undo) return;
    ({ base: this.base, wide: this.wide } = this.undo);
    this.undo = null;
    this.save();
    this.refresh(null);
  }

  look(): Partial<Settings> {
    return pick(this.value, (k) => !personal(k));
  }

  saveStyle(name: string, look = this.look()): boolean {
    const others = this.styles.filter((s) => s.name !== name);
    if (others.length >= MAX_STYLES) return false;
    this.styles = [...others, { name, look: pick(clean(look), (k) => !personal(k)) }];
    return this.store(STYLES, this.styles);
  }

  removeStyle(name: string): void {
    this.styles = this.styles.filter((s) => s.name !== name);
    this.store(STYLES, this.styles);
  }

  /** Повертає функцію, яка відписує. */
  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private remember(): void {
    this.undo = { base: { ...this.base }, wide: { ...this.wide } };
  }

  private resplit(on: boolean): void {
    // Вмикаємо: обидва положення починають з однакового. Вимикаємо: лишається те, що на екрані.
    if (on) this.wide = pick(this.base, placed);
    else {
      Object.assign(this.base, pick(this.value, placed));
      this.wide = {};
    }
    this.base.split = on;
  }

  private merge(): Settings {
    return { ...this.base, ...(this.base.split && this.isWide ? this.wide : {}) };
  }

  private refresh(key: Key | null): void {
    this.value = this.merge();
    for (const fn of this.listeners) fn(this.value, key);
  }

  private save(): void {
    this.store(KEY, this.base);
    this.store(WIDE, this.wide);
  }

  private store(key: string, v: unknown): boolean {
    try {
      localStorage.setItem(key, JSON.stringify(v));
      return true;
    } catch {
      return false; /* приватний режим */
    }
  }
}

// ---------- код стилю, яким можна поділитися ----------

const MARK = 'spivnyk1:';

export function encodeStyle(s: Style): string {
  const std = defaults();
  const look = Object.fromEntries(Object.entries(s.look).filter(([k, v]) => k === 'mode' || std[k as Key] !== v));
  const bytes = new TextEncoder().encode(JSON.stringify({ name: s.name, look }));
  return MARK + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodeStyle(code: string): Style | null {
  const body = code.trim().replace(/\s+/g, '');
  if (!body.startsWith(MARK)) return null;
  try {
    const bytes = Uint8Array.from(atob(body.slice(MARK.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as { name?: unknown; look?: unknown };
    return { name: String(raw.name || 'Стиль').slice(0, 40), look: pick(clean(raw.look), (k) => !personal(k)) };
  } catch {
    return null;
  }
}

export const settings = new SettingsStore();
