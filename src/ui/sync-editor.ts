import type { App } from '../app';
import { parseLrc, stripLrc, toLrc } from '../core/lrc';
import { songKey } from '../core/names';
import { settings } from '../core/settings';
import type { LyricLine, LyricsRecord } from '../types';
import { formatTime, h, iconButton, setIcon } from './dom';
import { Panel, toast } from './panels';
import { trackOf } from './dialogs';

/**
 * Редактор синхронізації: пісня грає, а людина натискає «Рядок» на початку
 * кожного рядка. «Пауза» позначає кінець співу перед програшем.
 */
export function openSyncEditor(app: App, given?: LyricsRecord): void {
  const rec = given ?? app.record;
  const words = (rec?.synced ? stripLrc(rec.synced) : (rec?.plain ?? '')).split('\n').map((s) => s.trim()).filter(Boolean);
  if (!rec || !words.length) return toast('Спершу додай слова пісні.');

  // Якщо ця пісня зараз не грає, вмикаємо годинник без звуку.
  const now = app.active?.track;
  const playingThis = now && [...now.artists, ''].some((a) => songKey(now.title, a) === songKey(rec.title, rec.artist));
  if (!playingThis && given) app.openManual({ ...trackOf(rec), duration: rec.duration }, false);
  const source = app.active!;
  const track = source.track;
  let ended = false;

  const stamps: { at: number; line: number | null }[] = [];
  let next = 0;
  let dirty = false;
  const rows = words.map((w, i) => h('button', { type: 'button', class: 'sync-row', onclick: () => jumpTo(i) }, h('time', {}, ''), h('span', {}, w)));
  const list = h('div', { class: 'sync-list' }, ...rows);
  const clock = h('time', { class: 'sync-clock' }, '0:00');
  const btnPlay = iconButton('play', 'Грати', () => app.togglePlay(), 'main');
  const btnLine = h('button', { type: 'button', class: 'sync-tap', onpointerdown: (e: PointerEvent) => { if (e.button === 0) { e.preventDefault(); tap(); } } }, 'Рядок');
  btnLine.addEventListener('keydown', (e) => { if (e.code === 'Enter' && !e.repeat) { e.preventDefault(); tap(); } });
  btnLine.addEventListener('click', (e) => { if (e.detail === 0 && performance.now() - lastTap > 250) tap(); });
  const btnPause = h('button', { type: 'button', class: 'btn', onclick: () => mark() }, 'Пауза');
  const btnUndo = h('button', { type: 'button', class: 'btn', onclick: () => undo() }, 'Рядок назад');
  const btnSave = h('button', { type: 'button', class: 'btn primary', onclick: () => void save() }, 'Зберегти');
  let lastTap = -1e9;

  const pos = () => Math.max(0, source.state().position - settings.value.latency / 1000);

  function tap(): void {
    if (next >= words.length || ended) return;
    if (!source.state().playing) return toast('Спершу ввімкни пісню.');
    lastTap = performance.now();
    stamps.push({ at: pos(), line: next });
    next++;
    dirty = true;
    paint();
  }
  function mark(): void {
    if (!next || stamps.at(-1)?.line === null || !source.state().playing) return;
    stamps.push({ at: pos(), line: null });
    dirty = true;
    paint();
  }
  function undo(): void {
    const gone = stamps.pop();
    if (!gone) return;
    if (gone.line !== null) next = gone.line;
    const back = stamps.at(-1)?.at ?? 0;
    if (source.caps().seek) void source.seek(Math.max(0, back - 1));
    paint();
  }
  /** Почати знову з вибраного рядка. */
  function jumpTo(i: number): void {
    if (i >= next) return;
    const cut = stamps.findIndex((s) => s.line === i);
    if (cut < 0) return;
    const at = stamps[cut].at;
    stamps.splice(cut);
    next = i;
    if (source.caps().seek) void source.seek(Math.max(0, at - 3));
    paint();
  }
  function paint(): void {
    const times = new Map(stamps.filter((s) => s.line !== null).map((s) => [s.line!, s.at]));
    rows.forEach((r, i) => {
      r.classList.toggle('done', i < next);
      r.classList.toggle('next', i === next);
      r.firstElementChild!.textContent = times.has(i) ? formatTime(times.get(i)!) : '';
    });
    rows[Math.min(next, rows.length - 1)].scrollIntoView({ block: 'center', behavior: settings.value.calm ? 'auto' : 'smooth' });
    btnLine.textContent = next >= words.length ? 'Готово' : 'Рядок';
    btnLine.disabled = ended || next >= words.length;
    btnUndo.disabled = ended || !stamps.length;
    btnPause.disabled = ended || !next || stamps.at(-1)?.line === null;
    btnSave.disabled = next < 2;
  }
  async function save(): Promise<void> {
    const lines: LyricLine[] = [...stamps].sort((a, b) => a.at - b.at).map((s) => ({ time: s.at, text: s.line === null ? '' : words[s.line] }));
    // Рядки, до яких не дійшли, тримаємо наприкінці, щоб слова не загубилися.
    const last = lines.at(-1)?.time ?? 0;
    words.slice(next).forEach((w, i) => lines.push({ time: last + 4 * (i + 1), text: w }));
    const text = toLrc(lines);
    if (parseLrc(text).length < 2) return;
    try {
      await app.saveOwn({ title: track?.title ?? rec!.title, artist: track?.artists[0] ?? rec!.artist, album: rec!.album, text, duration: track?.duration || rec!.duration });
      dirty = false;
      p.close();
      toast(next < words.length ? 'Збережено. Останні рядки ще без точного часу.' : 'Збережено. Пісня тепер іде в такт.');
      if (!ended && source.caps().seek) void source.seek(0);
    } catch {
      toast('Не вдалося зберегти на пристрої.');
    }
  }

  const p = new Panel('Синхронізація', { wide: true });
  const keys = (e: KeyboardEvent) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) tap();
    } else if (e.code === 'Backspace') {
      e.preventDefault();
      undo();
    } else if (e.code === 'ArrowLeft' && source.caps().seek) void source.seek(Math.max(0, source.state().position - 3));
  };
  p.dialog.addEventListener('keydown', keys);
  // Випадкове закриття не повинно знищити роботу.
  let asked = false;
  const guard = (e: Event) => {
    if (!dirty || asked) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    asked = true;
    toast('Не збережено. Натисни ще раз, щоб вийти без збереження.');
    setTimeout(() => (asked = false), 4200);
  };
  p.dialog.addEventListener('cancel', guard);
  p.dialog.querySelector('.sheet-head .icon-btn:last-child')!.addEventListener('click', guard, true);

  const timer = setInterval(() => {
    clock.textContent = formatTime(source.state().position);
    const playing = source.state().playing;
    setIcon(btnPlay, playing ? 'pause' : 'play', playing ? 'Пауза' : 'Грати');
    if (!ended && source.track?.id !== track?.id) {
      ended = true;
      toast('Пісня змінилася. Зроблене не пропало: можна зберегти.', 7000);
      paint();
    }
  }, 120);
  p.onClose = () => clearInterval(timer);

  p.open(
    h('p', { class: 'note' }, 'Увімкни пісню й натискай «Рядок» щоразу, коли починається підсвічений рядок. «Пауза» ставиться там, де спів замовкає перед програшем.'),
    list,
    h('div', { class: 'sync-bar' },
      h('div', { class: 'sync-transport' },
        h('button', { type: 'button', class: 'btn', onclick: () => void source.seek(Math.max(0, source.state().position - 3)) }, '−3 с'), btnPlay, clock),
      btnLine,
      h('div', { class: 'sync-more' }, btnUndo, btnPause, btnSave)),
  );
  paint();
}
