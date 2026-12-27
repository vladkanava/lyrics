import type { Font } from '../core/settings';

const SYSTEM = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI Variable Display', 'Segoe UI', system-ui, Roboto, sans-serif";
const OWN = 'SpivnykOwn';

export const FONTS: Record<Font, string> = {
  system: SYSTEM,
  rounded: `ui-rounded, 'SF Pro Rounded', ${SYSTEM}`,
  serif: "ui-serif, 'New York', Georgia, 'Noto Serif', 'Times New Roman', serif",
  mono: "ui-monospace, 'SF Mono', 'Cascadia Code', Consolas, 'Roboto Mono', monospace",
  own: `${OWN}, ${SYSTEM}`,
};

/** Округлий системний шрифт є лише на пристроях Apple. */
export const hasRounded = /iPhone|iPad|Mac/.test(navigator.userAgent);

const STORE = 'fonts';
// Сховище приймає лише адреси http(s), а в iOS-застосунку сторінка має власну схему. Адреса — просто ключ, запиту нема.
const PATH = document.baseURI.startsWith('http') ? new URL('./own-font', document.baseURI).href : 'https://spivnyk.invalid/own-font';
let face: FontFace | null = null;

async function use(data: ArrayBuffer): Promise<void> {
  const next = new FontFace(OWN, data, { weight: '100 900' });
  await next.load();
  if (face) document.fonts.delete(face);
  document.fonts.add(next);
  face = next;
  dispatchEvent(new Event('spivnyk-font'));
}

/** Піднімає збережений шрифт; false, якщо на цьому пристрої його нема. */
export async function loadOwnFont(): Promise<boolean> {
  if (face) return true;
  try {
    const hit = await (await caches.open(STORE)).match(PATH);
    if (!hit) return false;
    await use(await hit.arrayBuffer());
    return true;
  } catch {
    return false;
  }
}

/** Перевіряє файл шрифту, вмикає його й зберігає на пристрої. */
export async function saveOwnFont(file: File): Promise<void> {
  const data = await file.arrayBuffer();
  await use(data);
  await (await caches.open(STORE)).put(PATH, new Response(data));
}
