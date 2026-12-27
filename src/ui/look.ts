import type { Settings } from '../core/settings';
import { FONTS, loadOwnFont } from './font';

/** Переносить налаштування вигляду в CSS: однаково для телефона й телевізора. */
export function paintLook(player: HTMLElement, s: Settings): void {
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
  const p = player.dataset;
  p.side = s.side;
  p.shape = s.shape;
  p.meta = s.metaAlign;
  p.btns = s.btnAlign;
  p.v = s.vAlign;
  p.ctl = s.ctl;
  p.btn = s.btnStyle;
  const has = player.classList;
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
