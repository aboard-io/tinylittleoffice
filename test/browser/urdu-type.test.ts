// Under :lang(ur) the stylesheet uses the device's Nastaliq font first, with the Arabic fonts as a fallback, and a
// taller line height for its taller letters. Arabic is unchanged.
import { test, expect, afterEach } from 'vitest';
import '../../src/styles.css';

afterEach(() => {
  document.documentElement.lang = 'en';
});

const style = (lang: string) => {
  document.documentElement.lang = lang;
  const body = getComputedStyle(document.body);
  const label = getComputedStyle(document.documentElement).getPropertyValue('--to-line-label').trim();
  return { font: body.fontFamily, line: parseFloat(body.lineHeight) / parseFloat(body.fontSize), label };
};

test('Urdu uses Nastaliq first and taller lines for text and labels', () => {
  const ur = style('ur');
  expect(ur.font).toMatch(/^"?Noto Nastaliq Urdu"?, "?Urdu Typesetting"?, "?Jameel Noori Nastaleeq"?, "?Awami Nastaliq"?, system-ui/);
  expect(ur.line).toBeCloseTo(1.9, 2);
  expect(ur.label).toBe('1.6');
});

test('Arabic and English use IBM Plex and the normal line height', () => {
  for (const lang of ['ar', 'en']) {
    const s = style(lang);
    expect(s.font, lang).toMatch(/^"?IBM Plex Sans"?, /);
    expect(s.line, lang).toBeCloseTo(1.5, 2);
    expect(s.label, lang).toBe('1.25');
  }
});

// A footnote's text (<to-text class="to-note-words">) uses the body's line height token, so that Nastaliq's descenders
// are not cut off.
const noteLine = (lang: string) => {
  document.documentElement.lang = lang;
  const words = document.createElement('to-text');
  words.className = 'to-note-words';
  const tx = document.createElement('div');
  tx.className = 'tx';
  words.append(tx);
  const note = document.createElement('div');
  note.className = 'to-note';
  note.append(words);
  document.body.append(note);
  const s = getComputedStyle(tx);
  const line = parseFloat(s.lineHeight) / parseFloat(s.fontSize);
  note.remove();
  return line;
};

test("a footnote's text has a line height of 1.9 in Urdu, and the body's elsewhere", () => {
  expect(noteLine('ur')).toBeCloseTo(1.9, 2);
  for (const lang of ['ar', 'en']) expect(noteLine(lang), lang).toBeCloseTo(1.5, 2);
});
