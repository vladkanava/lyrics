// Підміни Spotify і LRCLIB. Усі тексти вигадані.
import { readFileSync } from 'node:fs';

const cover = (n) => readFileSync(new URL(`../fixtures/${n}.jpg`, import.meta.url));

export const LYRICS = {
  synced: `[00:06.00]Паперовий літак над кварталом
[00:10.00]Несе чиїсь плани на суботу
[00:14.00]
[00:20.00]Ми малюємо море на стінах
[00:24.00]І воно починає шуміти
[00:28.00]Хай сусіди шукають причину
[00:32.00]Чому пахне у під’їзді літом
[00:36.00]Залишай для вітру кватирку
[00:40.00]Він приходить завжди без стуку
[00:44.00]Він виносить старі квитанції
[00:48.00]І приносить нові звуки`,
  long: `[00:02.00]Електрогідродинамічне перепрограмовування найнедоторканнішого водосховища
[00:20.00]Тиша
[00:24.00]Дуже довгий рядок, який співають на одному подиху від початку вулиці аж до самого моря, не зупиняючись ні на мить`,
  second: `[00:01.00]Друга пісня починається одразу
[00:05.00]І не питає дозволу`,
  plain: Array.from({ length: 6 }, (_, i) => `Куплет номер ${i + 1} без позначок часу\nТут просто слова одне за одним\nЇх можна гортати пальцем\nСкільки завгодно`).join('\n\n'),
};

const song = (id, name, artist, sec, extra = {}) => ({
  id, uri: `spotify:track:${id}`, type: 'track', name, duration_ms: sec * 1000, artists: [{ name: artist }],
  album: { name: extra.album ?? 'Вигаданий альбом', images: extra.cover === null ? [] : [{ url: `https://i.scdn.co/image/${extra.cover ?? 'cover-a'}`, width: 640 }, { url: 'https://i.scdn.co/image/small', width: 64 }] },
});
export const SONGS = {
  first: song('t1', 'Море на стінах', 'Паперові Літаки', 180),
  second: song('t2', 'Друга пісня', 'Паперові Літаки', 120, { cover: 'cover-b', album: 'Інший альбом' }),
  plain: song('t3', 'Без часу', 'Паперові Літаки', 150, { cover: 'cover-white' }),
  none: song('t4', 'Загублена', 'Невідомі', 100, { cover: null }),
  long: song('t6', 'Найнеймовірніше електрогідродинамічне перепрограмовування (feat. Довгоназваний Північноукраїнський Оркестр) — концертна версія', 'Всеукраїнське Об’єднання Експериментальних Виконавців Недільного Співу', 200, { album: 'Повне зібрання найрідкісніших перевидань за двадцять п’ять років' }),
  episode: { ...song('e1', 'Випуск 12: про вигадані речі', 'Подкаст', 1800), type: 'episode', uri: 'spotify:episode:e1', album: undefined, artists: undefined, show: { name: 'Вигаданий подкаст' }, images: [{ url: 'https://i.scdn.co/image/cover-b', width: 640 }] },
  latin: song('t5', '5 vymir (feat. Khtos) - Remastered 2020', 'Paperovi Litaky', 180),
};
const DB = [
  { id: 1, trackName: 'Море на стінах', artistName: 'Паперові Літаки', albumName: 'Вигаданий альбом', duration: 180, syncedLyrics: LYRICS.synced },
  { id: 2, trackName: 'Друга пісня', artistName: 'Паперові Літаки', albumName: 'Інший альбом', duration: 120, syncedLyrics: LYRICS.second },
  { id: 3, trackName: 'Без часу', artistName: 'Паперові Літаки', albumName: '', duration: 150, syncedLyrics: null },
  { id: 4, trackName: '5 Вимір', artistName: 'Паперові Літаки', albumName: '', duration: 181, syncedLyrics: LYRICS.synced },
  { id: 5, trackName: 'Вигадана пісня', artistName: 'Тестовий гурт', albumName: 'Фікстури', duration: 40, syncedLyrics: LYRICS.synced },
  { id: 6, trackName: SONGS.long.name, artistName: SONGS.long.artists[0].name, albumName: '', duration: 200, syncedLyrics: LYRICS.long },
].map((x) => ({ instrumental: false, plainLyrics: x.syncedLyrics ? x.syncedLyrics.replace(/\[.*?\]/g, '') : LYRICS.plain, ...x }));

const words = (s) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Відповідь LRCLIB на запит; шукає, як справжній, лише за точними словами. */
export function lrclib(href) {
  const u = new URL(href);
  const q = u.searchParams;
  if (u.pathname.endsWith('/get')) {
    const hit = DB.find((x) => x.trackName === q.get('track_name') && x.artistName === q.get('artist_name') && Math.abs(x.duration - Number(q.get('duration'))) <= 2);
    return hit ? { status: 200, json: hit } : { status: 404, json: { code: 404, name: 'TrackNotFound' } };
  }
  const need = words(q.get('q') ?? `${q.get('track_name') ?? ''} ${q.get('artist_name') ?? ''}`);
  return { status: 200, json: DB.filter((x) => { const has = words(`${x.trackName} ${x.artistName} ${x.albumName}`); return need.length && need.every((w) => has.includes(w)); }) };
}

/** Уявний програвач Spotify із власним годинником. */
export class FakeSpotify {
  constructor() {
    this.song = SONGS.first;
    this.position = 0;
    this.playing = true;
    this.at = Date.now();
    this.premium = true;
    this.log = [];
    this.mode = 'ok';
    this.queue = [SONGS.second];
    this.started = false;
  }
  now() {
    return this.position + (this.playing && this.started ? (Date.now() - this.at) / 1000 : 0);
  }
  set(o) {
    const p = this.now();
    this.position = p;
    this.at = Date.now();
    this.started = true;
    Object.assign(this, o);
  }
  handle(method, href) {
    const u = new URL(href);
    const path = u.pathname.replace('/v1/me/player', '');
    if (method !== 'GET') {
      this.log.push(`${method} ${path}${u.search}`);
      if (!this.premium) return { status: 403, json: { error: { status: 403, message: 'Player command failed: Premium required', reason: 'PREMIUM_REQUIRED' } } };
      if (path === '/pause') this.set({ playing: false });
      if (path === '/play') this.set({ playing: true });
      if (path === '/seek') this.set({ position: Number(u.searchParams.get('position_ms')) / 1000 });
      if (path === '/next') this.set({ song: this.queue[0] ?? this.song, position: 0 });
      if (path === '/previous') this.set({ song: SONGS.first, position: 0 });
      return { status: 204 };
    }
    if (path === '/queue') return { status: 200, json: { queue: this.queue } };
    if (this.mode === 'empty') return { status: 204 };
    if (this.mode === 'limited') return { status: 429, headers: { 'retry-after': '5' } };
    if (this.mode === 'forbidden') return { status: 403, json: {} };
    if (this.mode === 'expired') { this.mode = 'ok'; return { status: 401, json: {} }; }
    if (!this.started) this.set({});
    return {
      status: 200,
      json: { is_playing: this.playing, progress_ms: Math.round(this.now() * 1000), currently_playing_type: this.mode === 'ad' ? 'ad' : 'track', item: this.mode === 'ad' ? null : this.song, device: { name: 'Комп’ютер' }, actions: { disallows: {} } },
    };
  }
}

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

export async function mockApis(page, { signedIn = true } = {}) {
  const state = new FakeSpotify();
  const api = { state, lrclib: [], tokens: 0, online: true, tokenStatus: 200, lrclibDown: false };
  const reply = (route, r) => route.fulfill({ status: r.status, headers: { ...cors, ...(r.headers ?? {}) }, contentType: 'application/json', body: r.json === undefined ? '' : JSON.stringify(r.json) });
  await page.route('https://api.spotify.com/**', (route) => {
    if (!api.online) return route.abort();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    return reply(route, state.handle(route.request().method(), route.request().url()));
  });
  await page.route('https://accounts.spotify.com/api/token', (route) => {
    api.tokens++;
    api.tokenBody = new URLSearchParams(route.request().postData() ?? '');
    return reply(route, api.tokenStatus === 200 ? { status: 200, json: { access_token: `підміна-${api.tokens}`.replace(/\P{ASCII}/gu, 'x'), refresh_token: `refresh-${api.tokens}`, expires_in: 3600 } } : { status: api.tokenStatus, json: { error: 'invalid_grant' } });
  });
  await page.route('https://i.scdn.co/**', (route) => {
    const n = new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({ status: 200, headers: cors, contentType: 'image/jpeg', body: cover(n.startsWith('cover') ? n : 'cover-a') });
  });
  await page.route('https://lrclib.net/**', (route) => {
    api.lrclib.push(decodeURIComponent(route.request().url()).replaceAll('+', ' '));
    if (!api.online || api.lrclibDown) return route.abort();
    return reply(route, lrclib(route.request().url()));
  });
  if (signedIn) {
    await page.addInitScript(() => {
      if (!localStorage.getItem('spivnyk.spotify.tokens') && !sessionStorage.getItem('was')) {
        localStorage.setItem('spivnyk.spotify.client', '0'.repeat(32));
        localStorage.setItem('spivnyk.spotify.tokens', JSON.stringify({ access: 'fake', refresh: 'fake', expires: Date.now() + 3600_000 }));
      }
      sessionStorage.setItem('was', '1');
    });
  }
  return api;
}
