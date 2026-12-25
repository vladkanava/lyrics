import { settings } from '../core/settings';

/**
 * Живе тло: обкладинку заздалегідь розмиваємо в маленьку текстуру, а шейдер
 * повільно обертає кілька її шарів. Малюємо в низькій роздільності й не
 * частіше ніж 30 разів на секунду: у розмитих плямах різниці не видно,
 * зате телефон не гріється.
 */

const TEX = 128;
const MAX_SIDE = 420;
const FRAME_MS = 1000 / 31;
const FADE_MS = 1800;

const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAG = `precision highp float;
uniform sampler2D a,b;uniform vec2 res;uniform float t,k,bright,kind,sat,zoom,vig;uniform vec3 flat_,flat2;uniform vec2 dir;uniform float safe;
mat2 rot(float x){float c=cos(x),s=sin(x);return mat2(c,-s,s,c);}
// Уся обкладинка обертається навколо центру.
vec3 disc(sampler2D s,vec2 p){
  vec3 c=texture2D(s,rot(t*.5)*p*.68+.5).rgb;
  return mix(c,texture2D(s,rot(-t*.32+2.)*p*.5+.5).rgb,.35);
}
vec3 scene(sampler2D s,vec2 p,float seed){
  if(kind>.5)return disc(s,p);
  p+=.07*vec2(sin(p.y*3.1+t*.9+seed),cos(p.x*2.7-t*.8));
  vec3 c=texture2D(s,rot(t*.23)*p*.62+.5).rgb;
  vec2 q=p-rot(-t*.17)*vec2(.42,.16);
  c=mix(c,texture2D(s,rot(-t*.41+1.3)*q*.78+.5).rgb,.88*smoothstep(.62,.08,length(q)));
  vec2 r=p-rot(t*.29+2.4)*vec2(.36,-.2);
  c=mix(c,texture2D(s,rot(t*.53+3.9)*r*.95+.5).rgb,.8*smoothstep(.46,.05,length(r)));
  return c;
}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 q=(gl_FragCoord.xy-.5*res)/max(res.x,res.y);
  vec2 p=q/zoom;
  vec3 c;
  if(kind>2.5){
    // Градієнт: проєкція на напрямок, розтягнута так, щоб краї екрана були чистими кольорами.
    vec2 h=.5*res/max(res.x,res.y);
    c=mix(flat_,flat2,smoothstep(0.,1.,.5+.5*dot(q,dir)/dot(h,abs(dir))));
  }else if(kind>1.5)c=flat_;
  else{
    c=scene(a,p,0.);
    if(k<1.)c=mix(scene(b,p,2.),c,smoothstep(0.,1.,k));
  }
  float l=dot(c,vec3(.299,.587,.114));
  c=max(vec3(0.),mix(vec3(l),c,1.35*sat))*bright*1.15;
  l=dot(c,vec3(.299,.587,.114));
  c/=1.+l*l*1.7*(1.-bright*.45);
  // Найсвітліше притишуємо, щоб білий текст читався і на білій обкладинці.
  l=dot(c,vec3(.299,.587,.114));
  float cap=mix(.2,.4,bright),knee=cap*.6;
  if(safe>.5&&l>knee)c*=(knee+(cap-knee)*(1.-exp(-(l-knee)/(cap-knee))))/l;
  c*=max(0.,1.-.7*vig*dot(q,q));
  c+=(hash(gl_FragCoord.xy)-.5)/170.*step(.001,l);
  gl_FragColor=vec4(c,1.);
}`;

type Rgb = [number, number, number];
type Cooked = { pixels: Uint8ClampedArray; average: Rgb };

export class Background {
  private gl: WebGLRenderingContext | null = null;
  private uni: Record<string, WebGLUniformLocation | null> = {};
  private tex: WebGLTexture[] = [];
  private front = 0;
  private raw: ImageData;
  private time = 40 + Math.random() * 60;
  private speed = 1;
  private last = 0;
  private fadeFrom = -1e9;
  private raf = 0;
  private request = 0;
  private reduce = matchMedia('(prefers-reduced-motion: reduce)');
  playing = true;
  private average: Rgb = [60, 70, 80];
  /** Два головні кольори обкладинки для градієнта. */
  private pair: [Rgb, Rgb] = [[60, 70, 80], [20, 24, 30]];

  constructor(private canvas: HTMLCanvasElement) {
    this.raw = paintSeed('Співник');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.gl = null;
    });
    canvas.addEventListener('webglcontextrestored', () => this.init());
    this.init();
    new ResizeObserver(() => this.resize()).observe(canvas);
    document.addEventListener('visibilitychange', () => this.wake());
    this.reduce.addEventListener('change', () => this.wake());
    settings.on((_, key) => {
      if (key === 'bgBlur' || key === null) this.upload(false);
      if (key === 'bgStyle' || key === 'bgOwn' || key === 'bgOwn2' || key === 'bgGrad') this.tone();
      this.wake();
    });
  }

  /** Плавно переходить до кольорів нової обкладинки. */
  async show(cover: string | null, seed: string): Promise<void> {
    const id = ++this.request;
    let next: ImageData | null = null;
    if (cover) next = await loadCover(cover).catch(() => null);
    if (id !== this.request) return;
    this.raw = next ?? paintSeed(seed);
    this.upload(true);
    this.wake();
  }

  private resting = false;

  /** Не малює, поки тло повністю закрите. */
  rest(on: boolean): void {
    this.resting = on;
    if (!on) this.wake();
  }

  wake(): void {
    if (!this.raf && !this.resting && document.visibilityState === 'visible') this.raf = requestAnimationFrame(this.frame);
  }

  private still(): boolean {
    return this.reduce.matches || settings.value.calm || !settings.value.bgMove || settings.value.bgSpeed === 0 || !['flow', 'spin'].includes(settings.value.bgStyle);
  }

  private init(): void {
    const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
    if (!gl) return;
    const prog = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('Тло без WebGL:', gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    for (const u of ['a', 'b', 'res', 't', 'k', 'bright', 'kind', 'sat', 'zoom', 'vig', 'flat_', 'flat2', 'dir', 'safe']) this.uni[u] = gl.getUniformLocation(prog, u);
    this.tex = [0, 1].map(() => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([20, 20, 22, 255]));
      return t;
    });
    this.gl = gl;
    this.resize();
    this.upload(false);
    this.wake();
  }

  private upload(fade: boolean): void {
    const { pixels, average } = cook(this.raw, settings.value.bgBlur);
    this.average = average;
    this.pair = twoColors(this.raw);
    this.tone();
    const gl = this.gl;
    if (!gl) return;
    if (fade) {
      this.front = 1 - this.front;
      this.fadeFrom = performance.now();
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.front]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TEX, TEX, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(pixels.buffer));
  }

  /** Колір сторінки під тлом і світлий відтінок обкладинки. */
  private tone(): void {
    const [from, to] = this.ends();
    const base = settings.value.bgStyle === 'grad' ? (from.map((v, i) => (v + to[i]) / 2) as Rgb) : flat() ?? this.average;
    const st = document.documentElement.style;
    st.setProperty('--tone', `rgb(${base.map((v) => Math.round(v * 0.42)).join(' ')})`);
    st.setProperty('--accent', accent(this.average));
    const css = (c: Rgb) => `rgb(${c.map(Math.round).join(' ')})`;
    st.setProperty('--grad-a', css(this.pair[0]));
    st.setProperty('--grad-b', css(this.pair[1]));
  }

  /** Кольори початку й кінця градієнта. */
  private ends(): [Rgb, Rgb] {
    const { bgGrad, bgOwn, bgOwn2 } = settings.value;
    return bgGrad === 'own' ? [hex(bgOwn), hex(bgOwn2)] : this.pair;
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: hgt } = this.canvas;
    if (!w || !hgt) return;
    const k = Math.min(1, MAX_SIDE / Math.max(w, hgt));
    this.canvas.width = Math.max(2, Math.round(w * k));
    this.canvas.height = Math.max(2, Math.round(hgt * k));
    this.draw(performance.now());
    this.wake();
  }

  private frame = (now: number) => {
    this.raf = 0;
    if (document.visibilityState !== 'visible' || this.resting || !this.gl) {
      this.last = 0;
      return;
    }
    const fading = now - this.fadeFrom < FADE_MS + 60;
    const still = this.still();
    if (!this.last || now - this.last >= FRAME_MS - 4) {
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
      this.last = now;
      // На паузі тло не завмирає, а лише сповільнюється.
      this.speed += ((this.playing ? 1 : 0.3) - this.speed) * Math.min(1, dt * 1.5);
      if (!still) this.time += dt * settings.value.bgSpeed * this.speed * 0.42;
      this.draw(now);
    }
    if (!still || fading) this.raf = requestAnimationFrame(this.frame);
    else this.last = 0;
  };

  private draw(now: number): void {
    const gl = this.gl;
    if (!gl) return;
    const { width, height } = this.canvas;
    gl.viewport(0, 0, width, height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[this.front]);
    gl.uniform1i(this.uni.a, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[1 - this.front]);
    gl.uniform1i(this.uni.b, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(this.uni.res, width, height);
    gl.uniform1f(this.uni.t, this.time);
    gl.uniform1f(this.uni.k, Math.min(1, (now - this.fadeFrom) / FADE_MS));
    const s = settings.value;
    const grad = s.bgStyle === 'grad';
    const [from, to] = this.ends();
    const solid = grad ? from : flat() ?? (s.bgStyle === 'color' ? this.average : null);
    const turn = (s.bgAngle * Math.PI) / 180;
    gl.uniform1f(this.uni.bright, s.bgBrightness);
    gl.uniform1f(this.uni.kind, grad ? 3 : solid ? 2 : s.bgStyle === 'spin' ? 1 : 0);
    gl.uniform1f(this.uni.sat, s.bgColors);
    gl.uniform1f(this.uni.zoom, s.bgZoom);
    gl.uniform1f(this.uni.vig, s.bgVignette);
    const [r, g, b] = solid ?? [0, 0, 0];
    gl.uniform3f(this.uni.flat_, r / 255, g / 255, b / 255);
    gl.uniform3f(this.uni.flat2, to[0] / 255, to[1] / 255, to[2] / 255);
    gl.uniform2f(this.uni.dir, Math.sin(turn), Math.cos(turn));
    gl.uniform1f(this.uni.safe, s.bgSafe ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

/** Сталий колір тла, якщо людина вибрала його замість обкладинки. */
function flat(): Rgb | null {
  const { bgStyle, bgOwn } = settings.value;
  if (bgStyle === 'black') return [0, 0, 0];
  if (bgStyle !== 'own') return null;
  return hex(bgOwn);
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as Rgb;

/** Найпоширеніший колір обкладинки й той, що найбільше від нього відрізняється. */
function twoColors(src: ImageData): [Rgb, Rgb] {
  const bins = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < src.data.length; i += 16) {
    const [r, g, b] = [src.data[i], src.data[i + 1], src.data[i + 2]];
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const bin = bins.get(k) ?? [0, 0, 0, 0];
    bin[0] += r; bin[1] += g; bin[2] += b; bin[3]++;
    bins.set(k, bin);
  }
  const list = [...bins.values()].map(([r, g, b, n]) => ({ c: [r / n, g / n, b / n] as Rgb, n }));
  const main = list.reduce((a, b) => (b.n > a.n ? b : a));
  const far = (c: Rgb) => Math.hypot(...c.map((v, i) => v - main.c[i]));
  const other = list.reduce((a, b) => (Math.sqrt(b.n) * far(b.c) > Math.sqrt(a.n) * far(a.c) ? b : a));
  // Однотонна обкладинка: другий колір — темніший відтінок того самого.
  return [main.c, far(other.c) > 40 ? other.c : (main.c.map((v) => v * 0.35) as Rgb)];
}

function canvas2d(): CanvasRenderingContext2D {
  const c = document.createElement('canvas');
  c.width = c.height = TEX;
  return c.getContext('2d', { willReadFrequently: true })!;
}

async function loadCover(url: string): Promise<ImageData> {
  const img = new Image();
  if (!url.startsWith('blob:') && !url.startsWith('data:')) img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const ctx = canvas2d();
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, TEX, TEX);
  return ctx.getImageData(0, 0, TEX, TEX);
}

/** Для пісень без обкладинки: теплі плями, сталі для кожної назви. */
const PALETTES = [
  ['#0b3a4a', '#ff6a45', '#0f8f9c', '#ffb14a', '#123f7a'],
  ['#3a1038', '#ff5a5f', '#8a1f5c', '#ffa23f', '#2b2a6b'],
  ['#0c3b2f', '#15a37f', '#d7c13c', '#0a6b7d', '#e8663a'],
  ['#14224f', '#3d6bdc', '#f0567a', '#1f9ab5', '#57237a'],
];

export function seedOf(text: string): number {
  let x = 2166136261;
  for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
  return x >>> 0;
}

export function paintSeed(text: string): ImageData {
  let s = seedOf(text) || 1;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const pal = PALETTES[seedOf(text) % PALETTES.length];
  const ctx = canvas2d();
  ctx.fillStyle = pal[0];
  ctx.fillRect(0, 0, TEX, TEX);
  for (let i = 0; i < 9; i++) {
    const x = rnd() * TEX;
    const y = rnd() * TEX;
    const r = TEX * (0.22 + rnd() * 0.3);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const c = pal[1 + (i % (pal.length - 1))];
    g.addColorStop(0, c);
    g.addColorStop(1, `${c}00`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, TEX, TEX);
  }
  return ctx.getImageData(0, 0, TEX, TEX);
}

/** Потрійне коробкове розмиття ≈ гаусове; краї віддзеркалені, як і в шейдері. */
function cook(src: ImageData, amount: number): Cooked {
  let from = Float32Array.from(src.data);
  let to = new Float32Array(from.length);
  const radius = Math.round(2 + amount * 20);
  const mirror = (i: number) => (i < 0 ? -i - 1 : i >= TEX ? 2 * TEX - 1 - i : i);
  for (let pass = 0; pass < 6; pass++) {
    const step = pass % 2 ? TEX * 4 : 4;
    const line = pass % 2 ? 4 : TEX * 4;
    for (let l = 0; l < TEX; l++) {
      for (let ch = 0; ch < 3; ch++) {
        const at = (i: number) => from[l * line + mirror(i) * step + ch];
        let sum = 0;
        for (let i = -radius; i <= radius; i++) sum += at(i);
        for (let i = 0; i < TEX; i++) {
          to[l * line + i * step + ch] = sum / (2 * radius + 1);
          sum += at(i + radius + 1) - at(i - radius);
        }
      }
    }
    [from, to] = [to, from];
  }
  const pixels = new Uint8ClampedArray(from.length);
  const total = [0, 0, 0];
  for (let i = 0; i < from.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      pixels[i + c] = from[i + c];
      total[c] += from[i + c];
    }
    pixels[i + 3] = 255;
  }
  return { pixels, average: total.map((v) => v / (TEX * TEX)) as Rgb };
}

/** Світлий відтінок обкладинки для повзунків і виділень. */
function accent([r, g, b]: Rgb): string {
  const max = Math.max(r, g, b, 1);
  const lift = (v: number) => Math.round(255 * (0.42 + 0.58 * (v / max)));
  return `rgb(${lift(r)} ${lift(g)} ${lift(b)})`;
}
