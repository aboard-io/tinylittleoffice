// The npm package `tinylittleoffice` (packages/doc) as a program installs it: built (npm run build:cli and build:lib),
// packed, installed from the tarball into a separate folder, and run there. Node does not strip types under
// node_modules, so this checks that the package has runnable code. Also checked: the type declarations, against a small
// TypeScript program. The editors, the kit and the Board's page file need a browser, so here only their files and
// exports are checked. The tests that run them are test/browser/editors.test.ts, kit.test.ts and board.test.ts.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { request } from 'node:http';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { domNames, exportsOf, importsOf } from './lints.ts';
import { runStarter, type Starter } from './starter-app.ts';

const ROOT = resolve(import.meta.dirname, '..');
const PKG = join(ROOT, 'packages/doc');
const pkg = JSON.parse(readFileSync(join(PKG, 'package.json'), 'utf8'));

test("the package has the site's version, its name, both commands, no dependencies", () => {
  expect(pkg.name).toBe('tinylittleoffice');
  expect(pkg.private).toBeUndefined();
  expect(pkg.version).toBe(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version);
  expect(pkg.bin).toStrictEqual({ tinylittleoffice: 'dist/tinyoffice.js', tinyoffice: 'dist/tinyoffice.js' });
  expect(pkg.dependencies).toBeUndefined();
  expect(pkg.files).toEqual(expect.arrayContaining(['dist/tinyoffice.js', 'dist/api.js', 'dist/skill', 'examples', 'schema', 'starter', 'README.md']));
  // The license must be in the package, the same as the repository's. npm packs a LICENSE whatever `files` says.
  expect(readFileSync(join(PKG, 'LICENSE'), 'utf8')).toBe(readFileSync(join(ROOT, 'LICENSE'), 'utf8'));
});

test("the package exports the library's entry points, each with its types", () => {
  // The types come first in each entry, because TypeScript reads the conditions in order (tsconfig.lib.json writes
  // them).
  expect(pkg.exports).toStrictEqual({
    '.': { types: './dist/types/api.d.ts', default: './dist/api.js' },
    './doc': { types: './dist/types/kernel.d.ts', default: './dist/doc.js' },
    './commands': { types: './dist/types/commands.d.ts', default: './dist/commands.js' },
    './editors': { types: './dist/types/editors.d.ts', default: './dist/editors.js' },
    // The kit is the editors' file with its own declarations, so that an outside app shares one Lit and one registry
    // with it.
    './kit': { types: './dist/types/kit.d.ts', default: './dist/editors.js' },
    // The Board: for a page (its definition, its editor, registerBoard), its model alone for a server, and its
    // stylesheet.
    './board': { types: './dist/types/board.d.ts', default: './dist/board.js' },
    './board/model': { types: './dist/types/apps/board/model.d.ts', default: './dist/board-model.js' },
    './editors.css': { types: './editors.css.d.ts', default: './dist/editors.css' },
    './board.css': { types: './board.css.d.ts', default: './dist/board.css' },
    './examples/*.json': './examples/*.json',
    './package.json': './package.json',
  });
  expect(pkg.files).toEqual(expect.arrayContaining(['dist/doc.js', 'dist/commands.js', 'dist/editors.js', 'dist/editors.css', 'editors.css.d.ts', 'dist/editors', 'dist/fonts', 'dist/types']));
  expect(pkg.files).toEqual(expect.arrayContaining(['dist/board.js', 'dist/board-model.js', 'dist/board.css', 'board.css.d.ts']));
  // The kernel and the commands have no side effects. The editors define elements, and the stylesheet styles the page.
  expect(pkg.sideEffects).not.toContain('./dist/doc.js');
  expect(pkg.sideEffects).not.toContain('./dist/commands.js');
  expect(pkg.sideEffects).not.toContain('./dist/board-model.js');
  expect(pkg.sideEffects).toEqual(expect.arrayContaining(['./dist/editors.js', './dist/editors.css', './dist/editors/*', './dist/board.js', './dist/board.css']));
});

test('packed and installed elsewhere, its commands and entry points work', { timeout: 180_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'tlo-npm-'));
  try {
    const npm = (args: string[], cwd: string) => execFileSync('npm', [...args, '--cache', join(dir, 'cache'), '--no-audit', '--no-fund', '--loglevel=error'], { cwd, encoding: 'utf8' });
    execFileSync('npm', ['run', '-s', 'build:cli'], { cwd: ROOT, stdio: 'ignore' });
    execFileSync('npm', ['run', '-s', 'build:lib'], { cwd: ROOT, stdio: 'ignore' });
    const tgz = npm(['pack', '--pack-destination', dir], PKG).trim().split('\n').pop()!;
    const app = join(dir, 'app');
    execFileSync('mkdir', [app]);
    writeFileSync(join(app, 'package.json'), '{ "name": "agent", "private": true, "type": "module" }\n');
    npm(['install', '--offline', join(dir, tgz)], app);
    const bin = join(app, 'node_modules/.bin/tinylittleoffice');
    expect(readFileSync(join(app, 'node_modules/tinylittleoffice/LICENSE'), 'utf8')).toContain('MIT License');
    const sheet = JSON.parse(readFileSync(join(app, 'node_modules/tinylittleoffice/examples/sheet.json'), 'utf8'));
    writeFileSync(join(app, 'money.tlo'), `---\napp: sheet\n---\n${sheet.shapes[0].text}`);
    expect(execFileSync(bin, ['lint', join(app, 'money.tlo')], { encoding: 'utf8' })).toBe('');
    expect(execFileSync(bin, ['example', 'sheet', 'money'], { encoding: 'utf8' })).toContain('The lint: clean');
    expect(execFileSync(join(app, 'node_modules/.bin/tinyoffice'), ['shapes', 'diagram'], { encoding: 'utf8' })).toContain('venn');
    // The skill's folder is in the package, as `npm run skill` wrote it, and can be installed from there.
    const files = [
      'SKILL.md',
      ...readdirSync(join(ROOT, 'skill/tinyoffice/references'))
        .sort()
        .map((f) => `references/${f}`),
    ];
    expect(execFileSync(bin, ['skill'], { encoding: 'utf8' })).toBe(readFileSync(join(ROOT, 'skill/tinyoffice/SKILL.md'), 'utf8'));
    expect(
      execFileSync(bin, ['skill', '--into', join(app, 'skills')], { encoding: 'utf8' })
        .trim()
        .split('\n'),
    ).toStrictEqual(files.map((f) => join(app, 'skills/tinyoffice', f)));
    for (const f of files) expect(readFileSync(join(app, 'skills/tinyoffice', f), 'utf8'), f).toBe(readFileSync(join(ROOT, 'skill/tinyoffice', f), 'utf8'));
    expect(readdirSync(join(app, 'node_modules/tinylittleoffice/dist/skill/tinyoffice')).sort()).toStrictEqual(['SKILL.md', 'references']);
    // The tools for a model, from the built file: a document is made and read back by its ref.
    const calls = [
      ['tools/call', { name: 'doc_make', arguments: { app: 'write', text: 'Hello\n' } }],
      ['tools/call', { name: 'doc_read', arguments: { link: 'd1' } }],
    ].map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    const answers = execFileSync(bin, ['mcp'], { input: calls.join('\n'), encoding: 'utf8' })
      .trim()
      .split('\n');
    expect(JSON.parse(answers[1]).result.structuredContent).toMatchObject({ app: 'write', total: 1, text: 'Hello\n' });
    // The command line's own file is small, because it imports the apps and the messages from api.js.
    expect(statSync(join(app, 'node_modules/tinylittleoffice/dist/tinyoffice.js')).size).toBeLessThan(250_000);
    const made = execFileSync(process.execPath, ['--input-type=module', '-e', "import { link, read } from 'tinylittleoffice'; console.log(read(link('outline', '- [ ] Milk\\n')).text)"], {
      cwd: app,
      encoding: 'utf8',
    });
    expect(made).toBe('- [ ] Milk\n\n');
    // The kernel in a program that keeps documents: parse, apply an op, write, read back, and undo with the inverse.
    const kernel = [
      "import { parse, apply, applyAll, invert, write } from 'tinylittleoffice/doc';",
      "const doc = parse('# Plan\\n\\nShip it.\\n');",
      "const op = { op: 'text', at: 1, from: 0, to: 4, runs: [{ t: 'Sail' }] };",
      'const next = apply(doc, op);',
      'console.log(JSON.stringify([write(next), write(parse(write(next))), write(applyAll(next, invert(doc, op)))]));',
    ].join('\n');
    expect(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', kernel], { cwd: app, encoding: 'utf8' }))).toStrictEqual([
      '# Plan\n\nSail it.\n',
      '# Plan\n\nSail it.\n',
      '# Plan\n\nShip it.\n',
    ]);
    // Tracked changes from the kernel's file, for a server: it tracks two people's versions, describes each change, and
    // makes the edit that rejects one. The file imports nothing and uses no browser global (docs/library.md).
    const docJs = readFileSync(join(app, 'node_modules/tinylittleoffice/dist/doc.js'), 'utf8');
    expect(importsOf(docJs)).toStrictEqual([]);
    expect(domNames(docJs)).toStrictEqual([]);
    const tracking = [
      "import { applyAll, changesOf, diffLines, parse, rejectOps, track, trackOn, write } from 'tinylittleoffice/doc';",
      "const versions = [{ author: 'a@x.co', text: 'Due in 30 days.\\n', hash: 'v0' }, { author: 'b@x.co', text: 'Due in 45 days, net.\\n', hash: 'v1' }];",
      'const tracked = track(versions);',
      "const typing = trackOn(tracked, { author: 'b@x.co', text: 'Due in 45 days, net 30.\\n', hash: 'v2' }, 2);",
      'const now = parse(versions[1].text);',
      "const back = write(applyAll(now, rejectOps(tracked, now.blocks, ['v1:0'])));",
      "console.log(JSON.stringify([changesOf(tracked).map((c) => [c.author, c.put, c.took]), changesOf(typing).length, back, diffLines(['a', 'b'], ['b']).map((c) => c.kind)]));",
    ].join('\n');
    expect(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', tracking], { cwd: app, encoding: 'utf8' }))).toStrictEqual([
      [
        ['b@x.co', '45', '30'],
        ['b@x.co', ', net', ''],
      ],
      2,
      'Due in 30 days, net.\n',
      ['-', ' '],
    ]);
    // The commands in a program: the file imports nothing and uses no browser global (vite.lib.config.ts replaces the
    // registry's checks for a page). A command is declared, offered as a tool to the actor it names, labeled in English
    // with no setup, and documented.
    const commandsJs = readFileSync(join(app, 'node_modules/tinylittleoffice/dist/commands.js'), 'utf8');
    expect(importsOf(commandsJs)).toStrictEqual([]);
    expect(domNames(commandsJs)).toStrictEqual([]);
    const commands = [
      "import { command, register, registered, tools, docsOf } from 'tinylittleoffice/commands';",
      "const input = { type: 'object', properties: { company: { type: 'string' } } };",
      "register([command({ id: 'records.create', scope: 'records', label: 'bar-bold', where: ['keys-only'], input, who: ['team'], does: () => 1 })]);",
      "console.log(JSON.stringify([tools(registered(), 'team'), tools(registered(), 'guest'), docsOf(registered()).includes('- Scope: `records`')]));",
    ].join('\n');
    expect(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', commands], { cwd: app, encoding: 'utf8' }))).toStrictEqual([
      [{ name: 'records.create', description: 'Bold', inputSchema: { type: 'object', properties: { company: { type: 'string' } } } }],
      [],
      true,
    ]);
    // The Board's model on a server, such as a CRM's pipeline. The file imports only the package's kernel and uses no
    // browser global. A board is made from records and read back, and a moved card is read back from its ops as a move.
    const boardModelJs = readFileSync(join(app, 'node_modules/tinylittleoffice/dist/board-model.js'), 'utf8');
    expect(importsOf(boardModelJs).map((i) => i.spec)).toStrictEqual(['./doc.js']);
    expect(domNames(boardModelJs)).toStrictEqual([]);
    const boardModel = [
      "import { boardDoc, boardOf, moveBack, moveCard, blankBoard } from 'tinylittleoffice/board/model';",
      "import { applyAll, column, write } from 'tinylittleoffice/doc';",
      "const doc = boardDoc(['Inbound', 'Won'], [column('Deal'), column('Stage:option')], [['Website', 'Inbound'], ['Retainer', 'Won']]);",
      "const ops = moveCard(doc, 0, 'Won', 1);",
      'const after = applyAll(doc, ops);',
      'const back = moveBack(doc, ops);',
      'console.log(JSON.stringify([write(doc), boardOf(after).lanes.map((l) => [l.name, l.cards.map((c) => c.title)]), blankBoard(), back.map((o) => o.op), write(applyAll(after, back)) === write(doc)]));',
    ].join('\n');
    expect(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', boardModel], { cwd: app, encoding: 'utf8' }))).toStrictEqual([
      '---\nlanes: Inbound, Won\n---\nDeal | Stage:option\n--- | ---\nWebsite | Inbound\nRetainer | Won\n',
      [
        ['Inbound', []],
        ['Won', ['Retainer', 'Website']],
      ],
      '---\nlanes: To do, Doing, Done\n---\nTitle | Status:option\n--- | ---\n',
      ['rows', 'rows', 'cells'],
      true,
    ]);
    // The types, for a TypeScript program. A file that imports from all entry points must compile under strict, and a
    // second file that misuses each must fail with the expected errors, which shows that the names are not all `any`.
    // skipLibCheck is on, as in most projects, because the declarations refer to Lit's and Lucide's types. Those
    // packages are bundled in editors.js and not installed, so their types read as any.
    const tsconfig = (files: string[]) => ({
      compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'bundler', lib: ['ES2022', 'DOM'], types: [], strict: true, skipLibCheck: true, noEmit: true },
      files,
    });
    // The README's example of mount, compiled with the rest, so that it matches what mount returns.
    const shown = readFileSync(join(PKG, 'README.md'), 'utf8').match(/^const .+ = await mount\(.+$/m)?.[0];
    expect(shown).toBeDefined();
    // The kit's declarations refer to Lit's types (its DocElement is a LitElement). So an outside app installs lit, at
    // the kit's version, only for its types, and imports Lit from the kit at run time (docs/library.md). Here it is
    // linked from this checkout.
    symlinkSync(join(ROOT, 'node_modules/lit'), join(app, 'node_modules/lit'), 'dir');
    writeFileSync(join(app, 'tsconfig.json'), JSON.stringify(tsconfig(['use.ts'])));
    writeFileSync(join(app, 'tsconfig.bad.json'), JSON.stringify(tsconfig(['use.ts', 'bad.ts'])));
    writeFileSync(
      join(app, 'use.ts'),
      [
        "import { link } from 'tinylittleoffice';",
        "import { apply, parse, write, type Doc, type Op } from 'tinylittleoffice/doc';",
        "import { command, register, tools, type Command } from 'tinylittleoffice/commands';",
        "import { mount, type Mounted } from 'tinylittleoffice/editors';",
        "import { DocElement, addStrings, defineApp, html, registerApp, t, type AppDef, type GhostAt, type SheetMark } from 'tinylittleoffice/kit';",
        "import { COLORS, changesOf, ghostsOf, paint, pinComments, rejectOps, track, wordsOf, type Change, type Drawing, type Ghost, type Mention, type Pinned, type Step } from 'tinylittleoffice/kit';",
        "import { rejectOps as rejectOn, track as trackOnServer, type Tracked } from 'tinylittleoffice/doc';",
        "import { pickTemplate, type Crumb, type PickedTemplate, type RecordOption, type RecordSearch, type RecordValue, type RowAction, type RowActionPick, type RowChange, type SearchHit, type SearchPick, type Searcher, type SortBy, type TableColumn, type TableRow, type ToHeader, type ToSearch, type ToTable } from 'tinylittleoffice/editors';",
        "import { confirm, type Confirm, type FieldChange, type FieldType, type Segment, type ToField, type ToSegmented } from 'tinylittleoffice/kit';",
        "import 'tinylittleoffice/editors.css';",
        // The Board in a host: registered, its editor with picking and carried-only, and its model alone.
        "import { board, install, registerBoard, boardOf, type BoardView, type PickedCard, type ToBoardEditor } from 'tinylittleoffice/board';",
        "import { ENGLISH_LANES, boardColumns, boardDoc, moveCard, type ColumnNames } from 'tinylittleoffice/board/model';",
        "import 'tinylittleoffice/board.css';",
        'registerBoard();',
        'install();',
        "export const names: ColumnNames = { title: 'Titre', status: 'Statut' };",
        'export const view: BoardView = boardOf(boardDoc(ENGLISH_LANES, boardColumns(names)));',
        'export const ask = (editor: ToBoardEditor): ToBoardEditor => ((editor.pickable = true), (editor.carryOnly = true), editor);',
        'export const picked = (e: CustomEvent<PickedCard>): number => e.detail.row;',
        "export const boardOps: Op[] = moveCard(boardDoc(['A'], boardColumns()), 0, 'A', 0);",
        'export const boardId: string = board.id;',
        'interface Board { create(company: string): string }',
        "const doc: Doc = parse('# Plan\\n\\nShip it.\\n');",
        "const op: Op = { op: 'text', at: 1, from: 0, to: 4, runs: [{ t: 'Sail' }] };",
        'export const text: string = write(apply(doc, op));',
        "export const create: Command<Board> = command<Board>({ id: 'lead.create', scope: 'records', label: () => 'New lead', where: ['keys-only'], who: ['team'], does: (b) => b.create('Aboard') });",
        'register([create]);',
        "export const served: { name: string; description: string; inputSchema: object }[] = tools([create], 'team');",
        'export const place: (app: string, text: string, into: Element, onChange: (text: string) => void) => Promise<Mounted> = mount;',
        'export const share = async (into: Element, send: (ops: Op[], base: number) => void): Promise<HTMLElement> => {',
        "  const { editor, applyRemote } = await mount('write', text, into, () => {}, { onOps: send });",
        '  applyRemote([op]);',
        '  return editor;',
        '};',
        "export const url: string = link('write', text);",
        'declare const main: Element;',
        'declare const save: (next: string) => void;',
        shown!,
        'export const drawn: HTMLElement = editor;',
        // An app built outside the suite with only the kit and the kernel.
        'class Tally extends DocElement<Doc> {',
        '  protected read(doc: Doc): Doc { return doc; }',
        "  render() { return html`<p>${t('tally-name')}</p>`; }",
        '}',
        "customElements.define('tally-editor', Tally);",
        "addStrings('en', 'tally-name = Tally\\n');",
        "export const tally: AppDef = defineApp({ id: 'tally', name: 'Tally', noun: 'tally', group: 'Plan', icon: [], blurb: 'Marks.', blank: () => '',",
        "  templates: async () => [], editor: async () => ({ tag: 'tally-editor' }), title: () => '', retitle: (doc) => doc, view: () => [{ w: 1, h: 1, svg: '' }] });",
        'registerApp(tally);',
        // Tracked changes for a host: versions by author, drawn over the text.
        "const versions: Step[] = [{ author: 'a@x.co', text: '# Plan\\n' }, { author: 'b@x.co', text: '# Plans\\n', hash: 'v1' }];",
        'export const changes: Change[] = changesOf(track(versions));',
        // The same tracking from the kernel's file, for a server. The types of the kit and the kernel are the same.
        'export const tracked: Tracked[] = trackOnServer(versions);',
        "export const undo: Op[] | null = rejectOps(track(versions), parse(versions[1].text).blocks, ['v1:0']) ?? rejectOn(tracked, [], []);",
        "export const people: Mention[] = [{ name: 'Bea', detail: 'b@x.co' }];",
        // The edit that the keys apply to, as a host gets it, and a host's marks on a read-only sheet.
        'export const opened = (e: CustomEvent<GhostAt>): string => `${e.detail.id} ${e.detail.block} ${e.detail.el?.title ?? ""}`;',
        "export const marked: SheetMark[] = [{ row: 0, text: '2', title: '2 comments' }, { row: 1, col: 2, text: '!' }];",
        "const drawing: Drawing = { color: () => COLORS[0], initials: () => 'B', name: () => 'Bea', accepted: () => false, takenOutBy: (n) => n, cardChanged: 'Changed', rejected: 'rejected', restored: 'restored' };",
        'export const redline = async (into: Element, frame: HTMLElement): Promise<Pinned[]> => {',
        "  const words = wordsOf((await mount('write', versions[1].text, into, () => {})).editor);",
        '  if (!words) return [];',
        '  const tracked = track(versions);',
        '  const ghosts: Map<number, Ghost[]> = ghostsOf(tracked, words.model, () => false, drawing);',
        '  await words.showGhosts((i) => ghosts.get(i) ?? []);',
        "  paint(words, tracked, ['a@x.co', 'b@x.co']);",
        '  words.mentions = people;',
        "  return pinComments(words, frame, [{ id: 'c1', quote: 'Plans' }]);",
        '};',
        // What the text draws around itself, Find over a page's own editor, the dialogs, the icons and the charts.
        // A model's tools over a host's own documents, as docs/library.md writes them.
        "import { documentTools, type DocStore, type DocumentTools } from 'tinylittleoffice';",
        "const rows: DocStore = { get: (id) => ({ app: 'write', text: '# Plan\\n', version: id }), set: async (id, text, version, ops) => (ops.length ? id + text + version : undefined) };",
        'export const toolkit = async (): Promise<DocumentTools> => documentTools(rows);',
        'export const given = async () => (await toolkit()).tools.map(({ name, description, inputSchema }) => ({ name, description, input_schema: inputSchema }));',
        "import { CHART_KINDS, ToComplete, ToContext, ToDocDialog, ToFind, ToLinkPop, ToLockedDoc, ToPreview, chartData, chartPage, chooseIcon, dateNav, editDoc, editTable, find, pageSvg, suggestChart } from 'tinylittleoffice/kit';",
        "import type { ChartData, ChartKind, Completion, ContextEntry, ContextItem, DateNavOpts, DocRemote, Findable, Flow, Found, IconChoice } from 'tinylittleoffice/kit';",
        "import { keepSizeAt, keepThemeAt } from 'tinylittleoffice/editors';",
        'export const finding = async (editor: HTMLElement): Promise<number> => (await find(editor, document.body)).count;',
        'export const findable: Findable = { find: (terms: string[]): Found => ({ count: terms.length, go: () => {} }) };',
        'export const elements: (typeof HTMLElement)[] = [ToFind, ToLinkPop, ToContext, ToComplete, ToPreview, ToLockedDoc, ToDocDialog];',
        "export const items: ContextEntry[] = [{ label: 'Bold', does: () => {} } satisfies ContextItem, '|'];",
        'export const offered: Completion[] = [];',
        'export const icon = (): Promise<string | null> => chooseIcon({ emoji: false } satisfies IconChoice);',
        "export const nav: DateNavOpts = { label: 'March', prev: 'Back', next: 'On', onPrev: () => {}, onNext: () => {}, onToday: () => {} };",
        'export const navDrawn = dateNav(nav);',
        "export const edited = async (into: Element): Promise<string | null> => (await editTable({ k: 'table', cols: [], rows: [] }, into)) && editDoc({ app: 'write', text: '', into });",
        "const sales: ChartData = chartData([['Jan', 1], ['Feb', 2]], ['Month', 'Sales']);",
        'const kind: ChartKind = suggestChart(sales) || CHART_KINDS[0].id;',
        'export const flows: Flow[] = sales.flows ?? [];',
        "export const chart: string = pageSvg(chartPage(sales, kind, 'Sales'));",
        'export const landed = (e: DocRemote): number => e.detail.ops.length;',
        // Reviews and comments as a host's server keeps them, and the components that draw them.
        "import { ToCommentBox, ToComments, ToReviewPanel, changeWords, colorAt, colorOf, covers, drawChanges, quoteAt, reviewsOf, slotOf, threadsOf } from 'tinylittleoffice/kit';",
        "import type { BoxSend, Comment, CommentSend, Person as Someone, Quote, Redraw, Review, ReviewAsk, Reviewed, Standing, Thread } from 'tinylittleoffice/kit';",
        "const reviews: Review[] = [{ change_id: 'v1:*', by: 'a@x.co', verdict: 'accepted', at_seq: 1, undone_at: null }];",
        'const reviewed: Reviewed = reviewsOf(reviews);',
        "export const where: Standing = reviewed.standing('v1:0', 'b@x.co', 'a@x.co');",
        "export const named: boolean = covers('v1:*', 'v1:0');",
        "const notes: Comment[] = [{ id: 'c1', quote: 'Plans', by: 'a@x.co', text: 'Why?', to_assistant: false, created_at: '2026-10-18T10:00:00Z', resolved_at: null, deleted_at: null }];",
        'export const threads: Thread[] = threadsOf(notes);',
        "const cast: Someone[] = [{ id: 'a@x.co', name: 'Ana' }, { id: 'assistant', name: 'Assistant', color: colorAt(7) }];",
        "export const hue: string = colorOf('a@x.co', cast.map((p) => p.id)) + slotOf('b@x.co');",
        'export const said: string[] = changes.map(changeWords);',
        'export const margin = (words: Parameters<typeof quoteAt>[0] & HTMLElement): ToComments => {',
        "  const el = document.createElement('to-comments');",
        "  Object.assign(el, { comments: notes, people: cast, me: 'a@x.co', canComment: true, ask: cast[1] });",
        "  el.canDelete = (c: Comment): boolean => c.by === 'a@x.co' || c.by === 'assistant'; el.anchor = 'start';",
        "  el.addEventListener('comment-send', (e) => { const sent: CommentSend = (e as CustomEvent<CommentSend>).detail; const q: Quote | null = sent.quote ?? quoteAt(words); sent.done(!!q); });",
        "  el.addEventListener('review-accept', (e) => void (e as CustomEvent<ReviewAsk>).detail.ids);",
        '  return el;',
        '};',
        "export const panel: ToReviewPanel = Object.assign(document.createElement('to-review-panel'), { changes, people: cast, reviews, me: 'a@x.co', canReview: true });",
        "export const commentBox: ToCommentBox = document.createElement('to-comment-box');",
        'export const boxed = (e: CustomEvent<BoxSend>): boolean => e.detail.ask;',
        'export const draw = (words: Parameters<typeof drawChanges>[0], how: Redraw): Promise<void> => drawChanges(words, track(versions), how);',
        "keepThemeAt('host.theme');",
        // A host's shell: the frame, the mark, the fixed window, the theme select in a drawer, the rest of Lucide, and
        // a day in words.
        "import { PageFrame, THEMES, dateText, ensureIcons, loadIcons, mark, pinWindow, setTheme, theme, themeName, type FrameOpts, type Theme } from 'tinylittleoffice/kit';",
        'export const framed = (el: HTMLElement, opts: FrameOpts = {}): PageFrame => new PageFrame(el, opts);',
        "export const themes: string[] = THEMES.map((th: Theme) => `${themeName(th)}${th === theme() ? ' ✓' : ''}`);",
        "export const chrome = async (): Promise<string> => { setTheme('dark'); pinWindow(); await Promise.all([loadIcons(), ensureIcons(['clipboard-check'])]); return mark(24) + dateText('2026-10-20', false); };",
        'keepSizeAt(null);',
        // A host's own pages: records in a typed table, a search over them, a header, and a chosen template.
        'interface Person extends TableRow { name: string; deal: number; stage: string }',
        "export const columns: TableColumn<Person>[] = [{ key: 'name', label: 'Name', type: 'person', editable: true }, { key: 'deal', label: 'Deal', type: 'money', currency: 'USD' },",
        "  { key: 'stage', label: 'Stage', type: 'enum', options: [{ value: 'lead', color: 'gray' }] }];",
        "export const sorted: SortBy[] = [{ key: 'deal', dir: 'desc' }];",
        'export const roster = (into: Element): ToTable<Person> => {',
        "  const table = document.createElement('to-table') as ToTable<Person>;",
        "  Object.assign(table, { columns, rows: [{ id: 1, name: 'Ada', deal: 950, stage: 'lead' }], sort: sorted, selectable: true });",
        "  table.addEventListener('rowchange', (e) => { const change = (e as CustomEvent<RowChange<Person>>).detail; if (change.column === 'deal') change.wait(Promise.resolve(true)); });",
        '  into.append(table);',
        '  return table;',
        '};',
        "export const search: Searcher = async (q, signal) => (signal.aborted ? [] : [{ kind: 'person', id: '1', title: q }] satisfies SearchHit[]);",
        "export const box = (el: ToSearch): void => { el.search = search; el.kinds = { person: { label: 'People' } }; el.addEventListener('searchpick', (e) => void (e as CustomEvent<SearchPick>).detail.hit?.id); };",
        "export const crumbs = (el: ToHeader, trail: Crumb[]): void => { el.crumbs = trail; el.heading = 'Projects'; };",
        "export const start = async (): Promise<string> => { const picked: PickedTemplate | null = await pickTemplate('write'); return picked ? picked.text : ''; };",
        // A record picker, a row's own editable, its actions, whole-unit money, a fitted column, and rows that wrap.
        "export const companies: RecordSearch = async (q) => [{ id: 'c1', label: q, detail: 'c1.com' }] satisfies RecordOption[];",
        "export const leads: TableColumn<Person>[] = [{ key: 'name', label: 'Name', fit: { max: 20 }, wrap: true, editable: (p) => p.stage !== 'won' },",
        "  { key: 'company', label: 'Company', type: 'record', search: companies, value: (p): RecordValue => ({ id: p.id, label: p.name }) }, { key: 'deal', label: 'Deal', type: 'money', decimals: 0 }];",
        "export const acts = (table: ToTable<Person>): void => { table.rowActions = (p): RowAction[] => [{ id: 'delete', label: `Delete ${p.name}`, danger: true }];",
        "  table.addEventListener('rowaction', (e) => void (e as CustomEvent<RowActionPick<Person>>).detail.action); table.addEventListener('rowchange', (e) => void (e as CustomEvent<RowChange<Person>>).detail.record?.id); };",
        // The small components: a segmented control, a confirm dialog, and a field edited in place.
        "export const views = (el: ToSegmented, options: Segment[]): void => { el.options = options; el.addEventListener('change', (e) => void (e as CustomEvent<{ value: string }>).detail.value); };",
        "export const askFirst = (): Promise<boolean> => confirm({ title: 'Delete Acme?', yes: 'Delete', danger: true } satisfies Confirm);",
        "export const fact = (el: ToField, type: FieldType): void => { el.type = type; el.addEventListener('fieldchange', (e) => (e as CustomEvent<FieldChange>).detail.wait(Promise.resolve(true))); };",
      ].join('\n'),
    );
    writeFileSync(
      join(app, 'bad.ts'),
      [
        "import { write } from 'tinylittleoffice/doc';",
        "import { tools } from 'tinylittleoffice/commands';",
        "import { mount } from 'tinylittleoffice/editors';",
        "import { registerApp, track } from 'tinylittleoffice/kit';",
        "import { rejectOps } from 'tinylittleoffice/doc';",
        "import { pickTemplate } from 'tinylittleoffice/kit';",
        "import { registerBoard } from 'tinylittleoffice/board';",
        "import { boardOf } from 'tinylittleoffice/board/model';",
        "write('# Plan');",
        'tools([], 7);',
        "void mount('write', '', 'main', () => {});",
        "registerApp('tally');",
        "track('# Plan');",
        "rejectOps([], 'v1:0', []);",
        'void pickTemplate(7);',
        "registerBoard('board');",
        "boardOf('# Plan');",
      ].join('\n'),
    );
    const tsc = (project: string) => {
      try {
        return execFileSync(join(ROOT, 'node_modules/.bin/tsc'), ['--noEmit', '-p', project], { cwd: app, encoding: 'utf8' });
      } catch (e) {
        return (e as { stdout: string }).stdout;
      }
    };
    expect(tsc('tsconfig.json')).toBe('');
    expect(
      tsc('tsconfig.bad.json')
        .trim()
        .split('\n')
        .map((l) => /^(\S+)\((\d+),\d+\): error (TS\d+)/.exec(l)?.slice(1).join(' ')),
    ).toStrictEqual([
      'bad.ts 9 TS2345',
      'bad.ts 10 TS2345',
      'bad.ts 11 TS2345',
      'bad.ts 12 TS2345',
      'bad.ts 13 TS2345',
      'bad.ts 14 TS2345',
      'bad.ts 15 TS2345',
      'bad.ts 16 TS2554',
      'bad.ts 17 TS2345',
    ]);
    // The editors and their stylesheet are complete (they do not run in node), with the files that are loaded on demand
    // beside them.
    const dist = join(app, 'node_modules/tinylittleoffice/dist');
    // The kit resolves to the editors' file, which must export all the values of the kit's source. Its last statement,
    // `export{a as b,…}`, is read as text, because the file defines custom elements and cannot run in node.
    const resolved = (spec: string) => execFileSync(process.execPath, ['--input-type=module', '-e', `console.log(import.meta.resolve('${spec}'))`], { cwd: app, encoding: 'utf8' }).trim();
    expect(resolved('tinylittleoffice/kit')).toBe(resolved('tinylittleoffice/editors'));
    const served = new Set(
      /export\{([^}]*)\};?\s*$/
        .exec(readFileSync(join(dist, 'editors.js'), 'utf8'))![1]
        .split(',')
        .map((p) => p.split(' as ').pop()!.trim()),
    );
    const kit = exportsOf(readFileSync(join(ROOT, 'src/kit.ts'), 'utf8')).names.filter((n) => !n.type);
    expect(kit.length).toBeGreaterThan(50);
    expect(kit.map((n) => n.name).filter((n) => !served.has(n))).toStrictEqual([]);
    expect(statSync(join(dist, 'editors.js')).size).toBeGreaterThan(500_000);
    expect(statSync(join(dist, 'editors.css')).size).toBeGreaterThan(50_000);
    expect(readdirSync(join(dist, 'editors')).filter((f) => /^(map|templates-write|templates-board|lang-fr)-/.test(f))).toHaveLength(4);
    // The Board's file imports its kit from the editors' file, so that there is one Lit and one registry, and loads its
    // templates from beside them. It exports its definition, registerBoard and the model, and has its own stylesheet in
    // the editors' layers.
    const boardJs = readFileSync(join(dist, 'board.js'), 'utf8');
    expect([
      ...new Set(
        importsOf(boardJs)
          .filter((i) => !i.lazy)
          .map((i) => i.spec),
      ),
    ]).toStrictEqual(['./editors.js']);
    expect(boardJs).toMatch(/import\(["'`]\.\/editors\/templates-board-[\w-]+\.js["'`]\)/);
    const boardServes = new Set(
      /export\{([^}]*)\};?\s*$/
        .exec(boardJs)![1]
        .split(',')
        .map((p) => p.split(' as ').pop()!.trim()),
    );
    expect(['board', 'registerBoard', 'install', 'boardDoc', 'boardOf', 'moveCard', 'moveBack'].filter((n) => !boardServes.has(n))).toStrictEqual([]);
    expect(resolved('tinylittleoffice/board')).toMatch(/\/dist\/board\.js$/);
    expect(resolved('tinylittleoffice/board.css')).toMatch(/\/dist\/board\.css$/);
    const boardCss = readFileSync(join(dist, 'board.css'), 'utf8');
    expect(boardCss).toMatch(/@layer apps\{/);
    expect(boardCss).toMatch(/\.board-lane\{/);
    // The editors' file and stylesheet have nothing of the Board's except its messages, which are in the language
    // files.
    expect(readFileSync(join(dist, 'editors.css'), 'utf8')).not.toContain('board-lane');
    expect(readFileSync(join(dist, 'editors.js'), 'utf8')).not.toContain('to-board-editor');
    // The fonts are beside the stylesheet, which names them there (./fonts/…) and not at the site's /fonts/. Their
    // license, the OFL, must come with them.
    const faces = [...readFileSync(join(dist, 'editors.css'), 'utf8').matchAll(/url\(['"]?([^)'"]+\.woff2)/g)].map((m) => m[1]);
    expect(faces).toHaveLength(16);
    for (const face of faces) {
      expect(face).toMatch(/^\.\/fonts\/IBMPlex[\w-]+\.woff2$/);
      expect(statSync(join(dist, face)).size, face).toBe(statSync(join(ROOT, 'public', face)).size);
    }
    expect(readdirSync(join(dist, 'fonts')).sort()).toStrictEqual([...new Set(faces.map((f) => f.slice('./fonts/'.length))), 'LICENSE.txt'].sort());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Documents in SQLite that people and assistants edit at once. It runs on the package the test above built, because Vite
// does not build one project twice at a time. e2e/starter.spec.ts covers its page.
describe('the starter', () => {
  let app: Starter;
  beforeAll(async () => {
    app = await runStarter();
  });
  afterAll(() => app?.close());

  const post = (path: string, body: unknown, headers = {}) => fetch(app.url + path, { method: 'POST', headers, body: JSON.stringify(body) });
  const make = async (text: string) => (await (await post('api/documents', { app: 'write', text })).json()) as { id: string; version: number; last: number };
  const change = (id: string, base: number, batch: string, ops: unknown[]) => post(`api/documents/${id}/changes`, { base, batch, ops });
  const textOf = (id: string): string => app.documents.get(id).text;
  /** Runs an assistant's tool through /mcp. */
  const tool = async (name: string, input: unknown) => (await (await post('mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } })).json()).result;
  const typed = (at: number, words: string) => ({ op: 'text', at: 0, from: at, to: at, runs: [{ t: words }] });

  test('its package.json asks for this version of the package', () => {
    const read = (p: string) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
    expect(read('packages/doc/starter/package.json').dependencies).toEqual({ tinylittleoffice: read('packages/doc/package.json').version });
  });

  test('two pages that type at once from the same version keep both their words, and a batch sent twice counts once', async () => {
    const { id } = await make('Plan\n');
    await change(id, 0, 'a1', [typed(4, ' A')]);
    await change(id, 0, 'b1', [typed(0, 'The ')]);
    await change(id, 0, 'b1', [typed(0, 'The ')]);
    expect(textOf(id)).toBe('The Plan A\n');
    // What does not fit is refused and changes nothing.
    for (const [base, ops] of [
      [0, [{ op: 'text', at: 9, from: 0, to: 0, runs: [] }]],
      [99, [typed(0, 'x')]],
      [2, [{ op: 'head', key: 'lock', value: 'A1' }]],
      [2, [{ op: 'no' }]],
    ] as const)
      expect((await change(id, base, crypto.randomUUID(), [...ops])).status, JSON.stringify(ops)).toBe(409);
    expect(textOf(id)).toBe('The Plan A\n');
  });

  test("an open page hears an assistant's edit, and one that lost the line gets what it missed", async () => {
    const { id, last } = await make('Plan\n');
    const read = await tool('doc_read', { id });
    expect(read.structuredContent).toMatchObject({ version: '0', text: 'Plan\n' });
    const hears = async (after: number, enough: number, headers = {}) => {
      const stop = new AbortController();
      const line = await fetch(`${app.url}api/documents/${id}/changes?after=${after}`, { signal: stop.signal, headers });
      return async () => {
        let got = '';
        for await (const chunk of line.body!.pipeThrough(new TextDecoderStream()) as unknown as AsyncIterable<string>) if ((got += chunk).split('data: ').length > enough) break;
        stop.abort();
        return [...got.matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]));
      };
    };
    const open = await hears(last, 1);
    const edit = await tool('doc_edit', { id, version: '0', ops: [{ op: 'put', at: 1, text: 'Second.\n' }] });
    expect(edit.structuredContent).toMatchObject({ version: '1', total: 2 });
    const [first] = await open();
    expect(first).toMatchObject({ base: 0, version: 1, ops: [{ op: 'splice', at: 1, n: 0 }] });
    // A page types; then a page that had only the first change comes back.
    await change(id, 1, 'c1', [typed(0, 'Our ')]);
    const again = await hears(last, 1, { 'last-event-id': String(first.n) });
    expect((await again()).map((c) => c.batch)).toEqual(['c1']);
    // The assistant's version is old now. It may still edit what nobody touched since, and not what the page typed in.
    expect((await tool('doc_edit', { id, version: '1', ops: [{ op: 'put', at: 1, n: 1, text: 'Next.\n' }] })).structuredContent).toMatchObject({ total: 2 });
    expect((await tool('doc_edit', { id, version: '1', ops: [{ op: 'put', at: 0, n: 1, text: 'Mine.\n' }] })).content[0].text).toMatch(/^Someone changed the document/);
    expect(textOf(id)).toBe('Our Plan\n\nNext.\n');
  });

  test('an assistant finds a document by its words, and a wildcard in them is only a character', async () => {
    const { id } = await make('Discount 50% today\n');
    const found = async (query: string) => (await tool('doc_list', { query })).structuredContent.documents.map((d: { id: string }) => d.id);
    expect(await found('discount 50%')).toEqual([id]);
    expect(await found('5%today')).toEqual([]);
  });

  test("another site's page is refused, by its origin or by a name that leads here", async () => {
    const { port } = new URL(app.url);
    const status = (headers: Record<string, string>, path = '/api/documents') =>
      new Promise((done) => request({ host: '127.0.0.1', port, path, headers }, (r) => (r.resume(), done(r.statusCode))).end());
    expect(await status({ host: `localhost:${port}` })).toBe(200);
    for (const headers of [{ host: 'evil.example' }, { host: `localhost:${port}`, origin: 'https://evil.example' }, { host: `localhost:${port}`, origin: 'null' }] as Record<string, string>[])
      expect(await status(headers), JSON.stringify(headers)).toBe(403);
    // Only the package's built files are served.
    for (const path of ['/office/../package.json', '/office/%2e%2e/package.json', '/office/..%2f..%2f..%2f..%2fetc/passwd', '/office/', '/server.js'])
      expect(await status({ host: `localhost:${port}` }, path), path).toBe(404);
    expect(await status({ host: `localhost:${port}` }, '/office/doc.js')).toBe(200);
  });
});
