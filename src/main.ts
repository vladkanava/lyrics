import './styles/app.css';
import { App } from './app';
import { handleReturn } from './sources/spotify-auth';
import { showReturnLink } from './ui/dialogs';
import { toast } from './ui/panels';

const returned = handleReturn();
void returned.then((r) => {
  const app = new App();
  if (r.kind === 'ok') toast('Spotify підключено.');
  else if (r.kind === 'error') toast(r.message, 7000);
  else if (r.kind === 'elsewhere') showReturnLink(r.link);
  void app;
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch((e) => console.warn('Офлайн-режим недоступний', e));
  });
}
// Просимо браузер не чистити збережені тексти, коли бракує місця.
void navigator.storage?.persist?.();
