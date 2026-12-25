// The Deck editor in Chromium: typing on the slide, layouts and formats, the rail and its selection, pictures and
// documents on slides, presenting, and the phone layout.
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
// The app's styles load first, because they set the order of the cascade layers.
import '../../../styles.css';
import '../editor.ts';
import type { ToDeckEditor } from '../editor.ts';
import { templates } from '../templates.ts';
import { layoutSlide } from '../view.ts';
import { tapBar, tick, until } from '../../../../test/browser/helpers.ts';
import { host } from '../../../kit/core/host.ts';
import { picker } from '../../../kit/draw/image-picture.ts';
import { remScale } from '../../../kit/ui/zoom.ts';
import { encodeDoc } from '../../../kit/core/codec.ts';

async function editor(value = ''): Promise<{ el: ToDeckEditor; changes: string[]; last: () => string | undefined }> {
  document.body.innerHTML = '';
  const main = document.createElement('main');
  main.className = 'to-main';
  document.body.append(main);
  const el = document.createElement('to-deck-editor') as ToDeckEditor;
  el.value = value;
  const changes: string[] = [];
  el.addEventListener('docchange', (e) => changes.push((e as CustomEvent<string>).detail));
  main.append(el);
  await el.updateComplete;
  await until(() => !!el.querySelector('to-text.deck-title .tx'));
  return { el, changes, last: () => changes.at(-1) };
}
const input = (tx: HTMLElement, inputType: string, data: string | null = null) => tx.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true, composed: true }));
const box = (el: ToDeckEditor, which: 'title' | 'words' | 'right' | 'notes') => el.querySelector<HTMLElement>(`to-text.deck-${which} .tx`)!;
/** Puts the caret at the end of a box. Setting the selection focuses it. */
async function caretIn(el: ToDeckEditor, which: 'title' | 'words' | 'right' | 'notes') {
  const t = el.text(which)!;
  const last = t.model.length - 1;
  const len = t.model[last] && 'runs' in t.model[last] ? t.model[last].runs.reduce((n, r) => n + (r.ic || r.fn !== undefined ? 1 : r.t.length), 0) : 0;
  t.sel = { anchor: { block: last, offset: len }, focus: { block: last, offset: len } };
  await el.updateComplete;
  await tick();
}
async function type(el: ToDeckEditor, tx: HTMLElement, s: string) {
  for (const ch of s) {
    input(tx, 'insertText', ch);
    await el.updateComplete;
    await tick();
  }
}
const button = (root: ParentNode, label: string) => root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
/** The text of a footnote at the bottom of the slide. */
const footNote = (el: ToDeckEditor, i: number) => el.querySelectorAll<HTMLElement>('.deck-fn to-text .tx')[i];
const thumbs = (el: ToDeckEditor) => [...el.querySelectorAll<HTMLButtonElement>('.deck-thumb')];
async function pick(el: ToDeckEditor, opener: HTMLElement | string, words: string) {
  if (typeof opener === 'string') await tapBar(el, opener);
  else opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')];
  const item = items.find((x) => x.textContent!.includes(words));
  if (!item) throw new Error(`no item ${words} among ${items.map((x) => x.textContent!.trim()).join(' | ')}`);
  item.click();
  await el.updateComplete;
  await tick();
}
const talk = () => templates().find((x) => x.id === 'talk')!.doc;

test('typing a headline and words edits the document and the rail', async () => {
  const { el, last } = await editor();
  expect(thumbs(el)).toHaveLength(1);
  await caretIn(el, 'title');
  await type(el, box(el, 'title'), 'Hello');
  expect(last()).toBe('## Hello\n');
  input(box(el, 'title'), 'insertParagraph');
  await until(() => document.activeElement === box(el, 'words'));
  await type(el, box(el, 'words'), 'One');
  expect(last()).toBe('## Hello\n\n- One\n');
  input(box(el, 'words'), 'insertParagraph');
  await tick();
  await type(el, box(el, 'words'), 'Two');
  await until(() => last() === '## Hello\n\n- One\n- Two\n');
  // Tab indents a bullet, and the bar's Indent is enabled for one.
  box(el, 'words').dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
  await until(() => last() === '## Hello\n\n- One\n  - Two\n');
  // Speaker notes are a quote block at the end of the slide.
  await caretIn(el, 'notes');
  await type(el, box(el, 'notes'), 'Say hi');
  await until(() => last() === '## Hello\n\n- One\n  - Two\n\n> Say hi\n');
  expect(thumbs(el)[0].getAttribute('aria-label')).toBe('Slide 1: Hello');
  expect(thumbs(el)[0].querySelector('svg')!.innerHTML).toContain('Hello');
  // The bar's Footnote adds a mark in the words and a note at the bottom of the slide, with the caret in the note.
  el.text('words')!.sel = { anchor: { block: 0, offset: 3 }, focus: { block: 0, offset: 3 } };
  await tick();
  await tapBar(el, 'text.footnote');
  await until(() => !!el.querySelector('.deck-words .fn'));
  await until(() => document.activeElement === footNote(el, 0));
  await type(el, footNote(el, 0), 'A note');
  await until(() => !!last()?.includes('- One^[A note]'));
  expect(el.querySelector('.deck-fn')!.textContent).toContain('A note');
  // Enter in the note returns to the words, after the mark.
  input(footNote(el, 0), 'insertParagraph');
  await until(() => el.text('words')!.hasFocus());
  expect(el.text('words')!.sel?.focus).toEqual({ block: 0, offset: 4 });
});

test('Insert adds a slide with a layout, and Look sets the theme in the head', async () => {
  const { el, last } = await editor(talk());
  expect(thumbs(el)).toHaveLength(6);
  expect(el.querySelector('.deck-end')).toBeTruthy();
  thumbs(el)[1].click();
  await el.updateComplete;
  expect(el.cur).toBe(1);
  // The headline box holds only the words. The icon stays before them.
  expect(box(el, 'title').textContent!.trim()).toBe('Tonight');
  await caretIn(el, 'title');
  await type(el, box(el, 'title'), '!');
  expect(last()).toContain('## :compass: Tonight!\n');
  await pick(el, el.querySelector<HTMLElement>('to-insert button')!, 'Two-column slide');
  expect(el.cur).toBe(2);
  expect(thumbs(el)).toHaveLength(7);
  expect(last()).toContain('\n\n---\n\n##  {.two}\n\n|\n\n---\n\n');
  await until(() => document.activeElement === box(el, 'title'));
  expect(el.querySelector('to-text.deck-right')).toBeTruthy();
  await type(el, box(el, 'title'), 'Both');
  expect(last()).toContain('## Both {.two}');
  await caretIn(el, 'right');
  await type(el, box(el, 'right'), 'Right');
  expect(last()).toContain('## Both {.two}\n\n|\n\n- Right\n');
  await pick(el, 'deck.look', 'Ocean');
  expect(last()).toMatch(/^---\ntheme: ocean\n---\n/);
  expect(el.querySelector('.deck-canvas.themed')).toBeTruthy();
  // The layout menu changes the slide's class. Moving a slide keeps its words.
  await pick(el, 'deck.layout', 'Big icon');
  expect(last()).toContain('## Both {.icon}\n\n- Right\n');
  await tapBar(el, 'deck.up');
  await el.updateComplete;
  expect(el.cur).toBe(1);
  expect(thumbs(el)[1].getAttribute('aria-label')).toBe('Slide 2: Both');
  await tapBar(el, 'deck.delete');
  await el.updateComplete;
  expect(thumbs(el)).toHaveLength(6);
  // Undo comes from the shell as an event and uses the op log.
  expect(el.dispatchEvent(new CustomEvent('docundo', { cancelable: true, bubbles: true }))).toBe(false);
  await until(() => thumbs(el).length === 7);
});

test('a format changes the page, and typing on an unwritten page creates it', async () => {
  const { el, last } = await editor('## Small Joys\n\nIssue one\n');
  await pick(el, 'deck.format', 'Zine');
  expect(last()).toBe('---\nformat: zine\n---\n## Small Joys\n\nIssue one\n');
  expect(thumbs(el)).toHaveLength(8);
  expect(thumbs(el)[0].getAttribute('aria-label')).toBe('Front cover: Small Joys');
  expect(thumbs(el)[2].getAttribute('aria-label')).toBe('Page 3');
  expect(el.querySelector('.deck-canvas')!.getAttribute('style')).toContain('--deck-w:264');
  expect(button(el, 'Present')).toBeNull();
  expect(button(el, 'Print layout')).toBeTruthy();
  thumbs(el)[2].click();
  await el.updateComplete;
  await until(() => !!box(el, 'title'));
  await caretIn(el, 'title');
  await type(el, box(el, 'title'), 'Coffee');
  expect(last()).toBe('---\nformat: zine\n---\n## Small Joys\n\nIssue one\n\n---\n\n---\n\n## Coffee\n');
  // Prose on a page is written as paragraphs.
  input(box(el, 'title'), 'insertParagraph');
  await until(() => document.activeElement === box(el, 'words'));
  await type(el, box(el, 'words'), 'The first cup.');
  expect(last()).toContain('## Coffee\n\nThe first cup.\n');
  button(el, 'Print layout').click();
  await el.updateComplete;
  expect(el.querySelectorAll('.deck-sheet')).toHaveLength(1);
  expect(el.querySelector('.deck-sheets .to-hint')!.textContent).toContain('Fold it in half');
  await pick(el, 'deck.format', 'Two-sided');
  expect(last()).toMatch(/^---\nformat: zine\nsides: 2\n---\n/);
  await until(() => el.querySelectorAll('.deck-sheet').length === 2);
  button(el, 'Back to pages').click();
  await el.updateComplete;
  expect(el.querySelectorAll('.deck-sheet')).toHaveLength(0);
});

test('presenting reveals a line per click, and Escape returns to the shown slide', async () => {
  const { el } = await editor(talk());
  button(el, 'Present').click();
  await el.updateComplete;
  const show = el.querySelector<HTMLElement>('.deck-show')!;
  expect(show).toBeTruthy();
  expect(show.querySelector('.pos')!.textContent).toBe('1 / 7');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  expect(el.querySelector('.deck-show .pos')!.textContent).toBe('2 / 7');
  // The agenda has three lines, shown one at a time.
  expect(el.querySelector('.deck-show .frame svg')!.innerHTML).not.toContain('Why a six-page site');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await el.updateComplete;
  expect(el.querySelector('.deck-show .frame svg')!.innerHTML).toContain('Why a six-page site');
  expect(el.querySelector('.deck-show .notes')!.textContent).toContain('Twenty minutes');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await el.updateComplete;
  expect(el.querySelector('.deck-show')).toBeNull();
  // The slide that was showing, the second, is now open for editing.
  expect(el.cur).toBe(1);
  expect(el.querySelector('.deck-thumb[aria-current="true"]')!.getAttribute('data-i')).toBe('1');
  await until(() => document.activeElement === button(el, 'Present'));
});

/** A swipe across the show from x0 to x1, with a vertical movement of dy, by finger or mouse. */
function swipe(show: HTMLElement, x0: number, x1: number, dy = 0, pointerType = 'touch') {
  const fire = (type: string, x: number, y: number) =>
    show.dispatchEvent(new PointerEvent(type, { pointerId: 5, pointerType, isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  fire('pointerdown', x0, 300);
  for (let i = 1; i <= 4; i++) fire('pointermove', x0 + ((x1 - x0) * i) / 4, 300 + (dy * i) / 4);
  fire('pointerup', x1, 300 + dy);
}

test("a finger's swipe changes the slide, mirrored right to left", async () => {
  const { el } = await editor(talk());
  button(el, 'Present').click();
  await el.updateComplete;
  const show = el.querySelector<HTMLElement>('.deck-show')!;
  const pos = () => el.querySelector('.deck-show .pos')!.textContent;
  expect(pos()).toBe('1 / 7');
  swipe(show, 300, 100);
  await el.updateComplete;
  expect(pos()).toBe('2 / 7');
  // A click that the browser sends after the finger lifts does not change it again.
  show.click();
  await el.updateComplete;
  expect(pos()).toBe('2 / 7');
  swipe(show, 100, 300);
  await el.updateComplete;
  expect(pos()).toBe('1 / 7');
  // A short swipe, one more vertical than horizontal, or a mouse drag does nothing.
  swipe(show, 300, 270);
  swipe(show, 300, 220, 200);
  swipe(show, 300, 100, 0, 'mouse');
  await el.updateComplete;
  expect(pos()).toBe('1 / 7');
  // Right to left, the next slide is a swipe to the right.
  el.dir = 'rtl';
  swipe(show, 100, 300);
  await el.updateComplete;
  expect(pos()).toBe('2 / 7');
  el.removeAttribute('dir');
});

test('on a touch screen the notes start hidden and a button shows them', async () => {
  const real = window.matchMedia;
  window.matchMedia = (q: string) =>
    q.includes('pointer: coarse')
      ? ({ matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true } as MediaQueryList)
      : real.call(window, q);
  try {
    const { el } = await editor(talk());
    button(el, 'Present').click();
    await el.updateComplete;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(el.querySelector('.deck-show .notes')).toBeNull();
    const notes = el.querySelector<HTMLButtonElement>('.deck-show .ctl [aria-label^="Notes"]')!;
    expect(notes.getAttribute('aria-pressed')).toBe('false');
    notes.click();
    await el.updateComplete;
    expect(el.querySelector('.deck-show .notes')!.textContent).toContain('Twenty minutes');
    // There is no keyboard hint on a touch screen.
    expect(el.querySelector('.deck-show .notes small')).toBeNull();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true }));
    await el.updateComplete;
    expect(el.querySelector('.deck-show .notes')).toBeNull();
  } finally {
    window.matchMedia = real;
  }
});

test('at phone width the bar is one row and the rail is under the slide', async () => {
  await page.viewport(390, 844);
  const { el } = await editor(talk());
  const bar = el.querySelector<HTMLElement>('to-bar')!;
  const tops = new Set([...bar.children].filter((c) => (c as HTMLElement).offsetWidth > 0).map((c) => Math.round(c.getBoundingClientRect().top)));
  expect(tops.size).toBe(1);
  expect(Math.round(bar.getBoundingClientRect().height / remScale())).toBeLessThanOrEqual(56);
  expect(document.documentElement.scrollWidth - document.documentElement.clientWidth).toBeLessThanOrEqual(0);
  const canvas = el.querySelector<HTMLElement>('.deck-canvas')!;
  const rail = el.querySelector<HTMLElement>('.deck-rail')!;
  expect(rail.getBoundingClientRect().top).toBeGreaterThanOrEqual(canvas.getBoundingClientRect().bottom);
  await page.viewport(1100, 800);
});

/** Five long bullets in the Ivory theme fill the slide at 26px. */
const FIVE = `---
theme: ivory
---
## What the pilot taught us

- Teachers used the planner every week, most of them on a phone between classes
- The weekly summary was opened far more often than the daily one
- Families asked for the grades in their own language, not only in English
- Setup took under ten minutes in every school that tried it this spring
- What they missed most was a way to share one lesson plan with a colleague
`;

/**
 * The canvas is the slide scaled to its width. Its cqw lengths are hundredths of the stage, which is the container and
 * exactly as wide as the canvas. If the canvas were the container, a cqw would exclude its margin and the type would be
 * 87% of the right size. In the layout's units of 960, the margin (--deck-m) is 64 and the icon's space is 72.
 */
function canvasIsTheSlide(el: ToDeckEditor) {
  const canvas = el.querySelector<HTMLElement>('.deck-canvas')!;
  const c = canvas.getBoundingClientRect();
  const w = c.width;
  const L = layoutSlide(el.slides[el.cur]);
  expect(Math.abs(c.height / w - 600 / 960)).toBeLessThan(0.01);
  expect(canvas.style.getPropertyValue('--deck-h')).toBe('600');
  expect(Math.abs(parseFloat(getComputedStyle(box(el, 'title')).fontSize) - (L.titlePx / 960) * w)).toBeLessThan(0.5);
  expect(Math.abs(parseFloat(getComputedStyle(box(el, 'words')).fontSize) - (L.bodyPx / 960) * w)).toBeLessThan(0.5);
  expect(Math.abs(el.querySelector<HTMLElement>('.deck-pick')!.getBoundingClientRect().width - (72 / 960) * w)).toBeLessThan(0.5);
  expect(Math.abs(parseFloat(getComputedStyle(canvas).paddingLeft) - (64 / 960) * w)).toBeLessThan(0.5);
  // The words end inside the padding, so nothing is cut off.
  const items = box(el, 'words').querySelectorAll('li');
  expect(items[items.length - 1].getBoundingClientRect().bottom).toBeLessThanOrEqual(c.bottom - parseFloat(getComputedStyle(canvas).paddingBottom) + 0.5);
  // The decoration is drawn at 960 by 600, and the rail draws the slide as it is presented.
  expect(decodeURIComponent(canvas.style.getPropertyValue('--deck-deco'))).toContain('viewBox="0 0 960 600"');
  expect(el.querySelector('.deck-thumb svg')!.getAttribute('viewBox')).toBe('0 0 960 600');
}

test("the canvas keeps the slide's proportions at all widths and scales its type", async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor(FIVE);
    await tick();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    expect(parseFloat(getComputedStyle(box(el, 'words')).fontSize)).toBeLessThan(rem);
    canvasIsTheSlide(el);
  } finally {
    await page.viewport(1100, 800);
  }
  // In a wide window the words are the layout's 26px scaled to the canvas.
  const { el } = await editor(FIVE);
  await tick();
  expect(Math.abs(parseFloat(getComputedStyle(box(el, 'words')).fontSize) - (26 / 960) * el.querySelector('.deck-canvas')!.getBoundingClientRect().width)).toBeLessThan(0.5);
  canvasIsTheSlide(el);
});

test('on a phone all template slides fit the canvas, columns side by side', async () => {
  await page.viewport(390, 844);
  try {
    const cut: string[] = [];
    for (const tp of templates()) {
      const { el } = await editor(tp.doc);
      for (let i = 0; i < el.slides.length; i++) {
        el.go(i);
        await el.updateComplete;
        await tick();
        const c = el.querySelector<HTMLElement>('.deck-canvas')!;
        const shape = Number(c.style.getPropertyValue('--deck-w')) / Number(c.style.getPropertyValue('--deck-h'));
        expect(Math.abs(c.getBoundingClientRect().width / c.getBoundingClientRect().height - shape), `${tp.id} ${i + 1}`).toBeLessThan(0.01);
        if (c.scrollHeight > c.clientHeight + 1) cut.push(`${tp.id} ${i + 1}: ${c.scrollHeight - c.clientHeight}px`);
      }
    }
    expect(cut).toEqual([]);
  } finally {
    await page.viewport(1100, 800);
  }
});

test('in a wide window the notes are as wide as the slide, with the rail at the right', async () => {
  await page.viewport(1920, 1080);
  try {
    const { el } = await editor(talk());
    // An editor's <main> is as wide as the window (the shell's .to-wide).
    el.closest('main')!.classList.add('to-wide');
    await tick();
    const at = (sel: string) => el.querySelector<HTMLElement>(sel)!.getBoundingClientRect();
    const canvas = at('.deck-canvas');
    // The window's height limits the slide, so it is narrower than the space beside the rail.
    expect(canvas.width).toBeLessThan(at('.deck-body').width - at('.deck-rail').width - 40);
    for (const sel of ['.deck-notes-head', '.deck-notes .tx']) {
      const r = at(sel);
      expect(Math.round(r.left)).toBe(Math.round(canvas.left));
      expect(Math.round(r.right)).toBe(Math.round(canvas.right));
      expect(r.top).toBeGreaterThanOrEqual(canvas.bottom);
    }
    const rail = at('.deck-rail');
    expect(Math.abs(rail.top - canvas.top)).toBeLessThanOrEqual(1);
    expect(Math.round(rail.right)).toBe(Math.round(at('.deck-body').right));
  } finally {
    await page.viewport(1100, 800);
  }
});

/* ---------- selecting slides on the rail, the keys, undo ---------- */

const FOUR = '## A\n\n- a\n\n---\n\n## B\n\n---\n\n## C\n\n---\n\n## D\n';
const titles = (text: string | undefined) =>
  (text ?? '')
    .split('\n')
    .filter((l) => l.startsWith('## '))
    .map((l) => l.slice(3));
const key = (on: EventTarget, k: string, o: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, ...o });
  on.dispatchEvent(e);
  return e;
};
const rail = (el: ToDeckEditor) => el.querySelector<HTMLElement>('.deck-rail')!;
const ranged = (el: ToDeckEditor) => [...el.querySelectorAll('.deck-slot')].flatMap((s, i) => (s.classList.contains('ranged') ? [i] : []));
const settle = async (el: ToDeckEditor) => {
  await el.updateComplete;
  await tick();
  await el.updateComplete;
};
async function clip(on: EventTarget, type: 'copy' | 'cut' | 'paste', data: Record<string, string> = {}) {
  const dt = new DataTransfer();
  for (const [k, v] of Object.entries(data)) dt.setData(k, v);
  on.dispatchEvent(new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true }));
  return dt;
}
const undo = (el: ToDeckEditor) => el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
const contextLabels = () => [...document.querySelectorAll('to-context.deck-context .to-context > *')].map((b) => (b.getAttribute('role') === 'separator' ? '|' : b.getAttribute('aria-label')));

test('a tap on a thumbnail selects the slide, and Enter or a double tap edits it', async () => {
  const { el } = await editor(FOUR);
  thumbs(el)[1].click();
  await settle(el);
  expect(el.cur).toBe(1);
  expect(ranged(el)).toEqual([1]);
  expect(document.activeElement).toBe(rail(el));
  await until(() => !!document.querySelector('to-context.deck-context .to-context:popover-open'));
  expect(contextLabels()).toEqual(['Edit', 'Move up', 'Move down', 'Duplicate', '|', 'Copy', 'Cut', 'Paste', '|', 'Delete']);
  // Shift and a tap extends the selection.
  thumbs(el)[2].dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
  await settle(el);
  expect(ranged(el)).toEqual([1, 2]);
  // Enter with a range selected puts the caret in its words.
  key(rail(el), 'Enter');
  await until(() => document.activeElement === box(el, 'title'));
  expect(ranged(el)).toEqual([]);
  // Enter on a focused thumbnail edits that slide's words.
  thumbs(el)[3].focus();
  key(thumbs(el)[3], 'Enter');
  await until(() => document.activeElement === box(el, 'title') && el.cur === 3);
  // So does a double tap.
  thumbs(el)[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await until(() => document.activeElement === box(el, 'title') && el.cur === 0);
  const tools = [...el.querySelectorAll('to-bar > button')].map((b) => b.getAttribute('aria-label'));
  expect(tools.slice(-2)).toEqual(['Undo', 'Redo']);
});

test('while a box has the focus, tapping a thumbnail moves the caret to that slide', async () => {
  const { el } = await editor(FOUR);
  const thumb = (i: number) => el.querySelectorAll<HTMLElement>('.deck-thumb')[i];
  const tap = (i: number, pointerType = 'touch', click = true) => {
    const at = { bubbles: true, composed: true, cancelable: true, pointerId: 2, pointerType, isPrimary: true, button: 0, clientX: 20, clientY: 20 };
    const down = new PointerEvent('pointerdown', at);
    thumb(i).dispatchEvent(down);
    thumb(i).dispatchEvent(new PointerEvent('pointerup', at));
    // After a press whose default was prevented, WebKit sends no click and Chromium does. Both must give the same
    // result.
    if (click) thumb(i).click();
    return down.defaultPrevented;
  };
  await caretIn(el, 'words');
  expect(document.activeElement).toBe(box(el, 'words'));
  // Slide B has no words, but the caret still goes to its words box, and the press did not blur.
  expect(tap(1)).toBe(true);
  await settle(el);
  expect(el.cur).toBe(1);
  expect(document.activeElement).toBe(box(el, 'words'));
  expect(ranged(el)).toEqual([]);
  // From a headline the caret goes to the other slide's headline, also when no click arrives (WebKit).
  await caretIn(el, 'title');
  expect(tap(2, 'touch', false)).toBe(true);
  await settle(el);
  expect(el.cur).toBe(2);
  expect(document.activeElement).toBe(box(el, 'title'));
  expect(ranged(el)).toEqual([]);
  // A finger that moves on is scrolling the rail, so the slide does not change.
  const down = new PointerEvent('pointerdown', { bubbles: true, composed: true, cancelable: true, pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, clientX: 20, clientY: 20 });
  thumb(1).dispatchEvent(down);
  thumb(1).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0, clientX: 60, clientY: 20 }));
  await settle(el);
  expect(el.cur).toBe(2);
  // With no box focused, a tap selects.
  (document.activeElement as HTMLElement).blur();
  expect(tap(3)).toBe(false);
  await settle(el);
  expect(el.cur).toBe(3);
  expect(ranged(el)).toEqual([3]);
  // With a mouse, a click selects even while a box has the focus.
  await caretIn(el, 'title');
  expect(tap(0, 'mouse')).toBe(false);
  await settle(el);
  expect(el.cur).toBe(0);
  expect(ranged(el)).toEqual([0]);
});

test("tapping a slide's grip selects only that slide, and holding it extends", async () => {
  const { el } = await editor(FOUR);
  const grip = (i: number) => el.querySelectorAll<HTMLElement>('.deck-grip')[i];
  const press = (i: number, type: string) => {
    const r = grip(i).getBoundingClientRect();
    grip(i).dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, clientX: r.left + 4, clientY: r.top + 4, pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0 }));
  };
  const tap = (i: number) => {
    press(i, 'pointerdown');
    press(i, 'pointerup');
    grip(i).click();
  };
  tap(1);
  await settle(el);
  expect(ranged(el)).toEqual([1]);
  expect(el.cur).toBe(1);
  tap(2);
  await settle(el);
  expect(ranged(el)).toEqual([2]);
  expect(el.cur).toBe(2);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    press(3, 'pointerdown');
    vi.advanceTimersByTime(500);
    press(3, 'pointerup');
    grip(3).click();
  } finally {
    vi.useRealTimers();
  }
  await settle(el);
  expect(ranged(el)).toEqual([2, 3]);
  expect(el.cur).toBe(3);
});

test('Escape in the words selects the slide, and Escape again returns to the words', async () => {
  const { el } = await editor(FOUR);
  thumbs(el)[2].click();
  await settle(el);
  key(rail(el), 'Escape');
  await until(() => document.activeElement === box(el, 'title'));
  key(box(el, 'title'), 'Escape');
  await settle(el);
  expect(ranged(el)).toEqual([2]);
  expect(document.activeElement).toBe(rail(el));
  // Mod+A with the whole headline selected selects all slides.
  await caretIn(el, 'title');
  el.text('title')!.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 1 } };
  await settle(el);
  key(box(el, 'title'), 'a', { ctrlKey: true });
  await settle(el);
  expect(ranged(el)).toEqual([0, 1, 2, 3]);
});

test('selected slides can be deleted, moved and duplicated, and undo reselects them', async () => {
  const { el, last } = await editor(FOUR);
  // Delete on a focused thumbnail.
  thumbs(el)[1].focus();
  key(thumbs(el)[1], 'Delete');
  await settle(el);
  expect(titles(last())).toEqual(['A', 'C', 'D']);
  expect(document.activeElement).toBe(thumbs(el)[1]);
  el.cur = 0;
  undo(el);
  await settle(el);
  expect(titles(last())).toEqual(['A', 'B', 'C', 'D']);
  expect(el.cur).toBe(1);
  expect(ranged(el)).toEqual([1]);
  // Shift+Down extends the selection. Alt+Down moves both slides past C, then past D.
  key(rail(el), 'ArrowDown', { shiftKey: true });
  await settle(el);
  expect(ranged(el)).toEqual([1, 2]);
  key(rail(el), 'ArrowDown', { altKey: true });
  await settle(el);
  expect(titles(last())).toEqual(['A', 'D', 'B', 'C']);
  expect(ranged(el)).toEqual([2, 3]);
  key(rail(el), 'ArrowUp', { altKey: true });
  await settle(el);
  expect(titles(last())).toEqual(['A', 'B', 'C', 'D']);
  // Mod+D puts the copies after them, selected.
  key(rail(el), 'd', { ctrlKey: true });
  await settle(el);
  expect(titles(last())).toEqual(['A', 'B', 'C', 'B', 'C', 'D']);
  expect(ranged(el)).toEqual([3, 4]);
  expect(el.cur).toBe(4);
});

test('slides copy as TLO and HTML, and paste after the selection', async () => {
  const { el, last } = await editor(FOUR);
  thumbs(el)[0].click();
  await settle(el);
  key(rail(el), 'ArrowDown', { shiftKey: true });
  await settle(el);
  const dt = await clip(rail(el), 'copy');
  expect(dt.getData('text/plain')).toBe('A\n\n- a\n\n---\n\nB\n');
  expect(dt.getData('text/html')).toContain('content="TinyLittleOffice"');
  expect(dt.getData('text/html')).toContain('<meta name="tlo" content="## A\n\n- a\n\n---\n\n## B\n">');
  expect(dt.getData('text/html')).toContain('<hr>');
  thumbs(el)[3].click();
  await settle(el);
  await clip(rail(el), 'paste', { 'text/plain': dt.getData('text/plain'), 'text/html': dt.getData('text/html') });
  await settle(el);
  expect(titles(last())).toEqual(['A', 'B', 'C', 'D', 'A', 'B']);
  expect(last()).toContain('## D\n\n---\n\n## A\n\n- a\n\n---\n\n## B\n');
  thumbs(el)[2].click();
  await settle(el);
  const cut = await clip(rail(el), 'cut');
  await settle(el);
  expect(cut.getData('text/plain')).toBe('C\n');
  expect(titles(last())).toEqual(['A', 'B', 'D', 'A', 'B']);
});

test('a slide dragged by its grip lands after the slide it is dropped on', async () => {
  const { el, last } = await editor(FOUR);
  const grip = el.querySelectorAll<HTMLElement>('.deck-grip')[0];
  expect(getComputedStyle(grip).touchAction).toBe('none');
  expect(getComputedStyle(thumbs(el)[0]).touchAction).not.toBe('none');
  expect(grip.getAttribute('draggable')).toBeNull();
  const g = grip.getBoundingClientRect();
  const c = thumbs(el)[2].getBoundingClientRect();
  const at = (type: string, x: number, y: number) =>
    grip.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 5, isPrimary: true, button: 0, pointerType: 'mouse', clientX: x, clientY: y }));
  at('pointerdown', g.left + 3, g.top + 3);
  at('pointermove', c.left + c.width / 3, c.top + c.height / 2);
  await settle(el);
  expect(el.rows.drag).toMatchObject({ id: 0, over: 2, how: 'after' });
  expect(el.querySelectorAll('.deck-slot')[0].classList.contains('dragging')).toBe(true);
  expect(document.querySelector<HTMLElement>('.to-rows-target')!.hidden).toBe(false);
  at('pointerup', c.left + c.width / 3, c.top + c.height / 2);
  await settle(el);
  expect(titles(last())).toEqual(['B', 'C', 'A', 'D']);
  expect(el.cur).toBe(2);
  expect(document.querySelector('.to-rows-target')).toBeNull();
});

test('from a box, keys add, duplicate and move the slide, or start the show', async () => {
  const { el, last } = await editor(FOUR);
  thumbs(el)[1].click();
  await settle(el);
  await caretIn(el, 'title');
  // Alt+Up in the headline moves the slide and keeps the caret there.
  key(box(el, 'title'), 'ArrowUp', { altKey: true });
  await settle(el);
  expect(titles(last())).toEqual(['B', 'A', 'C', 'D']);
  expect(el.cur).toBe(0);
  await until(() => document.activeElement === box(el, 'title'));
  expect(box(el, 'title').textContent!.trim()).toBe('B');
  // Mod+D in the words adds a copy after the slide, with the caret in it.
  key(box(el, 'title'), 'd', { ctrlKey: true });
  await settle(el);
  expect(titles(last())).toEqual(['B', 'B', 'A', 'C', 'D']);
  expect(el.cur).toBe(1);
  // Mod+Enter in the headline goes to the words and adds no slide.
  await caretIn(el, 'title');
  key(box(el, 'title'), 'Enter', { ctrlKey: true });
  await until(() => document.activeElement === box(el, 'words'));
  expect(titles(last())).toHaveLength(5);
  // Mod+Shift+Enter adds a slide after this one, with the caret in its headline.
  key(box(el, 'words'), 'Enter', { ctrlKey: true, shiftKey: true });
  await settle(el);
  expect(el.cur).toBe(2);
  expect(thumbs(el)).toHaveLength(6);
  await until(() => document.activeElement === box(el, 'title'));
  // Mod+Alt+Enter starts the show, which takes the focus, so letters do not reach the box behind it.
  key(box(el, 'title'), 'Enter', { ctrlKey: true, altKey: true });
  await settle(el);
  expect(el.querySelector('.deck-show')).toBeTruthy();
  await until(() => document.activeElement === el.querySelector('.deck-show'));
  const typed = new KeyboardEvent('keydown', { key: 'q', bubbles: true, cancelable: true });
  window.dispatchEvent(typed);
  expect(typed.defaultPrevented).toBe(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await settle(el);
  // In a printed format Mod+Shift+Enter adds a page.
  const z = await editor('---\nformat: poster\n---\n## One\n');
  await caretIn(z.el, 'title');
  key(box(z.el, 'title'), 'Enter', { ctrlKey: true, shiftKey: true });
  await settle(z.el);
  expect(z.last()).toBe('---\nformat: poster\n---\n## One\n\n---\n');
  expect(z.el.querySelector('.deck-show')).toBeNull();
});

test('slide keys do nothing in a dialog, and PageUp and PageDown work on the rail', async () => {
  const { el } = await editor(FOUR);
  await caretIn(el, 'title');
  key(box(el, 'title'), 'PageDown');
  await settle(el);
  expect(el.cur).toBe(0);
  thumbs(el)[0].focus();
  key(thumbs(el)[0], 'PageDown');
  await settle(el);
  expect(el.cur).toBe(1);
  await until(() => document.activeElement === thumbs(el)[1]);
  // Mod+Shift+Enter in the link box of Insert ▾ adds no slide.
  await pick(el, el.querySelector<HTMLElement>('to-insert button')!, 'Tiny Little Office Doc');
  await until(() => !!document.querySelector('.to-ask-doc .to-ask-url'));
  const field = document.querySelector<HTMLInputElement>('.to-ask-doc .to-ask-url')!;
  key(field, 'Enter', { ctrlKey: true, shiftKey: true });
  key(field, 'd', { ctrlKey: true });
  await settle(el);
  expect(thumbs(el)).toHaveLength(4);
  document.querySelector<HTMLDialogElement>('.to-ask-doc dialog')!.close();
});

test('undo goes to the slide it changed and restores the caret', async () => {
  const { el, last } = await editor(FOUR);
  thumbs(el)[2].click();
  await settle(el);
  await caretIn(el, 'title');
  await type(el, box(el, 'title'), 'xy');
  expect(titles(last())).toEqual(['A', 'B', 'Cxy', 'D']);
  thumbs(el)[0].click();
  await settle(el);
  expect(el.cur).toBe(0);
  undo(el);
  await settle(el);
  expect(titles(last())).toEqual(['A', 'B', 'C', 'D']);
  expect(el.cur).toBe(2);
  await until(() => document.activeElement === box(el, 'title'));
  expect(el.text('title')!.sel).toEqual({ anchor: { block: 0, offset: 1 }, focus: { block: 0, offset: 1 } });
});

test("Delete and Backspace at a box's edges move between boxes and slides", async () => {
  const { el, last } = await editor('## A\n\n- a\n\n---\n\n## B\n');
  thumbs(el)[1].click();
  await settle(el);
  await caretIn(el, 'title');
  input(box(el, 'title'), 'deleteContentForward');
  await until(() => document.activeElement === box(el, 'words'));
  // Shift+Enter in a bullet adds a line break, not a bullet.
  thumbs(el)[0].click();
  await settle(el);
  await caretIn(el, 'words');
  input(box(el, 'words'), 'insertLineBreak');
  await settle(el);
  await type(el, box(el, 'words'), 'b');
  expect(last()).toContain('- a\n  b\n\n---');
  expect(box(el, 'words').querySelectorAll('li')).toHaveLength(1);
  // On a new, empty slide, Backspace in the headline removes the slide and puts the caret at the end of the one before.
  thumbs(el)[1].click();
  await settle(el);
  await caretIn(el, 'title');
  key(box(el, 'title'), 'Enter', { ctrlKey: true, shiftKey: true });
  await settle(el);
  expect(thumbs(el)).toHaveLength(3);
  await until(() => document.activeElement === box(el, 'title') && el.cur === 2);
  input(box(el, 'title'), 'deleteContentBackward');
  await settle(el);
  expect(thumbs(el)).toHaveLength(2);
  expect(el.cur).toBe(1);
});

test('a link to a document pasted into empty words puts the document on the slide', async () => {
  const { el, last } = await editor('## Watch\n');
  await caretIn(el, 'words');
  const link = `https://tinylittleoffice.com/#/v1/sheet/${encodeDoc('A | B\n--- | ---\n1 | 2')}`;
  await clip(box(el, 'words'), 'paste', { 'text/plain': link });
  await settle(el);
  expect(last()).toBe('## Watch\n\n```sheet\nA | B\n--- | ---\n1 | 2\n```\n');
  const fig = el.querySelector<HTMLElement>('figure.deck-sub')!;
  expect(fig).toBeTruthy();
  fig.focus();
  key(fig, 'Delete');
  await settle(el);
  expect(last()).toBe('## Watch\n');
  // iOS's Copy in the share sheet gives the link only as text/uri-list.
  await caretIn(el, 'words');
  await clip(box(el, 'words'), 'paste', { 'text/plain': '', 'text/uri-list': link });
  await settle(el);
  expect(last()).toBe('## Watch\n\n```sheet\nA | B\n--- | ---\n1 | 2\n```\n');
  el.querySelector<HTMLElement>('figure.deck-sub')!.focus();
  key(el.querySelector<HTMLElement>('figure.deck-sub')!, 'Delete');
  await settle(el);
  expect(last()).toBe('## Watch\n');
  // Any other address is pasted as text.
  await caretIn(el, 'words');
  await clip(box(el, 'words'), 'paste', { 'text/plain': 'https://example.com/a' });
  await settle(el);
  expect(last()).toBe('## Watch\n\n- https://example.com/a\n');
  expect(el.querySelector('figure.deck-sub')).toBeNull();
});

/* ---------- Insert ▾, documents on slides and speaker notes ---------- */

const docDialog = () => document.querySelector('to-doc-dialog');

test('Insert has Picture only where the host stores pictures', async () => {
  const kept = new Map<string, Blob>();
  Object.assign(host, {
    images: {
      put: async (file: Blob) => (kept.set(`test:${kept.size + 1}`, file), { ref: `test:${kept.size}`, w: 1, h: 1 }),
      url: (ref: string) => (kept.has(ref) ? URL.createObjectURL(kept.get(ref)!) : ''),
    },
  });
  const was = picker.choose;
  picker.choose = async () =>
    new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0)) as BlobPart], 'the-stoop.png', {
      type: 'image/png',
    });
  try {
    const { el, last } = await editor('## Plan\n');
    const opener = el.querySelector<HTMLElement>('to-insert button')!;
    await pick(el, opener, 'Picture…');
    await until(() => !!last()?.includes('```image'));
    expect(last()).toBe('## Plan\n\n```image {alt="the stoop" w=1 h=1}\ntest:1\n```\n');
    await until(() => !!el.querySelector('figure.deck-sub svg image'));
    expect(el.querySelector('figure.deck-sub svg image')!.getAttribute('href')).toMatch(/^blob:/);
  } finally {
    picker.choose = was;
    delete (host as { images?: unknown }).images;
  }
});

test('a pasted or dropped picture file goes to a host that stores pictures', async () => {
  const png = (name: string) =>
    new File([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0)) as BlobPart], name, {
      type: 'image/png',
    });
  const withFile = (name: string) => {
    const dt = new DataTransfer();
    dt.items.add(png(name));
    return dt;
  };
  // With no such host (the site) the deck leaves the paste to the words.
  {
    const { el, last } = await editor('## Plan\n');
    const paste = new ClipboardEvent('paste', { clipboardData: withFile('stoop.png'), bubbles: true, cancelable: true });
    box(el, 'words').dispatchEvent(paste);
    await settle(el);
    expect(last() ?? '## Plan\n').not.toContain('```image');
  }
  const kept = new Map<string, Blob>();
  Object.assign(host, {
    images: {
      put: async (file: Blob) => (kept.set(`test:${kept.size + 1}`, file), { ref: `test:${kept.size}`, w: 1, h: 1 }),
      url: (ref: string) => (kept.has(ref) ? URL.createObjectURL(kept.get(ref)!) : ''),
    },
  });
  try {
    const { el, last } = await editor('## Plan\n');
    // Pasted in the words of an empty slide, it goes on that slide.
    const paste = new ClipboardEvent('paste', { clipboardData: withFile('the-stoop.png'), bubbles: true, cancelable: true });
    box(el, 'words').dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    await until(() => !!last()?.includes('test:1'));
    expect(last()).toBe('## Plan\n\n```image {alt="the stoop" w=1 h=1}\ntest:1\n```\n');
    await until(() => !!el.querySelector('figure.deck-sub svg image'));
    // Dropped when the slide already has one, it goes on a new slide after it, as from Insert ▾.
    const over = new DragEvent('dragover', { dataTransfer: withFile('porch.png'), bubbles: true, cancelable: true });
    el.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
    const drop = new DragEvent('drop', { dataTransfer: withFile('porch.png'), bubbles: true, cancelable: true });
    el.querySelector('figure.deck-sub')!.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    await until(() => !!last()?.includes('test:2'));
    expect(last()).toContain('```image {alt=porch w=1 h=1}\ntest:2\n```');
    expect(kept.size).toBe(2);
  } finally {
    delete (host as { images?: unknown }).images;
  }
});

test("Insert adds another app's document to the slide, made in a dialog", async () => {
  const { el, last } = await editor('## Plan\n');
  const opener = el.querySelector<HTMLElement>('to-insert button')!;
  opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open [role^=menuitem]'));
  const labels = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')].map((x) => x.textContent!.trim());
  expect(labels).toEqual(expect.arrayContaining(['Table', 'Tiny Little Office Doc…', 'Drawing Tool', 'Outliner']));
  expect(labels.filter((l) => /Picture|Embed/.test(l))).toEqual([]);
  expect(labels).not.toContain('Presentation Builder');
  opener.click();
  await tick();
  await pick(el, opener, 'Outliner');
  await until(() => !!docDialog()?.querySelector('dialog[open] to-outline-editor'));
  docDialog()!
    .querySelector('to-outline-editor')!
    .dispatchEvent(new CustomEvent('docchange', { detail: '- Write it\n', bubbles: true }));
  docDialog()!.querySelector<HTMLButtonElement>('.to-doc-dialog-done')!.click();
  await until(() => (last() ?? '').includes('```outline'));
  // The slide has only a headline, so the outline goes under it.
  expect(last()).toBe('## Plan\n\n```outline\n- Write it\n```\n');
  await until(() => !!el.querySelector('figure.deck-sub svg'));
});

test('Insert uses the current slide if it has only a headline, or adds a new one', async () => {
  const put = async (doc: string) => {
    const { el, last } = await editor(doc);
    el.insertQr();
    await settle(el);
    // The focus stays in the headline of its slide.
    expect(document.activeElement).toBe(box(el, 'title'));
    return last()!.replace(/```[^]*?```\n/g, '[]\n');
  };
  expect(await put('## Plan\n\n- \n\n> Say hello.\n')).toBe('## Plan\n\n[]\n\n> Say hello.\n');
  expect(await put('## Plan {.two}\n\n|\n')).toBe('## Plan {.two}\n\n[]\n');
  expect(await put('## Plan\n\n- One\n')).toBe('## Plan\n\n- One\n\n---\n\n[]\n');
  expect(await put('## Plan {.title}\n')).toBe('## Plan {.title}\n\n---\n\n[]\n');
  expect(await put('## Plan\n\n```outline\n- a\n```\n')).toBe('## Plan\n\n[]\n\n---\n\n[]\n');
});

test('Insert Table opens the Spreadsheet, and Edit opens the table again', async () => {
  const { el, last } = await editor('');
  await pick(el, el.querySelector<HTMLElement>('to-insert button')!, 'Table');
  await until(() => !!docDialog()?.querySelector('dialog[open] to-sheet-editor'));
  const [rows] = [...document.querySelectorAll<HTMLInputElement>('.to-doc-dialog-size input')];
  rows.value = '2';
  rows.dispatchEvent(new Event('change', { bubbles: true }));
  await tick();
  docDialog()!.querySelector<HTMLButtonElement>('.to-doc-dialog-done')!.click();
  await until(() => (last() ?? '').includes('ColA | ColB | ColC'));
  expect(last()).toBe('ColA | ColB | ColC\n--- | --- | ---\n| |  |\n| |  |\n');
  const before = last();
  // The menu has Edit and not "Open in Spreadsheet". Cancel changes nothing.
  el.querySelector<HTMLElement>('figure.deck-sub')!.click();
  await until(() => !!document.querySelector('to-menu.deck-submenu [popover]:popover-open [role^=menuitem]'));
  const items = [...document.querySelectorAll<HTMLElement>('to-menu.deck-submenu [popover]:popover-open [role^=menuitem]')];
  expect(items.map((x) => x.textContent!.trim())).toEqual(['Edit', 'Remove from slide']);
  items[0].click();
  await until(() => !!docDialog()?.querySelector('dialog[open] to-sheet-editor'));
  docDialog()!.querySelector<HTMLButtonElement>('.to-doc-dialog-cancel')!.click();
  await until(() => !docDialog());
  expect(last()).toBe(before);
});

test('a document on a slide is edited in a dialog, as one undo step', async () => {
  const { el, last } = await editor('## Map\n\n```draw\nrect 10 10 100 60\n```\n');
  await until(() => !!el.querySelector('figure.deck-sub'));
  el.querySelector<HTMLElement>('figure.deck-sub')!.click();
  await until(() => !!document.querySelector('to-menu.deck-submenu [popover]:popover-open [role^=menuitem]'));
  const items = [...document.querySelectorAll<HTMLElement>('to-menu.deck-submenu [popover]:popover-open [role^=menuitem]')];
  expect(items.map((x) => x.textContent!.trim())).toEqual(['Edit', 'Open in a new tab', 'Remove from slide']);
  items[0].click();
  await until(() => !!docDialog()?.querySelector('dialog[open] to-draw-editor'));
  docDialog()!
    .querySelector('to-draw-editor')!
    .dispatchEvent(new CustomEvent('docchange', { detail: 'rect 10 10 300 60\n', bubbles: true }));
  docDialog()!.querySelector<HTMLButtonElement>('.to-doc-dialog-done')!.click();
  await until(() => last() === '## Map\n\n```draw\nrect 10 10 300 60\n```\n');
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true, bubbles: true }));
  await until(() => last() === '## Map\n\n```draw\nrect 10 10 100 60\n```\n');
});

test('the speaker notes have the same padding in the editor and the show', async () => {
  const { el } = await editor('## Hello\n\n> Say hi\n');
  const notes = box(el, 'notes');
  const cs = getComputedStyle(notes);
  const twelve = (...v: string[]) => v.map((x) => Math.round((parseFloat(x) / remScale()) * 100) / 100);
  expect(twelve(cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft)).toEqual([12, 12, 12, 12]);
  const empty = await editor('## Hello\n');
  await until(() => !!box(empty.el, 'notes')?.classList.contains('blank'));
  const hint = getComputedStyle(box(empty.el, 'notes'), '::before');
  // The hint has the box's size and padding (the kit's text.css), so its text starts 12 pixels in.
  expect(twelve(`${parseFloat(hint.top) + parseFloat(hint.paddingTop)}`, `${parseFloat(hint.left) + parseFloat(hint.paddingLeft)}`)).toEqual([12, 12]);
  const { el: shown } = await editor('## Hello\n\n> Say hi\n');
  button(shown, 'Present').click();
  await until(() => !!shown.querySelector('.deck-show .notes'));
  expect(twelve(getComputedStyle(shown.querySelector('.deck-show .notes')!).padding)).toEqual([12]);
  key(window, 'Escape');
});

test('footnotes are numbered through the slide and typed at its bottom', async () => {
  const { el, last } = await editor('## Big words\n\n- One^[first]\n');
  await caretIn(el, 'title');
  await tapBar(el, 'text.footnote');
  // The headline's note comes first and has the caret. The words' note is second.
  await until(() => el.querySelectorAll('.deck-fn to-text').length === 2 && document.activeElement === footNote(el, 0));
  const words = footNote(el, 0);
  // The size is 15 of the layout's 960, scaled to the canvas.
  expect(Math.abs(parseFloat(getComputedStyle(words).fontSize) - (15 / 960) * el.querySelector('.deck-canvas')!.getBoundingClientRect().width)).toBeLessThan(0.5);
  expect(getComputedStyle(words).fontWeight).toBe('400');
  expect(words.getBoundingClientRect().height).toBeLessThan(60);
  await type(el, words, 'Big');
  await until(() => last() === '## Big words^[Big]\n\n- One^[first]\n');
  // A tap on a mark puts the caret at the end of its note, and Escape returns to the mark.
  el.querySelector<HTMLElement>('.deck-words .fn')!.click();
  await until(() => document.activeElement === footNote(el, 1));
  expect(el.querySelector('.deck-words .fn')!.textContent).toBe('2');
  footNote(el, 1).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await until(() => el.text('words')!.hasFocus());
  expect(el.text('words')!.sel?.focus).toEqual({ block: 0, offset: 4 });
  // The show draws the notes at the bottom of the slide too.
  expect(el.querySelector('.deck-thumb svg')!.innerHTML).toContain('first');
});

test('the editor opens with the caret at the end of the first headline, not scrolled', async () => {
  const doc = templates()[1].doc;
  const { el } = await editor(doc);
  el.focusFirst();
  await until(() => el.querySelector('to-text.deck-title')!.contains(document.activeElement));
  const title = el.text('title')!;
  expect(title.sel?.focus.offset).toBeGreaterThan(0);
  expect(el.querySelectorAll('.deck-thumb')[0].getAttribute('aria-current')).toBe('true');
  expect(document.scrollingElement!.scrollTop).toBe(0);
});

test('a paste from Google Docs keeps list items and their depth', async () => {
  const { el, last } = await editor('## One\n');
  await caretIn(el, 'words');
  const dt = new DataTransfer();
  dt.setData(
    'text/html',
    '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h2 dir="ltr"><span>Plan</span></h2><ul><li dir="ltr" aria-level="1"><p dir="ltr" role="presentation"><span style="font-weight:700;">Bold</span><span> start</span></p></li><ul><li dir="ltr" aria-level="2"><p dir="ltr" role="presentation"><span>nested</span></p></li></ul></ul></b>',
  );
  dt.setData('text/plain', 'Plan\nBold start\nnested');
  box(el, 'words').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  await el.updateComplete;
  await tick();
  expect(last()).toBe('## One\n\nPlan\n\n- **Bold** start\n  - nested\n');
  expect([...box(el, 'words').querySelectorAll('li')].map((li) => li.style.getPropertyValue('--d'))).toEqual(['0', '1']);
});

test('a deck too long for a QR code says so on its end card', async () => {
  const words = Array.from({ length: 900 }, (_, i) => `word${(i * 7919) % 100003}`).join(' ');
  const { el } = await editor(`## Long\n\n${words}\n`);
  const end = el.querySelector('.deck-end')!;
  expect(end.textContent).toContain('Too long for a QR code');
  expect(end.getAttribute('aria-label')).toBeNull();
  const { el: short } = await editor('## Short\n\n- a\n');
  expect(short.querySelector('.deck-end')!.textContent).toContain('QR code of this deck');
});

test("plain thumbnails follow the page's light or dark theme, themed ones do not", async () => {
  const root = document.documentElement;
  const was = root.dataset.theme;
  const lum = (css: string) => {
    const [r, g, b] = css.match(/\d+(\.\d+)?/g)!.map(Number);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const words = (el: HTMLElement) => getComputedStyle(el.querySelector('.deck-thumb svg text')!).fill;
  const ground = (el: HTMLElement) => getComputedStyle(el.querySelector('.deck-thumb')!).backgroundColor;
  try {
    root.dataset.theme = 'dark';
    const { el } = await editor('# Hello slide\n\n- one point\n');
    await until(() => !!el.querySelector('.deck-thumb svg text'));
    expect(lum(words(el)) - lum(ground(el))).toBeGreaterThan(120);
    root.dataset.theme = 'light';
    await until(() => lum(words(el)) < 100);
    expect(lum(ground(el)) - lum(words(el))).toBeGreaterThan(120);
    root.dataset.theme = 'dark';
    await until(() => lum(words(el)) > 150);
    // A slide with a theme is drawn on its own paper in both.
    const themed = await editor('---\ntheme: boardroom\n---\n# Hello slide\n');
    await until(() => !!themed.el.querySelector('.deck-thumb svg text'));
    expect(themed.el.querySelector('.deck-thumb svg text')!.getAttribute('fill')).toBe('#0f172a');
  } finally {
    if (was === undefined) delete root.dataset.theme;
    else root.dataset.theme = was;
  }
});

test('the presenter window shows the slide, the next one, the notes and a timer', async () => {
  const { el } = await editor('---\nqr: no\n---\n## One\n\n- First\n- Second\n\n> Smile.\n\n---\n\n## Two\n');
  const real = window.open;
  let win: Window | null = null;
  window.open = ((...a: Parameters<typeof window.open>) => (win = real.apply(window, a))) as typeof window.open;
  try {
    el.present();
    await until(() => !!el.querySelector('.deck-show .notes'));
    button(el, 'Presenter window').click();
    await until(() => !!win?.document.querySelector('.deck-presenter time'));
    const doc = win!.document;
    const slides = () => [...doc.querySelectorAll('main svg')].map((s) => s.textContent!.replace(/\s+/g, ' ').trim());
    expect(doc.querySelector('time')!.textContent).toMatch(/^0:0\d$/);
    expect(doc.querySelector('.notes')!.textContent).toBe('Smile.');
    // The notes are not on the slide the audience sees.
    await until(() => !el.querySelector('.deck-show .notes'));
    expect(slides()[0]).not.toContain('First');
    expect(slides()[1]).toContain('First');
    doc.body.dispatchEvent(new (win as unknown as typeof globalThis).KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await until(() => el.shown === 1 && slides()[1].includes('Second'));
    doc.querySelector<HTMLButtonElement>('button[aria-label="Next"]')!.click();
    await until(() => slides()[1] === 'Two');
    doc.querySelector<HTMLButtonElement>('button[aria-label="Next"]')!.click();
    await until(() => el.showing === 1 && doc.querySelector('main')!.textContent!.includes('End of the presentation'));
    expect(doc.querySelector('.notes')!.textContent).toBe('No notes on this slide');
    el.show(-1);
    await until(() => win!.closed);
    // If the browser blocks the window, a message says so and the show continues with its notes.
    window.open = () => null;
    el.present();
    await until(() => !!el.querySelector('.deck-show'));
    el.querySelector('.deck-show')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true, cancelable: true }));
    await until(() => !!el.querySelector('.deck-show .notes'));
  } finally {
    window.open = real;
    el.show(-1);
  }
});
