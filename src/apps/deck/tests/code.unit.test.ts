// Code on slides under Node: drawn in the monospaced font, measured at its width so that text still fits, and exported
// to PowerPoint.
import { strFromU8, unzipSync } from 'fflate';
import { expect, test } from 'vitest';
import { parseInline } from '../../../doc/index.ts';
import { MONO, monoWidth, textWidth } from '../../../kit/draw/draw.ts';
import deck from '../def.ts';
import { measureDeck } from '../lint.ts';
import { deckToPptx } from '../pptx.ts';
import { line, spansOf, wrap } from '../view.ts';

const ctx = { def: deck, title: 'Test', link: 'https://tinylittleoffice.com/#/v1/deck/rAbc' };

test('a code span is drawn in the monospaced font and measured wider', () => {
  const spans = spansOf(parseInline('run `npx tinylittleoffice link` now'));
  expect(spans).toStrictEqual([{ t: 'run ' }, { t: 'npx tinylittleoffice link', c: true }, { t: ' now' }]);
  const svg = line(0, 20, spans, { px: 20 });
  expect(svg).toContain(`<tspan font-family="${MONO.replace(/"/g, '&quot;')}">npx tinylittleoffice link</tspan>`);
  expect(svg).toContain('>run <tspan');
  // Plex Mono is 0.6em per character, wider than the sans estimate, so text that fits one line in the sans wraps as
  // code.
  const words = 'npx tinylittleoffice link';
  expect(monoWidth(words, 20)).toBeGreaterThan(textWidth(words, 20));
  const max = textWidth(words, 20) + 1;
  expect(wrap([{ t: words }], max, 20)).toHaveLength(1);
  expect(wrap([{ t: words, c: true }], max, 20).length).toBeGreaterThan(1);
});

test('a bullet of code is set smaller or on more lines than the same text in sans', () => {
  const said = 'run the command that turns a document into a link and prints it for you to paste anywhere at all';
  const plain = measureDeck(`## Commands\n\n- ${said}\n- ${said}\n- ${said}\n`)[0].body;
  const code = measureDeck(`## Commands\n\n- \`${said}\`\n- \`${said}\`\n- \`${said}\`\n`)[0].body;
  expect(code.px < plain.px || code.lines > plain.lines).toBe(true);
});

test('PowerPoint sets code in Courier New, which all versions have', () => {
  const files = unzipSync(deckToPptx('## Install\n\n- run `npx tlo` now\n', ctx));
  const slide = strFromU8(files['ppt/slides/slide1.xml']);
  expect(slide).toMatch(/<a:rPr [^>]*><a:latin typeface="Courier New"\/><\/a:rPr><a:t>npx tlo<\/a:t>/);
  expect(slide).not.toMatch(/<a:latin typeface="Courier New"\/><\/a:rPr><a:t>run /);
});
