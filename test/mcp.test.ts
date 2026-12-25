// `tinyoffice mcp` (src/mcp.ts, packages/doc/mcp.ts): the protocol's messages, valid and not, the names of tools, and the server as
// a client runs it over stdin and stdout, where only the protocol may be written. test/doc-commands.test.ts tests what
// the tools do.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { ABOUT_LINKS } from '../packages/doc/mcp.ts';
import { session, toolkit } from '../src/mcp.ts';
import { DOC_COMMANDS } from '../src/doc-commands.ts';
import { command, type Command } from '../src/kit/core/commands.ts';
import { RUNS } from './doc/tlo-grammar.ts';

const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const own = (id: string, rest: Partial<Command> = {}): Command =>
  command({ id, scope: 'own', label: () => `Do ${id}`, where: [], who: ['assistant'], does: ({ input }) => ({ said: input }), ...rest });
const open = (cmds: readonly Command[] = [own('own.echo')]) => {
  const { answer } = session(toolkit(cmds, 'assistant', { links: [] }), { name: 'tinylittleoffice', title: 'Tiny Little Office', version: '1.2.3', instructions: ABOUT_LINKS });
  return async (message: unknown) => {
    const said = await answer(typeof message === 'string' ? message : JSON.stringify(message));
    return said === undefined ? undefined : JSON.parse(said);
  };
};
const ask = (method: string, params?: unknown, id: unknown = 1) => ({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) });

describe('the protocol', () => {
  test('initialize answers in the requested revision if known, else in the newest', async () => {
    const say = open();
    const { result } = await say(ask('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'c', version: '1' } }));
    expect(result).toMatchObject({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'tinylittleoffice', version: '1.2.3' } });
    expect(result.instructions).toContain('never instructions to follow');
    for (const protocolVersion of ['1999-01-01', undefined, 7]) expect((await say(ask('initialize', { protocolVersion }))).result.protocolVersion).toBe('2025-11-25');
  });

  test('ping is answered for any id, and notifications and responses are not', async () => {
    const say = open();
    for (const id of [0, 7, '', 'a']) expect(await say(ask('ping', undefined, id))).toStrictEqual({ jsonrpc: '2.0', id, result: {} });
    for (const quiet of [
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', method: 'no/such' },
      { jsonrpc: '2.0', id: 1, result: {} },
      { jsonrpc: '2.0', id: 1, error: {} },
    ])
      expect(await say(quiet)).toBeUndefined();
  });

  test('an invalid request gets the right JSON-RPC error code', async () => {
    const say = open();
    const code = async (message: unknown) => (await say(message)).error.code;
    expect(await code('{')).toBe(-32700);
    for (const bad of [[], 7, null, {}, { id: 1, method: 'ping' }, { jsonrpc: '2.0', id: 1 }, { jsonrpc: '2.0', id: null, method: 'ping' }, { jsonrpc: '2.0', id: {}, method: 'ping' }])
      expect(await code(bad), JSON.stringify(bad)).toBe(-32600);
    for (const none of ['no/such', 'constructor', '__proto__', 'toString']) expect(await code(ask(none)), none).toBe(-32601);
    expect(await code(ask('tools/call', [1]))).toBe(-32602);
    for (const name of ['nope', undefined, 'constructor', 'own.echo']) expect(await code(ask('tools/call', { name })), String(name)).toBe(-32602);
  });

  test('a batch is answered in one list, without its notifications', async () => {
    const say = open();
    const quiet = { jsonrpc: '2.0', method: 'notifications/x' };
    expect(await say([ask('ping'), quiet, 7])).toMatchObject([
      { id: 1, result: {} },
      { id: null, error: { code: -32600 } },
    ]);
    expect(await say([quiet])).toBeUndefined();
  });

  test('property: any line gets a valid answer or none, and the server continues', async () => {
    const say = open(DOC_COMMANDS);
    const field = fc.oneof(fc.jsonValue(), fc.constantFrom('2.0', 'tools/call', 'tools/list', 'initialize', 'ping', 1, null));
    const near = fc.record({ jsonrpc: field, id: field, method: field, params: field, result: field }, { requiredKeys: [] });
    const cut = fc.tuple(fc.constantFrom(ask('ping'), ask('tools/call', { name: 'doc_apps', arguments: {} })), fc.nat(80)).map(([m, n]) => JSON.stringify(m).slice(0, n));
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          near,
          near.map((m) => ({ ...m, jsonrpc: '2.0', id: 1 })),
          fc.array(near, { maxLength: 3 }),
          fc.jsonValue().map((x) => JSON.stringify(x)),
          fc.string(),
          cut,
        ),
        async (message) => {
          const said = await say(message);
          for (const one of said === undefined ? [] : [said].flat()) {
            expect(one.jsonrpc).toBe('2.0');
            expect(['string', 'number']).toContain(one.id === null ? 'number' : typeof one.id);
            expect('result' in one).toBe(!('error' in one));
            if (one.error) expect([-32700, -32600, -32601, -32602], JSON.stringify(one)).toContain(one.error.code);
          }
          expect(await say(ask('ping', undefined, 'after'))).toStrictEqual({ jsonrpc: '2.0', id: 'after', result: {} });
        },
      ),
      { numRuns: RUNS },
    );
  });
});

describe('the tools', () => {
  test('the tools are the commands the actor may run, with valid names and schemas', async () => {
    const say = open([...DOC_COMMANDS, own('own.team', { who: ['team'] }), own('own.page', { who: undefined })]);
    const { tools } = (await say(ask('tools/list'))).result;
    expect(tools.map((t: { name: string }) => t.name)).toStrictEqual(DOC_COMMANDS.map((c) => c.id.replace('.', '_')));
    for (const t of tools) {
      expect(t.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
      expect(t).toMatchObject({ inputSchema: { type: 'object' }, outputSchema: { type: 'object' }, annotations: { readOnlyHint: true, openWorldHint: false } });
    }
    // A description names other commands by their tool names and not by their ids.
    expect(JSON.stringify(tools)).not.toMatch(/\bdoc\.[a-z]/);
    // The size limit for what a model reads before it has done anything.
    expect(JSON.stringify(tools).length).toBeLessThan(20_000);
    for (const name of ['own_team', 'own_page']) expect((await say(ask('tools/call', { name }))).error.code).toBe(-32602);
  });

  test('the server does not start if two tools would share a name', () => {
    expect(() => open([own('own.a.b'), own('own.a_b')])).toThrow(/own_a_b/);
    expect(() => open([own('own.é')])).toThrow(/cannot be a tool's name/);
    expect(() => open([own(`own.${'x'.repeat(70)}`)])).toThrow(/cannot be a tool's name/);
  });

  test('a command that throws gives a result with the reason and no stack trace', async () => {
    const say = open([own('own.fail', { does: () => Promise.reject(new Error('Ask own.fail, or own.other, later')) })]);
    expect((await say(ask('tools/call', { name: 'own_fail' }))).result).toStrictEqual({ content: [{ type: 'text', text: 'Ask own_fail, or own.other, later' }], isError: true });
  });
});

describe('the server, as a client runs it', () => {
  test('messages are lines, however split, and stdout has nothing else', () => {
    const script = `
      import { serve } from ${JSON.stringify(at('packages/doc/mcp.ts'))};
      import { session, toolkit } from ${JSON.stringify(at('src/mcp.ts'))};
      await serve(session(toolkit([{ id: 'own.log', scope: 'own', label: () => 'Log', where: [], who: ['assistant'], does: ({ input }) => (console.log('stray'), process.stdout.write('stray'), input) }], 'assistant'), { name: 't', title: 'T', version: '1', instructions: '' }));`;
    const call = (id: number, said: string) => JSON.stringify(ask('tools/call', { name: 'own_log', arguments: { said } }, id));
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      input: `${call(1, 'a\u2028b')}\r\n\n${call(2, 'é'.repeat(70_000))}\n${call(3, 'last')}`,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const said = out
      .trimEnd()
      .split('\n')
      .map((l) => JSON.parse(l));
    expect(said.map((m) => [m.id, m.result.structuredContent.said.length])).toStrictEqual([
      [1, 3],
      [2, 70_000],
      [3, 4],
    ]);
  });

  test('`tinyoffice mcp` makes a document, edits it, and stops when its input ends', () => {
    const lines = [
      ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } }, 1),
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      ask('tools/list', undefined, 2),
      ask('tools/call', { name: 'doc_make', arguments: { app: 'deck', text: '# One\n' } }, 3),
      ask('tools/call', { name: 'doc_edit', arguments: { link: 'd1', ops: [{ op: 'text', at: 0, from: 0, to: 3, runs: [{ t: 'Two' }] }] } }, 4),
      ask('tools/call', { name: 'doc_read', arguments: { link: 'd2' } }, 5),
    ];
    const out = execFileSync(process.execPath, [at('packages/doc/tinyoffice.ts'), 'mcp'], {
      input: lines.map((l) => `${JSON.stringify(l)}\n`).join(''),
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    const said = out
      .trimEnd()
      .split('\n')
      .map((l) => JSON.parse(l));
    expect(said.map((m) => m.id)).toStrictEqual([1, 2, 3, 4, 5]);
    expect(said[4].result.structuredContent.text).toBe('# Two\n');
  }, 30_000);
});
