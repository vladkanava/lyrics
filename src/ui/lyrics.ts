import { cueAt, type Cue } from '../core/lrc';
import { settings } from '../core/settings';
import { h } from './dom';

interface Row {
  el: HTMLElement;
  cue: Cue;
  height: number;
  dots?: HTMLElement[];
  shown: boolean;
}

const RESUME_MS = 3500;
const TAP_SLOP = 9;

type Content = { kind: 'empty' } | { kind: 'synced' } | { kind: 'plain' };

export class LyricsView {
  readonly el = h('div', { class: 'lyrics' });
  onSeek: (time: number) => void = () => {};
  /** Провели вбік: 1 — ліворуч (далі), -1 — праворуч (назад). */
  onSwipe: (dir: 1 | -1) => void = () => {};
  /** Дотик повз рядки. */
  onTap: () => void = () => {};
  canSeek = true;
  /** Скільки знизу закрила панель налаштувань: рядок стає посередині видимої частини. */
  private cut = 0;
  /** Скільки згори й знизу зайнято кнопками: високий рядок не повинен під них заїжджати. */
  private pads: [number, number] = [0, 0];

  private inner = h('div', { class: 'lyrics-inner' });
  private rows: Row[] = [];
  private cues: Cue[] = [];
  private active = -2;
  private content: Content = { kind: 'empty' };
  private free = false;
  private freeY = 0;
  private velocity = 0;
  private inertia = 0;
  private resumeTimer = 0;
  private tops: number[] = [];
  private total = 0;
  /** Зсув вмісту, за якого поточний рядок стоїть на своєму місці. */
  private origin = 0;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)');

  constructor() {
    this.el.append(this.inner);
    this.setAnim();
    new ResizeObserver(() => this.measure()).observe(this.el);
    settings.on((_, key) => {
      if (key === 'lineAnim' || key === null) this.setAnim();
      if (!key?.startsWith('bg')) requestAnimationFrame(() => this.measure());
    });
    void document.fonts?.ready.then(() => this.measure());
    window.addEventListener('spivnyk-font', () => requestAnimationFrame(() => this.measure()));
    this.bindPointer();
  }

  private setAnim(): void {
    this.el.dataset.anim = settings.value.lineAnim;
  }

  clear(): void {
    this.reset('empty');
  }

  setCut(px: number): void {
    if (Math.abs(px - this.cut) < 1) return;
    this.cut = px;
    this.layout(true);
  }

  setPads(top: number, bottom: number): void {
    if (Math.abs(top - this.pads[0]) < 1 && Math.abs(bottom - this.pads[1]) < 1) return;
    this.pads = [top, bottom];
    this.measure();
  }

  /** Рядок починає виїжджати трохи раніше, щоб стати на місце рівно вчасно. */
  private get lead(): number {
    return settings.value.lead / 1000;
  }

  private get view(): number {
    return Math.max(80, this.el.clientHeight - this.cut);
  }

  setPlain(text: string): void {
    this.reset('plain');
    const stanzas = text.replace(/\r/g, '').trim().split(/\n\s*\n/);
    this.inner.append(
      ...stanzas.map((s) => h('div', { class: 'stanza' }, ...s.split('\n').map((l) => h('p', { class: 'plain' }, l.trim())))),
    );
    this.el.scrollTop = 0;
    this.measure();
  }

  setCues(cues: Cue[], position: number): void {
    this.reset('synced');
    this.cues = cues;
    this.rows = cues.map((cue, i) => {
      if (cue.kind === 'gap') {
        const dots = [0, 1, 2].map(() => h('i'));
        return { el: h('div', { class: 'row gap', 'aria-hidden': 'true' }, h('span', { class: 'dots' }, ...dots)), cue, height: 0, dots, shown: false };
      }
      return { el: h('p', { class: 'row', 'data-i': i }, h('span', {}, cue.text)), cue, height: 0, shown: false };
    });
    this.inner.append(...this.rows.map((r) => r.el));
    this.active = cueAt(cues, position + this.lead);
    this.measure();
    this.update(position);
  }

  private reset(kind: Content['kind']): void {
    clearTimeout(this.resumeTimer);
    cancelAnimationFrame(this.inertia);
    this.free = false;
    this.freeY = 0;
    this.el.classList.remove('free');
    this.inner.style.transform = '';
    this.content = { kind };
    this.el.dataset.kind = kind;
    this.el.scrollTop = 0;
    this.rows = [];
    this.cues = [];
    this.active = -2;
    this.inner.replaceChildren();
  }

  /** Викликається щокадру, поки грає пісня. */
  update(position: number): void {
    if (this.content.kind !== 'synced') return;
    const i = cueAt(this.cues, position + this.lead);
    if (i !== this.active) {
      const step = i - this.active;
      this.active = i;
      this.layout(true, Math.abs(step) <= 3);
      if (this.anim === 'fade' && !this.free) {
        this.inner.getAnimations().forEach((a) => a.cancel());
        this.inner.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420 * settings.value.motion, easing: 'ease-out' });
      }
    }
    const row = this.rows[i];
    if (row?.dots) this.paintDots(row, position);
  }

  private paintDots(row: Row, position: number): void {
    const { start, end } = row.cue;
    const span = Math.max(0.1, end - start - 0.5);
    const p = Math.min(1, Math.max(0, (position - start) / span));
    row.dots!.forEach((d, n) => d.style.setProperty('--f', Math.min(1, Math.max(0, p * 3 - n)).toFixed(3)));
    const left = end - position;
    const wrap = row.dots![0].parentElement!;
    const leave = Math.min(1, Math.max(0, left / 0.45));
    const breath = this.calm ? 1 : 1 + 0.045 * Math.sin((position - start) * 2.1);
    wrap.style.transform = `scale(${(breath * (0.6 + 0.4 * leave)).toFixed(3)})`;
    wrap.style.opacity = leave.toFixed(2);
  }

  private get calm(): boolean {
    return this.reduce.matches || settings.value.calm;
  }

  /** Як рядки міняють один одного; «Менше руху» прибирає пересування. */
  private get anim(): string {
    const a = settings.value.lineAnim;
    return this.calm && a !== 'none' ? 'calm' : a;
  }

  /** Перемірює висоту рядків після зміни розміру чи шрифту. */
  measure(): void {
    if (!this.el.clientHeight) return;
    if (this.content.kind === 'plain') return this.fit([...this.inner.querySelectorAll<HTMLElement>('.plain')], Infinity);
    if (this.content.kind !== 'synced') return;
    this.fit(this.rows.filter((r) => r.cue.kind === 'line').map((r) => r.el), Math.max(90, this.el.clientHeight - this.pads[0] - this.pads[1]));
    for (const r of this.rows) r.height = r.el.offsetHeight;
    this.layout(false);
  }

  /** Зменшує рядки, у яких слово ширше за екран або які не вміщуються за висотою. */
  private fit(els: HTMLElement[], room: number): void {
    const size = new Map<HTMLElement, number>();
    for (const e of els) e.style.fontSize = '';
    for (let pass = 0; pass < 4; pass++) {
      // Перший прохід: усю пісню зменшуємо однаково, щоб сусідні рядки не стрибали в розмірі.
      const widest = pass ? 1 : Math.max(1, ...els.map((e) => (e.clientWidth ? e.scrollWidth / e.clientWidth : 1)));
      if (widest > 1.004) {
        const k = Math.max(0.55, 0.985 / widest);
        for (const e of els) { size.set(e, k); e.style.fontSize = em(e, k); }
        continue;
      }
      // Далі окремі рядки. Спершу все міряємо, потім міняємо: інакше браузер перераховував би розмітку для кожного рядка.
      const next = els.flatMap((e) => {
        const wide = e.clientWidth ? e.scrollWidth / e.clientWidth : 1;
        const high = e.offsetHeight / room;
        if (wide <= 1.004 && high <= 1) return [];
        return [[e, (size.get(e) ?? 1) * Math.min(1 / wide, high > 1 ? Math.sqrt(1 / high) : 1) * 0.985] as const];
      });
      if (!next.length) return;
      for (const [e, k] of next) {
        size.set(e, k);
        e.style.fontSize = em(e, k);
      }
    }
  }

  private layout(animate: boolean, staggered = false): void {
    if (this.content.kind !== 'synced') return;
    const { neighbors, blur, dim, hidePast, motion, anchor: at } = settings.value;
    const small = this.calm ? 1 : 1 / (1 + settings.value.grow);
    const n = this.rows.length;
    const focus = Math.max(0, this.active);
    let y = 0;
    this.tops = [];
    for (let i = 0; i < n; i++) {
      const r = this.rows[i];
      this.tops.push(y);
      // Зменшений рядок займає менше місця, інакше між сусідами були б діри.
      if (r.cue.kind === 'line' || i === this.active) y += r.height * (i === this.active ? 1 : small);
    }
    this.total = y;
    const view = this.view;
    const full = this.el.clientHeight;
    const focusRow = this.rows[focus];
    const tall = focusRow?.height ?? 0;
    const [padTop, padBottom] = this.pads;
    const lowest = Math.max(padTop, view - (this.cut ? 12 : padBottom) - tall);
    const anchor = Math.min(lowest, Math.max(this.cut ? Math.min(padTop, view * 0.2) : padTop, view * at - tall / 2));
    // Поки людина гортає сама, вміст не повинен тікати з-під пальця.
    if (!this.free) this.origin = (this.tops[focus] ?? 0) - anchor;
    const moving = animate && (this.anim === 'spring' || this.anim === 'smooth');
    const soft = animate && this.anim === 'calm';

    for (let i = 0; i < n; i++) {
      const r = this.rows[i];
      const d = i - focus;
      const dist = Math.abs(d);
      const on = i === this.active;
      const top = this.tops[i] - this.origin - (on ? 0 : (r.height * (1 - small)) / 2);
      const onScreen = top < full + 80 && top + r.height > -80;
      const shown = r.cue.kind === 'line' ? this.free || (onScreen && dist <= neighbors && !(hidePast && i < this.active)) : on;
      const st = r.el.style;
      // Невидимі рядки переставляємо без анімації: їх ніхто не бачить.
      const run = moving && (shown || r.shown);
      st.transitionProperty = run ? '' : soft && (shown || r.shown) ? 'opacity, color' : 'none';
      st.transitionDelay = run && staggered && this.anim === 'spring' ? `${Math.round(Math.max(0, Math.min(d, 7)) * 28 * motion)}ms, 0ms, 0ms, 0ms` : '0ms';
      st.transform = `translate3d(0,${top.toFixed(1)}px,0) scale(${on ? 1 : small.toFixed(4)})`;
      st.opacity = !shown ? '0' : on ? '1' : this.free ? '0.6' : fadeFor(dist, neighbors, d < 0, dim).toFixed(3);
      st.filter = on || this.free || !blur || !shown ? 'blur(0px)' : `blur(${(blur * Math.min(0.15, 0.012 + dist * 0.024)).toFixed(4)}em)`;
      // Окремий шар GPU тримаємо лише для рядків, які видно.
      st.willChange = shown || r.shown ? 'transform, opacity' : 'auto';
      st.visibility = shown || r.shown ? 'visible' : 'hidden';
      r.el.classList.toggle('on', on);
      if (on) r.el.setAttribute('aria-current', 'true');
      else r.el.removeAttribute('aria-current');
      r.shown = shown;
    }
  }

  /** Перехід до сусіднього рядка з клавіатури. */
  step(dir: 1 | -1): void {
    for (let i = Math.max(-1, this.active) + dir; i >= 0 && i < this.cues.length; i += dir) {
      if (this.cues[i].kind === 'line') return this.onSeek(this.cues[i].start);
    }
  }

  // ---------- дотики ----------

  private bindPointer(): void {
    let id = -1;
    let x0 = 0;
    let y0 = 0;
    let base = 0;
    let lastY = 0;
    let lastT = 0;
    let axis: '' | 'x' | 'y' = '';
    const el = this.el;

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || id !== -1) return;
      id = e.pointerId;
      x0 = e.clientX;
      y0 = lastY = e.clientY;
      lastT = e.timeStamp;
      axis = '';
      base = this.freeY;
      cancelAnimationFrame(this.inertia);
      this.velocity = 0;
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      if (!axis && Math.hypot(dx, dy) > TAP_SLOP) {
        axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y';
        if (axis === 'x' || this.content.kind === 'synced') el.setPointerCapture(id);
        if (axis === 'y' && this.content.kind === 'synced') this.enterFree();
      }
      if (axis === 'y' && this.content.kind === 'synced') {
        const dt = e.timeStamp - lastT;
        if (dt > 0) this.velocity = 0.7 * ((e.clientY - lastY) / dt) + 0.3 * this.velocity;
        lastY = e.clientY;
        lastT = e.timeStamp;
        this.moveFree(base + dy);
      }
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      if (e.type === 'pointercancel') {
        if (this.free) this.scheduleResume();
        return;
      }
      const dx = e.clientX - x0;
      if (axis === 'x') {
        if (Math.abs(dx) > 56) this.onSwipe(dx < 0 ? 1 : -1);
      } else if (axis === 'y') {
        if (this.free) {
          if (e.timeStamp - lastT > 80) this.velocity = 0;
          this.glide();
        }
      } else this.tap(e);
    };
    // Слухаємо все вікно: мишу могли відпустити вже над кнопкою, і тоді текст перестав би реагувати.
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    el.addEventListener(
      'wheel',
      (e) => {
        if (this.content.kind !== 'synced' || e.ctrlKey) return;
        e.preventDefault();
        this.enterFree();
        this.moveFree(this.freeY - e.deltaY * (e.deltaMode === 1 ? 30 : 1));
        this.scheduleResume();
      },
      { passive: false },
    );
  }

  private tap(e: PointerEvent): void {
    const row = (e.target as Element).closest?.('.row:not(.gap)') as HTMLElement | null;
    const i = row ? Number(row.dataset.i) : -1;
    if (i >= 0 && this.canSeek && settings.value.tapSeek && this.rows[i]?.shown) {
      this.leaveFree();
      this.onSeek(this.cues[i].start);
    } else this.onTap();
  }

  private enterFree(): void {
    clearTimeout(this.resumeTimer);
    if (this.free) return;
    this.free = true;
    this.el.classList.add('free');
    this.inner.style.transition = 'none';
    this.layout(false);
  }

  private moveFree(y: number): void {
    const middle = this.view * settings.value.anchor;
    const max = this.origin + middle;
    const min = this.origin - this.total + middle;
    this.freeY = Math.max(min, Math.min(max, y));
    this.inner.style.transform = `translate3d(0,${this.freeY.toFixed(1)}px,0)`;
  }

  private glide(): void {
    let last = performance.now();
    const run = (now: number) => {
      const dt = now - last;
      last = now;
      // Гасне за справжнім часом: на повільному екрані докручування не тягнеться вічно.
      this.velocity *= Math.exp(-dt / 325);
      this.moveFree(this.freeY + this.velocity * Math.min(40, dt));
      if (Math.abs(this.velocity) > 0.02) this.inertia = requestAnimationFrame(run);
      else this.scheduleResume();
    };
    this.inertia = requestAnimationFrame(run);
  }

  private scheduleResume(): void {
    clearTimeout(this.resumeTimer);
    this.resumeTimer = window.setTimeout(() => this.leaveFree(), RESUME_MS);
  }

  private leaveFree(): void {
    clearTimeout(this.resumeTimer);
    cancelAnimationFrame(this.inertia);
    if (!this.free) return;
    this.free = false;
    this.freeY = 0;
    this.el.classList.remove('free');
    this.inner.style.transition = this.calm ? 'none' : '';
    this.inner.style.transform = 'translate3d(0,0,0)';
    this.layout(true);
  }
}

/** Рядки без часу дрібніші вже у стилях. */
const em = (e: HTMLElement, k: number) => `${(k * (e.classList.contains('plain') ? 0.74 : 1)).toFixed(3)}em`;

function fadeFor(dist: number, neighbors: number, past: boolean, dim: number): number {
  const k = Math.max(0, 1 - (dist - 1) / Math.max(1, neighbors));
  return dim * (past ? 0.75 + 0.25 * Math.max(0, dim * 2 - 1) : 1) * (0.3 + 0.7 * k);
}
