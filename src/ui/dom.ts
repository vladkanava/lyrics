import { native } from '../ios/native';

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Маленький конструктор DOM: h('button', { class: 'x', onclick }, 'Текст'). */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k in el && !k.startsWith('aria') && k !== 'list') (el as unknown as Props)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  el.append(...(children.filter((c) => c !== null && c !== undefined && c !== false) as (Node | string)[]));
  return el;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const s = Math.floor(seconds);
  const hours = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const tail = String(s % 60).padStart(2, '0');
  return hours ? `${hours}:${String(m).padStart(2, '0')}:${tail}` : `${m}:${tail}`;
}

/** На iPhone у застосунку з головного екрана завантаження ненадійні, тому там пропонуємо «Поділитися» → «Зберегти у Файли». */
export function saveFile(name: string, text: string, type = 'text/plain'): void {
  const clean = name.replace(/[\\/:*?"<>|]+/g, ' ').trim();
  if (native) return void native.call('share', { name: clean, text });
  const file = isIos ? new File([text], clean, { type }) : null;
  if (file && navigator.canShare?.({ files: [file] })) {
    void navigator.share({ files: [file] }).catch((e: DOMException) => e.name !== 'AbortError' && download(clean, text, type));
  } else download(clean, text, type);
}

function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Вибір файлів. iOS не знає типу .lrc, тому там показуємо всі файли. */
export function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  if (native) {
    // Системне вікно «Файли» відкриває оболонка й віддає самі файли через свою адресу.
    return native.call('pick', { multiple }).then((list) => Promise.all(list.map(async (f) => new File([await (await fetch(f.url)).blob()], f.name, { type: f.type })))).catch(() => []);
  }
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', multiple, hidden: true });
    if (!isIos) input.accept = accept;
    const done = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done([...(input.files ?? [])]));
    input.addEventListener('cancel', () => done([]));
    document.body.append(input);
    input.click();
  });
}

const ICONS = {
  play: '<path d="M8 5.6v12.8c0 .9 1 1.4 1.7.9l9.3-6.4c.7-.4.7-1.4 0-1.8L9.7 4.7C9 4.2 8 4.7 8 5.6Z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6.5" y="4.5" width="4" height="15" rx="1.3" fill="currentColor" stroke="none"/><rect x="13.5" y="4.5" width="4" height="15" rx="1.3" fill="currentColor" stroke="none"/>',
  next: '<path d="M4.5 6.5v11c0 .8.9 1.3 1.6.8l8-5.5c.6-.4.6-1.2 0-1.6l-8-5.5c-.7-.5-1.6 0-1.6.8Z" fill="currentColor" stroke="none"/><rect x="16.8" y="5.3" width="2.7" height="13.4" rx="1.2" fill="currentColor" stroke="none"/>',
  prev: '<path d="M19.5 6.5v11c0 .8-.9 1.3-1.6.8l-8-5.5c-.6-.4-.6-1.2 0-1.6l8-5.5c.7-.5 1.6 0 1.6.8Z" fill="currentColor" stroke="none"/><rect x="4.5" y="5.3" width="2.7" height="13.4" rx="1.2" fill="currentColor" stroke="none"/>',
  home: '<path d="M4 11.2 12 4.5l8 6.7M6.2 9.7V19h11.6V9.7"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.5 15.5 4.5 4.5"/>',
  lines: '<path d="M4.5 6.5h9M4.5 12h15M4.5 17.5h11"/>',
  layout: '<rect x="3.8" y="6.3" width="8" height="8" rx="1.8"/><path d="M15 7.8h5.2M15 12h5.2M3.8 18h8M15 16.2h3.5"/>',
  settings: '<path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9"/><circle cx="15.2" cy="7.5" r="2.3"/><circle cx="8.7" cy="16.5" r="2.3"/>',
  expand: '<path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.5V15M15 19.5h4.5V15"/>',
  shrink: '<path d="M4.5 9H9V4.5M19.5 9H15V4.5M4.5 15H9v4.5M19.5 15H15v4.5"/>',
  more: '<circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none"/>',
  close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
  back: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
  chevron: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  file: '<path d="M9 17.8V6.3l9.5-1.9v11.3"/><circle cx="6.6" cy="17.8" r="2.4"/><circle cx="16.1" cy="15.7" r="2.4"/>',
  book: '<path d="M5 5.5c2.6-.9 5-.6 7 .9v12.6c-2-1.5-4.4-1.8-7-.9ZM19 5.5c-2.6-.9-5-.6-7 .9v12.6c2-1.5 4.4-1.8 7-.9Z"/>',
  wave: '<path d="M4.5 10v4M8.3 7v10M12 4.5v15M15.7 8v8M19.5 10.5v3"/>',
  trash: '<path d="M5 7h14M9.5 7V4.8h5V7M7 7l.8 12.2h8.4L17 7"/>',
  queue: '<path d="M4.5 6.5h15M4.5 11h15M4.5 15.5h7"/><path d="M15.5 14.2v5.3l4.3-2.65Z" fill="currentColor"/>',
} as const;
export type IconName = keyof typeof ICONS;

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  svg.innerHTML = ICONS[name];
  return svg;
}

export function iconButton(name: IconName, label: string, onclick: (e: MouseEvent) => void, cls = ''): HTMLButtonElement {
  return h('button', { class: `icon-btn ${cls}`.trim(), type: 'button', title: label, 'aria-label': label, onclick }, icon(name));
}

export function setIcon(btn: HTMLElement, name: IconName, label: string): void {
  if (btn.dataset.icon === name) return;
  btn.dataset.icon = name;
  btn.replaceChildren(icon(name));
  btn.title = label;
  btn.setAttribute('aria-label', label);
}
