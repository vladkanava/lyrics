import { cacheKey, findLyrics } from './core/lrclib';
import { buildCues, isLrc, parseLrc, stripLrc } from './core/lrc';
import { db, findOwn } from './core/db';
import { bareTitle, songKey } from './core/names';
import { PREVIEW, settings } from './core/settings';
import { LocalSource, isAudioFile, isLyricsFile } from './sources/local';
import { ManualSource } from './sources/manual';
import { SpotifySource, type SpotifyStatus } from './sources/spotify';
import type { LyricsRecord, Source, SourceEvent, Track } from './types';
import { Background } from './ui/background';
import { coverArt } from './ui/cover';
import { formatTime, h, iconButton, isIos, isStandalone, pickFiles, setIcon } from './ui/dom';
import { fitText } from './ui/fit';
import { LyricsView } from './ui/lyrics';
import { toast } from './ui/panels';
import * as dialogs from './ui/dialogs';
import { FONTS, loadOwnFont } from './ui/font';
import { openSettings } from './ui/settings-panel';
import { openSyncEditor } from './ui/sync-editor';

type View =
  | 'loading' | 'synced' | 'plain' | 'none' | 'instrumental' | 'offline' | 'ad' | 'episode';

export class App {
  readonly spotify = new SpotifySource();
  readonly local = new LocalSource();
  readonly manual = new ManualSource();
  active: Source | null = null;
  record: LyricsRecord | null = null;
  /** Зсув для цієї пісні, мс; додатний показує текст раніше. */
  offset = 0;

  private root = h('div', { id: 'app' });
  private lyrics = new LyricsView();
  private bg: Background;
  private atHome = true;
  private view: View = 'loading';
  private loading: AbortController | null = null;
  private idleTimer = 0;
  private raf = 0;
  private lastSecond = -1;
  private scrubbing = false;
  private wakeLock: WakeLockSentinel | null = null;

  private home = h('main', { class: 'home' });
  private tools!: HTMLElement;
  private player = h('main', { class: 'player', hidden: true });
  private cover = h('div', { class: 'cover' });
  private title = h('h1', { class: 'title' });
  private artist = h('p', { class: 'artist' });
  private album = h('p', { class: 'album' });
  private meta = h('div', { class: 'meta' }, this.title, this.artist, this.album);
  private message = h('div', { class: 'message', hidden: true });
  private btnPrev = iconButton('prev', 'Попередня', () => void this.active?.previous());
  private btnPlay = iconButton('play', 'Грати', () => this.togglePlay(), 'main');
  private btnNext = iconButton('next', 'Наступна', () => void this.active?.next());
  private bar = h('input', { type: 'range', class: 'bar', min: '0', max: '1000', step: '1', value: '0', 'aria-label': 'Позиція в пісні' });
  private now = h('time', {}, '0:00');
  private total = h('time', {}, '0:00');
  private buttons = h('div', { class: 'buttons' }, this.btnPrev, this.btnPlay, this.btnNext);
  private scrub = h('div', { class: 'scrub' }, this.bar, h('div', { class: 'times' }, this.now, this.total));
  private transport = h('div', { class: 'transport' }, this.buttons, this.scrub);
  private btnMode = iconButton('layout', 'Розташування', () => this.toggleMode());
  private btnText = iconButton('lines', 'Текст пісні', () => dialogs.openSongText(this));
  private btnFull = iconButton('expand', 'На весь екран', () => void this.toggleFullscreen());
  private btnQueue = iconButton('queue', 'Черга', () => dialogs.openQueue(this));

  constructor() {
    const canvas = h('canvas', { class: 'bg', 'aria-hidden': 'true' });
    document.body.append(canvas, this.root);
    this.bg = new Background(canvas);

    const tools = h(
      'nav', { class: 'tools', 'aria-label': 'Дії' },
      h('div', { class: 'pill' }, iconButton('home', 'На головну', () => this.showHome())),
      h('span', { class: 'tools-gap' }),
      h('div', { class: 'pill' },
        this.btnQueue,
        this.btnText,
        this.btnMode,
        this.btnFull,
        iconButton('settings', 'Налаштування', () => openSettings(this)),
      ),
    );
    this.tools = tools;
    this.player.append(
      this.cover,
      this.meta,
      this.transport,
      h('div', { class: 'stage' }, this.lyrics.el, this.message),
      tools,
    );
    this.root.append(this.home, this.player);

    for (const s of [this.spotify, this.local, this.manual]) s.on((e, src) => this.onSource(e, src));
    this.spotify.onStatus = (s) => this.onSpotifyStatus(s);
    this.spotify.onMessage = toast;
    this.local.onError = toast;

    this.lyrics.onSeek = (t) => this.seekToLine(t);
    this.lyrics.onSwipe = (dir) => {
      const what = settings.value.swipe;
      if (what === 'mode') this.toggleMode();
      else if (what === 'skip' && this.active?.caps().skip) void (dir > 0 ? this.active.next() : this.active.previous());
    };
    this.lyrics.onTap = () => this.toggleControls();

    this.bar.addEventListener('input', () => {
      this.scrubbing = true;
      const d = this.active?.state().duration ?? 0;
      this.now.textContent = formatTime((Number(this.bar.value) / 1000) * d);
      this.paintBar(Number(this.bar.value) / 1000);
    });
    this.bar.addEventListener('change', () => {
      this.scrubbing = false;
      const d = this.active?.state().duration ?? 0;
      if (d) void this.active?.seek((Number(this.bar.value) / 1000) * d);
    });

    settings.on((_, key) => {
      if (key?.startsWith('bg')) return;
      if (key === null || key === 'mode') this.applyMode();
      this.applyStyle();
      this.paintCaps();
      this.lastSecond = -1;
      this.paint();
      this.armIdle();
      if (key === 'awake') void this.keepAwake();
    });
    this.applyMode();
    this.applyStyle();
    new ResizeObserver(() => (this.atHome ? this.fitHome() : this.fit())).observe(this.root);
    void document.fonts?.ready.then(() => this.fit());
    this.bindActivity();
    this.bindKeys();
    this.bindDrop();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        this.kick();
        void this.keepAwake();
      }
    });
    document.addEventListener('fullscreenchange', () =>
      setIcon(this.btnFull, document.fullscreenElement ? 'shrink' : 'expand', document.fullscreenElement ? 'Вийти з повного екрана' : 'На весь екран'),
    );
    window.addEventListener('online', () => {
      if (this.view === 'offline') void this.loadLyrics();
    });
    this.renderHome();
    this.spotify.start();
  }

  // ---------- джерела ----------

  private onSource(e: SourceEvent, src: Source): void {
    if (src === this.spotify && src !== this.active) {
      // Spotify стає головним, лише якщо людина не слухає щось інше.
      const free = this.active === null ? !this.leftSpotify : this.active === this.local && !this.local.state().playing;
      if (e !== 'caps' && src.track && src.state().playing && free) this.use(src);
      if (this.atHome) this.renderHome();
      return;
    }
    if (src !== this.active) return;
    if (e === 'track') this.onTrack();
    else if (e === 'state') this.onState();
    else this.paintCaps();
  }

  /** Людина сама вийшла на головну: не повертаємо її до Spotify силоміць. */
  private leftSpotify = false;

  use(src: Source): void {
    if (this.active !== src) {
      this.active?.deactivate();
      this.active = src;
      src.activate();
    }
    this.leftSpotify = false;
    this.showPlayer();
    this.onTrack();
  }

  openManual(track: Track, autoplay = true): void {
    if (this.active !== this.manual) {
      this.active?.deactivate();
      this.active = this.manual;
    }
    this.showPlayer();
    this.manual.open(track, autoplay);
  }

  async openFiles(files?: File[]): Promise<void> {
    const picked = files ?? (await pickFiles('audio/*,.mp3,.m4a,.aac,.flac,.wav,.ogg,.opus,.lrc', true));
    if (!picked.length) return;
    if (!picked.some(isAudioFile)) {
      toast('Серед вибраних файлів немає музики.');
      return;
    }
    if (this.active !== this.local) {
      this.active?.deactivate();
      this.active = this.local;
      this.local.activate();
    }
    this.showPlayer();
    await this.local.add(picked);
  }

  /** Додає файли в кінець черги, не перериваючи пісню. */
  async addFiles(): Promise<void> {
    const picked = await pickFiles('audio/*,.mp3,.m4a,.aac,.flac,.wav,.ogg,.opus,.lrc', true);
    await this.local.add(picked, false);
    this.paintCaps();
  }

  private onTrack(): void {
    const t = this.active?.track ?? null;
    if (!t) return this.showHome();
    this.album.hidden = !t.album;
    this.cover.replaceChildren(coverArt(t));
    document.title = t.artists.length ? `${t.title} · ${t.artists[0]}` : t.title;
    void this.bg.show(t.cover, `${t.artists[0] ?? ''}${t.title}`);
    this.lastSecond = -1;
    this.scrubbing = false;
    this.paintCaps();
    this.fit();
    this.onState();
    void this.loadLyrics();
    this.showControls();
  }

  private onState(): void {
    const s = this.active?.state();
    if (!s) return;
    const playing = s.playing || (this.active === this.local && !this.local.audio.paused);
    setIcon(this.btnPlay, playing ? 'pause' : 'play', playing ? 'Пауза' : 'Грати');
    this.root.classList.toggle('paused', !playing);
    this.bg.playing = playing;
    this.lastSecond = -1;
    this.paint();
    this.kick();
    this.armIdle();
    void this.keepAwake();
    this.paintCaps();
  }

  private paintCaps(): void {
    const c = this.active?.caps() ?? { control: false, seek: false, skip: false };
    // Без звуку й без часу рядків кнопці «Грати» нема чого робити.
    const idle = this.active === this.manual && (this.view === 'plain' || this.view === 'none');
    if (idle) c.control = c.seek = false;
    const show = settings.value;
    this.btnPlay.hidden = !c.control || !show.showPlay;
    this.btnPrev.hidden = this.btnNext.hidden = !c.skip || !show.showSkip;
    this.buttons.hidden = !show.showButtons || (this.btnPlay.hidden && this.btnNext.hidden);
    this.bar.disabled = !c.seek;
    this.scrub.hidden = !show.showProgress || idle || !this.active?.state().duration;
    this.transport.classList.toggle('empty', this.buttons.hidden && this.scrub.hidden);
    const keep = {
      buttons: show.keepButtons && !this.buttons.hidden,
      progress: show.keepProgress && !this.scrub.hidden,
      meta: show.keepMeta && (show.showCover || show.showMeta),
      tools: show.keepTools,
    };
    const has = this.player.classList;
    for (const [k, v] of Object.entries(keep)) has.toggle(`keep-${k}`, v);
    has.toggle('keep-bar', keep.buttons || keep.progress);
    this.lyrics.canSeek = c.seek;
    this.btnQueue.hidden = this.active !== this.local;
    // До реклами й подкастів текстів не додають, тому й кнопки нема.
    this.btnText.hidden = !show.showTextBtn || (this.active?.track?.kind ?? 'song') !== 'song';
    this.btnMode.hidden = !show.showModeBtn;
    this.btnFull.hidden = !show.showFullBtn || !document.fullscreenEnabled;
    this.fit();
  }

  togglePlay(): void {
    const s = this.active;
    if (!s || !s.caps().control) return;
    const playing = s === this.local ? !this.local.audio.paused : s.state().playing;
    void (playing ? s.pause() : s.play());
  }

  /** Позиція для тексту з урахуванням зсуву пісні й затримки звуку. */
  lyricTime(): number {
    return (this.active?.state().position ?? 0) + (this.offset - settings.value.latency) / 1000;
  }

  private seekToLine(t: number): void {
    const s = this.active;
    if (!s?.caps().seek) return;
    void s.seek(Math.max(0, t - (this.offset - settings.value.latency) / 1000));
  }

  // ---------- кадри ----------

  private kick(): void {
    if (!this.raf && document.visibilityState === 'visible') this.raf = requestAnimationFrame(this.frame);
  }

  private frame = () => {
    this.raf = 0;
    if (this.atHome || document.visibilityState !== 'visible') return;
    this.paint();
    if (this.active?.state().playing) this.raf = requestAnimationFrame(this.frame);
  };

  private paint(): void {
    const s = this.active?.state();
    if (!s) return;
    this.lyrics.update(this.lyricTime());
    const sec = Math.floor(s.position * 4);
    if (sec !== this.lastSecond && !this.scrubbing) {
      this.lastSecond = sec;
      this.now.textContent = formatTime(s.position);
      this.total.textContent = settings.value.timeLeft ? `−${formatTime(Math.max(0, s.duration - s.position))}` : formatTime(s.duration);
      const k = s.duration ? Math.min(1, s.position / s.duration) : 0;
      this.bar.value = String(Math.round(k * 1000));
      this.bar.setAttribute('aria-valuetext', formatTime(s.position));
      this.paintBar(k);
    }
  }

  private paintBar(k: number): void {
    this.bar.style.setProperty('--p', `${(k * 100).toFixed(2)}%`);
  }

  // ---------- тексти ----------

  async loadLyrics(): Promise<void> {
    this.loading?.abort();
    const ctl = new AbortController();
    this.loading = ctl;
    const track = this.active?.track;
    if (!track) return;
    this.record = null;
    this.offset = 0;
    this.lyrics.clear();
    this.showMessage(null);
    if (track.kind === 'ad') return this.setView('ad');
    if (track.kind === 'episode') return this.setView('episode');
    const slow = setTimeout(() => !ctl.signal.aborted && this.setView('loading'), 450);
    try {
      const key = songKey(track.title, track.artists[0] ?? '');
      const saved = await db.get<{ key: string; ms: number }>('offsets', key).catch(() => undefined);
      if (ctl.signal.aborted) return;
      this.offset = saved?.ms ?? 0;
      const found = await this.lookup(track, ctl.signal);
      if (ctl.signal.aborted) return;
      this.showRecord(found);
      setTimeout(() => void this.prefetchNext(ctl.signal), 8000);
    } catch (e) {
      if (ctl.signal.aborted) return;
      console.warn(e);
      this.setView('offline');
    } finally {
      clearTimeout(slow);
    }
  }

  private async lookup(track: Track, signal?: AbortSignal): Promise<LyricsRecord | null> {
    let cached = await db.get<LyricsRecord>('cache', cacheKey(track)).catch(() => undefined);
    if (cached?.pinned && cached.source !== 'own') return cached;
    if (cached?.pinned) {
      // Вибрано власний текст: показуємо його теперішню версію, а не копію з моменту вибору.
      const mine = await db.get<LyricsRecord>('own', songKey(cached.title, cached.artist)).catch(() => undefined);
      if (mine) return { ...mine, pinned: true };
      await db.remove('cache', cached.key).catch(() => {});
      cached = undefined;
    }
    const own = await findOwn(track.title, track.artists).catch(() => null);
    if (own) return own;
    const embedded = track.embedded?.trim() ? embeddedRecord(track) : null;
    if (embedded?.synced) return embedded;
    // Текст без часу час від часу шукаємо знову: могли додати синхронізований.
    const stale = cached && !cached.synced && !cached.instrumental && Date.now() - cached.savedAt > 7 * 864e5;
    if (cached && !stale) return cached;
    if (PREVIEW) return embedded ?? cached ?? null;
    try {
      const found = await findLyrics(track, signal);
      if (found) {
        await db.put('cache', found).catch(() => {});
        if (found.synced || !embedded) return found;
      }
      return embedded ?? cached ?? null;
    } catch (e) {
      if (signal?.aborted) throw e;
      if (embedded ?? cached) return embedded ?? cached!;
      throw e;
    }
  }

  /** Заздалегідь кладе в кеш текст наступної пісні, щоб він з'явився миттєво. */
  private async prefetchNext(signal: AbortSignal): Promise<void> {
    if (signal.aborted) return;
    const next =
      this.active === this.spotify ? await this.spotify.peekNext()
      : this.active === this.local ? await this.local.peekNext()
      : null;
    if (next?.kind !== 'song' || !next.artists.length || signal.aborted) return;
    await this.lookup(next, signal).catch(() => {});
  }

  showRecord(r: LyricsRecord | null): void {
    this.record = r;
    this.showMessage(null);
    if (!r) return this.setView('none');
    if (r.synced) {
      const cues = buildCues(parseLrc(r.synced));
      if (cues.length) {
        this.lyrics.setCues(cues, this.lyricTime());
        return this.setView('synced');
      }
    }
    if (r.plain?.trim()) {
      this.lyrics.setPlain(r.plain);
      this.lyrics.el.firstElementChild?.append(
        h('div', { class: 'plain-end' }, h('p', {}, 'Цей текст без позначок часу.'),
          h('button', { type: 'button', class: 'btn', onclick: () => openSyncEditor(this) }, 'Синхронізувати самому')),
      );
      return this.setView('plain');
    }
    this.setView(r.instrumental ? 'instrumental' : 'none');
  }

  private setView(v: View): void {
    this.view = v;
    this.player.dataset.view = v;
    this.paintCaps();
    const find = () => h('button', { type: 'button', class: 'btn', onclick: () => dialogs.openSearch(this, true) }, 'Знайти вручну');
    const add = () => h('button', { type: 'button', class: 'btn', onclick: () => dialogs.openAddText(this) }, 'Додати свій текст');
    const box = (head: string, text: string, ...btns: HTMLElement[]) =>
      h('div', { class: 'message-box' }, h('h2', {}, head), text ? h('p', {}, text) : null, btns.length ? h('div', { class: 'row-btns' }, ...btns) : null);
    switch (v) {
      case 'loading':
        return this.showMessage(h('div', { class: 'loading', role: 'status', 'aria-label': 'Шукаю текст' }, h('i'), h('i'), h('i')));
      case 'none':
        return this.showMessage(PREVIEW
          ? box('Тексту поки немає', 'У попередньому перегляді пошук вимкнено, але можна додати свій.', add())
          : box('Тексту поки немає', 'У базі LRCLIB цієї пісні не знайшлося. Спробуй іншу назву або встав слова сам.', find(), add()));
      case 'instrumental':
        return this.showMessage(box('Музика без слів', 'Ця пісня позначена як інструментальна.', add()));
      case 'offline':
        return this.showMessage(
          box('Не вдалося дістати текст', navigator.onLine ? 'База LRCLIB зараз не відповідає.' : 'Немає інтернету, а цей текст ще не збережено на пристрої.',
            h('button', { type: 'button', class: 'btn', onclick: () => void this.loadLyrics() }, 'Спробувати ще'), add()),
        );
      case 'ad':
        return this.showMessage(box('Реклама у Spotify', 'Текст повернеться разом із музикою.'));
      case 'episode':
        return this.showMessage(box('Грає подкаст', 'Для подкастів текстів немає.'));
      default:
        return this.showMessage(null);
    }
  }

  private showMessage(el: HTMLElement | null): void {
    this.message.hidden = !el;
    this.message.replaceChildren(...(el ? [el] : []));
  }

  /** Вибраний рукою результат пошуку для поточної пісні. */
  async pinRecord(r: LyricsRecord): Promise<void> {
    const t = this.active?.track;
    if (!t) return;
    const pinned = { ...r, key: cacheKey(t), pinned: true };
    await db.put('cache', pinned).catch(() => toast('Не вдалося зберегти текст на пристрої.'));
    this.showRecord(pinned);
  }

  async saveOwn(r: { title: string; artist: string; album?: string; text: string; duration?: number }): Promise<LyricsRecord> {
    const synced = isLrc(r.text);
    const rec: LyricsRecord = {
      key: songKey(r.title, r.artist), title: r.title, artist: r.artist, album: r.album ?? '', duration: r.duration ?? 0, source: 'own',
      synced: synced ? r.text.trim() : null, plain: synced ? stripLrc(r.text) : r.text.trim(), instrumental: false, savedAt: Date.now(),
    };
    await db.put('own', rec);
    const t = this.active?.track;
    if (t && [...t.artists, ''].some((a) => songKey(t.title, a) === rec.key)) {
      const cached = await db.get<LyricsRecord>('cache', cacheKey(t));
      if (cached?.pinned) await db.remove('cache', cached.key);
      void this.loadLyrics();
    }
    return rec;
  }

  async removeOwn(r: LyricsRecord): Promise<void> {
    await db.remove('own', songKey(r.title, r.artist));
    await this.loadLyrics();
  }

  async setOffset(ms: number): Promise<void> {
    this.offset = Math.max(-30_000, Math.min(30_000, Math.round(ms)));
    this.lyrics.update(this.lyricTime());
    const t = this.active?.track;
    if (!t) return;
    const key = songKey(t.title, t.artists[0] ?? '');
    if (this.offset) await db.put('offsets', { key, ms: this.offset });
    else await db.remove('offsets', key);
  }

  // ---------- вигляд ----------

  toggleMode(): void {
    settings.set('mode', settings.value.mode === 'cover' ? 'text' : 'cover');
    this.showControls();
  }

  private applyMode(): void {
    this.player.dataset.mode = settings.value.mode;
    const cover = settings.value.mode === 'cover';
    const label = cover ? 'Лише текст' : 'Обкладинка + текст';
    this.btnMode.title = label;
    this.btnMode.setAttribute('aria-label', label);
  }

  private applyStyle(): void {
    const s = settings.value;
    const st = document.documentElement.style;
    const vars: Record<string, string | number> = {
      'text-size': s.size, 'text-weight': s.weight, 'text-gap': s.spacing, 'line-height': s.lineHeight, tracking: `${s.tracking}em`,
      'text-font': FONTS[s.font], 'text-case': s.caps ? 'uppercase' : 'none', 'text-width': s.textWidth, margins: s.margins,
      lyric: s.color === 'white' ? '#fff' : s.color === 'own' ? s.colorOwn : 'var(--accent)',
      glow: `${Math.round(s.glow * 16)}%`, shadow: s.shadow, move: s.motion,
      dimmed: s.restColor === 'same' ? 'var(--lyric)' : s.restColor === 'own' ? s.restOwn : 'var(--accent)',
      'cover-round': s.coverRound, 'cover-shadow': s.coverShadow, 'bar-h': `${s.barHeight}px`, 'bar-fill': s.barColor === 'cover' ? 'var(--accent)' : '#fff',
      'cover-size': s.coverSize, 'meta-size': s.metaSize, ui: s.buttons, 'glass-k': s.glass,
    };
    for (const [k, v] of Object.entries(vars)) st.setProperty(`--${k}`, String(v));
    const d = document.documentElement;
    d.dataset.align = s.align;
    d.dataset.place = s.textPlace === 'auto' ? s.align : s.textPlace;
    d.classList.toggle('calm', s.calm);
    d.classList.toggle('solid', s.solid);
    const p = this.player.dataset;
    p.side = s.side;
    p.shape = s.shape;
    p.meta = s.metaAlign;
    p.btns = s.btnAlign;
    p.v = s.vAlign;
    p.ctl = s.ctl;
    p.btn = s.btnStyle;
    const has = this.player.classList;
    has.toggle('stack', s.stack);
    has.toggle('no-cover', !s.showCover);
    has.toggle('no-meta', !s.showMeta);
    has.toggle('no-album', !s.showAlbum);
    has.toggle('no-buttons', !s.showButtons);
    has.toggle('no-progress', !s.showProgress);
    has.toggle('no-times', !s.showTimes);
    has.toggle('no-dots', !s.dots);
    if (s.font === 'own') void loadOwnFont();
  }

  /** Вписує назви, лишає обкладинці стільки місця, скільки вільно, і каже рядкам, де кнопки. */
  private fit(): void {
    const t = this.active?.track;
    if (this.atHome || !t || !this.player.clientWidth) return;
    const s = settings.value;
    const W = innerWidth;
    const H = innerHeight;
    const wide = W >= H;
    const low = wide && H <= 500;
    const cover = s.mode === 'cover';
    const fitMeta = () => {
      fitText(this.title, t.title, cover ? (low ? 2 : 3) : 1, 0.7, bareTitle(t.title));
      fitText(this.artist, t.artists.join(', '), cover && !low ? 2 : 1, 0.8);
      if (t.album && s.showAlbum && cover) fitText(this.album, t.album, low ? 1 : 2, 0.85);
    };
    const top = this.tools.offsetTop + this.tools.offsetHeight;
    fitMeta();
    if (cover && wide) {
      // Ширина назви залежить від обкладинки, а обкладинка — від висоти назви, тож уточнюємо двічі.
      for (let i = 0; i < 2; i++) {
        // Кнопки над обкладинкою не повинні впертися в кнопку «На головну».
        const over = s.ctl === 'top' && s.vAlign !== 'top' && (W < 1500 || low) ? (s.vAlign === 'bottom' ? top - 20 : 2 * top - 20) : 0;
        const spare = over + (s.vAlign === 'top' ? top + 16 : s.vAlign === 'bottom' ? 46 : low ? 20 : 32);
        this.player.style.setProperty('--rest', `${this.meta.offsetHeight + this.transport.offsetHeight + spare}px`);
        fitMeta();
      }
    }
    if (cover && !wide) {
      // Велика обкладинка поступається місцем, щоб рядкам лишилося хоч 150 px.
      const taken = top + this.meta.offsetHeight + this.transport.offsetHeight;
      this.player.style.setProperty('--free', `${Math.max(56, H - taken - 170)}px`);
    }
    const bar = this.transport.classList.contains('empty') && !s.showMeta && !s.showCover ? 0 : this.transport.offsetHeight + 12;
    const up = s.ctl === 'top';
    // Краї, під якими рядки тануть, щоб не заїжджати під кнопки.
    const m1 = cover && !wide ? 0 : up && !cover ? this.transport.offsetHeight : top;
    const m2 = cover || up ? 0 : bar;
    this.player.style.setProperty('--m1', `${m1}px`);
    this.player.style.setProperty('--m2', `${m2}px`);
    this.lyrics.setPads(m1 + 26, m2 + 26);
  }

  /** Панель налаштувань закрила низ екрана: текст переїжджає вище, щоб зміни було видно. */
  previewAbove(panelTop: number | null): void {
    const r = this.lyrics.el.getBoundingClientRect();
    this.lyrics.setCut(panelTop === null || this.atHome ? 0 : Math.max(0, Math.min(r.height - 120, r.bottom - panelTop)));
  }

  get isHome(): boolean {
    return this.atHome;
  }

  async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      toast('Браузер не дозволив повний екран.');
    }
  }

  private async keepAwake(): Promise<void> {
    const want = settings.value.awake && !this.atHome && document.visibilityState === 'visible' && Boolean(this.active?.state().playing);
    if (!want) {
      const old = this.wakeLock;
      this.wakeLock = null;
      await old?.release().catch(() => {});
      return;
    }
    if (this.wakeLock && !this.wakeLock.released) return;
    try {
      this.wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      /* режим енергозбереження */
    }
  }

  private showPlayer(): void {
    this.atHome = false;
    this.paper(false);
    this.home.hidden = true;
    this.player.hidden = false;
    this.fit();
    this.showControls();
    this.kick();
  }

  showHome(): void {
    this.atHome = true;
    if (this.active === this.spotify) this.leftSpotify = true;
    if (this.active === this.manual) this.active.deactivate();
    if (this.active !== this.local) this.active = null;
    this.player.hidden = true;
    this.home.hidden = false;
    this.paper(true);
    this.root.classList.remove('idle');
    clearTimeout(this.idleTimer);
    document.title = 'Співник';
    void this.keepAwake();
    this.renderHome();
  }

  /** Головна непрозора: тло під нею не малюємо, а смугу браузера фарбуємо в її колір. */
  private paper(on: boolean): void {
    this.bg.rest(on);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#f04a2a' : '#14181a');
  }

  private onSpotifyStatus(s: SpotifyStatus): void {
    if (s.kind === 'signin') toast(s.message, 12_000, { label: 'Увійти', run: () => dialogs.openSpotify(this) });
    // На екрані пісні стану Spotify не видно, тож про розрив кажемо підказкою.
    if (!this.atHome && this.active === this.spotify) {
      if (s.kind === 'offline') toast('Немає зв’язку зі Spotify, пробую ще. Текст поки йде сам.');
      else if (s.kind === 'limited') toast('Spotify просить зачекати. Текст поки йде сам.');
      else if (s.kind === 'forbidden') toast('Spotify не пускає цей акаунт. Додай його в User Management.', 7000);
    }
    if (this.atHome) this.renderHome();
    dialogs.refreshSpotify();
  }

  private renderHome(): void {
    const s = this.spotify;
    /** Рядок плаката: велике слово й пояснення під ним. */
    const row = (word: string, about: string, onclick: () => void, cls = '') =>
      h('button', { type: 'button', class: cls, onclick }, h('b', {}, word), h('span', {}, about));
    const sp: Record<SpotifyStatus['kind'], string> = {
      off: 'Підключити свій акаунт',
      connecting: 'З’єднуюся…',
      idle: 'Підключено. Увімкни пісню, і текст з’явиться тут.',
      ok: 'Підключено.',
      offline: 'Немає зв’язку зі Spotify, пробую ще.',
      limited: 'Spotify просить зачекати, спробую за кілька секунд.',
      forbidden: 'Spotify не пускає цей акаунт. Додай його в User Management.',
      signin: 'Вхід застарів, увійди ще раз.',
    };
    const live = s.track && (s.status.kind === 'ok' || s.status.kind === 'idle') ? s.track : null;
    const localTrack = this.local.track;
    this.home.replaceChildren(
      h('header', { class: 'home-head' }, h('h1', {}, 'Співник'),
        iconButton('settings', 'Налаштування', () => openSettings(this))),
      PREVIEW ? h('p', { class: 'home-tip' }, 'Це попередній перегляд. Тут працюють приклад, свої файли й тексти; Spotify і пошук запрацюють після публікації сайту.') : '',
      h('div', { class: 'poster' },
        PREVIEW ? null
          : live ? row('Слова', '', () => this.use(s), 'live')
          : row('Spotify', sp[s.status.kind], () => dialogs.openSpotify(this)),
        localTrack ? row('Назад', '', () => this.use(this.local), 'back') : null,
        row('Музика', 'Відкрити свої файли', () => void this.openFiles()),
        PREVIEW ? null : row('Знайти', 'За назвою й виконавцем', () => dialogs.openSearch(this, false)),
        row('Тексти', 'Додані й синхронізовані тобою', () => dialogs.openLibrary(this)),
        row('Приклад', 'Подивитися, як це виглядає', () => this.openDemo()),
      ),
      !PREVIEW && isIos && !isStandalone() ? h('p', { class: 'home-tip' }, 'Щоб відкривати на весь екран: «Поділитися» → «На початковий екран».') : '',
    );
    this.fitHome();
  }

  /** Назви пісень у рядках плаката: не більше двох рядків, без обірваних слів. */
  private fitHome(): void {
    const put = (cls: string, t: Track | null | undefined, tail = '') => {
      const el = this.home.querySelector<HTMLElement>(`.${cls} span`);
      if (!el || !t) return;
      const by = t.artists.join(', ');
      fitText(el, [t.title, by].filter(Boolean).join(', ') + tail, 2, 0.88, bareTitle(t.title) + tail);
    };
    put('live', this.spotify.track);
    put('back', this.local.track, ' · твої файли');
  }

  openDemo(): void {
    void import('./core/demo').then(({ demoTrack }) => this.openManual(demoTrack));
  }

  // ---------- активність, клавіші, файли ----------

  private bindActivity(): void {
    let mx = 0;
    let my = 0;
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse' || Math.hypot(e.clientX - mx, e.clientY - my) < 4) return;
      mx = e.clientX;
      my = e.clientY;
      this.showControls();
    });
    window.addEventListener('focusin', (e) => {
      if ((e.target as Element).matches?.(':focus-visible')) this.showControls();
    });
    this.player.addEventListener('pointerdown', (e) => {
      this.wasIdle = this.root.classList.contains('idle');
      // Те, що лишилося на видноті, працює з першого дотику й нічого не зсуває під пальцем.
      if (this.wasIdle && e.pointerType !== 'mouse' && this.isKept(e.target as Element)) return;
      // Перший дотик по схованій кнопці лише показує керування.
      if (this.wasIdle && e.pointerType !== 'mouse') this.swallow = performance.now();
      this.showControls();
    });
    this.player.addEventListener(
      'click',
      (e) => {
        if (performance.now() - this.swallow > 700 || !(e.target as Element).closest('.tools, .transport')) return;
        e.stopPropagation();
        e.preventDefault();
        this.swallow = -1e9;
      },
      true,
    );
  }

  private isKept(t: Element): boolean {
    const s = settings.value;
    return !!((s.keepButtons && t.closest('.buttons')) || (s.keepProgress && t.closest('.scrub')) || (s.keepTools && t.closest('.pill')));
  }

  private wasIdle = false;
  private swallow = -1e9;

  private toggleControls(): void {
    if (!this.wasIdle && this.active?.state().playing) {
      clearTimeout(this.idleTimer);
      this.root.classList.add('idle');
    }
  }

  showControls(): void {
    this.root.classList.remove('idle');
    this.armIdle();
  }

  private armIdle(): void {
    clearTimeout(this.idleTimer);
    if (this.atHome || !this.active?.state().playing) {
      this.root.classList.remove('idle');
      return;
    }
    const wait = settings.value.hideAfter * 1000;
    if (!wait) return;
    this.idleTimer = window.setTimeout(() => {
      if (document.querySelector('dialog[open]') || this.scrubbing) return this.armIdle();
      this.root.classList.add('idle');
    }, wait);
  }

  private bindKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      const t = e.target as HTMLElement;
      if (t.matches?.('input, textarea')) return;
      const s = this.active;
      const jump = (d: number) => s?.caps().seek && void s.seek(Math.max(0, s.state().position + d));
      switch (e.code) {
        case 'Space':
          if (t.matches?.('button:focus-visible') || this.atHome) return;
          this.togglePlay();
          break;
        case 'ArrowLeft': jump(-5); break;
        case 'ArrowRight': jump(5); break;
        case 'ArrowUp': if (this.view !== 'synced') return; this.lyrics.step(-1); break;
        case 'ArrowDown': if (this.view !== 'synced') return; this.lyrics.step(1); break;
        case 'KeyF': void this.toggleFullscreen(); break;
        case 'KeyL': if (this.atHome) return; this.toggleMode(); break;
        case 'KeyN': if (s?.caps().skip) void s.next(); break;
        case 'KeyP': if (s?.caps().skip) void s.previous(); break;
        default: return;
      }
      e.preventDefault();
      this.showControls();
    });
  }

  private bindDrop(): void {
    window.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.root.classList.add('dropping');
    });
    window.addEventListener('dragleave', (e) => !e.relatedTarget && this.root.classList.remove('dropping'));
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      this.root.classList.remove('dropping');
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.some(isAudioFile)) void this.openFiles(files);
      else if (files.some(isLyricsFile)) void dialogs.importTexts(this, files.filter(isLyricsFile));
    });
  }
}

function embeddedRecord(t: Track): LyricsRecord {
  const text = t.embedded!;
  const synced = isLrc(text);
  return {
    key: cacheKey(t), title: t.title, artist: t.artists.join(', '), album: t.album, duration: t.duration, source: 'file',
    synced: synced ? text : null, plain: stripLrc(text), instrumental: false, savedAt: Date.now(),
  };
}
