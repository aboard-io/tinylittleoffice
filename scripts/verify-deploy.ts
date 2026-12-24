/**
 * Checks that a running site is the build of its commit (docs/threat-model.md, "Checking it yourself"). /version.json
 * names the commit. The script builds it in a fresh checkout (scripts/builds.ts), or uses this checkout's dist/ when
 * it is that build. It then fetches every file from the site and compares hashes. It prints a table and exits 1 on
 * any difference.
 *
 *   npm run verify-deploy -- https://tinylittleoffice.com/            the commit the site says it runs
 *   node scripts/verify-deploy.ts https://tinylittleoffice.com/ v1.0  against that commit or tag
 *
 * The build uses the site's address as VITE_SITE_URL, unless .env or the environment sets it. _headers is not
 * compared, because the host does not serve it.
 */
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCommit, commitOf, distIs, hashTree, ROOT, sha256, viteEnv, type Made } from './builds.ts';
import { isVersion, type Version } from '../src/kit/core/version.ts';

/** A file of the build, and how the site's copy compares. */
export interface Row {
  path: string;
  want: string;
  got: string | null;
  /** "same", "differs", or why the site's copy could not be fetched ("404", "failed: …"). */
  status: string;
}

/** The paths the site serves: every file but _headers. */
export const served = (built: Map<string, string>) => [...built.keys()].filter((p) => p !== '_headers');
export const addressOf = (site: string, path: string) => new URL(path.replace(/(^|\/)index\.html$/, '$1'), site).href;

/** The rows as a table: the path, twelve characters of each hash, and the result. */
export function table(rows: Row[]): string {
  const w = Math.max(4, ...rows.map((r) => r.path.length));
  const line = (a: string, b: string, c: string, d: string) => `${a.padEnd(w)}  ${b.padEnd(12)}  ${c.padEnd(12)}  ${d}`;
  return [
    line('file', 'built', 'live', ''),
    line('-'.repeat(w), '-'.repeat(12), '-'.repeat(12), '-'.repeat(7)),
    ...rows.map((r) => line(r.path, r.want.slice(0, 12), r.got?.slice(0, 12) ?? '-', r.status)),
  ].join('\n');
}

/** Cloudflare's bot-detection script, which the edge can add to a page. It is removed before the page is hashed. The site's policy blocks it. */
const INJECTED = /<script>\(function\(\)\{[^<]*challenge-platform[\s\S]*?<\/script>/g;
export function ours(bytes: Uint8Array, type: string | null): Uint8Array {
  if (!type?.startsWith('text/html')) return bytes;
  const text = new TextDecoder().decode(bytes);
  return INJECTED.test(text) ? new TextEncoder().encode(text.replace(INJECTED, '')) : bytes;
}

/** Fetches each file from `site`, six at a time, and compares it with the build's hash. */
export async function compare(site: string, built: Map<string, string>, get: typeof fetch = fetch): Promise<Row[]> {
  const paths = served(built);
  const rows: Row[] = new Array(paths.length);
  let next = 0;
  const worker = async () => {
    while (next < paths.length) {
      const i = next++;
      const path = paths[i];
      const want = built.get(path)!;
      try {
        const res = await get(addressOf(site, path), { cache: 'no-store', redirect: 'follow' });
        if (!res.ok) rows[i] = { path, want, got: null, status: String(res.status) };
        else {
          const got = sha256(ours(new Uint8Array(await res.arrayBuffer()), res.headers.get('content-type')));
          rows[i] = { path, want, got, status: got === want ? 'same' : 'differs' };
        }
      } catch (e) {
        rows[i] = { path, want, got: null, status: `failed: ${(e as Error).message}` };
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return rows;
}

async function main() {
  const [site, ref] = process.argv.slice(2);
  if (!site || !/^https?:\/\//.test(site)) {
    console.error('Usage: node scripts/verify-deploy.ts <site url> [commit or tag]');
    process.exit(2);
  }
  const base = site.endsWith('/') ? site : `${site}/`;
  let live: Version | null = null;
  try {
    const res = await fetch(new URL('version.json', base), { cache: 'no-store' });
    const v: unknown = res.ok ? await res.json() : null;
    live = isVersion(v) ? v : null;
  } catch {
    live = null;
  }
  if (live) console.log(`${base} says it runs ${live.commit.slice(0, 7)}${live.tag ? ` (${live.tag})` : ''}, committed ${live.built}.`);
  else console.log(`${base} has no /version.json it can be asked for.`);
  const name = ref ?? live?.commit;
  if (!name) {
    console.error('Name the commit to check it against: node scripts/verify-deploy.ts <url> <commit>');
    process.exit(2);
  }
  const commit = commitOf(name);
  if (!commit) {
    console.error(`No commit ${name} in this checkout: git fetch --tags, then again.`);
    process.exit(2);
  }
  if (live && live.commit !== commit) console.log(`  ! the site says ${live.commit.slice(0, 7)}; checking it against ${commit.slice(0, 7)} as asked.`);

  // This checkout's dist/ when it is that commit's build, else a fresh build.
  const dist = join(ROOT, 'dist');
  let made: Made | null = null;
  if (distIs(commit)) console.log(`Using dist/, the build of ${commit.slice(0, 7)} already here.`);
  else {
    const site = viteEnv().VITE_SITE_URL ?? base;
    console.log(`Building ${commit.slice(0, 7)} for ${site}…`);
    made = buildCommit(commit, 'verify', { env: { VITE_SITE_URL: site } });
  }
  try {
    const built = hashTree(made?.dist ?? dist);
    const rows = await compare(base, built);
    console.log(`\n${table(rows)}\n`);
    const bad = rows.filter((r) => r.status !== 'same');
    if (bad.length) {
      console.error(`  ✗ ${bad.length} of ${rows.length} files are not the build of ${commit.slice(0, 7)}.`);
      process.exitCode = 1;
    } else console.log(`  ✓ every one of ${rows.length} files is the build of ${commit.slice(0, 7)}.`);
  } finally {
    made?.done();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
