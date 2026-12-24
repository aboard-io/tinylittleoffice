/**
 * Picks a record from the host's own search, for a table's record cell (kit/ui/table.ts) and a record field
 * (kit/ui/field.ts). The host draws the text field (`role=combobox`). This controller calls `search(q, signal)` and
 * draws the results in a popover under the field.
 *
 *   private pick = new RecordPicking(this);
 *   this.pick.begin(col.search);      // on opening: searches for ''
 *   this.pick.type(field.value);      // on input: searches a moment after the last key
 *   this.pick.move(1);                // Down (-1 for Up)
 *   const chosen = this.pick.held;    // on Enter: the current record
 *   this.pick.end();                  // on closing
 *   render: html`<input role="combobox" aria-activedescendant=${this.pick.active(uid)} …/>${this.pick.list(uid, label, choose)}`
 *   updated(): this.pick.place(field);
 *
 * The host handles Enter, Tab, Escape and leaving the field, and what a choice does.
 */
import { html, nothing, type ReactiveController, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { t } from '../core/i18n.ts';
import { hoverFocus, place } from './menu.ts';
import type { RecordOption, RecordSearch } from './table-model.ts';

/** An open picker: the words typed, the search's answer, and the current record's index (-1 for none). */
export interface Picking {
  q: string;
  options: RecordOption[];
  status: 'loading' | 'done' | 'error';
  at: number;
}

/** How long after the last key to search, in ms. */
const ASK_MS = 150;

export class RecordPicking implements ReactiveController {
  /** The state while the picker is open, or null. */
  state: Picking | null = null;
  private search: RecordSearch | undefined;
  private asking: AbortController | null = null;
  private timer = 0;

  constructor(private host: ReactiveControllerHost & HTMLElement) {
    host.addController(this);
  }
  hostDisconnected() {
    this.end();
  }

  /** The current record, once the search has answered, or null. */
  get held(): RecordOption | null {
    const p = this.state;
    return p && p.status === 'done' ? (p.options[p.at] ?? null) : null;
  }
  /** The current option's id for the field's `aria-activedescendant`, or nothing. */
  active(uid: string): string | typeof nothing {
    const p = this.state;
    return p && p.at >= 0 ? `${uid}-o${p.at}` : nothing;
  }

  /** Opens the picker and searches for ''. */
  begin(search: RecordSearch | undefined) {
    this.search = search;
    this.set({ q: '', options: [], status: 'loading', at: -1 });
    this.ask('', 0);
  }
  /** Searches for the words typed, a moment after the last key. */
  type(q: string) {
    if (!this.state) return;
    this.set({ ...this.state, q, status: 'loading', at: -1 });
    this.ask(q.trim(), ASK_MS);
  }
  /** Moves to the next (1) or previous (-1) record, wrapping around the ends. */
  move(by: number) {
    const p = this.state;
    if (!p || !p.options.length) return;
    const k = p.options.length;
    this.set({ ...p, at: p.at < 0 ? (by > 0 ? 0 : k - 1) : (p.at + by + k) % k });
  }
  /** Closes the picker and drops any search in progress. */
  end() {
    this.stop();
    if (this.state) this.set(null);
    this.pop?.hidePopover?.();
  }
  /** Shows the popover under `anchor`, at least as wide as it. Call this from the host's `updated()`. */
  place(anchor: HTMLElement | null) {
    const pop = this.pop;
    if (!pop || !this.state || !anchor) return;
    if (!pop.matches(':popover-open')) pop.showPopover();
    pop.style.setProperty('--to-rp-w', `${anchor.offsetWidth}px`);
    place(pop, anchor);
  }

  private get pop(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>('.to-rp-pop');
  }
  private set(state: Picking | null) {
    this.state = state;
    this.host.requestUpdate();
  }
  private ask(q: string, wait: number) {
    this.stop();
    if (!this.search) {
      this.set({ q, options: [], status: 'done', at: -1 });
      return;
    }
    const asking = new AbortController();
    this.asking = asking;
    const search = this.search;
    const go = async () => {
      try {
        const options = await search(q, asking.signal);
        if (asking.signal.aborted || !this.state) return;
        this.set({ q, options, status: 'done', at: options.length ? 0 : -1 });
      } catch {
        if (asking.signal.aborted || !this.state) return;
        this.set({ q, options: [], status: 'error', at: -1 });
      }
    };
    if (wait) this.timer = window.setTimeout(() => void go(), wait);
    else void go();
  }
  private stop() {
    clearTimeout(this.timer);
    this.asking?.abort();
    this.asking = null;
  }

  /** The popover: the records as options, and the search's status. `choose` is called with the one clicked. */
  list(uid: string, label: string, choose: (option: RecordOption) => void): TemplateResult {
    const p = this.state ?? { q: '', options: [], status: 'loading' as const, at: -1 };
    const said =
      p.status === 'loading'
        ? t('search-searching')
        : p.status === 'error'
          ? t('search-failed')
          : p.options.length
            ? t('search-n-found', { n: p.options.length })
            : p.q
              ? t('search-nothing-found', { q: p.q })
              : t('table-no-records');
    const keep = (e: Event) => e.preventDefault();
    return html`<div class="to-rp-pop" popover="manual">
      <div class="to-sb-list" id="${uid}-pick" role="listbox" aria-label=${label}>
        ${p.options.map(
          (o, i) => html`<div id="${uid}-o${i}" role="option" class="to-sb-hit" aria-selected=${String(i === p.at)} @pointerdown=${keep} @pointermove=${hoverFocus} @click=${() => choose(o)}>
            <span class="to-sb-words"><span>${o.label}</span>${o.detail ? html`<small>${o.detail}</small>` : nothing}</span>
          </div>`,
        )}
      </div>
      <p class="to-sb-said ${p.status === 'done' && p.options.length ? 'to-sb-quiet' : ''}" role="status">${said}</p>
    </div>`;
  }
}
