// Перевірка верстки в самій сторінці: обрізаний текст, розірвані слова, малі кнопки, накладання, вихід за екран.
// Виконується через page.evaluate(audit), тому не може звертатися ні до чого зовні.
export function audit() {
  const out = [];
  const W = innerWidth;
  const H = innerHeight;
  const top = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('#app') ?? document.body;
  const seen = (e) => {
    if (e.checkVisibility && !e.checkVisibility()) return false;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) < 0.05) return false;
    }
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const name = (e) => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? `.${e.className.trim().split(/\s+/).join('.')}` : ''} «${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40)}»`;
  const scroller = (e) => {
    for (let n = e.parentElement; n; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowX + getComputedStyle(n).overflowY) && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1)) return n;
    return null;
  };
  if (document.documentElement.scrollWidth > W + 1) out.push(`горизонтальне прокручування: ${document.documentElement.scrollWidth} > ${W}`);

  // Кнопки: розмір, межі екрана, накладання.
  const hits = [];
  for (const e of top.querySelectorAll('button, a[href], input, textarea, select, summary')) {
    if (!seen(e) || e.disabled) continue;
    const field = e.matches('input') ? e.closest('label') ?? e : e;
    const r = field.getBoundingClientRect();
    const inText = e.matches('a') && e.closest('li, p');
    if (!inText && (r.width < 43.5 || r.height < 43.5)) out.push(`мала зона ${Math.round(r.width)}×${Math.round(r.height)}: ${name(e)}`);
    const sc = scroller(e);
    const aside = sc && /auto|scroll/.test(getComputedStyle(sc).overflowX) && sc.scrollWidth > sc.clientWidth + 1; // смуга, яку гортають убік
    if (!aside && (r.left < -1 || r.right > W + 1)) out.push(`за межами збоку: ${name(e)}`);
    if (!sc && (r.top < -1 || r.bottom > H + 1)) out.push(`за межами вгорі чи внизу: ${name(e)}`);
    hits.push([field, r]);
  }
  for (let i = 0; i < hits.length; i++)
    for (let j = i + 1; j < hits.length; j++) {
      const [a, p] = hits[i];
      const [b, q] = hits[j];
      if (a === b || a.contains(b) || b.contains(a)) continue;
      if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2 && scroller(a) === scroller(b))
        out.push(`накладаються: ${name(a)} і ${name(b)}`);
    }

  // Тексти: обрізання й слова, розірвані посередині.
  const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const clipped = new Set();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const e = n.parentElement;
    if (!n.data.trim() || !e || e.closest('[aria-hidden="true"], svg, option, textarea') || !seen(e)) continue;
    for (let c = e; c && c !== top; c = c.parentElement) {
      const s = getComputedStyle(c);
      if (/auto|scroll/.test(s.overflowY + s.overflowX) || c.matches('.lyrics')) break;
      if (s.overflowX === 'visible' || clipped.has(c)) continue;
      if (c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 2) {
        clipped.add(c);
        out.push(`обрізано (${c.scrollWidth}/${c.clientWidth}, ${c.scrollHeight}/${c.clientHeight}): ${name(c)}`);
      }
    }
    // Текст, який накрила кнопка.
    if (!e.closest('.lyrics, .toasts, .times, button, a, label')) {
      range.selectNodeContents(n);
      for (const r of range.getClientRects())
        for (const [b, q] of hits)
          if (!b.contains(e) && !scroller(e) && !scroller(b) && Math.min(r.right, q.right) - Math.max(r.left, q.left) > 3 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 5) out.push(`${name(b)} накриває ${name(e)}`);
    }
    if (e.closest('code')) continue;
    for (const m of n.data.matchAll(/[\p{L}\p{N}’'ʼ]+/gu)) {
      // Частина слова після м’якого переносу: це складовий перенос зі знаком «-», а не обрив.
      if (m[0].length < 2 || n.data[m.index - 1] === '\u00AD' || n.data[m.index + m[0].length] === '\u00AD') continue;
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const tops = [...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => r.top);
      if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 4) out.push(`розірване слово «${m[0]}»: ${name(e)}`);
      const r = range.getBoundingClientRect();
      if (!scroller(e) && (r.left < -1 || r.right > W + 1)) out.push(`слово за екраном «${m[0]}»: ${name(e)}`);
    }
  }
  return [...new Set(out)];
}
