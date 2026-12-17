/** Пісня, незалежно від того, звідки вона взялася. */
export interface Track {
  /** Унікальний у межах джерела ідентифікатор відтворення. */
  id: string;
  title: string;
  artists: string[];
  album: string;
  /** Тривалість у секундах; 0, якщо невідома. */
  duration: number;
  /** Посилання на обкладинку. */
  cover: string | null;
  /** Текст, знайдений у самому файлі чи поруч із ним. */
  embedded?: string;
  kind: 'song' | 'episode' | 'ad';
}

export interface LyricLine {
  /** Початок у секундах. */
  time: number;
  text: string;
}

export interface LyricsRecord {
  key: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  source: 'lrclib' | 'own' | 'file';
  /** Текст у форматі LRC, якщо є час рядків. */
  synced: string | null;
  plain: string | null;
  instrumental: boolean;
  lrclibId?: number;
  savedAt: number;
  /** Людина сама вибрала цей результат, тож він важливіший за інші. */
  pinned?: boolean;
}

export interface PlaybackState {
  playing: boolean;
  /** Позиція в секундах на цей момент. */
  position: number;
  duration: number;
}

export interface Capabilities {
  control: boolean;
  seek: boolean;
  skip: boolean;
}

/** Джерело відтворення: Spotify, власні файли або годинник без звуку. */
export interface Source {
  readonly name: 'spotify' | 'local' | 'manual';
  track: Track | null;
  state(): PlaybackState;
  caps(): Capabilities;
  play(): void | Promise<void>;
  pause(): void | Promise<void>;
  seek(seconds: number): void | Promise<void>;
  next(): void | Promise<void>;
  previous(): void | Promise<void>;
  /** Викликається, коли джерело стає активним або перестає ним бути. */
  activate(): void;
  deactivate(): void;
}

export type SourceEvent = 'track' | 'state' | 'caps';
