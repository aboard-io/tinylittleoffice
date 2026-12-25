// The order of icons and emoji offered for ":word" (kit/ui/complete.ts): first a name equal to the word, then a name
// with the word in it (for an emoji also a keyword, since CLDR names 🚗 "automobile"), then a name that starts with it,
// a name with a word that starts with it, and a tag that does. Ties go to the shorter name, then by alphabet.
import { expect, test } from 'vitest';
import { completeEmoji, emojiNamed } from '../src/kit/draw/emoji.ts';
import { completeIcons, rankMatches } from '../src/kit/draw/icons-search.ts';

const e = (name: string, keywords = '') => ({ nameWords: name.split(/[ -]/), keywords: keywords.split(' ').filter(Boolean) });

test('rankMatches puts an exact name first, then words, then beginnings, then tags', () => {
  const list = [e('carrot'), e('car-front'), e('car'), e('cable-car'), e('scarf'), e('bus', 'car vehicle'), e('cat')];
  expect(rankMatches('car', list, 8).map((i) => list[i].nameWords.join('-'))).toEqual(['car', 'cable-car', 'car-front', 'carrot', 'bus']);
  expect(rankMatches('ca', list, 3).map((i) => list[i].nameWords.join('-'))).toEqual(['car', 'cat', 'carrot']);
  // A keyword typed in full counts as a name only with `alias`, which emoji use.
  expect(
    rankMatches('car', list, 8, true)
      .map((i) => list[i].nameWords.join('-'))
      .slice(0, 3),
  ).toEqual(['car', 'bus', 'cable-car']);
  // Hyphens separate the typed words. With nothing typed, nothing is found.
  expect(rankMatches('cable-c', list, 8).map((i) => list[i].nameWords.join('-'))).toEqual(['cable-car']);
  expect(rankMatches('', list, 8)).toEqual([]);
  expect(rankMatches('-', list, 8)).toEqual([]);
});

test('rankMatches gives ties the same order whatever the order of the input', () => {
  const names = ['cat', 'can', 'car', 'cable', 'camera', 'cap', 'cab', 'castle', 'calendar', 'cake'];
  const want = ['cab', 'can', 'cap', 'car', 'cat', 'cake', 'cable', 'camera', 'castle', 'calendar'];
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let run = 0; run < 20; run++) {
    const shuffled = [...names].sort(() => random() - 0.5);
    const list = shuffled.map((n) => e(n));
    expect(
      rankMatches('ca', list, 10).map((i) => shuffled[i]),
      shuffled.join(' '),
    ).toEqual(want);
  }
});

test('completeIcons and completeEmoji find ":ca" and ":car"', () => {
  expect(completeIcons('ca').slice(0, 2)).toEqual(['car', 'cat']);
  expect(completeIcons('car')[0]).toBe('car');
  expect(completeIcons('thumbs-up')).toEqual(['thumbs-up']);
  expect(completeEmoji('car', 4)).toContain('🚗');
  expect(completeEmoji('cat')[0]).toBe('🐈');
  expect(completeEmoji('heart')).toContain('❤️');
  expect(completeEmoji('ca', 8).length).toBe(8);
  expect(emojiNamed('red-heart')).toBe('❤️');
  expect(emojiNamed('Automobile')).toBe('🚗');
  expect(emojiNamed('nosuchthing')).toBe('');
});
