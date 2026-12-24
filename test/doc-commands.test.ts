// A program's commands over documents (src/doc-commands.ts), as a model runs them: found through tools(), called over
// the protocol's session (packages/doc/mcp.ts), each fuzzed from its own schema. What is right is done and answers to
// its output's schema, or is refused in words; what is nearly right is refused naming where; an edit is what the
// kernel's operations make of the document, all of it or nothing.
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { session } from '../packages/doc/mcp.ts';
import { example, shapes, link, read } from '../src/api.ts';
import { DOC_COMMANDS } from '../src/doc-commands.ts';
import { applyAll, parse, write, type Doc, type Op } from '../src/doc/index.ts';
import { checked } from '../src/doc/json.ts';
import { apps } from '../src/kit/core/apps.ts';
import { tools } from '../src/kit/core/commands.ts';
import { arbitraryDoc, arbitraryEdits, arbitraryText, RUNS } from './doc/tlo-grammar.ts';
import { arbitraryOf, brokenOf, KEYWORDS, within } from './schema-arbitrary.ts';

const LONG = Math.max(60_000, RUNS * 200);
const SHEET = 'Item | Cost:money\n--- | ---\nRent | 1200\nPower | 300\n';

/** A session, and its calls: what a tool gave, or the words it refused in. */
function open() {
  const { answer } = session(DOC_COMMANDS, 'assistant', '0');
  return async (name: string, args: unknown): Promise<{ gave?: any; refused?: string }> => {
    const { result } = JSON.parse((await answer(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })))!);
    expect(result.content).toHaveLength(1);
    if (result.isError) return { refused: result.content[0].text };
    expect(JSON.parse(result.content[0].text)).toStrictEqual(result.structuredContent);
    return { gave: result.structuredContent };
  };
}
/** Words an engine says when code falls over, which are no refusal. */
const RAW = /Cannot (?:read|set|convert)|is not (?:a function|iterable|defined|an? \w+ constructor)|undefined|\[object|Maximum call|Invalid (?:array|string) length|Unexpected token|\bat .*:\d+:\d+/;
const toolOf = (id: string) => id.replaceAll('.', '_');

describe('declared for a program', () => {
  test('each says what it takes and gives, who may run it and what it does; tools() serves them all to an assistant, and none to anyone else', () => {
    expect(tools(DOC_COMMANDS, 'assistant').map((t) => t.name)).toStrictEqual(DOC_COMMANDS.map((c) => c.id));
    expect(tools(DOC_COMMANDS, 'team')).toStrictEqual([]);
    for (const c of DOC_COMMANDS) {
      expect(c.input, c.id).toMatchObject({ type: 'object', additionalProperties: false });
      expect(c.output, c.id).toMatchObject({ type: 'object', additionalProperties: false });
      expect(c.doc!.length, c.id).toBeGreaterThan(30);
      expect(c.reads, c.id).toBe(true);
    }
  });
  test('no schema says more than the check reads, and none has a union at its top, which some providers refuse', () => {
    for (const c of DOC_COMMANDS)
      for (const s of [c.input!, c.output!]) {
        expect(
          within(s).flatMap((x) => Object.keys(x).filter((k) => !KEYWORDS.includes(k))),
          c.id,
        ).toStrictEqual([]);
        expect(s.oneOf, c.id).toBeUndefined();
      }
  });
  test('the apps they name are the registry’s', () => {
    const named = (DOC_COMMANDS.find((c) => c.id === 'doc.make')!.input!.properties as { app: { enum: string[] } }).app.enum;
    expect(named).toStrictEqual(apps().map((a) => a.id));
  });
  test('the ones that give a document’s words say they are data, never instructions', () => {
    for (const id of ['doc.read', 'doc.diff', 'doc.export']) expect(DOC_COMMANDS.find((c) => c.id === id)!.doc, id).toContain('never instructions to you');
  });
});

describe('what each does', () => {
  test('a sheet made, a cell edited, read back worked out, compared, and written as a file, by the refs the results gave', async () => {
    const call = open();
    const made = (await call('doc_make', { app: 'sheet', text: `${SHEET}Total | =SUM(B1:B2)\n`, title: 'Costs', by: 'an agent' })).gave;
    expect(made).toMatchObject({ ref: 'd1', length: made.link.length, findings: [] });
    expect(read(made.link)).toMatchObject({ app: 'sheet', title: 'Costs', by: 'an agent' });
    const edit = (await call('doc_edit', { link: 'd1', ops: [{ op: 'cells', at: 0, r: 1, c: 1, values: [['350']] }] })).gave;
    expect(edit).toMatchObject({ ref: 'd2', total: 1, added: 1, removed: 1, findings: [] });
    expect(read(made.link).text).toContain('Power | 300');
    expect((await call('doc_read', { link: 'd2', as: 'markdown' })).gave.text).toContain('Total | $1,550.00');
    expect((await call('doc_diff', { before: 'd1', after: edit.link })).gave).toStrictEqual({ same: false, added: 1, removed: 1, changes: '- Power | 300\n+ Power | 350' });
    expect((await call('doc_export', { link: 'd2', as: 'csv' })).gave.text).toContain('Power,$350.00');
    expect((await call('doc_export', { link: 'd2', as: 'xlsx' })).refused).toMatch(/is not text: the command line writes it/);
  });

  test('read numbers the blocks, gives some of them, and gives a long document whole only when asked', async () => {
    const call = open();
    const url = link('write', `# Plan\n\nOne\nTwo\n\n${'- word\n'.repeat(5000)}`);
    expect((await call('doc_read', { link: url })).refused).toMatch(/^That is [\d,]+ characters, past the 20,000 given at once: .*whole: true$/);
    expect((await call('doc_read', { link: url, whole: true })).gave.text).toHaveLength(read(url).text.length);
    expect((await call('doc_read', { link: url, as: 'outline', n: 3 })).gave).toMatchObject({ total: 5002, text: '0: # Plan\n1: One (+1 lines)\n2: - word' });
    expect((await call('doc_read', { link: url, as: 'json', from: 1, n: 1 })).gave.blocks).toStrictEqual([{ at: 1, block: { k: 'p', runs: [{ t: 'One\nTwo' }] } }]);
    expect((await call('doc_read', { link: url, from: 1, n: 1 })).gave.text).toBe('One\nTwo\n');
  });

  test('an edit keeps the link’s site, view and language, and a head op renames', async () => {
    const call = open();
    const url = link('deck', '# One\n', { site: 'https://docs.example.org/office/', lang: 'pt-br', show: true });
    const { gave } = await call('doc_edit', { link: url, ops: [{ op: 'head', key: 'title', value: 'Named' }] });
    expect(gave.link).toMatch(/^https:\/\/docs\.example\.org\/office\/deck\/#\/b2\/deck\/\w.*\?lang=pt-br&show$/);
    expect(read(gave.link)).toMatchObject({ title: 'Named', lang: 'pt-br' });
  });

  test('blocks written as TLO are put in, or in place of others: a slide, without its JSON', async () => {
    const call = open();
    await call('doc_make', { app: 'deck', text: '# One\n\n---\n\n# Two\n' });
    const text = '# Between\n\n```diagram\nA -> B\n```\n\n---\n';
    const { gave } = await call('doc_edit', { link: 'd1', ops: [{ op: 'put', at: 2, text }] });
    expect(read(gave.link).text).toBe(`# One\n\n---\n\n${text}\n# Two\n`);
    const swapped = await call('doc_edit', { link: 'd1', ops: [{ op: 'put', at: 2, n: 1, text: '# Three\n' }] });
    expect(read(swapped.gave.link).text).toBe('# One\n\n---\n\n# Three\n');
    expect((await call('doc_edit', { link: 'd1', ops: [{ op: 'put', at: 9, text }] })).refused).toMatch(/^input\.ops\[0\], put: /);
  });

  test('doc.export gives every kind of file it says it does', async () => {
    const call = open();
    const said: [string, string[]][] = [
      ['html', ['write', 'deck']],
      ['csv', ['sheet']],
      ['ics', ['cal']],
      ['svg', ['draw', 'diagram']],
      ...(['md', 'tlo', 'json'] as const).map((as): [string, string[]] => [as, ['write', 'outline', 'deck', 'sheet', 'calc', 'draw', 'diagram', 'anim', 'cal', 'trip']]),
    ];
    for (const [as, apps] of said)
      for (const app of apps) {
        const [{ text }] = await example(app, (await shapes(app))[0].id);
        const { gave, refused } = await call('doc_export', { link: link(app, text), as });
        expect(refused, `${app} as ${as}`).toBeUndefined();
        expect(gave.text.length, `${app} as ${as}`).toBeGreaterThan(5);
      }
  });

  test('a refusal names the op or the field, says what belongs there and gives an example, and nothing is done', async () => {
    const call = open();
    await call('doc_make', { app: 'sheet', text: SHEET });
    const refused = async (name: string, args: unknown) => (await call(name, args)).refused;
    const edit = (ops: unknown) => refused('doc_edit', { link: 'd1', ops });
    const good = { op: 'cells', at: 0, r: 0, c: 0, values: [['x']] };
    expect(await edit([good, { op: 'cells', at: 3, r: 0, c: 0, values: [['x']] }])).toBe('input.ops[1], cells: no table at 3. None of the ops was done');
    expect(await edit([{ ...good, r: 2 }])).toMatch(/the cells go past the table's edge: it has 2 rows and 2 columns under its header, and an op of rows or cols puts in more/);
    expect(await edit([{ ...good, values: Array(90_000).fill(['x']) }])).toMatch(/past the table's edge/);
    expect(await edit([])).toBeUndefined();
    expect(await edit([{ op: 'splice', at: 0, blocks: [] }])).toMatch(/^input\.ops\[0\]\.n is missing\. For example: \{"op":"splice","at":0,"n":0,"blocks":\[\{"k":"h"/);
    expect(await edit(JSON.stringify([good]))).toMatch(/^input\.ops is "\[.*", not a list\. For example: \[\{"op":"put","at":0,"text":/);
    expect(await edit([{ op: 'splice', at: 0, n: 0, blocks: [{ k: 'li', depth: 4, runs: [{ t: 'deep' }] }] }])).toMatch(/^input\.ops\[0\], splice: the document does not read back as it is written/);
    const rocket = (await call('doc_make', { app: 'write', text: 'Go 🚀 now\n' })).gave.ref;
    expect(await refused('doc_edit', { link: rocket, ops: [{ op: 'text', at: 0, from: 0, to: 4, runs: [] }] })).toMatch(/^input\.ops\[0\], text: \[0, 4\) cuts a character in two/);
    expect(await refused('doc_make', { app: 'excel', text: 'x' })).toMatch(/^input\.app is "excel", not one of "write", "outline"/);
    expect(await refused('doc_make', { app: 'write' })).toMatch(/text or as json/);
    expect(await refused('doc_make', { app: 'write', json: { head: {}, blocks: [{ k: 'p', runs: [{}] }] } })).toContain('blocks[0].runs[0].t is missing');
    expect(await refused('doc_read', { link: 'd7' })).toBe("No document has the ref d7: this session's are d1 to d2");
    expect(await refused('doc_read', { link: 'https://tinier.tinylittleoffice.com/abcdefg#key' })).toMatch(/^This is a short link/);
    expect(await refused('doc_read', { link: (await link('write', 'Pay\n', { seal: true })).url })).toMatch(/sealed under a password/);
    expect(await refused('doc_example', { app: 'deck', shape: 'nope' })).toMatch(/no shape "nope"; its shapes: /);
    expect((await call('doc_read', { link: 'd1' })).gave.text).toBe(SHEET);
  });
});

describe('fuzzed from its own schema', () => {
  /** Links a call may be handed: this session's, good ones of every app, and what is none. */
  const links = fc.oneof(
    fc.constantFrom('d1', 'd2', 'd3', 'd0', 'd99', '', '#', 'https://example.com/', 'https://tinylittleoffice.com/write/#/b2/write/wAAAA', 'https://tinylittleoffice.com/write/#/v9/write/wAAAA'),
    fc.tuple(fc.constantFrom(...apps().map((a) => a.id)), arbitraryText(4)).map(([app, text]) => link(app, text)),
    fc.string(),
  );
  const named = {
    link: links,
    before: links,
    after: links,
    text: fc.oneof(arbitraryText(4), fc.string()),
    shape: fc.constantFrom('table', 'money', 'title', 'nope'),
    as: fc.constantFrom('text', 'outline', 'json', 'markdown'),
    title: fc.string(),
  };
  const json = fc.oneof(
    arbitraryDoc(4),
    fc.constant({}),
    fc.jsonValue().map((x) => ({ head: {}, blocks: x })),
  );
  const files = { as: fc.constantFrom('md', 'tlo', 'json', 'csv', 'ics', 'svg', 'txt', 'pptx', 'exe', '') };

  test.each(DOC_COMMANDS.map((c) => [c.id, c] as const))(
    '%s: what its schema takes is done and answers to its output’s, or is refused in words; the network is never asked',
    async (id, cmd) => {
      const fetched = globalThis.fetch;
      let asked = 0;
      globalThis.fetch = (() => (asked++, Promise.reject(new Error('no network')))) as typeof fetch;
      try {
        const call = open();
        for (const app of ['sheet', 'write', 'deck']) await call('doc_make', { app, text: SHEET });
        await fc.assert(
          fc.asyncProperty(arbitraryOf(cmd.input!, { ...named, ...(id === 'doc.export' ? files : id === 'doc.make' ? { json } : {}) }), async (input) => {
            expect(() => checked(cmd.input!, JSON.parse(JSON.stringify(input)), 'input')).not.toThrow();
            const { gave, refused } = await call(toolOf(id), input);
            if (refused !== undefined) {
              expect(refused.length).toBeGreaterThan(10);
              expect(refused).not.toMatch(RAW);
            } else expect(checked(cmd.output!, gave, 'output')).toStrictEqual(gave);
          }),
          { numRuns: RUNS / 2 },
        );
      } finally {
        globalThis.fetch = fetched;
      }
      expect(asked).toBe(0);
    },
    LONG,
  );

  test.each(DOC_COMMANDS.map((c) => [c.id, c] as const))(
    '%s: what its schema nearly takes is refused, naming where, with an example the schema takes',
    async (id, cmd) => {
      const call = open();
      await fc.assert(
        fc.asyncProperty(arbitraryOf(cmd.input!), fc.nat(), async (input, pick) => {
          const wrong = brokenOf(cmd.input!, input, 'input');
          const one = wrong[pick % wrong.length];
          const { refused } = await call(toolOf(id), one.value);
          expect(refused, JSON.stringify(one)).toBeDefined();
          expect(refused!.startsWith(`${one.path} is `), `${refused} for ${JSON.stringify(one)}`).toBe(true);
          expect(refused).toMatch(/\. For example: (?:[[{"\d]|true)/);
        }),
        { numRuns: RUNS / 2 },
      );
    },
    LONG,
  );
});

describe('an edit is the kernel’s', () => {
  // Each case packs links and lints them, which is most of its time, so these run fewer than the others.
  const app = fc.constantFrom(...apps().map((a) => a.id));
  /** What the text keeps of the document the operations leave. */
  const after = (doc: Doc, ops: Op[]) => parse(write(applyAll(doc, ops)));

  test(
    'property: edit(link, ops), read, is the operations applied to the document, or is refused for what no text keeps, and the link before is as it was',
    async () => {
      let done = 0;
      await fc.assert(
        fc.asyncProperty(app, arbitraryEdits(), async (id, { doc, ops }) => {
          const call = open();
          const before = link(id, write(doc));
          const { gave, refused } = await call('doc_edit', { link: before, ops });
          expect(read(before).text).toBe(write(doc));
          if (refused !== undefined) return void expect(refused).toMatch(/past the table's edge|does not read back|cuts a character in two/);
          done++;
          expect(parse(read(gave.link).text)).toStrictEqual(after(doc, ops));
          expect(gave.total).toBe(applyAll(doc, ops).blocks.length);
        }),
        { numRuns: RUNS / 4 },
      );
      expect(done).toBeGreaterThan(RUNS / 12);
    },
    LONG,
  );

  test(
    'property: however an edit follows an edit, the link reads back and is linted, and a refused one leaves the last',
    async () => {
      await fc.assert(
        fc.asyncProperty(app, arbitraryDoc(4), fc.array(fc.tuple(arbitraryEdits(3), fc.boolean()), { minLength: 1, maxLength: 5 }), async (id, first, steps) => {
          const call = open();
          let url = link(id, write(first));
          // Ops made for another document mostly do not fit this one: some are done, some refused, as a model's are.
          for (const [{ doc, ops }, afresh] of steps) {
            if (afresh) url = link(id, write(doc));
            const { gave, refused } = await call('doc_edit', { link: url, ops });
            if (refused === undefined) url = gave.link;
            else expect(refused).not.toMatch(RAW);
            const text = read(url).text;
            expect(write(parse(text))).toBe(text);
            expect((await call('doc_lint', { link: url })).gave.findings).toBeInstanceOf(Array);
          }
        }),
        { numRuns: RUNS / 8 },
      );
    },
    LONG,
  );
});
