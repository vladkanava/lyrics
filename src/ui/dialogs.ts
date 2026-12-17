import type { App } from '../app';
import { db } from '../core/db';
import { recordFromChoice, searchLrclib, type LrclibItem } from '../core/lrclib';
import { isLrc, lrcMeta, parseLrc } from '../core/lrc';
import { parseFileName, searchableText, songKey } from '../core/names';
import { PREVIEW, settings, type Align, type Mode } from '../core/settings';
import { getClientId, handleReturn, isSignedIn, looksLikeClientId, redirectUri, setClientId, signIn, signOut } from '../sources/spotify-auth';
import type { LyricsRecord, Track } from '../types';
import { formatTime, h, icon, iconButton, pickFiles, saveFile } from './dom';
import { action, confirmInline, group, note, Panel, segments, slider, toast, toggle } from './panels';
import { openSyncEditor } from './sync-editor';

const percent = (v: number) => `${Math.round(v * 100)} %`;

// ---------- налаштування ----------

export function openSettings(app: App): void {
  const p = new Panel('Налаштування');
  const build = () => {
    const s = settings.value;
    const set = settings.set.bind(settings);
    const own = h('b', {}, '…');
    const cached = h('b', {}, '…');
    void db.count('own').then((n) => (own.textContent = String(n)), () => {});
    void db.count('cache').then((n) => (cached.textContent = String(n)), () => {});
    p.body.replaceChildren(
      group('Розташування',
        segments<Mode>('Режим', [['cover', 'Обкладинка + текст'], ['text', 'Лише текст']], s.mode, (v) => set('mode', v)),
      ),
      group('Текст',
        segments<Align>('Вирівнювання', [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']], s.align, (v) => set('align', v)),
        slider('Розмір', { min: 0.6, max: 1.8, step: 0.05, value: s.size, format: percent, input: (v) => set('size', v) }),
        slider('Жирність', { min: 400, max: 900, step: 100, value: s.weight, format: String, input: (v) => set('weight', v) }),
        slider('Міжрядковий інтервал', { min: 0.4, max: 2.2, step: 0.1, value: s.spacing, format: percent, input: (v) => set('spacing', v) }),
        slider('Сусідніх рядків видно', { min: 0, max: 10, step: 1, value: s.neighbors, format: String, input: (v) => set('neighbors', v) }),
        slider('Розмиття сусідніх рядків', { min: 0, max: 2, step: 0.1, value: s.blur, format: percent, input: (v) => set('blur', v) }),
      ),
      group('Тло',
        slider('Швидкість', { min: 0, max: 3, step: 0.1, value: s.bgSpeed, format: (v) => (v ? percent(v) : 'Стоїть'), input: (v) => set('bgSpeed', v) }),
        slider('Розмиття', { min: 0, max: 1, step: 0.05, value: s.bgBlur, format: percent, input: (v) => set('bgBlur', v) }),
        slider('Яскравість', { min: 0.15, max: 1, step: 0.05, value: s.bgBrightness, format: percent, input: (v) => set('bgBrightness', v) }),
      ),
      group('Звук і рух',
        slider('Затримка звуку', { min: 0, max: 1000, step: 20, value: s.latency, format: (v) => `${v} мс`, input: (v) => set('latency', v) }),
        toggle('Менше руху', s.calm, (v) => set('calm', v)),
        toggle('Непрозорі панелі', s.solid, (v) => set('solid', v)),
      ),
      note('Затримка звуку потрібна для бездротових навушників і телевізора: якщо рядки випереджають спів в усіх піснях, збільш її.'),
      PREVIEW ? '' : group('Spotify',
        h('button', { type: 'button', class: 'field nav', onclick: () => { p.close(); openSpotify(app); } },
          h('span', {}, isSignedIn() ? 'Підключено' : 'Підключити Spotify'), icon('chevron')),
      ),
      group('На цьому пристрої',
        h('div', { class: 'field' }, h('span', {}, 'Мої тексти'), own),
        h('div', { class: 'field' }, h('span', {}, 'Збережені з LRCLIB'), cached),
        h('div', { class: 'field btns' }, (() => {
          const b = action('Очистити збережені', () =>
            confirmInline(b, 'Точно очистити?', () => void db.clear('cache').then(() => { cached.textContent = '0'; toast('Збережені тексти очищено. Власні лишилися.'); })));
          return b;
        })(), action('Типові налаштування', () => { settings.reset(); build(); })),
      ),
      matchMedia('(hover: hover)').matches
        ? note('Клавіші: пробіл — пауза, ← → — на 5 секунд, ↑ ↓ — рядок вище чи нижче, N і P — інша пісня, L — розташування, F — на весь екран.')
        : note('Проведи по тексту вбік, щоб перемкнути розташування. Торкнись рядка, щоб перейти до нього.'),
      note('Тексти: LRCLIB, вільна база, яку наповнюють слухачі. «Співник» — особистий застосунок, не пов’язаний зі Spotify.'),
    );
  };
  build();
  p.open();
}

// ---------- Spotify ----------

let spotifyRefresh: (() => void) | null = null;
export const refreshSpotify = (_app: App) => spotifyRefresh?.();

export function openSpotify(app: App): void {
  const p = new Panel('Spotify');
  const draw = () => {
    if (isSignedIn()) {
      const st = app.spotify.status.kind;
      const words = {
        off: 'Вимкнено', connecting: 'З’єднуюся…', idle: 'Підключено, музика не грає', ok: app.spotify.device ? `Грає на «${app.spotify.device}»` : 'Підключено',
        offline: 'Немає зв’язку', limited: 'Spotify просить зачекати', forbidden: 'Цей акаунт не додано в User Management', signin: 'Потрібно ввійти знову',
      }[st];
      p.body.replaceChildren(
        group('', h('div', { class: 'field' }, h('span', {}, 'Стан'), h('b', {}, words))),
        st === 'forbidden'
          ? note('Власник застосунку у Spotify має додати твою пошту: developer.spotify.com → Dashboard → застосунок → Settings → User Management.')
          : note('Увімкни пісню у Spotify на будь-якому пристрої, і текст з’явиться сам.'),
        h('div', { class: 'row-btns' }, (() => {
          const b = action('Від’єднати', () => confirmInline(b, 'Точно від’єднати?', () => { signOut(); app.spotify.stop(); draw(); }));
          return b;
        })()),
      );
      return;
    }
    const id = h('input', {
      type: 'text', value: getClientId(), placeholder: '32 символи', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, 'aria-label': 'Client ID',
    });
    const err = h('p', { class: 'error', role: 'alert' });
    const go = async () => {
      setClientId(id.value);
      if (!looksLikeClientId(id.value)) {
        err.textContent = 'Client ID має 32 символи: цифри й літери від a до f.';
        return;
      }
      try {
        await signIn();
      } catch (e) {
        err.textContent = (e as Error).message;
      }
    };
    const copyable = (text: string) =>
      h('span', { class: 'copy' }, h('code', {}, text), h('button', {
        type: 'button', class: 'btn small',
        onclick: (e: Event) => {
          const b = e.currentTarget as HTMLButtonElement;
          void navigator.clipboard.writeText(text).then(
            () => { b.textContent = 'Скопійовано'; setTimeout(() => (b.textContent = 'Скопіювати'), 1600); },
            () => toast('Не вдалося скопіювати, виділи адресу вручну.'),
          );
        },
      }, 'Скопіювати'));
    const link = h('input', { type: 'url', placeholder: 'https://…?code=…', autocomplete: 'off', 'aria-label': 'Посилання після входу' });

    p.body.replaceChildren(
      note('Spotify не дозволяє особистим застосункам спільний вхід, тому потрібен власний безкоштовний Client ID. Це робиться один раз, хвилин за п’ять, найзручніше з комп’ютера.'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Відкрий ', h('a', { href: 'https://developer.spotify.com/dashboard', target: '_blank', rel: 'noopener' }, 'developer.spotify.com'), ' і ввійди своїм акаунтом Spotify.'),
        h('li', {}, 'Dashboard → ', h('b', {}, 'Create app'), '. Назва й опис будь-які, наприклад «Співник».'),
        h('li', {}, 'У поле ', h('b', {}, 'Redirect URIs'), ' встав точно цю адресу, разом зі скісною рискою в кінці, і натисни ', h('b', {}, 'Add'), ':', copyable(redirectUri())),
        h('li', {}, 'Познач ', h('b', {}, 'Web API'), ', прийми умови й натисни ', h('b', {}, 'Save'), '.'),
        h('li', {}, 'Відкрий ', h('b', {}, 'Settings'), ' застосунку, скопіюй ', h('b', {}, 'Client ID'), ' і встав сюди. Client Secret не потрібен, нікому його не показуй.'),
      ),
      group('', h('label', { class: 'field stack' }, h('span', {}, 'Client ID'), id)),
      err,
      h('div', { class: 'row-btns' }, action('Увійти у Spotify', () => void go(), 'primary')),
      group('Що варто знати',
        note('З лютого 2026 року Spotify пускає такі застосунки лише тоді, коли в їхнього власника є Premium.'),
        note('Одним Client ID можуть користуватися до п’яти людей. Щоб додати брата: Dashboard → застосунок → Settings → User Management, впиши його ім’я й пошту від Spotify. Далі він відкриває «Співник» у себе, вставляє той самий Client ID і входить своїм акаунтом.'),
      ),
      h('details', {}, h('summary', {}, 'Вхід відкрився в іншому вікні?'),
        note('Якщо після входу Spotify відкрив браузер, а не застосунок, скопіюй там посилання і встав сюди.'),
        group('', h('label', { class: 'field stack' }, h('span', {}, 'Посилання після входу'), link)),
        h('div', { class: 'row-btns' }, action('Завершити вхід', () => void handleReturn(link.value.trim()).then((r) => {
          if (r.kind === 'ok') { toast('Spotify підключено.'); app.spotify.start(); draw(); }
          else err.textContent = r.kind === 'error' ? r.message : 'Це посилання не підходить. Натисни «Увійти у Spotify» і почни ще раз.';
        }))),
      ),
    );
  };
  draw();
  spotifyRefresh = () => isSignedIn() && draw();
  p.onClose = () => (spotifyRefresh = null);
  p.open();
}

/** Вхід завершився в іншому вікні: даємо перенести посилання в застосунок. */
export function showReturnLink(link: string): void {
  const p = new Panel('Майже готово');
  p.open(
    note('Вхід почався в іншому вікні. Скопіюй це посилання, повернися у «Співник» → Spotify → «Вхід відкрився в іншому вікні?» і встав його там.'),
    h('div', { class: 'row-btns' }, action('Скопіювати посилання', () => void navigator.clipboard.writeText(link).then(() => toast('Скопійовано.'), () => toast('Не вдалося скопіювати.')), 'primary')),
  );
}

// ---------- пошук ----------

export function openSearch(app: App, forCurrent: boolean): void {
  const track = forCurrent ? app.active?.track : null;
  const p = new Panel(track ? 'Знайти текст' : 'Знайти пісню');
  const title = h('input', { type: 'search', value: track?.title ?? '', placeholder: 'Назва', 'aria-label': 'Назва', enterkeyhint: 'search', autocomplete: 'off' });
  const artist = h('input', { type: 'search', value: track?.artists[0] ?? '', placeholder: 'Виконавець, якщо знаєш', 'aria-label': 'Виконавець', enterkeyhint: 'search', autocomplete: 'off' });
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  let ctl: AbortController | null = null;

  const run = async () => {
    const t = title.value.trim();
    const a = artist.value.trim();
    if (!t && !a) return;
    (document.activeElement as HTMLElement | null)?.blur();
    ctl?.abort();
    const mine = (ctl = new AbortController());
    results.replaceChildren(h('div', { class: 'loading small', role: 'status', 'aria-label': 'Шукаю' }, h('i'), h('i'), h('i')));
    try {
      const own = (await db.all<LyricsRecord>('own').catch(() => [])).filter((r) => {
        const hay = searchableText(`${r.artist} ${r.title}`);
        return searchableText(`${a} ${t}`).split(' ').every((w) => hay.includes(w));
      });
      const items = await wideSearch(t, a, mine.signal);
      if (mine.signal.aborted) return;
      const rows = [
        ...own.map((r) => resultRow(r.title, r.artist, r.synced ? 'мій, з часом' : 'мій', r.duration, () => pickOwn(r))),
        ...items.map((i) => resultRow(i.trackName, i.artistName, i.syncedLyrics ? 'з часом' : i.instrumental ? 'без слів' : 'без часу', i.duration ?? 0, () => pick(i), i.albumName ?? '')),
      ];
      results.replaceChildren(...(rows.length ? rows : [note('Нічого не знайшлося. Спробуй іншу мову запису або лише назву.')]));
    } catch {
      if (!mine.signal.aborted) results.replaceChildren(note(navigator.onLine ? 'База LRCLIB зараз не відповідає. Спробуй за хвилину.' : 'Немає інтернету.'));
    }
  };

  const pick = (item: LrclibItem) => {
    p.close();
    if (track && app.active?.track?.id === track.id) return void app.pinRecord(recordFromChoice(item, track));
    const t: Track = {
      id: `lrclib:${item.id}`, title: item.trackName, artists: [item.artistName], album: item.albumName ?? '', duration: item.duration ?? 0, cover: null, kind: 'song',
    };
    void db.put('cache', { ...recordFromChoice(item, t), pinned: true }).catch(() => {}).then(() => {
      app.openManual(t);
      if (item.syncedLyrics) toast('Торкнись рядка, який зараз співають, і текст піде в такт.', 7000);
    });
  };
  const pickOwn = (r: LyricsRecord) => {
    p.close();
    if (track && app.active?.track?.id === track.id) void app.pinRecord(r);
    else app.openManual(trackOf(r));
  };

  p.open(
    h('form', { class: 'search', onsubmit: (e: Event) => { e.preventDefault(); void run(); } },
      h('div', { class: 'group-box' }, title, artist),
      h('button', { type: 'submit', class: 'btn primary' }, 'Шукати')),
    results,
  );
  if (track) void run();
  else title.focus();
}

async function wideSearch(title: string, artist: string, signal: AbortSignal): Promise<LrclibItem[]> {
  const { searchPlan } = await import('../core/lrclib');
  const steps = searchPlan({ title: title || artist, artists: title && artist ? [artist] : [] }).slice(0, 3).flat();
  const lists = await Promise.allSettled(steps.map((q) => searchLrclib(q, signal)));
  if (lists.every((l) => l.status === 'rejected')) throw new Error('search failed');
  const seen = new Map<number, LrclibItem>();
  for (const l of lists) if (l.status === 'fulfilled') for (const i of l.value) seen.set(i.id, i);
  return [...seen.values()].sort((x, y) => Number(Boolean(y.syncedLyrics)) - Number(Boolean(x.syncedLyrics))).slice(0, 40);
}

function resultRow(title: string, artist: string, tag: string, duration: number, onclick: () => void, album = ''): HTMLElement {
  return h('button', { type: 'button', class: 'result', onclick },
    h('span', { class: 'result-main' }, h('b', {}, title), h('span', {}, [artist, album].filter(Boolean).join(' · '))),
    h('span', { class: 'result-side' }, duration ? h('span', {}, formatTime(duration)) : null, h('span', { class: `tag ${/з часом/.test(tag) ? 'good' : ''}` }, tag)));
}

export function trackOf(r: LyricsRecord): Track {
  const last = r.synced ? (parseLrc(r.synced).at(-1)?.time ?? 0) : 0;
  return {
    id: `own:${r.key}`, title: r.title, artists: r.artist ? [r.artist] : [], album: r.album, duration: r.duration || (last ? last + 8 : 0), cover: null, kind: 'song',
  };
}

// ---------- текст поточної пісні ----------

export function openSongText(app: App): void {
  const t = app.active?.track;
  if (!t) return;
  const p = new Panel('Текст пісні');
  const r = app.record;
  const go = (fn: () => void) => () => { p.close(); fn(); };
  const row = (label: string, fn: () => void) => h('button', { type: 'button', class: 'field nav', onclick: fn }, h('span', {}, label), icon('chevron'));
  const from = !r ? 'Тексту ще немає' : r.source === 'own' ? 'Власний' : r.source === 'file' ? 'Із файлу' : 'LRCLIB';
  const shown = h('output', {});
  const paint = () => {
    const s = app.offset / 1000;
    shown.textContent = s === 0 ? 'Без зсуву' : `${s > 0 ? 'Раніше' : 'Пізніше'} на ${Math.abs(s).toFixed(1).replace('.', ',')} с`;
  };
  const shift = (ms: number) => () => void app.setOffset(ms === 0 ? 0 : app.offset + ms).then(paint, () => toast('Не вдалося зберегти зсув.'));
  paint();
  p.open(
    group('', h('div', { class: 'field' }, h('span', {}, 'Джерело'), h('b', {}, r ? `${from}, ${r.synced ? 'з часом' : 'без часу'}` : from))),
    r?.synced
      ? group('Зсув часу',
          h('div', { class: 'field' }, h('span', {}, 'Зараз'), shown),
          h('div', { class: 'field offset' },
            h('button', { type: 'button', class: 'btn', 'aria-label': 'Пізніше на 0,5 секунди', onclick: shift(-500) }, '−0,5'),
            h('button', { type: 'button', class: 'btn', 'aria-label': 'Пізніше на 0,1 секунди', onclick: shift(-100) }, '−0,1'),
            h('button', { type: 'button', class: 'btn', onclick: shift(0) }, 'Скинути'),
            h('button', { type: 'button', class: 'btn', 'aria-label': 'Раніше на 0,1 секунди', onclick: shift(100) }, '+0,1'),
            h('button', { type: 'button', class: 'btn', 'aria-label': 'Раніше на 0,5 секунди', onclick: shift(500) }, '+0,5')),
          note('Плюс показує рядки раніше, мінус — пізніше. Зберігається для цієї пісні.'))
      : '',
    group('Змінити',
      row('Знайти вручну', go(() => openSearch(app, true))),
      row(r?.source === 'own' ? 'Редагувати свій текст' : 'Додати свій текст', go(() => openAddText(app, r?.source === 'own' ? r : undefined))),
      r && (r.plain || r.synced) ? row('Синхронізувати самому', go(() => openSyncEditor(app))) : null,
      r ? row(r.synced ? 'Зберегти як .lrc' : 'Зберегти як .txt', () => exportText(r)) : null),
    r?.source === 'own'
      ? h('div', { class: 'row-btns' }, (() => {
          const b = action('Видалити свій текст', () => confirmInline(b, 'Точно видалити?', () => { void db.remove('own', r.key).then(() => app.loadLyrics()); p.close(); }), 'danger');
          return b;
        })())
      : '',
  );
}

function exportText(r: LyricsRecord): void {
  const name = [r.artist, r.title].filter(Boolean).join(' - ') || 'текст';
  const head = [`[ti:${r.title}]`, r.artist && `[ar:${r.artist}]`, r.album && `[al:${r.album}]`].filter(Boolean).join('\n');
  if (r.synced) saveFile(`${name}.lrc`, /^\s*\[ti:/im.test(r.synced) ? r.synced : `${head}\n${r.synced}\n`);
  else saveFile(`${name}.txt`, r.plain ?? '');
}

// ---------- свій текст ----------

export function openAddText(app: App, edit?: LyricsRecord, back?: () => void): void {
  const t = edit ? null : app.active?.track && !back ? app.active.track : null;
  const p = new Panel(edit ? 'Свій текст' : 'Додати свій текст', { back });
  const title = h('input', { type: 'text', value: edit?.title ?? t?.title ?? '', placeholder: 'Назва', 'aria-label': 'Назва', autocomplete: 'off' });
  const artist = h('input', { type: 'text', value: edit?.artist ?? t?.artists[0] ?? '', placeholder: 'Виконавець', 'aria-label': 'Виконавець', autocomplete: 'off' });
  const area = h('textarea', { rows: 12, placeholder: 'Встав слова пісні або вміст файлу .lrc', 'aria-label': 'Слова', spellcheck: false });
  area.value = edit?.synced ?? edit?.plain ?? '';
  const before = area.value;
  p.unsaved = () => area.value !== before && area.value.trim() !== '';
  const err = h('p', { class: 'error', role: 'alert' });
  const save = async (sync: boolean) => {
    if (!title.value.trim() || !area.value.trim()) {
      err.textContent = area.value.trim() ? 'Впиши назву пісні.' : 'Встав слова пісні.';
      return;
    }
    try {
      const rec = await app.saveOwn({
        title: title.value.trim(), artist: artist.value.trim(), text: area.value, album: edit?.album ?? t?.album, duration: edit?.duration ?? t?.duration,
      });
      if (edit && edit.key !== rec.key) await db.remove('own', edit.key);
      p.close();
      if (sync) openSyncEditor(app, rec);
      else {
        toast(rec.synced ? 'Збережено з позначками часу.' : 'Збережено.');
        back?.();
      }
    } catch {
      err.textContent = 'Не вдалося зберегти на пристрої. Можливо, закінчилося місце або ввімкнено приватний режим.';
    }
  };
  p.open(
    h('div', { class: 'group-box form' }, title, artist, area),
    err,
    h('div', { class: 'row-btns' },
      action('Вибрати файл', () => void pickFiles('.lrc,.txt,text/plain', false).then(async ([f]) => {
        if (!f) return;
        const text = await f.text();
        const m = fieldsFrom(text, f.name);
        area.value = text;
        if (!title.value) title.value = m.title;
        if (!artist.value) artist.value = m.artist;
      })),
      action('Зберегти', () => void save(false), 'primary'),
      action('Зберегти й синхронізувати', () => void save(true))),
    note('Текст сам з’явиться, коли гратиме пісня з такою назвою й виконавцем, зокрема зі Spotify.'),
  );
}

function fieldsFrom(text: string, fileName: string): { title: string; artist: string; album: string } {
  const m = lrcMeta(text);
  const f = parseFileName(fileName);
  return { title: m.title || f.title, artist: m.artist || f.artist, album: m.album };
}

export async function importTexts(app: App, files: File[], back?: () => void): Promise<void> {
  let ok = 0;
  for (const f of files) {
    const text = await f.text();
    if (!text.trim()) continue;
    const m = fieldsFrom(text, f.name);
    await app.saveOwn({ ...m, text }).then(() => ok++, () => {});
  }
  toast(ok ? `Додано текстів: ${ok}.` : 'Не вдалося прочитати ці файли.');
  back?.();
}

// ---------- бібліотека ----------

export function openLibrary(app: App): void {
  const p = new Panel('Мої тексти');
  const list = h('div', { class: 'results' });
  const reopen = () => openLibrary(app);
  const load = async () => {
    const all = (await db.all<LyricsRecord>('own').catch(() => [])).sort((a, b) => a.artist.localeCompare(b.artist, 'uk') || a.title.localeCompare(b.title, 'uk'));
    if (!all.length) {
      list.replaceChildren(note('Тут будуть тексти, які ти додаси сам. Вони зберігаються лише на цьому пристрої.'));
      return;
    }
    list.replaceChildren(...all.map((r) => h('div', { class: 'own-row' },
      resultRow(r.title, r.artist || 'Без виконавця', r.synced ? 'з часом' : 'без часу', r.duration, () => { p.close(); app.openManual(trackOf(r)); }),
      iconButton('lines', `Редагувати «${r.title}»`, () => { p.close(); openAddText(app, r, reopen); }),
      iconButton('trash', `Видалити «${r.title}»`, () => void db.remove('own', r.key).then(() => {
        toastUndo(`«${r.title}» видалено.`, () => void db.put('own', r).then(load));
        void load();
      })))));
  };
  void load();
  p.open(
    list,
    h('div', { class: 'row-btns' },
      action('Додати текст', () => { p.close(); openAddText(app, undefined, reopen); }, 'primary'),
      action('Імпортувати файли', () => void pickFiles('.lrc,.txt,text/plain', true).then((f) => { if (f.length) void importTexts(app, f, () => void load()); })),
      action('Зберегти копію всіх', () => void backup())),
    note('Копія — це один файл. Щоб перенести тексти на інший пристрій, відкрий його там кнопкою «Відновити з копії».'),
    h('div', { class: 'row-btns' }, action('Відновити з копії', () => void pickFiles('.json,application/json', false).then(async ([f]) => { if (f) { await restore(f); void load(); } }))),
  );
}

function toastUndo(text: string, undo: () => void): void {
  toast(text, 6000);
  const el = document.querySelector('.toast');
  el?.append(h('button', { type: 'button', class: 'btn small', onclick: () => { undo(); el.remove(); } }, 'Повернути'));
}

async function backup(): Promise<void> {
  const own = await db.all<LyricsRecord>('own');
  const offsets = await db.all('offsets');
  if (!own.length && !offsets.length) return toast('Поки нема чого зберігати.');
  saveFile(`Співник ${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: 'spivnyk', version: 1, own, offsets }, null, 1), 'application/json');
}

async function restore(file: File): Promise<void> {
  try {
    const data = JSON.parse(await file.text()) as { app?: string; own?: LyricsRecord[]; offsets?: { key: string; ms: number }[] };
    if (data.app !== 'spivnyk' || !Array.isArray(data.own)) throw new Error('format');
    let n = 0;
    for (const r of data.own) {
      if (typeof r?.title !== 'string' || typeof (r.synced ?? r.plain) !== 'string') continue;
      const synced = typeof r.synced === 'string' && isLrc(r.synced) ? r.synced : null;
      const artist = typeof r.artist === 'string' ? r.artist : '';
      await db.put('own', {
        key: songKey(r.title, artist), title: r.title, artist, album: String(r.album ?? ''), duration: Number(r.duration) || 0, source: 'own',
        synced, plain: typeof r.plain === 'string' ? r.plain : null, instrumental: false, savedAt: Number(r.savedAt) || Date.now(),
      } as LyricsRecord);
      n++;
    }
    for (const o of data.offsets ?? []) if (typeof o?.key === 'string' && Number.isFinite(o.ms)) await db.put('offsets', { key: o.key, ms: o.ms });
    toast(`Відновлено текстів: ${n}.`);
  } catch {
    toast('Це не схоже на копію зі «Співника».');
  }
}

// ---------- черга файлів ----------

export function openQueue(app: App): void {
  const p = new Panel('Черга');
  const list = h('div', { class: 'results' });
  const draw = () =>
    list.replaceChildren(...app.local.queue.map((e, i) => {
      const now = i === app.local.index;
      return h('div', { class: `own-row ${now ? 'now' : ''}` },
        h('button', { type: 'button', class: 'result', 'aria-current': now ? 'true' : undefined, onclick: () => void app.local.open(i).then(draw) },
          h('span', { class: 'result-main' }, h('b', {}, e.track.title), h('span', {}, e.track.artists.join(', ') || 'Невідомий виконавець')),
          h('span', { class: 'result-side' }, now ? icon('wave') : e.track.duration ? formatTime(e.track.duration) : null)),
        now ? null : iconButton('close', `Прибрати «${e.track.title}»`, () => { app.local.remove(i); draw(); }));
    }));
  draw();
  p.open(list, h('div', { class: 'row-btns' }, action('Додати ще файли', () => void app.addFiles().then(draw), 'primary')));
}
