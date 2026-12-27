/** Екран телевізора: лірика на весь екран і фон, без жодної кнопки. Усе приходить із телефона. */
import { cueAt } from '../core/lrc';
import { SongClock } from '../core/clock';
import { settings } from '../core/settings';
import { Background } from '../ui/background';
import { coverArt } from '../ui/cover';
import { h } from '../ui/dom';
import { bareTitle } from '../core/names';
import { fitText } from '../ui/fit';
import { paintLook } from '../ui/look';
import { LyricsView } from '../ui/lyrics';
import { beatPosition, openLink, type Beat, type Show, type ToPhone, type ToTv } from './link';

/** Телевізор дивляться здалеку, тому все трохи більше, ніж на комп'ютері з такою самою сторінкою. */
const FAR = { text: 1.12, meta: 1.45 };

export class TvScreen {
  private root = h('div', { id: 'app', class: 'tv' });
  private bg: Background;
  private lyrics = new LyricsView();
  private cover = h('div', { class: 'cover' });
  private title = h('h1', { class: 'title' });
  private artist = h('p', { class: 'artist' });
  private album = h('p', { class: 'album' });
  private meta = h('div', { class: 'meta' }, this.title, this.artist, this.album);
  private message = h('div', { class: 'message', hidden: true });
  private player = h('main', { class: 'player' }, this.cover, this.meta, h('div', { class: 'stage' }, this.lyrics.el, this.message));
  private link = openLink<ToPhone, ToTv>();
  private show: Show | null = null;
  private beat: Beat | null = null;
  private clock = new SongClock();
  private raf = 0;
  private song = '';
  private heard = false;

  constructor() {
    const canvas = h('canvas', { class: 'bg', 'aria-hidden': 'true' });
    document.body.append(canvas, this.root);
    document.title = 'Співник · телевізор';
    document.documentElement.classList.add('tv-screen');
    this.root.append(this.player);
    this.bg = new Background(canvas, 640);
    this.lyrics.canSeek = false;
    settings.freeze();
    settings.on((_, key) => !key?.startsWith('bg') && this.style());
    this.style();
    this.apply({ track: null, content: { kind: 'loading' } });
    this.link.on((m) => {
      this.heard = true;
      if (m.t === 'look') settings.mirror(m.look);
      else if (m.t === 'show') this.apply(m.show);
      else this.tick(m.beat);
    });
    new ResizeObserver(() => this.fit()).observe(this.root);
    void document.fonts?.ready.then(() => this.fit());
    // Телефон міг ще не завантажитися: називаємося, доки не відповість.
    const hello = () => {
      if (this.heard) return;
      this.link.send({ t: 'hello' });
      setTimeout(hello, 700);
    };
    hello();
    window.addEventListener('pagehide', () => this.link.send({ t: 'bye' }));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      // Повернулися після паузи: просимо свіжий стан, а доти рахуємо самі.
      this.link.send({ t: 'hello' });
      this.kick();
    });
  }

  private style(): void {
    const s = settings.value;
    paintLook(this.player, { ...s, size: s.size * FAR.text, metaSize: s.metaSize * FAR.meta });
    this.player.dataset.mode = s.mode;
    this.fit();
  }

  private apply(show: Show): void {
    const t = show.track;
    const song = t ? JSON.stringify([t.title, t.artists, t.album, t.cover]) : '';
    const before = this.show;
    this.show = show;
    this.player.classList.toggle('waiting', !t);
    if (song !== this.song || !before) {
      this.song = song;
      if (t) {
        this.cover.replaceChildren(coverArt(t));
        this.album.hidden = !t.album;
      }
      void this.bg.show(t?.cover ?? null, t ? `${t.artists[0] ?? ''}${t.title}` : 'Співник');
      this.beat = null;
      this.clock.set(0, false);
    }
    const c = show.content;
    if (JSON.stringify(c) !== JSON.stringify(before?.content) || !before) {
      this.message.hidden = c.kind === 'synced' || c.kind === 'plain';
      if (c.kind === 'synced') this.lyrics.setCues(c.cues, this.lyricTime());
      else if (c.kind === 'plain') this.lyrics.setPlain(c.text);
      else {
        this.lyrics.clear();
        this.message.replaceChildren(!t ? box('Співник', 'Увімкни пісню на iPhone, і слова з’являться тут.')
          : c.kind === 'message' ? box(c.head, c.text) : h('div', { class: 'loading' }, h('i'), h('i'), h('i')));
      }
    }
    if (!t) this.message.replaceChildren(box('Співник', 'Увімкни пісню на iPhone, і слова з’являться тут.'));
    this.fit();
    this.kick();
  }

  private tick(b: Beat): void {
    const now = performance.now();
    const position = beatPosition(b, Date.now());
    if (this.beat) this.clock.measure(position, b.playing, now);
    else this.clock.set(position, b.playing, now);
    this.beat = b;
    this.bg.playing = b.playing;
    this.root.classList.toggle('paused', !b.playing);
    this.kick();
  }

  private lyricTime(): number {
    return this.clock.position() + (this.beat?.shift ?? 0);
  }

  private kick(): void {
    if (!this.raf && document.visibilityState === 'visible') this.raf = requestAnimationFrame(this.frame);
  }

  private frame = () => {
    this.raf = 0;
    this.lyrics.update(this.lyricTime());
    const c = this.show?.content;
    if (c?.kind === 'plain' && this.beat?.duration) {
      // Гортати на телевізорі нема чим, тож текст без часу їде разом із піснею.
      const el = this.lyrics.el;
      const k = Math.min(1, Math.max(0, (this.clock.position() / this.beat.duration - 0.04) / 0.9));
      el.scrollTop = k * (el.scrollHeight - el.clientHeight);
    }
    if (this.beat?.playing && document.visibilityState === 'visible') this.raf = requestAnimationFrame(this.frame);
  };

  /** Рядок, який зараз видно: для перевірок синхронності. */
  get line(): number {
    const c = this.show?.content;
    return c?.kind === 'synced' ? cueAt(c.cues, this.lyricTime() + settings.value.lead / 1000) : -1;
  }

  private fit(): void {
    const t = this.show?.track;
    if (!t || !this.player.clientWidth) return;
    const s = settings.value;
    for (let i = 0; i < 2; i++) {
      fitText(this.title, t.title, 3, 0.7, bareTitle(t.title));
      fitText(this.artist, t.artists.join(', '), 2, 0.8);
      if (t.album && s.showAlbum) fitText(this.album, t.album, 2, 0.85);
      this.player.style.setProperty('--rest', `${this.meta.offsetHeight + Math.round(innerHeight * 0.12)}px`);
    }
    const edge = Math.round(innerHeight * 0.05);
    this.player.style.setProperty('--m1', `${edge}px`);
    this.player.style.setProperty('--m2', `${edge}px`);
    this.lyrics.setPads(edge + 26, edge + 26);
  }
}

const box = (head: string, text: string) => h('div', { class: 'message-box' }, h('h2', {}, head), text ? h('p', {}, text) : null);
