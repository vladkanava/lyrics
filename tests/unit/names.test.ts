import { describe, expect, it } from 'vitest';
import { artistSimilarity, cleanTitle, parseFileName, skeleton, songKey, titleSimilarity, toCyrillic, toLatin, versionTags } from '../../src/core/names';

describe('назви', () => {
  it.each([
    ['Пісня (feat. Хтось)', 'Пісня'],
    ['Song - Remastered 2011', 'Song'],
    ['Song (2009 Remaster)', 'Song'],
    ['Song [Official Video]', 'Song'],
    ['Song - Radio Edit', 'Song'],
    ['Song ft. Someone', 'Song'],
    ['Song (Live)', 'Song (Live)'],
    ['Song - Live at Arena', 'Song - Live at Arena'],
    ['(Не)справжня', '(Не)справжня'],
    ['Пісня (Прем’єра 2024)', 'Пісня'],
    ['Ніч (Частина друга)', 'Ніч (Частина друга)'],
    ['Feature', 'Feature'],
    ['Mono', 'Mono'],
  ])('%s → %s', (a, b) => expect(cleanTitle(a)).toBe(b));

  it.each([
    ['5 vymir', '5 Вимір'], ['Okean Elzy', 'Океан Ельзи'], ['Skryabin', 'Скрябін'], ['Boombox', 'Бумбокс'], ['Obiymy', 'Обійми'],
    ['Bez boyu', 'Без бою'], ['Zhadan i Sobaky', 'Жадан і Собаки'], ['Druha Rika', 'Друга Ріка'], ['Druga Rika', 'Друга Ріка'],
    ['Shchedryk', 'Щедрик'], ['Kvitka', 'Квітка'], ['Antytila', 'Антитіла'], ['Yuliya', 'Юлія'], ["Dyvna rich'", 'Дивна річ'],
  ])('%s ≈ %s', (a, b) => expect(titleSimilarity(a, b)).toBeGreaterThan(0.85));

  it('різні назви лишаються різними', () => {
    expect(titleSimilarity('Стіна', 'Весна')).toBeLessThan(0.72);
    expect(titleSimilarity('Вікна', 'Війна')).toBeLessThan(0.85);
  });
  it('транслітерація в обидва боки', () => {
    expect(toCyrillic('5 vymir')).toBe('5 вимір');
    expect(toCyrillic('obiymy')).toBe('обійми');
    expect(toCyrillic('bez boyu')).toBe('без бою');
    expect(toLatin('Вимір')).toBe('Vymir');
    expect(toLatin('Їжак і Юля')).toBe('Yizhak i Yulia');
  });
  it('виконавці у складі інших', () => {
    expect(artistSimilarity(['Гурт А'], 'Hurt A feat. Хтось')).toBeGreaterThan(0.9);
    expect(artistSimilarity(['Інший'], 'Гурт А')).toBeLessThan(0.5);
    expect(artistSimilarity(['The Band'], 'Band')).toBe(1);
  });
  it('ключ не залежить від запису', () => {
    expect(songKey('5 Вимір (Remastered)', 'Океан Ельзи')).toBe(songKey('5 vymir', 'Okean Elzy'));
    expect(skeleton('')).toBe('');
  });
  it('версії', () => {
    expect([...versionTags('Пісня (наживо)')]).toEqual(['live']);
    expect([...versionTags('Song - Acoustic Remix')].sort()).toEqual(['acoustic', 'remix']);
    expect([...versionTags('Alive')]).toEqual([]);
  });
  it.each([
    ['01. Гурт - Пісня.mp3', 'Гурт', 'Пісня'], ['Гурт – Пісня.flac', 'Гурт', 'Пісня'], ['5 vymir.mp3', '', '5 vymir'], ['03 Пісня.m4a', '', 'Пісня'],
    ['01 - Гурт - Пісня.mp3', 'Гурт', 'Пісня'], ['Hurt_-_Pisnia.lrc', 'Hurt', 'Pisnia'],
  ])('файл %s', (f, artist, title) => expect(parseFileName(f)).toEqual({ artist, title }));
});
