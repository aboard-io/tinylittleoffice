// The commands the drawer's search offers in a document just opened: each does something when it is chosen.
import type { LitElement } from 'lit';
import { expect, test } from 'vitest';
import type { ToCalEditor } from '../../src/apps/cal/editor.ts';
import type { DiagramView, ToDiagramEditor } from '../../src/apps/diagram/editor.ts';
import type { Hit } from '../../src/apps/diagram/model.ts';
import { mount, tick, until } from './helpers.ts';
import { appOf, apps } from '../../src/kit/core/apps.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { run } from '../../src/kit/core/commands.ts';

/** A template of each app, with enough in it for its commands to act on. */
const FULL: Record<string, string> = {
  write: 'invoice',
  outline: 'talk',
  deck: 'talk',
  sheet: 'budget',
  calc: 'bill',
  draw: 'flowchart',
  diagram: 'mind-launch',
  anim: 'bounce',
  cal: 'project',
  trip: 'weekend',
};

test('every app has a template here', () => {
  expect(Object.keys(FULL).sort()).toStrictEqual(
    apps()
      .map((a) => a.id)
      .sort(),
  );
});

test.each(Object.entries(FULL))('%s: a command that only its keys or the context bar show is offered only if it acts', async (app, id) => {
  const doc = (await appOf(app)!.templates!()).find((x) => x.id === id)!.doc;
  const shell = await mount(`#/v1/${app}/${encodeDoc(doc)}`);
  await until(() => !!shell.editor?.value);
  const drawn = () => (shell.editor as unknown as LitElement).updateComplete;
  await drawn();
  await tick(50);
  const seen = () => [shell.editor!.value, shell.editor!.innerHTML, document.activeElement, document.querySelectorAll('dialog[open], [popover]:popover-open').length] as const;
  // Copy and Cut (`native`) are left out: what they do is on the clipboard.
  const dead: string[] = [];
  for (const { cmd, c } of shell.offers().filter((o) => o.cmd.scope === app && !o.cmd.native && o.cmd.where.every((w) => w === 'keys-only' || w === 'context'))) {
    const was = seen();
    run(cmd, c);
    await drawn();
    await tick(20);
    if (seen().every((x, i) => x === was[i])) dead.push(cmd.id);
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());
  }
  expect(dead).toStrictEqual([]);
});

test('moving a thing is offered for a thing that can move, and the days of tasks once some are chosen', async () => {
  const offered = async (app: string, doc: string, set: (ed: never) => unknown) => {
    const shell = await mount(`#/v1/${app}/${encodeDoc(doc)}`);
    await until(() => !!shell.editor?.value);
    await (shell.editor as unknown as LitElement).updateComplete;
    await set(shell.editor as never);
    return shell
      .offers()
      .map((o) => o.cmd.id)
      .filter((id) => /^diagram\.(up|down)$|^cal\.(earlier|later|dates)$/.test(id));
  };
  const flow = '---\nkind: lanes\n---\n- Ann: Ask\n- Bob: Answer\n';
  const words = (k: Hit['k'], at: number) => (ed: ToDiagramEditor) =>
    ed.open((ed as unknown as { view: DiagramView }).view.d.shapes.map((x) => x.hit).find((h) => h?.k === k && 'at' in h && h.at === at)!);
  expect(await offered('diagram', flow, words('line', 0))).toStrictEqual(['diagram.down']);
  const mind = '- Plan\n  - One\n  - Two\n\n~ One -> Two: then\n';
  expect(await offered('diagram', mind, words('line', 2))).toStrictEqual(['diagram.up']);
  expect(await offered('diagram', mind, words('edge', 3))).toStrictEqual([]);
  const tasks = '---\nview: gantt\n---\n- 2026-10-01 to 2026-10-02: One\n- 2026-10-03: Two\n';
  expect(await offered('cal', tasks, () => undefined)).toStrictEqual([]);
  expect(await offered('cal', tasks, (ed: ToCalEditor) => ed.rows.selectAll())).toStrictEqual(['cal.earlier', 'cal.later', 'cal.dates']);
});
