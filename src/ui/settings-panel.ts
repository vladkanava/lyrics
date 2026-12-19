import type { App } from '../app';
import { db } from '../core/db';
import {
  decodeStyle, defaults, encodeStyle, PRESETS, PREVIEW, RANGES, settings, type Font, type Key, type Settings, type Style,
} from '../core/settings';
import { isSignedIn } from '../sources/spotify-auth';
import { openSpotify } from './dialogs';
import { h, icon, iconButton, pickFiles } from './dom';
import { FONTS, hasRounded, loadOwnFont, saveOwnFont } from './font';
import { action, confirmInline, group, note, Panel, segments, slider, toast, toggle } from './panels';

type Tab = 'styles' | 'layout' | 'text' | 'lines' | 'back' | 'control' | 'more';
const TABS: [Tab, string][] = [
  ['styles', 'Стилі'], ['layout', 'Екран'], ['text', 'Текст'], ['lines', 'Рядки'], ['back', 'Тло'], ['control', 'Керування'], ['more', 'Інше'],
];
/** Що повертає до типового кнопка внизу вкладки. */
const OF_TAB: Partial<Record<Tab, Key[]>> = {
  layout: ['mode', 'side', 'stack', 'shape', 'coverSize', 'metaSize', 'metaAlign', 'btnAlign', 'vAlign', 'showCover', 'showMeta', 'showAlbum', 'showButtons', 'showProgress', 'margins', 'textWidth', 'anchor', 'hideAfter', 'keepButtons', 'keepProgress', 'keepMeta', 'keepTools'],
  text: ['align', 'font', 'size', 'weight', 'lineHeight', 'tracking', 'caps', 'color', 'colorOwn', 'glow', 'shadow'],
  lines: ['neighbors', 'hidePast', 'spacing', 'dim', 'blur', 'grow', 'dots', 'motion', 'lead'],
  back: ['bgStyle', 'bgOwn', 'bgSpeed', 'bgBlur', 'bgBrightness', 'bgColors', 'bgZoom', 'bgVignette'],
  control: ['buttons', 'glass', 'solid', 'calm', 'swipe', 'tapSeek', 'timeLeft', 'awake'],
};

type Numeric = keyof typeof RANGES;
type Flag = { [K in Key]: Settings[K] extends boolean ? K : never }[Key];
type Choice = { [K in Key]: string extends Settings[K] ? never : Settings[K] extends string ? K : never }[Key];

const percent = (v: number) => `${Math.round(v * 100)} %`;
let lastTab: Tab = 'styles';

export function openSettings(app: App): void {
  const p = new Panel('Налаштування');
  p.dialog.classList.add('tune');
  const turned = matchMedia('(orientation: landscape)');
  let checks: (() => void)[] = [];

  // ---------- цеглинки ----------

  const num = (key: Numeric, label: string, format: (v: number) => string = percent) => {
    const [min, max, step] = RANGES[key];
    return slider(label, { min, max, step, value: settings.value[key], format, input: (v) => settings.set(key, v) });
  };
  const flag = (key: Flag, label: string) => toggle(label, settings.value[key], (v) => settings.set(key, v));
  const choice = <K extends Choice>(key: K, label: string, options: [Settings[K] & string, string][]) =>
    segments(label, options, settings.value[key] as Settings[K] & string, (v) => settings.set(key, v));
  const color = (key: 'colorOwn' | 'bgOwn', label: string) => {
    const input = h('input', { type: 'color', value: settings.value[key], 'aria-label': label });
    input.addEventListener('input', () => settings.set(key, input.value));
    return h('label', { class: 'field color' }, h('span', {}, label), input);
  };
  /** Показує рядок, лише коли він на щось впливає. */
  const when = (test: (s: Settings) => boolean, el: HTMLElement) => {
    const check = () => (el.hidden = !test(settings.value));
    checks.push(check);
    check();
    return el;
  };
  const covered = (s: Settings) => s.mode === 'cover';

  // ---------- вкладки ----------

  const pages: Record<Tab, () => (Node | string)[]> = {
    styles: () => stylesPage(),
    layout: () => {
      const wide = turned.matches;
      return [
        group('',
          choice('mode', 'Режим', [['cover', 'Обкладинка + текст'], ['text', 'Лише текст']]),
          when(covered, choice('side', 'Де обкладинка', wide ? [['start', 'Ліворуч'], ['end', 'Праворуч']] : [['start', 'Зверху'], ['end', 'Знизу']])),
          when((s) => covered(s) && !wide, flag('stack', 'Велика обкладинка над назвою')),
          flag('split', 'Окремо для горизонтального'),
        ),
        when((s) => s.split, note(`Зараз змінюєш ${wide ? 'горизонтальне' : 'вертикальне'} положення. Поверни екран, щоб налаштувати друге. Спільними лишаються шрифт, кольори, тло й приховування.`)),
        group('Обкладинка й підписи',
          choice('shape', 'Форма обкладинки', [['square', 'Квадрат'], ['round', 'Заокруглена'], ['circle', 'Коло'], ['vinyl', 'Платівка']]),
          when(covered, num('coverSize', 'Розмір обкладинки')),
          when(covered, num('metaSize', 'Розмір назви')),
          when(covered, choice('metaAlign', 'Обкладинка й назва', [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']])),
          when((s) => covered(s) && s.showButtons, choice('btnAlign', 'Кнопки програвача', [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']])),
          when((s) => covered(s) && wide, choice('vAlign', 'Висота обкладинки на екрані', [['top', 'Вгорі'], ['center', 'По центру'], ['bottom', 'Внизу']])),
        ),
        group('Що показувати',
          flag('showCover', 'Обкладинка'),
          flag('showMeta', 'Назва й виконавець'),
          when((s) => covered(s) && s.showMeta, flag('showAlbum', 'Альбом')),
          flag('showButtons', 'Кнопки програвача'),
          flag('showProgress', 'Смужка часу'),
        ),
        group('Коли пісня грає',
          num('hideAfter', 'Ховати керування через', (v) => (v ? `${v} с` : 'Не ховати')),
          when((s) => s.hideAfter > 0 && s.showButtons, flag('keepButtons', 'Не ховати кнопки програвача')),
          when((s) => s.hideAfter > 0 && s.showProgress, flag('keepProgress', 'Не ховати смужку часу')),
          when((s) => s.hideAfter > 0 && !covered(s) && (s.showCover || s.showMeta), flag('keepMeta', 'Не ховати обкладинку й назву')),
          when((s) => s.hideAfter > 0, flag('keepTools', 'Не ховати кнопки вгорі')),
        ),
        group('Місце для тексту',
          num('anchor', 'Висота поточного рядка', (v) => (v < 0.3 ? 'Вгорі' : v > 0.62 ? 'Внизу' : `${Math.round(v * 100)} %`)),
          num('textWidth', 'Ширина тексту'),
          num('margins', 'Поля по краях'),
        ),
      ];
    },
    text: () => [
      group('',
        num('size', 'Розмір'),
        num('weight', 'Жирність', String),
        choice('align', 'Вирівнювання', [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']]),
        num('lineHeight', 'Висота рядка'),
        num('tracking', 'Відстань між літерами', (v) => (Math.abs(v) < 0.005 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}`)),
        flag('caps', 'Великими літерами'),
      ),
      fontGroup(),
      group('Колір',
        choice('color', 'Колір тексту', [['white', 'Білий'], ['cover', 'З обкладинки'], ['own', 'Свій']]),
        when((s) => s.color === 'own', color('colorOwn', 'Свій колір тексту')),
        num('glow', 'Сяйво поточного рядка'),
        num('shadow', 'Тінь під текстом'),
      ),
    ],
    lines: () => [
      group('',
        num('neighbors', 'Сусідніх рядків видно', String),
        num('spacing', 'Відстань між рядками'),
        num('dim', 'Яскравість сусідніх рядків'),
        num('blur', 'Розмиття сусідніх рядків'),
        num('grow', 'Збільшення поточного рядка'),
        flag('hidePast', 'Ховати проспівані'),
        flag('dots', 'Три крапки в паузах'),
      ),
      group('Рух рядків',
        num('motion', 'Тривалість переходу'),
        num('lead', 'Показувати рядок раніше', (v) => `${v} мс`),
      ),
    ],
    back: () => {
      const live = (s: Settings) => s.bgStyle === 'flow' || s.bgStyle === 'spin';
      return [
        group('',
          choice('bgStyle', 'Вид тла', [['flow', 'Плями'], ['spin', 'Обертання'], ['color', 'Один колір'], ['own', 'Свій колір'], ['black', 'Чорне']]),
          when((s) => s.bgStyle === 'own', color('bgOwn', 'Свій колір тла')),
          when(live, num('bgSpeed', 'Швидкість', (v) => (v ? percent(v) : 'Стоїть'))),
          when(live, num('bgBlur', 'Розмиття')),
          when(live, num('bgZoom', 'Масштаб')),
          when((s) => s.bgStyle !== 'black', num('bgBrightness', 'Яскравість')),
          when((s) => s.bgStyle !== 'black', num('bgColors', 'Насиченість')),
          when((s) => s.bgStyle !== 'black', num('bgVignette', 'Затемнення країв')),
        ),
      ];
    },
    control: () => [
      group('Кнопки й панелі',
        num('buttons', 'Розмір кнопок'),
        num('glass', 'Щільність скла'),
        flag('solid', 'Непрозорі панелі'),
        flag('timeLeft', 'Показувати, скільки лишилося'),
      ),
      group('Дотики',
        choice('swipe', 'Провести по тексту вбік', [['mode', 'Розташування'], ['skip', 'Інша пісня'], ['off', 'Нічого']]),
        flag('tapSeek', 'Дотик по рядку перемотує'),
      ),
      group('Пристрій',
        flag('awake', 'Не гасити екран'),
        flag('calm', 'Менше руху'),
      ),
      note(matchMedia('(hover: hover)').matches
        ? 'Клавіші: пробіл — пауза, ← → — на 5 секунд, ↑ ↓ — рядок вище чи нижче, N і P — інша пісня, L — розташування, F — на весь екран.'
        : 'Дотик повз рядки ховає кнопки, ще один повертає їх.'),
    ],
    more: () => {
      const own = h('b', {}, '…');
      const cached = h('b', {}, '…');
      void db.count('own').then((n) => (own.textContent = String(n)), () => {});
      void db.count('cache').then((n) => (cached.textContent = String(n)), () => {});
      const wipe = action('Очистити збережені', () =>
        confirmInline(wipe, 'Точно очистити?', () => void db.clear('cache').then(() => { cached.textContent = '0'; toast('Збережені тексти очищено. Власні лишилися.'); })));
      const all = action('Типові налаштування', () => confirmInline(all, 'Точно скинути все?', () => settings.reset()));
      return [
        group('Звук',
          num('latency', 'Затримка звуку', (v) => `${v} мс`),
        ),
        note('Потрібна для бездротових навушників і телевізора: якщо рядки випереджають спів в усіх піснях, збільш її.'),
        PREVIEW ? '' : group('Spotify',
          h('button', { type: 'button', class: 'field nav', onclick: () => { p.close(); openSpotify(app); } },
            h('span', {}, isSignedIn() ? 'Підключено' : 'Підключити Spotify'), icon('chevron')),
        ),
        group('На цьому пристрої',
          h('div', { class: 'field' }, h('span', {}, 'Мої тексти'), own),
          h('div', { class: 'field' }, h('span', {}, 'Збережені з LRCLIB'), cached),
          h('div', { class: 'field btns' }, wipe, all),
        ),
        note('Тексти: LRCLIB, вільна база, яку наповнюють слухачі. «Співник» — особистий застосунок, не пов’язаний зі Spotify.'),
      ];
    },
  };

  const fontGroup = () => {
    const options: [Font, string][] = [['system', 'Звичайний'], ['serif', 'Із засічками'], ['mono', 'Машинка'], ['own', 'Свій файл']];
    if (hasRounded) options.splice(1, 0, ['rounded', 'Округлий']);
    const list = choice('font', 'Шрифт', options);
    list.querySelectorAll('button').forEach((b, i) => (b.style.fontFamily = FONTS[options[i][0]]));
    const state = h('span', {}, 'Файл шрифту');
    const file = action('Вибрати', () => void pickFiles('.ttf,.otf,.woff,.woff2', false).then(async ([f]) => {
      if (!f) return;
      try {
        await saveOwnFont(f);
        state.textContent = f.name;
        toast('Шрифт увімкнено. Він зберігається лише на цьому пристрої.');
        settings.set('font', 'own');
      } catch {
        toast('Цей файл не схожий на шрифт. Підійдуть .ttf, .otf, .woff і .woff2.');
      }
    }), 'small');
    void loadOwnFont().then((ok) => ok && (state.textContent = 'Свій шрифт збережено'));
    return group('Шрифт', list, when((s) => s.font === 'own', h('div', { class: 'field' }, state, file)));
  };

  // ---------- стилі ----------

  const isNow = (look: Partial<Settings>) => {
    const want = { ...defaults(), mode: settings.value.mode, ...look };
    return Object.entries(settings.look()).every(([k, v]) => want[k as Key] === v);
  };
  const tile = (s: Style) => {
    const look = { ...defaults(), mode: 'text', ...s.look } as Settings;
    const sample = h('span', { class: 'sample', 'aria-hidden': 'true' },
      look.mode === 'cover' ? h('i', { class: look.shape === 'circle' || look.shape === 'vinyl' ? 'disc' : '' }) : null,
      h('span', {}, h('span', { class: 'was' }, 'Рядок'), h('span', {}, 'пісні')));
    sample.dataset.bg = look.bgStyle;
    sample.style.cssText = `font-family:${FONTS[look.font]};font-weight:${look.weight};text-align:${look.align};font-size:${Math.min(26, Math.max(15, 20 * look.size))}px;text-transform:${look.caps ? 'uppercase' : 'none'}`;
    sample.style.color = look.color === 'white' ? '#fff' : look.color === 'own' ? look.colorOwn : 'var(--accent)';
    if (look.bgStyle === 'own') sample.style.background = look.bgOwn;
    return h('button', { type: 'button', class: 'tile', 'aria-pressed': String(isNow(s.look)), onclick: () => settings.apply(s.look) }, sample, h('span', { class: 'tile-name' }, s.name));
  };
  const stylesPage = (): (Node | string)[] => {
    const name = h('input', { type: 'text', placeholder: 'Назва стилю', 'aria-label': 'Назва стилю', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done' });
    const save = () => {
      const n = name.value.trim() || `Мій стиль ${settings.styles.length + 1}`;
      if (!settings.saveStyle(n)) return toast('Не вдалося зберегти стиль на пристрої.');
      toast(`Стиль «${n}» збережено.`);
      draw();
    };
    const code = h('input', { type: 'text', placeholder: 'spivnyk1:…', 'aria-label': 'Код стилю', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
    const paste = () => {
      const s = decodeStyle(code.value);
      if (!s) return toast('Це не схоже на код стилю. Він починається зі «spivnyk1:».');
      let n = s.name;
      for (let i = 2; settings.styles.some((x) => x.name === n); i++) n = `${s.name} ${i}`;
      if (!settings.saveStyle(n, s.look)) return toast('Не вдалося зберегти стиль на пристрої.');
      settings.apply(s.look);
      toast(`Стиль «${n}» додано.`);
    };
    const copy = (s: Style) =>
      void navigator.clipboard.writeText(encodeStyle(s)).then(() => toast('Код стилю скопійовано. Надішли його або встав на іншому пристрої.'), () => toast('Не вдалося скопіювати.'));
    return [
      app.isHome
        ? h('div', { class: 'row-btns' }, action('Дивитися зміни на прикладі', () => { p.close(); app.openDemo(); setTimeout(() => openSettings(app), 350); }, 'primary'))
        : '',
      h('div', { class: 'tiles' }, ...PRESETS.map(tile)),
      settings.undo ? h('div', { class: 'row-btns' }, action('Повернути, як було', () => settings.back())) : '',
      settings.styles.length
        ? group('Мої стилі', ...settings.styles.map((s) => {
            const del = iconButton('trash', `Видалити стиль «${s.name}»`, () => { settings.removeStyle(s.name); draw(); toast(`Стиль «${s.name}» видалено.`); });
            return h('div', { class: 'own-style' },
              h('button', { type: 'button', class: 'field nav', 'aria-pressed': String(isNow(s.look)), onclick: () => settings.apply(s.look) }, h('span', {}, s.name)),
              action('Код', () => copy(s), 'small'), del);
          }))
        : '',
      group('Зберегти теперішній вигляд', h('div', { class: 'field line' }, name, action('Зберегти', save, 'small'))),
      group('Стиль від іншої людини чи пристрою', h('div', { class: 'field line' }, code, action('Додати', paste, 'small'))),
    ];
  };

  // ---------- збираємо ----------

  const strip = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Розділи налаштувань' });
  const buttons = TABS.map(([id, label]) =>
    h('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': 'tune-body', onclick: () => show(id) }, label));
  strip.append(...buttons);
  strip.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const i = (TABS.findIndex(([id]) => id === lastTab) + step + TABS.length) % TABS.length;
    show(TABS[i][0]);
    buttons[i].focus();
  });
  p.body.id = 'tune-body';
  p.body.setAttribute('role', 'tabpanel');
  p.body.before(strip);

  const draw = () => {
    const at = p.body.scrollTop;
    checks = [];
    const keys = OF_TAB[lastTab];
    p.body.replaceChildren(...pages[lastTab]());
    if (keys) p.body.append(h('div', { class: 'row-btns' }, action('Типове для цього розділу', () => settings.reset(keys))));
    p.body.setAttribute('aria-labelledby', `tab-${lastTab}`);
    p.body.scrollTop = at;
  };
  const show = (id: Tab) => {
    lastTab = id;
    TABS.forEach(([t], i) => {
      buttons[i].setAttribute('aria-selected', String(t === id));
      buttons[i].tabIndex = t === id ? 0 : -1;
      if (t === id) strip.scrollTo({ left: buttons[i].offsetLeft - strip.clientWidth / 2 + buttons[i].offsetWidth / 2, behavior: 'smooth' });
    });
    draw();
    p.body.scrollTop = 0;
  };
  /** На телефоні панель стоїть так, щоб поточний рядок лишався на видноті. */
  const place = () => {
    const s = settings.value;
    p.dialog.classList.toggle('left', s.mode === 'cover' && s.side === 'start');
    const bottom = p.dialog.offsetWidth > innerWidth * 0.7;
    app.previewAbove(bottom ? p.dialog.offsetTop : null);
  };
  const off = settings.on((_, key) => {
    if (key === null) draw();
    else checks.forEach((c) => c());
    // Розмітка програвача перераховується після цієї події.
    requestAnimationFrame(place);
  });
  const turn = () => { draw(); requestAnimationFrame(place); };
  turned.addEventListener('change', turn);
  p.onClose = () => {
    off();
    turned.removeEventListener('change', turn);
    app.previewAbove(null);
  };
  p.open();
  show(lastTab);
  place();
}
