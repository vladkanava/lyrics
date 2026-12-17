import { describe, expect, it } from 'vitest';
import { buildCues, cueAt, isLrc, lrcMeta, parseLrc, stripLrc, toLrc } from '../../src/core/lrc';

describe('LRC', () => {
  it('читає різні формати часу, повтори й порядок', () => {
    const l = parseLrc('[ti:Тест]\r\n[00:10.5]Другий\n[00:01.25][01:02:50]Перший\n[00:20]Третій\nбез часу');
    expect(l.map((x) => [x.time, x.text])).toEqual([[1.25, 'Перший'], [10.5, 'Другий'], [20, 'Третій'], [62.5, 'Перший']]);
  });
  it('враховує тег offset: плюс показує раніше', () => {
    expect(parseLrc('[offset:+500]\n[00:10.00]а')[0].time).toBeCloseTo(9.5);
    expect(parseLrc('[offset:-500]\n[00:10.00]а')[0].time).toBeCloseTo(10.5);
  });
  it('прибирає позначки окремих слів', () => {
    expect(parseLrc('[00:01.00]<00:01.00> сніг <00:01.50> падає')[0].text).toBe('сніг падає');
  });
  it('відрізняє LRC від звичайного тексту', () => {
    expect(isLrc('[ti:х]\n[00:01.00]а')).toBe(true);
    expect(isLrc('просто слова\n[Приспів]\nще слова')).toBe(false);
  });
  it('запис і читання дають те саме', () => {
    const lines = [{ time: 1.23, text: 'а' }, { time: 59.999, text: '' }, { time: 725.5, text: 'б' }];
    const back = parseLrc(toLrc(lines, { title: 'Т' }));
    expect(back.map((x) => x.text)).toEqual(['а', '', 'б']);
    expect(back[1].time).toBe(60);
    expect(back[2].time).toBe(725.5);
  });
  it('теги й голі слова', () => {
    const t = '[ti:Назва]\n[ar: Гурт ]\n[00:01.00]слово\n\n\n\n[00:02.00]два';
    expect(lrcMeta(t)).toEqual({ title: 'Назва', artist: 'Гурт', album: '' });
    expect(stripLrc(t)).toBe('слово\n\nдва');
  });
});

describe('паузи', () => {
  it('вступ, позначений програш і кінець', () => {
    const c = buildCues(parseLrc('[00:08.00]раз\n[00:11.00]два\n[00:14.00]\n[00:24.00]три\n[00:28.00]'));
    expect(c.map((x) => [x.kind, x.start, x.end])).toEqual([
      ['gap', 0, 8], ['line', 8, 11], ['line', 11, 14], ['gap', 14, 24], ['line', 24, Infinity],
    ]);
  });
  it('короткі паузи крапок не дають', () => {
    const c = buildCues(parseLrc('[00:01.00]раз\n[00:03.00]\n[00:05.00]два'));
    expect(c.map((x) => x.kind)).toEqual(['line', 'line']);
    expect(c[0].end).toBe(5);
  });
  it('довга тиша без позначки теж стає паузою', () => {
    const c = buildCues(parseLrc('[00:01.00]коротко\n[00:30.00]далі'));
    expect(c[1].kind).toBe('gap');
    expect(c[1].start).toBeGreaterThan(3);
    expect(c[1].end).toBe(30);
  });
  it('знаходить поточний елемент', () => {
    const c = buildCues(parseLrc('[00:01.00]а\n[00:02.00]б\n[00:03.00]в'));
    expect([0, 1, 1.99, 2, 99].map((t) => cueAt(c, t))).toEqual([-1, 0, 0, 1, 2]);
  });
  it('порожній ввід', () => {
    expect(buildCues([])).toEqual([]);
    expect(buildCues(parseLrc('[00:01.00]\n[00:02.00]'))).toEqual([]);
  });
});
