/**
 * Порівняння назв пісень і виконавців, записаних по-різному: кирилицею,
 * латиницею, з «feat.», позначками ремастерів тощо.
 */

const VERSION_WORDS =
  /\b(live|acoustic|акустика|акустична|remix|ремікс|rmx|instrumental|інструментал|karaoke|караоке|demo|sped up|slowed|nightcore|cover|кавер|unplugged|наживо|концерт)\b/giu;

// \b у JavaScript не розуміє кирилиці, тому перевіряємо межі самі.
const versionRe = new RegExp(`(?<![\\p{L}\\p{N}])(?:${VERSION_WORDS.source.replace(/\\b/g, '')})(?![\\p{L}\\p{N}])`, 'giu');

const NOISE =
  /(?<![\p{L}\p{N}])(?:remaster(?:ed)?|ремастер|\d{4} remaster(?:ed)?|remaster(?:ed)? \d{4}|radio edit|single version|album version|original mix|original version|mono|stereo|deluxe|bonus track|explicit|clean|official(?: music)? video|official audio|official|lyrics?(?: video)?|audio|video|прем.?єра|офіційне відео|офіційний кліп|кліп|hd|hq|4k|from .+|из .+|з фільму.*|саундтрек.*|ost.*)(?![\p{L}\p{N}])/giu;

const FEAT = /(?:feat\.?|ft\.?|featuring|за участі|за участю|при участии)\s+/iu;

/** Назва без «feat.», ремастерів і рекламних дужок; версії (live, remix) лишаються. */
export function cleanTitle(title: string): string {
  let t = title.normalize('NFC').replace(/[\u2018\u2019\u02BC`´]/g, "'");
  t = t.replace(/[([{]([^)\]}]*)[)\]}]/g, (whole, inner: string) => {
    if (FEAT.test(`${inner} `) && /^(?:with|feat|ft|за уч|при уч)/iu.test(inner.trim())) return ' ';
    if (/^(?:with|разом з|prod)\b/iu.test(inner.trim())) return ' ';
    const left = inner.replace(NOISE, '').replace(/[\s\d\-–—|,.:/]+/g, '');
    return left ? whole : ' ';
  });
  t = t.replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/iu, ' ');
  // «Назва - Remastered 2011», «Назва - Radio Edit»
  t = t.replace(/\s[-–—|]\s([^-–—|]*)$/u, (whole, tail: string) => {
    const left = tail.replace(NOISE, '').replace(/[\s\d\-–—|,.:/]+/g, '');
    return left ? whole : ' ';
  });
  return t.replace(/\s+/g, ' ').trim() || title.trim();
}

/** Назва взагалі без дужок і хвостів, для останніх спроб пошуку. */
export function bareTitle(title: string): string {
  const t = cleanTitle(title).replace(/[([{][^)\]}]*[)\]}]/g, ' ').replace(/\s[-–—|]\s.*$/u, ' ').replace(/\s+/g, ' ').trim();
  return t || cleanTitle(title);
}

/** Позначки версії: live, remix, instrumental… */
export function versionTags(title: string): Set<string> {
  const found = new Set<string>();
  for (const m of title.matchAll(versionRe)) {
    const w = m[0].toLowerCase();
    if (/live|наживо|концерт|unplugged/.test(w)) found.add('live');
    else if (/acoustic|акустич|акустика/.test(w)) found.add('acoustic');
    else if (/remix|ремікс|rmx/.test(w)) found.add('remix');
    else if (/instrumental|інструментал|karaoke|караоке/.test(w)) found.add('instrumental');
    else if (/sped up|nightcore/.test(w)) found.add('fast');
    else if (/slowed/.test(w)) found.add('slow');
    else found.add(w);
  }
  return found;
}

/** Окремі виконавці з рядка на кшталт «A feat. B & C». */
export function splitArtists(artist: string): string[] {
  return artist
    .split(/\s*(?:,|;|&|\/|\s(?:feat\.?|ft\.?|featuring|x|та|і|and|и|vs\.?)\s)\s*/iu)
    .map((s) => s.trim())
    .filter(Boolean);
}

export const isCyrillic = (s: string) => /\p{Script=Cyrillic}/u.test(s);
export const isLatin = (s: string) => /\p{Script=Latin}/u.test(s);

const CYR_TO_LAT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ie', ж: 'zh', з: 'z', и: 'y', і: 'i', ї: 'i', й: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch',
  ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ё: 'yo', ъ: '', ы: 'y', э: 'e', "'": '',
};
const CYR_INITIAL: Record<string, string> = { є: 'ye', ї: 'yi', й: 'y', ю: 'yu', я: 'ya' };

/** Українська латинка за постановою КМУ № 55 (2010). */
export function toLatin(s: string): string {
  let out = '';
  let prev = '';
  for (const ch of s.normalize('NFC').replace(/[\u2018\u2019\u02BC`´]/g, "'")) {
    const low = ch.toLowerCase();
    const initial = !/[\p{L}']/u.test(prev);
    let lat: string | undefined;
    if (low === "'" && !isCyrillic(prev)) lat = ch;
    else if (low === 'г' && prev.toLowerCase() === 'з') lat = 'gh';
    else lat = (initial && CYR_INITIAL[low]) || CYR_TO_LAT[low];
    if (lat === undefined) out += ch;
    else out += ch !== low && lat ? lat[0].toUpperCase() + lat.slice(1) : lat;
    prev = ch;
  }
  return out;
}

const LAT_TO_CYR: [RegExp, string][] = [
  [/shch/g, 'щ'], [/sch/g, 'щ'], [/zgh/g, 'зг'], [/zh/g, 'ж'], [/kh/g, 'х'], [/ts/g, 'ц'], [/tz/g, 'ц'], [/ch/g, 'ч'],
  [/sh/g, 'ш'], [/iy\b/g, 'ій'], [/iy/g, 'ій'], [/yy/g, 'ий'], [/yi/g, 'ї'], [/ii/g, 'ії'],
  [/(?:ye|je|ie)/g, 'є'], [/(?:yu|ju|iu)/g, 'ю'], [/(?:ya|ja|ia)/g, 'я'], [/(?:yo|jo)/g, 'йо'],
  [/([aeou])y/g, '$1й'], [/([aeou])i(?![a-z])/g, '$1й'], [/oo/g, 'у'], [/ck/g, 'к'], [/ph/g, 'ф'],
  [/a/g, 'а'], [/b/g, 'б'], [/c/g, 'к'], [/d/g, 'д'], [/e/g, 'е'], [/f/g, 'ф'], [/g/g, 'г'], [/h/g, 'г'], [/i/g, 'і'],
  [/j/g, 'й'], [/k/g, 'к'], [/l/g, 'л'], [/m/g, 'м'], [/n/g, 'н'], [/o/g, 'о'], [/p/g, 'п'], [/q/g, 'к'], [/r/g, 'р'],
  [/s/g, 'с'], [/t/g, 'т'], [/u/g, 'у'], [/v/g, 'в'], [/w/g, 'в'], [/x/g, 'кс'], [/y/g, 'и'], [/z/g, 'з'],
];

/** Здогад, як латинка виглядала б українською: «vymir» → «вимір». */
export function toCyrillic(s: string): string {
  let t = s.toLowerCase().normalize('NFC').replace(/[\u2018\u2019\u02BC`´]/g, "'");
  t = t.replace(/([bcdfghjklmnprstvwxz])'(?=$|[^aeiouy\p{L}]|[bcdfghjklmnprstvwxz])/gu, '$1ь');
  for (const [re, to] of LAT_TO_CYR) t = t.replace(re, to);
  return t;
}

/**
 * «Скелет» назви: і «5 vymir», і «5 Вимір» дають однаковий рядок.
 * Навмисно грубий, бо служить лише для порівняння.
 */
export function skeleton(s: string): string {
  let t = toLatin(s.toLowerCase())
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/&/g, ' ')
    .replace(/['’"]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  t = t
    .replace(/shch|sch/g, 'sh')
    .replace(/kh|gh/g, 'h')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/tz|ts/g, 'c')
    .replace(/oo/g, 'u')
    .replace(/x/g, 'ks')
    .replace(/w/g, 'v')
    .replace(/q/g, 'k')
    .replace(/g/g, 'h')
    .replace(/[yj]/g, 'i')
    .replace(/i+([aeou])/g, '$1')
    .replace(/(\p{L})\1+/gu, '$1');
  return t.replace(/^(?:the|a) (?=\S)/, '').replace(/\s+/g, ' ');
}

/** 0…1: схожість двох рядків за відстанню Левенштейна. */
export function similarity(a: string, b: string): number {
  if (a === b) return a ? 1 : 0;
  if (!a || !b) return 0;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

/** Для пошуку у власній бібліотеці. */
export const searchableText = skeleton;

export function titleSimilarity(a: string, b: string): number {
  const full = similarity(skeleton(cleanTitle(a)), skeleton(cleanTitle(b)));
  const bare = similarity(skeleton(bareTitle(a)), skeleton(bareTitle(b)));
  return Math.max(full, bare * 0.97);
}

export function artistSimilarity(a: string[], b: string): number {
  const mine = a.flatMap((x) => [x, ...splitArtists(x)]).map(skeleton).filter(Boolean);
  const theirs = [b, ...splitArtists(b)].map(skeleton).filter(Boolean);
  let best = 0;
  for (const x of mine) for (const y of theirs) best = Math.max(best, similarity(x, y));
  return best;
}

/** Ключ для бібліотеки й зсувів: однаковий для різних записів однієї пісні. */
export function songKey(title: string, artist: string): string {
  const main = splitArtists(artist)[0] ?? artist;
  return `${skeleton(main)}|${skeleton(cleanTitle(title))}`;
}

/** «Виконавець - Назва.mp3» → окремі поля. */
export function parseFileName(name: string): { title: string; artist: string } {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  const noNumber = base.replace(/^\d{1,3}\s*[.)]\s+/, '').replace(/^\d{1,3}\s+-\s+(?=.+\s[-–—]\s)/, '').replace(/^0\d\s+/, '');
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(noNumber);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: noNumber || base };
}
