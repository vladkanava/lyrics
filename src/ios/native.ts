/**
 * Місток до iOS-оболонки (ios/Sources/Bridge.swift). У браузері його нема: native === null,
 * і застосунок працює як раніше.
 */
interface Handler {
  postMessage(m: unknown): Promise<unknown>;
}
type Calls = {
  /** Відкриває вхід у системному вікні й повертає адресу повернення. */
  auth: [{ url: string }, string];
  /** Запит токена йде через оболонку: Spotify не знає походження spivnyk://. */
  token: [{ body: string }, { status: number; text: string }];
  share: [{ name: string; text: string }, null];
  pick: [{ multiple: boolean }, { name: string; type: string; url: string }[]];
  copy: [{ text: string }, null];
  awake: [{ on: boolean }, null];
  /** Повідомлення другому екрану (з телефона) або телефону (з телевізора). */
  relay: [{ message: unknown }, null];
  display: [Record<string, never>, { connected: boolean }];
  backup: [{ text: string }, null];
  restore: [Record<string, never>, string | null];
};

const handler = (globalThis as { webkit?: { messageHandlers?: { spivnyk?: Handler } } }).webkit?.messageHandlers?.spivnyk;

export const native = handler
  ? { call: <K extends keyof Calls>(name: K, args: Calls[K][0]) => handler.postMessage({ name, args }) as Promise<Calls[K][1]> }
  : null;

/** Події від оболонки: 'relay' — повідомлення з іншого екрана, 'display' — телевізор підключено чи відключено. */
export function onNative<T>(name: 'relay' | 'display', fn: (detail: T) => void): void {
  window.addEventListener(`spivnyk-${name}`, (e) => fn((e as CustomEvent<T>).detail));
}

/** Має збігатися з Redirect URI в панелі Spotify і з ios/Sources/Bridge.swift. */
export const NATIVE_REDIRECT = 'com.vladkanava.lyrics://callback';

export const copyText = (text: string): Promise<unknown> => (native ? native.call('copy', { text }) : navigator.clipboard.writeText(text));
