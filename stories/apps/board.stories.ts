import type { Meta } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { registerBoard } from '../../src/board.ts';
import { templates as list } from '../../src/apps/board/templates.ts';
import { boardOf, fieldAs, setCell, type BoardView, type Card, type CardField } from '../../src/apps/board/model.ts';
import type { ToBoardEditor } from '../../src/apps/board/editor.ts';
import { applyAll, parse, serialToIso, write, type Op } from '../../src/doc/index.ts';
import { mount, type Mounted, type RowChange, type TableColumn, type TableRow } from '../../src/editors.ts';
import '../../src/kit/ui/table.ts';
import { box, editorBox } from '../support.ts';
import { appMeta, blank, editable, readOnly, shared, templates, type AppArgs, type AppStory } from './app.ts';

/**
 * The Board: cards in lanes by status, where each card is a row of a table. The site does not list this app
 * (docs/library.md, The library's own apps), so a page must register it, as this file does. The Actions panel shows
 * the board's changes and picks, and the changes to lanes before they are made (LaneEvents: "lanerename", "laneadd",
 * "lanemove", "lanedelete", "lanelook").
 */
registerBoard();
const LANE_EVENTS = ['lanerename', 'laneadd', 'lanemove', 'lanedelete', 'lanelook'] as const;
/** Shows the changes to the board's lanes in the Actions panel. */
function told<T>(story: T): T {
  if (story instanceof HTMLElement) for (const type of LANE_EVENTS) story.addEventListener(type, (e) => action(type)((e as CustomEvent).detail));
  return story;
}
type Loaded = { loaded: { templates: { id: string; doc: string }[] } };
const pipeline = (ctx: unknown) => (ctx as Loaded).loaded.templates.find((t) => t.id === 'pipeline')!.doc;

const meta = {
  title: 'Apps/Board',
  component: 'to-board-editor',
  ...appMeta(
    'board',
    list().map((t) => t.id),
  ),
  decorators: [(story) => told(story())],
} satisfies Meta<AppArgs>;
export default meta;

export const Editable = editable();
export const ReadOnly = readOnly();
export const Blank = blank('board');
export const Shared = shared('board');
export const Templates = templates('board');

/**
 * A sales pipeline: a card per deal, with its stages as the lanes. A card shows its title, company, value, close date
 * and owner's initials, chosen by the columns' types. A lane shows its count and the sum of its values. Drag a card
 * from anywhere on it, or double-click a lane's name to rename it.
 */
export const Pipeline: AppStory = {
  args: { template: 'pipeline' },
  render: (_args, ctx) => editorBox('board', pipeline(ctx), { ready: (m) => ((m.editor as unknown as ToBoardEditor).laneTone = toneOf) }),
};
/** The kinds of a pipeline's stages (`laneTone`): Won is won and Lost is lost. */
const toneOf = (name: string) => (name === 'Won' ? 'won' : name === 'Lost' ? 'lost' : null);

/**
 * The same pipeline as on a CRM's page. Cards can be moved but not edited (`carry-only`) and can be opened
 * (`pickable`: "docpick"). The lanes are the CRM's own records (`own-lanes`), so only the page renames, moves, adds
 * or deletes them, when it hears "lanerename" and the others. The page also sets the stages' kinds (`laneTone`) and
 * what a card shows (`cardFields`): the company, the value, the close date and the owner.
 */
const CARD_FIELDS: CardField[] = [{ column: 'Company', as: 'line' }, { column: 'Value' }, { column: 'Close' }, { column: 'Owner', as: 'text' }];
export const PipelineForAHost: AppStory = {
  argTypes: { template: { table: { disable: true } }, readOnly: { table: { disable: true } } },
  render: (_args, ctx) =>
    editorBox('board', pipeline(ctx), {
      ready: (m) => Object.assign(m.editor as unknown as ToBoardEditor, { carryOnly: true, pickable: true, ownLanes: true, cardFields: CARD_FIELDS, laneTone: toneOf }),
    }),
};

/**
 * The lanes' looks, from the document's head (`lane-looks:`, model.ts): Inbound is 11rem wide, Negotiating 24rem and
 * amber, Won green, and Lost collapsed to a strip that a tap opens. A double click or a tap on a lane's head shows
 * its handles, which make it narrower, wider or collapsed, and its color dots. Each change fires "lanelook" first and
 * is then written in the head. A page whose stages are its own records gives the looks with `laneLook(name)`, and
 * gets "lanelook" with `own-lanes`.
 *
 * The page sets a card's look (`cardLook`): here the deals that close within a month of the first are amber. The
 * story's play drags the Won lane left past Negotiating and Proposal, so it starts with a "lanemove" in the Actions
 * panel.
 */
const LOOKS = 'Inbound=11, Negotiating=24 amber, Won=green, Lost=collapsed gray';
const looked = (ctx: unknown): string => write(applyAll(parse(pipeline(ctx)), [{ op: 'head', key: 'lane-looks', value: LOOKS }]));
/** Colors the cards that close within 30 days of the first one, by the Close column's date. */
function soonest(view: BoardView): (card: Card) => { tone: string } | null {
  const close = view.cols.findIndex((c) => c.name === 'Close');
  const days = view.cards.map((c) => c.values[close]).filter((x): x is number => typeof x === 'number');
  const soon = Math.min(...days) + 30;
  return (card) => (typeof card.values[close] === 'number' && card.values[close] <= soon ? { tone: 'amber' } : null);
}
/** Waits, frame by frame, until `test` is true. Throws after `ms`. */
async function until(test: () => boolean, ms = 10_000): Promise<void> {
  const end = Date.now() + ms;
  while (!test()) {
    if (Date.now() > end) throw new Error('the story never settled');
    await new Promise(requestAnimationFrame);
  }
}
export const LaneLooks: AppStory = {
  argTypes: { template: { table: { disable: true } }, readOnly: { table: { disable: true } } },
  render: (_args, ctx) =>
    editorBox('board', looked(ctx), {
      ready: (m) => {
        const el = m.editor as unknown as ToBoardEditor;
        el.cardLook = soonest(boardOf(parse(looked(ctx))));
      },
    }),
  play: async ({ canvasElement }) => {
    await until(() => canvasElement.querySelectorAll('.board-lane .board-head').length >= 6 && !!canvasElement.querySelector('[data-ready]'));
    const el = canvasElement.querySelector<ToBoardEditor>('to-board-editor')!;
    await el.updateComplete;
    const lane = (name: string) => canvasElement.querySelector<HTMLElement>(`.board-lane[aria-label="${name}"]`)!;
    const head = lane('Won').querySelector<HTMLElement>('.board-head')!;
    const from = head.getBoundingClientRect();
    const to = lane('Proposal').getBoundingClientRect();
    const at = (type: string, x: number, y: number) =>
      head.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, button: 0, pointerType: 'mouse', clientX: x, clientY: y }));
    at('pointerdown', from.left + 8, from.top + 8);
    at('pointermove', to.left + 12, to.top + 12);
    await el.updateComplete;
    at('pointerup', to.left + 12, to.top + 12);
  },
};

/** A card as a table's row, with its row in the board's table as the id and each column's value under `c0`, `c1`… */
type CardRow = TableRow & Record<string, unknown>;

/**
 * The board's columns as those of a typed table (kit/ui/table.ts), all editable. The lane is a status, and the others
 * are money, a date, a checkbox or a person.
 */
function columnsOf(v: BoardView, currency?: string): TableColumn<CardRow>[] {
  return v.cols.map((c, i): TableColumn<CardRow> => {
    const base = { key: `c${i}`, label: c.name, editable: true };
    if (i === v.laneCol) return { ...base, type: 'enum', options: v.lanes.map((l) => ({ value: l.name })) };
    if (c.type === 'money') return { ...base, type: 'money', currency: c.currency || currency || 'USD' };
    if (c.type === 'date') return { ...base, type: 'date' };
    if (c.type === 'number' || c.type === 'percent') return { ...base, type: 'number' };
    if (c.type === 'check') return { ...base, type: 'boolean' };
    if (i !== v.titleCol && fieldAs(c) === 'person') return { ...base, type: 'person' };
    return { ...base, type: 'text' };
  });
}
/** The board's cards as the table's rows, lane by lane, with their computed values (`Card.values`) and dates as "2026-12-15". */
function rowsOf(v: BoardView): CardRow[] {
  return v.cards.map((card) => {
    const row: CardRow = { id: String(card.row) };
    card.values.forEach((x, i) => (row[`c${i}`] = v.cols[i].type === 'date' && typeof x === 'number' ? serialToIso(x) : x));
    return row;
  });
}
/** A value from the table as the cell's text: an amount as its number, a ticked box as "x", a date as the table gives it. */
const cellOf = (value: unknown): string => (value === true ? 'x' : value === false || value === null || value === undefined ? '' : String(value));

/**
 * Two views of one document that stay in step: the Board, and the same cards in the host's own typed table
 * (`<to-table>`). `boardOf(doc)` gives the table its columns (`cols`, with their types) and cards (`cards`, with
 * computed `values`), and `setCell(doc, row, col, words)` returns the operations for a changed cell, which move the
 * card when the cell is the lane's. The table's edits go to the board through `applyRemote`, and each "docchange"
 * from the board updates the table's rows.
 */
export const BoardAndTable: AppStory = {
  argTypes: { template: { table: { disable: true } }, readOnly: { table: { disable: true } } },
  render: (_args, ctx) => {
    let text = pipeline(ctx);
    let board: Mounted | null = null;
    const row = box('sb-row');
    const left = box();
    left.dataset.app = 'board';
    const table = document.createElement('to-table');
    const draw = () => {
      const doc = parse(text);
      const v = boardOf(doc);
      Object.assign(table, { columns: columnsOf(v, doc.head.currency), rows: rowsOf(v), label: 'Pipeline' });
    };
    draw();
    table.addEventListener('rowchange', (e) => {
      const { id, column, value } = (e as CustomEvent<RowChange<CardRow>>).detail;
      const ops: Op[] = setCell(parse(text), Number(id), Number(column.slice(1)), cellOf(value));
      action('rowchange')({ id, column, value, ops });
      if (!ops.length) return void e.preventDefault();
      text = write(applyAll(parse(text), ops));
      board?.applyRemote(ops);
      // Draw the table again from the current document, because a moved card is a row in another place.
      queueMicrotask(draw);
    });
    mount('board', text, left, (next) => {
      text = next;
      action('docchange')(next);
      draw();
    })
      .then((m) => {
        board = m;
        left.dataset.ready = '';
      })
      .catch((e) => console.error('mounting the board failed', e));
    const right = box();
    right.append(table);
    row.append(left, right);
    return row;
  },
};
