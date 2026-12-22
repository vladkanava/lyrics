const VOWEL = 'аеєиіїоуюяaeiouy';
const CONS = 'бвгґджзйклмнпрстфхцчшщbcdfghjklmnpqrstvwxz';
const re = (left: string, right: string) => new RegExp(`(${left})(${right})(?=[${VOWEL}])`, 'giu');
/** Межі складів: перед приголосною між голосними, перед «пр», «кл» тощо, інакше між двома приголосними. */
const BREAKS = [re(`[${VOWEL}]`, `[${CONS}]`), re(`[${VOWEL}]`, '[бвгґджзкпстфхцчш][рл]'), re(`[${VOWEL}][${CONS}]`, `[${CONS}]`)];

/** Дозволяє переносити дуже довгі слова за складами, зі знаком переносу, а не рвати їх будь-де. */
export function soften(text: string): string {
  return text.replace(/\p{Script=Cyrillic}{10,}|\p{Script=Latin}{16,}/gu, (w) => {
    const parts = BREAKS.reduce((t, x) => t.replace(x, '$1\u00AD$2'), w).split('\u00AD');
    // Не лишаємо по краях шматків, коротших за три літери.
    let out = '';
    let tail = '';
    for (const p of parts) {
      if (tail.length >= 3) { out += `${tail}\u00AD`; tail = ''; }
      tail += p;
    }
    return tail.length < 3 ? out.replace(/\u00AD$/, '') + tail : out + tail;
  });
}

/**
 * Вписує назву в задану кількість рядків: спершу зменшує шрифт, далі бере
 * коротшу назву (без уточнень у дужках), і лише потім скорочує, завжди на межі слова.
 */
export function fitText(el: HTMLElement, text: string, lines: number, min = 0.7, short = text): void {
  const st = el.style;
  const show = (t: string, k: number) => {
    if (el.textContent !== t) el.textContent = t;
    st.setProperty('--fit', String(k));
  };
  const fits = () => {
    const lh = parseFloat(getComputedStyle(el).lineHeight);
    return el.offsetHeight <= lines * lh + 2 && el.scrollWidth <= el.clientWidth + 1;
  };
  el.title = '';
  if (!text) return show('', 1);
  show(text, 1);
  if (!el.clientWidth || fits()) return;
  for (const t of new Set([text, short, soften(short)])) {
    for (let k = 1; k >= min - 0.001; k -= 0.06) {
      show(t, Number(k.toFixed(2)));
      if (fits()) {
        if (t !== text) el.title = text;
        return;
      }
    }
  }
  el.title = text;
  const words = soften(short).split(' ');
  while (words.length > 1) {
    words.pop();
    show(`${words.join(' ').replace(/[\s,;:·–—-]+$/u, '')}…`, min);
    if (fits()) return;
  }
}
