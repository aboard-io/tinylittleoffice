/**
 * <to-bar>: an app's toolbar. It is one row that scrolls sideways, with a fade at an edge that hides more
 * (data-fade-start, data-fade-end). Left and Right move between its buttons, and Home and End go to its ends.
 *
 * cmdBar draws the registry's commands (kit/core/commands.ts), with those marked `more` under More. cmdTool, cmdBtn
 * and cmdMenu draw one command, tool() and btn() a plain button, and dateNav() the back, forward and Today group.
 */
import { html, nothing, type TemplateResult } from 'lit';
import { ChevronLeft, ChevronRight, Ellipsis } from 'lucide';
import { icon, type IconNode } from '../draw/icons.ts';
import { t } from '../core/i18n.ts';
import { ariaKeys, chords, drawnIn, inMore, keysText, labelOf, run, say, type Command } from '../core/commands.ts';

/** Fired by a bar when it is added to the page, so the chrome can make a hidden bar inert (kit/ui/chrome.ts). */
export const BAR_HERE = 'to-bar-here';

export class ToBar extends HTMLElement {
  private watch: ResizeObserver | null = null;
  private soon = 0;
  connectedCallback() {
    this.setAttribute('role', 'toolbar');
    this.addEventListener('keydown', this.walk);
    this.addEventListener('scroll', this.fade, { passive: true });
    // Sets the fades in the frame the width changes. A frame later, the bar would show cut words before they fade.
    this.watch = new ResizeObserver(() => this.fade());
    this.watch.observe(this);
    new MutationObserver(() => this.fadeSoon()).observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'class'] });
    this.fadeSoon();
    this.dispatchEvent(new Event(BAR_HERE, { bubbles: true }));
  }
  disconnectedCallback() {
    this.removeEventListener('keydown', this.walk);
    this.removeEventListener('scroll', this.fade);
    this.watch?.disconnect();
    this.watch = null;
  }
  private fadeSoon() {
    if (this.soon) return;
    this.soon = requestAnimationFrame(() => {
      this.soon = 0;
      this.fade();
    });
  }
  /** The enabled buttons and menus that Left and Right move between, in order. Buttons inside an open menu are left out. */
  private stops(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>('button')].filter((b) => !b.closest('[popover], dialog') && !(b as HTMLButtonElement).disabled && b.offsetParent !== null);
  }
  /** Left and Right wrap around the ends. A key pressed in an open menu, a field or a text box is left to it. */
  private walk = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const at = e.target as HTMLElement;
    if (at.tagName !== 'BUTTON' || at.closest('[popover], dialog')) return;
    const stops = this.stops();
    const i = stops.indexOf(at);
    if (i < 0) return;
    const to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? stops.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    stops[(to + stops.length) % stops.length].focus();
  };
  /** Marks which edges hide more. Under 360px there is room for only one pinned button, Undo. */
  fade = () => {
    const more = this.scrollWidth - this.clientWidth - this.scrollLeft;
    this.toggleAttribute('data-narrow', this.clientWidth < 360);
    this.toggleAttribute('data-fade-start', this.scrollLeft > 1);
    this.toggleAttribute('data-fade-end', more > 1);
  };
}
customElements.define('to-bar', ToBar);

export interface BtnOpts {
  /** The button's name: btn() shows it, and tool() uses it as the tooltip and accessible name. */
  label: string;
  icon?: IconNode;
  does?: (e: Event) => void;
  /** If set, the button is a toggle and has aria-pressed. */
  pressed?: boolean;
  disabled?: boolean;
  cls?: string;
  /** The keys to show in the tooltip. "Mod+B" is written as the device writes it. */
  keys?: string;
  /** The button does not take the focus, so an editor keeps its selection and a phone keeps its keyboard. */
  keep?: boolean;
  /** A longer tooltip than the label ("Use the grid as the drawing's background"). */
  hint?: string;
  /** On touch, keeps the button at the end of the bar, outside the part that scrolls (Undo, Redo). */
  pinned?: boolean;
  /** The icon's size in px: 20 in a bar, 24 in a header. */
  size?: number;
}

// This handles mousedown because WebKit fires no click for a tap whose pointerdown was cancelled. Cancelling the
// compatibility mousedown keeps the focus and still lets the click through.
const keepFocus = (e: Event) => e.preventDefault();

// The tooltip shows the keys only where there is a keyboard (commands.ts chords). aria-keyshortcuts always has them.
const tip = (o: BtnOpts) => (o.keys && chords() ? `${o.hint ?? o.label} (${keysText(o.keys)})` : (o.hint ?? o.label));
const cls = (o: BtnOpts) => `${o.cls ?? ''}${o.pinned ? ' to-pin' : ''}`;

/**
 * The keys at the end of a menu row, where there is a keyboard (commands.ts chords). They are hidden from a screen
 * reader, which reads aria-keyshortcuts, so they are not part of the row's name.
 */
export const keysKbd = (keys: string | undefined): TemplateResult | typeof nothing => (keys && chords() ? html`<kbd class="to-menu-keys" aria-hidden="true">${keysText(keys)}</kbd>` : nothing);
/** The keys for aria-keyshortcuts, or no attribute. */
export const keysAria = (keys: string | undefined): string | typeof nothing => (keys ? ariaKeys(keys) : nothing);

/** The class of a command's button or menu item, such as `cmd-write-look`. */
export const cmdClass = (id: string): string => `cmd-${id.replace(/\./g, '-')}`;

/** A button that shows its label, after an icon if it has one. Use two words at most, and `hint` for the rest. */
export const btn = (o: BtnOpts): TemplateResult =>
  html`<button type="button" class="to-btn ${cls(o)}" ?disabled=${o.disabled} aria-pressed=${o.pressed === undefined ? nothing : String(o.pressed)} aria-keyshortcuts=${o.keys ? ariaKeys(o.keys) : nothing} title=${(o.keys && chords()) || o.hint ? tip(o) : nothing} @mousedown=${o.keep ? keepFocus : nothing} @click=${o.does}>${o.icon ? icon(o.icon, o.size) : nothing}<span>${o.label}</span></button>`;

/** An icon button. Its label is the tooltip and the accessible name. */
export const tool = (o: BtnOpts): TemplateResult =>
  html`<button type="button" class="to-btn to-tool ${cls(o)}" ?disabled=${o.disabled} aria-pressed=${o.pressed === undefined ? nothing : String(o.pressed)} aria-keyshortcuts=${o.keys ? ariaKeys(o.keys) : nothing} aria-label=${o.label} title=${tip(o)} @mousedown=${o.keep ? keepFocus : nothing} @click=${o.does}>${o.icon ? icon(o.icon, o.size) : nothing}</button>`;

/**
 * A command as an icon button. It is disabled when the command is, or without a context, and is not drawn when the
 * command's `when` is false. `over` changes any option. If `over` has `disabled`, the button is drawn even when
 * `when` is false, so a bar can keep its buttons in place.
 */
export const cmdTool = <C>(cmd: Command<C>, c: C | null | undefined, over: Partial<BtnOpts> = {}): TemplateResult | typeof nothing => drawCmd(tool, cmd, c, over);
/** A command as a button with its label, for one that an icon would not explain (Connect, Preview). */
export const cmdBtn = <C>(cmd: Command<C>, c: C | null | undefined, over: Partial<BtnOpts> = {}): TemplateResult | typeof nothing => drawCmd(btn, cmd, c, over);
function drawCmd<C>(draw: (o: BtnOpts) => TemplateResult, cmd: Command<C>, c: C | null | undefined, over: Partial<BtnOpts>): TemplateResult | typeof nothing {
  const has = c !== null && c !== undefined;
  if (has && cmd.when && !cmd.when(c) && over.disabled === undefined) return nothing;
  return draw({
    label: labelOf(cmd, has ? c : undefined),
    icon: cmd.icon,
    keys: cmd.keys,
    hint: say(cmd.hint, has ? c : undefined),
    keep: !cmd.takesFocus,
    pinned: cmd.pinned,
    pressed: cmd.pressed ? has && cmd.pressed(c) : undefined,
    disabled: !has || !!cmd.disabled?.(c),
    does: (e) => void (has && run(cmd, c, e)),
    ...over,
    cls: `${over.cls ?? ''} ${cmdClass(cmd.id)}`.trim(),
  });
}
/** A command with a `menu`, as a <to-menu>. Its items are the commands in `all` drawn in `menu:<name>`. Nothing is drawn when the command's `when` is false. */
export const cmdMenu = <C>(
  cmd: Command<C>,
  c: C,
  all: readonly Command<C>[],
  cls = '',
  opts: { caret?: boolean; words?: boolean; icon?: IconNode; keep?: boolean } = {},
): TemplateResult | typeof nothing =>
  c !== null && c !== undefined && cmd.when && !cmd.when(c)
    ? nothing
    : html`<to-menu class="${cls} ${cmdClass(cmd.id)}" ?icon-only=${!opts.words} ?caret=${!!opts.caret} ?keep=${!!opts.keep} .label=${labelOf(cmd, c)} .icon=${opts.icon ?? cmd.icon ?? null} .items=${drawnIn(all, `menu:${cmd.menu}`, c)}></to-menu>`;

/**
 * An app's bar, without Undo and Redo. Each part is a list of commands and their context. A null context disables
 * them and leaves them out of More. Commands with `more` go under More, grouped by `heading`.
 * - `over` replaces how a command is drawn, by id.
 * - `now` is the id of a command under More to show in the bar for now, such as the active tool. More leaves the
 *   focus in the editor if any command under it acts on the selection (no `takesFocus`).
 */
export function cmdBar(parts: readonly (readonly [cmds: readonly Command[], c: unknown])[], over: Record<string, () => unknown> = {}, now = ''): TemplateResult {
  const rest = parts.flatMap(([cmds, c]) =>
    cmds
      .filter((cmd) => cmd.where.includes('bar') && (!inMore(cmd) || cmd.id === now))
      .map((cmd) => {
        if (over[cmd.id]) return over[cmd.id]();
        if (cmd.menu === 'insert') return html`<to-insert .items=${drawnIn(cmds, 'menu:insert', c)}></to-insert>`;
        return cmd.menu ? cmdMenu(cmd, c, cmds) : (cmd.icon ? cmdTool : cmdBtn)(cmd, c);
      }),
  );
  const items = parts.flatMap(([cmds, c]) => (c ? drawnIn(cmds, 'more', c) : []));
  const heads = [...new Set(items.map((i) => i.group))];
  const keep = parts.some(([cmds]) => cmds.some((cmd) => cmd.where.includes('bar') && inMore(cmd) && !cmd.takesFocus));
  return html`${rest}${
    items.length
      ? html`<to-menu class="to-more to-pin" icon-only ?keep=${keep} .label=${t('common-more')} .icon=${Ellipsis} .items=${heads.flatMap((h) => items.filter((i) => i.group === h))}></to-menu>`
      : nothing
  }`;
}

export interface DateNavOpts {
  /** The dates shown: "March 2027". */
  label: string;
  /** The arrows' names: "Previous month", "A week earlier". */
  prev: string;
  next: string;
  onPrev: () => void;
  onNext: () => void;
  /** Leave it out to draw no Today button. */
  onToday?: () => void;
}

/** The date controls of a bar: back, the dates shown, forward, and Today. */
export const dateNav = (o: DateNavOpts): TemplateResult =>
  html`<span class="to-datenav" role="group" aria-label=${o.label}>${tool({ label: o.prev, icon: ChevronLeft, does: o.onPrev })}<span class="to-datenav-label" aria-live="polite">${o.label}</span>${tool({ label: o.next, icon: ChevronRight, does: o.onNext })}${o.onToday ? btn({ label: t('common-today'), cls: 'to-datenav-today', does: o.onToday }) : nothing}</span>`;

const SENTENCES = new Intl.Segmenter(undefined, { granularity: 'sentence' });
/** The hint under a bar. A sentence that does not fit is hidden whole (kit.css `.to-hint-line`). */
export const hintLine = (text: string, cls: string): TemplateResult =>
  html`<p class="to-hint to-hint-line ${cls}" aria-live="polite">${[...SENTENCES.segment(text)].map((s) => html`<span>${s.segment}</span>`)}</p>`;
