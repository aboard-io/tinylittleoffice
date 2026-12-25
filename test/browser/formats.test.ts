// All export formats of all apps (formatsOf in kit/file/exports.ts) build a file of the right type from a blank
// document. This includes the ones that need the browser's canvas: PDF, PNG, GIF, WebM and a slide's pictures.
import { test, expect } from 'vitest';
import { apps } from '../../src/kit/core/apps.ts';
import { fileOf, formatsOf, formatsReady, htmlOf, printHtml } from '../../src/kit/file/exports.ts';
import { pageSvg } from '../../src/kit/draw/draw.ts';
import { looksLike } from '../formats-bytes.ts';

test('all formats of all apps build a blank document into a file of their type', async () => {
  const seen: string[] = [];
  for (const def of apps()) {
    // Some formats, such as WebM, ask whether the browser supports them. Chromium does.
    await formatsReady(def);
    for (const f of formatsOf(def)) {
      const made = await fileOf(f, { doc: def.blank(), ctx: { def, title: '', link: `${location.origin}/#/v1/${def.id}` } });
      expect(made.mime, `${def.id}.${f.ext}`).toBe(f.mime);
      expect(made.name.endsWith(`.${f.ext}`), `${def.id}.${f.ext}`).toBe(true);
      expect(looksLike(f.mime, made.data), `${def.id}.${f.ext}`).toBe(true);
      seen.push(`${def.id}.${f.ext}`);
    }
  }
  expect(seen).toEqual(expect.arrayContaining(['write.pdf', 'write.png', 'write.docx', 'anim.gif', 'anim.webm', 'deck.pptx', 'deck.webm', 'deck.zip', 'sheet.chart.png', 'draw.tile.png']));
}, 120_000);

test('each page of an export has its alt text, and no picture has two roles', () => {
  const pages = [
    { w: 100, h: 80, svg: '', alt: 'A bar chart of rain by month' },
    { w: 100, h: 80, svg: '', alt: 'A map of the route' },
    { w: 100, h: 80, svg: '' },
  ];
  for (const made of [htmlOf(pages, 'The trip'), printHtml(pages, 'The trip')]) {
    const svgs = new DOMParser().parseFromString(made, 'text/html').querySelectorAll('svg');
    expect([...svgs].map((s) => s.getAttribute('aria-label'))).toEqual(['A bar chart of rain by month', 'A map of the route', 'The trip']);
    for (const tag of made.match(/<svg [^>]*>/g)!) expect(tag.match(/ role=/g)?.length ?? 0, tag).toBeLessThanOrEqual(1);
  }
  // A role given by the caller replaces the default one.
  expect(pageSvg(pages[0], 'role="img" aria-label="Side 1"').match(/ role=/g)).toHaveLength(1);
});
