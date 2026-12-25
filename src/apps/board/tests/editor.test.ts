// The Board's editor in a real browser, mounted through `tinylittleoffice/editors` as a page other than the site mounts
// an app. The model's tests are in model.unit.test.ts.
import { expect, test, vi } from 'vitest';
import { page } from 'vitest/browser';
import { applyAll, parse, write, type Op } from '../../../doc/index.ts';
import { appOf } from '../../../kit/core/apps.ts';
import { caret } from '../../../kit/text/textops.ts';
import { labelOf } from '../../../kit/core/commands.ts';
import { host } from '../../../kit/core/host.ts';
import type { DocPick, Picked } from '../../../kit/core/element.ts';
import type { ToDialog } from '../../../kit/ui/dialog.ts';
import type { ToText } from '../../../kit/text/text.ts';
import type { ToBoardEditor } from '../editor.ts';
import { install, registerBoard } from '../../../board.ts';
import def from '../def.ts';
import COMMANDS from '../commands.ts';
import { moveCard } from '../model.ts';
import { board, settle, tick, until, type Heard } from './page.ts';

const HEAD = '---\nlanes: To do, Doing, Done\n---\nTask | Status:option | Owner\n--- | --- | ---\n';
const A = 'Write the brief | Doing | Ana\n';
const B = 'Book the room | To do | Ben\n';
const C = 'Send invites | Doing |\n';
const BOARD = HEAD + A + B + C;

const editor = (value = BOARD) => board(value);
const lanes = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.board-lane')];
const said = (x: ToText) => x.tx.textContent!.trim();
const laneName = (el: HTMLElement, i: number) => lanes(el)[i].querySelector<ToText>('.board-lane-name')!;
const cards = (el: HTMLElement, i: number) => [...lanes(el)[i].querySelectorAll<HTMLElement>('.board-card')];
const title = (el: HTMLElement, i: number, j: number) => cards(el, i)[j].querySelector<ToText>('.board-title')!;
/** Each lane's name and its cards' titles, as drawn. */
const drawn = (el: HTMLElement) => lanes(el).map((_, i) => [said(laneName(el, i)), cards(el, i).map((_, j) => said(title(el, i, j)))]);
const key = (on: HTMLElement, k: string, o: KeyboardEventInit = {}) => on.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, composed: true, ...o }));
const input = (x: ToText, inputType: string, data: string | null = null) => x.tx.dispatchEvent(new InputEvent('beforeinput', { inputType, data, bubbles: true, cancelable: true, composed: true }));
async function caretIn(el: ToBoardEditor, x: ToText, at = 99) {
  x.focus();
  await x.updateComplete;
  x.sel = caret(0, Math.min(at, said(x).length));
  await x.updateComplete;
  await settle(el);
}
async function type(el: ToBoardEditor, x: () => ToText, s: string) {
  for (const ch of s) {
    input(x(), 'insertText', ch);
    await el.updateComplete;
    await tick();
  }
  await settle(el);
}
const undo = async (el: ToBoardEditor) => {
  el.dispatchEvent(new CustomEvent('docundo', { cancelable: true }));
  await settle(el);
};
async function pick(el: ToBoardEditor, opener: HTMLElement, label: string) {
  opener.click();
  await until(() => !!document.querySelector('[popover]:popover-open'));
  const items = [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')];
  const item = items.find((x) => x.textContent!.trim() === label);
  if (!item) throw new Error(`no item ${label} among ${items.map((x) => x.textContent!.trim()).join(' | ')}`);
  item.click();
  await settle(el);
}
/** A whole card, which is what a pointer presses, taps and drags. There is no grip. */
const grip = (el: HTMLElement, i: number, j: number) => cards(el, i)[j];
/** A card's row of chips and people: a place on the card outside its title. */
const meta = (el: HTMLElement, i: number, j: number) => cards(el, i)[j].querySelector<HTMLElement>('.board-meta')!;
async function tapGrip(el: ToBoardEditor, i: number, j: number, o: MouseEventInit = {}) {
  grip(el, i, j).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...o }));
  await settle(el);
}
const pointer = (on: Element, type: string, x: number, y: number, pointerId: number, pointerType = 'mouse') =>
  on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, isPrimary: true, button: 0, pointerType, clientX: x, clientY: y }));
const ranged = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.board-card.ranged')].map((c) => c.querySelector<ToText>('.board-title')!.tx.textContent!.trim());
const contextButton = (el: HTMLElement, label: string) => [...el.querySelectorAll<HTMLButtonElement>('.board-context button')].find((b) => b.getAttribute('aria-label') === label)!;
async function clip(el: ToBoardEditor, type: 'copy' | 'cut' | 'paste', on: HTMLElement, data: Record<string, string> = {}) {
  const dt = new DataTransfer();
  for (const [k, v] of Object.entries(data)) dt.setData(k, v);
  on.dispatchEvent(new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true }));
  await settle(el);
  return dt;
}
/** A mouse drag: press on the card, move to (x, y), release. */
function drag(g: HTMLElement, x: number, y: number, pointerId: number) {
  const h = g.getBoundingClientRect();
  for (const [type, px, py] of [
    ['pointerdown', h.left + 4, h.top + 4],
    ['pointermove', x, y],
    ['pointerup', x, y],
  ] as const)
    g.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId, isPrimary: true, button: 0, pointerType: 'mouse', clientX: px, clientY: py }));
}

test('mount finds the Board by its id, and registering it twice does nothing', async () => {
  expect(appOf('board')).toBe(def);
  registerBoard();
  install();
  expect(appOf('board')).toBe(def);
  const { el } = await editor();
  expect(el.tagName.toLowerCase()).toBe('to-board-editor');
  expect(el.classList.contains('to-editor')).toBe(true);
  expect(document.querySelectorAll('to-shell, to-chrome')).toHaveLength(0);
  // The stylesheet is on the page: the lanes are panels and the board is a container.
  expect(getComputedStyle(el).display).toBe('block');
  expect(getComputedStyle(el.querySelector('.board')!).display).toBe('flex');
});

test("draws the document's lanes, counts, titles and fields, and focuses the first card", async () => {
  const { el } = await editor();
  expect(drawn(el)).toEqual([
    ['To do', ['Book the room']],
    ['Doing', ['Write the brief', 'Send invites']],
    ['Done', []],
  ]);
  expect(lanes(el).map((l) => l.querySelector('.board-count')!.textContent)).toEqual(['1', '2', '0']);
  // Owner is a person column: it draws initials, with the name in the tooltip and for screen readers.
  const ben = cards(el, 0)[0].querySelector<HTMLElement>('.board-person')!;
  expect([ben.querySelector('[aria-hidden]')!.textContent, ben.title, ben.querySelector('.sr-only')!.textContent]).toEqual(['B', 'Owner: Ben', 'Owner: Ben']);
  expect(lanes(el)[2].querySelector('.board-none')!.textContent).toBe('No cards');
  expect(el.querySelector('.board-total')!.textContent).toBe('3 cards');
  expect(title(el, 1, 1).tx.getAttribute('aria-label')).toBe('Title of card 2 in Doing');
  await el.focusFirst();
  await settle(el);
  expect(document.activeElement).toBe(title(el, 0, 0).tx);
});

test('typing a title writes its cell, and one undo takes back the burst', async () => {
  const { el, last, heard } = await editor();
  await caretIn(el, title(el, 1, 0), 5);
  await type(el, () => title(el, 1, 0), 'XY');
  expect(last()).toBe(HEAD + 'WriteXY the brief | Doing | Ana\n' + B + C);
  // Each change is announced first as ops. Applied to the old text they give the new text.
  const told = heard.filter((h): h is { ops: Op[]; base: number } => typeof h !== 'string');
  expect(told.length).toBeGreaterThan(0);
  expect(
    write(
      applyAll(
        parse(BOARD),
        told.flatMap((t) => t.ops),
      ),
    ),
  ).toBe(last());
  await caretIn(el, title(el, 0, 0), 0);
  await undo(el);
  expect(last()).toBe(BOARD);
  expect(document.activeElement).toBe(title(el, 1, 0).tx);
  expect(title(el, 1, 0).sel?.focus.offset).toBe(5);
});

test('Mod+Z inside the board undoes', async () => {
  const { el, last } = await editor();
  await caretIn(el, title(el, 0, 0));
  await type(el, () => title(el, 0, 0), '!');
  expect(last()).toBe(HEAD + A + 'Book the room! | To do | Ben\n' + C);
  key(title(el, 0, 0).tx, 'z', { ctrlKey: true });
  await settle(el);
  await until(() => last() === BOARD, 'Mod+Z never took the typing back');
});

test('Enter, Backspace and Delete in a title add, split, remove and join cards', async () => {
  const { el, last } = await editor();
  // Enter at the end adds an empty card after it in the same lane, with the caret in it.
  await caretIn(el, title(el, 1, 0));
  key(title(el, 1, 0).tx, 'Enter');
  input(title(el, 1, 0), 'insertParagraph');
  await settle(el);
  await until(() => cards(el, 1).length === 3);
  expect(drawn(el)[1]).toEqual(['Doing', ['Write the brief', '', 'Send invites']]);
  expect(document.activeElement).toBe(title(el, 1, 1).tx);
  // Backspace in the empty card removes it and puts the caret at the end of the card before.
  input(title(el, 1, 1), 'deleteContentBackward');
  await settle(el);
  expect(last()).toBe(BOARD);
  expect(document.activeElement).toBe(title(el, 1, 0).tx);
  // Enter in the middle splits the card.
  await caretIn(el, title(el, 1, 0), 5);
  input(title(el, 1, 0), 'insertParagraph');
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Write', 'the brief', 'Send invites']]);
  expect(document.activeElement).toBe(title(el, 1, 1).tx);
  // Backspace at the start of a card with no fields joins it to the card before.
  await caretIn(el, title(el, 1, 1), 0);
  input(title(el, 1, 1), 'deleteContentBackward');
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Writethe brief', 'Send invites']]);
  // Delete at the end joins the next card, which has no fields to lose.
  await caretIn(el, title(el, 1, 0));
  input(title(el, 1, 0), 'deleteContentForward');
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Writethe briefSend invites']]);
});

test("a title shows its cell's value, and typed text is stored as text", async () => {
  const { el, last } = await editor();
  const made = async (i: number, j: number) => {
    await caretIn(el, title(el, i, j));
    const n = cards(el, i).length;
    input(title(el, i, j), 'insertParagraph');
    await settle(el);
    await until(() => cards(el, i).length === n + 1, 'Enter never made a card');
  };
  // Type 007 into a new card one key at a time. The card shows 007 throughout and the table's cell is "'007". The
  // stored form must not replace the text under the caret.
  await made(0, 0);
  await type(el, () => title(el, 0, 1), '007');
  expect(drawn(el)[0]).toEqual(['To do', ['Book the room', '007']]);
  expect(title(el, 0, 1).sel?.focus.offset).toBe(3);
  expect(last()).toBe(HEAD + A + B + "'007 | To do |\n" + C);
  expect(cards(el, 0)[1].getAttribute('aria-label')).toBe('007');
  // The first undo empties the title, the second removes the card.
  await undo(el);
  expect(drawn(el)[0]).toEqual(['To do', ['Book the room', '']]);
  expect((parse(last()!).blocks[0] as { rows: string[][] }).rows[2]).toEqual(['', 'To do', '']);
  await undo(el);
  expect(last()).toBe(BOARD);
  // A typed =1+1 stays text. Split it with Enter and join it again with Backspace: each half shows its own words.
  await made(0, 0);
  await type(el, () => title(el, 0, 1), '=1+1 008');
  expect(drawn(el)[0]).toEqual(['To do', ['Book the room', '=1+1 008']]);
  expect(last()).toContain("\n'=1+1 008 | To do |\n");
  await caretIn(el, title(el, 0, 1), 4);
  input(title(el, 0, 1), 'insertParagraph');
  await settle(el);
  expect(drawn(el)[0]).toEqual(['To do', ['Book the room', '=1+1', '008']]);
  expect(last()).toContain("\n'=1+1 | To do |\n'008 | To do |\n");
  await caretIn(el, title(el, 0, 2), 0);
  input(title(el, 0, 2), 'deleteContentBackward');
  await settle(el);
  expect(drawn(el)[0]).toEqual(['To do', ['Book the room', '=1+1008']]);
  expect(last()).toContain("\n'=1+1008 | To do |\n");
  expect(title(el, 0, 1).sel?.focus.offset).toBe(4);
});

test(`a card whose cell is "'007" shows 007, also when pasted from a table`, async () => {
  const { el, last } = await board(HEAD + "'007 | To do | '1200\n" + A);
  expect(drawn(el)).toEqual([
    ['To do', ['007']],
    ['Doing', ['Write the brief']],
    ['Done', []],
  ]);
  expect(cards(el, 0)[0].querySelector<HTMLElement>('.board-person')!.title).toBe('Owner: 1200');
  await caretIn(el, title(el, 1, 0));
  await clip(el, 'paste', title(el, 1, 0).tx, { 'text/plain': "Task | Status:option | Owner\n--- | --- | ---\n'008 | Doing | Ana\n'=SUM(1) | Doing |\n" });
  expect(drawn(el)[1]).toEqual(['Doing', ['Write the brief', '008', '=SUM(1)']]);
  expect(last()).toBe(HEAD + "'007 | To do | '1200\n" + A + "'008 | Doing | Ana\n'=SUM(1) | Doing |\n");
});

test('a money column used as the title shows amounts, and typed words stay words', async () => {
  const text = '---\nlanes: To do\n---\nCost:money | Status:option\n--- | ---\n120 | To do\n';
  const { el, last } = await board(text);
  expect(drawn(el)).toEqual([['To do', ['$120.00']]]);
  const x = () => title(el, 0, 0);
  await caretIn(el, x());
  x().sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 7 } };
  await settle(el);
  await type(el, x, '130');
  expect(said(x())).toBe('130');
  expect(last()).toBe(text.replace('\n120 |', "\n'130 |"));
  await undo(el);
  expect(last()).toBe(text);
  expect(said(x())).toBe('$120.00');
});

test('arrow keys in a title move the caret between cards and move cards', async () => {
  const { el, last } = await editor();
  await caretIn(el, title(el, 1, 0), 3);
  key(title(el, 1, 0).tx, 'ArrowDown');
  await settle(el);
  expect(document.activeElement).toBe(title(el, 1, 1).tx);
  key(title(el, 1, 1).tx, 'ArrowUp');
  await settle(el);
  expect(document.activeElement).toBe(title(el, 1, 0).tx);
  key(title(el, 1, 0).tx, 'ArrowDown', { altKey: true });
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Send invites', 'Write the brief']]);
  expect(document.activeElement).toBe(title(el, 1, 1).tx);
  expect(title(el, 1, 1).sel?.focus.offset).toBe(3);
  key(title(el, 1, 1).tx, 'ArrowUp', { altKey: true });
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Write the brief', 'Send invites']]);
  key(title(el, 1, 0).tx, 'ArrowDown', { altKey: true });
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Send invites', 'Write the brief']]);
  key(title(el, 1, 1).tx, 'ArrowRight', { altKey: true, ctrlKey: true });
  await settle(el);
  expect(drawn(el).map(([n, c]) => [n, (c as string[]).length])).toEqual([
    ['To do', 1],
    ['Doing', 1],
    ['Done', 1],
  ]);
  expect(last()).toContain('\nWrite the brief | Done | Ana\n');
  expect(document.activeElement).toBe(title(el, 2, 0).tx);
  key(title(el, 2, 0).tx, 'ArrowLeft', { altKey: true, ctrlKey: true });
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Send invites', 'Write the brief']]);
  key(title(el, 1, 1).tx, 'd', { ctrlKey: true });
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Send invites', 'Write the brief', 'Write the brief']]);
  expect(document.activeElement).toBe(title(el, 1, 2).tx);
});

test('moving a card sends ops that rebuild the same board', async () => {
  const { el, last } = await editor();
  const told: { ops: Op[]; base: number }[] = [];
  el.addEventListener('docops', (e) => told.push((e as CustomEvent<{ ops: Op[]; base: number }>).detail));
  await caretIn(el, title(el, 1, 0), 3);
  key(title(el, 1, 0).tx, 'ArrowDown', { altKey: true });
  await settle(el);
  key(title(el, 1, 1).tx, 'ArrowRight', { altKey: true, ctrlKey: true });
  await settle(el);
  expect(last()).toContain('\nWrite the brief | Done | Ana\n');
  expect(told.map((t) => t.base)).toStrictEqual([0, told[0].ops.length]);
  expect(
    write(
      applyAll(
        parse(BOARD),
        told.flatMap((t) => t.ops),
      ),
    ),
  ).toBe(last());
});

/** Double-clicks a lane's name, which makes it a field. */
async function rename(el: ToBoardEditor, i: number) {
  laneName(el, i).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  await settle(el);
}
/** Selects lane `i` by a double click on its head, on the count so that the name is not hit. */
async function hold(el: ToBoardEditor, i: number) {
  lanes(el)
    [i].querySelector<HTMLElement>('.board-head .board-count')!
    .dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  await settle(el);
}
/** The buttons of the selected lane `i`. */
const handTools = (el: HTMLElement, i: number) => [...lanes(el)[i].querySelectorAll<HTMLButtonElement>('.board-hand-tools button')];
const toolNames = (el: HTMLElement, i: number) => handTools(el, i).map((b) => b.getAttribute('aria-label'));
/** Selects lane `i` and presses its button `label`. */
async function tool(el: ToBoardEditor, i: number, label: string) {
  await hold(el, i);
  const b = handTools(el, i).find((x) => x.getAttribute('aria-label') === label);
  if (!b) throw new Error(`no button ${label} among ${toolNames(el, i).join(' | ')}`);
  b.click();
  await settle(el);
}
/**
 * Runs a lane command (`board.lane.<id>`) as the drawer's search does. It acts on the selected lane, or the caret's
 * lane when none is selected.
 */
async function runLane(el: ToBoardEditor, id: string) {
  const cmd = COMMANDS.find((c) => c.id === `board.lane.${id}`)!;
  expect(!cmd.when || cmd.when(el), `${cmd.id} in force`).toBe(true);
  await cmd.does(el);
  await settle(el);
}
const shaping = (el: HTMLElement) => lanes(el).map((l) => l.hasAttribute('data-shaping'));

test("a lane's name is edited in place: Enter keeps it, Escape cancels", async () => {
  const { el, last } = await editor();
  // As a heading it takes focus and ignores typing.
  expect(laneName(el, 1).tx.getAttribute('contenteditable')).toBe('false');
  expect(laneName(el, 1).getAttribute('title')).toBe('Double-click to rename');
  await rename(el, 1);
  expect(laneName(el, 1).tx.getAttribute('contenteditable')).toBe('true');
  expect(document.activeElement).toBe(laneName(el, 1).tx);
  // The name is selected, so typing replaces it.
  expect(laneName(el, 1).sel).toMatchObject({ anchor: { offset: 0 }, focus: { offset: 5 } });
  await caretIn(el, laneName(el, 1));
  await type(el, () => laneName(el, 1), ' now');
  // Nothing is written while typing.
  expect(el.value).toBe(BOARD);
  input(laneName(el, 1), 'insertParagraph');
  await settle(el);
  expect(last()).toBe('---\nlanes: To do, Doing now, Done\n---\nTask | Status:option | Owner\n--- | --- | ---\nWrite the brief | Doing now | Ana\n' + B + 'Send invites | Doing now |\n');
  // Enter shows the name again and focuses it.
  expect(laneName(el, 1).tx.getAttribute('contenteditable')).toBe('false');
  expect(document.activeElement).toBe(laneName(el, 1).tx);
  // Escape restores the old name.
  key(laneName(el, 0).tx, 'Enter');
  await settle(el);
  expect(laneName(el, 0).tx.getAttribute('contenteditable')).toBe('true');
  await caretIn(el, laneName(el, 0));
  await type(el, () => laneName(el, 0), 'xx');
  key(laneName(el, 0).tx, 'Escape');
  await settle(el);
  expect(said(laneName(el, 0))).toBe('To do');
  expect(laneName(el, 0).tx.getAttribute('contenteditable')).toBe('false');
  expect(last()).toContain('lanes: To do, Doing now, Done');
  // F2 also opens the field, and a blur keeps the name.
  key(laneName(el, 2).tx, 'F2');
  await settle(el);
  await caretIn(el, laneName(el, 2));
  await type(el, () => laneName(el, 2), '!');
  await caretIn(el, title(el, 0, 0));
  expect(last()).toContain('lanes: To do, Doing now, Done!');
  // Down on a lane's name goes to its first card.
  laneName(el, 1).tx.focus();
  key(laneName(el, 1).tx, 'ArrowDown');
  await settle(el);
  expect(document.activeElement).toBe(title(el, 1, 0).tx);
  await undo(el);
  expect(last()).toContain('lanes: To do, Doing now, Done\n');
});

test('an empty or duplicate lane name is refused with a message', async () => {
  const { el, last } = await editor();
  const said = () => lanes(el)[1].querySelector('.board-lane-error')?.textContent ?? '';
  await rename(el, 1);
  input(laneName(el, 1), 'deleteContentBackward');
  await settle(el);
  input(laneName(el, 1), 'insertParagraph');
  await settle(el);
  expect(said()).toBe('A lane needs a name.');
  expect(lanes(el)[1].querySelector('.board-lane-error')!.getAttribute('role')).toBe('alert');
  expect(laneName(el, 1).tx.getAttribute('contenteditable')).toBe('true');
  expect(el.value).toBe(BOARD);
  await type(el, () => laneName(el, 1), 'Done');
  input(laneName(el, 1), 'insertParagraph');
  await settle(el);
  expect(said()).toBe('There is already a lane called Done.');
  expect(el.value).toBe(BOARD);
  // Typing again clears the message. A blur with a refused name restores the old one, with a message.
  await type(el, () => laneName(el, 1), '!');
  expect(said()).toBe('');
  laneName(el, 1).sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 5 } };
  await type(el, () => laneName(el, 1), 'To do');
  await caretIn(el, title(el, 0, 0));
  expect(said()).toBe('There is already a lane called To do.');
  expect(laneName(el, 1).tx.textContent!.trim()).toBe('Doing');
  expect(last()).toBeUndefined();
});

test('a page can refuse a lane change, or make it itself with own-lanes', async () => {
  const { el, last } = await editor();
  const heard: [string, unknown][] = [];
  let refuse = true;
  for (const type of ['lanerename', 'laneadd', 'lanemove', 'lanedelete'])
    el.addEventListener(type, (e) => {
      heard.push([type, (e as CustomEvent).detail]);
      expect(e.bubbles && e.cancelable).toBe(true);
      if (refuse) e.preventDefault();
    });
  // The page refuses each change, and the board stays the same.
  await rename(el, 1);
  await type(el, () => laneName(el, 1), 'Active');
  input(laneName(el, 1), 'insertParagraph');
  await settle(el);
  expect(said(laneName(el, 1))).toBe('Doing');
  await tool(el, 0, 'Move right');
  await tool(el, 2, 'Delete lane');
  await caretIn(el, title(el, 1, 0));
  await pick(el, el.querySelector<HTMLButtonElement>('to-insert > button')!, 'Lane');
  expect(heard).toStrictEqual([
    ['lanerename', { from: 'Doing', to: 'Active' }],
    ['lanemove', { name: 'To do', from: 0, to: 1 }],
    ['lanedelete', { name: 'Done', cards: 0 }],
    ['laneadd', { name: 'New lane', at: 2 }],
  ]);
  expect(last()).toBeUndefined();
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'Done']);
  // The page allows each change, and it is made.
  refuse = false;
  await rename(el, 1);
  await type(el, () => laneName(el, 1), 'Active');
  input(laneName(el, 1), 'insertParagraph');
  await settle(el);
  await tool(el, 0, 'Move right');
  expect(drawn(el).map(([n]) => n)).toEqual(['Active', 'To do', 'Done']);
  expect(heard.at(-1)).toStrictEqual(['lanemove', { name: 'To do', from: 0, to: 1 }]);
  // With own-lanes the board only announces the change. The page then gives it the new document.
  el.ownLanes = true;
  await settle(el);
  const before = last();
  await tool(el, 2, 'Delete lane');
  await rename(el, 0);
  await type(el, () => laneName(el, 0), 'Live');
  input(laneName(el, 0), 'insertParagraph');
  await settle(el);
  expect(heard.slice(-2)).toStrictEqual([
    ['lanedelete', { name: 'Done', cards: 0 }],
    ['lanerename', { from: 'Active', to: 'Live' }],
  ]);
  expect(last()).toBe(before);
  expect(drawn(el).map(([n]) => n)).toEqual(['Active', 'To do', 'Done']);
});

test('carried only with own-lanes offers lane changes but changes nothing itself', async () => {
  const { el, heard } = await editor();
  const told: unknown[] = [];
  el.addEventListener('lanerename', (e) => told.push((e as CustomEvent).detail));
  Object.assign(el, { carryOnly: true });
  await settle(el);
  await hold(el, 1);
  expect(shaping(el)).toEqual([false, false, false]);
  await rename(el, 1);
  expect(laneName(el, 1).tx.getAttribute('contenteditable')).toBe('false');
  el.ownLanes = true;
  await settle(el);
  await hold(el, 1);
  expect(shaping(el)).toEqual([false, true, false]);
  expect(toolNames(el, 1)).toEqual(['Move left', 'Move right', 'Delete lane']);
  expect(lanes(el)[1].querySelectorAll('.board-dots button')).toHaveLength(8);
  // The other lane commands in the drawer's search work on the selected lane, except Add a card.
  const offered = COMMANDS.filter((c) => c.id.startsWith('board.lane.') && c.id !== 'board.lane.new' && (!c.when || c.when(el))).map((c) => c.id);
  expect(offered).toEqual(['board.lane.rename', 'board.lane.left', 'board.lane.right', 'board.lane.narrow', 'board.lane.widen', 'board.lane.collapse', 'board.lane.color', 'board.lane.delete']);
  await rename(el, 1);
  expect(laneName(el, 1).tx.getAttribute('contenteditable')).toBe('true');
  await type(el, () => laneName(el, 1), 'Active');
  input(laneName(el, 1), 'insertParagraph');
  await settle(el);
  expect(told).toStrictEqual([{ from: 'Doing', to: 'Active' }]);
  expect(heard).toStrictEqual([]);
  expect(el.value).toBe(BOARD);
});

test("Insert adds a card or lane after the current one, and a lane's buttons work", async () => {
  const { el, last } = await editor();
  const insert = () => el.querySelector<HTMLButtonElement>('to-insert > button')!;
  await caretIn(el, title(el, 1, 0));
  await pick(el, insert(), 'Card');
  expect(drawn(el)[1]).toEqual(['Doing', ['Write the brief', '', 'Send invites']]);
  expect(document.activeElement).toBe(title(el, 1, 1).tx);
  // A new card is a table row in the same lane, after the current card and before the lane's next one.
  expect((parse(last()!).blocks[0] as { rows: string[][] }).rows).toEqual([
    ['Write the brief', 'Doing', 'Ana'],
    ['Book the room', 'To do', 'Ben'],
    ['', 'Doing', ''],
    ['Send invites', 'Doing', ''],
  ]);
  await pick(el, insert(), 'Lane');
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'New lane', 'Done']);
  expect(last()).toContain('lanes: To do, Doing, New lane, Done');
  // A new lane's name is a field with its text selected. Escape keeps the default name.
  expect(laneName(el, 2).tx.getAttribute('contenteditable')).toBe('true');
  expect(document.activeElement).toBe(laneName(el, 2).tx);
  key(laneName(el, 2).tx, 'Escape');
  await settle(el);
  await hold(el, 2);
  expect(toolNames(el, 2)).toEqual(['Move left', 'Move right', 'Add a card', 'Delete lane']);
  for (const b of handTools(el, 2)) expect(b.title).toBe(b.getAttribute('aria-label'));
  // The lane stays selected after it moves.
  await tool(el, 2, 'Move right');
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'Done', 'New lane']);
  expect(shaping(el)).toEqual([false, false, false, true]);
  expect(handTools(el, 3).find((b) => b.getAttribute('aria-label') === 'Move right')!.disabled).toBe(true);
  await tool(el, 3, 'Move left');
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'New lane', 'Done']);
  // Rename lane in the drawer's search opens the name as a field with its text selected. The lane stays selected after
  // Enter.
  await runLane(el, 'rename');
  expect(document.activeElement).toBe(laneName(el, 2).tx);
  expect(laneName(el, 2).sel).toMatchObject({ anchor: { offset: 0 }, focus: { offset: 8 } });
  input(laneName(el, 2), 'insertText', 'Review');
  await settle(el);
  input(laneName(el, 2), 'insertParagraph');
  await settle(el);
  expect(last()).toContain('lanes: To do, Doing, Review, Done');
  // Enter shows the name again and focuses it.
  expect(document.activeElement).toBe(laneName(el, 2).tx);
  expect(drawn(el)[2]).toEqual(['Review', []]);
  expect(shaping(el)).toEqual([false, false, true, false]);
  await tool(el, 2, 'Add a card');
  expect(drawn(el)[2]).toEqual(['Review', ['']]);
  expect(document.activeElement).toBe(title(el, 2, 0).tx);
  // Focusing a card deselects the lane.
  expect(shaping(el)).toEqual([false, false, false, false]);
  await tool(el, 2, 'Delete lane');
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'Done']);
  expect(last()).toContain('lanes: To do, Doing, Done');
  await undo(el);
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'Review', 'Done']);
});

test('a tap outside the title selects a card, which the bar and keys then move or delete', async () => {
  const { el, last } = await editor();
  await tapGrip(el, 1, 0);
  await tapGrip(el, 1, 1, { shiftKey: true });
  expect(ranged(el)).toEqual(['Write the brief', 'Send invites']);
  const labels = [...el.querySelectorAll('.board-context button')].map((b) => b.getAttribute('aria-label'));
  expect(labels).toEqual(['Edit', 'Move up', 'Move down', 'Open', 'Move to…', 'Duplicate', 'Copy', 'Cut', 'Paste', 'Delete']);
  // Move to… lists the lanes, with the current one checked and disabled.
  contextButton(el, 'Move to…').click();
  await until(() => !!el.querySelector('to-menu.board-moveto [popover]:popover-open'));
  const items = [...el.querySelectorAll<HTMLButtonElement>('to-menu.board-moveto [role^=menuitem]')];
  expect(items.map((b) => [b.textContent!.trim(), b.getAttribute('aria-checked'), b.disabled])).toEqual([
    ['To do', 'false', false],
    ['Doing', 'true', true],
    ['Done', 'false', false],
  ]);
  items[2].click();
  await settle(el);
  expect(drawn(el)).toEqual([
    ['To do', ['Book the room']],
    ['Doing', []],
    ['Done', ['Write the brief', 'Send invites']],
  ]);
  expect(ranged(el)).toEqual(['Write the brief', 'Send invites']);
  key(el.querySelector<HTMLElement>('.board')!, 'ArrowLeft', { altKey: true, ctrlKey: true });
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Write the brief', 'Send invites']]);
  // Mod+Right moves the cards to the next lane by writing their status cells.
  key(el.querySelector<HTMLElement>('.board')!, 'ArrowRight', { ctrlKey: true });
  await settle(el);
  expect(last()).toBe(HEAD + 'Write the brief | Done | Ana\nSend invites | Done |\n' + B);
  expect(ranged(el)).toEqual(['Write the brief', 'Send invites']);
  key(el.querySelector<HTMLElement>('.board')!, 'ArrowLeft', { ctrlKey: true });
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Write the brief', 'Send invites']]);
  contextButton(el, 'Delete').click();
  await settle(el);
  expect(last()).toBe(HEAD + B);
  expect(drawn(el)[1]).toEqual(['Doing', []]);
});

test('copied cards paste as cards, and lines pasted in a title become cards', async () => {
  const { el, last } = await editor();
  await tapGrip(el, 0, 0);
  const board = el.querySelector<HTMLElement>('.board')!;
  const out = await clip(el, 'copy', board);
  expect(out.getData('text/plain')).toBe('Task | Status:option | Owner\n--- | --- | ---\nBook the room | To do | Ben\n');
  expect(out.getData('text/html')).toContain('<table');
  await tapGrip(el, 1, 1);
  await clip(el, 'paste', board, { 'text/plain': out.getData('text/plain'), 'text/html': out.getData('text/html') });
  expect(drawn(el)[1]).toEqual(['Doing', ['Write the brief', 'Book the room']]);
  expect(last()).toContain('\nBook the room | Doing | Ben\n');
  await caretIn(el, title(el, 0, 0));
  await clip(el, 'paste', title(el, 0, 0).tx, { 'text/plain': 'Buy pens\nBuy paper\n' });
  expect(drawn(el)[0]).toEqual(['To do', ['Book the room', 'Buy pens', 'Buy paper']]);
});

test('a mouse drags a card into another lane, with a slot and a ghost', async () => {
  const { el, last, heard } = await editor();
  expect(el.querySelector('.board-grip, [data-board-handle]')).toBeNull();
  // The press is on the title's words, before the title has focus.
  const g = title(el, 0, 0).tx;
  const h = g.getBoundingClientRect();
  const to = cards(el, 1)[1].getBoundingClientRect();
  const from = cards(el, 0)[0].getBoundingClientRect();
  const at = (type: string, x: number, y: number) => pointer(g, type, x, y, 7);
  at('pointerdown', h.left + 4, h.top + 4);
  // The board takes the press, so there is no caret and no text selection.
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: h.left + 4, clientY: h.top + 4 });
  g.dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  at('pointermove', to.left + 40, to.top + 4);
  await settle(el);
  expect(el.over).toEqual({ lane: 1, pos: 1 });
  // A slot as tall as the card shows where it would land, before Send invites.
  expect(getComputedStyle(cards(el, 0)[0]).display).toBe('none');
  const slot = lanes(el)[1].querySelector<HTMLElement>('.board-slot')!;
  expect(slot.nextElementSibling).toBe(cards(el, 1)[1]);
  expect(Math.abs(slot.getBoundingClientRect().height - from.height)).toBeLessThan(1.5);
  expect(slot.getAttribute('aria-hidden')).toBe('true');
  expect(lanes(el)[0].querySelector('.board-slot')).toBeNull();
  // A ghost of the card follows the pointer, hidden from screen readers.
  const ghost = document.querySelector<HTMLElement>('.board-ghost')!;
  expect(ghost.querySelector('.board-title')!.textContent).toBe('Book the room');
  expect(ghost.querySelector('.board-person')).not.toBeNull();
  expect(ghost.getAttribute('aria-hidden')).toBe('true');
  expect(Math.abs(ghost.getBoundingClientRect().width - from.width)).toBeLessThan(6);
  expect(Math.abs(parseFloat(ghost.style.left) - (to.left + 40 - (h.left + 4 - from.left)))).toBeLessThan(2);
  at('pointerup', to.left + 40, to.top + 4);
  // The click that ends the drag does not count as a tap: nothing is selected and no caret is placed.
  const click = new MouseEvent('click', { bubbles: true, cancelable: true });
  el.querySelector('.board')!.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
  await settle(el);
  expect(document.querySelector('.board-ghost, .board-slot')).toBe(null);
  expect(ranged(el)).toEqual([]);
  expect(drawn(el)).toEqual([
    ['To do', []],
    ['Doing', ['Write the brief', 'Book the room', 'Send invites']],
    ['Done', []],
  ]);
  expect(last()).toBe(HEAD + A + 'Book the room | Doing | Ben\n' + C);
  // The page received the move as ops before the text, and the ops give the same board.
  const [ops, text] = heard.slice(-2) as [{ ops: Op[]; base: number }, string];
  expect(text).toBe(last());
  expect(write(applyAll(parse(BOARD), ops.ops))).toBe(text);
  // One undo reverts it.
  await undo(el);
  expect(last()).toBe(BOARD);
  el.dispatchEvent(new CustomEvent('docredo', { cancelable: true }));
  await settle(el);
  expect(last()).toBe(HEAD + A + 'Book the room | Doing | Ben\n' + C);
  // Drag by the card's chips into an empty lane, past its end.
  const empty = lanes(el)[0].getBoundingClientRect();
  drag(meta(el, 1, 0), empty.left + 40, empty.bottom - 6, 8);
  await settle(el);
  expect(drawn(el)[0]).toEqual(['To do', ['Write the brief']]);
  // Escape cancels a drag.
  const now = last();
  const c = cards(el, 1)[0].getBoundingClientRect();
  pointer(cards(el, 1)[0], 'pointerdown', c.left + 8, c.top + 8, 9);
  pointer(cards(el, 1)[0], 'pointermove', empty.left + 40, empty.top + 60, 9);
  await settle(el);
  expect(el.carrying).toBeGreaterThanOrEqual(0);
  key(el, 'Escape');
  pointer(cards(el, 1)[0], 'pointerup', empty.left + 40, empty.top + 60, 9);
  await settle(el);
  expect(last()).toBe(now);
  expect(document.querySelector('.board-ghost')).toBe(null);
});

test('a mouse press that moves less than 6px is a click', async () => {
  const { el } = await editor();
  const card = cards(el, 1)[0];
  const r = card.getBoundingClientRect();
  pointer(meta(el, 1, 0), 'pointerdown', r.left + 10, r.bottom - 10, 21);
  pointer(meta(el, 1, 0), 'pointermove', r.left + 14, r.bottom - 10, 21);
  await settle(el);
  expect(el.carrying).toBe(-1);
  expect(document.querySelector('.board-ghost')).toBe(null);
  pointer(meta(el, 1, 0), 'pointermove', r.left + 17, r.bottom - 10, 21);
  await settle(el);
  expect(el.carrying).toBe(0);
  pointer(meta(el, 1, 0), 'pointerup', r.left + 17, r.bottom - 10, 21);
  el.querySelector('.board')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await settle(el);
  expect(el.value).toBe(BOARD);
  // A click outside the title selects the card. A click on the title's words places the caret there.
  pointer(meta(el, 1, 0), 'pointerdown', r.left + 10, r.bottom - 10, 22);
  pointer(meta(el, 1, 0), 'pointermove', r.left + 13, r.bottom - 8, 22);
  pointer(meta(el, 1, 0), 'pointerup', r.left + 13, r.bottom - 8, 22);
  meta(el, 1, 0).click();
  await settle(el);
  expect(ranged(el)).toEqual(['Write the brief']);
  const x = title(el, 0, 0).tx;
  const w = x.getBoundingClientRect();
  const range = document.createRange();
  const words = document.createTreeWalker(x, NodeFilter.SHOW_TEXT).nextNode()!;
  range.setStart(words, 4);
  range.setEnd(words, 5);
  const p = range.getBoundingClientRect();
  pointer(x, 'pointerdown', p.left + 1, w.top + w.height / 2, 23);
  pointer(x, 'pointerup', p.left + 1, w.top + w.height / 2, 23);
  x.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.left + 1, clientY: w.top + w.height / 2 }));
  await settle(el);
  expect(document.activeElement).toBe(x);
  expect(title(el, 0, 0).sel?.focus.offset).toBe(4);
  // A press inside the title being edited belongs to the text and starts no drag.
  pointer(x, 'pointerdown', p.left + 1, w.top + 4, 24);
  pointer(x, 'pointermove', p.left + 80, w.top + 40, 24);
  await settle(el);
  expect(el.carrying).toBe(-1);
  pointer(x, 'pointerup', p.left + 80, w.top + 40, 24);
});

test('a finger scrolls when it moves at once, and drags after a hold', async () => {
  const { el, last } = await editor();
  const card = () => cards(el, 1)[0];
  const r = card().getBoundingClientRect();
  const to = lanes(el)[2].getBoundingClientRect();
  // Moving before the card lifts scrolls the page: the browser sends pointercancel.
  pointer(card(), 'pointerdown', r.left + 10, r.top + 10, 31, 'touch');
  pointer(card(), 'pointermove', r.left + 10, r.top + 40, 31, 'touch');
  pointer(card(), 'pointermove', to.left + 40, to.top + 60, 31, 'touch');
  await settle(el);
  expect(el.carrying).toBe(-1);
  expect(el.lifting).toBe(-1);
  pointer(card(), 'pointercancel', to.left + 40, to.top + 60, 31, 'touch');
  // A short tap lifts nothing, and the click after it selects the card.
  pointer(card(), 'pointerdown', r.left + 10, r.top + 10, 32, 'touch');
  pointer(card(), 'pointerup', r.left + 10, r.top + 10, 32, 'touch');
  expect(el.lifting).toBe(-1);
  // After a hold the card lifts. A touchmove then moves the card instead of scrolling the page.
  pointer(card(), 'pointerdown', r.left + 10, r.top + 10, 33, 'touch');
  await until(() => el.lifting === 0, 'the card never lifted');
  await settle(el);
  expect(card().classList.contains('lifting')).toBe(true);
  const scroll = new TouchEvent('touchmove', { bubbles: true, cancelable: true });
  card().dispatchEvent(scroll);
  expect(scroll.defaultPrevented).toBe(true);
  const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
  card().dispatchEvent(menu);
  expect(menu.defaultPrevented).toBe(true);
  pointer(card(), 'pointermove', r.left + 10, r.top + 30, 33, 'touch');
  pointer(card(), 'pointermove', to.left + 40, to.top + 60, 33, 'touch');
  await settle(el);
  expect(el.carrying).toBe(0);
  pointer(card(), 'pointerup', to.left + 40, to.top + 60, 33, 'touch');
  await settle(el);
  expect(drawn(el)[2]).toEqual(['Done', ['Write the brief']]);
  expect(last()).toBe(HEAD + 'Write the brief | Done | Ana\n' + B + C);
  // With no card lifted, a touchmove scrolls the page.
  const free = new TouchEvent('touchmove', { bubbles: true, cancelable: true });
  cards(el, 0)[0].dispatchEvent(free);
  expect(free.defaultPrevented).toBe(false);
});

test('dragging a card near an edge scrolls the board or the lane', async () => {
  await page.viewport(1100, 800);
  const { el } = await editor((await def.templates!()).find((x) => x.id === 'pipeline')!.doc);
  const board = el.querySelector<HTMLElement>('.board')!;
  expect(board.scrollLeft).toBe(0);
  const b = board.getBoundingClientRect();
  const r = cards(el, 0)[0].getBoundingClientRect();
  pointer(cards(el, 0)[0], 'pointerdown', r.left + 10, r.top + 10, 41);
  pointer(cards(el, 0)[0], 'pointermove', b.right - 8, r.top + 30, 41);
  await until(() => board.scrollLeft > 40, 'the lanes never scrolled');
  pointer(cards(el, 0)[0], 'pointerup', b.right - 8, r.top + 30, 41);
  await settle(el);
  board.scrollLeft = 0;
  // A lane with a height of its own scrolls when a card is held near its bottom.
  el.style.setProperty('--to-board-lane-h', '6rem');
  await settle(el);
  const list = lanes(el)[0].querySelector<HTMLElement>('.board-cards')!;
  expect(list.scrollHeight).toBeGreaterThan(list.clientHeight);
  const l = list.getBoundingClientRect();
  const c = cards(el, 1)[0].getBoundingClientRect();
  pointer(cards(el, 1)[0], 'pointerdown', c.left + 10, c.top + 10, 42);
  pointer(cards(el, 1)[0], 'pointermove', l.left + 30, l.bottom - 4, 42);
  await until(() => list.scrollTop > 0, 'the lane never scrolled');
  key(el, 'Escape');
  pointer(cards(el, 1)[0], 'pointerup', l.left + 30, l.bottom - 4, 42);
  await settle(el);
});

test("a blank board has three empty lanes and focuses the first lane's name", async () => {
  const { el, last } = await editor(def.blank());
  expect(def.blank()).toBe('---\nlanes: To do, Doing, Done\n---\nTitle | Status:option\n--- | ---\n');
  expect(drawn(el)).toEqual([
    ['To do', []],
    ['Doing', []],
    ['Done', []],
  ]);
  await el.focusFirst();
  await settle(el);
  expect(document.activeElement).toBe(laneName(el, 0).tx);
  key(laneName(el, 0).tx, 'Enter');
  await settle(el);
  await type(el, () => laneName(el, 0), 'Ideas');
  input(laneName(el, 0), 'insertParagraph');
  await settle(el);
  expect(last()).toBe('---\nlanes: Ideas, Doing, Done\n---\nTitle | Status:option\n--- | ---\n');
  expect(document.activeElement).toBe(laneName(el, 0).tx);
});

test('on a wide screen the lanes scroll sideways and the page does not', async () => {
  await page.viewport(1100, 800);
  const { el } = await editor((await def.templates!()).find((x) => x.id === 'pipeline')!.doc);
  const board = el.querySelector<HTMLElement>('.board')!;
  const [a, b] = lanes(el).map((l) => l.getBoundingClientRect());
  expect(Math.round(b.top)).toBe(Math.round(a.top));
  expect(b.left).toBeGreaterThan(a.right);
  expect(board.scrollWidth).toBeGreaterThan(board.clientWidth);
  expect(getComputedStyle(board).overflowX).toBe('auto');
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
  // Focusing the title of a card in a hidden lane scrolls that lane into view.
  const far = lanes(el).length - 1;
  await el.focusTitle(Number(cards(el, far)[0].dataset.row));
  await settle(el);
  const r = cards(el, far)[0].getBoundingClientRect();
  const box = board.getBoundingClientRect();
  expect(r.right).toBeLessThanOrEqual(box.right + 1);
});

test('at phone width the lanes stack and nothing is wider than the page', async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor();
    const [a, b] = lanes(el).map((l) => l.getBoundingClientRect());
    expect(b.top).toBeGreaterThanOrEqual(a.bottom);
    expect(a.width).toBeGreaterThan(300);
    for (const x of el.querySelectorAll<HTMLElement>('.board-lane, .board-card')) expect(x.getBoundingClientRect().right).toBeLessThanOrEqual(390);
    for (const c of el.querySelectorAll<HTMLElement>('.board-card')) expect(c.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    // A selected lane has finger-sized buttons and dots. It has no width handles, because lanes fill the column.
    await hold(el, 1);
    expect(shaping(el)).toEqual([false, true, false]);
    const fingers = lanes(el)[1].querySelectorAll<HTMLElement>('.board-hand-tools button, .board-dot');
    expect(fingers.length).toBe(12);
    for (const g of fingers) expect(Math.min(g.getBoundingClientRect().width, g.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    for (const g of lanes(el)[1].querySelectorAll<HTMLElement>('.board-handle')) expect(g.getClientRects()).toHaveLength(0);
    key(laneName(el, 1).tx, 'Escape');
    await settle(el);
    for (const x of el.querySelectorAll<HTMLElement>('.board-title .tx, .board-lane-name .tx')) expect(parseFloat(getComputedStyle(x).fontSize)).toBeGreaterThanOrEqual(16);
    // The bar and the bar for selected cards each fit the screen in one row.
    const oneRow = (bar: HTMLElement) => {
      const kids = [...bar.children].filter((x) => (x as HTMLElement).offsetWidth > 0);
      expect(kids.length).toBeGreaterThan(0);
      // One row: all buttons and separators share a center line. A separator is shorter than a button.
      const mid = (x: Element) => Math.round((x.getBoundingClientRect().top + x.getBoundingClientRect().bottom) / 2);
      expect(new Set(kids.map(mid)).size).toBe(1);
      expect(bar.getBoundingClientRect().right).toBeLessThanOrEqual(390.5);
    };
    oneRow(el.querySelector<HTMLElement>('to-bar.board-bar')!);
    await tapGrip(el, 1, 0);
    oneRow(contextButton(el, 'Open').closest<HTMLElement>('.to-context')!);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    await page.viewport(1100, 800);
  }
});

test('a template opens with its lanes, cards and fields', async () => {
  const doc = (await def.templates!()).find((x) => x.id === 'project')!.doc;
  const { el } = await editor(doc);
  expect(drawn(el)).toEqual([
    ['To do', ['Order the samples', 'Plan the launch party', 'Send the thank-you notes']],
    ['Doing', ['Draft the press release', 'Build the landing page']],
    ['Done', ['Write the launch brief', 'Book the photographer']],
  ]);
  // Owner is a person, and Due is a short day in the reader's language.
  const card = cards(el, 1)[0];
  expect(card.querySelector<HTMLElement>('.board-person')!.title).toBe('Owner: Maya');
  expect(card.querySelector<HTMLElement>('.board-date')!.title).toBe('Due: 2026-11-09');
  expect(card.querySelector<HTMLElement>('.board-date')!.textContent!.replace('Due: ', '').trim()).toMatch(/^Nov 9(, 2026)?$/);
  expect(card.querySelector('.board-fields')).toBeNull();
});

test('lanes and cards have accessible names that say which card in which lane', async () => {
  const { el } = await editor();
  expect(lanes(el).map((l) => l.getAttribute('aria-label'))).toEqual(['To do', 'Doing', 'Done']);
  expect([...el.querySelectorAll('.board-card')].map((c) => c.getAttribute('aria-label'))).toEqual(['Book the room', 'Write the brief', 'Send invites']);
  await hold(el, 0);
  for (const g of lanes(el)[0].querySelectorAll('.board-head button, .board-handle')) expect(g.getAttribute('aria-label')).toBeTruthy();
  expect(cards(el, 1)[1].getAttribute('aria-description')).toBe('Card 2 in Doing: tap to select, drag to move');
  for (const x of el.querySelectorAll<ToText>('to-text')) expect(x.tx.getAttribute('aria-label')).toBeTruthy();
  expect(el.querySelector('.board')!.getAttribute('aria-label')).toBe('Board');
});

test('Left and Right at the ends of a title go to the card in the next lane', async () => {
  const { el } = await editor();
  await caretIn(el, title(el, 1, 1), 2);
  key(title(el, 1, 1).tx, 'ArrowRight');
  await settle(el);
  expect(document.activeElement).toBe(title(el, 1, 1).tx);
  await caretIn(el, title(el, 1, 1));
  key(title(el, 1, 1).tx, 'ArrowRight');
  await settle(el);
  // Done has no card, so its name takes the focus.
  expect(document.activeElement).toBe(laneName(el, 2).tx);
  await caretIn(el, title(el, 1, 1), 0);
  key(title(el, 1, 1).tx, 'ArrowLeft');
  await settle(el);
  // To do has one card, so the focus goes to it.
  expect(document.activeElement).toBe(title(el, 0, 0).tx);
  expect(title(el, 0, 0).sel?.focus.offset).toBe('Book the room'.length);
});

test("a card's dialog saves its fields as one step, and Escape cancels", async () => {
  const { el, last } = await editor();
  await caretIn(el, title(el, 1, 0), 4);
  key(title(el, 1, 0).tx, 'Enter', { altKey: true });
  const dialog = () => el.querySelector<ToDialog>('to-dialog.board-dialog')!;
  await until(() => !!dialog().dialog?.open);
  await settle(el);
  expect(dialog().querySelector('h2')!.textContent).toBe('Write the brief');
  const fields = () => [...dialog().querySelectorAll<HTMLElement>('.board-field')];
  expect(fields().map((f) => f.querySelector('span')!.textContent)).toEqual(['Task', 'Status', 'Owner']);
  const inputs = () => dialog().querySelectorAll<HTMLInputElement>('.board-field input');
  expect(document.activeElement).toBe(inputs()[0]);
  // The status column is a list of the lanes, with the column's own words.
  const select = dialog().querySelector<HTMLSelectElement>('select')!;
  expect([...select.options].map((o) => o.value)).toEqual(['To do', 'Doing', 'Done']);
  expect(select.value).toBe('Doing');
  inputs()[1].value = 'Ana Lee';
  inputs()[1].dispatchEvent(new Event('input', { bubbles: true }));
  select.value = 'Done';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await settle(el);
  expect(el.value).toBe(BOARD);
  inputs()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await settle(el);
  await until(() => !dialog().dialog?.open);
  expect(last()).toBe(HEAD + 'Write the brief | Done | Ana Lee\n' + B + C);
  // The focus returns to the card's title in its new place, with the caret where it was.
  await settle(el);
  expect(document.activeElement).toBe(title(el, 2, 0).tx);
  await undo(el);
  expect(last()).toBe(BOARD);
  // Open in the bar for a selected card. Escape writes nothing and selects the card again.
  await tapGrip(el, 0, 0);
  contextButton(el, 'Open').click();
  await until(() => !!dialog().dialog?.open);
  await settle(el);
  inputs()[1].value = 'Nobody';
  inputs()[1].dispatchEvent(new Event('input', { bubbles: true }));
  dialog().close();
  await until(() => !dialog().dialog?.open);
  await settle(el);
  expect(last()).toBe(BOARD);
  expect(ranged(el)).toEqual(['Book the room']);
  // A double click on the card's fields opens it, and Delete in the dialog removes it.
  cards(el, 0)[0]
    .querySelector('.board-meta')!
    .dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  await until(() => !!dialog().dialog?.open);
  await settle(el);
  [...dialog().querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === 'Delete')!.click();
  await settle(el);
  expect(last()).toBe(HEAD + A + C);
  expect(drawn(el)[0]).toEqual(['To do', []]);
});

test('Done writes only the edited fields, so changes made elsewhere stay', async () => {
  const head = '---\nlanes: To do, Doing, Done\n---\nTask | Status:option | Owner | Due:date\n--- | --- | --- | ---\n';
  const rest = 'Book the room | To do | Ben | 2026-11-02\n';
  const { el, last } = await editor(head + 'Write the brief | Doing | Ana | 2026-11-01\n' + rest);
  await caretIn(el, title(el, 1, 0));
  key(title(el, 1, 0).tx, 'Enter', { altKey: true });
  const dialog = () => el.querySelector<ToDialog>('to-dialog.board-dialog')!;
  await until(() => !!dialog().dialog?.open);
  await settle(el);
  const inputs = () => dialog().querySelectorAll<HTMLInputElement>('.board-field input');
  // The date field's hint gives the order of day and month in the page's language.
  expect(inputs()[2].placeholder).toBe('YYYY-MM-DD');
  inputs()[1].value = 'Ana Lee';
  inputs()[1].dispatchEvent(new Event('input', { bubbles: true }));
  await settle(el);
  // Another person renames the card, moves it to Done and changes its date. Then Done is pressed here.
  el.value = head + 'Write the whole brief | Done | Ana | 2026-11-09\n' + rest;
  await settle(el);
  inputs()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => !dialog().dialog?.open);
  await settle(el);
  expect(last()).toBe(head + 'Write the whole brief | Done | Ana Lee | 2026-11-09\n' + rest);
});

test('holding a finger on a card selects it, and moving after the hold drags it', async () => {
  const { el } = await editor();
  const g = grip(el, 1, 0);
  const h = g.getBoundingClientRect();
  pointer(g, 'pointerdown', h.left + 4, h.top + 4, 9, 'touch');
  await until(() => ranged(el).length === 1);
  expect(ranged(el)).toEqual(['Write the brief']);
  pointer(g, 'pointerup', h.left + 4, h.top + 4, 9, 'touch');
  g.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await settle(el);
  expect(el.value).toBe(BOARD);
  expect(ranged(el)).toEqual(['Write the brief']);
  // Hold again and move: the card is dragged.
  pointer(g, 'pointerdown', h.left + 4, h.top + 4, 10, 'touch');
  await until(() => el.lifting === 0);
  const to = lanes(el)[2].getBoundingClientRect();
  pointer(g, 'pointermove', to.left + 40, to.top + 60, 10, 'touch');
  pointer(g, 'pointerup', to.left + 40, to.top + 60, 10, 'touch');
  await settle(el);
  expect(drawn(el)[2]).toEqual(['Done', ['Write the brief']]);
});

test('the bar opens the same table in the Spreadsheet where the host opens documents', async () => {
  const { el } = await editor();
  const open = vi.spyOn(window, 'open').mockImplementation(() => null);
  const link = host.link;
  const asked: [string, string][] = [];
  host.link = (app: string, text: string) => (asked.push([app, text]), `https://host.test/open/${app}`);
  try {
    el.querySelector<HTMLButtonElement>('to-bar button[aria-label="Open the cards in a spreadsheet"]')!.click();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0]).toBe('https://host.test/open/sheet');
    expect(asked).toStrictEqual([['sheet', BOARD]]);
  } finally {
    host.link = link;
    open.mockRestore();
  }
});

test("undo after another person's ops takes back only the local change", async () => {
  const { el, last, heard, applyRemote } = await editor();
  await caretIn(el, title(el, 0, 0));
  await type(el, () => title(el, 0, 0), '!');
  const mine = last()!;
  const told = heard.length;
  // Another person moves Send invites (row 2) to Done.
  applyRemote(moveCard(parse(mine), 2, 'Done', 0));
  await settle(el);
  expect(drawn(el)).toEqual([
    ['To do', ['Book the room!']],
    ['Doing', ['Write the brief']],
    ['Done', ['Send invites']],
  ]);
  expect(heard.length).toBe(told);
  await undo(el);
  expect(drawn(el)).toEqual([
    ['To do', ['Book the room']],
    ['Doing', ['Write the brief']],
    ['Done', ['Send invites']],
  ]);
});

test('a read-only board allows no edits, and activating a card picks it', async () => {
  const { el, heard } = await board(BOARD, { readOnly: true });
  const picks: Picked[] = [];
  el.addEventListener('docpick', (e) => picks.push((e as DocPick).detail));
  expect(el.readOnly).toBe(true);
  expect(el.querySelector('to-bar')).toBeNull();
  await hold(el, 0);
  expect(el.querySelector('[data-shaping], .board-handle, .board-dots, .board-hand-tools')).toBeNull();
  expect(drawn(el)).toEqual([
    ['To do', ['Book the room']],
    ['Doing', ['Write the brief', 'Send invites']],
    ['Done', []],
  ]);
  const typed = new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', bubbles: true, cancelable: true, composed: true });
  title(el, 1, 0).tx.dispatchEvent(typed);
  expect(typed.defaultPrevented).toBe(true);
  // A click on the title or Enter on it tells the page which card, by the table's block and the card's row.
  title(el, 1, 1).tx.click();
  expect(picks).toStrictEqual([{ at: 0, row: 2 }]);
  key(title(el, 0, 0).tx, 'Enter');
  expect(picks.at(-1)).toStrictEqual({ at: 0, row: 1 });
  // A drag moves nothing.
  const to = cards(el, 1)[0].getBoundingClientRect();
  drag(grip(el, 0, 0), to.left + 40, to.top + 4, 11);
  await settle(el);
  expect(document.querySelector('.board-ghost')).toBeNull();
  expect(heard).toStrictEqual([]);
  expect(el.value).toBe(BOARD);
});

test('on a pickable board a click picks a card, Shift and click selects it', async () => {
  const { el, last, heard } = await editor();
  const picks: Picked[] = [];
  el.addEventListener('docpick', (e) => picks.push((e as DocPick).detail));
  el.pickable = true;
  await settle(el);
  expect(el.hasAttribute('pickable')).toBe(true);
  // A click on a card's fields, or on the card around them, picks it without selecting it.
  cards(el, 1)[0].querySelector<HTMLElement>('.board-meta')!.click();
  cards(el, 0)[0].click();
  await settle(el);
  expect(picks).toStrictEqual([
    { at: 0, row: 0 },
    { at: 0, row: 1 },
  ]);
  expect(ranged(el)).toEqual([]);
  // A double click opens no dialog, because the page took the pick.
  cards(el, 1)[0]
    .querySelector('.board-meta')!
    .dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  await settle(el);
  expect(el.querySelector<ToDialog>('to-dialog.board-dialog')!.dialog?.open).toBeFalsy();
  // A title is still editable: a click places the caret and Enter adds a card.
  await caretIn(el, title(el, 1, 1));
  title(el, 1, 1).tx.click();
  key(title(el, 1, 1).tx, 'Enter');
  input(title(el, 1, 1), 'insertParagraph');
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Write the brief', 'Send invites', '']]);
  await undo(el);
  expect(last()).toBe(BOARD);
  // Escape in a title selects its card, and Enter then picks it. The card stays selected.
  const board = el.querySelector<HTMLElement>('.board')!;
  await caretIn(el, title(el, 1, 1));
  key(title(el, 1, 1).tx, 'Escape');
  await settle(el);
  expect(ranged(el)).toEqual(['Send invites']);
  expect(document.activeElement).toBe(board);
  key(board, 'Enter');
  await settle(el);
  expect(picks.at(-1)).toStrictEqual({ at: 0, row: 2 });
  expect(ranged(el)).toEqual(['Send invites']);
  expect(last()).toBe(BOARD);
  // Shift and click selects the card, and Enter picks it.
  key(board, 'Escape');
  await settle(el);
  await tapGrip(el, 0, 0, { shiftKey: true });
  expect(ranged(el)).toEqual(['Book the room']);
  key(board, 'Enter');
  expect(picks.at(-1)).toStrictEqual({ at: 0, row: 1 });
  // A drag moves the card and picks nothing.
  const told = heard.length;
  const to = cards(el, 1)[1].getBoundingClientRect();
  drag(grip(el, 0, 0), to.left + 40, to.top + 4, 12);
  await settle(el);
  expect(last()).toBe(HEAD + A + 'Book the room | Doing | Ben\n' + C);
  expect(heard.slice(told).filter((h) => typeof h !== 'string')).toHaveLength(1);
  expect(picks).toHaveLength(4);
});

test('a board that is not pickable selects a card on tap and picks nothing', async () => {
  const { el } = await editor();
  const picks: Picked[] = [];
  el.addEventListener('docpick', (e) => picks.push((e as DocPick).detail));
  expect(el.pickable).toBe(false);
  expect(el.hasAttribute('pickable')).toBe(false);
  cards(el, 1)[0].querySelector<HTMLElement>('.board-meta')!.click();
  await settle(el);
  expect(ranged(el)).toEqual(['Write the brief']);
  await caretIn(el, title(el, 0, 0));
  title(el, 0, 0).tx.click();
  key(title(el, 0, 0).tx, 'Enter');
  await settle(el);
  // Enter on a selected card starts editing its title.
  await tapGrip(el, 1, 1);
  key(el.querySelector<HTMLElement>('.board')!, 'Enter');
  await settle(el);
  expect(ranged(el)).toEqual([]);
  expect(picks).toStrictEqual([]);
});

/** The ops the page received, in order. */
const opsOf = (heard: Heard[]) => heard.flatMap((h) => (typeof h === 'string' ? [] : h.ops));
/**
 * An op that a card move makes (moveCard in model.ts): a write to the status cell (the second column), or the card's
 * row removed and inserted.
 */
const aMove = (op: Op) => (op.op === 'cells' && op.at === 0 && op.c === 1 && op.values.length === 1 && op.values[0].length === 1 && !op.force) || (op.op === 'rows' && op.at === 0 && op.n === 1);
/**
 * Applies the ops in order to `text` as a host that accepts only moves would check them. Each must be part of a move,
 * and an inserted row must equal a removed one.
 */
function movesOnly(text: string, ops: Op[]): boolean {
  let doc = parse(text);
  const out: string[] = [];
  for (const op of ops) {
    if (!aMove(op)) return false;
    if (op.op === 'rows' && !op.rows) out.push(JSON.stringify((doc.blocks[0] as { rows: string[][] }).rows[op.r]));
    if (op.op === 'rows' && op.rows) {
      const i = out.indexOf(JSON.stringify(op.rows[0]));
      if (i < 0) return false;
      out.splice(i, 1);
    }
    doc = applyAll(doc, [op]);
  }
  return !out.length;
}

test('a carried-only board ignores typing, Enter, paste, cut, Delete and Mod+D', async () => {
  const { el, heard } = await editor();
  el.carryOnly = true;
  await settle(el);
  expect(el.hasAttribute('carry-only')).toBe(true);
  expect(el.querySelector('to-bar')).toBeNull();
  await hold(el, 0);
  expect(el.querySelector('[data-shaping], .board-handle, .board-dots, .board-hand-tools')).toBeNull();
  for (const x of el.querySelectorAll<ToText>('to-text')) expect(x.tx.getAttribute('contenteditable')).toBe('false');
  // Input to a title or a lane's name is refused before it reaches the text.
  for (const x of [title(el, 1, 0), laneName(el, 0)]) {
    const typed = new InputEvent('beforeinput', { inputType: 'insertText', data: 'x', bubbles: true, cancelable: true, composed: true });
    x.tx.dispatchEvent(typed);
    expect(typed.defaultPrevented).toBe(true);
  }
  // Enter in a title or an empty lane's name adds no card. Backspace, Delete and Mod+D in a title change nothing.
  await caretIn(el, title(el, 1, 0));
  key(title(el, 1, 0).tx, 'Enter');
  input(title(el, 1, 0), 'insertParagraph');
  input(title(el, 1, 0), 'deleteContentBackward');
  input(title(el, 1, 0), 'deleteContentForward');
  key(title(el, 1, 0).tx, 'd', { ctrlKey: true });
  input(laneName(el, 2), 'insertParagraph');
  // Pasting lines into a title, and pasting, cutting, deleting and duplicating selected cards.
  await clip(el, 'paste', title(el, 0, 0).tx, { 'text/plain': 'Buy pens\nBuy paper\n' });
  const board = el.querySelector<HTMLElement>('.board')!;
  await tapGrip(el, 1, 0);
  // The bar for selected cards has only the move buttons and Copy.
  expect([...el.querySelectorAll('.board-context button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Move up', 'Move down', 'Open', 'Move to…', 'Copy']);
  await clip(el, 'paste', board, { 'text/plain': 'Task | Status:option | Owner\n--- | --- | ---\nBuy pens | To do | Ana\n' });
  const cut = await clip(el, 'cut', board);
  expect(cut.getData('text/plain')).toBe('');
  // Delete and Backspace remove nothing, and the card stays selected.
  key(board, 'Delete');
  key(board, 'Backspace');
  await settle(el);
  expect(ranged(el)).toEqual(['Write the brief']);
  expect(el.querySelector('.board-context button')).not.toBeNull();
  key(board, 'd', { ctrlKey: true });
  await settle(el);
  // Copy still works, since it changes nothing.
  await tapGrip(el, 0, 0);
  expect((await clip(el, 'copy', board)).getData('text/plain')).toContain('Book the room | To do | Ben');
  expect(heard).toStrictEqual([]);
  expect(el.value).toBe(BOARD);
  expect(drawn(el)).toEqual([
    ['To do', ['Book the room']],
    ['Doing', ['Write the brief', 'Send invites']],
    ['Done', []],
  ]);
  // With carried-only off again, the bar, the menus and typing return.
  el.carryOnly = false;
  await settle(el);
  expect(el.querySelector('to-bar.board-bar')).not.toBeNull();
  await hold(el, 0);
  expect(toolNames(el, 0)).toEqual(['Move left', 'Move right', 'Add a card', 'Delete lane']);
  for (const x of el.querySelectorAll<ToText>('.board-title')) expect(x.tx.getAttribute('contenteditable')).toBe('true');
});

test('a focused title is outlined in all modes, with no field background', async () => {
  const look = async (el: ToBoardEditor) => {
    title(el, 0, 0).tx.focus();
    await settle(el);
    const css = getComputedStyle(title(el, 0, 0).tx);
    return [css.backgroundColor, css.outlineStyle];
  };
  const { el: shown } = await board(BOARD, { readOnly: true });
  expect(await look(shown)).toEqual(['rgba(0, 0, 0, 0)', 'solid']);
  const { el } = await editor();
  expect(await look(el)).toEqual(['rgba(0, 0, 0, 0)', 'solid']);
  el.carryOnly = true;
  await settle(el);
  expect(await look(el)).toEqual(['rgba(0, 0, 0, 0)', 'solid']);
});

test('on a carried-only board all ways of moving a card send only move ops', async () => {
  const { el, last, heard } = await editor();
  el.carryOnly = true;
  await settle(el);
  // Mod+Alt+Right in a title moves the card to the next lane.
  await el.focusTitle(0);
  await settle(el);
  key(title(el, 1, 0).tx, 'ArrowRight', { altKey: true, ctrlKey: true });
  await settle(el);
  expect(drawn(el)[2]).toEqual(['Done', ['Write the brief']]);
  // Mod+Left on a selected card moves it to the previous lane.
  await tapGrip(el, 2, 0);
  key(el.querySelector<HTMLElement>('.board')!, 'ArrowLeft', { ctrlKey: true });
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Send invites', 'Write the brief']]);
  // Move to… To do.
  await tapGrip(el, 1, 1);
  contextButton(el, 'Move to…').click();
  await until(() => !!el.querySelector('to-menu.board-moveto [popover]:popover-open'));
  el.querySelectorAll<HTMLButtonElement>('to-menu.board-moveto [role^=menuitem]')[0].click();
  await settle(el);
  expect(drawn(el)[0]).toEqual(['To do', ['Book the room', 'Write the brief']]);
  // Drag into Doing, before Send invites.
  const to = cards(el, 1)[0].getBoundingClientRect();
  drag(grip(el, 0, 0), to.left + 40, to.top + 4, 13);
  await settle(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Book the room', 'Send invites']]);
  // The dialog shows all fields but writes only the lane, and has no Delete.
  await el.focusTitle(Number(cards(el, 1)[1].dataset.row));
  await settle(el);
  key(title(el, 1, 1).tx, 'Enter', { altKey: true });
  const dialog = () => el.querySelector<ToDialog>('to-dialog.board-dialog')!;
  await until(() => !!dialog().dialog?.open);
  await settle(el);
  const inputs = [...dialog().querySelectorAll<HTMLInputElement>('.board-field input')];
  expect(inputs.map((x) => x.readOnly)).toEqual([true, true]);
  expect(document.activeElement).toBe(dialog().querySelector('select'));
  expect(dialog().querySelector('.board-delete')).toBeNull();
  inputs[0].value = 'Renamed';
  inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
  const select = dialog().querySelector<HTMLSelectElement>('select')!;
  select.value = 'Done';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  inputs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await until(() => !dialog().dialog?.open);
  await settle(el);
  expect(drawn(el)).toEqual([
    ['To do', ['Write the brief']],
    ['Doing', ['Book the room']],
    ['Done', ['Send invites']],
  ]);
  expect(last()).toContain('\nSend invites | Done |\n');
  // Each op belongs to a move, and the ops give the board the page was told.
  const ops = opsOf(heard);
  expect(ops.length).toBeGreaterThan(0);
  expect(ops.filter((op) => !aMove(op))).toStrictEqual([]);
  expect(write(applyAll(parse(BOARD), ops))).toBe(last());
  // Undo reverts the last move with move ops.
  const told = heard.length;
  await undo(el);
  expect(drawn(el)[1]).toEqual(['Doing', ['Book the room', 'Send invites']]);
  expect(opsOf(heard.slice(told)).filter((op) => !aMove(op))).toStrictEqual([]);
});

test('on a carried-only board undo and redo are sent as moves', async () => {
  const FOUR = HEAD + 'A | To do | Ana\nB | Doing | Ben\nC | Doing |\nD | Done |\n';
  const { el, last, heard, applyRemote } = await editor(FOUR);
  el.carryOnly = true;
  await settle(el);
  // Move B to the next lane with Mod+Alt+Right (its cell and its row), then up Done with Alt+Up (its row).
  await el.focusTitle(1);
  await settle(el);
  key(title(el, 1, 0).tx, 'ArrowRight', { altKey: true, ctrlKey: true });
  await settle(el);
  expect(opsOf(heard).map((o) => o.op)).toEqual(['cells', 'rows', 'rows']);
  key(title(el, 2, 1).tx, 'ArrowUp', { altKey: true });
  await settle(el);
  const moved = last()!;
  expect(drawn(el).slice(1)).toEqual([
    ['Doing', ['C']],
    ['Done', ['B', 'D']],
  ]);
  // Two undos restore the document, each sent as a move.
  const told = heard.length;
  key(title(el, 2, 0).tx, 'z', { ctrlKey: true });
  await settle(el);
  expect(drawn(el)[2]).toEqual(['Done', ['D', 'B']]);
  key(title(el, 2, 1).tx, 'z', { ctrlKey: true });
  await settle(el);
  expect(last()).toBe(FOUR);
  expect(opsOf(heard.slice(told)).map((o) => o.op)).toEqual(['rows', 'rows', 'rows', 'rows', 'cells']);
  expect(movesOnly(moved, opsOf(heard.slice(told)))).toBe(true);
  // Undo stops at the document the board was given.
  const none = heard.length;
  await undo(el);
  expect(heard.length).toBe(none);
  // Redo makes each move again, sent as a move.
  for (let i = 0; i < 2; i++) {
    el.dispatchEvent(new CustomEvent('docredo', { cancelable: true }));
    await settle(el);
  }
  expect(last()).toBe(moved);
  expect(movesOnly(FOUR, opsOf(heard.slice(none)))).toBe(true);
  // Another person moves C to To do. Undo here reverts only B's last move.
  const remote = moveCard(parse(moved), 1, 'To do', 0);
  applyRemote(remote);
  await settle(el);
  const theirs = write(applyAll(parse(moved), remote));
  const mine = heard.length;
  await undo(el);
  expect(drawn(el)).toEqual([
    ['To do', ['C', 'A']],
    ['Doing', []],
    ['Done', ['D', 'B']],
  ]);
  expect(movesOnly(theirs, opsOf(heard.slice(mine)))).toBe(true);
  expect(write(applyAll(parse(theirs), opsOf(heard.slice(mine))))).toBe(last());
});

test('a carried-only board does not undo earlier edits, and a new document clears the history', async () => {
  const { el, last, heard } = await editor();
  await caretIn(el, title(el, 0, 0));
  await type(el, () => title(el, 0, 0), '!');
  const typed = HEAD + A + 'Book the room! | To do | Ben\n' + C;
  expect(last()).toBe(typed);
  el.carryOnly = true;
  await settle(el);
  const told = heard.length;
  await undo(el);
  expect(last()).toBe(typed);
  expect(heard.length).toBe(told);
  // With a new document, moves can be undone again.
  el.value = BOARD;
  await settle(el);
  const to = lanes(el)[2].getBoundingClientRect();
  drag(grip(el, 0, 0), to.left + 40, to.bottom - 6, 14);
  await settle(el);
  expect(drawn(el)[2]).toEqual(['Done', ['Book the room']]);
  await undo(el);
  expect(last()).toBe(BOARD);
  expect(opsOf(heard.slice(told)).filter((op) => !aMove(op))).toStrictEqual([]);
});

test('a board can be carried only and pickable at once', async () => {
  const { el, last } = await editor();
  const picks: Picked[] = [];
  el.addEventListener('docpick', (e) => picks.push((e as DocPick).detail));
  Object.assign(el, { carryOnly: true, pickable: true });
  await settle(el);
  title(el, 1, 1).tx.click();
  cards(el, 1)[0].querySelector<HTMLElement>('.board-meta')!.click();
  title(el, 0, 0).tx.focus();
  key(title(el, 0, 0).tx, 'Enter');
  await settle(el);
  expect(picks).toStrictEqual([
    { at: 0, row: 2 },
    { at: 0, row: 0 },
    { at: 0, row: 1 },
  ]);
  await tapGrip(el, 0, 0, { shiftKey: true });
  expect(ranged(el)).toEqual(['Book the room']);
  // Enter on a selected card also picks it.
  key(el.querySelector<HTMLElement>('.board')!, 'Enter');
  expect(picks.at(-1)).toStrictEqual({ at: 0, row: 1 });
  const to = cards(el, 1)[1].getBoundingClientRect();
  drag(grip(el, 0, 0), to.left + 40, to.top + 4, 15);
  await settle(el);
  expect(last()).toBe(HEAD + A + 'Book the room | Doing | Ben\n' + C);
  expect(picks).toHaveLength(4);
});

test("a card's face follows its column types, and a lane sums its amounts", async () => {
  const { el } = await editor((await def.templates!()).find((x) => x.id === 'pipeline')!.doc);
  const card = cards(el, 0)[0];
  expect(said(title(el, 0, 0))).toBe('Website redesign');
  expect(card.querySelector('.board-line')!.textContent).toBe('Hudson Bakery');
  const money = card.querySelector<HTMLElement>('.board-money')!;
  expect([money.title, money.textContent]).toEqual(['Value: $12,000.00', 'Value: $12,000']);
  expect(card.querySelector<HTMLElement>('.board-date')!.title).toBe('Close: 2026-12-15');
  const person = card.querySelector<HTMLElement>('.board-person')!;
  expect([person.querySelector('[aria-hidden]')!.textContent, person.title]).toEqual(['MP', 'Owner: Maya Patel']);
  // A person has the same color on all cards.
  const hue = (c: HTMLElement) => c.querySelector<HTMLElement>('.board-person')!.style.getPropertyValue('--to-board-hue');
  expect(hue(cards(el, 1)[0])).toBe(hue(card));
  expect(hue(cards(el, 0)[1])).not.toBe(hue(card));
  // The title is the largest and heaviest line. The line under it uses the secondary ink.
  const big = getComputedStyle(title(el, 0, 0).tx);
  const line = getComputedStyle(card.querySelector('.board-line')!);
  expect(parseFloat(big.fontSize)).toBeGreaterThan(parseFloat(line.fontSize));
  expect(Number(big.fontWeight)).toBeGreaterThanOrEqual(600);
  expect(line.color).not.toBe(big.color);
  // Each lane shows its sum and gives it to screen readers, Won and Lost included.
  const sums = () => lanes(el).map((l) => l.querySelector('.board-sum [aria-hidden]')!.textContent);
  expect(sums()).toEqual(['$20,500', '$48,000', '$22,000', '$30,000', '$18,000', '$40,000']);
  expect(lanes(el)[0].querySelector('.board-sum .sr-only')!.textContent).toBe('Total $20,500');
  // The sums update when a card moves.
  const to = lanes(el)[1].getBoundingClientRect();
  drag(meta(el, 0, 0), to.left + 40, to.bottom - 6, 51);
  await settle(el);
  expect(sums().slice(0, 2)).toEqual(['$8,500', '$60,000']);
  // A board with no money column shows no sums.
  const { el: plain } = await editor();
  expect(plain.querySelector('.board-sum')).toBeNull();
});

test("cardFields sets a card's columns and their order", async () => {
  const { el } = await editor((await def.templates!()).find((x) => x.id === 'pipeline')!.doc);
  el.cardFields = [{ column: 'Close' }, { column: 'owner', as: 'text' }, { column: 'Value', as: 'badge' }, { column: 'Company', as: 'person' }];
  await settle(el);
  const card = () => cards(el, 0)[0];
  expect(card().querySelector('.board-line')).toBeNull();
  expect([...card().querySelectorAll('.board-fields dt, .board-fields dd')].map((x) => x.textContent)).toEqual(['Owner', 'Maya Patel']);
  expect([...card().querySelectorAll('.board-meta > .board-chip')].map((x) => x.className.replace('board-chip ', ''))).toEqual(['board-date', 'board-badge']);
  expect(card().querySelector('.board-badge')!.textContent).toBe('Value $12,000.00');
  expect(card().querySelector<HTMLElement>('.board-person')!.title).toBe('Company: Hudson Bakery');
  el.cardFields = [];
  await settle(el);
  expect(card().querySelector('.board-line, .board-fields, .board-meta')).toBeNull();
  expect(said(title(el, 0, 0))).toBe('Website redesign');
  el.cardFields = null;
  await settle(el);
  expect(card().querySelector('.board-line')!.textContent).toBe('Hudson Bakery');
});

test("laneTone sets a lane's tone, and unknown kinds go on data-tone", async () => {
  const { el } = await editor();
  el.laneTone = (name) => (name === 'Done' ? 'won' : name === 'To do' ? 'lost' : name === 'Doing' ? 'paused' : null);
  await settle(el);
  expect(lanes(el).map((l) => l.dataset.tone)).toStrictEqual(['lost', 'paused', 'won']);
  const ground = (i: number) => getComputedStyle(lanes(el)[i]).backgroundColor;
  expect(ground(2)).not.toBe(ground(1));
  expect(ground(0)).not.toBe(ground(1));
  expect(getComputedStyle(lanes(el)[2]).boxShadow).not.toBe('none');
  el.laneTone = null;
  await settle(el);
  expect(lanes(el).every((l) => !l.hasAttribute('data-tone'))).toBe(true);
});

test('Add lane adds a lane at the end with its name as a field', async () => {
  const { el, heard } = await editor();
  const told: unknown[] = [];
  el.addEventListener('laneadd', (e) => told.push((e as CustomEvent).detail));
  const add = () => el.querySelector<HTMLButtonElement>('.board-add-lane');
  expect(add()!.textContent!.trim()).toBe('Add lane');
  // The button is last in the board, after the lanes.
  expect(add()!.previousElementSibling).toBe(lanes(el)[2]);
  add()!.click();
  await settle(el);
  expect(told).toStrictEqual([{ name: 'New lane', at: 3 }]);
  expect(drawn(el).map((l) => l[0])).toStrictEqual(['To do', 'Doing', 'Done', 'New lane']);
  expect(laneName(el, 3).tx.getAttribute('contenteditable')).toBe('true');
  await undo(el);
  await settle(el);
  // A carried-only board has no Add lane button unless the page makes the lanes itself.
  heard.length = 0;
  el.carryOnly = true;
  await settle(el);
  expect(add()).toBeNull();
  el.ownLanes = true;
  await settle(el);
  add()!.click();
  await settle(el);
  expect(told.at(-1)).toStrictEqual({ name: 'New lane', at: 3 });
  expect(lanes(el)).toHaveLength(3);
  expect(heard).toStrictEqual([]);
  el.readOnly = true;
  await settle(el);
  expect(add()).toBeNull();
});

test("startRename(i) opens a lane's name as a field where lanes may change", async () => {
  const { el } = await editor();
  el.startRename(2);
  await settle(el);
  expect(laneName(el, 2).tx.getAttribute('contenteditable')).toBe('true');
  expect(el.renaming).toBe(2);
  const carried = (await editor()).el;
  carried.carryOnly = true;
  await settle(carried);
  carried.startRename(1);
  await settle(carried);
  expect(carried.renaming).toBe(-1);
});

test("a lane's name says how to rename it, and a double tap does so", async () => {
  const { el } = await editor();
  expect(laneName(el, 0).getAttribute('title')).toBe('Double-click to rename');
  const real = window.matchMedia;
  window.matchMedia = ((q: string) => ({ ...real.call(window, q), matches: q.includes('coarse') })) as typeof window.matchMedia;
  try {
    el.requestUpdate();
    await settle(el);
    expect(laneName(el, 0).getAttribute('title')).toBe('Double-tap to rename');
  } finally {
    window.matchMedia = real;
  }
  const tap = (x: number) => laneName(el, 1).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', clientX: x, clientY: 10 }));
  tap(10);
  await settle(el);
  expect(el.renaming).toBe(-1);
  tap(14);
  await settle(el);
  expect(el.renaming).toBe(1);
  // Two taps far apart in time are not a double tap.
  const other = (await editor()).el;
  const far = (x: number) => laneName(other, 1).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch', clientX: x, clientY: 10 }));
  far(10);
  far(200);
  await settle(other);
  expect(other.renaming).toBe(-1);
});

test("at phone width all the bar's buttons are on the screen", async () => {
  await page.viewport(390, 844);
  try {
    const { el } = await editor();
    const bar = el.querySelector<HTMLElement>('to-bar.board-bar')!;
    expect(bar.querySelector<HTMLElement>('.board-total')!.offsetWidth).toBe(0);
    expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth + 1);
    for (const b of bar.querySelectorAll<HTMLElement>('button')) if (b.offsetWidth) expect(b.getBoundingClientRect().right).toBeLessThanOrEqual(bar.getBoundingClientRect().right + 1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  } finally {
    await page.viewport(1100, 800);
  }
});

const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);
const handleOf = (el: HTMLElement, i: number, edge: 'start' | 'end') => lanes(el)[i].querySelector<HTMLElement>(`.board-handle[data-edge="${edge}"]`)!;
/** Presses a handle with the mouse and moves it `dx` px in steps. Releases it unless `hold` is set. */
async function pull(el: ToBoardEditor, i: number, edge: 'start' | 'end', dx: number, { id = 31, letGo = true } = {}) {
  const r = handleOf(el, i, edge).getBoundingClientRect();
  const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
  pointer(handleOf(el, i, edge), 'pointerdown', x, y, id);
  for (const k of [1, 2, 3, 4]) {
    pointer(handleOf(el, i, edge), 'pointermove', x + (dx * k) / 4, y, id);
    await el.updateComplete;
  }
  if (letGo) pointer(handleOf(el, i, edge), 'pointerup', x + dx, y, id);
  await settle(el);
}

test("a double click or a tap on a lane's head selects it, one at a time", async () => {
  const { el, last } = await editor();
  expect(el.querySelector('.board-more, to-menu.board-menu, to-menu.board-color-menu, .board-lane [aria-haspopup]')).toBeNull();
  expect(el.querySelector('[data-shaping], .board-handle, .board-dots, .board-hand-tools')).toBeNull();
  await hold(el, 1);
  expect(shaping(el)).toEqual([false, true, false]);
  // The handles are separators as tall as the lane, one at each edge, which arrow keys move.
  const lane = lanes(el)[1].getBoundingClientRect();
  expect(
    (['start', 'end'] as const).map((edge) => {
      const h = handleOf(el, 1, edge);
      return [h.getAttribute('role'), h.getAttribute('aria-orientation'), h.getAttribute('aria-label'), h.tabIndex, h.getAttribute('aria-valuenow')];
    }),
  ).toEqual([
    ['separator', 'vertical', 'Start edge of Doing', 0, '17'],
    ['separator', 'vertical', 'End edge of Doing', 0, '17'],
  ]);
  const end = handleOf(el, 1, 'end').getBoundingClientRect();
  const start = handleOf(el, 1, 'start').getBoundingClientRect();
  expect(Math.abs(end.height - lane.height)).toBeLessThanOrEqual(2);
  expect(Math.abs(end.left + end.width / 2 - lane.right)).toBeLessThanOrEqual(2);
  expect(Math.abs(start.left + start.width / 2 - lane.left)).toBeLessThanOrEqual(2);
  expect(getComputedStyle(handleOf(el, 1, 'end')).cursor).toBe('ew-resize');
  // The dots are along the top of the head: no color, then the palette, with the lane's own color ringed.
  const dots = [...lanes(el)[1].querySelectorAll<HTMLButtonElement>('.board-dots button')];
  expect(dots.map((d) => d.getAttribute('aria-label'))).toEqual(['No color', 'Blue', 'Green', 'Amber', 'Red', 'Violet', 'Teal', 'Gray']);
  expect(dots.map((d) => d.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false', 'false']);
  expect(lanes(el)[1].querySelector('.board-dots')!.getAttribute('aria-label')).toBe('Colors for Doing');
  expect(dots[0].getBoundingClientRect().bottom).toBeLessThanOrEqual(laneName(el, 1).getBoundingClientRect().top + 1);
  expect(getComputedStyle(dots[1]).backgroundColor).not.toBe(getComputedStyle(dots[2]).backgroundColor);
  expect(toolNames(el, 1)).toEqual(['Move left', 'Move right', 'Add a card', 'Delete lane']);
  // One lane is selected at a time. An unselected lane's head has only its name and its count.
  await hold(el, 0);
  expect(shaping(el)).toEqual([true, false, false]);
  expect(lanes(el)[1].querySelector('.board-handle, .board-dots, .board-hand-tools')).toBeNull();
  expect([...lanes(el)[1].querySelector('.board-head')!.children].map((x) => x.className.trim())).toEqual(['board-lane-name', 'board-count']);
  // A tap on a head selects that lane and deselects the other.
  const count = lanes(el)[2].querySelector<HTMLElement>('.board-count')!;
  const c = count.getBoundingClientRect();
  pointer(count, 'pointerdown', c.left + 2, c.top + 2, 41, 'touch');
  pointer(count, 'pointerup', c.left + 2, c.top + 2, 41, 'touch');
  await settle(el);
  expect(shaping(el)).toEqual([false, false, true]);
  // Selecting a lane writes nothing.
  expect(last()).toBeUndefined();
});

test("a lane's handles resize it, snap at 8rem and fold it under 5rem", async () => {
  const { el, last } = await editor();
  const told: unknown[] = [];
  el.addEventListener('lanelook', (e) => told.push((e as CustomEvent).detail));
  const width = (i: number) => lanes(el)[i].getBoundingClientRect().width;
  await hold(el, 1);
  const before = width(1);
  const other = width(0);
  // Drag the end handle 6rem out. The lane widens as the pointer moves, and the width is written on release.
  await pull(el, 1, 'end', 6 * rem(), { letGo: false });
  expect(Math.abs(width(1) - before - 6 * rem())).toBeLessThanOrEqual(1);
  expect(last()).toBeUndefined();
  const h = handleOf(el, 1, 'end').getBoundingClientRect();
  pointer(handleOf(el, 1, 'end'), 'pointerup', h.left + h.width / 2, h.top + h.height / 2, 31);
  await settle(el);
  expect(Math.abs(width(1) - before - 6 * rem())).toBeLessThanOrEqual(1);
  expect(width(0)).toBe(other);
  expect(parse(last()!).head['lane-looks']).toBe('Doing=23');
  expect(lanes(el)[1].dataset.width).toBe('23');
  expect(handleOf(el, 1, 'end').getAttribute('aria-valuenow')).toBe('23');
  expect(told).toStrictEqual([{ name: 'Doing', look: { width: 23 } }]);
  expect(shaping(el)).toEqual([false, true, false]);
  // At 9rem it snaps to the minimum, 8rem.
  await pull(el, 1, 'end', (9 - 23) * rem());
  expect(parse(last()!).head['lane-looks']).toBe('Doing=8');
  expect(Math.abs(width(1) - 8 * rem())).toBeLessThanOrEqual(1);
  // The start handle dragged left also widens it, in a left-to-right language.
  await pull(el, 1, 'start', -4 * rem());
  expect(parse(last()!).head['lane-looks']).toBe('Doing=12');
  // Under 5rem it folds to a strip. It stays selected, keeps its handles, and remembers its width.
  await pull(el, 1, 'end', (4 - 12) * rem());
  expect(lanes(el)[1].hasAttribute('data-collapsed')).toBe(true);
  expect(parse(last()!).head['lane-looks']).toBe('Doing=12 collapsed');
  expect(told.at(-1)).toStrictEqual({ name: 'Doing', look: { width: 12, collapsed: true } });
  expect(shaping(el)).toEqual([false, true, false]);
  expect(handleOf(el, 1, 'end').getClientRects()).toHaveLength(1);
  // Dragged out to less than 8rem it stays folded and sends nothing. Past 8rem it opens at 8rem.
  const strip = width(1) / rem();
  const n = told.length;
  await pull(el, 1, 'end', (7 - strip) * rem());
  expect(lanes(el)[1].hasAttribute('data-collapsed')).toBe(true);
  expect(told).toHaveLength(n);
  await pull(el, 1, 'end', (9 - strip) * rem());
  expect(lanes(el)[1].hasAttribute('data-collapsed')).toBe(false);
  expect(parse(last()!).head['lane-looks']).toBe('Doing=8');
  // Escape during the drag restores the width, and the lane stays selected.
  const was = last();
  await pull(el, 1, 'end', 10 * rem(), { letGo: false });
  expect(width(1)).toBeGreaterThan(17 * rem());
  key(handleOf(el, 1, 'end'), 'Escape');
  pointer(handleOf(el, 1, 'end'), 'pointerup', 0, 0, 31);
  await settle(el);
  expect(Math.abs(width(1) - 8 * rem())).toBeLessThanOrEqual(1);
  expect(last()).toBe(was);
  expect(shaping(el)).toEqual([false, true, false]);
  // Right widens by 1rem at the end handle and Left narrows. At the minimum, one step wider goes to the snap width.
  handleOf(el, 1, 'end').focus();
  key(handleOf(el, 1, 'end'), 'ArrowRight');
  await settle(el);
  expect(parse(last()!).head['lane-looks']).toBe('Doing=10');
  key(handleOf(el, 1, 'end'), 'ArrowRight');
  await settle(el);
  expect(parse(last()!).head['lane-looks']).toBe('Doing=11');
  key(handleOf(el, 1, 'start'), 'ArrowRight');
  await settle(el);
  expect(parse(last()!).head['lane-looks']).toBe('Doing=10');
  // Each key press is one undo step.
  await undo(el);
  expect(parse(last()!).head['lane-looks']).toBe('Doing=11');
});

test('a dot colors the selected lane, and Escape or a click elsewhere deselects it', async () => {
  const { el, last } = await editor();
  const told: unknown[] = [];
  el.addEventListener('lanelook', (e) => told.push((e as CustomEvent).detail));
  await hold(el, 1);
  const dot = (label: string) => [...lanes(el)[1].querySelectorAll<HTMLButtonElement>('.board-dot')].find((d) => d.getAttribute('aria-label') === label)!;
  const plain = getComputedStyle(lanes(el)[1]).backgroundColor;
  dot('Amber').click();
  await settle(el);
  expect(lanes(el)[1].dataset.tone).toBe('amber');
  expect(getComputedStyle(lanes(el)[1]).backgroundColor).not.toBe(plain);
  expect(parse(last()!).head['lane-looks']).toBe('Doing=amber');
  expect(told).toStrictEqual([{ name: 'Doing', look: { color: 'amber' } }]);
  expect(dot('Amber').getAttribute('aria-pressed')).toBe('true');
  expect(dot('No color').getAttribute('aria-pressed')).toBe('false');
  expect(shaping(el)).toEqual([false, true, false]);
  // A double click on its name opens the field. Escape restores the name and the lane stays selected.
  await rename(el, 1);
  expect(laneName(el, 1).tx.getAttribute('contenteditable')).toBe('true');
  expect(shaping(el)).toEqual([false, true, false]);
  // The first Escape clears the text selection, the second closes the field.
  key(laneName(el, 1).tx, 'Escape');
  await settle(el);
  expect(shaping(el)).toEqual([false, true, false]);
  key(laneName(el, 1).tx, 'Escape');
  await settle(el);
  expect(el.renaming).toBe(-1);
  expect(shaping(el)).toEqual([false, true, false]);
  // After a rename with Enter it is still selected, under the new name.
  await rename(el, 1);
  await type(el, () => laneName(el, 1), 'Active');
  input(laneName(el, 1), 'insertParagraph');
  await settle(el);
  expect(said(laneName(el, 1))).toBe('Active');
  expect(parse(last()!).head['lane-looks']).toBe('Active=amber');
  expect(shaping(el)).toEqual([false, true, false]);
  // Escape with the name shown deselects the lane and keeps its color.
  key(laneName(el, 1).tx, 'Escape');
  await settle(el);
  expect(shaping(el)).toEqual([false, false, false]);
  expect(lanes(el)[1].dataset.tone).toBe('amber');
  // A press elsewhere on the page deselects it. A press on its own head, dots or handles does not.
  await hold(el, 1);
  const head = lanes(el)[1].querySelector<HTMLElement>('.board-count')!;
  pointer(head, 'pointerdown', 0, 0, 51);
  pointer(head, 'pointerup', 0, 0, 51);
  pointer(dot('Blue'), 'pointerdown', 0, 0, 52);
  await settle(el);
  expect(shaping(el)).toEqual([false, true, false]);
  pointer(document.body, 'pointerdown', 1, 1, 53);
  await settle(el);
  expect(shaping(el)).toEqual([false, false, false]);
  // Pressing another lane, or focusing any card, deselects it.
  await hold(el, 1);
  pointer(lanes(el)[0].querySelector('.board-head')!, 'pointerdown', 0, 0, 54);
  await settle(el);
  expect(shaping(el)).toEqual([false, false, false]);
  await hold(el, 1);
  await caretIn(el, title(el, 1, 0));
  expect(shaping(el)).toEqual([false, false, false]);
  expect(parse(last()!).head['lane-looks']).toBe('Active=amber');
});

test("the drawer's lane commands resize, fold and color the selected lane", async () => {
  const { el, last } = await editor();
  const told: unknown[] = [];
  el.addEventListener('lanelook', (e) => told.push((e as CustomEvent).detail));
  const cmd = (id: string) => COMMANDS.find((c) => c.id === `board.lane.${id}`)!;
  // With none selected they use the caret's lane.
  await caretIn(el, title(el, 1, 0));
  await runLane(el, 'narrow');
  expect(parse(last()!).head['lane-looks']).toBe('Doing=15');
  await runLane(el, 'widen');
  await runLane(el, 'widen');
  expect(parse(last()!).head['lane-looks']).toBe('Doing=19');
  for (let k = 0; k < 6; k++) await runLane(el, 'narrow');
  expect(parse(last()!).head['lane-looks']).toBe('Doing=8');
  expect(cmd('narrow').disabled!(el)).toBe(true);
  expect(cmd('widen').disabled!(el)).toBe(false);
  expect(labelOf(cmd('collapse'), el)).toBe('Collapse lane');
  await runLane(el, 'collapse');
  expect(lanes(el)[1].hasAttribute('data-collapsed')).toBe(true);
  expect(labelOf(cmd('collapse'), el)).toBe('Expand lane');
  expect(cmd('narrow').disabled!(el)).toBe(true);
  // Lane color… opens and selects the lane, and focuses the dot of its current color.
  await runLane(el, 'color');
  expect(lanes(el)[1].hasAttribute('data-collapsed')).toBe(false);
  expect(shaping(el)).toEqual([false, true, false]);
  expect(document.activeElement).toBe(lanes(el)[1].querySelector('.board-dot[aria-pressed="true"]'));
  expect(document.activeElement!.getAttribute('aria-label')).toBe('No color');
  expect(told.at(-1)).toStrictEqual({ name: 'Doing', look: { width: 8 } });
  // If the page refuses, nothing changes.
  el.addEventListener('lanelook', (e) => e.preventDefault());
  const was = last();
  await runLane(el, 'collapse');
  expect(told.at(-1)).toStrictEqual({ name: 'Doing', look: { width: 8, collapsed: true } });
  expect(last()).toBe(was);
  expect(lanes(el)[1].hasAttribute('data-collapsed')).toBe(false);
});

test("laneLook and cardLook override the document's looks", async () => {
  const { el } = await editor(BOARD.replace('lanes: To do, Doing, Done\n', 'lanes: To do, Doing, Done\nlane-looks: Doing=wide blue\n'));
  // The old word widths read as rem: wide is 24.
  expect(lanes(el)[1].dataset.width).toBe('24');
  expect(Math.abs(lanes(el)[1].getBoundingClientRect().width - 24 * rem())).toBeLessThanOrEqual(1);
  expect(lanes(el)[1].dataset.tone).toBe('blue');
  expect(lanes(el)[0].hasAttribute('data-tone')).toBe(false);
  el.laneLook = (name) => (name === 'Doing' ? { width: 'narrow' } : name === 'To do' ? { width: 20 } : name === 'Done' ? { collapsed: true, color: 'teal' } : null);
  await settle(el);
  // The page's width replaces the document's, as a word or a number. The document's color stays.
  expect(lanes(el)[1].dataset.width).toBe('11');
  expect(lanes(el)[0].dataset.width).toBe('20');
  expect(lanes(el)[1].dataset.tone).toBe('blue');
  expect(lanes(el)[2].hasAttribute('data-collapsed')).toBe(true);
  expect(lanes(el)[2].dataset.tone).toBe('teal');
  el.laneTone = (name) => (name === 'Done' ? 'won' : null);
  await settle(el);
  expect(lanes(el)[2].dataset.tone).toBe('won');
  expect(lanes(el)[1].dataset.tone).toBe('blue');
  // A card's tone is drawn and tinted, and the other cards do not change.
  const plainCard = getComputedStyle(cards(el, 0)[0]).backgroundColor;
  el.cardLook = (c) => (c.title === 'Book the room' ? { tone: 'amber' } : null);
  await settle(el);
  expect(cards(el, 0)[0].dataset.tone).toBe('amber');
  expect(getComputedStyle(cards(el, 0)[0]).backgroundColor).not.toBe(plainCard);
  expect(cards(el, 1).every((c) => !c.hasAttribute('data-tone'))).toBe(true);
  // A card's icon is an image before its title, on the same line. One that fails to load is hidden.
  const dot = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="red"/></svg>');
  el.cardLook = (c) => (c.title === 'Book the room' ? { icon: dot } : c.lane === 1 ? { icon: 'data:image/png;base64,bm90IGEgcGljdHVyZQ==' } : null);
  await settle(el);
  const img = cards(el, 0)[0].querySelector<HTMLImageElement>('.board-titled > img.board-icon')!;
  expect(img.getAttribute('alt')).toBe('');
  await expect.poll(() => img.complete && img.naturalWidth > 0).toBe(true);
  const heading = cards(el, 0)[0].querySelector<HTMLElement>('.board-titled > .board-title')!;
  expect(Math.abs(img.getBoundingClientRect().top - heading.getBoundingClientRect().top)).toBeLessThan(rem());
  expect(img.getBoundingClientRect().right).toBeLessThanOrEqual(heading.getBoundingClientRect().left);
  expect(cards(el, 2).every((c) => !c.querySelector('.board-icon'))).toBe(true);
  await expect.poll(() => cards(el, 1)[0].querySelector<HTMLImageElement>('.board-icon')?.hidden).toBe(true);
  el.cardLook = null;
  await settle(el);
  expect(cards(el, 0)[0].hasAttribute('data-tone')).toBe(false);
  expect(cards(el, 0)[0].querySelector('.board-icon')).toBeNull();
  // With own-lanes, a look change on the selected lane sends the complete new look and writes nothing.
  Object.assign(el, { laneLook: null, laneTone: null, ownLanes: true });
  await settle(el);
  const told: unknown[] = [];
  el.addEventListener('lanelook', (e) => told.push((e as CustomEvent).detail));
  const before = el.value;
  await hold(el, 1);
  await pull(el, 1, 'end', -20 * rem());
  expect(told).toStrictEqual([{ name: 'Doing', look: { width: 24, collapsed: true, color: 'blue' } }]);
  expect(el.value).toBe(before);
  expect(lanes(el)[1].hasAttribute('data-collapsed')).toBe(false);
});

test('a mouse drags a lane by its head to a new place', async () => {
  const { el, last, heard } = await editor();
  const told: unknown[] = [];
  el.addEventListener('lanemove', (e) => told.push((e as CustomEvent).detail));
  const head = (i: number) => lanes(el)[i].querySelector<HTMLElement>('.board-head')!;
  const rect = (i: number) => lanes(el)[i].getBoundingClientRect();
  expect(getComputedStyle(laneName(el, 2).tx).cursor).toBe('grab');
  const h = head(2).getBoundingClientRect();
  const at = (type: string, x: number, y: number) => pointer(head(2), type, x, y, 21);
  at('pointerdown', h.left + 4, h.top + 4);
  // The board takes the press, so no text is selected.
  const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: h.left + 4, clientY: h.top + 4 });
  head(2).dispatchEvent(down);
  expect(down.defaultPrevented).toBe(true);
  // Less than 6px is not a drag.
  at('pointermove', h.left + 7, h.top + 5);
  await settle(el);
  expect(el.carryingLane).toBe(-1);
  at('pointermove', rect(0).left + 10, rect(0).top + 10);
  await settle(el);
  expect(el.carryingLane).toBe(2);
  expect(el.overLane).toBe(0);
  expect(lanes(el)[2].classList.contains('carried')).toBe(true);
  expect(lanes(el)[0].dataset.drop).toBe('before');
  expect(lanes(el)[1].hasAttribute('data-drop')).toBe(false);
  const ghost = document.querySelector<HTMLElement>('.board-lane-ghost')!;
  expect([ghost.querySelector('.board-lane-name')!.textContent, ghost.querySelector('.board-count')!.textContent]).toEqual(['Done', '0']);
  expect(ghost.getAttribute('aria-hidden')).toBe('true');
  expect(Math.abs(ghost.getBoundingClientRect().width - rect(2).width)).toBeLessThan(6);
  // Past the middle of the second lane, it lands between the first and the second.
  at('pointermove', rect(0).right - 4, rect(0).top + 10);
  await settle(el);
  expect(el.overLane).toBe(1);
  expect(lanes(el)[1].dataset.drop).toBe('before');
  at('pointermove', rect(0).left + 10, rect(0).top + 10);
  at('pointerup', rect(0).left + 10, rect(0).top + 10);
  await settle(el);
  expect(document.querySelector('.board-lane-ghost')).toBeNull();
  expect(el.querySelector('.carried, [data-drop]')).toBeNull();
  expect(told).toStrictEqual([{ name: 'Done', from: 2, to: 0 }]);
  expect(drawn(el).map(([n]) => n)).toEqual(['Done', 'To do', 'Doing']);
  expect(parse(last()!).head.lanes).toBe('Done, To do, Doing');
  // The click that ends the drag does not count as a tap.
  const click = new MouseEvent('click', { bubbles: true, cancelable: true });
  head(0).dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
  // Past the last lane, a line shows after it and the lane goes to the end.
  pointer(head(0), 'pointerdown', rect(0).left + 4, rect(0).top + 4, 22);
  pointer(head(0), 'pointermove', rect(2).right - 4, rect(2).top + 4, 22);
  await settle(el);
  expect(el.overLane).toBe(2);
  expect(lanes(el)[2].dataset.drop).toBe('after');
  pointer(head(0), 'pointerup', rect(2).right - 4, rect(2).top + 4, 22);
  await settle(el);
  expect(told.at(-1)).toStrictEqual({ name: 'Done', from: 0, to: 2 });
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'Done']);
  // Released where it started, it sends nothing.
  const n = heard.length;
  drag(head(1), rect(1).left + 30, rect(1).top + 4, 23);
  await settle(el);
  expect(heard).toHaveLength(n);
  expect(told).toHaveLength(2);
  // Escape cancels a drag.
  pointer(head(1), 'pointerdown', rect(1).left + 4, rect(1).top + 4, 24);
  pointer(head(1), 'pointermove', rect(0).left + 10, rect(0).top + 10, 24);
  await settle(el);
  expect(el.carryingLane).toBe(1);
  key(el, 'Escape');
  pointer(head(1), 'pointerup', rect(0).left + 10, rect(0).top + 10, 24);
  await settle(el);
  expect(el.carryingLane).toBe(-1);
  expect(told).toHaveLength(2);
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'Done']);
  // Undo restores the order.
  await undo(el);
  await undo(el);
  expect(parse(last()!).head.lanes).toBe('To do, Doing, Done');
  // With own-lanes the move is announced and not made.
  el.ownLanes = true;
  await settle(el);
  const was = last();
  drag(head(2), rect(0).left + 10, rect(0).top + 10, 25);
  await settle(el);
  expect(told.at(-1)).toStrictEqual({ name: 'Done', from: 2, to: 0 });
  expect(last()).toBe(was);
  expect(drawn(el).map(([n]) => n)).toEqual(['To do', 'Doing', 'Done']);
  // A carried-only board without own-lanes does not drag lanes.
  Object.assign(el, { ownLanes: false, carryOnly: true });
  await settle(el);
  expect(getComputedStyle(laneName(el, 2).tx).cursor).not.toBe('grab');
  pointer(head(2), 'pointerdown', rect(2).left + 4, rect(2).top + 4, 26);
  pointer(head(2), 'pointermove', rect(0).left + 10, rect(0).top + 10, 26);
  await settle(el);
  expect(el.carryingLane).toBe(-1);
  pointer(head(2), 'pointerup', rect(0).left + 10, rect(0).top + 10, 26);
  await settle(el);
  expect(told).toHaveLength(3);
});

test("Add a card, or a click in an empty lane, adds a card at the lane's end", async () => {
  const { el, last } = await editor();
  const adds = () => [...el.querySelectorAll<HTMLButtonElement>('.board-add-card')];
  expect(adds().map((b) => b.textContent!.trim())).toEqual(['Add a card', 'Add a card', 'Add a card']);
  adds()[1].click();
  await settle(el);
  expect(cards(el, 1)).toHaveLength(3);
  expect(title(el, 1, 2).contains(document.activeElement)).toBe(true);
  await type(el, () => title(el, 1, 2), 'Call');
  expect(last()).toContain('\nCall | Doing |');
  lanes(el)[2].querySelector<HTMLElement>('.board-none')!.click();
  await settle(el);
  expect(cards(el, 2)).toHaveLength(1);
  await undo(el);
  expect(cards(el, 2)).toHaveLength(0);
  // A click on the empty space in a lane that has cards adds nothing.
  lanes(el)[0].click();
  await settle(el);
  expect(cards(el, 0)).toHaveLength(1);
  el.carryOnly = true;
  await settle(el);
  expect(adds()).toEqual([]);
  lanes(el)[2].click();
  await settle(el);
  expect(cards(el, 2)).toHaveLength(0);
});
