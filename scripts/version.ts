/**
 * Writes dist/version.json (vite.config.ts): the commit, its tag, its date and the policy's script hashes
 * (src/kit/core/version.ts). Nothing comes from the clock, so two builds of one commit are the same bytes. Outside a
 * git checkout the values come from TLO_COMMIT, TLO_TAG and TLO_BUILT (Dockerfile), or are "".
 *
 *   node scripts/version.ts --env       print COMMIT=… TAG=… BUILT=… for `docker compose build`
 */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import type { Version } from '../src/kit/core/version.ts';

/** `git <args>` in `root`, trimmed, or "" when it fails. */
function git(root: string, args: string[]): string {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

/** The commit in `root`, its tag (the highest by name when there are several) and its date. */
export function gitFacts(root: string, env: Record<string, string | undefined> = process.env): { commit: string; tag: string; built: string } {
  const commit = git(root, ['rev-parse', 'HEAD']);
  if (!commit) return givenFacts(env);
  const tags = git(root, ['tag', '--points-at', 'HEAD', '--sort=-v:refname']).split('\n').filter(Boolean);
  // The committer's date, written in UTC so the bytes do not depend on a time zone.
  const date = git(root, ['show', '-s', '--format=%cI', 'HEAD']);
  return { commit, tag: tags[0] ?? '', built: date ? new Date(date).toISOString().replace('.000Z', 'Z') : '' };
}

/** The file's value. `scripts` are the policy's hashes, written without their quotes. */
export function versionOf(facts: { commit: string; tag: string; built: string }, scripts: string[]): Version {
  return { commit: facts.commit, tag: facts.tag, built: facts.built, csp: { scripts: scripts.map((s) => s.replace(/^'|'$/g, '')) } };
}

export const versionJson = (v: Version) => `${JSON.stringify(v, null, 2)}\n`;

/** The values given in the environment, each kept only when it has the right form. All are "" without a commit. */
function givenFacts(env: Record<string, string | undefined>): { commit: string; tag: string; built: string } {
  const commit = /^[0-9a-f]{40}$/.test(env.TLO_COMMIT ?? '') ? env.TLO_COMMIT! : '';
  if (!commit) return { commit: '', tag: '', built: '' };
  const tag = /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(env.TLO_TAG ?? '') ? env.TLO_TAG! : '';
  const built = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(env.TLO_BUILT ?? '') ? env.TLO_BUILT! : '';
  return { commit, tag, built };
}

if (process.argv[1] === import.meta.filename && process.argv.includes('--env')) {
  const f = gitFacts(join(import.meta.dirname, '..'));
  console.log(`COMMIT=${f.commit} TAG=${f.tag} BUILT=${f.built}`);
}
