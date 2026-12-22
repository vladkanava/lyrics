import type { App } from '../app';
import { db } from '../core/db';
import {
  decodeStyle, defaults, encodeStyle, PRESETS, PREVIEW, RANGES, settings, stylesFromFile, stylesToFile, type Font, type Key, type Settings, type Style,
} from '../core/settings';
import { isSignedIn } from '../sources/spotify-auth';
import { openSpotify } from './dialogs';
import { h, icon, iconButton, pickFiles, saveFile } from './dom';
import { soften } from './fit';
import { FONTS, hasRounded, loadOwnFont, saveOwnFont } from './font';
import { action, confirmInline, group, note, Panel, segments, slider, toast, toggle } from './panels';

type Tab = 'styles' | 'layout' | 'cover' | 'text' | 'lines' | 'back' | 'control' | 'more';
const TABS: [Tab, string][] = [
  ['styles', 'Пресети'], ['text', 'Текст'], ['lines', 'Рядки'], ['back', 'Тло'], ['cover', 'Обкладинка'], ['control', 'Кнопки'], ['layout', 'Екран'], ['more', 'Інше'],
];
/** Що повертає до типового кнопка внизу вкладки. */
const OF_TAB: Partial<Record<Tab, Key[]>> = {
  layout: ['mode', 'side', 'stack', 'vAlign', 'margins', 'textWidth', 'textPlace', 'anchor', 'swipe', 'tapSeek', 'awake', 'calm', 'solid', 'glass'],
  cover: ['showCover', 'shape', 'coverSize', 'coverRound', 'coverShadow', 'metaAlign', 'showMeta', 'showAlbum', 'metaSize'],
  text: ['align', 'font', 'size', 'weight', 'lineHeight', 'tracking', 'caps', 'color', 'colorOwn', 'restColor', 'restOwn', 'glow', 'shadow'],
  lines: ['neighbors', 'hidePast', 'spacing', 'dim', 'blur', 'grow', 'dots', 'lineAnim', 'motion', 'lead'],
  back: ['bgStyle', 'bgGrad', 'bgOwn', 'bgOwn2', 'bgAngle', 'bgMove', 'bgSpeed', 'bgBlur', 'bgBrightness', 'bgColors', 'bgZoom', 'bgVignette', 'bgSafe'],
  control: ['showButtons', 'showPlay', 'showSkip', 'showProgress', 'showTimes', 'showTextBtn', 'showModeBtn', 'showFullBtn', 'ctl', 'btnAlign', 'btnStyle', 'buttons', 'barHeight', 'barColor', 'timeLeft', 'hideAfter', 'keepButtons', 'keepProgress', 'keepMeta', 'keepTools'],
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
  const color = (key: 'colorOwn' | 'restOwn' | 'bgOwn' | 'bgOwn2', label: string) => {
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

  const SIDES: ['left' | 'center' | 'right', string][] = [['left', 'Ліворуч'], ['center', 'По центру'], ['right', 'Праворуч']];
  /** Коли положення налаштовані окремо, кажемо, яке саме зараз міняється. */
  const which = () =>
    when((s) => s.split, note(`Зараз змінюєш ${turned.matches ? 'горизонтальне' : 'вертикальне'} положення. Поверни екран, щоб налаштувати друге.`));

  const pages: Record<Tab, () => (Node | string)[]> = {
    styles: () => stylesPage(),
    layout: () => {
      const wide = turned.matches;
      return [
        group('',
          choice('mode', 'Режим', [['cover', 'Обкладинка + текст'], ['text', 'Лише текст']]),
          when(covered, choice('side', 'Де обкладинка', wide ? [['start', 'Ліворуч'], ['end', 'Праворуч']] : [['start', 'Зверху'], ['end', 'Знизу']])),
          when((s) => covered(s) && !wide, flag('stack', 'Велика обкладинка над назвою')),
          when((s) => covered(s) && wide, choice('vAlign', 'Висота обкладинки на екрані', [['top', 'Вгорі'], ['center', 'По центру'], ['bottom', 'Внизу']])),
        ),
        group('Місце для тексту',
          num('anchor', 'Висота поточного рядка', (v) => (v < 0.3 ? 'Вгорі' : v > 0.62 ? 'Внизу' : `${Math.round(v * 100)} %`)),
          num('textWidth', 'Ширина тексту'),
          when((s) => s.textWidth < 1, choice('textPlace', 'Де колонка тексту', [['auto', 'Як вирівняно'], ...SIDES])),
          num('margins', 'Поля по краях'),
        ),
        group('Вертикально й горизонтально',
          flag('split', 'Окремо для горизонтального'),
          when((s) => s.split, flag('splitAll', 'Окремо також шрифт, кольори й тло')),
        ),
        when((s) => s.split, note(`Зараз змінюєш ${wide ? 'горизонтальне' : 'вертикальне'} положення. Поверни екран, щоб налаштувати друге.`)),
        group('Дотики',
          choice('swipe', 'Провести по тексту вбік', [['mode', 'Розташування'], ['skip', 'Інша пісня'], ['off', 'Нічого']]),
          flag('tapSeek', 'Дотик по рядку перемотує'),
        ),
        group('Пристрій',
          flag('awake', 'Не гасити екран'),
          flag('calm', 'Менше руху'),
          when((s) => !s.solid, num('glass', 'Щільність скла')),
          flag('solid', 'Непрозорі панелі'),
        ),
        note(matchMedia('(hover: hover)').matches
          ? 'Клавіші: пробіл — пауза, ← → — на 5 секунд, ↑ ↓ — рядок вище чи нижче, N і P — інша пісня, L — розташування, F — на весь екран.'
          : 'Дотик повз рядки ховає кнопки, ще один повертає їх.'),
      ];
    },
    cover: () => [
      which(),
      group('Обкладинка',
        flag('showCover', 'Показувати обкладинку'),
        when((s) => s.showCover, choice('shape', 'Форма', [['round', 'Заокруглена'], ['square', 'Квадрат'], ['circle', 'Коло'], ['vinyl', 'Платівка']])),
        when((s) => s.showCover && s.shape === 'round', num('coverRound', 'Заокруглення')),
        when((s) => s.showCover && covered(s), num('coverSize', 'Розмір')),
        when((s) => s.showCover && covered(s), num('coverShadow', 'Тінь')),
        when(covered, choice('metaAlign', 'Обкладинка й назва', SIDES)),
      ),
      group('Підписи',
        flag('showMeta', 'Назва й виконавець'),
        when((s) => covered(s) && s.showMeta, flag('showAlbum', 'Альбом')),
        when((s) => covered(s) && s.showMeta, num('metaSize', 'Розмір назви')),
      ),
      when((s) => !covered(s), note('У режимі «Лише текст» обкладинка маленька, тому розмір, тінь і місце діють у режимі «Обкладинка + текст».')),
    ],
    text: () => [
      which(),
      group('',
        num('size', 'Розмір'),
        num('weight', 'Жирність', String),
        choice('align', 'Вирівнювання', SIDES),
        num('lineHeight', 'Міжрядковий інтервал'),
        num('tracking', 'Відстань між літерами', (v) => (Math.abs(v) < 0.005 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))}`)),
        flag('caps', 'Великими літерами'),
      ),
      fontGroup(),
      group('Колір',
        choice('color', 'Активний рядок', [['white', 'Білий'], ['cover', 'З обкладинки'], ['own', 'Свій']]),
        when((s) => s.color === 'own', color('colorOwn', 'Свій колір тексту')),
        choice('restColor', 'Неактивні рядки', [['same', 'Такі самі'], ['cover', 'З обкладинки'], ['own', 'Свій']]),
        when((s) => s.restColor === 'own', color('restOwn', 'Свій колір неактивних')),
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
        choice('lineAnim', 'Зміна рядка', [['spring', 'Пружина'], ['smooth', 'Плавно'], ['fade', 'Проявлення'], ['none', 'Без анімації']]),
        when((s) => s.lineAnim !== 'none', num('motion', 'Тривалість переходу')),
        num('lead', 'Показувати рядок раніше', (v) => `${v} мс`),
      ),
    ],
    back: () => {
      const live = (s: Settings) => s.bgStyle === 'flow' || s.bgStyle === 'spin';
      const own = (s: Settings) => s.bgStyle === 'own' || (s.bgStyle === 'grad' && s.bgGrad === 'own');
      const seen = (s: Settings) => s.bgStyle !== 'black';
      return [
        group('',
          choice('bgStyle', 'Вид тла', [['flow', 'Плями'], ['spin', 'Обкладинка'], ['grad', 'Градієнт'], ['color', 'Один колір'], ['own', 'Свій колір'], ['black', 'Чорне']]),
          when((s) => s.bgStyle === 'grad', choice('bgGrad', 'Кольори градієнта', [['cover', 'З обкладинки'], ['own', 'Свої']])),
          when(own, color('bgOwn', 'Перший колір')),
          when((s) => s.bgStyle === 'grad' && s.bgGrad === 'own', color('bgOwn2', 'Другий колір')),
          when((s) => s.bgStyle === 'grad', num('bgAngle', 'Напрямок', (v) => `${v}°`)),
          when(live, flag('bgMove', 'Обертання')),
          when((s) => live(s) && s.bgMove, num('bgSpeed', 'Швидкість обертання', (v) => (v ? percent(v) : 'Стоїть'))),
          when(live, num('bgBlur', 'Розмиття')),
          when(live, num('bgZoom', 'Масштаб')),
        ),
        when(seen, group('Світло й колір',
          num('bgBrightness', 'Яскравість'),
          num('bgColors', 'Насиченість'),
          num('bgVignette', 'Затемнення країв'),
          flag('bgSafe', 'Притишувати світле тло'),
        )),
        when(seen, note('Притишування тримає текст читабельним на білих обкладинках. Вимкни, якщо вибрав темний текст.')),
      ];
    },
    control: () => [
      which(),
      group('Що показувати',
        flag('showButtons', 'Кнопки програвача'),
        when((s) => s.showButtons, flag('showPlay', 'Пауза')),
        when((s) => s.showButtons, flag('showSkip', 'Попередня й наступна')),
        flag('showProgress', 'Смужка часу'),
        when((s) => s.showProgress, flag('showTimes', 'Час під смужкою')),
        when((s) => s.showProgress && s.showTimes, flag('timeLeft', 'Показувати, скільки лишилося')),
        flag('showTextBtn', 'Кнопка «Текст пісні»'),
        flag('showModeBtn', 'Кнопка «Розташування»'),
        document.fullscreenEnabled ? flag('showFullBtn', 'Кнопка «На весь екран»') : null,
      ),
      group('Вигляд і місце',
        choice('btnStyle', 'Стиль кнопок', [['plain', 'Прості'], ['glass', 'Скляні'], ['solid', 'Заливка'], ['line', 'Контур']]),
        num('buttons', 'Розмір кнопок'),
        choice('ctl', 'Де кнопки й смужка', turned.matches && settings.value.mode === 'cover' ? [['bottom', 'Під обкладинкою'], ['top', 'Над обкладинкою']] : [['bottom', 'Внизу'], ['top', 'Вгорі']]),
        when((s) => covered(s) && s.showButtons, choice('btnAlign', 'Кнопки програвача', SIDES)),
        when((s) => s.showProgress, num('barHeight', 'Товщина смужки', String)),
        when((s) => s.showProgress, choice('barColor', 'Колір смужки', [['white', 'Білий'], ['cover', 'З обкладинки']])),
      ),
      group('Коли пісня грає',
        num('hideAfter', 'Ховати керування через', (v) => (v ? `${v} с` : 'Не ховати')),
        when((s) => s.hideAfter > 0 && s.showButtons, flag('keepButtons', 'Не ховати кнопки програвача')),
        when((s) => s.hideAfter > 0 && s.showProgress, flag('keepProgress', 'Не ховати смужку часу')),
        when((s) => s.hideAfter > 0 && !covered(s) && (s.showCover || s.showMeta), flag('keepMeta', 'Не ховати обкладинку й назву')),
        when((s) => s.hideAfter > 0, flag('keepTools', 'Не ховати кнопки вгорі')),
      ),
    ],
    more: () => {
      const own = h('b', {}, '…');
      const cached = h('b', {}, '…');
      void db.count('own').then((n) => (own.textContent = String(n)), () => {});
      void db.count('cache').then((n) => (cached.textContent = String(n)), () => {});
      const wipe = action('Очистити збережені', () =>
        confirmInline(wipe, 'Точно очистити?', () => void db.clear('cache').then(() => { cached.textContent = '0'; toast('Збережені тексти очищено. Власні лишилися.'); })));
      const all = action('Скинути всі налаштування', () => confirmInline(all, 'Точно скинути все?', () => { settings.reset(); toast('Усі налаштування типові. Пресети й тексти лишилися.'); }));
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

  const tile = (s: Style) => {
    const look = { ...defaults(), mode: 'text', ...s.look } as Settings;
    const sample = h('span', { class: 'sample', 'aria-hidden': 'true' },
      look.mode === 'cover' ? h('i', { class: look.shape === 'circle' || look.shape === 'vinyl' ? 'disc' : '' }) : null,
      h('span', {}, h('span', { class: 'was' }, 'Рядок'), h('span', {}, 'пісні')));
    sample.dataset.bg = look.bgStyle;
    sample.style.cssText = `font-family:${FONTS[look.font]};font-weight:${look.weight};text-align:${look.align};font-size:${Math.min(26, Math.max(15, 20 * look.size))}px;text-transform:${look.caps ? 'uppercase' : 'none'}`;
    sample.style.color = look.color === 'white' ? '#fff' : look.color === 'own' ? look.colorOwn : 'var(--accent)';
    if (look.bgStyle === 'own') sample.style.background = look.bgOwn;
    if (look.bgStyle === 'grad') {
      sample.style.setProperty('--angle', `${look.bgAngle}deg`);
      if (look.bgGrad === 'own') { sample.style.setProperty('--from', look.bgOwn); sample.style.setProperty('--to', look.bgOwn2); }
    }
    return h('button', { type: 'button', class: 'tile', 'aria-pressed': String(settings.isNow(s)), onclick: () => settings.apply(s.look, s.wide) }, sample, h('span', { class: 'tile-name' }, s.name));
  };
  /** Пресет, у якого розкрито дії. */
  let opened = '';
  const failed = () => toast('Не вдалося зберегти на пристрої. Можливо, закінчилося місце або пресетів уже 60.');
  const fileOf = (name: string, styles: Style[]) => saveFile(`${name}.json`, stylesToFile(styles), 'application/json');

  const ownRow = (s: Style): HTMLElement[] => {
    const more = iconButton('more', `Дії з пресетом «${s.name}»`, () => { opened = opened === s.name ? '' : s.name; draw(); });
    more.setAttribute('aria-expanded', String(opened === s.name));
    const row = h('div', { class: 'own-style' },
      h('button', { type: 'button', class: 'field nav', 'aria-pressed': String(settings.isNow(s)), onclick: () => settings.apply(s.look, s.wide) }, h('span', {}, soften(s.name))), more);
    if (opened !== s.name) return [row];

    const name = h('input', { type: 'text', value: s.name, 'aria-label': 'Нова назва', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done' });
    const rename = () => {
      if (!name.value.trim()) return toast('Впиши назву.');
      const n = settings.renameStyle(s.name, name.value);
      if (!n) return failed();
      opened = n;
      toast(n === name.value.trim() ? `Тепер це «${n}».` : `Така назва вже є, тому пресет зветься «${n}».`);
      draw();
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') rename(); });
    const update = action('Оновити', () => confirmInline(update, 'Записати вигляд?', () => {
      if (!settings.updateStyle(s.name)) return failed();
      toast(`У «${s.name}» записано теперішній вигляд.`);
      draw();
    }));
    const copy = action('Дублювати', () => {
      const n = settings.duplicateStyle(s.name);
      if (!n) return failed();
      opened = n;
      toast(`Створено «${n}».`);
      draw();
    });
    const code = action('Копіювати код', () =>
      void navigator.clipboard.writeText(encodeStyle(s)).then(() => toast('Код скопійовано. Надішли його або встав на іншому пристрої.'), () => toast('Не вдалося скопіювати.')));
    const del = action('Видалити', () => confirmInline(del, 'Точно видалити?', () => {
      if (!settings.removeStyle(s.name)) return failed();
      opened = '';
      toast(`Пресет «${s.name}» видалено.`);
      draw();
    }), 'danger');
    return [row, h('div', { class: 'own-more' },
      h('div', { class: 'field line' }, name, action('Перейменувати', rename, 'small')),
      update, copy, action('У файл', () => fileOf(s.name, [s])), code, del)];
  };

  const stylesPage = (): (Node | string)[] => {
    const name = h('input', { type: 'text', placeholder: 'Назва пресета', 'aria-label': 'Назва пресета', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done' });
    const save = () => {
      const n = settings.addStyle(name.value);
      if (!n) return failed();
      toast(`Пресет «${n}» збережено.`);
      draw();
    };
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    const code = h('input', { type: 'text', placeholder: 'spivnyk1:…', 'aria-label': 'Код пресета', autocomplete: 'off', autocapitalize: 'off', spellcheck: false });
    const paste = () => {
      const s = decodeStyle(code.value);
      if (!s) return toast('Це не схоже на код пресета. Він починається зі «spivnyk1:».');
      const n = settings.addStyle(s.name, s);
      if (!n) return failed();
      settings.apply(s.look, s.wide);
      toast(`Пресет «${n}» додано.`);
    };
    const load = () => void pickFiles('.json,application/json', false).then(async ([f]) => {
      if (!f) return;
      const got = f.size > 2e6 ? { error: 'Файл завеликий: це не пресети «Співника».' } : stylesFromFile(await f.text().catch(() => ''));
      if ('error' in got) return toast(got.error, 7000);
      const added = got.styles.filter((s) => settings.addStyle(s.name, s) !== null).length;
      const lost = got.skipped + got.styles.length - added;
      toast(`Додано пресетів: ${added}.${lost ? ` Пропущено: ${lost}.` : ''}`);
      draw();
    });
    return [
      app.isHome
        ? h('div', { class: 'row-btns' }, action('Дивитися зміни на прикладі', () => { p.close(); app.openDemo(); setTimeout(() => openSettings(app), 350); }, 'primary'))
        : '',
      h('div', { class: 'tiles' }, ...PRESETS.map(tile)),
      group('Зберегти теперішній вигляд', h('div', { class: 'field line' }, name, action('Зберегти', save, 'small'))),
      settings.styles.length ? group('Мої пресети', ...settings.styles.flatMap(ownRow)) : '',
      group('Перенести на інший пристрій',
        h('div', { class: 'field btns' },
          settings.styles.length ? action('Усі у файл', () => fileOf('Пресети Співника', settings.styles)) : null,
          action('Відкрити файл', load)),
        h('div', { class: 'field line' }, code, action('Додати', paste, 'small'))),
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
    const back = settings.undo ? action('Повернути, як було', () => settings.back()) : null;
    if (lastTab === 'styles' && back) p.body.querySelector('.tiles')!.after(h('div', { class: 'row-btns' }, back));
    else if (keys || back) {
      p.body.append(h('div', { class: 'row-btns' }, keys ? action('Скинути розділ', () => { settings.reset(keys); toast('Розділ скинуто.'); }) : null, back));
    }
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
    place();
  };
  /** На телефоні панель стоїть так, щоб поточний рядок лишався на видноті. */
  const place = () => {
    const s = settings.value;
    // Збоку панель стає над тим, чого ця вкладка не міняє.
    const aboutCover = lastTab === 'cover' || lastTab === 'control';
    p.dialog.classList.toggle('left', s.mode === 'cover' && (s.side === 'start') !== aboutCover);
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
