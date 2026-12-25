/**
 * TLO, the document format: Markdown with a few additions. This file reads and writes it. A link holds this text
 * compressed, and a .tlo file is this text. docs/tlo.md teaches the format.
 *
 *   ---                      a header first: "key: value" lines between two of these
 *   # Heading                levels 1 to 6
 *   Words                    a paragraph; its lines stay lines
 *   - item / 1. item         list items, two spaces in per level; "- [ ]" and "- [x]" are tasks
 *   > note                   a quote: a note, a speaker's note
 *   ---                      a break between pages or slides
 *   a | b                    a table: the header row names (and may type) the columns, "Price:money"
 *   --- | ---
 *   ```sheet                 a fenced block: another document, named by its app, or text kept as written
 *   ...
 *   ```
 *   ~ A -> B: label          an edge between two things in the document (->, <-, <->, --)
 *
 * Any block may end with attributes, "{#id .kind key=value}". Inline: **bold**, *italic*, ++underline++, ~~strike~~,
 * ==highlight==, `code`, [words](address), :icon:, ^[a footnote's words]. An address may hold balanced parentheses; a
 * lone one is written %28 or %29.
 *
 * Reading is lenient; writing is canonical. For canonical text, write(parse(x)) === x byte for byte. The inline
 * writer keeps that by escaping as little as it can and reading its output back to check.
 */
import { normalRuns, type Attrs, type Block, type ColType, type Column, type Dir, type Doc, type FenceBlock, type Head, type Run } from './model.ts';
import { shortcodeEmoji } from './shortcodes.ts';

/* ---------- attributes ---------- */

const ATTRS = /\{((?:[#.][\w-]+|[\w-]+=(?:"[^"]*"|[^\s"{}]*))(?:\s+(?:[#.][\w-]+|[\w-]+=(?:"[^"]*"|[^\s"{}]*)))*)\}\s*$/y;

/** The attributes at a line's end: their text, and where the spaces before their "{" start. */
function attrsAt(line: string): { index: number; text: string } | null {
  if (!line.trimEnd().endsWith('}')) return null;
  for (let i = line.indexOf('{'); i >= 0; i = line.indexOf('{', i + 1)) {
    if (line[i - 1] === '\\') continue;
    ATTRS.lastIndex = i;
    const m = ATTRS.exec(line);
    if (m) return { index: line.slice(0, i).trimEnd().length, text: m[1] };
  }
  return null;
}

/** Splits a line into its words and the attributes at its end, if any. */
export function splitAttrs(line: string): [string, Attrs | undefined] {
  const m = attrsAt(line);
  if (!m) return [unescapeTail(line), undefined];
  const a: Attrs = {};
  for (const part of m.text.match(/[#.][\w-]+|[\w-]+=(?:"[^"]*"|[^\s"{}]*)/g)!) {
    if (part[0] === '#') a.id = part.slice(1);
    else if (part[0] === '.') (a.cls ??= []).push(part.slice(1));
    else {
      const eq = part.indexOf('=');
      (a.kv ??= {})[part.slice(0, eq)] = part.slice(eq + 1).replace(/^"(.*)"$/, '$1');
    }
  }
  // The one space before "{" belongs to the attributes, and an escaped one before it to the words ("a\\  {.x}"). "\\
  // {.x}" alone is an empty line.
  const words = line.slice(0, m.index);
  const gap = /^\s*/.exec(line.slice(m.index))![0];
  return [unescapeTail(gap.length > 1 && ODD.test(words) ? words + gap[0] : words), a];
}

/** Undoes the "\{" written where words at a line's end only look like attributes. */
function unescapeTail(line: string): string {
  const plain = line.replace(/\\\{(?=[^{]*$)/, '{');
  return plain !== line && attrsAt(plain) ? plain : line;
}

/** Attributes as written: " {#id .cls key=value}", or nothing. */
function attrsText(a?: Attrs): string {
  if (!a) return '';
  const parts = [
    ...(a.id ? ['#' + a.id] : []),
    ...(a.cls ?? []).map((c) => '.' + c),
    ...Object.entries(a.kv ?? {}).map(([k, v]) => `${k}=${/^[^\s"{}]*$/.test(v) && v ? v : `"${v.replace(/"/g, "'")}"`}`),
  ];
  return parts.length ? ` {${parts.join(' ')}}` : '';
}

/* ---------- reading ---------- */

const FENCE = /^(`{3,}|~{3,})\s*([\w-]*)\s*(.*)$/;
/**
 * A heading's level, its words, and the character after them. A closing run of "#" is dropped, as in Markdown; an
 * escaped "\#" at the end belongs to the words.
 */
function headingOf(line: string): { level: 1 | 2 | 3 | 4 | 5 | 6; words: string; after: string } | null {
  const marks = /^#{1,6}/.exec(line)?.[0].length ?? 0;
  if (!marks) return null;
  const end = line.trimEnd().length;
  let close = end;
  while (close > marks && line[close - 1] === '#') close--;
  if (line[close - 1] === '\\') close = Math.min(end, close + 1);
  const words = line.slice(marks, close);
  const from = marks + words.length - words.trimStart().length;
  // Nothing but "#" and spaces after the marks, or a space before the words.
  if (words.trim() && from === marks) return null;
  const to = words.trim() ? marks + words.trimEnd().length : 0;
  if (to && /[\u2028\u2029]/.test(line.slice(from, to))) return null;
  return { level: marks as 1 | 2 | 3 | 4 | 5 | 6, words: to ? line.slice(from, to) : '', after: to ? (line[to] ?? '') : '' };
}
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(?:\s+(.*))?$/;
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
/** Whether a line reads as a rule, with or without attributes at its end: "***", "--- {.title}". */
const isRule = (line: string) => RULE.test(((m) => (m ? line.slice(0, m.index) : line))(attrsAt(line)));
const SEP = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const ARROW = /(?<=\s)(?:<->|->|<-|--)(?=\s)/g;

/** An edge's line, "~ a -> b: label", in its parts. */
function edgeOf(line: string): { from: string; to: string; dir: Dir; label?: string } | null {
  if (!/^~\s/.test(line) || /[\u2028\u2029]/.test(line)) return null;
  for (const m of line.matchAll(ARROW)) {
    const from = line.slice(1, m.index).trim();
    if (!from) continue;
    const rest = line.slice(m.index + m[0].length).trim();
    if (!rest) return null;
    const colon = rest.slice(1).search(/:\s/) + 1;
    return { from, to: colon ? rest.slice(0, colon) : rest, dir: m[0] as Dir, ...(colon ? { label: rest.slice(colon + 1).trim() } : {}) };
  }
  return null;
}

/** The cells of a table row. Pipes split them; "\|" is a pipe in a cell. */
export function cells(line: string): string[] {
  let s = trimRaw(line);
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) ((cur += s[i] + s[i + 1]), i++);
    else if (s[i] === '|') (out.push(cur), (cur = ''));
    else cur += s[i];
  }
  out.push(cur);
  // In a cell, "\\ " is a space no trimming takes, "\\|" a pipe, "\\\\" a backslash and "\\<br>" the word "<br>".
  return out.map((c) => trimRaw(c).replace(/\\([|\\\s]|<br\s*\/?>)|<br(?:\\?\s)*\/?>/gi, (_, kept?: string) => kept ?? '\n'));
}

/** The header, if the text starts with one, and the index of the line after it. */
function readHead(lines: string[]): [Head, number] {
  if (lines[0]?.trim() !== '---') return [{}, 0];
  const head: Head = {};
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '---' || line.trim() === '...') return [head, i + 1];
    const m = /^([\w-]+):\s?(.*)$/.exec(line);
    if (!m) return [{}, 0];
    head[m[1].toLowerCase()] = m[2].trim().replace(/^"(.*)"$/, '$1');
  }
  return [{}, 0];
}

/** The line starts that would read as another block. `write` puts a backslash before them. */
const GUARDED = /^(#{1,6}(\s|$)|[-*+](\s|$)|\d{1,9}[.)](\s|$)|>|~\s|```|~~~|\||\{)/;
/** Removes that backslash, and no other: "\`" is an escaped backtick. */
// Words that are only "{...}" keep their backslash here, so splitAttrs does not read them as attributes.
const unblock = (s: string) => (s[0] === '\\' && !/\s/.test(s[1] ?? '') && (GUARDED.test(s.slice(1)) || isRule(s.slice(1))) && !(s[1] === '{' && attrsAt(s.slice(1))) ? s.slice(1) : s);

/** A block before its words are parsed: `text` is still inline Markdown. */
type Raw =
  | { k: 'h'; level: 1 | 2 | 3 | 4 | 5 | 6; text: string; a?: Attrs }
  | { k: 'p'; text: string; a?: Attrs }
  | { k: 'li'; depth: number; ord?: true; done?: boolean; text: string; a?: Attrs }
  | { k: 'quote'; text: string; a?: Attrs }
  | Exclude<Block, { runs: Run[] }>;

/** A block's inline Markdown as runs, line by line. Marks do not cross a line, and a line break is a '\n' in a run. */
export function parseLines(s: string, blank = true): Run[] {
  // A line of one backslash is an empty line of its block. Any other line with no words, such as "<u>" alone, is
  // dropped from a paragraph, an item or a quote's end, since the writer makes none.
  const lines = s
    .replace(NUL, '')
    .split('\n')
    .map((line) => (line === '\\' ? null : readLine(line, !blank)));
  let end = lines.length;
  while (end && lines[end - 1]?.length === 0) end--;
  const kept = blank ? lines.slice(0, end) : lines.filter((l) => l === null || l.length);
  return normalRuns(kept.flatMap((l, i) => (i ? [{ t: '\n' }, ...(l ?? [])] : (l ?? []))));
}

/** An odd run of backslashes at a string's end, which escapes what follows. */
const ODD = /(?:^|[^\\])(?:\\\\)*\\$/;
/** Trims a line's end, stopping at an escaped space ("a\\ " keeps its space). */
function trimEnd(s: string): string {
  const e = s.trimEnd();
  return e.length < s.length && ODD.test(e) ? s.slice(0, e.length + 1) : e;
}
/** Trims both ends of a line, stopping at an escaped space. */
const trimRaw = (s: string): string => trimEnd(s).trimStart();

/** One line of a block's words as runs, its ends trimmed. With `start` false (a quote) only its end is trimmed. */
function readLine(line: string, start: boolean): Run[] {
  // An escaped space is read as a NUL so that trimming leaves it, then put back. As a space at a run's end, it is
  // then unmarked.
  const kept: string[] = [];
  const runs = trimLine(parseInline(line, kept), start);
  if (!kept.length) return unlinkEnds(runs, start);
  return unlinkEnds(normalRuns(runs.map((r) => (r.t.includes('\0') ? { ...r, t: r.t.replace(/\0/g, () => kept.shift()!) } : r)).flatMap(unspaced)), start);
}

/**
 * Moves a link's spaces at a line's end (and at its start, with `start`) outside the link, as writeLine writes them:
 * "[a\\ ](url)" is read as "[a](url)\\ ".
 */
function unlinkEnds(runs: Run[], start: boolean): Run[] {
  const linked = (r: Run | undefined): r is Run => !!r && !r.ic && r.fn === undefined && !!r.href;
  let out = runs;
  const last = out[out.length - 1];
  const words = linked(last) ? last.t.trimEnd() : '';
  if (linked(last) && words !== last.t) out = normalRuns([...out.slice(0, -1), { ...last, t: words }, { t: last.t.slice(words.length) }]);
  const first = out[0];
  const head = start && linked(first) ? /^\s+/.exec(first.t) : null;
  if (head) out = normalRuns([{ t: head[0] }, { ...first, t: first.t.slice(head[0].length) }, ...out.slice(1)]);
  return out;
}

/** Drops the unescaped spaces at a line's end (and at its start, with `start`): "`- `" is "-". */
function trimLine(runs: Run[], start: boolean): Run[] {
  const words = (r: Run | undefined) => r && !r.ic && r.fn === undefined;
  const out = [...runs];
  while (words(out[out.length - 1]) && !out[out.length - 1].t.trimEnd()) out.pop();
  while (start && words(out[0]) && !out[0].t.trimStart()) out.shift();
  const last = out[out.length - 1];
  if (words(last)) out[out.length - 1] = { ...last, t: last.t.trimEnd() };
  if (start && words(out[0])) out[0] = { ...out[0], t: out[0].t.trimStart() };
  return out;
}

const NOTE_DEF = /^\[\^([^\]\s]+)\]:\s*([\s\S]*)$/;
const NOTE_REF = /\[\^([^\]\s]{1,999})\]/g;

/**
 * Folds Markdown's reference footnotes into the inline form: the "[^id]: the note" paragraph goes, and each "[^id]"
 * in the words becomes "^[the note]". A reference with no note stays as written.
 */
function foldNotes(blocks: Raw[]): Raw[] {
  const defs = new Map<string, string[]>();
  // In a paragraph that opens with a definition, each "[^id]:" line starts one and the lines under it continue it.
  const isDefs = (b: Raw): b is Extract<Raw, { k: 'p' }> => b.k === 'p' && NOTE_DEF.test(b.text);
  for (const b of blocks.filter(isDefs)) {
    let id = '';
    for (const line of b.text.split('\n')) {
      const m = NOTE_DEF.exec(line);
      if (m) defs.set((id = m[1]), [m[2].trim()]);
      else if (id) defs.get(id)!.push(line.trim());
    }
  }
  if (!defs.size) return blocks;
  const notes = new Map([...defs].map(([id, lines]) => [id, `^[${balanceNote(lines.filter(Boolean).join(' '))}]`]));
  // One long note named many times would fill the memory: past this many characters, a reference stays as written.
  let room = 4_000_000;
  const fold = (t: string) => t.replace(NOTE_REF, (ref, id) => (notes.has(id) && (room -= notes.get(id)!.length) > 0 ? notes.get(id)! : ref));
  return blocks.filter((b) => !isDefs(b)).map((b) => ('text' in b ? { ...b, text: fold(b.text) } : b));
}

const finish = (b: Raw): Block => {
  if (!('text' in b)) return b;
  const { text, ...rest } = b;
  return { ...rest, runs: parseLines(text, b.k === 'quote') } as Block;
};

/** NUL (U+0000) never enters a document: no editor writes one, and the reader drops any it is given. */
const NUL = /\u0000/g;

/** The reader drops any NUL (U+0000), so readLine may use one as a placeholder. */
export function parse(text: string): Doc {
  const lines = text.replace(NUL, '').replace(/\r\n?/g, '\n').replace(/^﻿/, '').split('\n');
  const [head, start] = readHead(lines);
  const blocks: Raw[] = [];
  // The indents of the items we are inside, so two, three or four spaces all nest.
  let indents: number[] = [];
  let para: string[] = [];
  let paraKind: 'p' | 'quote' = 'p';
  const flush = () => {
    if (para.length) {
      const [text, a] = splitAttrs(para.join('\n'));
      // An empty paragraph is written "<br>", since a blank line would not be read back.
      blocks.push({ k: paraKind, text: paraKind === 'p' && text.trim() === '<br>' ? '' : text, ...(a ? { a } : {}) });
    }
    para = [];
  };
  for (let i = start; i < lines.length; i++) {
    const line = lines[i];
    const t = trimRaw(line);
    if (!t) {
      flush();
      continue;
    }
    const fence = FENCE.exec(t);
    if (fence && (fence[1][0] === '~' ? !fence[3] : !fence[3].includes('`'))) {
      // A fence between list items leaves the list's nesting as it was.
      flush();
      const close = new RegExp(`^\\s*${fence[1][0] === '`' ? '`' : '~'}{${fence[1].length},}\\s*$`);
      const body: string[] = [];
      let j = i + 1;
      while (j < lines.length && !close.test(lines[j])) body.push(lines[j++]);
      const [, a] = splitAttrs(' ' + fence[3]);
      blocks.push({ k: 'fence', lang: fence[2].toLowerCase(), body: body.join('\n'), ...(a ? { a } : {}) });
      i = j;
      continue;
    }
    // A rule may end with attributes: "--- {.title}".
    if (isRule(line)) {
      flush();
      indents = [];
      const [, a] = splitAttrs(t.replace(/^[-*_\s]+/, ' '));
      blocks.push({ k: 'hr', ...(a ? { a } : {}) });
      continue;
    }
    const h = headingOf(t);
    if (h) {
      flush();
      indents = [];
      // Words ending in an escaped space keep it: "# a\\ ".
      const [text, a] = splitAttrs(ODD.test(h.words) && /\s/.test(h.after) ? h.words + h.after : h.words);
      blocks.push({ k: 'h', level: h.level, text, ...(a ? { a } : {}) });
      continue;
    }
    // A line below that is an item ("-" or "- |") is not a separator, and an indented line under an item continues
    // the item.
    const carries = blocks[blocks.length - 1]?.k === 'li' && /^\s/.test(line) && !!lines[i - 1]?.trim();
    if (t.includes('|') && !para.length && !carries && i + 1 < lines.length && SEP.test(lines[i + 1]) && lines[i + 1].includes('-') && !/^\s*[-*+](\s|$)/.test(lines[i + 1])) {
      flush();
      indents = [];
      const cols = cells(t).map(column);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() && lines[j].includes('|')) rows.push(cells(lines[j++]));
      // A table's attributes are alone on the line after it.
      let a: Attrs | undefined;
      if (j < lines.length && /^\s*\{.*\}\s*$/.test(lines[j])) [, a] = splitAttrs(' ' + lines[j++].trim());
      blocks.push({ k: 'table', cols, rows: rows.map((r) => cols.map((_, c) => r[c] ?? '')), ...(a ? { a } : {}) });
      i = j - 1;
      continue;
    }
    // An edge's attributes end its line.
    const [edgeLine, edgeA] = t.startsWith('~') ? splitAttrs(t) : [t, undefined];
    const edge = edgeOf(edgeLine);
    if (edge) {
      flush();
      const { label, ...ends } = edge;
      blocks.push({ k: 'edge', ...ends, ...(label ? { label } : {}), ...(edgeA ? { a: edgeA } : {}) });
      continue;
    }
    const item = ITEM.exec(line);
    if (item && (item[3] !== undefined || /^[-*+]$|^\d+[.)]$/.test(t))) {
      flush();
      const indent = item[1].replace(/\t/g, '    ').length;
      while (indents.length && indent < indents[indents.length - 1]) indents.pop();
      if (!indents.length || indent > indents[indents.length - 1]) indents.push(indent);
      let words = item[3] ?? '';
      let done: boolean | undefined;
      const task = /^\[( |x|X)\](?:\s+|$)(.*)$/.exec(words);
      if (task) ((done = task[1] !== ' '), (words = task[2]));
      const [text, a] = splitAttrs(unblock(words));
      blocks.push({ k: 'li', depth: indents.length - 1, ...(/\d/.test(item[2]) ? { ord: true as const } : {}), ...(done !== undefined ? { done } : {}), text, ...(a ? { a } : {}) });
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      if (paraKind !== 'quote') flush();
      paraKind = 'quote';
      // Unescaped spaces at a line's end are dropped.
      para.push(trimEnd(quote[1]));
      continue;
    }
    // An indented line under a list item continues it.
    const last = blocks[blocks.length - 1];
    if (!para.length && last?.k === 'li' && /^\s/.test(line) && lines[i - 1]?.trim()) {
      // An item's attributes come after its last line.
      const [more, a] = splitAttrs(unblock(t));
      last.text += '\n' + more;
      if (a) last.a = a;
      continue;
    }
    if (paraKind !== 'p') flush();
    paraKind = 'p';
    indents = [];
    para.push(unblock(t));
  }
  flush();
  return { head, blocks: foldNotes(blocks).map(finish) };
}

/** Takes some keys out of a text's header. Returns those keys and the text without them. */
export function takeHead(text: string, keys: string[]): [Head, string] {
  text = text.replace(NUL, '');
  const lines = text.split('\n');
  const [head, start] = readHead(lines);
  if (!start || !keys.some((k) => k in head)) return [{}, text];
  const took: Head = {};
  const rest: Head = {};
  for (const [k, v] of Object.entries(head)) (keys.includes(k) ? took : rest)[k] = v;
  return [took, writeHead(rest) + lines.slice(start).join('\n')];
}

/** A text with keys set in its header. An empty value removes the key. */
export function withHead(text: string, keys: Head): string {
  const lines = text.split('\n');
  const [head, start] = readHead(lines);
  const next = { ...head };
  for (const [k, v] of Object.entries(keys)) v ? (next[k] = v) : delete next[k];
  return writeHead(next) + lines.slice(start).join('\n');
}

/* ---------- writing ---------- */

/** A line with a backslash in front where it would otherwise read as another kind of block. */
function guard(line: string): string {
  // A lone "|" is a deck's column break.
  if (line === '|') return line;
  if (GUARDED.test(line) || isRule(line)) return '\\' + line;
  return line;
}
/** Where a block's first two lines would read as a table's head and separator ("a | b", "--- | ---"), escapes the second: "\---". */
const unTable = (lines: string[]): string[] =>
  lines.length > 1 && lines[0].includes('|') && SEP.test(lines[1]) && lines[1].includes('-') && /^\s*[-:|]/.test(lines[1]) ? [lines[0], '\\' + lines[1].trimStart(), ...lines.slice(2)] : lines;
const guardEnd = (s: string) => (attrsAt(s) ? s.replace(/\{(?=[^{]*$)/, '\\{') : s);

/** A head value on one line: each line break in it is a space. */
export const oneLine = (s: string): string => s.replace(/\r\n|[\n\r\u2028\u2029]/g, ' ');

/** The header's lines, or '' when it is empty. A value whose own quotes or outer spaces the reader would drop is written in quotes. */
function writeHead(head: Head): string {
  const keys = Object.keys(head).filter((k) => head[k] !== undefined && head[k] !== '');
  if (!keys.length) return '';
  const value = (s: string) => (s !== s.trim() || /^".*"$/.test(s) ? `"${s}"` : s);
  return ['---', ...keys.map((k) => `${k}: ${value(oneLine(String(head[k])))}`), '---', ''].join('\n');
}

/** A cell as written: "\\|" for a pipe, "\\\\" for a backslash, "<br>" for a line break, "\\<br>" for the word "<br>", "\\ " for a space at either end. */
const cell = (s: string) =>
  ((c) => edges(c, /\s$/.test(c), /^\s/.test(c)))(
    s
      .replace(/\\/g, '\\\\')
      .replace(/\|/g, '\\|')
      .replace(/<br[^\S\n]*\/?>/gi, '\\$&')
      .replace(/\n/g, '<br>'),
  );

/** Escapes the space at the words' end (`tail`) and at their start (`head`), so trimming leaves them. */
const edges = (s: string, tail: boolean, head: boolean): string => {
  const o = tail ? s.slice(0, -1) + '\\' + s.slice(-1) : s;
  return head && !(tail && s.length === 1) ? '\\' + o : o;
};

/**
 * Runs as lines of inline Markdown, one for each '\n'. A space at a line's ends is written "\\ " and an empty line
 * "\\", so every space and break is read back. A quote's lines keep their starts, and an empty line inside one is
 * ">".
 */
function writeLines(runs: Run[], quote = false): string {
  const lines: Run[][] = [[]];
  for (const r of runs) {
    if (r.ic || r.fn !== undefined || !r.t.includes('\n')) {
      lines[lines.length - 1].push(r);
      continue;
    }
    r.t.split('\n').forEach((t, i) => {
      if (i) lines.push([]);
      if (t) lines[lines.length - 1].push({ ...r, t });
    });
  }
  if (lines.length === 1 && !lines[0].length) return '';
  return lines.map((l, i) => (l.length ? writeLine(l, !quote) : quote && i < lines.length - 1 ? '' : '\\')).join('\n');
}

/** One block as text. `n` is an ordered item's number. */
export function writeBlock(b: Block, n = 1): string {
  const at = attrsText(b.a);
  switch (b.k) {
    case 'h':
      // A "#" at the end is escaped, or it would read as the heading's closing hashes.
      return trimEnd(`${'#'.repeat(b.level)} ${guardEnd(writeLines(b.runs).replace(/#+$/, (m) => m.replace(/#/g, '\\#')))}${at}`);
    case 'p': {
      const words = guardEnd(unTable(writeLines(b.runs).split('\n').map(guard)).join('\n'));
      // "<br>" alone is an empty paragraph, so those words are written "\\<br>".
      return (!b.runs.length ? '<br>' : words === '<br>' ? '\\<br>' : words) + at;
    }
    case 'quote':
      return (
        guardEnd(writeLines(b.runs, true))
          .split('\n')
          .map((l) => trimEnd(`> ${l}`))
          .join('\n') + at
      );
    case 'li': {
      const mark = b.ord ? `${n}.` : '-';
      const task = b.done === undefined ? '' : b.done ? '[x] ' : '[ ] ';
      const [first, ...more] = unTable(writeLines(b.runs).split('\n'));
      const pad = '  '.repeat(b.depth);
      const lead = (/^\[[ xX]\](\s|$)/.test(first) && b.done === undefined) || isRule(`- ${first}`) ? '\\' : '';
      return trimEnd(`${pad}${mark} ${task}${lead}${guardEnd(first)}${more.length ? '' : at}`) + more.map((l, i) => `\n${pad}  ${guardEnd(guard(l))}${i === more.length - 1 ? at : ''}`).join('');
    }
    case 'hr':
      return `---${at}`;
    case 'table': {
      // A table keeps its outer pipes when it has one column, when its first heading would read as another block ("#
      // of units"), or, for one row, when the first cell is empty.
      const head = b.cols.map((c) => columnText(c.name, c.type, c.currency));
      // Also when the last heading is empty: "Name |" would read as one column with an outer pipe.
      const edged = head.length < 2 || guard(cell(head[0])) !== cell(head[0]) || !head[head.length - 1];
      const row = (r: string[]) => trimEnd(edged ? `| ${r.map(cell).join(' | ')} |` : (r[0] ? '' : '|') + r.map(cell).join(' | '));
      return [row(head), row(head.map(() => '---')), ...b.rows.map(row), ...(at ? [at.trim()] : [])].join('\n');
    }
    case 'fence': {
      const longest = (b.body.match(/`{3,}/g) ?? []).reduce((n, m) => Math.max(n, m.length), 2);
      const ticks = '`'.repeat(longest + 1);
      return `${ticks}${b.lang}${at}\n${b.body}${b.body ? '\n' : ''}${ticks}`;
    }
    case 'edge':
      return `${guardEnd(`~ ${b.from} ${b.dir} ${b.to}${b.label ? ': ' + b.label : ''}`)}${at}`;
  }
}

/** An address as a link writes it: balanced parentheses kept, a space or a lone parenthesis percent-encoded. */
const addressText = (url: string): string => url.replace(/^((?:[^()\s]|\([^()\s]*\))*)$|[\s()]/g, (c, whole?: string) => whole ?? '%' + c.charCodeAt(0).toString(16).toUpperCase());

/** A document as text, with a blank line between blocks. List items and edges sit on consecutive lines. */
export function write(doc: Doc): string {
  const out: string[] = [];
  const counts: number[] = [];
  let prev: Block | undefined;
  for (const b of doc.blocks) {
    let n = 1;
    if (b.k === 'li') {
      counts.length = b.depth + 1;
      // An ordered item counts on from the one before it at its depth, across deeper items.
      n = counts[b.depth] = b.ord && prev?.k === 'li' && (prev.depth > b.depth || prev.ord) && counts[b.depth] ? counts[b.depth] + 1 : 1;
      if (!b.ord) counts[b.depth] = 0;
    } else counts.length = 0;
    const tight = prev && ((prev.k === 'li' && b.k === 'li') || (prev.k === 'edge' && b.k === 'edge'));
    if (prev) out.push(tight ? '\n' : '\n\n');
    out.push(writeBlock(b, n));
    prev = b;
  }
  const body = out.join('');
  return writeHead(doc.head) + (body ? body + '\n' : '');
}

/* ---------- inline ---------- */

const MARKS: [string, 'b' | 'i' | 'u' | 's' | 'h'][] = [
  ['**', 'b'],
  ['__', 'b'],
  ['~~', 's'],
  ['==', 'h'],
  ['++', 'u'],
  ['*', 'i'],
  ['_', 'i'],
];
/** What follows a link's words: "](address)". */
const ADDRESS = /^\]\(\s*<?((?:https?:\/\/|mailto:|tel:|#)(?:[^()\s>]|\([^()\s>]*\))*)>?\s*\)/;
const ICON = /^:([a-z][a-z0-9-]*):/;
const SHORTCODE = /^:([a-z0-9][a-z0-9_]*):/;
/** A web or mail address, up to a mark that follows it. Read at a line's start, after a space, a "(" or a link's "[". */
const URL = '(?:https?:\\/\\/|mailto:)(?:(?!\\*\\*|~~|==|\\+\\+|__|:[a-z][a-z0-9-]*:)[^\\s<`\\\\[\\]*])+';

/** A short name for parseInline, for building a model by hand. */
export const text = (s: string): Run[] => parseInline(s);

/**
 * One line of inline Markdown as runs. A mark that does not close is plain words. When `kept` is given, each escaped
 * space is pushed to it and read as a NUL (see readLine).
 */
export function parseInline(s: string, kept?: string[]): Run[] {
  const runs: Run[] = [];
  const on: Partial<Record<'b' | 'i' | 'u' | 's' | 'h', boolean>> = {};
  let href: string | undefined;
  let buf = '';
  const push = (t: string, extra: Partial<Run> = {}) => {
    const r: Run = { t };
    // An icon or a footnote's mark has no marks, since the writer cannot write them.
    if (extra.ic === undefined && extra.fn === undefined) for (const f of ['b', 'i', 'u', 's', 'h'] as const) if (on[f]) r[f] = true;
    // A footnote's mark is not part of a link, since the writer cannot write one there.
    if (href && extra.fn === undefined) r.href = href;
    Object.assign(r, extra);
    const last = runs[runs.length - 1];
    if (last && !r.ic && !last.ic && r.fn === undefined && last.fn === undefined && (['b', 'i', 'u', 's', 'h', 'c', 'href'] as const).every((k) => last[k] === r[k])) last.t += r.t;
    else runs.push(r);
  };
  const flush = () => {
    if (buf) push(buf);
    buf = '';
  };
  /** Whether a mark opening here has a closing partner later, as Markdown wants: no space inside either end. */
  const closers = new Map<string, number>();
  const closes = (from: number, mark: string) => {
    const first = s.indexOf(mark, from);
    if (first <= from) return false;
    // The next closer is remembered, so a line of marks is read once and not again from each.
    let j = closers.get(mark) ?? -1;
    if (j < from) {
      for (j = first; j >= 0 && (s[j - 1] === ' ' || escaped(j));) j = s.indexOf(mark, j + 1);
      closers.set(mark, j < 0 ? Infinity : j);
    }
    return j >= 0 && j < Infinity;
  };
  /** Whether the character at j follows an odd run of backslashes. */
  const escaped = (j: number) => {
    let n = 0;
    while (j - n - 1 >= 0 && s[j - n - 1] === '\\') n++;
    return n % 2 === 1;
  };
  let linkEnd = -1;
  let linkClose = -1;
  let ends: Int32Array | undefined;
  let notes: Int32Array | undefined;
  let address: { at: number; m: RegExpExecArray | null } | undefined;
  for (let i = 0; i < s.length;) {
    if (i === linkEnd) {
      flush();
      href = undefined;
      linkEnd = -1;
      i = linkClose;
      continue;
    }
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && /[\\`*_{}[\]()#+\-.!|~=:<>^]|[^\S\n]/.test(s[i + 1])) {
      // An escaped space: see `kept`.
      buf += kept && /\s/.test(s[i + 1]) ? (kept.push(s[i + 1]), '\0') : s[i + 1];
      i += 2;
      continue;
    }
    // Code: the words between two backticks, verbatim. A backtick that nothing closes stays a backtick.
    if (c === '`') {
      const end = s.indexOf('`', i + 1);
      if (end > i + 1 && (linkEnd < 0 || end < linkEnd)) {
        flush();
        push(s.slice(i + 1, end), { c: true });
        i = end + 1;
        continue;
      }
    }
    // A footnote: the words from "^[" to the matching "]". Brackets inside balance, and "\]" is a bracket.
    if (c === '^' && s[i + 1] === '[') {
      const end = (notes ??= noteEnds(s))[i + 2];
      if (end >= 0) {
        flush();
        push('', { fn: s.slice(i + 2, end) });
        i = end + 1;
        continue;
      }
    }
    if (c === '[' && href === undefined) {
      const end = (ends ??= wordEnds(s))[i + 1];
      if (end > i + 1 && address?.at !== end) address = { at: end, m: ADDRESS.exec(s.slice(end)) };
      if (end > i + 1 && address?.m) {
        flush();
        href = address.m[1];
        // The words are parsed in place; the address is skipped when they end.
        linkEnd = end;
        linkClose = end + address.m[0].length;
        i++;
        continue;
      }
    }
    // An address is taken whole, so an "=" in its query or an "_" in its path is not a mark.
    if ((c === 'h' || c === 'm') && (i === 0 || /[\s([]/.test(s[i - 1]))) {
      const m = new RegExp('^' + URL).exec(s.slice(i));
      if (m) {
        const url = m[0].slice(0, addressEnd(m[0]));
        buf += url;
        i += url.length;
        continue;
      }
    }
    if (c === ':') {
      // An emoji's shortcode (src/doc/shortcodes.ts) becomes the emoji, at a line's start or after a space, a
      // bracket, a quote or a mark. It is not read inside a word, a time or an address ("a:tada:", "10:100:",
      // "/:tada:/").
      const code = i && !/[\s(["'*_~=+]/.test(s[i - 1]) ? null : SHORTCODE.exec(s.slice(i));
      const emoji = code && shortcodeEmoji(code[1]);
      if (emoji) {
        buf += emoji;
        i += code[0].length;
        continue;
      }
      const m = ICON.exec(s.slice(i));
      if (m) {
        flush();
        push('', { ic: m[1] });
        i += m[0].length;
        continue;
      }
    }
    if (c === '<') {
      const m = /^<(\/?)u>/.exec(s.slice(i));
      if (m) {
        flush();
        on.u = !m[1];
        i += m[0].length;
        continue;
      }
    }
    const mark = MARKS.find(([m]) => s.startsWith(m, i));
    if (mark) {
      const [m, f] = mark;
      const next = s[i + m.length];
      const before = s[i - 1];
      // "_" inside a word (snake_case) is not a mark, as in Markdown.
      const intraword = m[0] === '_' && /\w/.test(before ?? '') && /\w/.test(next ?? '');
      if (!intraword && on[f] && before !== ' ' && before !== undefined) {
        flush();
        on[f] = false;
        i += m.length;
        continue;
      }
      if (!intraword && !on[f] && next && next !== ' ' && closes(i + m.length, m)) {
        flush();
        on[f] = true;
        i += m.length;
        continue;
      }
      buf += m;
      i += m.length;
      continue;
    }
    buf += c;
    i++;
  }
  flush();
  return normalRuns(runs.flatMap(unspaced));
}

/** Takes a run's marks off the spaces at its ends, as the writer does. A link keeps its spaces. */
function unspaced(r: Run): Run[] {
  if (r.ic || r.fn !== undefined || !(r.b || r.i || r.u || r.s || r.h || r.c)) return [r];
  const t = r.t.trimStart();
  const words = t.trimEnd();
  if (words === r.t) return [r];
  const plain: Run = { t: '', ...(r.href ? { href: r.href } : {}) };
  return [{ ...plain, t: r.t.slice(0, r.t.length - t.length) }, ...(words ? [{ ...r, t: words }] : []), { ...plain, t: t.slice(words.length) }];
}

/*
 * Where a bracket ends, for every position at once: read from the right, so that a line of brackets takes one pass and
 * not one from each bracket. -1 where nothing ends it.
 */

/** For a note whose words start at each position, the "]" that closes it. Brackets inside balance; an escaped one is a word. */
function noteEnds(s: string): Int32Array {
  const end = new Int32Array(s.length + 2).fill(-1);
  for (let j = s.length - 1; j >= 0; j--) {
    if (s[j] === '\\') end[j] = end[j + 2];
    else if (s[j] === ']') end[j] = j;
    else if (s[j] === '[') end[j] = end[j + 1] < 0 ? -1 : end[end[j + 1] + 1];
    else end[j] = end[j + 1];
  }
  return end;
}

/** For a link whose words start at each position, the unescaped "]" after them on their line, when a "(" follows it. */
function wordEnds(s: string): Int32Array {
  const end = new Int32Array(s.length + 2).fill(-1);
  for (let j = s.length - 1; j >= 0; j--) {
    if (s[j] === '\\') end[j] = /[\n\r\u2028\u2029]/.test(s[j + 1] ?? '') ? -1 : end[j + 2];
    else if (s[j] === ']') end[j] = s[j + 1] === '(' ? j : -1;
    else if (s[j] !== '\n') end[j] = end[j + 1];
  }
  return end;
}

/** Where a web address ends: before the punctuation of the sentence it is in. */
function addressEnd(url: string): number {
  let end = url.length;
  while (end && '.,;:!?)'.includes(url[end - 1])) end--;
  return end;
}

/** A note's words escaped to sit between "^[" and "]": unbalanced brackets, and a last backslash that would escape the "]". */
export function balanceNote(fn: string): string {
  const out = [...fn];
  const open: number[] = [];
  for (let j = 0; j < out.length; j++) {
    if (out[j] === '\\') j + 1 < out.length ? j++ : (out[j] = '\\\\');
    else if (out[j] === '[') open.push(j);
    else if (out[j] === ']') open.length ? open.pop() : (out[j] = '\\]');
  }
  for (const j of open) out[j] = '\\[';
  return out.join('');
}

/** Plain words with every character that would read as a mark escaped. */
export function escapeInline(t: string): string {
  // A web address is read whole, so nothing inside it is escaped.
  return t
    .split(new RegExp(`((?:^|(?<=[\\s(]))${URL})`))
    .flatMap((part, n) => (n % 2 ? ((end) => [part.slice(0, end), '', part.slice(end)])(addressEnd(part)) : [part]))
    .map((part, n) => (n % 2 ? part : escapePlain(part)))
    .join('');
}

function escapePlain(t: string): string {
  // Words are written beside other runs, so some characters are escaped for what may follow: an unclosed "[" before a
  // link, a "^" at the end before a "[", and an "=", "+" or "~" doubled or at either end of the words.
  let out = '';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    const pair = '=+~'.includes(c) && (i === 0 || i === t.length - 1 || t[i - 1] === c || t[i + 1] === c);
    out += pair || '\\`*_'.includes(c) ? '\\' + c : c;
  }
  const ends = out.includes('[') ? wordEnds(out) : null;
  const last = out.lastIndexOf(']');
  return out
    .replace(/\[/g, (c, i: number) => (i > last || ends![i + 1] >= 0 ? '\\[' : c))
    .replace(/\^(?=\[|$)/g, '\\^')
    .replace(/:(?=(?:[a-z][a-z0-9-]*|\d[a-z0-9]*):)/g, '\\:')
    .replace(/<(?=\/?u>)/g, '\\<');
}

/** The least escaping: only backslashes. */
const escapeLeast = (t: string) => t.replace(/\\/g, '\\\\');

const FLAGS = [
  ['b', '**'],
  ['i', '*'],
  ['s', '~~'],
  ['h', '=='],
  ['u', '++'],
] as const;

/**
 * Runs as one line of inline Markdown, with spaces outside the marks. The words are first written with only
 * backslashes escaped, and with every mark escaped only if that reads back differently. So "5 * 3" and "snake_case"
 * stay as written and canonical text is byte-stable.
 */
export function writeInline(given: Run[]): string {
  return inline(
    sayable(given),
    (s) => s,
    (s) => parseInline(s),
  );
}

/**
 * One line of a block's words, written as writeInline does, with the space at its end, and at its start with `start`,
 * escaped. A link's spaces at the line's ends move outside it first.
 */
function writeLine(given: Run[], start: boolean): string {
  const runs = unlinkEnds(sayable(given), start);
  const loose = (r: Run | undefined): r is Run => !!r && !r.ic && r.fn === undefined;
  const last = runs[runs.length - 1];
  const tail = loose(last) && /\s$/.test(last.t);
  const head = start && loose(runs[0]) && /^\s/.test(runs[0].t);
  return inline(
    runs,
    (s) => edges(s, tail, head),
    (s) => readLine(s, start),
  );
}

/** Writes runs with the least escaping that reads back the same. `ends` escapes the line's ends and `read` reads the result back. */
function inline(runs: Run[], ends: (s: string) => string, read: (s: string) => Run[]): string {
  const full = ends(marked(runs, escapeInline));
  const least = ends(marked(runs, escapeLeast));
  const back = read(full);
  // Neighboring runs can combine: ":x" before an icon's ":star:" reads as the icon ":x:". Where full escaping still
  // reads back differently, every escapable character is escaped.
  if (!same(back, runs)) {
    const all = ends(marked(runs, escapeAll));
    if (same(read(all), runs)) return all;
  }
  if (least === full) return full;
  return same(read(least), back) ? least : full;
}

const same = (a: Run[], b: Run[]) => a.length === b.length && a.every((r, i) => (['t', 'b', 'i', 'u', 's', 'h', 'c', 'href', 'ic', 'fn'] as const).every((k) => r[k] === b[i][k]));

/**
 * Runs as they read back from their writing: icons unmarked, notes balanced, no mark on a space at a run's end, and
 * out of code the characters a backtick span cannot hold (see uncoded).
 */
const sayable = (runs: Run[]): Run[] =>
  normalRuns(
    runs
      .flatMap((r): Run[] => (r.ic ? [{ t: '', ic: r.ic, ...(r.href ? { href: r.href } : {}) }] : r.fn !== undefined ? [{ t: '', fn: balanceNote(r.fn) }] : r.c ? uncoded(r) : [r]))
      .flatMap(unspaced),
  );

/**
 * A block's runs as `parse(write(...))` gives them back; the rules are in docs/kernel.md §2, point 5. `quote` keeps
 * the spaces at a line's start inside a link. The editor passes every block it changes through this
 * (kit/text/textops.ts `settle`), so it holds what the text says. Runs already in that form are returned as the same
 * array.
 */
export function sayableRuns(runs: Run[], quote = false): Run[] {
  const lines: Run[][] = [[]];
  for (const r of runs) {
    if (r.ic || r.fn !== undefined || !r.t.includes('\n')) {
      lines[lines.length - 1].push(r);
      continue;
    }
    r.t.split('\n').forEach((t, i) => {
      if (i) lines.push([]);
      if (t) lines[lines.length - 1].push({ ...r, t });
    });
  }
  const out = normalRuns(lines.flatMap((l, i): Run[] => [...(i ? [{ t: '\n' }] : []), ...unlinkEnds(sayable(l), !quote)]));
  return same(out, runs) ? runs : out;
}

/** Splits a code run at the characters a backtick span cannot hold (a backtick, a line break; in a link, "]" and "\"), which become plain words. */
function uncoded(r: Run): Run[] {
  const parts = r.t.split(r.href ? /([`\n\]\\])/ : /([`\n])/);
  if (parts.length === 1) return [r];
  const plain: Run = { ...r };
  delete plain.c;
  return parts.map((t, n) => (n % 2 ? { ...plain, t } : { ...r, t }));
}

/** Every character a backslash can escape, escaped. The last resort. */
const escapeAll = (t: string) => t.replace(/[\\`*_{}[\]()#+\-.!|~=:<>^]/g, '\\$&');

function marked(runs: Run[], esc: (t: string) => string): string {
  let out = '';
  const linkOf = (r: Run) => (r.fn === undefined ? r.href : undefined);
  for (let i = 0; i < runs.length;) {
    const href = linkOf(runs[i]);
    let j = i + 1;
    while (j < runs.length && linkOf(runs[j]) === href) j++;
    // An unescaped "]" would end the link's words early.
    const part = href ? markedPlain(runs.slice(i, j), esc).replace(/(?<!\\)\]/g, '\\]') : markedPlain(runs.slice(i, j), esc);
    out += href ? `[${part}](${addressText(href)})` : part;
    i = j;
  }
  return out;
}

function markedPlain(runs: Run[], esc: (t: string) => string): string {
  let out = '';
  const open: string[] = [];
  // Ended marks close innermost first; the rest stay open. The reader treats a mark as a switch, so marks need not
  // nest.
  const close = (keep: Set<string>) => {
    for (let k = open.length - 1; k >= 0; k--)
      if (!keep.has(open[k])) {
        out += FLAGS.find(([g]) => g === open[k])![1];
        open.splice(k, 1);
      }
  };
  for (const r of runs) {
    if (r.ic) {
      close(new Set());
      out += `:${r.ic}:`;
      continue;
    }
    if (r.fn !== undefined) {
      close(new Set());
      out += `^[${balanceNote(r.fn)}]`;
      continue;
    }
    const want = new Set<string>(FLAGS.filter(([f]) => r[f]).map(([f]) => f));
    const words = r.t.trim();
    close(want);
    if (!words) {
      // Spaces carry no marks, but marks they lack end here.
      out += r.t;
      continue;
    }
    const at = r.t.length - r.t.trimStart().length;
    out += r.t.slice(0, at);
    for (const [f, d] of FLAGS) if (want.has(f) && !open.includes(f)) ((out += d), open.push(f));
    out += r.c ? `\`${words}\`` : esc(words);
    if (at + words.length < r.t.length) {
      close(new Set());
      out += r.t.slice(at + words.length);
    }
  }
  close(new Set());
  return out;
}

/* ---------- documents inside documents ---------- */

/**
 * A document inside this one is written as a fence named for its app. In memory it is a "ref": the app's name, a
 * newline and the text. refFence and fenceRef convert between them.
 */
export function refFence(ref: string): FenceBlock {
  const nl = ref.indexOf('\n');
  return { k: 'fence', lang: nl < 0 ? ref : ref.slice(0, nl), body: nl < 0 ? '' : ref.slice(nl + 1) };
}
/** A fence as a ref. */
export const fenceRef = (b: { lang: string; body: string }): string => `${b.lang}\n${b.body}`;

/* ---------- typed columns ---------- */

/** The types a column heading may name. */
const COL_TYPES: ColType[] = ['text', 'number', 'money', 'percent', 'date', 'time', 'check', 'url', 'rich', 'long', 'icon', 'name', 'option'];

/**
 * A currency in canonical form: an ISO 4217 code in capitals, or a symbol of one to three characters that are not all
 * letters ("£", "R$"). Null for anything else.
 */
export function currencyOf(s: string): string | null {
  const c = s.trim();
  if (/^[a-z]{3}$/i.test(c)) return c.toUpperCase();
  const n = [...c].length;
  return n >= 1 && n <= 3 && !/[\s\d()|:=]/.test(c) && !/^\p{L}+$/u.test(c) ? c : null;
}
/**
 * A column heading "Price:money" as its name and type. "Price: money" is read too, and "Time: 10am" is a name. A
 * money column may name its currency, "Price:money(£)" or "Price:money(GBP)"; for other types parentheses make it a
 * name.
 */
export function column(h: string): Column {
  const m = /^(.*?):\s*(\w+)\s*(?:\(([^()]*)\))?$/.exec(h.trim());
  if (!m || !COL_TYPES.includes(m[2] as ColType)) return { name: h.trim(), type: 'text' };
  if (m[3] === undefined) return { name: m[1].trim(), type: m[2] as ColType };
  const currency = m[2] === 'money' ? currencyOf(m[3]) : null;
  return currency ? { name: m[1].trim(), type: 'money', currency } : { name: h.trim(), type: 'text' };
}
/** The index of each wanted column, matched on its name in lower case, or -1. */
export function columnsOf(table: { cols: Column[] }, ...want: RegExp[]): number[] {
  const names = table.cols.map((c) => c.name.toLowerCase());
  return want.map((re) => names.findIndex((n) => re.test(n)));
}
/** A column heading as written: the name, ":type" unless it is text, and a money column's currency. */
export const columnText = (name: string, type: ColType = 'text', currency?: string): string => (type === 'text' ? name : `${name}:${type}${type === 'money' && currency ? `(${currency})` : ''}`);
