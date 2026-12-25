import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { action } from 'storybook/actions';
import { html } from 'lit';
import { Trash2, SquareArrowOutUpRight } from 'lucide';
import type { RecordOption, RowAction, RowChange, TableColumn } from '../../../src/editors.ts';
import '../../../src/kit/ui/table.ts';
import { many, members, pipeline, type Lead, type Member } from './members.ts';

type Loaded = { loaded: Awaited<ReturnType<typeof members>> };
interface TableArgs {
  selectable: boolean;
  addable: boolean;
  filterable: boolean;
  hideable: boolean;
  /** How the page answers an edit. */
  answer: 'keep' | 'refuse' | 'refuse later';
  /** How many rows: the template's, or the template's repeated. */
  count: number;
}

/**
 * <to-table>: a host's records as a typed table (docs/library.md, A typed table). Here it is the Spreadsheet's
 * membership template, with a person, text, a link, dates, money, a checkbox and a colored status. A click on a
 * heading sorts by it (with Shift, as an additional key), the arrow keys move between cells, and Enter or a double
 * click edits a cell in an editable column. The Actions panel shows the events. The page accepts an edit, refuses it
 * at once, or refuses it later as a server would (`wait`), and the cell's old value then returns. My and All in the
 * toolbar are the page's, in the `toolbar` slot.
 */
const meta = {
  title: 'Kit/Data/Table',
  component: 'to-table',
  args: { selectable: true, addable: true, filterable: true, hideable: true, answer: 'keep', count: 0 },
  argTypes: {
    answer: { control: 'inline-radio', options: ['keep', 'refuse', 'refuse later'], description: 'What the page answers a "rowchange" with' },
    count: { control: 'number', description: 'Rows: 0 for the roll as it is, or the roll repeated to this many' },
  },
  loaders: [async () => members()],
  render: (args, ctx) => {
    const { rows, columns, title } = (ctx as unknown as Loaded).loaded;
    const shown = args.count ? many(rows, args.count) : rows;
    const onChange = (e: CustomEvent<RowChange<Member>>) => {
      action('rowchange')({ ...e.detail, row: e.detail.row.id });
      if (args.answer === 'refuse') e.preventDefault();
      if (args.answer === 'refuse later') e.detail.wait(new Promise((_, no) => setTimeout(() => no(new Error('refused')), 600)));
    };
    return html`<to-table
      .rows=${shown}
      .columns=${columns}
      label=${title}
      ?selectable=${args.selectable}
      ?addable=${args.addable}
      ?filterable=${args.filterable}
      ?hideable=${args.hideable}
      @rowchange=${onChange}
      @rowpick=${(e: CustomEvent) => action('rowpick')(e.detail.id)}
      @cellpick=${(e: CustomEvent) => action('cellpick')(e.detail.id, e.detail.column)}
      @selection=${(e: CustomEvent) => action('selection')(e.detail.ids)}
      @rowadd=${action('rowadd')}
      @sortchange=${(e: CustomEvent) => action('sortchange')(e.detail.sort)}
      @columnschange=${(e: CustomEvent) => action('columnschange')(e.detail.hidden)}
    >
      <div slot="toolbar" class="to-seg" role="group" aria-label=${title}>
        <button type="button" class="to-btn" aria-pressed="true">My</button><button type="button" class="to-btn" aria-pressed="false">All</button>
      </div>
    </to-table>`;
  },
} satisfies Meta<TableArgs>;
export default meta;

export const Members: StoryObj<TableArgs> = {};
/** The page refuses each edit after a moment. The cell shows the new value, then the old one. */
export const Refused: StoryObj<TableArgs> = { args: { answer: 'refuse later' } };
/** 5,000 rows. Only the visible ones are drawn, so sorting, scrolling and filtering stay fast. */
export const FiveThousandRows: StoryObj<TableArgs> = { args: { count: 5000 } };
/** Without rows: the page's message, or else the kit's. */
export const Empty: StoryObj<TableArgs> = {
  args: { count: 0 },
  render: (args, ctx) => html`<to-table .rows=${[]} .columns=${(ctx as unknown as Loaded).loaded.columns} ?addable=${args.addable}></to-table>`,
};
/** At a phone's width the table scrolls sideways, with the checkboxes and the names fixed at the start. */
export const Narrow: StoryObj<TableArgs> = { decorators: [(story) => html`<div style="max-width: 22rem">${story()}</div>`] };

/**
 * A CRM's leads, from the Board's pipeline template. The deal's column is as wide as its longest value (`fit`). The
 * company is another record of the host's (`type: 'record'`): a link, edited with a picker that searches the host's
 * companies, whose id is in "rowchange". It wraps, and the row grows (`wrap`). The value is in whole dollars
 * (`decimals: 0`). A deal that is won or lost cannot be edited (`editable(row)`). Each row has a menu with Open, and
 * Delete in the danger color (`rowActions`), which fires "rowaction".
 */
export const Leads: StoryObj<TableArgs> = {
  loaders: [async () => ({ leads: await pipeline() })],
  render: (args, ctx) => {
    const { rows, companies, stages } = (ctx as unknown as { loaded: { leads: Awaited<ReturnType<typeof pipeline>> } }).loaded.leads;
    const open = (r: Lead) => r.stage !== 'Won' && r.stage !== 'Lost';
    const search = async (q: string, signal: AbortSignal): Promise<RecordOption[]> => {
      await new Promise((ok) => setTimeout(ok, 120));
      if (signal.aborted) return [];
      return companies.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));
    };
    const columns: TableColumn<Lead>[] = [
      { key: 'deal', label: 'Deal', type: 'text', fit: true, editable: open },
      { key: 'company', label: 'Company', type: 'record', search, wrap: true, width: 'minmax(8rem, 2fr)', editable: open },
      { key: 'stage', label: 'Stage', type: 'enum', options: stages, editable: open },
      { key: 'owner', label: 'Owner', type: 'person' },
      { key: 'value', label: 'Value', type: 'money', currency: 'USD', decimals: 0, editable: open },
      { key: 'close', label: 'Close', type: 'date', editable: open },
    ];
    const actions = (r: Lead): RowAction[] => [
      { id: 'open', label: `Open ${r.deal}`, icon: SquareArrowOutUpRight },
      { id: 'delete', label: 'Delete', icon: Trash2, danger: true },
    ];
    const onChange = (e: CustomEvent<RowChange<Lead>>) => {
      action('rowchange')({ ...e.detail, row: e.detail.row.id });
      if (args.answer === 'refuse') e.preventDefault();
      if (args.answer === 'refuse later') e.detail.wait(new Promise((_, no) => setTimeout(() => no(new Error('refused')), 600)));
    };
    return html`<to-table
      .rows=${rows}
      .columns=${columns}
      .rowActions=${actions}
      label="Leads"
      ?selectable=${args.selectable}
      ?filterable=${args.filterable}
      @rowchange=${onChange}
      @rowaction=${(e: CustomEvent) => action('rowaction')(e.detail.id, e.detail.action)}
      @rowpick=${(e: CustomEvent) => action('rowpick')(e.detail.id)}
      @cellpick=${(e: CustomEvent) => action('cellpick')(e.detail.id, e.detail.column)}
    ></to-table>`;
  },
};
/** The leads at a phone's width. The company wraps, the row grows, and the actions are fixed at the end. */
export const LeadsNarrow: StoryObj<TableArgs> = { ...Leads, decorators: [(story) => html`<div style="max-width: 22rem">${story()}</div>`] };
