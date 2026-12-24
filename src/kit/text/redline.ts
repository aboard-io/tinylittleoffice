/**
 * Draws tracked changes and comments over the text editor (docs/library.md, Tracked changes and comments for a host),
 * from what kit/text/changes.ts tracked. The document and the editor's text are not changed.
 *
 * - The words each person added are highlighted in their color, and the words they restyled have a dotted underline.
 *   These are CSS Custom Highlights over the editor's text.
 * - Brackets, the author's initials and deleted words are the editor's ghosts (kit/text/text.ts Ghost).
 * - A comment's words are found by its quote and highlighted, and their position is measured for a note beside them.
 *
 * Highlights are registered for the whole page, so their names have a prefix (PREFIX): "tlo-by-0" for the first
 * person's words, "tlo-by-fmt-0" for their restyling, "tlo-by-comment" for comments. Only the default prefix is
 * styled (src/styles/changes.css); a host with its own prefix styles it. A browser without highlights still shows the
 * ghosts.
 */
import type { Block } from '../../doc/index.ts';
import type { Ghost, ToText } from './text.ts';
import { diffLines } from './diff.ts';
import { isHead, textOf, type Tok, type Tracked } from './changes.ts';

/** The first six people's colors, by their place in `order`: the Okabe–Ito palette, as in the charts. */
export const COLORS = ['#0072b2', '#d55e00', '#009e73', '#a05ca8', '#56b4e9', '#b3261e'];
/** The default prefix of the highlights' names. */
export const PREFIX = 'tlo-by-';

/** An OKLCH color (lightness 0 to 1, chroma, hue in degrees) as sRGB hex. The chroma is lowered until sRGB can show it. */
function oklchHex(l: number, c: number, h: number): string {
  for (let chroma = c; ; chroma -= 0.005) {
    const [a, b] = [chroma * Math.cos((h * Math.PI) / 180), chroma * Math.sin((h * Math.PI) / 180)];
    const [lc, mc, sc] = [l + 0.3963377774 * a + 0.2158037573 * b, l - 0.1055613458 * a - 0.0638541728 * b, l - 0.0894841775 * a - 1.291485548 * b].map((x) => x ** 3);
    const rgb = [4.0767416621 * lc - 3.3077115913 * mc + 0.2309699292 * sc, -1.2684380046 * lc + 2.6097574011 * mc - 0.3413193965 * sc, -0.0041960863 * lc - 0.7034186147 * mc + 1.707614701 * sc];
    if (chroma > 0 && rgb.some((x) => x < -0.0001 || x > 1.0001)) continue;
    const gamma = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)));
    return `#${rgb.map((x) => gamma(x).toString(16).padStart(2, '0')).join('')}`;
  }
}
/** A color's relative luminance (WCAG). */
function luminance(hex: string): number {
  const lin = (i: number) => {
    const x = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(0) + 0.7152 * lin(1) + 0.0722 * lin(2);
}
/** The contrast ratio of two luminances (WCAG, 1 to 21). */
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** The luminance of the paper in the light and dark themes: white, and hsl(240 5.3% 12.5%) (--to-paper in src/styles/tokens.css). */
const PAPERS = [1, luminance('#1e1e22')];

/** A color mixed toward black (`to` 0) or white (`to` 255) by `t`, from 0 to 1. */
const toward = (hex: string, to: number, t: number) =>
  `#${[0, 1, 2]
    .map((i) =>
      Math.round(parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16) * (1 - t) + to * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** The color nearest `hex` whose text has a contrast of 4.5:1 on the paper: mixed toward black on light paper, toward white on dark. */
function readable(hex: string, paper: number): string {
  for (let t = 0; t < 1; t += 0.02) {
    const c = toward(hex, paper > 0.5 ? 0 : 255, t);
    if (contrast(luminance(c), paper) >= 4.5) return c;
  }
  return paper > 0.5 ? '#000000' : '#ffffff';
}
const memo = new Map<number, string>();
/**
 * The color of place `i` among a host's people, as a CSS `light-dark()` that follows the page's `color-scheme`. The
 * first six are COLORS. Later ones turn the hue by the golden angle and use one of three depths, so neighbors differ.
 * Text in the color has a contrast of 4.5:1 in both themes.
 */
export function colorAt(i: number): string {
  const known = memo.get(i);
  if (known) return known;
  let pair: [string, string];
  if (i < COLORS.length) pair = [readable(COLORS[i], PAPERS[0]), readable(COLORS[i], PAPERS[1])];
  else {
    const n = i - COLORS.length;
    const hue = (25 + n * 137.508) % 360;
    // The depth rotates too, so that two similar hues differ in it.
    let light = [0.56, 0.44, 0.34][n % 3];
    while (contrast(luminance(oklchHex(light, 0.15, hue)), PAPERS[0]) < 4.5) light -= 0.01;
    let dark = [0.72, 0.84, 0.64][n % 3];
    while (contrast(luminance(oklchHex(dark, 0.13, hue)), PAPERS[1]) < 4.5) dark += 0.01;
    pair = [oklchHex(light, 0.15, hue), oklchHex(dark, 0.13, hue)];
  }
  const out = `light-dark(${pair[0]}, ${pair[1]})`;
  memo.set(i, out);
  return out;
}

/** A stable hash of a string (FNV-1a). */
function hashOf(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
/** A person's place in the host's `order`. Someone not in it gets a later place from a hash of their name, so their color is always the same. */
export const slotOf = (who: string, order: readonly string[] = []): number => {
  const at = order.indexOf(who);
  return at >= 0 ? at : Math.max(order.length, COLORS.length) + (hashOf(who) % 64);
};
/** A person's color, by their place (slotOf, colorAt). */
export const colorOf = (who: string, order: readonly string[] = []): string => colorAt(slotOf(who, order));

/** The names of the highlights painted under each prefix, for removing them. */
const painted = new Map<string, Set<string>>();
/** The places for which the page already has a CSS rule, under the default prefix. */
const ruled = new Set<number>();
function ruleFor(slot: number) {
  if (ruled.has(slot) || typeof document === 'undefined') return;
  ruled.add(slot);
  const c = colorAt(slot);
  let sheet = document.querySelector<HTMLStyleElement>('style[data-to-by]');
  if (!sheet) {
    sheet = Object.assign(document.createElement('style'), { textContent: '' });
    sheet.dataset.toBy = '';
    document.head.append(sheet);
  }
  sheet.textContent += `@layer kit { ::highlight(${PREFIX}${slot}) { background-color: color-mix(in srgb, ${c} 20%, transparent); text-decoration: underline ${c}; } ::highlight(${PREFIX}fmt-${slot}) { text-decoration: underline dotted ${c}; } }\n`;
}

/** What the drawing needs from a <to-text>: its blocks, a position as a DOM point, and each block's element. */
export type Painted = Pick<ToText, 'model' | 'domPoint' | 'blockEls'>;
/** The <to-text> that holds a mounted Word Processor's document, or null. */
export const wordsOf = (editor: Element): ToText | null => editor.querySelector<ToText>('to-text[shape="doc"]');

/**
 * Each person's initials, by their id in the versions (Step's `author`, an email): the first letters of their first
 * and last names, with more letters where two would match. Without a name, those of the email.
 */
export function initialsOf(people: { email: string; name: string }[]): Map<string, string> {
  const base = (name: string, n: number) => {
    const words = name.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    const first = [...words[0]].slice(0, n).join('');
    return (words.length > 1 ? first + [...words.at(-1)!][0] : first).toUpperCase();
  };
  const out = new Map<string, string>();
  for (const p of people) {
    let n = 1;
    let ini = base(p.name || p.email, n);
    while ([...out.values()].includes(ini) && n < 4) ini = base(p.name || p.email, ++n);
    out.set(p.email, ini);
  }
  return out;
}

const supported = () => typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight !== 'undefined';

/** Removes the highlights that paint made under this prefix. */
export function unpaint(prefix = PREFIX) {
  if (supported()) for (const h of painted.get(prefix) ?? []) CSS.highlights.delete(h);
  painted.delete(prefix);
}

const liveText = (b: Tracked) =>
  b.toks
    .filter((x) => !x.del)
    .map((x) => x.t)
    .join('');

/**
 * Pairs the tracked blocks that still stand with the editor's blocks that have the same text. Each has the deleted
 * blocks before it. Deleted blocks at the end are in `after`, which follows the last pair, or comes before the first
 * block when nothing is paired.
 */
function pairsOf(tracked: Tracked[], blocks: readonly Block[], settled: (id: string) => boolean) {
  const standing: { b: Tracked; gone: Tracked[] }[] = [];
  let gone: Tracked[] = [];
  for (const b of tracked) {
    if (isHead(b)) continue;
    if (b.del) {
      if (!b.delId || !settled(b.delId)) gone.push(b);
    } else (standing.push({ b, gone }), (gone = []));
  }
  const pairs: { b: Tracked; gone: Tracked[]; at: number; after: Tracked[] }[] = [];
  let i = 0;
  let j = 0;
  for (const c of diffLines(
    standing.map((st) => liveText(st.b)),
    blocks.map((b) => textOf(b)),
  )) {
    if (c.kind === ' ') pairs.push({ ...standing[i++], at: j++, after: [] });
    else if (c.kind === '-') i++;
    else j++;
  }
  if (gone.length) {
    if (pairs.length) pairs.at(-1)!.after = gone;
    else if (blocks.length) pairs.push({ b: { kind: 'p', toks: [] }, gone, at: 0, after: [] });
  }
  return pairs;
}

/** One person's edit in a block: changes with only spaces between them, from token `first` to `last`. */
interface Edit {
  ids: string[];
  who: string;
  first: number;
  last: number;
  /** Whether the edit rejects someone's change or restores deleted words. The label says so. */
  how?: 'rejection' | 'restore';
}
/** The open change a token is part of, and its author. */
function changeAt(tok: Tok, settled: (id: string) => boolean): { id: string; who: string; also?: string } | null {
  // Added by one person and deleted by another: the deletion, with the addition in `also`.
  if (tok.del) return tok.delId && !settled(tok.delId) ? { id: tok.delId, who: tok.del, ...(tok.insId && !settled(tok.insId) ? { also: tok.insId } : {}) } : null;
  if (tok.insId && tok.ins && !settled(tok.insId)) return { id: tok.insId, who: tok.ins };
  if (tok.fmtId && tok.fmt && !settled(tok.fmtId)) return { id: tok.fmtId, who: tok.fmt };
  return null;
}
/** A block's edits in order. One person's changes with only spaces between them are joined. A restyled block is one edit over all of it. */
function editsIn(b: Tracked, settled: (id: string) => boolean): Edit[] {
  const edits: Edit[] = [];
  let open: Edit | null = null;
  let gap = '';
  b.toks.forEach((tok, i) => {
    const ch = changeAt(tok, settled);
    if (!ch) {
      if (open) gap += tok.t;
      return;
    }
    if (open && open.who === ch.who && !gap.trim()) {
      if (!open.ids.includes(ch.id)) open.ids.push(ch.id);
      open.last = i;
    } else edits.push((open = { ids: [ch.id], who: ch.who, first: i, last: i }));
    if (ch.also && !open.ids.includes(ch.also)) open.ids.push(ch.also);
    if (tok.rejected) open.how = 'rejection';
    else if (tok.restored && !open.how) open.how = 'restore';
    gap = '';
  });
  // A restored block is one edit over all of it, around the edits inside.
  if (b.restored && b.insId && b.ins && !settled(b.insId) && b.toks.length) edits.unshift({ ids: [b.insId], who: b.ins, first: 0, last: b.toks.length - 1, how: 'restore' });
  if (b.fmtId && b.fmt && !settled(b.fmtId) && b.toks.length) {
    const whole = edits.length === 1 && edits[0].who === b.fmt && edits[0].first === 0 && edits[0].last === b.toks.length - 1;
    if (whole) edits[0].ids.unshift(b.fmtId);
    else edits.unshift({ ids: [b.fmtId], who: b.fmt, first: 0, last: b.toks.length - 1 });
  }
  return edits;
}

/**
 * How the ghosts show a person, by their id: color, initials and name. Also whether an edit waits for this reader,
 * whose label is then filled, and the host's words in its language.
 */
export interface Drawing {
  color(who: string): string;
  initials(who: string): string;
  name(who: string): string;
  accepted(ids: string[]): boolean;
  /** The tooltip of a deleted word, for a name. */
  takenOutBy(name: string): string;
  /** What is said beside the label of a changed card (a table, an embedded document, a rule). */
  cardChanged: string;
  /** What a label says after the initials for a rejection and for restored words. */
  rejected: string;
  restored: string;
}

const TEXT = /^(p|h[1-6]|li\d+o?|quote)$/;

/**
 * The ghosts of each block: brackets in the author's color around an edit, a label with their initials after the
 * opening one, and the deleted words struck through. A deleted paragraph is a line of its own. A label's ghost is
 * named "edit:" and the ids of its changes, and `covers` is the edit's range, for Alt+Enter ("text-ghost"). Settled
 * changes are not drawn.
 */
export function ghostsOf(tracked: Tracked[], blocks: readonly Block[], settled: (id: string) => boolean, d: Drawing): Map<number, Ghost[]> {
  const out = new Map<number, Ghost[]>();
  const lozenge = (ids: string[], who: string, how?: 'rejection' | 'restore') => ({
    text: `${d.initials(who)}${how === 'rejection' ? ` ${d.rejected}` : how === 'restore' ? ` ${d.restored}` : ''}`,
    cls: `tx-loz${d.accepted(ids) ? '' : ' tx-loz-waiting'}`,
    id: `edit:${ids.join(' ')}`,
    title: d.name(who),
    style: `--c: ${d.color(who)}`,
  });
  for (const { b, gone, at, after } of pairsOf(tracked, blocks, settled)) {
    const list: Ghost[] = [];
    let order = 0;
    const put = (g: Omit<Ghost, 'order'>) => list.push({ ...g, order: order++ });
    // A deleted paragraph: a line of its own with brackets and a label, before a block or after the last one.
    const goneLine = (g: Tracked, offset: number, last = false) =>
      put({
        offset,
        text: '',
        block: true,
        ...(last ? { after: true as const } : {}),
        cls: last ? 'tx-gone tx-gone-after' : 'tx-gone',
        style: `--c: ${d.color(g.del!)}`,
        parts: [
          { text: '[', cls: 'tx-br' },
          // It covers the start of the block, so Alt+Enter there finds it if nothing is nearer.
          { ...lozenge([g.delId ?? ''], g.del!, g.rejected ? 'rejection' : undefined), covers: [offset, offset] },
          { text: liveText(g), cls: 'tx-out', title: d.takenOutBy(d.name(g.del!)) },
          { text: ']', cls: 'tx-br' },
        ],
      });
    const end = liveText(b).length;
    for (const g of gone) goneLine(g, 0);
    for (const g of after) goneLine(g, end, true);
    // A card has no text in the editor, so its changes are one bracket per person at its head.
    if (!TEXT.test(b.kind)) {
      const who = new Map<string, string[]>();
      const add = (id?: string, person?: string) => id && person && !settled(id) && (who.get(person) ?? who.set(person, []).get(person)!).push(id);
      add(b.insId, b.ins);
      add(b.fmtId, b.fmt);
      for (const tok of b.toks) {
        if (tok.del) add(tok.delId, tok.del);
        else (add(tok.insId, tok.ins), add(tok.fmtId, tok.fmt));
      }
      for (const [person, ids] of who)
        put({
          offset: 0,
          text: '',
          tag: 'span',
          cls: 'tx-card-change',
          parts: [
            { text: '[', cls: 'tx-br', style: `--c: ${d.color(person)}` },
            lozenge([...new Set(ids)], person),
            { text: d.cardChanged, cls: 'tx-card-said' },
            { text: ']', cls: 'tx-br', style: `--c: ${d.color(person)}` },
          ],
        });
      if (list.length) out.set(at, list);
      continue;
    }
    const edits = editsIn(b, settled);
    // An empty line that was added has only its brackets and label.
    if (!b.toks.length && b.insId && b.ins && !settled(b.insId)) edits.push({ ids: [b.insId], who: b.ins, first: -1, last: -1, ...(b.restored ? { how: 'restore' as const } : {}) });
    if (edits.some((e) => e.first < 0)) {
      const e = edits.find((x) => x.first < 0)!;
      put({ offset: 0, text: '[', tag: 'span', cls: 'tx-br', style: `--c: ${d.color(e.who)}` });
      put({ offset: 0, tag: 'span', ...lozenge(e.ids, e.who, e.how), covers: [0, 0] });
      put({ offset: 0, text: ']', tag: 'span', cls: 'tx-br', style: `--c: ${d.color(e.who)}` });
    }
    // Edits can share a first or last word. The wider one opens first and closes last, so the brackets nest.
    const span = (e: Edit) => e.last - e.first;
    const group = (list: Edit[], key: (e: Edit) => number) => {
      const m = new Map<number, Edit[]>();
      for (const e of list) m.set(key(e), [...(m.get(key(e)) ?? []), e]);
      return m;
    };
    const opens = group(
      [...edits].sort((a, b) => span(b) - span(a)),
      (e) => e.first,
    );
    const closes = group(
      [...edits].sort((a, b) => span(a) - span(b)),
      (e) => e.last,
    );
    // Where each token begins in the text, without the deleted ones, for `covers`.
    const starts: number[] = [];
    b.toks.reduce((at, tok, i) => ((starts[i] = at), tok.del ? at : at + tok.t.length), 0);
    const covers = (e: Edit): [number, number] => [starts[e.first], starts[e.last] + (b.toks[e.last].del ? 0 : b.toks[e.last].t.length)];
    let off = 0;
    b.toks.forEach((tok, i) => {
      for (const e of opens.get(i) ?? []) {
        put({ offset: off, text: '[', tag: 'span', cls: 'tx-br', style: `--c: ${d.color(e.who)}` });
        put({ offset: off, tag: 'span', ...lozenge(e.ids, e.who, e.how ?? (b.rejected && b.fmtId && e.ids.includes(b.fmtId) ? 'rejection' : undefined)), covers: covers(e) });
      }
      if (tok.del) {
        if (tok.delId && !settled(tok.delId)) {
          const last = list.at(-1);
          if (last && !last.tag && !last.block && last.id === tok.delId && last.offset === off) last.text += tok.t;
          else put({ offset: off, text: tok.t, id: tok.delId, cls: 'tx-out', title: d.takenOutBy(d.name(tok.del)) });
        }
      } else off += tok.t.length;
      for (const c of closes.get(i) ?? []) put({ offset: off, text: ']', tag: 'span', cls: 'tx-br', style: `--c: ${d.color(c.who)}` });
    });
    if (list.length) out.set(at, list);
  }
  return out;
}

/**
 * Highlights the words each person added, and underlines those they restyled. Draw the ghosts first and await them
 * (showGhosts), because drawing them moves the text that the ranges are in. `order` is the list of people, whose
 * places give the colors, or a function that returns a person's place. A `settled` change is not painted. The
 * highlights are named `<prefix><place>` and `<prefix>fmt-<place>`. Under the default prefix the page gets a CSS rule
 * for each.
 */
export function paint(text: Painted, tracked: Tracked[], order: readonly string[] | ((who: string) => number), settled: (id: string) => boolean = () => false, prefix = PREFIX) {
  if (!supported()) return;
  const put = new Map<number, Range[]>();
  const styled = new Map<number, Range[]>();
  const slot = typeof order === 'function' ? order : (who: string) => slotOf(who, order);
  const into = (m: Map<number, Range[]>, who: string, r: Range) => {
    const k = slot(who);
    m.set(k, [...(m.get(k) ?? []), r]);
  };
  const range = (block: number, from: number, to: number): Range | null => {
    const s = text.domPoint({ block, offset: from });
    const e = text.domPoint({ block, offset: to });
    if (!s || !e) return null;
    try {
      const r = document.createRange();
      r.setStart(s[0], s[1]);
      r.setEnd(e[0], e[1]);
      // A word's first position reads as the end of what comes before it, a ghost included. So the range is set one
      // character in and then moved back by one.
      if (to > from) {
        const inside = text.domPoint({ block, offset: from + 1 });
        if (inside && inside[0].nodeType === Node.TEXT_NODE && inside[1] >= 1) r.setStart(inside[0], inside[1] - 1);
      }
      return r;
    } catch {
      return null; // The text changed since. The next draw corrects it.
    }
  };
  for (const { b, at } of pairsOf(tracked, text.model, settled)) {
    let off = 0;
    const whole = b.fmtId && b.fmt && !settled(b.fmtId) ? b.fmt : '';
    const back = b.restored && b.insId && b.ins && !settled(b.insId) ? b.ins : '';
    for (const tok of b.toks) {
      if (tok.del) continue;
      const end = off + tok.t.length;
      // Spaces are included, so a run of typing is one unbroken highlight.
      if ((tok.ins && tok.insId && !settled(tok.insId)) || back) {
        const r = range(at, off, end);
        if (r) into(put, tok.ins && tok.insId && !settled(tok.insId) ? tok.ins : back, r);
      } else if ((tok.fmt && tok.fmtId && !settled(tok.fmtId)) || whole) {
        const r = range(at, off, end);
        if (r) into(styled, tok.fmt && tok.fmtId && !settled(tok.fmtId) ? tok.fmt : whole, r);
      }
      off = end;
    }
  }
  const names = new Set<string>();
  for (const [m, name] of [
    [put, (k: number) => `${prefix}${k}`],
    [styled, (k: number) => `${prefix}fmt-${k}`],
  ] as const)
    for (const [k, ranges] of m) {
      if (prefix === PREFIX) ruleFor(k);
      names.add(name(k));
      CSS.highlights.set(name(k), new Highlight(...ranges));
    }
  for (const old of painted.get(prefix) ?? []) if (!names.has(old)) CSS.highlights.delete(old);
  painted.set(prefix, names);
}

/** Where a comment's words are: their paragraph, measured from the top of `frame`. */
export interface Pinned {
  id: string;
  top: number;
}

/** Where a quote is now: at the place it was taken from if the words are still there, or the occurrence nearest to it, or the first. */
function placeOf(blocks: string[], q: string, near?: { block?: number; offset?: number }): [number, number] | null {
  if (near?.block !== undefined && blocks[near.block]?.startsWith(q, near.offset ?? 0)) return [near.block, near.offset ?? 0];
  let best: [number, number] | null = null;
  let far = Infinity;
  blocks.forEach((b, i) => {
    for (let at = b.indexOf(q); at >= 0; at = b.indexOf(q, at + 1)) {
      if (near?.block === undefined) {
        best ??= [i, at];
        return;
      }
      const d = Math.abs(i - near.block) * 1e6 + Math.abs(at - (near.offset ?? 0));
      if (d < far) ((far = d), (best = [i, at]));
    }
  });
  return best;
}

/**
 * Finds and highlights the comments' words, and measures where each note goes. A comment is found by the first line
 * of its quote, near `block` and `offset` if it has them (quoteAt), so an edit elsewhere does not affect it. A
 * comment whose words are gone is left out of the result.
 */
export function pinComments(text: Painted, frame: HTMLElement, comments: { id: string; quote?: string; block?: number; offset?: number }[], prefix = PREFIX): Pinned[] {
  const blocks = text.model.map((b) => textOf(b));
  const els = text.blockEls();
  const top0 = frame.getBoundingClientRect().top;
  const ranges: Range[] = [];
  const out: Pinned[] = [];
  for (const { id, quote = '', block, offset } of comments) {
    const line = quote.split('\n')[0];
    const q = line.trim();
    if (!q) continue;
    const found = placeOf(blocks, q, block === undefined ? undefined : { block, offset: (offset ?? 0) + (line.length - line.trimStart().length) });
    if (!found || !els[found[0]]) continue;
    const [at, from] = found;
    const s = text.domPoint({ block: at, offset: from });
    const e = text.domPoint({ block: at, offset: from + q.length });
    if (s && e)
      try {
        const r = document.createRange();
        r.setStart(s[0], s[1]);
        r.setEnd(e[0], e[1]);
        ranges.push(r);
        out.push({ id, top: r.getBoundingClientRect().top - top0 });
        continue;
      } catch {
        /* The next draw corrects it. */
      }
    out.push({ id, top: els[at].getBoundingClientRect().top - top0 });
  }
  if (supported()) {
    if (ranges.length) CSS.highlights.set(`${prefix}comment`, new Highlight(...ranges));
    else CSS.highlights.delete(`${prefix}comment`);
  }
  return out;
}
/** Removes the comments' highlight. */
export const unpin = (prefix = PREFIX) => void (supported() && CSS.highlights.delete(`${prefix}comment`));

/** Options of drawChanges. */
export interface Redraw {
  /** Whether a change is accepted and drawn as plain text (Reviewed's `settled`). By default none is. */
  settled?: (id: string) => boolean;
  drawing: Drawing;
  /** The people in order, or a function that returns a person's place (paint's `order`). */
  order: readonly string[] | ((who: string) => number);
  prefix?: string;
}

/** The next draw asked for over each editor, and the one in progress. */
const queues = new WeakMap<ToText, { want: (() => Promise<void>) | null; loop: Promise<void> | null }>();

/**
 * Draws tracked changes over a mounted Word Processor: waits for its update, draws the ghosts, waits for them, paints
 * the highlights, and fires "text-redline" from the <to-text> (bubbling) so that the margin's notes are placed again
 * (kit/ui/comments.ts). Calls during a draw are merged into one more draw with the latest arguments. Resolves when
 * that draw is done.
 */
export function drawChanges(words: ToText, tracked: Tracked[], o: Redraw): Promise<void> {
  let q = queues.get(words);
  if (!q) queues.set(words, (q = { want: null, loop: null }));
  q.want = async () => {
    await words.updateComplete;
    const settled = o.settled ?? (() => false);
    const ghosts = ghostsOf(tracked, words.model, settled, o.drawing);
    await words.showGhosts(ghosts.size ? (i) => ghosts.get(i) ?? [] : null);
    paint(words, tracked, o.order, settled, o.prefix);
    words.dispatchEvent(new CustomEvent('text-redline', { bubbles: true }));
  };
  const queue = q;
  queue.loop ??= (async () => {
    try {
      for (let next = queue.want; next; next = queue.want) {
        queue.want = null;
        await next();
      }
    } finally {
      queue.loop = null;
    }
  })();
  return queue.loop;
}
