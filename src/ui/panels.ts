import { h, iconButton } from './dom';

/** Скляна панель поверх застосунку: знизу на телефоні, збоку на комп'ютері. */
export class Panel {
  readonly dialog: HTMLDialogElement;
  readonly body = h('div', { class: 'sheet-body' });
  private titleEl: HTMLElement;
  onClose: () => void = () => {};
  /** Чи є незбережена робота: тоді перше закриття лише попереджає. */
  unsaved: () => boolean = () => false;
  private warned = false;

  constructor(title: string, opts: { wide?: boolean; back?: () => void } = {}) {
    this.titleEl = h('h2', {}, title);
    this.dialog = h(
      'dialog',
      { class: `sheet ${opts.wide ? 'full' : ''}`, 'aria-label': title },
      h(
        'header',
        { class: 'sheet-head' },
        opts.back
          ? iconButton('back', 'Назад', () => {
              if (!this.mayLeave()) return;
              this.close();
              opts.back!();
            })
          : null,
        this.titleEl,
        iconButton('close', 'Закрити', () => this.leave()),
      ),
      this.body,
    );
    const outside = (e: MouseEvent) => {
      const r = this.dialog.getBoundingClientRect();
      return e.target === this.dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    };
    // Рахуємо лише натискання, що почалося поза панеллю, а не виділення тексту з виїздом за край.
    let began = false;
    this.dialog.addEventListener('pointerdown', (e) => (began = outside(e)));
    this.dialog.addEventListener('click', (e) => began && outside(e) && this.leave());
    this.dialog.addEventListener('cancel', (e) => {
      if (e.target !== this.dialog) return;
      e.preventDefault();
      this.leave();
    });
    this.dialog.addEventListener('close', () => {
      this.dialog.remove();
      this.onClose();
    });
  }

  open(...content: (Node | string)[]): this {
    this.body.append(...content);
    document.body.append(this.dialog);
    this.dialog.showModal();
    // Без автофокуса на полях: на телефоні він одразу викидає клавіатуру.
    (document.activeElement as HTMLElement | null)?.blur();
    return this;
  }

  private mayLeave(): boolean {
    if (this.warned || !this.unsaved()) return true;
    this.warned = true;
    toast('Не збережено. Натисни ще раз, щоб вийти без збереження.');
    setTimeout(() => (this.warned = false), 4200);
    return false;
  }

  leave(): void {
    if (this.mayLeave()) this.close();
  }

  /** Закриває з короткою анімацією зникнення. */
  close(): void {
    if (!this.dialog.open) return;
    this.dialog.classList.add('closing');
    // Підказка живе в панелі; разом із нею вона зникла б, не дочекавшись свого часу.
    if (host && this.dialog.contains(host)) {
      const next = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]:not(.closing)')].at(-1) ?? document.body;
      next.append(host);
      if (host.childElementCount) host.showPopover();
    }
    const done = () => this.dialog.open && this.dialog.close();
    const ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 200;
    setTimeout(done, ms);
  }
}

export const group = (title: string, ...children: (Node | string | null | false)[]) =>
  h('section', { class: 'group' }, title ? h('h3', {}, title) : null, h('div', { class: 'group-box' }, ...children));

export const note = (...children: (Node | string)[]) => h('p', { class: 'note' }, ...children);

export function slider(
  label: string,
  o: { min: number; max: number; step: number; value: number; format: (v: number) => string; input: (v: number) => void },
): HTMLElement {
  const out = h('output', {}, o.format(o.value));
  const input = h('input', { type: 'range', min: String(o.min), max: String(o.max), step: String(o.step), 'aria-label': label });
  input.value = String(o.value);
  const paint = () => input.style.setProperty('--p', `${((Number(input.value) - o.min) / (o.max - o.min)) * 100}%`);
  paint();
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = o.format(v);
    paint();
    o.input(v);
  });
  return h('label', { class: 'field slider' }, h('span', {}, label), out, input);
}

export function segments<T extends string>(label: string, options: [T, string][], value: T, change: (v: T) => void): HTMLElement {
  const buttons = options.map(([v, text]) =>
    h('button', {
      type: 'button', role: 'radio', 'aria-checked': String(v === value),
      onclick: () => {
        buttons.forEach((b, i) => b.setAttribute('aria-checked', String(options[i][0] === v)));
        change(v);
      },
    }, text),
  );
  return h('div', { class: 'field' }, h('span', {}, label), h('div', { class: `segments ${options.length > 4 ? 'three' : options.length > 3 ? 'two' : ''}`.trim(), role: 'radiogroup', 'aria-label': label }, ...buttons));
}

export function toggle(label: string, value: boolean, change: (v: boolean) => void): HTMLElement {
  const input = h('input', { type: 'checkbox', role: 'switch', checked: value, onchange: () => change(input.checked) });
  return h('label', { class: 'field toggle' }, h('span', {}, label), input);
}

export const action = (label: string, onclick: () => void, cls = '') =>
  h('button', { type: 'button', class: `btn ${cls}`.trim(), onclick }, label);

let host: HTMLElement | null = null;
export function toast(text: string, ms = 4200, act?: { label: string; run: () => void }): void {
  host ??= h('div', { class: 'toasts', role: 'status', popover: 'manual' });
  // Усе поза відкритою панеллю не реагує на дотики, тому підказка живе в ній,
  // а popover виносить її над панель, щоб не закривала кнопки.
  const top = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]:not(.closing)')].at(-1) ?? document.body;
  top.append(host);
  host.classList.toggle('low', top.classList.contains('full'));
  if (!host.matches(':popover-open')) host.showPopover();
  const el = h('div', { class: 'toast' }, h('span', {}, text),
    act ? h('button', { type: 'button', class: 'btn small', onclick: () => { el.remove(); act.run(); } }, act.label) : null);
  host.replaceChildren(el);
  setTimeout(() => {
    el.classList.add('gone');
    setTimeout(() => el.remove(), 300);
  }, ms);
}

/** Питання «точно?» без системного вікна. */
export function confirmInline(btn: HTMLButtonElement, question: string, run: () => void): void {
  if (btn.dataset.sure) {
    btn.textContent = btn.dataset.sure;
    delete btn.dataset.sure;
    run();
    return;
  }
  const before = btn.textContent;
  btn.dataset.sure = before ?? '';
  btn.textContent = question;
  setTimeout(() => {
    if (!btn.dataset.sure) return;
    delete btn.dataset.sure;
    btn.textContent = before;
  }, 3500);
}
