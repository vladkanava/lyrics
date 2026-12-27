/** Вхід у Spotify: OAuth Authorization Code з PKCE, без секрету й без сервера. */

import { native, NATIVE_REDIRECT } from '../ios/native';

const AUTHORIZE = 'https://accounts.spotify.com/authorize';
const TOKEN = 'https://accounts.spotify.com/api/token';
const SCOPES = 'user-read-playback-state user-read-currently-playing user-modify-playback-state';
const K = { client: 'spivnyk.spotify.client', tokens: 'spivnyk.spotify.tokens', pending: 'spivnyk.spotify.pending' };

interface Tokens {
  access: string;
  refresh: string;
  expires: number;
}

/** Помилка, після якої треба увійти знову. */
export class AuthError extends Error {}

export const redirectUri = () => (native ? NATIVE_REDIRECT : new URL(import.meta.env.BASE_URL, location.origin).href);

const read = (k: string): string => {
  try {
    return localStorage.getItem(k) ?? '';
  } catch {
    return '';
  }
};
const write = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* приватний режим */
  }
};

/** Client ID не секрет: він видимий у кожній адресі входу. Збірка для iOS може мати його одразу. */
const BUILT_IN = (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined) ?? '';
export const getClientId = () => read(K.client) || BUILT_IN;
export const setClientId = (id: string) => write(K.client, id.trim() || null);
export const looksLikeClientId = (id: string) => /^[0-9a-f]{32}$/i.test(id.trim());

function tokens(): Tokens | null {
  try {
    const t = JSON.parse(read(K.tokens) || 'null') as Tokens | null;
    return t?.access && t.refresh ? t : null;
  } catch {
    return null;
  }
}

export const isSignedIn = () => tokens() !== null;
export const signOut = () => {
  write(K.tokens, null);
  write(K.pending, null);
};

const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** У браузері веде на сторінку Spotify; в iOS-застосунку відкриває системне вікно й повертає результат. */
export async function signIn(): Promise<ReturnResult | void> {
  const client = getClientId();
  if (!looksLikeClientId(client)) throw new AuthError('Спершу введи Client ID: це 32 символи з панелі Spotify.');
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(64)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  write(K.pending, JSON.stringify({ verifier, state }));
  const url = `${AUTHORIZE}?${new URLSearchParams({
    client_id: client, response_type: 'code', redirect_uri: redirectUri(), scope: SCOPES, state,
    code_challenge_method: 'S256', code_challenge: b64url(new Uint8Array(digest)),
  })}`;
  if (!native) return location.assign(url);
  const back = await native.call('auth', { url }).catch((e: unknown) => {
    write(K.pending, null);
    throw new AuthError(String((e as Error)?.message ?? e).includes('cancel') ? 'Вхід у Spotify скасовано.' : 'Не вдалося відкрити вхід у Spotify. Перевір інтернет і спробуй ще раз.');
  });
  const r = await handleReturn(back);
  return r.kind === 'elsewhere' ? { kind: 'error', message: 'Відповідь Spotify не від цього входу. Спробуй увійти ще раз.' } : r;
}

export type ReturnResult = { kind: 'none' } | { kind: 'ok' } | { kind: 'error'; message: string } | { kind: 'elsewhere'; link: string };

/** Обробляє повернення зі сторінки Spotify (?code=…&state=…). */
export async function handleReturn(href = location.href): Promise<ReturnResult> {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: 'error', message: 'Це не схоже на посилання після входу.' };
  }
  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');
  const state = url.searchParams.get('state');
  if (!code && !error) return { kind: 'none' };
  if (href === location.href) history.replaceState(null, '', redirectUri());
  if (error) {
    write(K.pending, null);
    return { kind: 'error', message: error === 'access_denied' ? 'Вхід у Spotify скасовано.' : `Spotify відповів помилкою: ${error}` };
  }
  let pending: { verifier: string; state: string } | null = null;
  try {
    pending = JSON.parse(read(K.pending) || 'null');
  } catch {
    /* нижче */
  }
  // Вхід почали в іншому вікні (наприклад, у застосунку з головного екрана).
  if (!pending || pending.state !== state) return { kind: 'elsewhere', link: href };
  write(K.pending, null);
  try {
    await exchange({ grant_type: 'authorization_code', code: code!, redirect_uri: redirectUri(), client_id: getClientId(), code_verifier: pending.verifier });
    return { kind: 'ok' };
  } catch (e) {
    return { kind: 'error', message: e instanceof AuthError ? e.message : 'Не вдалося завершити вхід: нема зв’язку зі Spotify. Спробуй ще раз.' };
  }
}

async function post(body: URLSearchParams): Promise<Response> {
  if (!native) return fetch(TOKEN, { method: 'POST', body, signal: AbortSignal.timeout(15_000) });
  const { status, text } = await native.call('token', { body: body.toString() });
  return new Response(text, { status });
}

async function exchange(body: Record<string, string>): Promise<Tokens> {
  const res = await post(new URLSearchParams(body));
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string;
  };
  if (res.status >= 500 || res.status === 429) throw new Error(`Spotify ${res.status}`);
  if (!res.ok || !data.access_token) {
    if (data.error === 'invalid_client') throw new AuthError('Spotify не знає такого Client ID. Перевір, чи скопійовано його повністю.');
    throw new AuthError(body.grant_type === 'refresh_token' ? 'Вхід у Spotify застарів. Увійди ще раз.' : `Вхід не вдався: ${data.error_description ?? data.error ?? res.status}`);
  }
  const t: Tokens = {
    access: data.access_token,
    refresh: data.refresh_token ?? body.refresh_token ?? '',
    expires: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  write(K.tokens, JSON.stringify(t));
  return t;
}

let refreshing: Promise<string> | null = null;

/** Чинний токен; оновлює його за хвилину до кінця дії. */
export async function accessToken(rejected?: string): Promise<string> {
  const fresh = (t: Tokens | null) => t && t.access !== rejected && t.expires - Date.now() > 60_000;
  const t = tokens();
  if (!t) throw new AuthError('Spotify не підключено.');
  if (fresh(t)) return t.access;
  refreshing ??= withLock(async () => {
    // Інша вкладка могла вже оновити токен, поки ми чекали.
    const now = tokens();
    if (!now) throw new AuthError('Spotify не підключено.');
    if (fresh(now)) return now.access;
    try {
      return (await exchange({ grant_type: 'refresh_token', refresh_token: now.refresh, client_id: getClientId() })).access;
    } catch (e) {
      if (e instanceof AuthError) write(K.tokens, null);
      throw e;
    }
  }).finally(() => (refreshing = null));
  return refreshing;
}

function withLock<T>(job: () => Promise<T>): Promise<T> {
  return navigator.locks ? (navigator.locks.request('spivnyk.token', job) as Promise<T>) : job();
}
