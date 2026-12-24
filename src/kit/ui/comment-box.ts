/**
 * <to-comment-box>: a text field for a new comment or a reply, with Comment (or Reply), Ask when the host has an
 * assistant (`ask`), and Cancel. The margin uses it (kit/ui/comments.ts).
 *
 * - "@" at the start or after a space offers `people` under the field, the assistant first. Up and Down move, Enter
 *   or Tab inserts the name, and Escape closes the list. The name is kept as text, and the ids of those named are
 *   sent as `mentions`.
 * - It is a plain textarea, not <to-text>, because a comment is plain text. `data-comment-box` stops the editor's
 *   bubble from offering Comment inside it.
 * - Sending fires "comment-box-send" (bubbling), `{ text, ask, mentions }`. The margin calls `clear` once the host
 *   has accepted it, so refused text stays. Mod+Enter sends. Escape fires "comment-box-cancel".
 */
import { LitElement, html, nothing } from 'lit';
import { t } from '../core/i18n.ts';
import { keysText } from '../core/commands.ts';
import type { Person } from './review-panel.ts';

/** What a box sends: the text, whether it asks the assistant, and the ids of the people named. */
export interface BoxSend {
  text: string;
  ask: boolean;
  mentions: string[];
}

/** The "@word" just before the caret: where its "@" is, and the letters after it. Null if there is none. */
function trigger(before: string): { at: number; q: string } | null {
  const m = /(?:^|[\s(“"'])@([\p{L}\p{N}.'’-]*)$/u.exec(before);
  return m ? { at: before.length - m[1].length - 1, q: m[1] } : null;
}

let boxes = 0;

export class ToCommentBox extends LitElement {
  static properties = {
    people: { attribute: false },
    ask: { attribute: false },
    label: {},
    send: {},
    cancelable: { type: Boolean },
    busy: { type: Boolean },
    offered: { state: true },
    chosen: { state: true },
  };
  /** The people "@" offers. */
  declare people: Person[];
  /** The assistant that a comment may ask, or null. */
  declare ask: Person | null;
  /** The field's name: "Comment" or "Reply". */
  declare label: string;
  /** The send button's words. */
  declare send: string;
  declare cancelable: boolean;
  /** A comment is being sent, so the buttons are disabled. */
  declare busy: boolean;
  declare offered: Person[];
  declare chosen: number;
  private readonly key = `to-box-${++boxes}`;

  constructor() {
    super();
    this.people = [];
    this.ask = null;
    this.label = '';
    this.send = '';
    this.cancelable = false;
    this.busy = false;
    this.offered = [];
    this.chosen = 0;
  }
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    this.setAttribute('data-comment-box', '');
  }

  get field(): HTMLTextAreaElement | null {
    return this.querySelector('textarea');
  }
  get value(): string {
    return this.field?.value ?? '';
  }
  /** Empties the box once the host has the comment. */
  clear() {
    if (this.field) this.field.value = '';
    this.offered = [];
  }
  async focusField() {
    await this.updateComplete;
    this.field?.focus();
  }

  /** Everyone "@" may name, the assistant first. */
  private get named(): Person[] {
    return [...(this.ask ? [this.ask] : []), ...this.people.filter((p) => p.id !== this.ask?.id)];
  }
  /** The people with a word of their name or id that begins with `q`. */
  private offer(q: string): Person[] {
    const starts = (p: Person) => [p.name, p.id].some((s) => s.split(/[\s@.]+/).some((w) => w.toLowerCase().startsWith(q.toLowerCase())));
    return this.named.filter((p) => !q || starts(p)).slice(0, 8);
  }
  private onInput = () => {
    const field = this.field!;
    const found = field.selectionStart === field.selectionEnd ? trigger(field.value.slice(0, field.selectionStart)) : null;
    this.offered = found ? this.offer(found.q) : [];
    this.chosen = 0;
  };
  /** Replaces the "@word" before the caret with the person's name. */
  private pick(p: Person) {
    const field = this.field!;
    const caret = field.selectionStart;
    const found = trigger(field.value.slice(0, caret));
    if (!found) return;
    field.setRangeText(`@${p.name} `, found.at, caret, 'end');
    this.offered = [];
    field.focus();
  }
  private onKey = (e: KeyboardEvent) => {
    if (e.isComposing) return;
    if (this.offered.length) {
      const n = this.offered.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.chosen = (this.chosen + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        this.pick(this.offered[this.chosen]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.offered = [];
        return;
      }
    }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      this.submit(false);
    } else if (e.key === 'Escape' && this.cancelable) {
      e.preventDefault();
      e.stopPropagation();
      this.dispatchEvent(new CustomEvent('comment-box-cancel', { bubbles: true }));
    }
  };
  /** The ids of the people named in the text with "@". */
  private mentionsIn(text: string): string[] {
    const low = text.toLowerCase();
    return this.named.filter((p) => low.includes(`@${p.name.toLowerCase()}`)).map((p) => p.id);
  }
  private submit(ask: boolean) {
    const text = this.value.trim();
    if (!text || this.busy) return;
    const mentions = this.mentionsIn(text);
    const asks = ask || (!!this.ask && mentions.includes(this.ask.id));
    this.dispatchEvent(new CustomEvent<BoxSend>('comment-box-send', { detail: { text, ask: asks, mentions }, bubbles: true }));
  }
  private onSubmit = (e: SubmitEvent) => {
    e.preventDefault();
    this.submit((e.submitter as HTMLElement | null)?.dataset.ask !== undefined);
  };

  render() {
    const list = `${this.key}-people`;
    const open = this.offered.length > 0;
    const label = this.label || t('common-comment');
    return html`<form class="to-comment-box" @submit=${this.onSubmit}>
      <textarea
        class="to-comment-field"
        rows="3"
        aria-label=${label}
        placeholder=${t('comments-write', { what: label })}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded=${open ? 'true' : 'false'}
        aria-controls=${list}
        aria-activedescendant=${open ? `${list}-${this.chosen}` : nothing}
        @input=${this.onInput}
        @keydown=${this.onKey}
        @blur=${() => setTimeout(() => !this.contains(document.activeElement) && (this.offered = []), 150)}
      ></textarea>
      ${
        open
          ? html`<ul class="to-comment-people" id=${list} role="listbox" aria-label=${t('comments-people')}>
              ${this.offered.map(
                (p, i) =>
                  html`<li id=${`${list}-${i}`} role="option" class="to-comment-person" aria-selected=${i === this.chosen ? 'true' : 'false'} data-id=${p.id} @mousedown=${(e: Event) => (e.preventDefault(), this.pick(p))}>
                    <span>@${p.name}</span>${p.id !== p.name ? html`<span class="to-hint">${p.id === this.ask?.id ? t('comments-ask', { name: p.name }) : p.id}</span>` : nothing}
                  </li>`,
              )}
            </ul>`
          : nothing
      }
      <div class="to-comment-acts">
        <button type="submit" class="to-btn primary to-comment-send" ?disabled=${this.busy} title=${keysText('Mod+Enter')}>${this.send || t('common-comment')}</button>
        ${this.ask ? html`<button type="submit" class="to-btn to-comment-ask" data-ask ?disabled=${this.busy}>${t('comments-ask', { name: this.ask.name })}</button>` : nothing}
        ${this.cancelable ? html`<button type="button" class="to-btn to-comment-cancel" @click=${() => this.dispatchEvent(new CustomEvent('comment-box-cancel', { bubbles: true }))}>${t('common-cancel')}</button>` : nothing}
      </div>
    </form>`;
  }
}
if (!customElements.get('to-comment-box')) customElements.define('to-comment-box', ToCommentBox);

declare global {
  interface HTMLElementTagNameMap {
    'to-comment-box': ToCommentBox;
  }
}
