// Measures each command's label in each language against the space it has. This is the length rule that src/i18n/en.ftl
// refers to. The registry says where a command is drawn (`where` in kit/core/commands.ts), the stylesheet gives the
// width of that place, and the canvas's measureText gives the label's width in the computed font, with the family of
// the language's script first (test/browser/fonts.ts).
//
// The places and the width each allows:
// - A bar button with text (cmdBtn in bar.ts, a menu with words, a <to-menu> labeled with a command): the English
//   label's width plus a third. The bar is one row that scrolls sideways, and this keeps it about as long as the
//   English one.
// - A menu row (menu.ts), also for a command under More ▾: the menu's greatest width at 390px (.to-menu in kit.css,
//   min(22.5em, 100vw - 1em)) less the padding, the icon and the keys. The label may have as many lines as the English
//   one, which is nearly always one.
// - A dialog's button, taken from the Share dialog drawn in English at 390px: the English label's width plus the free
//   space in the button, plus its share of the free space in its row. A field in the row can shrink to 8em.
//
// Icon buttons (cmdTool) and context bars are not measured, because their labels are only tooltips and names for screen
// readers. test/browser/languages.test.ts checks the drawer's rows at 390px.
//
// A label that is too wide fails with the language, the message's id, the command, the place, and the measured and
// allowed widths. Shorten the translation if the language has a shorter wording. If it does not, add it to RAISED below
// with the reason.
import { test, expect, beforeAll, afterAll } from 'vitest';
import { page } from 'vitest/browser';
import { html, render } from 'lit';
import { mount, openShare, settled, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import type { ToDialog } from '../../src/kit/ui/dialog.ts';
import '../../src/kit/ui/bar.ts';
import { icon, UI } from '../../src/kit/draw/icons.ts';
import { keysText, registered, type Command } from '../../src/kit/core/commands.ts';
import '../../src/kit/core/keys.ts';
import '../../src/kit/text/text-commands.ts';
import '../../src/kit/text/rows-commands.ts';
import enSource from '../../src/i18n/en.ftl?raw';
import { flatMessages } from '../../scripts/ftl.ts';
import { FAMILIES, firstFamily, fontIn, installed, loadFont } from './fonts.ts';

import.meta.glob('../../src/apps/*/commands.ts', { eager: true });
const sources = import.meta.glob<string>(['../../src/apps/*/*.ts', '!../../src/apps/*/commands.ts'], { query: '?raw', import: 'default', eager: true });
const files = import.meta.glob<string>(['../../src/i18n/*.ftl', '!../../src/i18n/en.ftl'], { query: '?raw', import: 'default' });
const codeOf = (path: string) => path.replace(/^.*\/([^/]+)\.ftl$/, '$1');
/** The English messages by id, and the id for each English text (the first, if two are the same). */
const en = flatMessages(enSource, 'en');
const idOf = new Map(
  Object.entries(en)
    .reverse()
    .map(([id, words]) => [words, id]),
);

/**
 * The bar commands drawn with text, found by scanning the apps' code for cmdBtn(own('x')), cmdMenu(own('x'), …, {
 * words: true }), and a <to-menu> labeled labelOf(own('x')) without icon-only. Other bar commands are icons.
 */
function worded(): Set<string> {
  const out = new Set<string>();
  for (const [path, text] of Object.entries(sources)) {
    const app = path.replace(/^.*\/apps\/([^/]+)\/.*$/, '$1');
    const id = (m: RegExpMatchArray) => (m[1] ? `${app}.${m[1]}` : m[2]);
    const ref = String.raw`(?:own\('([\w.-]+)'\)|COMMANDS\.find\(\(c\) => c\.id === '([\w.-]+)'\)!)`;
    // A call can span several lines, so read its arguments up to the matching parenthesis.
    const call = (from: number) => {
      let depth = 0;
      for (let i = from; i < text.length; i++) {
        if (text[i] === '(') depth++;
        else if (text[i] === ')' && --depth === 0) return text.slice(from, i);
      }
      return text.slice(from);
    };
    for (const m of text.matchAll(new RegExp(String.raw`cmdBtn\(\s*${ref}`, 'g'))) out.add(id(m));
    for (const m of text.matchAll(new RegExp(String.raw`cmdMenu\(\s*${ref}`, 'g'))) if (/words: true/.test(call(m.index!))) out.add(id(m));
    for (const m of text.matchAll(new RegExp(String.raw`<to-menu(?![^>]*icon-only)[^>]*\.label=\$\{labelOf\(${ref}`, 'g'))) out.add(id(m));
  }
  return out;
}

/**
 * Labels that are too long in languages with no shorter wording: the message's id, the place, the languages and the
 * reason.
 */
const RAISED: { key: string; slot: Slot; langs: string[]; why: string }[] = [
  // Menu rows that need a second line.
  {
    key: 'common-tiny-little-office-doc-ellipsis',
    slot: 'menu',
    langs: ['de', 'es', 'it', 'ja', 'nl', 'pt-br'],
    why: 'the name said in the language’s own words (Paul, 2026-10-10) and the word for a document: no shorter words keep both',
  },
  { key: 'write-page-break', slot: 'menu', langs: ['it', 'pt-br'], why: 'the word processors’ own term in each language; the row’s keys (Ctrl+Enter) take a third of it' },
  {
    key: 'outline-draw-as-family-tree',
    slot: 'menu',
    langs: ['es', 'fr', 'it', 'pt-br'],
    why: 'the verb and the diagram’s name, both needed: the outline’s view menu offers the outline itself beside these',
  },
  // Rows under More ▾ whose names are long in English too. They may have one more line.
  { key: 'draw-join-two-shapes', slot: 'menu', langs: ['de', 'fr', 'ja', 'nl', 'pl', 'ru', 'uk', 'yi'], why: 'the act and the two shapes; its keys (K / Shift+K) take a third of the row' },
  { key: 'draw-add-alt-text-describe-this', slot: 'menu', langs: ['de'], why: 'a sentence that asks for the words and says who they are for' },
  {
    key: 'sheet-fill-right-from-first-column',
    slot: 'menu',
    langs: ['de', 'es', 'fr', 'ht', 'it', 'nl', 'pl', 'pt-br', 'ru', 'uk', 'yi'],
    why: 'which way and from where, both needed beside Fill down from the top row',
  },
  { key: 'sheet-fit-columns-to-page', slot: 'menu', langs: ['de', 'es', 'fr', 'it', 'nl', 'ru', 'uk'], why: 'the columns and the page, both needed' },
  {
    key: 'sheet-lock-these-cells-so-reader',
    slot: 'menu',
    langs: ['de', 'es', 'fr', 'it', 'ja', 'nl', 'pl', 'pt-br', 'ru', 'uk'],
    why: 'what a lock does, said whole: nothing else on the row says it',
  },
  { key: 'trip-join-stops-in-order', slot: 'menu', langs: ['de', 'fr', 'nl', 'ru', 'uk', 'yi'], why: 'the stops and their order, both needed' },
  // Bar buttons. For an English word of four or five letters, a third more is very little.
  {
    key: 'outline-view-as',
    slot: 'bar',
    langs: ['ar', 'bn', 'de', 'it', 'nl', 'pl', 'ru', 'uk', 'ur'],
    why: 'a verb and its preposition, short in English; drawn at a desktop’s width alone, where a bar of eight controls has the room',
  },
  { key: 'sheet-chart', slot: 'bar', langs: ['de', 'fr', 'nl', 'pl'], why: 'Diagramm, Graphique, Grafiek, Wykres: the glossary’s word for a chart, beside an English word Plex sets narrow' },
  // Russian words are about a third longer than English ones.
  { key: 'outline-draw-as-family-tree', slot: 'menu', langs: ['ru'], why: 'Russian words are about a third longer than English; the glossary’s term has no shorter form with the meaning' },
  { key: 'sheet-chart', slot: 'bar', langs: ['ru'], why: 'Russian words are about a third longer than English; the glossary’s term has no shorter form with the meaning' },
  { key: 'write-page-break', slot: 'menu', langs: ['ru'], why: 'Russian words are about a third longer than English; the glossary’s term has no shorter form with the meaning' },
  { key: 'diagram-mind-map', slot: 'bar', langs: ['uk'], why: 'Ukrainian words run a third longer than English, as Russian’s do; the glossary’s term has no shorter form with the meaning' },
  { key: 'sheet-chart', slot: 'bar', langs: ['uk'], why: 'Ukrainian words run a third longer than English, as Russian’s do; the glossary’s term has no shorter form with the meaning' },
  { key: 'write-page-break', slot: 'menu', langs: ['uk'], why: 'Ukrainian words run a third longer than English, as Russian’s do; the glossary’s term has no shorter form with the meaning' },
  { key: 'write-align-right', slot: 'menu', langs: ['uk'], why: 'Ukrainian words run a third longer than English, as Russian’s do; the glossary’s term has no shorter form with the meaning' },
  { key: 'common-link', slot: 'dialog', langs: ['uk'], why: 'Ukrainian words run a third longer than English, as Russian’s do; the glossary’s term has no shorter form with the meaning' },
  { key: 'share-display-link', slot: 'dialog', langs: ['uk'], why: 'Ukrainian words run a third longer than English, as Russian’s do; the glossary’s term has no shorter form with the meaning' },
  { key: 'write-align-left', slot: 'menu', langs: ['ru'], why: 'Russian words are about a third longer than English; the glossary’s term has no shorter form with the meaning' },
  { key: 'write-align-right', slot: 'menu', langs: ['ru'], why: 'Russian words are about a third longer than English; the glossary’s term has no shorter form with the meaning' },
  { key: 'share-display-link', slot: 'dialog', langs: ['ru'], why: 'Russian words are about a third longer than English; the glossary’s term has no shorter form with the meaning' },
  // The Share dialog.
  { key: 'diagram-mind-map', slot: 'bar', langs: ['fr', 'it', 'ja'], why: 'carte mentale, mappa mentale, マインドマップ: the diagram’s name in each' },
];

type Slot = 'bar' | 'menu' | 'dialog';
interface Measure {
  cmd: string;
  /** The message's id. */
  key: string;
  slot: Slot;
  /** The font in which the label is drawn. */
  font: string;
  /**
   * The space in px: a menu row's line (with as many lines as the English label), or for a bar button 4/3 of the
   * English width.
   */
  room: { line: number } | { times: number } | { px: number };
}

const ctx = document.createElement('canvas').getContext('2d')!;
/** The label as drawn: placeholders get the same value in all languages, and a plural its last form. */
const fill = (s: string) => s.replace(/\{(\w+)\|([^}]*)\}/g, (_, _n, f: string) => f.split('|').pop()!.replace(/#/g, '2')).replace(/\{\w+\}/g, 'Ab');
function width(text: string, font: string): number {
  ctx.font = font;
  return ctx.measureText(fill(text)).width;
}
const round = (n: number) => Math.round(n * 10) / 10;

/**
 * The message id of a command's label. For a label that is a function of the context, the id it gives with no
 * selection.
 */
function keyOf(cmd: Command): string | undefined {
  if (typeof cmd.label === 'string') return cmd.label in en ? cmd.label : undefined;
  const words = cmd.label(undefined);
  return typeof words === 'string' ? idOf.get(words) : undefined;
}

/** The space for this message in this place, in any language. */
function allowedFor(m: Measure, words = en[m.key]): number {
  const english = width(words, m.font);
  if ('px' in m.room) return m.room.px;
  return 'times' in m.room ? english * m.room.times : m.room.line * Math.max(1, Math.ceil(english / m.room.line));
}

let measures: Measure[] = [];
let wordedIds = new Set<string>();

/** Lays out one of the places as the kit draws it, and reads its font and width. */
function slots(cmds: Command[]): Measure[] {
  const out: Measure[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  // A bar button with text (btn in bar.ts).
  render(html`<to-bar><button type="button" class="to-btn"><span>x</span></button></to-bar>`, host);
  const barFont = getComputedStyle(host.querySelector('to-bar .to-btn > span')!).font;
  for (const cmd of cmds) {
    const key = keyOf(cmd);
    if (!key) continue;
    if (cmd.where.includes('bar') && wordedIds.has(cmd.id)) out.push({ cmd: cmd.id, key, slot: 'bar', font: barFont, room: { times: 4 / 3 } });
    if (cmd.more || cmd.where.some((w) => w.startsWith('menu:'))) {
      // A menu row (menu.ts) at the menu's greatest width: its icon or swatch, label, keys and check mark.
      render(
        html`<div class="to-menu" style="width: 100vw; position: static"><button type="button" class="to-menu-item">${cmd.icon || cmd.swatch ? icon(UI.check, 18) : ''}<span class="to-menu-words"><span></span></span>${cmd.keys ? html`<kbd class="to-menu-keys">${keysText(cmd.keys)}</kbd>` : ''}${cmd.pressed ? icon(UI.check, 16, 'to-menu-check') : ''}</button></div>`,
        host,
      );
      const words = host.querySelector<HTMLElement>('.to-menu-words')!;
      out.push({ cmd: cmd.id, key, slot: 'menu', font: getComputedStyle(words.firstElementChild!).font, room: { line: words.getBoundingClientRect().width } });
    }
  }
  host.remove();
  return out;
}

/**
 * The free width in a box: its content box less its children (their sum in a row, the widest in a column) and the gaps.
 */
function slack(box: HTMLElement): number {
  const floor = (el: Element) => el.getBoundingClientRect().width;
  const css = getComputedStyle(box);
  const inner = box.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
  const kids = [...box.children].filter((k) => k.getClientRects().length && getComputedStyle(k).position !== 'absolute');
  if (!kids.length) return 0;
  const gap = parseFloat(css.columnGap) || 0;
  const used = css.flexDirection.startsWith('column') || css.display === 'block' ? Math.max(...kids.map(floor)) : kids.reduce((n, k) => n + floor(k), 0) + gap * (kids.length - 1);
  return Math.max(0, inner - used);
}

/** The Share dialog's buttons with text, drawn in English at 390px: each one's message, font and space. */
async function dialogButtons(): Promise<Measure[]> {
  const shell = await mount(`#/v1/write/${encodeDoc('Hello\n')}`);
  await until(() => !!shell.querySelector('to-write-editor'));
  await openShare(shell);
  const share = shell.querySelector<ToDialog>('to-dialog.to-share-dialog')!;
  await until(() => share.dialog.open && !!share.querySelector('.to-share-links'));
  await settled();
  const out: Measure[] = [];
  for (const b of share.querySelectorAll<HTMLElement>('.to-btn')) {
    const holder = b.querySelector('span') ?? b;
    const key = idOf.get(holder.textContent!.replace(/\s+/g, ' ').trim());
    if (!b.getClientRects().length || !key) continue;
    const font = getComputedStyle(holder).font;
    // The elements on the button's line: its row if that is a flex row that does not wrap, else the button alone. The
    // row can grow to its container's width, which its buttons share, and a field in it can shrink to 8em.
    const parent = b.parentElement!;
    const pcss = getComputedStyle(parent);
    const run = pcss.display.endsWith('flex') && !pcss.flexDirection.startsWith('column') && pcss.flexWrap === 'nowrap' ? parent : b;
    const holderBox = run.parentElement!;
    const hcss = getComputedStyle(holderBox);
    const room = holderBox.clientWidth - parseFloat(hcss.paddingLeft) - parseFloat(hcss.paddingRight) - run.getBoundingClientRect().width;
    const fields = run === b ? [] : [...run.querySelectorAll<HTMLElement>(':scope > input, :scope > textarea')];
    const giving = fields.reduce((n, f) => n + Math.max(0, f.getBoundingClientRect().width - 8 * parseFloat(getComputedStyle(f).fontSize)), 0);
    const sharing = run === b ? 1 : [...run.children].filter((k) => k.classList.contains('to-btn') && k.getClientRects().length).length;
    const own = slack(b) + (holder !== b ? slack(holder as HTMLElement) : 0);
    out.push({ cmd: 'Share dialog', key, slot: 'dialog', font, room: { px: width(en[key], font) + own + (Math.max(0, room) + giving) / sharing } });
  }
  share.close();
  document.body.innerHTML = '';
  return out;
}

beforeAll(async () => {
  await page.viewport(390, 844);
  wordedIds = worded();
  measures = [...slots(registered()), ...(await dialogButtons())];
  await document.fonts.ready;
});

test('labels are measured in IBM Plex Sans, with its Cyrillic loaded', async () => {
  for (const font of new Set(measures.map((m) => m.font))) {
    const m = measures.find((x) => x.font === font)!;
    expect(firstFamily(font), `${m.cmd} (${m.slot}) is measured in ${firstFamily(font)}, not IBM Plex Sans: ${font}`).toBe('IBM Plex Sans');
    await loadFont(font, 'Aa Эффекты');
    expect(document.fonts.check(font, 'Aa Эффекты'), `${font}: a face still on its way`).toBe(true);
  }
});
afterAll(() => page.viewport(1100, 800));

test("the scan finds the bar's text buttons and the menu rows", () => {
  // Some of the bar buttons that the scan must find.
  for (const id of ['outline.view', 'diagram.kind', 'sheet.chart', 'anim.draw', 'anim.move', 'anim.fx']) expect(wordedIds, id).toContain(id);
  const bar = measures.filter((m) => m.slot === 'bar');
  const menu = measures.filter((m) => m.slot === 'menu');
  // The Animator's Effects are beside the sliders and not in the bar.
  expect(bar.length).toBeGreaterThanOrEqual(3);
  expect(menu.length).toBeGreaterThan(50);
  for (const m of menu) {
    // At 390px a menu is at most 374px wide, and padding, icon and keys take some of that.
    const line = (m.room as { line: number }).line;
    expect(line, m.cmd).toBeGreaterThan(100);
    expect(line, m.cmd).toBeLessThan(374);
  }
  expect(bar[0].font).toMatch(/px/);
  expect(measures.filter((m) => m.slot === 'dialog').map((m) => m.key)).toEqual(expect.arrayContaining(['share-edit-link']));
  // A row's label is only its name, and instructions go in its hint. If an English label took two lines, all languages
  // would be allowed two, so the pen's label must take one.
  const pen = menu.find((m) => m.cmd === 'draw.insert.pen')!;
  const line = (pen.room as { line: number }).line;
  expect(allowedFor(pen)).toBe(line);
  const long = allowedFor({ ...pen, key: 'x-long' }, Array(12).fill(en[pen.key]).join(' '));
  expect(long).toBeGreaterThan(line);
  expect(long % line).toBe(0);
});

test('the machine has a font for each script that is measured', () => {
  const missing = FAMILIES.filter(([family, sample]) => !installed(family, sample)).map(([family]) => family);
  expect(missing, 'install fonts-noto-core, fonts-noto-cjk and fonts-noto-extra').toEqual([]);
  expect(fontIn('bn', '600 13.6px system-ui, sans-serif')).toBe("600 13.6px 'Noto Sans Bengali', system-ui, sans-serif");
  expect(fontIn('ru', '600 13.6px system-ui, sans-serif')).toBe('600 13.6px system-ui, sans-serif');
});

for (const path of Object.keys(files)) {
  const lang = codeOf(path);
  test(`${lang}: all commands' labels fit`, async () => {
    const strings = flatMessages(await files[path](), lang);
    // Load the font for the language's script before measuring. The canvas uses whatever is loaded, so on a slow
    // machine it would measure the fallback, which is wider for Russian.
    const sample = [...new Set(measures.map((m) => strings[m.key] ?? '').join(''))].join('');
    for (const font of new Set(measures.map((m) => fontIn(lang, m.font)))) await loadFont(font, sample || 'Aa');
    const over: string[] = [];
    const raised = new Set<string>();
    for (const m of measures) {
      const words = strings[m.key];
      if (!words) continue;
      const allowed = allowedFor(m);
      const measured = width(words, fontIn(lang, m.font));
      if (measured <= allowed + 0.5) continue;
      if (RAISED.some((r) => r.langs.includes(lang) && r.key === m.key && r.slot === m.slot)) {
        raised.add(`${m.slot}|${m.key}`);
        continue;
      }
      over.push(`${m.key} "${en[m.key]}" → "${words}" (${m.cmd}, ${m.slot}): ${round(measured)}px, allowed ${round(allowed)}px`);
    }
    expect([...new Set(over)], `${lang}: shorten these, or raise the rule for the slot with the reason in RAISED`).toEqual([]);
    const stale = RAISED.filter((r) => r.langs.includes(lang) && !raised.has(`${r.slot}|${r.key}`)).map((r) => `${r.key} (${r.slot})`);
    expect(stale, `${lang}: raised and fitting now; take them out of RAISED`).toEqual([]);
  });
}
