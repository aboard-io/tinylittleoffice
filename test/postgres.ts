// A real Postgres for the tests, without an npm package. It starts a private cluster in a temporary directory, on a
// socket and no port, and removes it afterwards. It also has the small part of a client that the stores need (Client in
// backends/postgres/postgres.ts): extended queries over the wire protocol, with parameters and results as text,
// converted as node-postgres does (an int8 to a string, a bytea to a Buffer).
import { execFileSync, spawn } from 'node:child_process';
import { chownSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { connect as dial, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Client } from '../backends/postgres/postgres.ts';

/**
 * The folder of initdb and postgres: PG_BIN, the path, or a Debian package's folder (the newest). Null if there is
 * none.
 */
export function postgresBin(): string | null {
  const debian = '/usr/lib/postgresql';
  const packaged = existsSync(debian) ? readdirSync(debian).sort((a, b) => Number(b) - Number(a)) : [];
  const places = [process.env.PG_BIN ?? '', ...(process.env.PATH ?? '').split(':'), ...packaged.map((v) => `${debian}/${v}/bin`)];
  return places.find((dir) => dir && existsSync(join(dir, 'initdb')) && existsSync(join(dir, 'postgres'))) ?? null;
}

type Row = Record<string, unknown>;
const cstr = (s: string) => Buffer.from(`${s}\0`);
const i16 = (n: number) => Buffer.from([n >> 8, n & 255]);
const i32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n);
  return b;
};
const message = (type: string, ...parts: Uint8Array[]) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from(type), i32(body.length + 4), body]);
};
const param = (v: unknown) => {
  if (v === null || v === undefined) return i32(-1);
  const b = Buffer.from(v instanceof Uint8Array ? `\\x${Buffer.from(v).toString('hex')}` : String(v), 'utf8');
  return Buffer.concat([i32(b.length), b]);
};
/**
 * Converts a column's text by its type as node-postgres does: int2 and int4 to numbers, bytea to bytes, and the rest,
 * int8 included, stays text.
 */
const value = (type: number, b: Buffer) => (type === 21 || type === 23 ? Number(b) : type === 17 ? Buffer.from(b.subarray(2).toString(), 'hex') : b.toString());

/** One connection, with one query at a time. */
class Connection implements Client {
  private socket: Socket;
  private held = Buffer.alloc(0);
  private columns: { name: string; type: number }[] = [];
  private rows: Row[] = [];
  private error: Error | null = null;
  private settle: { done(): void; fail(e: Error): void } = { done() {}, fail() {} };
  private last: Promise<unknown>;
  constructor(path: string) {
    this.socket = dial(path);
    this.socket.on('data', (d) => this.read(d as Buffer));
    this.socket.on('error', (e) => this.settle.fail(e));
    // A server that is still starting says so and closes the connection.
    this.socket.on('close', () => this.settle.fail(this.error ?? new Error('the server hung up')));
    const hello = Buffer.concat([i32(196608), cstr('user'), cstr('postgres'), cstr('database'), cstr('postgres'), Buffer.from([0])]);
    this.last = this.send(Buffer.concat([i32(hello.length + 4), hello]));
  }
  /** Resolves when the server accepts queries. */
  ready() {
    return this.last;
  }
  query(text: string, params: unknown[] = []) {
    const sent = [
      message('P', cstr(''), cstr(text), i16(0)),
      message('B', cstr(''), cstr(''), i16(0), i16(params.length), ...params.map(param), i16(0)),
      message('D', Buffer.from('P'), cstr('')),
      message('E', cstr(''), i32(0)),
      message('S'),
    ];
    const answer = this.last.then(() => this.send(Buffer.concat(sent)));
    this.last = answer.catch(() => {});
    return answer;
  }
  end() {
    this.socket.end(message('X'));
  }
  private send(bytes: Buffer): Promise<{ rows: Row[] }> {
    [this.columns, this.rows, this.error] = [[], [], null];
    return new Promise((done, fail) => {
      this.settle = { done: () => (this.error ? fail(this.error) : done({ rows: this.rows })), fail };
      this.socket.write(bytes);
    });
  }
  private read(data: Buffer) {
    this.held = Buffer.concat([this.held, data]);
    while (this.held.length >= 5 && this.held.length > this.held.readInt32BE(1)) {
      const end = 1 + this.held.readInt32BE(1);
      const [type, body] = [String.fromCharCode(this.held[0]), this.held.subarray(5, end)];
      this.held = this.held.subarray(end);
      if (type === 'Z') this.settle.done();
      else if (type === 'E') this.error = new Error(body.toString().replaceAll('\0', ' '));
      else if (type === 'T') this.columns = this.described(body);
      else if (type === 'D') this.rows.push(this.row(body));
    }
  }
  private described(b: Buffer) {
    let at = 2;
    return Array.from({ length: b.readInt16BE(0) }, () => {
      const end = b.indexOf(0, at);
      const column = { name: b.toString('utf8', at, end), type: b.readInt32BE(end + 7) };
      at = end + 19;
      return column;
    });
  }
  private row(b: Buffer): Row {
    let at = 2;
    return Object.fromEntries(
      this.columns.map(({ name, type }) => {
        const size = b.readInt32BE(at);
        at += 4 + Math.max(0, size);
        return [name, size < 0 ? null : value(type, b.subarray(at - size, at))];
      }),
    );
  }
}

/**
 * A cluster and a pool of `size` connections. Each query goes to the next connection, so that queries made together run
 * together.
 */
export async function startPostgres(bin: string, size = 8): Promise<Client & { end(): Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), 'tlo-pg-'));
  // Postgres refuses to run as root, so root starts it as the `postgres` user, or as nobody.
  const root = process.getuid?.() === 0;
  const [, uid, gid] = /^postgres:[^:]*:(\d+):(\d+):/m.exec(root ? readFileSync('/etc/passwd', 'utf8') : '') ?? ['', 65534, 65534];
  const as = root ? { uid: Number(uid), gid: Number(gid), cwd: dir } : { cwd: dir };
  if (root) chownSync(dir, as.uid!, as.gid!);
  execFileSync(join(bin, 'initdb'), ['-D', join(dir, 'db'), '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C', '--no-sync'], { ...as, stdio: 'pipe' });
  const server = spawn(join(bin, 'postgres'), ['-D', join(dir, 'db'), '-k', dir, '-c', 'listen_addresses=', '-c', 'fsync=off'], { ...as, stdio: 'ignore' });
  const gone = new Promise((done) => server.once('exit', done));
  const kill = () => (server.kill('SIGQUIT'), rmSync(dir, { recursive: true, force: true }));
  process.once('exit', kill);
  const end = async () => {
    process.off('exit', kill);
    server.kill('SIGINT');
    await gone;
    rmSync(dir, { recursive: true, force: true });
  };
  const open = async () => {
    for (let tries = 0; ; tries++) {
      const c = new Connection(join(dir, '.s.PGSQL.5432'));
      try {
        await c.ready();
        return c;
      } catch (e) {
        if (tries === 200) throw (await end(), e);
        await new Promise((r) => setTimeout(r, 50));
      }
    }
  };
  const first = await open();
  const pool = [first, ...(await Promise.all(Array.from({ length: size - 1 }, open)))];
  let next = 0;
  return {
    query: (text, params) => pool[next++ % size].query(text, params),
    end: async () => (pool.forEach((c) => c.end()), end()),
  };
}
