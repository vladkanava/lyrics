import './styles/app.css';
import { App } from './app';
import { PREVIEW } from './core/settings';
import { keepBackup, restore } from './ios/backup';
import { native } from './ios/native';
import { handleReturn } from './sources/spotify-auth';
import { showReturnLink } from './ui/dialogs';
import { toast } from './ui/panels';

const onTv = new URLSearchParams(location.search).has('tv');

if (onTv) void import('./tv/screen').then(({ TvScreen }) => Object.assign(window, { spivnykTv: new TvScreen() }));
else if (native) void startShell();
else void startPhone();

/** В iOS-застосунку спершу дивимося, чи не треба повернути дані з копії. */
async function startShell(): Promise<void> {
  try {
    const text = await native!.call('restore', {});
    if (text && (await restore(text))) return location.reload();
  } catch (e) {
    console.warn('Копію не прочитано', e);
  }
  void keepBackup();
  void startPhone();
}

async function startPhone(): Promise<void> {
  const app = new App();
  const r = await handleReturn();
  if (r.kind === 'ok') {
    toast('Spotify підключено.');
    app.spotify.start();
  } else if (r.kind === 'error') toast(r.message, 7000);
  else if (r.kind === 'elsewhere') showReturnLink(r.link);
}

if (!onTv && !native && 'serviceWorker' in navigator && import.meta.env.PROD && !PREVIEW) {
  // WebKit може назавжди застрягнути на «installing», якщо сторінку перезавантажили одразу
  // після реєстрації. Тому реєструємо трохи згодом, а застряглу реєстрацію починаємо спочатку.
  const sw = `${import.meta.env.BASE_URL}sw.js`;
  const register = async (last = false): Promise<void> => {
    const reg = await navigator.serviceWorker.register(sw, { updateViaCache: 'none' });
    const worker = reg.installing;
    if (!worker || last) return;
    setTimeout(() => {
      if (worker.state === 'installing' && !reg.active) void reg.unregister().then(() => register(true)).catch(() => {});
    }, 20_000);
  };
  window.addEventListener('load', () => setTimeout(() => register().catch((e) => console.warn('Офлайн-режим недоступний', e)), 1500));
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
