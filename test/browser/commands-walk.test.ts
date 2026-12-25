// Runs all the commands in the registry (src/kit/core/commands.ts). For each app, from its templates and in the states
// its commands need (a selected card, selected rows, a presented slide, a selected shape, and so on), each enabled
// command runs as its button, menu or key would run it. No command may throw or leave a rejected promise, and the
// document must stay canonical. The registry's lint requires that a test runs each command, and for some this is the
// only one.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { mount, tick, until } from './helpers.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { appOf } from '../../src/kit/core/apps.ts';
import { inScope, live, run, type Command } from '../../src/kit/core/commands.ts';
import { KIT_COMMANDS } from '../../src/kit/core/keys.ts';
import { TEXT_COMMANDS } from '../../src/kit/text/text-commands.ts';
import { ROWS_COMMANDS } from '../../src/kit/text/rows-commands.ts';
import { parse, write } from '../../src/doc/index.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import { setLoop } from '../../src/apps/anim/model.ts';
import type { ToText } from '../../src/kit/text/text.ts';

// Stubs for what would leave the page: a new tab, the printer, a question.
beforeEach(() => {
  vi.spyOn(window, 'open').mockImplementation(() => null);
  vi.spyOn(window, 'print').mockImplementation(() => undefined);
  vi.spyOn(window, 'confirm').mockImplementation(() => false);
  vi.spyOn(window, 'alert').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ed = any;
interface State {
  name: string;
  /** The id of the app's template to start from. */
  tpl: string;
  /** Sets up the editor for the commands of this state. */
  set?: (ed: Ed, shell: ToShell) => unknown;
}

/** Closes whatever a command left open: dialogs, menus, the drawer and the search. Questions get no answer. */
function closeAll() {
  for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) d.close();
  for (const p of document.querySelectorAll<HTMLElement>('[popover]:popover-open')) if (!p.matches('.to-context')) p.hidePopover();
}

/** Runs each enabled command in one state of one app, and returns the failures by id. */
async function walk(app: string, s: State): Promise<string[]> {
  const def = appOf(app)!;
  const tpl = (await def.templates()).find((x) => x.id === s.tpl)!;
  const shell = await mount(`#/v1/${app}/${encodeDoc(tpl.doc)}`);
  await until(() => !!shell.editor && !!(shell.editor as Ed).updateComplete, 5000);
  const ed = shell.editor as Ed;
  await ed.updateComplete;
  await until(() => inScope(app).length > 0);
  await tick(50);
  await s.set?.(ed, shell);
  await ed.updateComplete;
  const failed: string[] = [];
  const fail = (id: string, e: unknown) => failed.push(`${s.name}: ${id}: ${e instanceof Error ? e.message : String(e)}`);
  let current = '';
  const onError = (e: ErrorEvent | PromiseRejectionEvent) => {
    const reason = 'reason' in e ? e.reason : e.error;
    // Errors that come from the test browser and not the command: a refused clipboard, and images or map tiles that
    // cannot load.
    if (/clipboard|Document is not focused|NotAllowedError|Failed to fetch|NetworkError/i.test(String(reason?.message ?? reason))) return;
    fail(current || 'between commands', reason);
  };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onError);
  const scopes: [readonly Command[], () => unknown][] = [
    [inScope(app), () => ed],
    [TEXT_COMMANDS, () => ed.querySelector('to-text') as ToText | null],
    [ROWS_COMMANDS, () => (ed.rows?.range ? ed.rows : null)],
    [KIT_COMMANDS.filter((c) => c.id !== 'kit.shortcuts'), () => shell.page],
  ];
  const original = ed.value as string;
  /** The document and the state are reset before each command, so that commands do not affect each other. */
  const reset = async () => {
    closeAll();
    if (ed.value !== original) {
      ed.value = original;
      await ed.updateComplete;
      await tick(0);
    }
    await s.set?.(ed, shell);
    await ed.updateComplete;
  };
  for (const [cmds, ctxOf] of scopes)
    for (const c of cmds) {
      await reset();
      const ctx = ctxOf();
      if (c.menu || !ctx || !c.where.length) continue;
      let ok = false;
      try {
        ok = live(c, ctx);
      } catch (e) {
        fail(`${c.id} (when)`, e);
      }
      if (!ok) continue;
      current = c.id;
      try {
        const r = run(c, ctx);
        if (r instanceof Promise) await Promise.race([r.catch((e) => onError({ reason: e } as PromiseRejectionEvent)), tick(30)]);
      } catch (e) {
        fail(c.id, e);
      }
      await tick(0);
      closeAll();
      await ed.updateComplete;
      await tick(0);
    }
  current = '';
  await tick(50);
  window.removeEventListener('error', onError);
  window.removeEventListener('unhandledrejection', onError);
  closeAll();
  // The document must be canonical: written, read and written again it is the same.
  const text = (shell.editor as Ed).value as string;
  if (write(parse(text)) !== text) failed.push(`${s.name}: the document no longer round-trips`);
  return failed;
}

const first = <T>(xs: T[], f: (x: T) => boolean) => xs.find(f);
const PLAN: Record<string, State[]> = {
  write: [
    { name: 'words', tpl: 'invoice', set: (ed) => ed.focusFirst() },
    { name: 'words selected', tpl: 'invoice', set: (ed) => (ed.text.sel = { anchor: { block: 1, offset: 0 }, focus: { block: 1, offset: 4 } }) },
    { name: 'a document in hand', tpl: 'news', set: (ed) => (ed.cardAt = ed.doc.blocks.findIndex((b: { k: string; lang?: string }) => b.k === 'fence' && !!b.lang)) },
    { name: 'a card in hand', tpl: 'invoice', set: (ed) => (ed.cardAt = ed.doc.blocks.findIndex((b: { k: string }) => b.k === 'table')) },
  ],
  outline: [
    { name: 'a row', tpl: 'talk', set: (ed) => ed.focusFirst() },
    { name: 'rows chosen', tpl: 'talk', set: (ed) => ed.rows.choose(ed.items[1].at) },
  ],
  deck: [
    { name: 'a slide', tpl: 'talk', set: (ed) => ed.focusFirst() },
    { name: 'presenting', tpl: 'talk', set: (ed) => ed.show(0) },
    { name: 'a printed format', tpl: 'talk', set: (ed) => ed.setFormat('zine') },
  ],
  sheet: [
    { name: 'a cell', tpl: 'budget', set: (ed) => (ed.focusFirst(), (ed.here = { r: 1, c: 1, at: { rich: false, atStart: true, atEnd: true, all: true, empty: false, selectAll() {}, toEnd() {} } })) },
    { name: 'a block', tpl: 'budget', set: (ed) => ((ed.sel = [0, 0]), (ed.end = [2, 1]), (ed.menuRow = 1)) },
  ],
  calc: [
    { name: 'the entry', tpl: 'bill', set: (ed) => ed.setEntry('2+2') },
    { name: 'a line', tpl: 'bill', set: (ed) => ((ed.here = { i: 0, box: ed.querySelector('.calc-line'), offset: 0 }), ed.rows.choose(0)) },
  ],
  draw: [
    { name: 'the canvas', tpl: 'flowchart' },
    { name: 'a shape', tpl: 'flowchart', set: (ed) => (ed.sel = 0) },
    { name: 'shapes', tpl: 'flowchart', set: (ed) => (ed.picked = [0, 1]) },
    { name: 'a text', tpl: 'card', set: (ed) => (ed.sel = ed.shapes.findIndex((s: { k: string }) => s.k === 't')) },
    {
      name: 'a pen',
      tpl: 'flowchart',
      set: (ed) => (
        (ed.tool = 'v'),
        (ed.pen = [
          [40, 40],
          [120, 40],
          [80, 120],
        ])
      ),
    },
    { name: 'joining', tpl: 'flowchart', set: (ed) => ((ed.tool = 'k'), (ed.sel = 0)) },
    { name: 'a line', tpl: 'flowchart', set: (ed) => (ed.sel = ed.shapes.findIndex((s: { k: string }) => s.k === 'a' || s.k === 'l' || s.k === 'k' || s.k === 'j')) },
    { name: 'pixels', tpl: 'flowchart', set: async (ed) => (ed.view.grid ? undefined : (ed.setMode(8), await ed.updateComplete), ed.paint(1, 1)) },
  ],
  diagram: [
    { name: 'a tree', tpl: 'mind-launch', set: (ed) => ed.open(first(ed.view.d.shapes, (s: { hit?: { k: string } }) => s.hit?.k === 'line')!.hit) },
    { name: 'a thing focused', tpl: 'mind-launch', set: (ed) => (ed.here = first(ed.view.d.shapes, (s: { hit?: { k: string } }) => s.hit?.k === 'line')!.hit) },
    { name: 'lanes', tpl: 'lanes-order', set: (ed) => (ed.here = first(ed.view.d.shapes, (s: { hit?: { k: string } }) => s.hit?.k === 'lane')?.hit ?? null) },
    { name: 'a network', tpl: 'net-webapp', set: (ed) => (ed.here = first(ed.view.d.shapes, (s: { hit?: { k: string } }) => s.hit?.k === 'edge')?.hit ?? null) },
    { name: 'joining', tpl: 'net-webapp', set: (ed) => ed.armJoin() },
  ],
  anim: [
    { name: 'the stage', tpl: 'bounce' },
    { name: 'a shape', tpl: 'bounce', set: (ed) => (ed.sels = [0]) },
    { name: 'drawing', tpl: 'bounce', set: (ed) => ed.setMode('draw') },
    { name: 'four times', tpl: 'bounce', set: (ed) => ed.act(setLoop(ed.doc, 4)) },
  ],
  cal: [
    { name: 'a month', tpl: 'family', set: (ed) => ((ed.sweep = { from: ed.todayDay(), to: ed.todayDay() + 1 }), (ed.here = { day: ed.todayDay() })) },
    { name: 'an entry', tpl: 'family', set: (ed) => (ed.here = { el: ed.querySelector('.cal-chip, .cal-agenda-item') }) },
    { name: 'a year', tpl: 'family', set: (ed) => ed.setMode('year') },
    { name: 'a schedule', tpl: 'project', set: (ed) => (ed.here = { at: ed.view.items[1].at }) },
    { name: 'tasks chosen', tpl: 'project', set: (ed) => ed.rows.choose(ed.view.items[1].at) },
  ],
  trip: [
    { name: 'a stop', tpl: 'weekend', set: (ed) => (ed.here = { i: 1, field: 'name' }) },
    { name: 'stops chosen', tpl: 'weekend', set: (ed) => ed.rows.choose(0) },
    { name: 'a pin', tpl: 'weekend', set: (ed) => (ed.pinAt = 0) },
    { name: 'presenting', tpl: 'weekend', set: (ed) => ((ed.presenting = 0), ed.requestUpdate()) },
  ],
};

for (const [app, states] of Object.entries(PLAN))
  test(`all enabled commands of ${app} run and leave a canonical document`, { timeout: 60000 }, async () => {
    const failed: string[] = [];
    for (const s of states) failed.push(...(await walk(app, s)));
    expect(failed).toStrictEqual([]);
  });
