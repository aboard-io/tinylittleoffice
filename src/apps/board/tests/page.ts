// Mounts the Board on a bare page as a host site would (docs/library.md): the editors' stylesheet and the Board's, a
// column padded by `--to-gutter` (an editor's bar reaches across the padding to the column's edges), and `mount` from
// kit/core/mount.ts with the page's own callbacks. The waits exported here wait for conditions, not for times.
import '../../../editors.css';
import { mount, type Own } from '../../../kit/core/mount.ts';
import type { Op } from '../../../doc/index.ts';
import { registerBoard } from '../../../board.ts';
import type { ToBoardEditor } from '../editor.ts';
import { tick } from '../../../../test/browser/wait.ts';

registerBoard();
const column = document.createElement('style');
column.textContent = 'main { padding-inline: var(--to-gutter); }';
document.head.append(column);

export { tick, until } from '../../../../test/browser/wait.ts';

/**
 * Waits until the page is at rest: the editor is drawn, and no Lit element has an update pending in two checks a frame
 * and a task apart. A single check misses a draw requested in a frame or a focus that moves after a draw. Throws if the
 * page does not settle.
 */
export async function settle(el: { updateComplete: Promise<boolean> }, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  await el.updateComplete;
  let calm = 0;
  while (calm < 2) {
    if (Date.now() > end) throw new Error('the page never settled');
    const lit = [...document.querySelectorAll('*')].filter((x): x is Element & { updateComplete: Promise<boolean> } => 'updateComplete' in x);
    calm = (await Promise.all(lit.map((x) => x.updateComplete))).every(Boolean) ? calm + 1 : 0;
    await new Promise(requestAnimationFrame);
    await tick();
  }
}

/** What the page heard from the editor, in order: each change's ops (`onOps`), then its text. */
export type Heard = { ops: Op[]; base: number } | string;

/**
 * Mounts the Board with `value` on an empty page. Returns the element, the last text the page received, everything it
 * received in order, and `applyRemote` for another person's ops.
 */
export async function board(value: string, own: Own<unknown> = {}) {
  document.body.innerHTML = '';
  window.scrollTo(0, 0);
  const main = document.createElement('main');
  document.body.append(main);
  const heard: Heard[] = [];
  const changes: string[] = [];
  const m = await mount('board', value, main, (next) => (changes.push(next), heard.push(next)), { ...own, onOps: (ops, base) => heard.push({ ops, base }) });
  const el = m.editor as unknown as ToBoardEditor;
  await el.updateComplete;
  return { el, last: () => changes.at(-1), heard, applyRemote: m.applyRemote };
}
