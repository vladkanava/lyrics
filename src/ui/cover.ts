import type { Track } from '../types';
import { paintSeed } from './background';
import { h } from './dom';

/** Обкладинка або, якщо її нема, власний візерунок із кольорів пісні. */
export function coverArt(t: Pick<Track, 'cover' | 'title' | 'artists' | 'album'>): HTMLElement {
  if (!t.cover) return drawn(t);
  const img = h('img', { src: t.cover, alt: t.album ? `Обкладинка «${t.album}»` : '', draggable: false, decoding: 'async' });
  img.addEventListener('error', () => img.replaceWith(drawn(t)));
  return img;
}

function drawn(t: Pick<Track, 'title' | 'artists'>): HTMLCanvasElement {
  const data = paintSeed(`${t.artists[0] ?? ''}${t.title}`);
  const c = h('canvas', { width: data.width, height: data.height, 'aria-hidden': 'true' });
  c.getContext('2d')!.putImageData(data, 0, 0);
  return c;
}
