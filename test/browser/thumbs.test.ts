// Thumbnails are the same 4:3 box for all page shapes. The page is scaled to cover the box and cropped from the top.
// The box is 96 by 72 in the templates list, 72 by 54 for a kept document and 48 by 36 in search results.
import { test, expect } from 'vitest';
import { render, html } from 'lit';
import '../../src/kit/ui/home.ts';
import type { ToTemplates } from '../../src/kit/ui/home.ts';
import type { ToPreview } from '../../src/kit/ui/preview.ts';
import type { ViewOpts } from '../../src/kit/core/app.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { routeHash } from '../../src/kit/core/route.ts';
import { UI } from '../../src/kit/draw/icons.ts';
import { until } from './helpers.ts';
import { remScale } from '../../src/kit/ui/zoom.ts';

/** An element's size in sixteenths of a rem at the default size (a rem is BASE × 16px, kit/ui/zoom.ts). */
const css = (r: DOMRect) => ({ width: r.width / remScale(), height: r.height / remScale() });
import '../../src/styles.css';

const SHAPES: Record<string, [number, number]> = { Letter: [85, 110], Slide: [1600, 900], Page: [400, 300], Strip: [1300, 240] };

test('in the templates list pages of all shapes fill the same 96 by 72 box', async () => {
  document.body.innerHTML = '<div id="box"></div>';
  const asked: (ViewOpts | undefined)[] = [];
  const long = 'A template whose name is far too long to sit beside a wide thumbnail on a phone, or beside one in the widest column a desktop gives it';
  const app = {
    id: 'demo',
    name: 'Demo',
    noun: 'demo',
    group: '',
    icon: UI.plus,
    blurb: '',
    blank: () => 'Letter',
    blankInTemplates: true,
    templates: async () =>
      [...Object.keys(SHAPES), long].map((name) => ({
        id: name.toLowerCase(),
        name,
        blurb: name === long ? 'And a blurb that wraps onto a second line rather than pushing the row wider' : '',
        doc: SHAPES[name] ? name : 'Strip',
      })),
    editor: async () => ({ tag: 'x' }),
    title: () => '',
    retitle: (d: string) => d,
    view: (doc: string, opts?: ViewOpts) => (asked.push(opts), [{ w: SHAPES[doc][0], h: SHAPES[doc][1], svg: '' }]),
  };
  render(html`<to-templates .app=${app}></to-templates>`, document.querySelector('#box')!);
  const el = document.querySelector<ToTemplates>('to-templates')!;
  await el.updateComplete;
  el.button.click();
  await until(() => el.dialog.open && el.listbox.querySelectorAll('.to-thumb svg').length === 5);
  const thumbs = [...el.listbox.querySelectorAll<HTMLElement>('.to-thumb')].map((x) => css(x.getBoundingClientRect()));
  expect(thumbs.map((r) => Math.round(r.width))).toEqual([96, 96, 96, 96, 96]);
  for (const r of thumbs) expect(Math.round(r.height)).toBe(72);
  // The SVG fills the box and is cropped from the top, with no empty bands.
  for (const svg of el.listbox.querySelectorAll<SVGSVGElement>('.to-thumb svg')) {
    expect(svg.getAttribute('preserveAspectRatio')).toBe('xMidYMin slice');
    const r = css(svg.getBoundingClientRect());
    expect([Math.round(r.width), Math.round(r.height)]).toEqual([94, 70]); // inside the box's 1px border
  }
  expect(asked.every((o) => o?.small && o.thumb)).toBe(true);
  // The name beside the widest one is one line, cut with an ellipsis, and nothing is wider than the list.
  const row = el.listbox.querySelectorAll<HTMLElement>('.to-option')[4];
  const name = row.querySelector<HTMLElement>('.to-option-words > span')!;
  expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
  expect(getComputedStyle(name).textOverflow).toBe('ellipsis');
  expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  el.hide();
});

test("a kept document's thumbnail is 72 by 54, or 48 by 36 in search results", async () => {
  const slide = routeHash('deck', encodeDoc('# A talk\n\nWords on a slide\n'));
  const letter = routeHash('write', encodeDoc('# A letter\n\nDear Sam,\n'));
  document.body.innerHTML = `<div style="display:flex"><to-preview hash="${slide}"></to-preview><to-preview hash="${letter}"></to-preview></div><div class="to-found" style="display:flex"><to-preview hash="${slide}"></to-preview></div>`;
  const all = [...document.querySelectorAll<ToPreview>('to-preview')];
  for (const p of all) p.draw();
  const box = (p: Element) => css(p.getBoundingClientRect());
  await until(() => all.every((p) => !!p.querySelector('svg') && p.querySelector('svg')!.getBoundingClientRect().width > 0));
  const [wide, tall, found] = all.map(box);
  expect([Math.round(wide.width), Math.round(wide.height)]).toEqual([72, 54]);
  expect([Math.round(tall.width), Math.round(tall.height)]).toEqual([72, 54]);
  expect([Math.round(found.width), Math.round(found.height)]).toEqual([48, 36]);
  // The drawing fills each box inside its 1px border.
  for (const p of all) {
    const r = css(p.querySelector('svg')!.getBoundingClientRect());
    expect([Math.round(r.width), Math.round(r.height)]).toEqual([Math.round(box(p).width) - 2, Math.round(box(p).height) - 2]);
  }
  for (const p of all) expect(p.querySelector('svg')!.getAttribute('preserveAspectRatio')).toBe('xMidYMin slice');
});
