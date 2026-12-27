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
  /** Де стоїть вузька колонка тексту; auto — там, куди вирівняно рядки. */
  textPlace: ['auto', 'left', 'center', 'right'],
  color: ['white', 'cover', 'own'],
  /** Колір неактивних рядків. */
  restColor: ['same', 'cover', 'own'],
  lineAnim: ['spring', 'smooth', 'fade', 'none'],
  bgStyle: ['flow', 'spin', 'grad', 'color', 'own', 'black'],
  bgGrad: ['cover', 'own'],
  /** За чи проти годинникової стрілки. */
  bgDir: ['cw', 'ccw'],
  /** Де кнопки й смужка часу. */
  ctl: ['bottom', 'top'],
  btnStyle: ['plain', 'glass', 'solid', 'line'],
  barColor: ['white', 'cover'],
  swipe: ['mode', 'skip', 'off'],
} as const;
type Choices = { [K in keyof typeof CHOICES]: (typeof CHOICES)[K][number] };
export type Mode = Choices['mode'];
export type Align = Choices['align'];
export type Font = Choices['font'];

/** Межі повзунків: [найменше, найбільше, крок]. */
export const RANGES = {
  coverSize: [0.4, 1.6, 0.05],
  coverRound: [0, 3, 0.1],
  coverShadow: [0, 2, 0.1],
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
  bgAngle: [0, 345, 15],
  bgDim: [0, 0.9, 0.05],
  /** Центр обертання й місце обкладинки, у відсотках екрана: 0;0 — лівий верхній кут. */
  pivotX: [0, 100, 1],
  pivotY: [0, 100, 1],
  coverX: [0, 100, 1],
  coverY: [0, 100, 1],
  barHeight: [2, 16, 1],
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
  showPlay: boolean;
  showSkip: boolean;
  showTimes: boolean;
  showTextBtn: boolean;
  showModeBtn: boolean;
  showFullBtn: boolean;
  /** Чи рухається тло. */
  bgMove: boolean;
  /** Не дає тлу стати таким світлим, що білий текст зникне. */
  bgSafe: boolean;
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
  /** Окремі не лише розташування й кнопки, а й шрифт, кольори, рядки та тло. */
  splitAll: boolean;
  /** Окремий для горизонтального лише фон. */
  splitBg: boolean;
  /** Лише для телевізора: власний фон, а не такий, як на телефоні. */
  tvBack: boolean;
}
interface Colors {
  colorOwn: string;
  restOwn: string;
  bgOwn: string;
  bgOwn2: string;
}
export type Settings = Choices & Numbers & Flags & Colors;
export type Key = keyof Settings;

/** Стосується пристрою та звичок, а не вигляду: у пресети не входить ніколи. */
const DEVICE = ['latency', 'calm', 'solid', 'awake', 'swipe', 'tapSeek', 'split', 'splitAll', 'splitBg', 'tvBack', 'lead'] as const satisfies readonly Key[];
/** У власні пресети входить, але готовий пресет без цих ключів їх не чіпає. */
const HABIT = ['hideAfter', 'keepButtons', 'keepProgress', 'keepMeta', 'keepTools', 'timeLeft', 'buttons'] as const satisfies readonly Key[];
/** Те, що може відрізнятися для вертикального й горизонтального положення. */
export const PLACE = [
  'mode', 'side', 'stack', 'shape', 'coverSize', 'coverRound', 'coverShadow', 'metaSize', 'metaAlign', 'btnAlign', 'vAlign', 'showCover', 'showMeta', 'showAlbum', 'showButtons', 'showProgress',
  'showPlay', 'showSkip', 'showTimes', 'showTextBtn', 'showModeBtn', 'showFullBtn', 'ctl', 'btnStyle', 'buttons', 'barHeight', 'hideAfter', 'keepButtons', 'keepProgress', 'keepMeta', 'keepTools',
  'margins', 'textWidth', 'textPlace', 'anchor', 'align', 'size', 'weight', 'spacing', 'lineHeight', 'neighbors',
] as const satisfies readonly Key[];

/** Усе, що стосується фону. */
export const BACK = [
  'bgStyle', 'bgGrad', 'bgOwn', 'bgOwn2', 'bgAngle', 'bgMove', 'bgSpeed', 'bgDir', 'pivotX', 'pivotY', 'coverX', 'coverY', 'bgBlur', 'bgBrightness', 'bgColors', 'bgZoom', 'bgVignette', 'bgDim', 'bgSafe',
] as const satisfies readonly Key[];

export function defaults(): Settings {
  const phone = typeof screen !== 'undefined' && Math.min(screen.width, screen.height) < 600;
  return {
    mode: phone ? 'text' : 'cover', side: 'start', stack: false, shape: 'round', coverSize: 1, coverRound: 1, coverShadow: 1, metaSize: 1, metaAlign: 'left', btnAlign: 'center', vAlign: 'center',
    showCover: true, showMeta: true, showAlbum: true, showButtons: true, showProgress: true,
    showPlay: true, showSkip: true, showTimes: true, showTextBtn: true, showModeBtn: true, showFullBtn: true,
    ctl: 'bottom', btnStyle: 'plain', barHeight: 6, barColor: 'white',
    margins: 1, textWidth: 1, textPlace: 'auto', anchor: 0.42,
    align: 'left', font: 'system', size: 1, weight: 700, spacing: 1, lineHeight: 1.15, tracking: -0.02, caps: false,
    color: 'white', colorOwn: '#ffd9a0', restColor: 'same', restOwn: '#9fb4c0', neighbors: 5, hidePast: false, dim: 0.45, blur: 1, grow: 0.05, glow: 1, shadow: 0, dots: true, motion: 1, lineAnim: 'spring', lead: 150,
    bgStyle: 'spin', bgOwn: '#1d3b4a', bgOwn2: '#7a3b5e', bgGrad: 'cover', bgAngle: 150, bgMove: true, bgSafe: true, bgSpeed: 1, bgBlur: 0.6, bgBrightness: 0.6, bgColors: 1, bgZoom: 1, bgVignette: 1, bgDir: 'cw', bgDim: 0, pivotX: 50, pivotY: 50, coverX: 50, coverY: 50,
    buttons: 1, glass: 0.4, hideAfter: 4, keepButtons: false, keepProgress: false, keepMeta: false, keepTools: false, swipe: 'mode', tapSeek: true, timeLeft: false, awake: true,
    latency: 0, calm: false, solid: false, split: false, splitAll: false, splitBg: false, tvBack: false,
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

const pick = (s: Partial<Settings>, test: (k: Key) => boolean): Partial<Settings> =>
  Object.fromEntries(Object.entries(s).filter(([k]) => test(k as Key))) as Partial<Settings>;
const has = (list: readonly Key[]) => (k: Key) => list.includes(k);
const device = has(DEVICE);
const habit = has(HABIT);
const placed = has(PLACE);
const backdrop = has(BACK);
/** Усе, що можна покласти в пресет. */
const visual = (k: Key) => !device(k);

export interface Style {
  name: string;
  look: Partial<Settings>;
  /** Окремий вигляд для горизонтального положення. */
  wide?: Partial<Settings>;
}

export const PRESETS: Style[] = [
  { name: 'Типовий', look: {} },
  { name: 'Кіно', look: { mode: 'text', align: 'center', size: 1.2, weight: 600, neighbors: 1, blur: 0.5, dim: 0.35, anchor: 0.48, spacing: 1.8, bgBrightness: 0.45, bgVignette: 1.8 } },
  { name: 'Караоке', look: { mode: 'text', align: 'center', size: 1.15, weight: 900, neighbors: 2, blur: 0, dim: 0.55, grow: 0.25, color: 'cover', anchor: 0.45, glow: 2 } },
  { name: 'Платівка', look: { mode: 'cover', shape: 'vinyl', stack: true, metaAlign: 'center', bgStyle: 'spin', bgBlur: 0.35, bgBrightness: 0.45 } },
  { name: 'Книжка', look: { font: 'serif', size: 0.8, weight: 500, lineHeight: 1.3, tracking: 0, spacing: 0.8, neighbors: 10, blur: 0, dim: 0.5, grow: 0, glow: 0, lineAnim: 'smooth', bgStyle: 'color', bgBrightness: 0.45 } },
  { name: 'Ніч', look: { mode: 'text', weight: 600, neighbors: 3, blur: 0.5, dim: 0.3, glow: 0, color: 'cover', bgStyle: 'black' } },
  { name: 'Захід', look: { bgStyle: 'grad', bgGrad: 'own', bgOwn: '#f0644b', bgOwn2: '#2b1d5c', bgAngle: 165, bgBrightness: 0.75, restColor: 'own', restOwn: '#ffc9a8', blur: 0.3, dim: 0.6, btnStyle: 'solid' } },
  { name: 'Плакат', look: { mode: 'text', caps: true, size: 1.35, weight: 900, lineHeight: 0.95, tracking: -0.03, neighbors: 1, blur: 0, dim: 0.25, grow: 0, glow: 0, lineAnim: 'none', bgStyle: 'grad', bgGrad: 'cover', bgBrightness: 0.7, btnStyle: 'line' } },
  { name: 'Галерея', look: { mode: 'cover', stack: true, coverSize: 1.2, coverRound: 0.3, coverShadow: 1.8, metaAlign: 'center', align: 'center', size: 0.85, neighbors: 1, lineAnim: 'fade', ctl: 'bottom', btnStyle: 'glass', bgBrightness: 0.5 } },
];

/** Що на телевізорі налаштовують окремо від телефона. */
export const TV_KEYS = [
  'mode', 'size', 'align', 'side', 'textWidth', 'neighbors', 'spacing', 'showCover', 'showMeta', 'coverSize', 'metaSize', 'lead', 'tvBack',
] as const satisfies readonly Key[];

/** Готові фони: міняють лише фон, решта вигляду лишається. */
export const BACKS: Style[] = [
  { name: 'Рівно по центру', look: {} },
  { name: 'Спокій', look: { bgSpeed: 0.4, bgBlur: 0.9, bgBrightness: 0.5, bgDim: 0.1 } },
  { name: 'Виразна', look: { bgBlur: 0.15, bgBrightness: 0.55, bgSpeed: 0.6, bgZoom: 0.7 } },
  { name: 'З кута', look: { pivotX: 0, pivotY: 100, coverX: 100, coverY: 0, bgSpeed: 0.7 } },
  { name: 'Орбіта', look: { coverX: 50, coverY: 0, bgSpeed: 1.2, bgZoom: 0.4, bgDir: 'ccw' } },
  { name: 'Плями', look: { bgStyle: 'flow' } },
  { name: 'Сутінки', look: { bgDim: 0.5, bgColors: 0.7, bgSpeed: 0.5 } },
  { name: 'Нерухома', look: { bgMove: false, bgBlur: 0.45 } },
];

const KEY = 'spivnyk.settings';
const OWN_BACKS = 'spivnyk.backs';
const STYLES = 'spivnyk.styles';
const MAX_STYLES = 60;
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
  /** Власні фони. */
  backs: Style[];
  /** Налаштування до застосування пресета чи скидання, щоб можна було повернутися. */
  undo: { base: Settings; wide: Partial<Settings> } | null = null;
  private base: Settings;
  private wide: Partial<Settings>;
  private listeners = new Set<Listener>();
  private landscape = typeof matchMedia === 'undefined' ? null : matchMedia('(orientation: landscape)');
  private frozen = false;

  /** Телефон і телевізор мають однаково влаштовані, але окремі сховища. */
  constructor(private name = KEY, private own: Partial<Settings> = {}) {
    this.base = { ...defaults(), ...own, ...clean(read(name)) };
    this.wide = pick(clean(read(`${name}.wide`)), visual);
    const saved = read(STYLES);
    this.styles = (Array.isArray(saved) ? saved : []).map(toStyle).filter((x) => x !== null).slice(0, MAX_STYLES);
    const backs = read(OWN_BACKS);
    this.backs = (Array.isArray(backs) ? backs : []).map(toStyle).filter((x) => x !== null).slice(0, MAX_STYLES);
    this.value = this.merge();
    this.landscape?.addEventListener('change', () => (this.base.split || this.base.splitBg) && this.refresh(null));
  }

  /** Екран телевізора лише показує чужі налаштування й нічого не записує. */
  freeze(): void {
    this.frozen = true;
  }

  mirror(look: Settings): void {
    const changed = (Object.keys(look) as Key[]).filter((k) => look[k] !== this.value[k]);
    if (!changed.length) return;
    this.base = { ...look, split: false, splitAll: false, splitBg: false };
    this.wide = {};
    this.refresh(changed.length === 1 ? changed[0] : null);
  }

  /** Вигляд для горизонтального екрана, хоч би як зараз тримали телефон. */
  get flat(): Settings {
    return { ...this.base, ...pick(this.wide, (k) => this.apart(k)) };
  }

  get isWide(): boolean {
    return this.landscape?.matches ?? false;
  }

  /** Чи зберігається цей ключ окремо для горизонтального положення. */
  private apart(k: Key): boolean {
    const { split, splitAll, splitBg } = this.base;
    return (split && (splitAll ? visual(k) : placed(k))) || (splitBg && backdrop(k));
  }
  private get inWide(): boolean {
    return this.isWide;
  }

  set<K extends Key>(key: K, v: Settings[K]): void {
    if (this.value[key] === v) return;
    const scope = key === 'split' || key === 'splitAll' || key === 'splitBg';
    if (scope) this.resplit(key, v as boolean);
    else if (this.inWide && this.apart(key)) this.wide[key] = v;
    else this.base[key] = v;
    this.save();
    this.refresh(scope ? null : key);
  }

  /** Пресет міняє лише вигляд; усе, чого в ньому нема, стає типовим, а звички лишаються. */
  apply(look: Partial<Settings>, wide?: Partial<Settings>): void {
    this.remember();
    const next = full(look, this.value.mode);
    if (wide) {
      const w = pick(clean(wide), visual);
      const keys = Object.keys(w) as Key[];
      const all = keys.some((k) => !placed(k) && !backdrop(k));
      Object.assign(this.base, next, { split: keys.some(placed), splitAll: all, splitBg: !all && keys.some(backdrop) });
      this.wide = pick({ ...next, ...w }, (k) => this.apart(k));
    } else if (this.inWide) {
      // Пресет без горизонтального вигляду міняє лише те положення, яке зараз на екрані.
      Object.assign(this.base, pick(next, (k) => !this.apart(k)));
      this.wide = { ...this.wide, ...pick(next, (k) => this.apart(k)) };
    } else Object.assign(this.base, next);
    this.save();
    this.refresh(null);
  }

  reset(keys?: readonly Key[]): void {
    this.remember();
    const std = { ...defaults(), ...this.own };
    if (keys) {
      const own = (k: Key) => this.inWide && this.apart(k);
      Object.assign(this.base, pick(std, (k) => keys.includes(k) && !own(k)));
      // У горизонтальному профілі типове значення записуємо явно, бо інакше візьметься вертикальне.
      Object.assign(this.wide, pick(std, (k) => keys.includes(k) && own(k)));
    } else {
      this.base = std;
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

  /** Теперішній вигляд, готовий до збереження. */
  look(): Omit<Style, 'name'> {
    const look = pick(this.base, visual);
    return this.base.split || this.base.splitBg ? { look, wide: pick(this.wide, (k) => this.apart(k)) } : { look };
  }

  /** Чи саме так зараз виглядає екран. */
  isNow(s: Omit<Style, 'name'>): boolean {
    const own = { ...s.look, ...(this.isWide ? s.wide : {}) };
    const want = { ...pick(this.value, habit), ...full(own, this.value.mode) };
    return (Object.keys(want) as Key[]).every((k) => want[k] === this.value[k]);
  }

  /** Вільна назва: «Мій», «Мій 2», «Мій 3»… */
  freeName(name: string, except = ''): string {
    const base = tidy(name) || 'Мій пресет';
    const taken = (n: string) => n !== except && [...PRESETS, ...this.styles].some((s) => s.name.toLocaleLowerCase('uk') === n.toLocaleLowerCase('uk'));
    let n = base;
    for (let i = 2; taken(n); i++) n = `${base.slice(0, 40 - String(i).length - 1)} ${i}`;
    return n;
  }

  /** Додає пресет; повертає його назву або null, якщо місця нема чи пристрій не зберіг. */
  addStyle(name: string, from: Omit<Style, 'name'> = this.look(), at = this.styles.length): string | null {
    if (this.styles.length >= MAX_STYLES) return null;
    const next = toStyle({ ...from, name: this.freeName(name) })!;
    return this.keep([...this.styles.slice(0, at), next, ...this.styles.slice(at)]) ? next.name : null;
  }

  /** Записує теперішній вигляд у наявний пресет. */
  updateStyle(name: string): boolean {
    return this.keep(this.styles.map((s) => (s.name === name ? { name, ...this.look() } : s)));
  }

  renameStyle(name: string, to: string): string | null {
    const next = this.freeName(to || name, name);
    return this.keep(this.styles.map((s) => (s.name === name ? { ...s, name: next } : s))) ? next : null;
  }

  duplicateStyle(name: string): string | null {
    const i = this.styles.findIndex((s) => s.name === name);
    return i < 0 ? null : this.addStyle(`${name.slice(0, 34)} копія`, this.styles[i], i + 1);
  }

  removeStyle(name: string): boolean {
    return this.keep(this.styles.filter((s) => s.name !== name));
  }

  /** Міняє лише фон. */
  applyBack(look: Partial<Settings>): void {
    this.remember();
    const next = { ...pick(defaults(), backdrop), ...pick(clean(look), backdrop) };
    Object.assign(this.base, pick(next, (k) => !(this.inWide && this.apart(k))));
    Object.assign(this.wide, pick(next, (k) => this.inWide && this.apart(k)));
    this.save();
    this.refresh(null);
  }

  isBackNow(look: Partial<Settings>): boolean {
    const want = { ...pick(defaults(), backdrop), ...pick(clean(look), backdrop) };
    return BACK.every((k) => want[k] === this.value[k]);
  }

  /** Зберігає теперішній фон; повертає назву або null. */
  addBack(name: string, look: Partial<Settings> = this.value): string | null {
    if (this.backs.length >= MAX_STYLES) return null;
    const base = tidy(name) || 'Мій фон';
    const taken = (n: string) => [...BACKS, ...this.backs].some((s) => s.name.toLocaleLowerCase('uk') === n.toLocaleLowerCase('uk'));
    let n = base;
    for (let i = 2; taken(n); i++) n = `${base.slice(0, 36)} ${i}`;
    return this.keepBacks([...this.backs, { name: n, look: pick(look, backdrop) }]) ? n : null;
  }

  removeBack(name: string): boolean {
    return this.keepBacks(this.backs.filter((s) => s.name !== name));
  }

  private keepBacks(backs: Style[]): boolean {
    if (!this.store(OWN_BACKS, backs)) return false;
    this.backs = backs;
    return true;
  }

  private keep(styles: Style[]): boolean {
    if (!this.store(STYLES, styles)) return false;
    this.styles = styles;
    return true;
  }

  /** Повертає функцію, яка відписує. */
  on(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  private remember(): void {
    this.undo = { base: { ...this.base }, wide: { ...this.wide } };
  }

  private resplit(key: 'split' | 'splitAll' | 'splitBg', on: boolean): void {
    const keys = Object.keys(defaults()) as Key[];
    const before = new Set(keys.filter((k) => this.apart(k)));
    const shown = { ...this.value };
    this.base[key] = on;
    for (const k of keys) {
      const now = this.apart(k);
      // Стало окремим: обидва положення починають з однакового. Стало спільним: лишається те, що на екрані.
      if (now && !before.has(k)) Object.assign(this.wide, { [k]: this.base[k] });
      if (!now && before.has(k)) {
        Object.assign(this.base, { [k]: shown[k] });
        delete this.wide[k];
      }
    }
  }

  private merge(): Settings {
    return { ...this.base, ...(this.inWide ? pick(this.wide, (k) => this.apart(k)) : {}) };
  }

  private refresh(key: Key | null): void {
    this.value = this.merge();
    for (const fn of this.listeners) fn(this.value, key);
  }

  private save(): void {
    if (this.frozen) return;
    this.store(this.name, this.base);
    this.store(`${this.name}.wide`, this.wide);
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

/** Повний вигляд пресета: чого в ньому нема, те типове; звички — лише якщо записані. */
function full(look: Partial<Settings>, mode: Mode): Partial<Settings> {
  return { ...pick(defaults(), (k) => visual(k) && !habit(k)), mode, ...pick(clean(look), visual) };
}

const tidy = (name: string) => name.replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, 40).trim();

/** Пресет із чужих або старих даних; null, якщо це не пресет. */
function toStyle(raw: unknown): Style | null {
  const s = raw as Partial<Style> | null;
  if (!s || typeof s !== 'object' || typeof s.name !== 'string' || !tidy(s.name) || !s.look || typeof s.look !== 'object' || Array.isArray(s.look)) return null;
  const out: Style = { name: tidy(s.name), look: pick(clean(s.look), visual) };
  if (s.wide && typeof s.wide === 'object') out.wide = pick(clean(s.wide), visual);
  return out;
}

// ---------- файл пресетів ----------

const FILE_KIND = 'presets';

export function stylesToFile(styles: Style[]): string {
  return JSON.stringify({ app: 'spivnyk', kind: FILE_KIND, version: 1, presets: styles }, null, 1);
}

export type FileResult = { styles: Style[]; skipped: number } | { error: string };

/** Читає файл пресетів; пошкоджені записи пропускає, а чужий файл відхиляє з поясненням. */
export function stylesFromFile(text: string): FileResult {
  let raw: { app?: unknown; kind?: unknown; presets?: unknown; own?: unknown } | null;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    return { error: 'Файл пошкоджено: його не вдалося прочитати. Збережи його ще раз на тому пристрої, де він працював.' };
  }
  if (raw?.app === 'spivnyk' && Array.isArray(raw.own)) return { error: 'Це копія текстів, а не пресети. Відкрий її в «Мої тексти» → «Відновити з копії».' };
  if (raw?.app !== 'spivnyk' || raw.kind !== FILE_KIND || !Array.isArray(raw.presets)) return { error: 'Це не файл пресетів «Співника».' };
  const styles = raw.presets.map(toStyle).filter((s) => s !== null);
  if (!styles.length) return { error: 'У цьому файлі немає жодного цілого пресета.' };
  return { styles, skipped: raw.presets.length - styles.length };
}

// ---------- код пресета, яким можна поділитися ----------

const MARK = 'spivnyk1:';

export function encodeStyle(s: Style): string {
  const std = defaults();
  const look = Object.fromEntries(Object.entries(s.look).filter(([k, v]) => k === 'mode' || k === 'bgStyle' || habit(k as Key) || std[k as Key] !== v));
  const bytes = new TextEncoder().encode(JSON.stringify({ name: s.name, look, wide: s.wide }));
  return MARK + btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodeStyle(code: string): Style | null {
  const body = code.trim().replace(/\s+/g, '');
  if (!body.startsWith(MARK)) return null;
  try {
    const bytes = Uint8Array.from(atob(body.slice(MARK.length).replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as { name?: unknown; look?: object };
    // У старих кодах типового фону не записано, а типовими тоді були «Плями».
    return toStyle({ ...raw, look: raw.look && { bgStyle: 'flow', ...raw.look }, name: String(raw.name || 'Стиль') });
  } catch {
    return null;
  }
}

export const settings = new SettingsStore();
/** Налаштування телевізора; діють лише TV_KEYS і, якщо ввімкнено власний фон, BACK. */
export const tv = new SettingsStore('spivnyk.tv', { mode: 'cover' });

/** Повний вигляд телевізора: своє — зі сховища телевізора, решта (шрифт, кольори, рух) — як на телефоні. */
export function tvLook(phone = settings, screen = tv): Settings {
  const own = screen.value;
  return {
    ...phone.flat, ...pick(own, has(TV_KEYS)), ...(own.tvBack ? pick(own, backdrop) : {}),
    split: false, splitAll: false, splitBg: false, showAlbum: true, vAlign: 'center', stack: false, ctl: 'bottom', textPlace: 'auto', margins: 1, anchor: 0.45,
  };
}
