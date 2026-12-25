// Deploys from GitHub Actions. .github/workflows/deploy.yml runs scripts/deploy.mjs on a tag v* with three secrets,
// compares the live site with the build, and makes the release. Also checked: all actions are pinned to a commit, and
// the script stops with a message when a secret is missing.
import { test, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { yaml } from './yaml.ts';

const root = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const SECRETS = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];

interface Step {
  name?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  with?: Record<string, unknown>;
}
interface Job {
  'runs-on': string;
  needs?: string;
  environment?: string;
  permissions?: Record<string, string>;
  env?: Record<string, string>;
  steps: Step[];
}
interface Workflow {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress': boolean };
  jobs: Record<string, Job>;
}

test('a tag v* runs the deploy, then checks the live site, then makes the release', () => {
  const w = yaml(read('.github/workflows/deploy.yml')) as Workflow;
  // A tag, or a manual run for an existing tag. Not a push to main and not a pull request.
  expect(Object.keys(w.on).sort()).toEqual(['push', 'workflow_dispatch']);
  expect(w.on.push).toEqual({ tags: ['v*'] });
  // It runs only in a repository that names its own site: here a tag must not replace tinylittleoffice.com, which runs version 1.
  expect((w.jobs.deploy as Job & { if: string }).if).toBe("vars.SITE_URL != ''");
  expect(read('.github/workflows/deploy.yml').replace(/^#.*$/gm, '')).not.toContain('tinylittleoffice.com');
  expect((w.on.workflow_dispatch as { inputs: Record<string, { required: boolean }> }).inputs.tag.required).toBe(true);
  // One deploy runs at a time, and the next one does not cancel it.
  expect(w.concurrency).toEqual({ group: 'deploy', 'cancel-in-progress': false });
  expect(w.permissions).toEqual({ contents: 'read' });

  const deploy = w.jobs.deploy;
  expect(deploy['runs-on']).toBe('ubuntu-latest');
  expect(deploy.environment).toBe('production');
  // The job with the Cloudflare token can only read the code.
  expect(deploy.permissions).toEqual({ contents: 'read' });
  const runs = deploy.steps.map((s) => s.run ?? '');
  const at = (cmd: string) => runs.findIndex((r) => r.split('\n').some((l) => l.trim().startsWith(cmd)));
  for (const cmd of ['npm ci', 'npx playwright install --with-deps chromium webkit', 'bash scripts/fonts-box.sh', 'npm run deploy', 'npm run verify-deploy -- "$VITE_SITE_URL"'])
    expect(at(cmd), cmd).toBeGreaterThanOrEqual(0);
  expect(at('npm ci')).toBeLessThan(at('npm run deploy'));
  expect(at('npm run deploy')).toBeLessThan(at('npm run verify-deploy'));
  expect(runs.join('\n')).toMatch(/apt-get install -y[^\n]*fonts-noto-core fonts-noto-cjk fonts-noto-extra/);
  // Only the deploy step gets the secrets, by name. No other step and no job-wide env has them.
  const ship = deploy.steps[at('npm run deploy')];
  expect(ship.env).toEqual(Object.fromEntries(SECRETS.map((k) => [k, `\${{ secrets.${k} }}`])));
  for (const s of deploy.steps.filter((s) => s !== ship)) expect(JSON.stringify(s), s.name).not.toMatch(/secrets\./);
  expect(JSON.stringify(deploy.env ?? {})).not.toMatch(/secrets\./);
  // The tag is checked out with its history, so that version.json has its name and verify-deploy can find its commit.
  const checkout = deploy.steps.find((s) => s.uses?.startsWith('actions/checkout@'))!;
  expect(checkout.with).toMatchObject({ 'fetch-depth': 0 });

  // The release comes after the deploy, with the tag's build attested and the notes from scripts/release-notes.ts as
  // its text.
  const release = w.jobs.release;
  expect(release.needs).toBe('deploy');
  expect(release.permissions).toEqual({ contents: 'write', 'id-token': 'write', attestations: 'write' });
  const rel = release.steps.map((s) => s.run ?? '').join('\n');
  expect(rel).toMatch(/node scripts\/release-notes\.ts [^\n]*> notes\.md/);
  expect(rel).toMatch(/gh release create [^\n]*--notes-file notes\.md/);
  expect(release.steps.some((s) => s.uses?.startsWith('actions/attest-build-provenance@'))).toBe(true);
  expect(JSON.stringify(release)).not.toMatch(/secrets\.(CLOUDFLARE|NPM)/);
  expect(readdirSync(join(root, '.github/workflows')).sort()).toEqual(['ci.yml', 'dependencies.yml', 'deploy.yml', 'package.yml', 'pages.yml']);
});

test('a tag of version 2 or later publishes the package from here, from a commit on main, and only that step has the token', () => {
  const w = yaml(read('.github/workflows/package.yml')) as Workflow;
  expect(w.on).toEqual({ push: { tags: ['v*', '!v0.*', '!v1.*'] } });
  expect(w.permissions).toEqual({ contents: 'read' });
  const job = w.jobs.publish as Job & { if: string };
  expect(job.if).toBe("github.repository == 'aboard-io/tinylittleoffice'");
  expect(job.environment).toBe('production');
  expect(job.permissions).toEqual({ contents: 'read', 'id-token': 'write' });
  const at = (what: string) => job.steps.findIndex((s) => s.run?.includes(what));
  expect(at('git merge-base --is-ancestor "$GITHUB_SHA" origin/main')).toBeLessThan(at('npm ci'));
  expect(at('test/package.test.ts')).toBeLessThan(at('node scripts/publish.mjs'));
  expect(job.steps.filter((s) => JSON.stringify(s).includes('secrets.'))).toEqual([job.steps[at('node scripts/publish.mjs')]]);
  expect(JSON.stringify(w.jobs.release)).not.toMatch(/secrets\./);
});

test('a prerelease is published under its own name and not as latest, and only for the tag of its version', () => {
  const { version } = JSON.parse(read('packages/doc/package.json')) as { version: string };
  const publish = (...args: string[]) =>
    spawnSync(process.execPath, ['scripts/publish.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, NPM_TOKEN: '', ACTIONS_ID_TOKEN_REQUEST_URL: '' } });
  const said = publish(`v${version}`, '--dry-run').stdout;
  expect(said).toBe(`tinylittleoffice ${version}: npm publish --access public --provenance=false --tag ${version.includes('-') ? version.split('-')[1].split('.')[0] : 'latest'}\n`);
  for (const tag of ['v9.9.9', version]) expect(publish(tag).stderr).toMatch(/^Not published: the tag is /);
  expect(publish(`v${version}`).stderr).toBe('Not published: NPM_TOKEN is not set.\n');
});

test('the mirror is built and published after a deploy, or by hand, and checked', () => {
  const w = yaml(read('.github/workflows/pages.yml')) as Workflow & { env: Record<string, string> };
  expect(Object.keys(w.on).sort()).toEqual(['workflow_dispatch', 'workflow_run']);
  expect(w.on.workflow_run).toEqual({ workflows: ['Deploy'], types: ['completed'] });
  expect((yaml(read('.github/workflows/deploy.yml')) as { name: string }).name).toBe('Deploy');
  expect(w.permissions).toEqual({ contents: 'read' });
  expect(w.env.MIRROR).toBe('https://aboard-io.github.io/tinylittleoffice/');
  const job = w.jobs.mirror as Job & { if: string; environment: { name: string } };
  expect(job.if).toContain("github.event.workflow_run.conclusion == 'success'");
  // A fork's deploy publishes no mirror, and version 2 does not replace version 1 on ours.
  expect(job.if).toMatch(/^github\.repository == 'aboard-io\/tinylittleoffice' && \(/);
  expect(job.steps.some((s) => s.run?.includes('[[ "$tag" == v1.* ]] ||'))).toBe(true);
  expect(job.permissions).toEqual({ contents: 'read', pages: 'write', 'id-token': 'write' });
  expect(job.environment.name).toBe('github-pages');
  // It has none of the Cloudflare or npm secrets.
  expect(read('.github/workflows/pages.yml')).not.toMatch(/secrets\./);
  const at = (what: string) => job.steps.findIndex((s) => s.uses?.startsWith(what) || (s.run ?? '').includes(what));
  const order = [
    'actions/checkout@',
    'npm ci',
    'npm run build:mirror',
    'node scripts/check-build.ts',
    'actions/configure-pages@',
    'actions/upload-pages-artifact@',
    'actions/deploy-pages@',
    'version.json?run=',
  ];
  order.forEach((what, i) => expect(at(what), what).toBeGreaterThan(i ? at(order[i - 1]) : -1));
  expect(job.steps[at('actions/checkout@')].with?.ref).toBe('refs/tags/${{ steps.tag.outputs.tag }}');
  expect(job.steps[at('actions/upload-pages-artifact@')].with).toEqual({ path: 'dist', 'include-hidden-files': true });
  // The mirror's settings are in one npm script.
  const scripts = JSON.parse(read('package.json')).scripts as Record<string, string>;
  expect(scripts['build:mirror']).toBe('VITE_SITE_URL=https://aboard-io.github.io/tinylittleoffice/ VITE_CSP_META=1 VITE_CARDS=0 VITE_TINIER=https://tinier.tinylittleoffice.com/ npm run build');
});

test('workflow actions are pinned by commit hash, with the version beside it', () => {
  const dir = join(root, '.github/workflows');
  let seen = 0;
  for (const f of readdirSync(dir)) {
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      const m = /^\s*(?:-\s+)?uses:\s*(.*)$/.exec(line);
      if (!m) continue;
      seen++;
      if (m[1].startsWith('./')) continue;
      expect(m[1], `${f}: ${line.trim()}`).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
    }
  }
  expect(seen).toBeGreaterThanOrEqual(6);
});

test('CI runs on pushes to main, on pull requests and by hand, with no secret', () => {
  const ci = yaml(read('.github/workflows/ci.yml')) as Workflow;
  expect(ci.on).toEqual({ push: { branches: ['main'] }, pull_request: null, workflow_dispatch: null });
  expect(read('.github/workflows/ci.yml')).not.toMatch(/secrets\./);
});

test("Dependabot's pull requests get an updated dependencies page and a CI run", () => {
  const w = yaml(read('.github/workflows/dependencies.yml')) as Workflow;
  expect(w.on).toEqual({ pull_request: { branches: ['main'] } });
  expect(w.permissions).toEqual({ contents: 'read' });
  const job = w.jobs.page as Job & { if: string };
  expect(job.if).toContain("github.actor == 'dependabot[bot]'");
  expect(job.permissions).toEqual({ contents: 'write', actions: 'write' });
  const runs = job.steps.map((s) => s.run ?? '').join('\n');
  expect(runs).toContain('npm ci --ignore-scripts');
  expect(runs.indexOf('npm run docs:deps')).toBeLessThan(runs.indexOf('git push'));
  expect(runs.indexOf('git push')).toBeLessThan(runs.indexOf('gh workflow run ci.yml'));
  expect(read('.github/workflows/dependencies.yml')).not.toMatch(/secrets\./);
});

/**
 * Runs the deploy script with `--dry-run` in an empty folder, so without this checkout's .env, and with `env` but none
 * of the three secrets of this process. With `stub`, the folder is a git repository with one commit, and `npx`, `npm`
 * and `node` are replaced on PATH by a stub that logs its command line and environment and runs nothing. `npx wrangler
 * secret list` prints `stub.list`, or fails if it is null. Returns the log as one entry for each command.
 */
function deploy(files: Record<string, string>, env: Record<string, string> = {}, stub?: { list: string | null }) {
  const dir = mkdtempSync(join(tmpdir(), 'tlo-deploy-'));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    // The secrets and the runner's own identity (ACTIONS_ID_TOKEN_REQUEST_URL on GitHub, which turns on provenance) are
    // removed from the dry run unless a test passes them.
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRETS.includes(k) && !k.startsWith('ACTIONS_')));
    let PATH = clean.PATH ?? '';
    const log = join(dir, '..', `${dir.split('/').at(-1)}.log`);
    if (stub) {
      const git = (...a: string[]) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd: dir });
      git('init', '-q');
      git('add', '-A');
      git('commit', '-q', '--allow-empty', '-m', 'a commit');
      const bin = join(dir, '.stub');
      mkdirSync(bin);
      const list = stub.list === null ? 'echo "Authentication error [code: 10000]" >&2; exit 1' : `printf '%s' '${stub.list}'`;
      for (const name of ['npx', 'npm', 'node'])
        writeFileSync(join(bin, name), `#!/bin/sh\n{ echo "=== ${name} $*"; env; } >> '${log}'\ncase "${name} $*" in "npx wrangler secret list"*) ${list};; esac\nexit 0\n`, { mode: 0o755 });
      PATH = `${bin}:${PATH}`;
    }
    const r = spawnSync(process.execPath, [join(root, 'scripts/deploy.mjs'), '--dry-run'], { cwd: dir, env: { ...clean, ...env, PATH }, encoding: 'utf8' });
    let calls: { cmd: string; env: string }[] = [];
    try {
      calls = readFileSync(log, 'utf8')
        .split(/^=== /m)
        .filter(Boolean)
        .map((c) => ({ cmd: c.slice(0, c.indexOf('\n')), env: c.slice(c.indexOf('\n')) }));
    } catch {
      calls = [];
    }
    rmSync(log, { force: true });
    return { ...r, calls };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('with a secret missing the deploy stops before any check and names it', () => {
  const none = deploy({});
  expect(none.status).toBe(1);
  expect(none.stdout).not.toMatch(/▸/);
  expect(none.stderr).toMatch(/^Not deployed: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are not set\. /);

  // The environment comes before this checkout's .env. No value is printed.
  const one = deploy({ '.env': 'CLOUDFLARE_API_TOKEN="cf-token-from-dotenv"\n' });
  expect(one.status).toBe(1);
  expect(one.stderr).toMatch(/^Not deployed: CLOUDFLARE_ACCOUNT_ID is not set\. /);
  expect(one.stderr).toMatch(/repository secret/);
  expect(one.stderr).toMatch(/\.env/);
  expect(one.stdout + one.stderr).not.toMatch(/cf-token-from-dotenv/);
});

/** Stub values for the two secrets. */
const STUB = { CLOUDFLARE_API_TOKEN: 'stub-cf-token', CLOUDFLARE_ACCOUNT_ID: 'stub-cf-account' };

test('only Wrangler gets the secrets, and the checks do not', () => {
  const r = deploy({}, STUB, { list: '[{"name":"BRAKE_KEY","type":"secret_text"}]' });
  expect(r.status, r.stderr).toBe(0);
  const checks = r.calls.filter((c) => /^(npm run|node) /.test(c.cmd));
  const wrangler = r.calls.filter((c) => c.cmd.startsWith('npx wrangler '));
  // All checks ran: types, strings, unit and browser tests, the smoke test, the policy and the version.
  expect(checks.map((c) => c.cmd)).toEqual(['npm run -s typecheck', 'npm run -s i18n:check', 'npm run -s test:unit', 'npm run -s test:browser', 'node scripts/check-build.ts']);
  expect(r.calls.some((c) => c.cmd.startsWith('npx playwright test'))).toBe(true);
  for (const c of r.calls.filter((c) => !c.cmd.startsWith('npx wrangler '))) for (const k of SECRETS) expect(c.env, `${c.cmd}: ${k}`).not.toMatch(new RegExp(`^${k}=`, 'm'));
  expect(wrangler.map((c) => c.cmd)).toEqual([
    'npx wrangler secret list -c backends/cloudflare/tinier/wrangler.jsonc --format json',
    'npx wrangler secret list -c backends/cloudflare/site/wrangler.jsonc --format json',
    'npx wrangler secret list -c backends/cloudflare/journal/wrangler.jsonc --format json',
  ]);
  expect(wrangler[0].env).toMatch(/^CLOUDFLARE_API_TOKEN=stub-cf-token$/m);
  expect(wrangler[0].env).toMatch(/^CLOUDFLARE_ACCOUNT_ID=stub-cf-account$/m);
  expect(r.stdout + r.stderr).not.toMatch(/stub-cf-token|stub-cf-account/);
});

test('the deploy stops if a Worker has no BRAKE_KEY or its secrets cannot be listed', () => {
  const none = deploy({}, STUB, { list: '[]' });
  expect(none.status).toBe(1);
  expect(none.stderr).toMatch(/^Not deployed: the shortener has no BRAKE_KEY\. /);
  expect(none.stdout.split('the shortener has its BRAKE_KEY\n')[1] ?? '').not.toMatch(/▸/);
  expect(none.calls.map((c) => c.cmd)).toEqual(['npx wrangler secret list -c backends/cloudflare/tinier/wrangler.jsonc --format json']);

  const failed = deploy({}, STUB, { list: null });
  expect(failed.status).toBe(1);
  expect(failed.stderr).toMatch(/^Not deployed: Wrangler could not list the shortener's secrets with this token and account \(Authentication error \[code: 10000\]\)\./);
  expect(failed.calls).toHaveLength(1);
});

test('a dry run lists the steps', () => {
  const list = '[{"name":"BRAKE_KEY"}]';
  const here = deploy({}, STUB, { list });
  expect(here.status, here.stderr).toBe(0);
  const lines = here.stdout.slice(here.stdout.indexOf('Dry run:')).split('\n');
  const at = (s: string) => lines.findIndex((l) => l.includes(s));
  expect(at("the shortener's tables: npx wrangler d1 migrations apply tinier --remote -c backends/cloudflare/tinier/wrangler.jsonc")).toBeGreaterThan(0);
  expect(at("the shortener's tables:")).toBeLessThan(at('the site: npx wrangler deploy'));
  expect(at("the shortener's tables:")).toBeLessThan(at('the shortener: npx wrangler deploy -c backends/cloudflare/tinier/wrangler.jsonc'));
  expect(at('the shortener: npx wrangler deploy')).toBeLessThan(at('the journal: npx wrangler deploy -c backends/cloudflare/journal/wrangler.jsonc'));
});

test("a deploy that still names tinylittleoffice.com is refused, and a copy's own names are not", () => {
  const list = '[{"name":"BRAKE_KEY"}]';
  // As the files are here, so nobody replaces the live site from this checkout.
  for (const who of ['site', 'tinier', 'journal']) {
    const path = `backends/cloudflare/${who}/wrangler.jsonc`;
    const r = deploy({ [path]: read(path) }, STUB, { list });
    expect(r.status, who).toBe(1);
    expect(r.stderr).toContain(`${path} still names tinylittleoffice.com`);
    expect(r.calls).toEqual([]);
    const own = deploy({ [path]: read(path).replaceAll('tinylittleoffice.com', 'office.example.org') }, STUB, { list });
    expect(own.status, own.stderr).toBe(0);
  }
});
