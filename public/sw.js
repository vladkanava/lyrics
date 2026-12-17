/* Офлайн-робота «Співника». VERSION і FILES підставляє збірка (vite.config.ts). */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const SHELL = `shell-${VERSION}`;
const COVERS = 'covers';
const MAX_COVERS = 80;
const root = new URL('./', self.location.href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      const queue = [...FILES];
      const worker = async () => {
        for (let f = queue.shift(); f; f = queue.shift()) await save(shell, new URL(f, root));
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      await self.skipWaiting();
    })(),
  );
});

/** WebKit інколи губить запит, якщо сторінку саме перезавантажили: не чекаємо вічно, а пробуємо знову. */
async function save(shell, url) {
  for (let attempt = 1; ; attempt++) {
    const ctl = new AbortController();
    let timer;
    try {
      const lost = new Promise((_, no) => (timer = setTimeout(() => (ctl.abort(), no(new Error('timeout'))), attempt * 5000)));
      const res = await Promise.race([fetch(url, { cache: 'reload', signal: ctl.signal }), lost]);
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      await Promise.race([shell.put(url, res), lost]);
      return;
    } catch (e) {
      if (attempt >= 4) throw e;
    } finally {
      clearTimeout(timer);
    }
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Попередню версію лишаємо: відкрита вкладка ще може просити її файли.
      const shells = (await caches.keys()).filter((k) => k.startsWith('shell-') && k !== SHELL).sort();
      await Promise.all(shells.slice(0, -1).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && url.href.startsWith(root.href)) return event.respondWith(page(request));
  if (url.href.startsWith(root.href)) return event.respondWith(asset(request));
  if (url.hostname.endsWith('.scdn.co') && request.destination === 'image') return event.respondWith(cover(request));
});

/** Сторінка: свіжа з мережі, а якщо мережа мовчить три секунди — збережена. */
async function page(request) {
  const shell = await caches.open(SHELL);
  const saved = () => shell.match(new URL('index.html', root));
  try {
    const res = await Promise.race([fetch(request), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 3000))]);
    return res.ok ? res : ((await saved()) ?? res);
  } catch {
    return (await saved()) ?? Response.error();
  }
}

async function asset(request) {
  return (await caches.match(request, { ignoreSearch: true, ignoreVary: true })) ?? fetch(request);
}

async function cover(request) {
  const store = await caches.open(COVERS);
  const hit = await store.match(request.url);
  if (hit) return hit;
  // Завжди з CORS, щоб та сама копія годилася і для картинки, і для тла.
  const res = await fetch(request.url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) {
    await store.put(request.url, res.clone());
    const keys = await store.keys();
    await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_COVERS)).map((k) => store.delete(k)));
  }
  return res;
}
