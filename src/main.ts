import './styles/app.css';
import { App } from './app';
import { PREVIEW } from './core/settings';
import { handleReturn } from './sources/spotify-auth';
import { showReturnLink } from './ui/dialogs';
import { toast } from './ui/panels';

const app = new App();
void handleReturn().then((r) => {
  if (r.kind === 'ok') {
    toast('Spotify підключено.');
    app.spotify.start();
  }
  else if (r.kind === 'error') toast(r.message, 7000);
  else if (r.kind === 'elsewhere') showReturnLink(r.link);
});

if ('serviceWorker' in navigator && import.meta.env.PROD && !PREVIEW) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch((e) => console.warn('Офлайн-режим недоступний', e));
  });
}
// На iPhone клавіатура накриває низ сторінки: піднімаємо панель над нею.
const vv = window.visualViewport;
const fitKeyboard = () => {
  const hidden = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
  document.documentElement.style.setProperty('--kb', `${hidden > 80 ? hidden : 0}px`);
};
vv?.addEventListener('resize', fitKeyboard);
vv?.addEventListener('scroll', fitKeyboard);

// Просимо браузер не чистити збережені тексти, коли бракує місця.
void navigator.storage?.persist?.().catch(() => {});
