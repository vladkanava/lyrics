/**
 * Перевірка в справжньому WebKit (WebKitGTK) через WebKitWebDriver.
 * Потрібні пакети webkit2gtk-driver і xvfb та зібраний dist:
 *   npm run build && xvfb-run -s '-screen 0 2000x1200x24' node tests/webkit/run.mjs
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { audit } from '../e2e/audit.mjs';
import { FakeSpotify, lrclib, SONGS } from '../e2e/mocks.mjs';

const PORT = 4199;
const DRIVER = 4201;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
let spotify = new FakeSpotify();
const local = (s) => (!s.album ? s : { ...s, album: { ...s.album, images: s.album.images.map((i) => ({ ...i, url: i.url.replace('https://i.scdn.co/image', `http://127.0.0.1:${PORT}/img`) })) } });
const songs = Object.fromEntries(Object.entries(SONGS).map(([k, v]) => [k, local(v)]));

// Запити до Spotify і LRCLIB зі сторінки перенаправляємо на цей сервер.
const PATCH = `<script>{window.__changes=[];window.__frames=[];const t=n=>{__frames.push(n);if(__frames.length>200)__frames.shift();requestAnimationFrame(t)};requestAnimationFrame(t);
new MutationObserver(m=>m.forEach(x=>x.target.classList?.contains('on')&&__changes.push([Date.now(),x.target.textContent]))).observe(document,{subtree:true,attributes:true,attributeFilter:['class']});const f=window.fetch.bind(window);window.fetch=(u,o={})=>{const s=String(u instanceof Request?u.url:u);
if(/^https:\\/\\/(api\\.spotify|accounts\\.spotify|lrclib)/.test(s))return f('/mock?m='+(o.method||'GET')+'&u='+encodeURIComponent(s),{signal:o.signal});return f(u,o)}}</script>`;

const log = [];
const t0 = Date.now();
const server = createServer((req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  if (process.env.LOG && req.headers['sec-fetch-dest'] !== 'image' && !u.pathname.startsWith('/mock')) log.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${u.pathname} ${req.headers['sec-fetch-dest'] ?? ''}`);
  const send = (status, body, type = 'application/json', headers = {}) => {
    res.writeHead(status, { 'content-type': type, 'access-control-allow-origin': '*', 'cache-control': 'no-store', ...headers });
    res.end(body);
  };
  if (u.pathname === '/frame') return send(200, `<body style="margin:0"><iframe src="/lyrics/" style="border:0;width:${Number(u.searchParams.get('w'))}px;height:${Number(u.searchParams.get('h'))}px"></iframe>`, 'text/html');
  if (u.pathname === '/mock') {
    const target = u.searchParams.get('u');
    const r = target.includes('lrclib') ? lrclib(target) : target.includes('accounts') ? { status: 200, json: { access_token: 'x', refresh_token: 'y', expires_in: 3600 } } : spotify.handle(u.searchParams.get('m'), target);
    return send(r.status, r.status === 204 ? undefined : JSON.stringify(r.json), 'application/json', r.headers);
  }
  if (u.pathname.startsWith('/img/')) {
    const n = u.pathname.slice(5);
    return send(200, readFileSync(`tests/fixtures/${n.startsWith('cover') ? n : 'cover-a'}.jpg`), 'image/jpeg');
  }
  let file = u.pathname.replace(/^\/lyrics\//, '') || 'index.html';
  file = join('dist', file);
  if (!existsSync(file)) return send(404, 'нема', 'text/plain');
  let body = readFileSync(file);
  if (file.endsWith('index.html')) body = body.toString().replace('<head>', `<head>${PATCH}`);
  send(200, body, TYPES[extname(file)] ?? 'application/octet-stream');
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const driver = spawn('WebKitWebDriver', [`--port=${DRIVER}`], { stdio: 'ignore', env: { ...process.env, WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS: '1', LIBGL_ALWAYS_SOFTWARE: '1' } });
await new Promise((r) => setTimeout(r, 1200));
const wd = async (method, path, body) => {
  const r = await fetch(`http://127.0.0.1:${DRIVER}${path}`, { method, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json();
  if (j.value?.error) throw new Error(`${j.value.error}: ${j.value.message}`);
  return j.value;
};
const session = await wd('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } });
const S = `/session/${session.sessionId}`;
const js = (script, ...args) => wd('POST', `${S}/execute/sync`, { script, args });
/** Вікно WebKitGTK не буває вужчим за 447 px, тому вузькі екрани відкриваємо у рамці потрібного розміру. */
let frame = null;
const go = async (url = `http://127.0.0.1:${PORT}/lyrics/`) => {
  await wd('POST', `${S}/url`, { url: frame ? `http://127.0.0.1:${PORT}/frame?w=${frame[0]}&h=${frame[1]}` : url });
  if (frame) await wd('POST', `${S}/frame`, { id: 0 });
};
const size = async (w, h) => {
  await wd('POST', `${S}/frame`, { id: null });
  await wd('POST', `${S}/window/rect`, { x: 0, y: 0, width: w, height: h });
  const [iw, ih] = await js('return [innerWidth, innerHeight]');
  await wd('POST', `${S}/window/rect`, { x: 0, y: 0, width: w + (w - iw), height: h + (h - ih) });
  await sleep(300);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('shots', { recursive: true });
const shot = async (n) => writeFileSync(`shots/wk-${n}.png`, Buffer.from(await wd('GET', `${S}/screenshot`), 'base64'));
const on = () => js("return document.querySelector('.row.on')?.textContent ?? null");
const until = async (what, fn, ms = 9000) => {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(60);
  }
  throw new Error(`Не дочекалися: ${what}; востаннє ${JSON.stringify(await on())}`);
};
const signIn = (settings) =>
  js("localStorage.setItem('spivnyk.spotify.client','0'.repeat(32));localStorage.setItem('spivnyk.spotify.tokens',JSON.stringify({access:'a',refresh:'b',expires:Date.now()+36e5}));localStorage.setItem('spivnyk.settings',JSON.stringify(arguments[0]));window.__e=[];", settings);

let failed = 0;
const test = async (name, fn) => {
  if (process.argv[2] && !new RegExp(process.argv[2]).test(name)) return;
  try {
    await fn();
    console.log('✓', name);
  } catch (e) {
    failed++;
    console.log('✗', name, '—', e.message);
  }
};
const ok = (v, text) => {
  if (!v) throw new Error(text);
};

const start = async (settings, song = songs.first, position = 22.5) => {
  spotify = new FakeSpotify();
  spotify.queue = [songs.second];
  spotify.set({ song, position });
  await go();
  await signIn(settings);
  await go();
};

try {
  console.log(await js('return navigator.userAgent'));
  await size(1280, 800);
  await go();

  await test('рядки вчасно, перемотка, пауза, зміна пісні', async () => {
    await start({ mode: 'cover' });
    await until('рядок 20 с', async () => (await on()) === 'Ми малюємо море на стінах');
    await until('рядок 24 с', async () => (await on()) === 'І воно починає шуміти');
    // Час зміни рядка записує сама сторінка: WebDriver тут повільний.
    const at = await js("return window.__changes.find(c=>c[1]==='І воно починає шуміти')[0]");
    const late = spotify.position + (at - spotify.at) / 1000 - 24;
    const fps = await js("return window.__frames.length/(window.__frames.at(-1)-window.__frames[0])*1000");
    console.log(`  похибка ${(late * 1000).toFixed(0)} мс, кадрів за секунду: ${fps?.toFixed(0) ?? 'не виміряно'}`);
    ok(Math.abs(late) < 0.4, `похибка ${late.toFixed(2)} с`);
    spotify.set({ position: 40.3 });
    await until('перемотка', async () => (await on()) === 'Він приходить завжди без стуку', 5000);
    spotify.set({ playing: false });
    await until('пауза', () => js("return document.querySelector('#app').classList.contains('paused')"), 5000);
    spotify.set({ playing: true, song: songs.second, position: 0.5 });
    await until('друга пісня', async () => (await on()) === 'Друга пісня починається одразу', 6000);
  });
  await test('дотик по рядку перемотує', async () => {
    await start({ mode: 'text' });
    await until('рядок', on);
    const [x, y] = await js("const r=[...document.querySelectorAll('.row')].find(e=>e.textContent.startsWith('Хай сусіди')).getBoundingClientRect();return [r.left+60,r.top+r.height/2]");
    await wd('POST', `${S}/actions`, { actions: [{ type: 'pointer', id: 'm', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerMove', duration: 0, x: Math.round(x), y: Math.round(y) }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }] });
    await until('перемотка', async () => (await on()) === 'Хай сусіди шукають причину', 2500);
    ok(spotify.log.some((l) => l.includes('seek')), 'нема запиту seek');
  });
  for (const [n, w, hgt] of [['v', 440, 956], ['h', 956, 440], ['d', 1920, 1080]]) {
    for (const mode of ['cover', 'text']) {
      await test(`вигляд ${n} ${mode}`, async () => {
        await size(w, hgt);
        await start({ mode });
        await until('рядок', on);
        await sleep(1600);
        await shot(`${mode}-${n}`);
        const r = await js("const b=s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]};return {w:innerWidth,h:innerHeight,on:b('.row.on'),cover:b('.cover'),tr:b('.transport')}");
        ok(r.tr[3] <= r.h + 1, 'керування поза екраном');
        ok(r.on[0] >= 0 && r.on[2] <= r.w + 1, 'рядок поза екраном');
        if (mode === 'cover') ok(w > hgt ? r.on[0] > r.cover[2] : r.on[1] > r.cover[3], 'текст накриває обкладинку');
      });
    }
  }
  // Та сама перевірка верстки, що й у Chromium, але в WebKit.
  for (const [w, hgt] of [[320, 568], [568, 320], [375, 667], [667, 375], [393, 852], [852, 393], [440, 956], [956, 440], [820, 1180], [1180, 820], [1440, 900]]) {
    await test(`верстка ${w}×${hgt}`, async () => {
      frame = w < 450 ? [w, hgt] : null;
      await size(Math.max(w, 460), hgt);
      const bad = [];
      for (const look of [{ mode: 'cover' }, { mode: 'text' }, { mode: 'cover', size: 2.5 }, { mode: 'text', size: 2.5, ctl: 'top', btnStyle: 'solid' }, { mode: 'cover', ctl: 'top', size: 0.5 }]) {
        await start({ hideAfter: 0, ...look }, songs.long, 5);
        await until('рядок', on);
        await sleep(900);
        const real = await js('return [innerWidth, innerHeight]');
        ok(real[0] === w && real[1] === hgt, `розмір ${real.join('×')}`);
        bad.push(...(await js(`return (${audit})()`)).map((x) => `${JSON.stringify(look)} ${x}`));
        if (!look.size) await shot(`long-${look.mode}-${w}x${hgt}`);
      }
      ok(!bad.length, `\n    ${bad.join('\n    ')}`);
    });
  }
  frame = null;
  await wd('POST', `${S}/frame`, { id: null });
  await size(440, 956);
  await test('вкладки налаштувань і пресети', async () => {
    await start({ mode: 'text', hideAfter: 0 });
    await until('рядок', on);
    await js("document.querySelector('.tools [aria-label=\"Налаштування\"]').click()");
    await sleep(900);
    const bad = [];
    const n = await js("return document.querySelectorAll('.tabs button').length");
    for (let i = 0; i < n; i++) {
      await js("document.querySelectorAll('.tabs button')[arguments[0]].click()", i);
      await sleep(400);
      bad.push(...(await js(`return (${audit})()`)).map((x) => `вкладка ${i}: ${x}`));
      if (i === 3) await shot('tab-back');
    }
    await js("document.querySelectorAll('.tabs button')[0].click()");
    for (const name of ['Захід', 'Плакат', 'Галерея']) {
      await js("[...document.querySelectorAll('.tile')].find(t=>t.textContent.includes(arguments[0])).click()", name);
      await sleep(1300);
      await shot(`preset-${name === 'Захід' ? 1 : name === 'Плакат' ? 2 : 3}`);
      ok(await js("return [...document.querySelectorAll('.tile')].find(t=>t.textContent.includes(arguments[0])).getAttribute('aria-pressed')==='true'", name), `пресет ${name} не позначено`);
    }
    ok(!bad.length, `\n    ${bad.join('\n    ')}`);
  });
  await test('фон: кожен вид і повзунок міняють картинку', async () => {
    // Знімок зменшуємо до 8×8 у самій сторінці й порівнюємо кольори.
    const look = async () => {
      const png = await wd('GET', `${S}/screenshot`);
      return wd('POST', `${S}/execute/async`, { script: `const [b,done]=arguments;const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=c.height=8;const x=c.getContext('2d');x.drawImage(i,0,0,8,8);done([...x.getImageData(0,0,8,8).data])};i.src='data:image/png;base64,'+b`, args: [png] });
    };
    const apart = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
    await start({ mode: 'text', hideAfter: 0, bgMove: false, bgStyle: 'flow' });
    await until('рядок', on);
    await js("document.querySelector('.tools [aria-label=\"Налаштування\"]').click()");
    await sleep(700);
    await js("document.querySelectorAll('.tabs button')[3].click();const s=document.createElement('style');s.textContent='#app,dialog{opacity:0!important;transition:none!important}';document.head.append(s)");
    await sleep(2300);
    let was = await look();
    ok(apart(was, await look()) < 3, 'фон рухається, хоча обертання вимкнено');
    const step = async (name, script, ...args) => {
      await js(script, ...args);
      await sleep(400);
      const now = await look();
      ok(apart(was, now) > 7, `${name}: нічого не змінилося`);
      was = now;
    };
    const radio = "[...document.querySelectorAll('.sheet [role=radio]')].find(b=>b.textContent===arguments[0]).click()";
    const range = "const i=document.querySelector(`.sheet input[aria-label=\"${arguments[0]}\"]`);i.value=arguments[1];i.dispatchEvent(new Event('input'))";
    await step('обкладинка', radio, 'Обкладинка');
    await step('масштаб', range, 'Масштаб', '2.5');
    for (const n of ['Градієнт', 'Один колір', 'Свій колір']) await step(n, radio, n);
    await step('перший колір', range, 'Перший колір', '#ffee00');
    await step('яскравість', range, 'Яскравість', '0.2');
    await step('чорний', radio, 'Чорний');
    await step('плями', radio, 'Плями');
    await step('насиченість', range, 'Насиченість', '0');
  });
  await test('текст без часу', async () => {
    await start({ mode: 'text' }, songs.plain);
    await until('текст', () => js("return document.querySelectorAll('.plain').length>10"));
    await sleep(900);
    await shot('plain-v');
    ok((await js("const l=document.querySelector('.lyrics');l.scrollTop=300;return l.scrollTop")) > 200, 'не гортається');
  });
  await test('крапки в паузі', async () => {
    await start({ mode: 'text' }, songs.first, 14.5);
    await until('крапки', () => js("return document.querySelectorAll('.gap.on i').length===3"));
    await sleep(700);
    await shot('dots-v');
    const f = await js("return [...document.querySelectorAll('.gap.on i')].map(d=>+d.style.getPropertyValue('--f'))");
    ok(f[0] > f[2], `заповнення ${f}`);
  });
  await test('порожній стан', async () => {
    await start({ mode: 'text' }, songs.none);
    await until('порожньо', () => js("return document.body.textContent.includes('Тексту поки немає')"));
    await sleep(800);
    await shot('none-v');
  });
  await test('панель налаштувань', async () => {
    await start({ mode: 'text' });
    await until('рядок', on);
    await js("document.querySelector('.tools [aria-label=\"Налаштування\"]').click()");
    await sleep(1100);
    await shot('settings-v');
  });
  await test('service worker і офлайн зі збереженим текстом', async () => {
    await start({ mode: 'text' });
    await until('рядок', on);
    await js("navigator.serviceWorker.getRegistrations().then(r=>window.__sw=r.map(x=>[x.scope,x.installing?.state,x.waiting?.state,x.active?.state]).concat([[document.readyState]]))");
    await sleep(500);
    console.log('  SW:', JSON.stringify(await js('return window.__sw')));
    if (process.env.LOG) console.log(log.join('\n'));
    await until('service worker', () => js("return navigator.serviceWorker.controller!==null||(navigator.serviceWorker.ready.then(()=>{}),false)"), 45000);
    await js("const q=indexedDB.open('spivnyk');q.onsuccess=()=>{const s=q.result.transaction('own','readwrite').objectStore('own');s.put({key:'h|oflain',title:'Офлайн',artist:'Х',album:'',duration:0,source:'own',synced:'[00:00.00]Працює без мережі',plain:'',instrumental:false,savedAt:1})}");
    await sleep(500);
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await go();
    await until('головна', () => js("return document.body.textContent.includes('Тексти')"));
    await js("[...document.querySelectorAll('.poster button')].find(c=>c.textContent.includes('Тексти')).click()");
    await until('бібліотека', () => js("return !!document.querySelector('.result')"));
    await js("document.querySelector('.result').click()");
    await sleep(800);
    await shot('offline');
    await until('текст офлайн', async () => (await on()) === 'Працює без мережі');
  });
} finally {
  await wd('DELETE', S).catch(() => {});
  driver.kill();
  server.close();
}
console.log(failed ? `Не пройшло: ${failed}` : 'Усе пройшло');
process.exit(failed ? 1 : 0);
