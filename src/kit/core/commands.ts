/**
 * The command registry. Whatever a person can do from a bar, a menu, a context bar, the drawer or a key is declared
 * here once: an id, a label, an icon, keys, a scope, where it is drawn, when it is available, and what it does. A
 * command acts on its scope's context: the shell for 'kit', a <to-text> for 'text', an app's editor for that app's
 * id. The kit's commands are in keys.ts, the text's in text-commands.ts, the rows' in rows-commands.ts, and an app's
 * in its commands.ts (AppDef.commands).
 *
 * These use the registry:
 *
 * - the bars (bar.ts `cmdBar`, `cmdTool`, `cmdBtn`), the menus (`cmdMenu`, `drawnIn`), the context bars and the
 *   selection bubble (`contextOf`)
 * - the keys: each scope's element handles keydown with `runKey(e, its commands, its context)`, from the inside out,
 *   and an outer scope does not get a key that an inner one took
 * - the shortcuts dialog and the drawer's search (kit/ui/drawer.ts)
 * - docs/editing.md's tables and the skill's list of commands (scripts/commands.ts, `npm run commands`)
 * - the lints (test/commands.test.ts, test/browser/bar-rest.test.ts), which check that no key is bound twice in one
 *   chain of scopes, that bar commands can be reached from the keyboard, that labels are messages of en.ftl, and that
 *   a test runs each command
 * - a program (src/commands.ts, `tinylittleoffice/commands`): the tools for an assistant or an MCP server (`tools`),
 *   from what a command takes (`input`) and who may run it (`who`), and their documentation (`docsOf`). The site's
 *   commands have none of these fields
 *
 * A label is a message's id (src/i18n/en.ftl), or a function of the context if it depends on what is selected. Rows
 * of data (themes, colors, a new document of each app) have `data: true`: they are drawn and searchable, but left out
 * of the generated tables. Menus of the document's own data stay hand-built, such as the sheet's column types and
 * functions, the outline's line menu, and the calendar's date and time zone dialogs. Do not move them here.
 *
 * Keys are written "Mod+Alt+Shift+Key", with alternatives joined by " / ". Mod is ⌘ on Apple devices and Ctrl
 * elsewhere. The key is a capital letter, a digit, a sign (".", ",", "[", "=", "/") or a key's name (Enter, Escape,
 * Tab, Space, Delete, Backspace, ArrowUp…, Home, End, PageUp, PageDown, F2). keysText() writes them for a person. No
 * DOM, because the lints and scripts run under node.
 */
import type { IconNode } from 'lucide';
import { t } from './i18n.ts';

/** A command's text: a message's id, which t() translates when it is drawn, or a function of the context. */
export type Words<C, R = string> = string | ((c?: C) => R);
/** The text in this context, which is undefined when nothing is selected. */
export const say = <C, R extends string | undefined>(w: Words<C, R> | undefined, c?: C): R | string | undefined => (typeof w === 'string' ? t(w) : w?.(c));

/** A JSON Schema object for what a command takes or returns, read by an API, an assistant or a fuzz test. */
export type Schema = Record<string, unknown>;

/**
 * Where a command is drawn: the app's bar, a menu of it (`menu:align`), the context bar, the drawer's This document,
 * the document itself (a row's number, a task's options), or nowhere (only a key).
 */
export type Where = 'bar' | `menu:${string}` | 'context' | 'drawer' | 'in-doc' | 'keys-only';

// The context is the scope's own (the shell, a <to-text>, an editor), and each scope's file gives its type.
export interface Command<C = any> {
  /** The scope, a dot and a name: "write.title", "text.bold", "kit.undo". */
  id: string;
  /** The label: a message's id ('bar-bold'), or a function of the context ("Move slide up", "Pause"). */
  label: Words<C>;
  /** Other words people type for it in the drawer's search ("photo" for Picture), separated by commas. They are never shown. */
  words?: Words<C>;
  icon?: IconNode;
  /** A second line or a longer tooltip. Undefined when there is nothing to add. */
  hint?: Words<C, string | undefined>;
  /** The keys that run it, with alternatives joined by " / ". */
  keys?: string;
  /** 'kit', 'text', or an app's id. */
  scope: string;
  /**
   * The place in its scope where the key works: the canvas, a cell, the rail, the show, a card, an entry line.
   * Without it, the key works everywhere in the scope. Two commands of a scope can have the same key in different
   * places.
   */
  at?: string;
  where: Where[];
  /** Whether it is available: drawn, found by the drawer's search, and run by its keys. Without it, always. */
  when?: (c: C) => boolean;
  /** Drawn but dimmed. Its keys go on to the next handler. */
  disabled?: (c: C) => boolean;
  /** The state it shows: aria-pressed in a bar, a check in a menu. */
  pressed?: (c: C) => boolean;
  /** The context bar has a gap between commands of different groups. */
  group?: string;
  /** A further condition for the context bar only, such as lists only when whole blocks are selected. The bar shows the command either way. */
  context?: (c: C) => boolean;
  /** A menu, drawn as a <to-menu>. Its items are the commands with `where` `menu:<this>`. */
  menu?: string;
  /**
   * Puts a bar command (`where` 'bar') under the bar's More ▾ (bar.ts `cmdBar`): `true` at every width, 'phone' at a
   * phone's width. Leave it out for a command a newcomer needs, so it shows in the bar.
   * test/browser/bar-rest.test.ts limits a bar to eight controls, and six on a phone.
   */
  more?: true | 'phone';
  /** Text on the button in place of the icon ("S", "M", "L" for text sizes). */
  letter?: Words<C>;
  /** A color shown as a dot in place of the icon (a theme's, a pen's). */
  swatch?: (c?: C) => string;
  /** The heading that a menu item is under (Insert ▾'s "A new document", More ▾'s "Paragraph"). */
  heading?: Words<C>;
  /**
   * Available only when a page with the editor asks for it (tracked changes), and not on the site. docs/editing.md
   * lists it and says so. The skill's keys, which are for the site, leave it out.
   */
  host?: true;
  /** A row of data (a theme, a color, a new document of each app). It is drawn and searchable, but left out of the generated tables. */
  data?: boolean;
  /**
   * Only its keys can run it, because it does what the one pressed says (an arrow), acts on the caret where it was
   * pressed, or steps back as Escape does. The drawer's search leaves it out.
   */
  press?: true;
  /** Needs no selection. It is also shown in the drawer's This document, so that a phone can reach it while the bar is hidden for reading. */
  document?: boolean;
  /** The browser handles the key (Copy, Cut and Paste fire their own events). It is listed and drawn, but not taken from a keydown. */
  native?: boolean;
  /** Takes the focus when tapped (a button that opens a dialog). Other buttons leave the focus where it is, so that a phone's keyboard stays open. */
  takesFocus?: boolean;
  /** On touch, stays at the bar's inline end while the rest scrolls (Undo, Redo: bar.ts, responsive.css). */
  pinned?: boolean;
  /** Runs the command. A result of `false` means that it did not apply (Tab where no item can move), and the key goes on to the next handler. */
  does: (c: C, e?: Event) => unknown;
  /** What it takes when a program runs it: a JSON Schema object. */
  input?: Schema;
  /** What it returns to that program: a JSON Schema object. */
  output?: Schema;
  /** Who may run it from a program ("team", "assistant"). This is the only authorization check. Without it, no program may, only a page. */
  who?: readonly string[];
  /** It changes nothing, so a program need not log it. */
  reads?: true;
  /** One sentence on what it does, for a tool's description and the documentation. The label is used without it. */
  doc?: string;
}

/** Returns the command unchanged, and infers its context's type. */
export const command = <C>(c: Command<C>): Command<C> => c;
/** Makes a function that declares commands of one scope, whose ids omit the scope (`const cmd = commandsOf<W>('write')`). */
export const commandsOf =
  <C>(scope: string) =>
  (id: string, label: Words<C>, rest: Omit<Command<C>, 'id' | 'scope' | 'label'>): Command<C> => ({ id: `${scope}.${id}`, scope, label, ...rest });
/** A command's label in this context. */
export const labelOf = <C>(cmd: Command<C>, c?: C): string => say(cmd.label, c) as string;

const all = new Map<string, Command>();

/**
 * Adds commands to the registry. An app's are added when its editor loads, and the kit's and the text's with their
 * modules. A command with the same id is replaced.
 */
export function register(cmds: readonly Command[]): readonly Command[] {
  for (const c of cmds) all.set(c.id, c);
  return cmds;
}
/** The commands registered so far. */
export const registered = (): Command[] => [...all.values()];
/** The commands of one scope, in the order they were declared. */
export const inScope = (scope: string): Command[] => registered().filter((c) => c.scope === scope);

/* ---------- for a program ---------- */

/**
 * The tools that an assistant or an MCP server offers to `actor`: the commands with that actor in their `who`, with
 * MCP's field names. The description is the command's `doc`, or its label in English. The parameters are its `input`,
 * or an empty object.
 */
export const tools = (cmds: readonly Command[], actor: string): { name: string; description: string; inputSchema: Schema }[] =>
  cmds.filter((c) => c.who?.includes(actor)).map((c) => ({ name: c.id, description: c.doc ?? labelOf(c), inputSchema: c.input ?? { type: 'object' } }));

/** A schema for the documentation: a block of JSON, or "Nothing." */
const schemaText = (s: Schema | undefined): string[] => (s ? ['```json', JSON.stringify(s, null, 2), '```'] : ['Nothing.']);

/**
 * The documentation of these commands as Markdown: each one's id, what it does (`doc`, or its label), its scope, who
 * may run it, whether it only reads, and what it takes and returns.
 */
export function docsOf(cmds: readonly Command[]): string {
  const out = ['# Commands', ''];
  for (const c of cmds) {
    out.push(`## \`${c.id}\``, '', c.doc ?? labelOf(c), '');
    out.push(
      `- Scope: \`${c.scope}\``,
      `- Who: ${c.who?.length ? c.who.map((w) => `\`${w}\``).join(', ') : 'no program (a page’s alone)'}`,
      `- Reads: ${c.reads ? 'yes, and changes nothing' : 'no, it writes'}`,
      '',
    );
    out.push('Input:', '', ...schemaText(c.input), '', 'Output:', '', ...schemaText(c.output), '');
  }
  return out.join('\n');
}

/* ---------- running ---------- */

/** Whether a command is available and not disabled in this context. */
export const live = <C>(cmd: Command<C>, c: C): boolean => (cmd.when ? cmd.when(c) : true) && !cmd.disabled?.(c);

/** A hook for the tests that records which commands ran (test/browser/setup.ts). null in the page. */
export const trace: { ran: ((id: string) => void) | null } = { ran: null };

/** Runs a command in its context and returns its result. false means that it did not apply. */
export function run<C>(cmd: Command<C>, c: C, e?: Event): unknown {
  trace.ran?.(cmd.id);
  return cmd.does(c, e);
}

/* ---------- keys ---------- */

const MODS = ['Mod', 'Alt', 'Shift'] as const;
/** The signs by the physical key that types them (KeyboardEvent.code), whatever the layout or Alt makes of it. */
const SIGNS: Record<string, string> = { Period: '.', Comma: ',', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Equal: '=', Minus: '-', Semicolon: ';', Quote: "'", Backquote: '`' };
/** A sign typed with Shift, and the sign on the same key of a US keyboard, for an event without a `code`. */
const SHIFTED: Record<string, string> = { '>': '.', '<': ',', '?': '/', '|': '\\', '{': '[', '}': ']', '+': '=', _: '-', ':': ';', '"': "'", '~': '`' };
const NAMES: Record<string, string> = { ' ': 'Space', Esc: 'Escape', Del: 'Delete', Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight' };

/** Puts one key's spelling in order: "Shift+Mod+b" → "Mod+Shift+B". */
export function normalKey(one: string): string {
  const parts = one.trim().split('+');
  // A "+" key leaves an empty last part. No command uses it, but "Mod++" is read as Mod and "+".
  let key = parts.pop() || '+';
  const mods = new Set(parts.map((p) => (p === 'Ctrl' || p === 'Cmd' || p === 'Meta' ? 'Mod' : p)));
  key = NAMES[key] ?? key;
  if (key.length === 1) key = key.toUpperCase();
  return [...MODS.filter((m) => mods.has(m)), key].join('+');
}
/** The alternatives in a keys string, each in order. */
export const keyList = (keys: string | undefined): string[] => (keys ? keys.split(' / ').map(normalKey) : []);

/** The key pressed, in the registry's spelling: "Mod+Shift+K", "Alt+ArrowUp", "V", "Space". */
export function keyOf(e: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>): string {
  let key = e.key;
  if (/^[a-z]$/i.test(key)) key = key.toUpperCase();
  else if (/^Key[A-Z]$/.test(e.code ?? '')) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code ?? '')) key = e.code.slice(5);
  else if (SIGNS[e.code]) key = SIGNS[e.code];
  else if (e.shiftKey && SHIFTED[key]) key = SHIFTED[key];
  else key = NAMES[key] ?? key;
  const mods = [e.metaKey || e.ctrlKey ? 'Mod' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : ''].filter(Boolean);
  return [...mods, key].join('+');
}
/** Whether a pressed key is one of a command's. */
const pressedIs = (cmd: Command, key: string): boolean => keyList(cmd.keys).includes(key);

/**
 * Whether a key starts typing in a selected shape: a character other than a space, [ or ] (which rotate a shape), a
 * dead key or an input method's key, without Ctrl, ⌘ or Alt.
 */
export const typesOn = (e: KeyboardEvent): boolean => !e.ctrlKey && !e.metaKey && !e.altKey && /^([^\s[\]]|Dead|Process)$/u.test(e.key);

/**
 * Runs the first available command in `cmds` that has this key. It prevents the event's default, which tells outer
 * scopes to skip it. It ignores a key during IME composition, one that an inner scope took, and one that the browser
 * handles (`native`). Returns whether a command took it.
 */
export function runKey<C>(e: KeyboardEvent, cmds: readonly Command<C>[], c: C): boolean {
  if (e.defaultPrevented || e.isComposing || ['Meta', 'Control', 'Alt', 'Shift'].includes(e.key)) return false;
  const key = keyOf(e);
  for (const cmd of cmds) {
    if (cmd.native || !pressedIs(cmd, key) || !live(cmd, c)) continue;
    if (run(cmd, c, e) === false) continue;
    e.preventDefault();
    return true;
  }
  return false;
}

/* ---------- spelling ---------- */

const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const ARROWS: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };

/**
 * Keys as a person reads them on this device, or on a Mac with `mac`: "⌘⇧K" on a Mac, "Ctrl+Shift+K" elsewhere, with
 * arrow symbols and alternatives joined by " / ".
 */
export function keysText(keys: string, mac = MAC): string {
  return keys
    .split(' / ')
    .map((one) => {
      const parts = normalKey(one).split('+');
      const key = ARROWS[parts[parts.length - 1]] ?? parts[parts.length - 1];
      const mods = parts.slice(0, -1);
      if (mac) return mods.map((m) => ({ Mod: '⌘', Alt: '⌥', Shift: '⇧' })[m]).join('') + key;
      return [...mods.map((m) => (m === 'Mod' ? 'Ctrl' : m)), key].join('+');
    })
    .join(' / ');
}

/** Keys for aria-keyshortcuts, which separates alternatives by spaces ("Control+Shift+S Meta+Shift+S"). Mod is Meta on a Mac and Control elsewhere. */
export function ariaKeys(keys: string, mac = MAC): string {
  const ARIA: Record<string, string> = { Mod: mac ? 'Meta' : 'Control', Alt: 'Alt', Shift: 'Shift' };
  return keyList(keys)
    .map((one) => {
      const parts = one.split('+');
      const key = parts.pop()!;
      return [...parts.map((m) => ARIA[m]), key].join('+');
    })
    .join(' ');
}

/**
 * Whether keys are shown beside commands. They always are with a mouse. On touch they are shown only after a key with
 * Ctrl, ⌘ or Alt was pressed, which a phone's on-screen keyboard cannot do. The keys are in the control's
 * aria-keyshortcuts either way, and not in its name.
 */
export const keyboard = { seen: false };
export const chords = (): boolean => keyboard.seen || !coarse();

/* ---------- drawing (plain objects: bar.ts, menu.ts and context.ts draw them) ---------- */

/** A command as a menu item (menu.ts MenuItem) or a context bar item (context.ts ContextItem) in its context. */
export interface Drawn {
  /** The command's id. */
  id: string;
  label: string;
  /** A menu item's heading. */
  group?: string;
  swatch?: string;
  /** Text in place of the icon (context.ts ContextItem.text). */
  text?: string;
  icon?: IconNode;
  hint?: string;
  keys?: string;
  disabled?: boolean;
  pressed?: boolean;
  checked?: boolean;
  /** The items of a submenu (menu.ts MenuItem `items`). */
  items?: Drawn[];
  does(): void;
}
/** A command as an item of a menu or a context bar in this context. With null it is drawn disabled. A menu command's items are looked up in `all`. */
export function drawn<C>(cmd: Command<C>, c: C | null | undefined, all: readonly Command<C>[] = []): Drawn {
  const has = c !== null && c !== undefined;
  const pressed = has && cmd.pressed ? cmd.pressed(c) : undefined;
  return {
    id: cmd.id,
    label: labelOf(cmd, has ? c : undefined),
    icon: cmd.icon,
    hint: say(cmd.hint, has ? c : undefined),
    ...(cmd.heading ? { group: say(cmd.heading, has ? c : undefined) } : {}),
    ...(cmd.swatch ? { swatch: cmd.swatch(has ? c : undefined) } : {}),
    ...(cmd.letter ? { text: say(cmd.letter, has ? c : undefined) } : {}),
    keys: cmd.keys,
    disabled: !has || !!cmd.disabled?.(c),
    ...(cmd.pressed ? { pressed: !!pressed, checked: !!pressed } : {}),
    ...(cmd.menu ? { items: drawnIn(all, `menu:${cmd.menu}`, c) } : {}),
    does: () => void (has && run(cmd, c)),
  };
}
/** The available commands drawn at `where`, as menu items. 'more' means the bar's commands under More ▾. */
export const drawnIn = <C>(cmds: readonly Command<C>[], where: Where | 'more', c: C | null | undefined): Drawn[] =>
  cmds
    .filter(
      (cmd) =>
        (where === 'more' ? cmd.where.includes('bar') && inMore(cmd) : cmd.where.includes(where)) &&
        (c === null || c === undefined || ((!cmd.when || cmd.when(c)) && (where !== 'context' || !cmd.context || cmd.context(c)))),
    )
    .map((cmd) => drawn(cmd, c, cmds));
/** The same as the entries of a context bar (context.ts), with a gap, "|", between groups. */
export function contextOf<C>(cmds: readonly Command<C>[], c: C): (Drawn | '|')[] {
  const sep = '|' as const;
  const out: (Drawn | '|')[] = [];
  let group: string | undefined;
  for (const cmd of cmds) {
    if (!cmd.where.includes('context') || (cmd.when && !cmd.when(c)) || (cmd.context && !cmd.context(c))) continue;
    if (out.length && cmd.group !== group) out.push(sep);
    group = cmd.group;
    out.push(drawn(cmd, c));
  }
  return out;
}

/**
 * Whether the pointer is a finger (a phone, a tablet). The context bar is then a row of the bottom bar, and the bar
 * shows only while the document has the focus.
 */
export const coarse = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
/** A phone's width. responsive.css has the same number: keep them equal. */
export const PHONE = '(max-width: 760px)';
export const phone = (): boolean => typeof matchMedia !== 'undefined' && matchMedia(PHONE).matches;
/** Whether a bar command is under More ▾ at this width. */
export const inMore = (cmd: Command): boolean => cmd.more === true || (cmd.more === 'phone' && phone());
