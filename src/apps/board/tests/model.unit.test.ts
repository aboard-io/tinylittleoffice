// The Board's model: each command returns ops, which are applied and then inverted. The file runs under Node and
// imports only the model and the kernel, so it also shows that a program can use `tinylittleoffice/board/model` without
// a page. view.test.ts covers the parts that need the kit: drawing, words, files and templates.
import fc from 'fast-check';
import { expect, test } from 'vitest';
import { applyAll, column, invertAll, isLocked, parse, tableAt, write, type Doc, type Op } from '../../../doc/index.ts';
import { ALL_TYPES, arbitraryBoard, arbitraryWords, RUNS } from './arbitrary.ts';
import {
  ENGLISH_LANES,
  addCard,
  addLane,
  blankBoard,
  boardColumns,
  boardDoc,
  boardOf,
  cardFieldsOf,
  cardsTable,
  duplicateCards,
  laneSum,
  lanesOf,
  lanesText,
  moneyColumn,
  moveCard,
  moveBack,
  moveCards,
  moveLane,
  pasteCards,
  removeCard,
  removeCards,
  removeLane,
  renameLane,
  setCell,
  setLaneLook,
  laneLooksOf,
  laneLooksText,
  laneRem,
  LANE_MAX,
  LANE_MIN,
  LANE_REM,
  shapedLook,
  setCells,
  setTitle,
} from '../model.ts';

const BOARD = [
  '---',
  'lanes: To do, Doing, Done, Blocked',
  '---',
  'Task | Owner | Status:option | Cost:money',
  '--- | --- | --- | ---',
  'Write the brief | Ana | Doing | 120',
  'Book the room | Ben | To do |',
  'Send invites | Ana | Doing | 15.5',
  'Order food | Cy | Done | 300',
  'Print badges | | To do | =D1*2',
  '',
].join('\n');

const names = (d: Doc) => boardOf(d).lanes.map((l) => [l.name, l.cards.map((c) => c.title)]);
/** Applies the ops and then their inverse, which must restore the document exactly. */
function roundTrip(d: Doc, ops: Op[]): Doc {
  const after = applyAll(d, ops);
  expect(applyAll(after, invertAll(d, ops))).toStrictEqual(d);
  return after;
}

test('the model runs under Node with no DOM', () => {
  expect([typeof window, typeof document, typeof customElements]).toStrictEqual(['undefined', 'undefined', 'undefined']);
  expect(names(parse(BOARD))[0]).toEqual(['To do', ['Book the room', 'Print badges']]);
});

test('finds the lane column by name, then by type, then takes the last column', () => {
  const board = (...h: string[]) => boardOf(parse(`| ${h.join(' | ')} |\n| ${h.map(() => '---').join(' | ')} |\n`));
  expect(board('Task', 'Priority:option', 'stage').laneCol).toBe(2);
  expect(board('Task', 'STATUS', 'Kind:option').laneCol).toBe(1);
  expect(board('Task', 'Kind:option', 'Owner').laneCol).toBe(1);
  expect(board('Task', 'Owner', 'Where').laneCol).toBe(2);
  expect(boardOf(parse('Words.\n')).laneCol).toBe(-1);
  // The title is the first text column other than the lane's, or else the first other column.
  expect(board('Cost:money', 'Task', 'Status')).toMatchObject({ laneCol: 2, titleCol: 1 });
  expect(board('Cost:money', 'Status')).toMatchObject({ laneCol: 1, titleCol: 0 });
  expect(board('Status')).toMatchObject({ laneCol: 0, titleCol: -1 });
});

test('lanes: sets the order of the lanes, and other lanes follow by first appearance', () => {
  const d = parse(BOARD);
  expect(names(d)).toEqual([
    ['To do', ['Book the room', 'Print badges']],
    ['Doing', ['Write the brief', 'Send invites']],
    ['Done', ['Order food']],
    ['Blocked', []],
  ]);
  const v = boardOf(d);
  expect([v.laneCol, v.titleCol]).toEqual([2, 0]);
  expect(v.cards.map((c) => c.row)).toEqual([1, 4, 0, 2, 3]);
  expect(v.cards[0].fields).toEqual([{ col: 1, name: 'Owner', raw: 'Ben', shown: 'Ben', value: 'Ben' }]);
  // Without lanes: the order is by first appearance. A row with no status is in the unnamed lane.
  const loose = parse('Task | Stage\n--- | ---\na | Won\nb | \nc | Lost\nd | Won\n');
  expect(names(loose)).toEqual([
    ['Won', ['a', 'd']],
    ['', ['b']],
    ['Lost', ['c']],
  ]);
  // With no table, the board has the head's lanes and no cards.
  expect(names(parse('---\nlanes: A, B\n---\nWords.\n'))).toEqual([
    ['A', []],
    ['B', []],
  ]);
  expect(boardOf(parse('')).lanes).toEqual([]);
});

test('lanes: is split at commas, unescaped, with empty and repeated names dropped', () => {
  expect(lanesOf(' To do ,Doing,, Doing, Won\\, finally ')).toEqual(['To do', 'Doing', 'Won, finally']);
  expect(lanesText(['To do', 'Won, finally', 'a\\b'])).toBe('To do, Won\\, finally, a\\\\b');
  expect(lanesOf(lanesText(['To do', 'Won, finally', 'a\\b']))).toEqual(['To do', 'Won, finally', 'a\\b']);
  expect(lanesText([])).toBeUndefined();
  expect(lanesOf(lanesText(['x\\', 'two lines']))).toEqual(['x\\', 'two lines']);
  expect(lanesOf('a\\b, c')).toEqual(['a\\b', 'c']);
});

test('a blank board has three lanes, a title and a status column, and no cards', () => {
  const b = blankBoard();
  expect(write(parse(b))).toBe(b);
  // The expected text is written out by hand.
  expect(b).toBe('---\nlanes: To do, Doing, Done\n---\nTitle | Status:option\n--- | ---\n');
  expect(names(parse(b))).toEqual([
    ['To do', []],
    ['Doing', []],
    ['Done', []],
  ]);
  expect(ENGLISH_LANES).toEqual(['To do', 'Doing', 'Done']);
  // With names given in another language, the status column is still typed `option`.
  const es = blankBoard(['Por hacer', 'En curso', 'Hecho'], boardColumns({ title: 'Título', status: 'Estado' }));
  expect(es).toBe('---\nlanes: Por hacer, En curso, Hecho\n---\nTítulo | Estado:option\n--- | ---\n');
  expect(boardOf(parse(es))).toMatchObject({ laneCol: 1, titleCol: 0 });
});

test("boardDoc builds a board from a host's records, and boardOf reads it back", () => {
  const stages = ['Inbound', 'Qualifying', 'Proposal, signed', 'Won'];
  const cols = [column('Deal'), column('Stage:option'), column('Value:money')];
  const doc = boardDoc(stages, cols, [
    ['Website redesign', 'Inbound', '12000'],
    ['Annual retainer', 'Won', '48000'],
    ['Spring catalog', 'Proposal, signed', '22000'],
  ]);
  const text = write(doc);
  expect(write(parse(text))).toBe(text);
  expect(text.split('\n')[1]).toBe('lanes: Inbound, Qualifying, Proposal\\, signed, Won');
  expect(names(parse(text))).toEqual([
    ['Inbound', ['Website redesign']],
    ['Qualifying', []],
    ['Proposal, signed', ['Spring catalog']],
    ['Won', ['Annual retainer']],
  ]);
  // A move is ordinary ops, which the host can order on a server and then read back.
  const ops = moveCard(doc, 0, 'Qualifying', 0);
  expect(names(roundTrip(doc, ops))[1]).toEqual(['Qualifying', ['Website redesign']]);
  // With no lanes given, the head has none and the lanes come from the rows.
  expect(boardDoc([], cols, [['A', 'Won', '1']]).head).toEqual({});
});

test('moveCard writes the lane cell and moves the row only when needed', () => {
  const d = parse(BOARD);
  // Within a lane: Book the room after Print badges.
  const a = moveCard(d, 1, 'To do', 1);
  expect(a.map((o) => o.op)).toEqual(['rows', 'rows']);
  expect(names(roundTrip(d, a))[0]).toEqual(['To do', ['Print badges', 'Book the room']]);
  // To another lane, where the row is already between the two cards: only the cell changes.
  const b = moveCard(d, 1, 'Doing', 1);
  expect(b.map((o) => o.op)).toEqual(['cells']);
  expect(names(roundTrip(d, b)).slice(0, 2)).toEqual([
    ['To do', ['Print badges']],
    ['Doing', ['Write the brief', 'Book the room', 'Send invites']],
  ]);
  // To the first place: the row goes before the lane's first card's row.
  expect(names(roundTrip(d, moveCard(d, 1, 'Doing', 0)))[1]).toEqual(['Doing', ['Book the room', 'Write the brief', 'Send invites']]);
  // To the end of another lane: the cell changes and the row goes after the lane's last card.
  const c = moveCard(d, 0, 'Done', 5);
  expect(c.map((o) => o.op)).toEqual(['cells', 'rows', 'rows']);
  const after = roundTrip(d, c);
  expect(names(after)[1]).toEqual(['Doing', ['Send invites']]);
  expect(names(after)[2]).toEqual(['Done', ['Order food', 'Write the brief']]);
  // Into an empty lane: the row stays where it is.
  expect(names(roundTrip(d, moveCard(d, 3, 'Blocked', 0)))[3]).toEqual(['Blocked', ['Order food']]);
  // Moving a card that does not exist does nothing.
  expect(moveCard(d, 99, 'Done', 0)).toEqual([]);
});

test('a move that would reorder or lose a lane writes lanes: first', () => {
  const d = parse('Task | Status\n--- | ---\na | Todo\nb | Doing\nc | Todo\n');
  expect(names(d).map(([n]) => n)).toEqual(['Todo', 'Doing']);
  // With a moved to Doing after b, the first row would be Doing's, which would put Doing first.
  const ops = moveCard(d, 0, 'Doing', 1);
  expect(ops[0]).toEqual({ op: 'head', key: 'lanes', value: 'Todo, Doing' });
  expect(names(roundTrip(d, ops)).map(([n]) => n)).toEqual(['Todo', 'Doing']);
  // The last card leaves a lane, and the lane stays, empty.
  const one = parse('Task | Status\n--- | ---\na | Todo\nb | Doing\n');
  expect(names(roundTrip(one, moveCard(one, 1, 'Todo', 1)))).toEqual([
    ['Todo', ['a', 'b']],
    ['Doing', []],
  ]);
  expect(names(roundTrip(one, removeCard(one, 1)))).toEqual([
    ['Todo', ['a']],
    ['Doing', []],
  ]);
  // A move that does neither leaves the head alone.
  expect(moveCard(d, 2, 'Todo', 0).some((o) => o.op === 'head')).toBe(false);
});

test('moving cards leaves locked cells alone, and formulas into a moved row become #REF', () => {
  // The lock in the head, where A1 is the first row under the headings, covers two Status cells and one Task.
  const d = parse(BOARD.replace('lanes: To do, Doing, Done, Blocked', 'lanes: To do, Doing, Done, Blocked\nlock: C1:C2, A5'));
  expect(moveCard(d, 0, 'Done', 0)).toEqual([]);
  expect(moveCard(d, 1, 'Doing', 0)).toEqual([]);
  // Send invites (row 3) goes to the top of To do, above Book the room. The locked cells keep their text.
  const after = roundTrip(d, moveCard(d, 2, 'To do', 0));
  expect(names(after)[0]).toEqual(['To do', ['Send invites', 'Book the room', 'Print badges']]);
  expect(after.head.lock).toBe('C1, C3, A5');
  const locked = (x: Doc) => {
    const t = x.blocks[0] as { rows: string[][] };
    return t.rows.flatMap((row, r) => row.flatMap((v, c) => (isLocked(tableAt(x, 0)!.lock, r, c) ? [v] : []))).sort();
  };
  expect(locked(after)).toEqual(locked(d));
  // A lock on the table (`{lock=…}`) is written back to the table.
  const own = parse('Task | Status\n--- | ---\na | Todo\nb | Todo\nc | Doing\n{lock=A3}\n');
  const moved = roundTrip(own, moveCard(own, 2, 'Todo', 0));
  expect(names(moved)[0]).toEqual(['Todo', ['c', 'a', 'b']]);
  expect(write(moved)).toContain('{lock=A1}');
  // Renaming a lane leaves a card with a locked lane cell under the old name.
  expect(names(roundTrip(d, renameLane(d, 'To do', 'Next'))).map(([n, c]) => [n, c.length])).toEqual([
    ['Next', 1],
    ['Doing', 2],
    ['Done', 1],
    ['Blocked', 0],
    ['To do', 1],
  ]);
  // A formula that points into a removed and reinserted row becomes #REF, as after cut and paste.
  const f = parse('Task | Status | N:number\n--- | --- | ---\na | Todo | 1\nb | Todo | =C1+1\n');
  expect((roundTrip(f, moveCard(f, 0, 'Todo', 1)).blocks[0] as { rows: string[][] }).rows.map((r) => r[2])).toEqual(['=#REF+1', '1']);
});

// If the table has a formula into the moved row, only the inverse is checked, because the reference becomes #REF. A
// card with a locked lane cell must not move, and locked cells must keep their text.
test('for any board a moved card lands where it was sent, and the inverse restores the document', () => {
  fc.assert(
    fc.property(arbitraryBoard(), fc.nat(9), fc.nat(9), fc.nat(9), (d, which, lane, to) => {
      const v = boardOf(d);
      fc.pre(v.cards.length > 0 && v.lanes.length > 0);
      const card = v.cards[which % v.cards.length];
      const target = v.lanes[lane % v.lanes.length].name;
      const ops = moveCard(d, card.row, target, to);
      const after = applyAll(d, ops);
      expect(applyAll(after, invertAll(d, ops))).toStrictEqual(d);
      const lock = tableAt(d, v.at)!.lock;
      if (isLocked(lock, card.row, v.laneCol)) return void expect(ops).toEqual([]);
      // A locked formula stays in place, but its references into a moved row become #REF, so its text is not compared.
      const lockedCells = (x: Doc) =>
        (x.blocks[v.at] as { rows: string[][] }).rows.flatMap((row, r) => row.filter((cell, c) => isLocked(tableAt(x, v.at)!.lock, r, c) && !cell.startsWith('='))).sort();
      expect(lockedCells(after)).toEqual(lockedCells(d));
      if ((d.blocks[v.at] as { rows: string[][] }).rows.some((r) => r.some((x) => x.startsWith('=')))) return;
      const now = boardOf(after);
      const there = now.lanes.find((l) => l.name === target)!;
      const others = v.lanes.find((l) => l.name === target)!.cards.filter((c) => c.row !== card.row).length;
      expect(there.cards[Math.min(to, others)].title).toBe(card.title);
      // The lanes keep their order. The unnamed lane is left out, because it disappears when it is empty.
      const kept = (x: typeof v) => x.lanes.map((l) => l.name).filter(Boolean);
      expect(kept(now)).toEqual(kept(v));
    }),
    { numRuns: RUNS },
  );
});

/**
 * Checks ops as a host that accepts only moves would. Each must write a status cell (`cells` on the lane column, not
 * forced), write `lanes:` or the lock (`head`), or remove or insert a row. An inserted row must equal a removed one,
 * except for formulas, whose references can change. A splice is allowed only on a table that has its own lock. Returns
 * null if any op is something else.
 */
function onlyMoves(d: Doc, ops: Op[]): Op[] | null {
  const v = boardOf(d);
  const out: string[] = [];
  const key = (r: string[]) => JSON.stringify(r.map((c) => (c.startsWith('=') ? '=' : c)));
  let now = d;
  for (const op of ops) {
    if (op.op === 'cells' && (op.c !== v.laneCol || op.force || op.values.some((r) => r.length !== 1))) return null;
    if (op.op === 'head' && op.key !== 'lanes' && op.key !== 'lock') return null;
    if (op.op === 'splice' && !(now.blocks[v.at] as { a?: { kv?: { lock?: string } } }).a?.kv?.lock && !(op.blocks[0] as { a?: { kv?: { lock?: string } } }).a?.kv?.lock) return null;
    if (op.op === 'rows' && !op.rows) out.push(...(now.blocks[op.at] as { rows: string[][] }).rows.slice(op.r, op.r + op.n).map(key));
    if (op.op === 'rows' && op.rows)
      for (const r of op.rows) {
        const i = out.indexOf(key(r));
        if (i < 0) return null;
        out.splice(i, 1);
      }
    if (!['cells', 'head', 'rows', 'splice'].includes(op.op)) return null;
    now = applyAll(now, [op]);
  }
  return out.length ? null : ops;
}

test('moveBack restores the cell, the row, lanes: and the lock using only moves', () => {
  // B moves to another lane (cells, rows, rows), then along it (rows, rows), and each move is taken back.
  const d = parse('---\nlanes: To do, Doing, Done\n---\nTask | Status\n--- | ---\nA | To do\nB | Doing\nC | Doing\nD | Done\n');
  for (const ops of [moveCard(d, 1, 'Done', 1), moveCard(d, 1, 'Doing', 1), moveCards(d, [1, 2], 'To do', 0)]) {
    const back = moveBack(d, ops);
    expect(onlyMoves(applyAll(d, ops), back)).toEqual(back);
    expect(back.some((o) => o.op === 'splice')).toBe(false);
    expect(applyAll(applyAll(d, ops), back)).toStrictEqual(d);
  }
  expect(moveBack(d, moveCard(d, 1, 'Done', 1)).map((o) => o.op)).toEqual(['rows', 'rows', 'cells']);
  // lanes: goes back to what it was before the move.
  const part = parse('---\nlanes: To do\n---\nTask | Status\n--- | ---\nA | To do\nB | Doing\nC | Done\n');
  const across = moveCard(part, 1, 'Done', 1);
  expect(across[0].op).toBe('head');
  expect(applyAll(applyAll(part, across), moveBack(part, across))).toStrictEqual(part);
  // The lock is restored, both in the head and on the table.
  const head = parse(BOARD.replace('lanes: To do, Doing, Done, Blocked', 'lanes: To do, Doing, Done, Blocked\nlock: C1:C2, A5'));
  const own = parse('Task | Status\n--- | ---\na | Todo\nb | Todo\nc | Doing\n{lock=A3}\n');
  for (const [x, ops] of [
    [head, moveCard(head, 2, 'To do', 0)],
    [own, moveCard(own, 2, 'Todo', 0)],
  ] as const) {
    const back = moveBack(x, ops);
    expect(onlyMoves(applyAll(x, ops), back)).toEqual(back);
    expect(write(applyAll(applyAll(x, ops), back))).toBe(write(x));
  }
  expect(moveBack(d, [])).toEqual([]);
});

// A formula into a moved row stays #REF after the move is taken back, so tables with one compare only the other cells.
test('for any board moveBack uses only moves and restores the document', () => {
  fc.assert(
    fc.property(arbitraryBoard(), fc.nat(9), fc.nat(9), fc.nat(9), fc.boolean(), (d, which, lane, to, two) => {
      const v = boardOf(d);
      fc.pre(v.cards.length > 0 && v.lanes.length > 0);
      const card = v.cards[which % v.cards.length];
      const target = v.lanes[lane % v.lanes.length].name;
      const ops = two ? moveCards(d, [card.row, v.cards[(which + 1) % v.cards.length].row], target, to) : moveCard(d, card.row, target, to);
      const after = applyAll(d, ops);
      const back = moveBack(d, ops);
      // The move itself also passes the check for moves.
      expect(onlyMoves(d, ops)).toEqual(ops);
      expect(onlyMoves(after, back)).toEqual(back);
      const undone = applyAll(after, back);
      const cells = (x: Doc) => (x.blocks[v.at] as { rows: string[][] }).rows.map((r) => r.map((c) => (c.startsWith('=') ? '=' : c)));
      if ((d.blocks[v.at] as { rows: string[][] }).rows.some((r) => r.some((x) => x.startsWith('=')))) return void expect(cells(undone)).toEqual(cells(d));
      expect(write(undone)).toBe(write(d));
      expect(undone).toStrictEqual(d);
    }),
    { numRuns: RUNS },
  );
});

test("for any board each command's ops invert, and no named lane is lost by accident", () => {
  fc.assert(
    fc.property(arbitraryBoard(), fc.nat(9), fc.nat(9), fc.nat(5), (d, which, lane, at) => {
      const v = boardOf(d);
      fc.pre(v.lanes.length > 0);
      const name = v.lanes[lane % v.lanes.length].name;
      const row = v.cards.length ? v.cards[which % v.cards.length].row : 0;
      const all: Op[][] = [
        addCard(d, name, 'New card', at),
        addLane(d, 'Later', at),
        moveLane(d, name, at),
        setLaneLook(d, name, { width: 'narrow', color: 'blue' }),
        removeCards(d, [row, row + 1]),
        duplicateCards(d, [row]),
        setTitle(d, row, 'Renamed'),
        renameLane(d, name, 'Renamed lane'),
        removeLane(d, name),
        moveCards(d, [row, row + 1], name, at),
        pasteCards(d, name, at, 'One\nTwo\n').ops,
      ];
      for (const ops of all) roundTrip(d, ops);
      // An added card is in its lane, with a title if the table has a title column. An added lane exists. Adding a card
      // removes no lane.
      const kept = (x: Doc) =>
        boardOf(x)
          .lanes.map((l) => l.name)
          .filter(Boolean);
      if (v.titleCol >= 0)
        expect(
          boardOf(applyAll(d, all[0]))
            .lanes.find((l) => l.name === name)!
            .cards.map((c) => c.title),
        ).toContain('New card');
      expect(kept(applyAll(d, all[1]))).toContain('Later');
      for (const n of kept(d)) expect(kept(applyAll(d, all[0]))).toContain(n);
    }),
    { numRuns: RUNS },
  );
});

test("addCard adds at the lane's end or at a place, and creates a missing table", () => {
  const d = parse(BOARD);
  const a = roundTrip(d, addCard(d, 'Doing', 'Call the caterer'));
  expect(names(a)[1]).toEqual(['Doing', ['Write the brief', 'Send invites', 'Call the caterer']]);
  const b = roundTrip(d, addCard(d, 'To do', 'First', 0));
  expect(names(b)[0]).toEqual(['To do', ['First', 'Book the room', 'Print badges']]);
  // Into an empty lane: at the table's end.
  const c = roundTrip(d, addCard(d, 'Blocked', 'Waiting on legal'));
  expect(names(c)[3]).toEqual(['Blocked', ['Waiting on legal']]);
  // A new lane goes after the others.
  expect(names(roundTrip(d, addCard(d, 'Later', 'Someday'))).at(-1)).toEqual(['Later', ['Someday']]);
  // With no table one is made. Its columns have the given names, or English ones.
  const none = parse('---\nlanes: A, B\n---\n');
  const made = roundTrip(none, addCard(none, 'B', 'Hello'));
  expect(write(made)).toBe('---\nlanes: A, B\n---\nTitle | Status:option\n--- | ---\nHello | B\n');
  const french = roundTrip(none, addCard(none, 'B', 'Bonjour', undefined, { title: 'Titre', status: 'Statut' }));
  expect(write(french)).toBe('---\nlanes: A, B\n---\nTitre | Statut:option\n--- | ---\nBonjour | B\n');
});

test('the other card commands give ops that apply and invert', () => {
  const d = parse(BOARD);
  expect(names(roundTrip(d, removeCards(d, [1, 4])))[0]).toEqual(['To do', []]);
  expect(names(roundTrip(d, removeCard(d, 0)))[1]).toEqual(['Doing', ['Send invites']]);
  expect(removeCard(d, 99)).toEqual([]);
  expect(names(roundTrip(d, duplicateCards(d, [0, 2])))[1]).toEqual(['Doing', ['Write the brief', 'Send invites', 'Write the brief', 'Send invites']]);
  const t = roundTrip(d, setTitle(d, 3, '  Order   lunch '));
  expect(boardOf(t).cards.find((c) => c.row === 3)!.title).toBe('Order lunch');
  expect(setTitle(d, 3, 'Order food')).toEqual([]);
  // A table with no title column gets one, with the given name or an English one.
  const bare = parse('| Status |\n| --- |\n| Done |\n');
  expect(write(roundTrip(bare, setTitle(bare, 0, 'Pay')))).toBe('Title | Status\n--- | ---\nPay | Done\n');
  expect(write(roundTrip(bare, setTitle(bare, 0, 'Pagar', { title: 'Título', status: 'Estado' })))).toBe('Título | Status\n--- | ---\nPagar | Done\n');
  // Several cards move to another lane in order, after its cards.
  const m = roundTrip(d, moveCards(d, [1, 4], 'Done', 1));
  expect(names(m)[0]).toEqual(['To do', []]);
  expect(names(m)[2]).toEqual(['Done', ['Order food', 'Book the room', 'Print badges']]);
});

test('a card shows its cells as the Spreadsheet does, with the raw text beside', () => {
  const d = parse(BOARD);
  const badges = boardOf(d).cards.find((c) => c.row === 4)!;
  expect([badges.title, badges.raw, badges.fields]).toEqual(['Print badges', 'Print badges', [{ col: 3, name: 'Cost', raw: '=D1*2', shown: '$240.00', value: 240 }]]);
  const shown = (text: string) => boardOf(parse(text)).cards.map((c) => [c.title, c.raw, c.fields.map((f) => [f.raw, f.shown])]);
  // Escaped text ("'007", "'=1+1") shows without the apostrophe, a formula shows its value, and Markdown shows its
  // text.
  expect(shown("Task | Status | Due:date | Cost:money(GBP)\n--- | --- | --- | ---\n'007 | To do | 2027-03-01 | 5\n'=1+1 | To do | 3/2/2027 | =D1*2\n=1+1 | To do | | \n")).toEqual([
    [
      '007',
      "'007",
      [
        ['2027-03-01', '2027-03-01'],
        ['5', '£5.00'],
      ],
    ],
    [
      '=1+1',
      "'=1+1",
      [
        ['3/2/2027', '2027-03-02'],
        ['=D1*2', '£10.00'],
      ],
    ],
    ['2', '=1+1', []],
  ]);
  expect(shown('---\ncurrency: €\n---\nTask:rich | Status | Cost:money\n--- | --- | ---\n**Launch** the _site_ | Doing | 1200\n\\=1+1 | Doing |\n')).toEqual([
    ['Launch the site', '**Launch** the _site_', [['1200', '€1,200.00']]],
    ['=1+1', '\\=1+1', []],
  ]);
  // With no text column, the title is the first other column, formatted by its type.
  expect(shown("Cost:money | Status\n--- | ---\n120 | To do\n'130 | To do\n")).toEqual([
    ['$120.00', '120', []],
    ['130', "'130", []],
  ]);
});

test('setTitle and addCard escape text that would read as a number or formula', () => {
  const d = parse(BOARD);
  const titled = (x: Doc, row: number) => boardOf(x).cards.find((c) => c.row === row)!;
  const a = roundTrip(d, setTitle(d, 0, '007'));
  expect([titled(a, 0).title, titled(a, 0).raw]).toEqual(['007', "'007"]);
  const b = roundTrip(d, setTitle(d, 0, '=1+1'));
  expect([titled(b, 0).title, titled(b, 0).raw]).toEqual(['=1+1', "'=1+1"]);
  // Text that needs no escape is written as it is. Setting the title a card already shows writes nothing.
  expect(setTitle(d, 0, 'Plain words')).toEqual([{ op: 'cells', at: 0, r: 0, c: 0, values: [['Plain words']] }]);
  expect(setTitle(a, 0, '007')).toEqual([]);
  const c = roundTrip(d, addCard(d, 'Done', '=SUM(1)'));
  expect(boardOf(c).lanes[2].cards.map((x) => [x.title, x.raw])).toEqual([
    ['Order food', 'Order food'],
    ['=SUM(1)', "'=SUM(1)"],
  ]);
  // A rich title column uses Markdown's own escapes.
  const rich = parse('Task:rich | Status\n--- | ---\n**Old** | Doing\n');
  const r = roundTrip(rich, setTitle(rich, 0, '=1+1 *not bold*'));
  expect([titled(r, 0).title, titled(r, 0).raw]).toEqual(['=1+1 *not bold*', '\\=1+1 \\*not bold\\*']);
  // A money column as the title shows formatted values, and typed text is written as text.
  const money = parse('Cost:money | Status\n--- | ---\n120 | To do\n');
  expect(titled(money, 0).title).toBe('$120.00');
  expect(setTitle(money, 0, '$120.00')).toEqual([]);
  const m = roundTrip(money, setTitle(money, 0, '130'));
  expect([titled(m, 0).title, write(m)]).toEqual(['130', "Cost:money | Status\n--- | ---\n'130 | To do\n"]);
  expect(titled(roundTrip(money, addCard(money, 'To do', 'Call back')), 1).title).toBe('Call back');
  // The same when the command creates the table or the title column.
  const none = parse('---\nlanes: A\n---\n');
  expect(write(roundTrip(none, addCard(none, 'A', '007')))).toBe("---\nlanes: A\n---\nTitle | Status:option\n--- | ---\n'007 | A\n");
  const bare = parse('| Status |\n| --- |\n| Done |\n');
  expect(write(roundTrip(bare, setTitle(bare, 0, '2027-03-01')))).toBe('Title | Status\n--- | ---\n2027-03-01 | Done\n');
  expect(write(roundTrip(bare, setTitle(bare, 0, '1e5')))).toBe("Title | Status\n--- | ---\n'1e5 | Done\n");
});

test('for any text and title column type, a card shows the text it was given', () => {
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
  fc.assert(
    fc.property(arbitraryWords(), fc.constantFrom(...ALL_TYPES), fc.nat(1), (words, type, at) => {
      const d = boardDoc(['To do', 'Done'], [{ name: 'Task', type }, column('Status:option')], [['Old', 'To do']]);
      expect(boardOf(d).titleCol).toBe(0);
      const after = roundTrip(d, addCard(d, 'To do', words, at));
      const made = boardOf(after).lanes[0].cards[at];
      expect(made.title).toBe(flat(words));
      // The written text reads back as the same document with the same title.
      const text = write(after);
      expect(write(parse(text))).toBe(text);
      expect(boardOf(parse(text)).lanes[0].cards[at].title).toBe(flat(words));
      // The same after a retitle, and after a split for both halves.
      expect(boardOf(roundTrip(d, setTitle(d, 0, words))).cards[0].title).toBe(flat(words));
      const cut = Math.floor(words.length / 2);
      const head = setTitle(d, 0, words.slice(0, cut));
      const split = roundTrip(d, [...head, ...addCard(applyAll(d, head), 'To do', words.slice(cut), 1)]);
      expect(boardOf(split).lanes[0].cards.map((c) => c.title)).toEqual([flat(words.slice(0, cut)), flat(words.slice(cut))]);
    }),
    { numRuns: RUNS },
  );
});

test('setCells writes the changed cells on one line, but no lane or locked cell', () => {
  const d = parse(BOARD);
  const ops = setCells(d, 0, { 0: 'Write the  brief', 1: 'Ana\nLee ', 2: 'Done', 3: '120' });
  expect(ops).toEqual([{ op: 'cells', at: 0, r: 0, c: 1, values: [['Ana Lee']] }]);
  expect((roundTrip(d, ops).blocks[0] as { rows: string[][] }).rows[0]).toEqual(['Write the brief', 'Ana Lee', 'Doing', '120']);
  expect(setCells(d, 99, { 1: 'x' })).toEqual([]);
  expect(setCells(d, 0, { 9: 'x' })).toEqual([]);
  const locked = parse(BOARD.replace('lanes: To do, Doing, Done, Blocked', 'lanes: To do, Doing, Done, Blocked\nlock: B1'));
  expect((applyAll(locked, setCells(locked, 0, { 1: 'Bo', 3: '99' })).blocks[0] as { rows: string[][] }).rows[0]).toEqual(['Write the brief', 'Ana', 'Doing', '99']);
});

test('lanes are added, moved, renamed and deleted through lanes: and the cells', () => {
  const d = parse(BOARD);
  expect(roundTrip(d, addLane(d, 'Review', 2)).head.lanes).toBe('To do, Doing, Review, Done, Blocked');
  expect(addLane(d, 'Doing')).toEqual([]);
  expect(roundTrip(d, moveLane(d, 'Blocked', 0)).head.lanes).toBe('Blocked, To do, Doing, Done');
  expect(moveLane(d, 'To do', 0)).toEqual([]);
  const r = roundTrip(d, renameLane(d, 'Doing', 'In progress'));
  expect(names(r)[1]).toEqual(['In progress', ['Write the brief', 'Send invites']]);
  expect(r.head.lanes).toBe('To do, In progress, Done, Blocked');
  expect(renameLane(d, 'Doing', '  ')).toEqual([]);
  // Renaming a lane to another lane's name joins the two.
  expect(names(roundTrip(d, renameLane(d, 'To do', 'Done')))).toEqual([
    ['Done', ['Book the room', 'Order food', 'Print badges']],
    ['Doing', ['Write the brief', 'Send invites']],
    ['Blocked', []],
  ]);
  // Naming the unnamed lane writes its cards' cells.
  const loose = parse('Task | Stage\n--- | ---\na | Won\nb | \n');
  expect(names(roundTrip(loose, renameLane(loose, '', 'Open')))).toEqual([
    ['Won', ['a']],
    ['Open', ['b']],
  ]);
  const gone = roundTrip(d, removeLane(d, 'Doing'));
  expect(names(gone)).toEqual([
    ['To do', ['Book the room', 'Print badges']],
    ['Done', ['Order food']],
    ['Blocked', []],
  ]);
});

test('pasteCards matches columns by name, or makes a card from each line of text', () => {
  const d = parse(BOARD);
  const copied = write({ head: {}, blocks: [cardsTable(d, [3, 0])] });
  expect(copied).toBe('Task | Owner | Status:option | Cost:money\n--- | --- | --- | ---\nOrder food | Cy | Done | 300\nWrite the brief | Ana | Doing | 120\n');
  const p = pasteCards(d, 'Blocked', 0, copied);
  expect(p.n).toBe(2);
  expect(names(roundTrip(d, p.ops))[3]).toEqual(['Blocked', ['Order food', 'Write the brief']]);
  const w = pasteCards(d, 'To do', 1, 'Buy pens\n\nBuy paper\n');
  expect(names(roundTrip(d, w.ops))[0]).toEqual(['To do', ['Book the room', 'Buy pens', 'Buy paper', 'Print badges']]);
  // Columns of another table match by name, and its title column goes to this title column.
  const other = pasteCards(d, 'Done', 9, 'Name | Cost:money\n--- | ---\nGlue | 3\n');
  const row = boardOf(applyAll(d, other.ops)).lanes[2].cards[1];
  expect([row.title, row.fields.map((f) => f.raw)]).toEqual(['Glue', ['3']]);
  expect(pasteCards(d, 'Done', 0, '')).toEqual({ ops: [], n: 0 });
  // A pasted title looks the same as in its source. A column matched by name copies the raw cell. A title taken from
  // the other table's title column, or from a line of text, is written as text.
  const quoted = (text: string) => boardOf(applyAll(d, pasteCards(d, 'Blocked', 0, text).ops)).lanes[3].cards.map((c) => [c.title, c.raw]);
  expect(quoted("Task | Status\n--- | ---\n'007 | x\n")).toEqual([['007', "'007"]]);
  expect(quoted("Name | Cost:money\n--- | ---\n'007 | 3\n=1+1 | 4\n")).toEqual([
    ['007', "'007"],
    ['2', "'2"],
  ]);
  expect(quoted('007\n=1+1\n')).toEqual([
    ['007', "'007"],
    ['=1+1', "'=1+1"],
  ]);
  // With no table one is made, with the given names.
  const none = parse('---\nlanes: A\n---\n');
  const born = pasteCards(none, 'A', 0, 'One\nTwo\n', { title: 'Titel', status: 'Status' });
  expect(write(roundTrip(none, born.ops))).toBe('---\nlanes: A\n---\nTitel | Status:option\n--- | ---\nOne | A\nTwo | A\n');
});

const PIPELINE = [
  '---',
  'lanes: Inbound, Proposal, Won',
  '---',
  'Deal | Stage:option | Company | Owner | Value:money | Close:date | Seats:number | Hot:check | Notes',
  '--- | --- | --- | --- | --- | --- | --- | --- | ---',
  'Website | Inbound | Hudson Bakery | Maya Patel | 12000 | 2026-12-15 | 3 | x | Call back',
  'Office move | Inbound | Greenpoint Dental | Leo Brooks | 8500.5 | 2027-01-10 | | |',
  'Retainer | Proposal | Harbor Law | Maya Patel | =E1*2 | | | |',
  'Catalog | Won | Bowery | Sam Okafor | lots | | | |',
  '',
].join('\n');

test('by default a card shows at most four fields, chosen by name and type', () => {
  const v = boardOf(parse(PIPELINE));
  expect(cardFieldsOf(v)).toEqual([
    { col: 2, as: 'line' },
    { col: 3, as: 'person' },
    { col: 4, as: 'money' },
    { col: 5, as: 'date' },
    { col: 6, as: 'badge' },
  ]);
  // Hot and Notes are past the limit and left out. A board with only a title and a status shows the title alone.
  expect(cardFieldsOf(boardOf(parse(blankBoard())))).toEqual([]);
  // A column named Owner, Author or Assignee is a person. Text columns after the first show as a name and a value.
  expect(cardFieldsOf(boardOf(parse('Task | Status | Author | Where\n--- | --- | --- | ---\n')))).toEqual([
    { col: 2, as: 'person' },
    { col: 3, as: 'line' },
  ]);
});

test("a host chooses a card's fields by name or index, and invalid ones are dropped", () => {
  const v = boardOf(parse(PIPELINE));
  expect(
    cardFieldsOf(v, [
      { column: 'value' },
      { column: 'Company', as: 'line' },
      { column: 'Notes', as: 'line' },
      { column: 'Stage' },
      { column: 'Deal' },
      { column: 'Nowhere' },
      { column: 3, as: 'badge' },
      { column: 'Value', as: 'text' },
    ]),
  ).toEqual([
    { col: 4, as: 'money' },
    { col: 2, as: 'line' },
    { col: 8, as: 'text' },
    { col: 3, as: 'badge' },
  ]);
  expect(cardFieldsOf(v, [])).toEqual([]);
});

test('a lane sums its first money column, formulas included, and skips non-numbers', () => {
  const v = boardOf(parse(PIPELINE));
  expect(moneyColumn(v)).toBe(4);
  expect(v.lanes.map((_, i) => laneSum(v, i, 4))).toEqual([20500.5, 24000, 0]);
  expect(moneyColumn(boardOf(parse(blankBoard())))).toBe(-1);
  // A card holds its whole evaluated row, so that a table of the cards can be made from them.
  expect(v.cards[0].values.slice(0, 5)).toEqual(['Website', 'Inbound', 'Hudson Bakery', 'Maya Patel', 12000]);
  expect(typeof v.cards[0].values[5]).toBe('number');
});

test("setting a lane cell moves the card to that lane's end", () => {
  const d = parse(PIPELINE);
  const moved = roundTrip(d, setCell(d, 0, 1, 'Won'));
  expect(names(moved)).toEqual([
    ['Inbound', ['Office move']],
    ['Proposal', ['Retainer']],
    ['Won', ['Catalog', 'Website']],
  ]);
  expect(names(roundTrip(d, setCell(d, 1, 1, 'Lost')))[3]).toEqual(['Lost', ['Office move']]);
  expect(boardOf(roundTrip(d, setCell(d, 2, 0, '007'))).cards.find((c) => c.row === 2)!.title).toBe('007');
  expect(boardOf(roundTrip(d, setCell(d, 2, 4, '9000'))).lanes[1].cards[0].values[4]).toBe(9000);
  expect(setCell(d, 0, 1, 'Inbound')).toEqual([]);
  expect(setCell(d, 99, 2, 'x')).toEqual([]);
});

test('for any board the fields have no repeats, no lane or title, and one line at most', () => {
  fc.assert(
    fc.property(arbitraryBoard(), (d) => {
      const v = boardOf(d);
      const f = cardFieldsOf(v);
      const cols = f.map((x) => x.col);
      expect(new Set(cols).size).toBe(cols.length);
      expect(cols).not.toContain(v.laneCol);
      expect(cols).not.toContain(v.titleCol);
      expect(f.filter((x) => x.as === 'line').length).toBeLessThanOrEqual(1);
    }),
    { numRuns: RUNS },
  );
});

test('lane-looks: reads in any order and case, and is written in canonical form', () => {
  expect(laneLooksOf(undefined)).toStrictEqual({});
  expect(laneLooksOf('Doing=narrow, Won = Green WIDE, Lost=collapsed gray, Odd\\, one=blue, A\\=B=teal, Nothing=, Plain=normal, Doing=red, =amber, Who knows')).toStrictEqual({
    Doing: { width: 11 },
    Won: { width: 24, color: 'green' },
    Lost: { collapsed: true, color: 'gray' },
    'Odd, one': { color: 'blue' },
    'A=B': { color: 'teal' },
  });
  expect(laneLooksText({ Doing: { width: 'narrow' }, 'Odd, one': { color: 'blue', collapsed: true, width: 'normal' }, 'A=B': {}, '': { color: 'red' }, 'Back\\slash': { color: 'Amber' } })).toBe(
    'Doing=11, Odd\\, one=collapsed blue, Back\\\\slash=amber',
  );
  expect(laneLooksText({})).toBeUndefined();
  // Reading the written form gives the same looks.
  const looks = { Doing: { width: 13 }, 'A=B, or so': { collapsed: true, color: 'violet' } };
  expect(laneLooksOf(laneLooksText(looks))).toStrictEqual(looks);
});

test("a lane's width is a whole number of rem from 8 to 36, or an old word", () => {
  // A number, with or without "rem", is rounded to a whole rem and clamped to the limits.
  expect(laneLooksOf('A=23, B=12rem gray, C=3, D=99, E=19.6, F=wide, G=narrow blue, H=normal, I=0')).toStrictEqual({
    A: { width: 23 },
    B: { width: 12, color: 'gray' },
    C: { width: 8 },
    D: { width: 36 },
    E: { width: 20 },
    F: { width: 24 },
    G: { width: 11, color: 'blue' },
  });
  expect([laneRem('narrow'), laneRem('normal'), laneRem('wide'), laneRem(undefined), laneRem('blue'), laneRem(17), laneRem(-4)]).toStrictEqual([
    11,
    undefined,
    24,
    undefined,
    undefined,
    17,
    undefined,
  ]);
  expect(LANE_REM).toStrictEqual({ narrow: 11, normal: 17, wide: 24 });
  // The width is written as a number even when it was read as a word.
  expect(laneLooksText({ A: { width: 'wide' }, B: { width: 23, collapsed: true }, C: { width: 'normal', color: 'teal' } })).toBe('A=24, B=23 collapsed, C=teal');
  const d = parse(BOARD.replace('lanes: To do, Doing, Done, Blocked', 'lanes: To do, Doing, Done, Blocked\nlane-looks: Doing=wide'));
  expect(boardOf(d).looks).toStrictEqual({ Doing: { width: 24 } });
  expect(roundTrip(d, setLaneLook(d, 'Doing', { width: 23 })).head['lane-looks']).toBe('Doing=23');
  // A dragged width folds the lane under 5rem and becomes 8 under 10rem. Otherwise it is rounded, with a maximum of 36.
  // A folded lane opens past 8.
  expect([4.9, 5, 9.9, 10, 23.4, 40].map((r) => shapedLook(r))).toStrictEqual([
    { width: LANE_MIN, collapsed: true },
    { width: 8, collapsed: false },
    { width: 8, collapsed: false },
    { width: 10, collapsed: false },
    { width: 23, collapsed: false },
    { width: LANE_MAX, collapsed: false },
  ]);
  expect([7.9, 8, 12].map((r) => shapedLook(r, true))).toStrictEqual([
    { width: 8, collapsed: true },
    { width: 8, collapsed: false },
    { width: 12, collapsed: false },
  ]);
});

test("a lane's look follows a rename, goes with a delete, and is written by boardDoc", () => {
  const d = parse(BOARD);
  expect(boardOf(d).looks).toStrictEqual({});
  const narrow = roundTrip(d, setLaneLook(d, 'Doing', { width: 'narrow' }));
  expect(narrow.head['lane-looks']).toBe('Doing=11');
  expect(boardOf(narrow).looks).toStrictEqual({ Doing: { width: 11 } });
  const two = roundTrip(narrow, setLaneLook(narrow, 'Done', { color: 'green', collapsed: true }));
  expect(two.head['lane-looks']).toBe('Doing=11, Done=collapsed green');
  // The look is replaced whole, so a missing field is cleared. Setting the same look, or the look of a lane that does
  // not exist, does nothing.
  const re = roundTrip(two, setLaneLook(two, 'Doing', { color: 'blue' }));
  expect(re.head['lane-looks']).toBe('Doing=blue, Done=collapsed green');
  expect(setLaneLook(re, 'Doing', { color: 'blue' })).toEqual([]);
  expect(setLaneLook(re, 'Nowhere', { color: 'blue' })).toEqual([]);
  expect(setLaneLook(re, '', { color: 'blue' })).toEqual([]);
  const gone = roundTrip(re, setLaneLook(re, 'Doing', null));
  expect(gone.head['lane-looks']).toBe('Done=collapsed green');
  expect(roundTrip(gone, setLaneLook(gone, 'Done', { width: 'normal', collapsed: false, color: '' })).head['lane-looks']).toBeUndefined();
  // The look follows its lane.
  expect(roundTrip(two, renameLane(two, 'Doing', 'In progress')).head['lane-looks']).toBe('In progress=11, Done=collapsed green');
  expect(roundTrip(two, renameLane(two, 'Doing', 'Done')).head['lane-looks']).toBe('Done=collapsed green');
  expect(roundTrip(two, renameLane(two, 'Done', 'Blocked')).head['lane-looks']).toBe('Doing=11, Blocked=collapsed green');
  expect(roundTrip(two, removeLane(two, 'Done')).head['lane-looks']).toBe('Doing=11');
  expect(roundTrip(two, removeLane(two, 'Doing')).head['lane-looks']).toBe('Done=collapsed green');
  expect(roundTrip(two, moveLane(two, 'Done', 0)).head['lane-looks']).toBe('Doing=11, Done=collapsed green');
  // boardDoc writes the looks it is given and leaves out plain ones.
  const doc = boardDoc(['Inbound', 'Won'], boardColumns(), [], { Won: { color: 'green' }, Inbound: {} });
  expect(doc.head).toStrictEqual({ lanes: 'Inbound, Won', 'lane-looks': 'Won=green' });
  expect(boardOf(doc).looks).toStrictEqual({ Won: { color: 'green' } });
  expect(boardDoc(['Inbound'], boardColumns()).head).toStrictEqual({ lanes: 'Inbound' });
});

test('a lane named with "=" keeps its name when a card before it goes', () => {
  let doc = parse('');
  doc = applyAll(doc, addCard(doc, 'To do', 'One'));
  doc = applyAll(doc, addCard(doc, '=B1', 'Two'));
  expect(boardOf(doc).lanes.map((l) => l.name)).toEqual(['To do', '=B1']);
  doc = applyAll(doc, removeCard(doc, 0));
  expect(boardOf(doc).lanes.map((l) => [l.name, l.cards.length])).toEqual([
    ['To do', 0],
    ['=B1', 1],
  ]);
});
