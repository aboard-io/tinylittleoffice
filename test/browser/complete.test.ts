// Typing ":" and letters in a <to-text> opens a list of icons and emoji under the caret (kit/ui/complete.ts). Up and
// Down move, Enter or Tab picks, Escape closes, and a full ":name:" becomes the icon. A label that allows only marks
// gets only emoji. The Word Processor is tested through the shell.
import { afterEach, expect, test } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { applyAll, parse, write, type Doc } from '../../src/doc/index.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { History } from '../../src/kit/text/history.ts';
import { caret } from '../../src/kit/text/textops.ts';
import type { TextOps, ToText } from '../../src/kit/text/text.ts';
import { loadCompletions } from '../../src/kit/ui/complete.ts';
import { LIBRARY } from '../../src/kit/draw/icons.ts';
import type { ToWriteEditor } from '../../src/apps/write/editor.ts';
import { mount as mountShell, tick, until } from './helpers.ts';
import '../../src/styles.css';
import '../../src/kit/text/text.ts';

class Host {
  doc: Doc;
  history = new History();
  el: ToText;
  constructor(tlo: string) {
    this.doc = parse(tlo);
    this.el = document.createElement('to-text');
    this.el.shape = 'doc';
    this.el.blocks = this.doc.blocks;
    this.el.addEventListener('text-ops', (e) => {
      const { ops, sel, before, kind } = (e as CustomEvent<TextOps>).detail;
      const was = this.doc;
      this.doc = applyAll(was, ops);
      this.history.record(was, ops, before, sel, kind);
      this.el.blocks = this.doc.blocks;
    });
  }
  get tlo() {
    return write(this.doc);
  }
}

async function mount(tlo = 'Go\n', opts: { marksOnly?: boolean; shape?: 'line' | 'doc' } = {}): Promise<Host> {
  document.body.innerHTML = '';
  const h = new Host(tlo);
  if (opts.shape) h.el.shape = opts.shape;
  h.el.marksOnly = !!opts.marksOnly;
  document.body.append(h.el);
  await h.el.updateComplete;
  h.el.focus();
  const b = h.doc.blocks[0];
  h.el.sel = caret(0, b && 'runs' in b ? b.runs.reduce((n, r) => n + (r.t.length || 1), 0) : 0);
  await h.el.updateComplete;
  await tick(20);
  return h;
}

const pop = () => document.querySelector<HTMLElement>('.to-complete:popover-open');
const rows = () => [...(pop()?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
const labels = () => rows().map((r) => r.dataset.value);

afterEach(async () => {
  await page.viewport(1100, 800);
});

test('":ca" opens the list, and Enter replaces it with the icon in one undo step', async () => {
  const h = await mount();
  // The first ":" loads the rest of Lucide and the emoji, and the list grows when they arrive. Wait for them before
  // reading the list, or a slow machine reads the starter icons' results.
  await loadCompletions();
  await userEvent.keyboard(' :ca');
  await until(() => !!pop(), 'the list never opened');
  // With all of Lucide loaded, the shortest names come first, then by name (rankMatches in icons-search.ts). The test
  // does not name them, because they change with Lucide's releases.
  const shortest = Object.keys(LIBRARY)
    .filter((n) => n.startsWith('ca'))
    .sort((a, b) => a.length - b.length || a.localeCompare(b))
    .slice(0, 3);
  expect(shortest).toContain('can');
  expect(labels().slice(0, 3)).toEqual(shortest);
  expect(rows()[0].getAttribute('aria-selected')).toBe('true');
  expect(rows().length).toBeLessThanOrEqual(8);
  // The editor announces what it completes.
  expect(h.el.tx.getAttribute('aria-autocomplete')).toBe('list');
  expect(h.el.tx.getAttribute('aria-activedescendant')).toBe(rows()[0].id);
  expect(pop()!.getAttribute('role')).toBe('listbox');
  // With one more letter the car emoji is listed too.
  await userEvent.keyboard('r');
  await until(() => labels().includes('🚗'), 'the car emoji never came');
  expect(labels()).toContain('car');
  await userEvent.keyboard('{Backspace}');
  await until(() => labels()[0] === 'can', 'the list never went back to ":ca"');
  expect(rows()[0].dataset.kind).toBe('icon');
  await userEvent.keyboard('{Enter}');
  await until(() => !pop());
  expect(h.tlo).toBe('Go :can:\n');
  expect(h.el.sel).toEqual(caret(0, 4));
  expect(h.el.tx.querySelector('.ic[data-icon="can"] svg')).not.toBeNull();
  expect(h.el.tx.hasAttribute('aria-autocomplete')).toBe(false);
  // Undo restores the typed text.
  const s = h.history.undo()!;
  expect(write(applyAll(h.doc, s.ops))).toBe('Go :ca\n');
});

test('Up and Down move the highlight and wrap, and Tab picks an emoji', async () => {
  const h = await mount();
  await userEvent.keyboard(' :car');
  await until(() => labels().includes('🚗'), 8000);
  const n = rows().length;
  await userEvent.keyboard('{ArrowUp}');
  expect(rows()[n - 1].getAttribute('aria-selected')).toBe('true');
  await userEvent.keyboard('{ArrowDown}');
  expect(rows()[0].getAttribute('aria-selected')).toBe('true');
  const at = labels().indexOf('🚗');
  for (let i = 0; i < at; i++) await userEvent.keyboard('{ArrowDown}');
  expect(h.el.tx.getAttribute('aria-activedescendant')).toBe(rows()[at].id);
  await userEvent.keyboard('{Tab}');
  await until(() => !pop());
  expect(h.tlo).toBe('Go 🚗\n');
  expect(h.el.hasFocus()).toBe(true);
});

test('Escape or a space closes the list and keeps the text', async () => {
  const h = await mount();
  let reached = 0;
  document.body.addEventListener('keydown', (e) => e.key === 'Escape' && reached++);
  await userEvent.keyboard(' :ca');
  await until(() => !!pop());
  await userEvent.keyboard('{Escape}');
  await until(() => !pop());
  expect(reached).toBe(0);
  expect(h.tlo).toBe('Go :ca\n');
  // More letters after Escape do not open it again for this word.
  await userEvent.keyboard('r');
  await tick(50);
  expect(pop()).toBeNull();
  await userEvent.keyboard(' :ca');
  await until(() => !!pop());
  await userEvent.keyboard(' ');
  await until(() => !pop());
  expect(h.tlo).toBe('Go :car :ca\\ \n');
});

test('"10:30" and "re: that" open nothing', async () => {
  const h = await mount('');
  await userEvent.keyboard('10:30 re: that a:b');
  await tick(80);
  expect(pop()).toBeNull();
  expect(h.tlo).toBe('10:30 re: that a:b\n');
});

test('":car:" typed in full becomes the icon, and an unknown name stays', async () => {
  const h = await mount();
  await userEvent.keyboard(' :car:');
  await until(() => h.tlo === 'Go :car:\n' && !!h.el.tx.querySelector('.ic[data-icon="car"]'));
  expect(pop()).toBeNull();
  expect(h.el.sel).toEqual(caret(0, 4));
  await userEvent.keyboard(' :nosuchthing:');
  await tick(50);
  expect(h.el.tx.querySelectorAll('.ic').length).toBe(1);
  expect(h.tlo).toBe('Go :car: \\:nosuchthing:\n');
});

test('moving the caret closes the list, and a tap on a row picks it', async () => {
  const h = await mount();
  await userEvent.keyboard(' :ca');
  await until(() => !!pop());
  h.el.sel = caret(0, 1);
  await until(() => !pop());
  h.el.sel = caret(0, 6);
  await h.el.updateComplete;
  await userEvent.keyboard('t');
  await until(() => labels().includes('cat'));
  const row = rows()[labels().indexOf('cat')];
  row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  row.click();
  await until(() => !pop());
  expect(h.tlo).toBe('Go :cat:\n');
});

test('editors with only marks, or plain text, are offered only emoji', async () => {
  const h = await mount('Go\n', { marksOnly: true, shape: 'line' });
  await userEvent.keyboard(' :car');
  await until(() => labels().includes('🚗'), 8000);
  expect(rows().every((r) => r.dataset.kind === 'emoji')).toBe(true);
  const at = labels().indexOf('🚗');
  for (let i = 0; i < at; i++) await userEvent.keyboard('{ArrowDown}');
  await userEvent.keyboard('{Enter}');
  await until(() => !pop());
  expect(h.tlo).toBe('Go 🚗\n');
  // Plain text (no-bubble, as in the Diagram Maker and a trip's stops) cannot hold an icon.
  const p = await mount('Go\n', { shape: 'line' });
  p.el.noBubble = true;
  await p.el.updateComplete;
  await userEvent.keyboard(' :car');
  await until(() => labels().includes('🚗'), 8000);
  expect(rows().every((r) => r.dataset.kind === 'emoji')).toBe(true);
  // There ":car:" becomes the emoji of that name if there is one, or stays text.
  await userEvent.keyboard('{Escape}: :cat:');
  await until(() => p.tlo === 'Go \\:car: 🐈\n');
});

test('at 390×844 the list is inside the visual viewport', async () => {
  await page.viewport(390, 844);
  const h = await mount(`${'Words that wrap on a phone more than once, and again. '.repeat(4)}\n`);
  await userEvent.keyboard(' :ca');
  await until(() => !!pop());
  await tick(30);
  const vv = window.visualViewport!;
  const r = pop()!.getBoundingClientRect();
  expect(r.left).toBeGreaterThanOrEqual(vv.offsetLeft);
  expect(r.right).toBeLessThanOrEqual(vv.offsetLeft + vv.width + 0.5);
  expect(r.top).toBeGreaterThanOrEqual(vv.offsetTop);
  expect(r.bottom).toBeLessThanOrEqual(vv.offsetTop + vv.height + 0.5);
  expect(r.width).toBeLessThanOrEqual(390);
  expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  h.el.remove();
});

test('in the Word Processor ":ca" and Enter puts the icon in the document', async () => {
  const shell = await mountShell(`#/v1/write/${encodeDoc('Drive\n')}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const el = shell.querySelector<ToWriteEditor>('to-write-editor')!;
  await el.updateComplete;
  el.text.tx.focus();
  el.text.sel = caret(0, 5);
  await el.text.updateComplete;
  await tick(30);
  await userEvent.keyboard(' :ca');
  await until(() => !!pop());
  await userEvent.keyboard('{Enter}');
  await until(() => !!el.text.tx.querySelector('.ic svg'));
  expect(el.text.tx.textContent).not.toContain(':ca');
  history.replaceState(null, '', location.pathname);
});

// While the list is open it gets Enter, Tab and the arrows, wherever the app listens for them.
const HOSTS: [string, string][] = [
  ['deck', '## Drive\n\n- Slowly\n'],
  ['outline', '- Drive\n- Slowly\n'],
];
for (const [app, tlo] of HOSTS) {
  test(`${app}: ":ca" and Enter adds an icon and does nothing else`, async () => {
    const shell = await mountShell(`#/v1/${app}/${encodeDoc(tlo)}`);
    await until(() => !!shell.querySelector('to-text .tx'), 5000);
    const text = shell.querySelector<ToText>('to-text')!;
    await text.updateComplete;
    text.tx.focus();
    const b = text.blocks[0];
    const end = b && 'runs' in b ? b.runs.reduce((n, r) => n + (r.t.length || 1), 0) : 0;
    text.sel = caret(0, end);
    await text.updateComplete;
    await tick(40);
    const count = shell.querySelectorAll('to-text').length;
    await userEvent.keyboard(' :ca');
    await until(() => !!pop());
    await userEvent.keyboard('{Enter}');
    await until(() => !!text.tx.querySelector('.ic svg'));
    expect(pop()).toBeNull();
    expect(text.tx.textContent).not.toContain(':ca');
    expect(shell.querySelectorAll('to-text').length).toBe(count);
    expect(text.hasFocus()).toBe(true);
    history.replaceState(null, '', location.pathname);
  });
}
