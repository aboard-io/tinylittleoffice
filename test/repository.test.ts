// The public repository: no old names or local paths, correct package metadata, a license and a short README, and a CI
// that runs the same checks as the deploy (scripts/deploy.mjs).
import { test, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../src/kit/core/version.ts';
import { yaml } from './yaml.ts';

const root = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const URL = 'https://github.com/aboard-io/tinylittleoffice';

const ymls = (dir: string): string[] =>
  readdirSync(join(root, dir), { recursive: true })
    .map(String)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => `${dir}/${f}`);

test('the YAML reader accepts what the files use and refuses the rest', () => {
  expect(yaml('a: 1\nb:\n  - x\n  - k: v\n    l: [m, "n"]\nc: |\n  one\n    two\nd: true\ne: x@1 # v1\n')).toEqual({ a: 1, b: ['x', { k: 'v', l: ['m', 'n'] }], c: 'one\n  two\n', d: true, e: 'x@1' });
  for (const bad of ['a: 1\n\tb: 2\n', 'a:\n  b: 1\n c: 2\n', 'a: {b: 1}\n', 'a: 1\na: 2\n', 'a: b: c\n']) expect(() => yaml(bad), bad).toThrow();
});

test('the YAML files in .github are valid', () => {
  const files = ymls('.github');
  expect(files).toEqual(expect.arrayContaining(['.github/workflows/ci.yml', '.github/dependabot.yml']));
  for (const f of files) expect(() => yaml(read(f)), f).not.toThrow();
});

test('no old name or local path is in the tree, except in docs/history', () => {
  const old = ['ftrain', 'tinyoffice'].join('/');
  const home = ['', 'home', 'exedev'].join('/');
  const r = spawnSync('git', ['grep', '-n', '-I', '-F', '-e', old, '-e', home, '--', '.', ':!docs/history'], { cwd: root, encoding: 'utf8' });
  expect(r.status === 0 ? r.stdout.trim().split('\n') : [], r.stderr).toEqual([]);
  expect(`https://github.com/${REPO}`).toBe(URL);
});

test("the site's package is private, and the command line's is published with metadata", () => {
  for (const path of ['package.json', 'packages/doc/package.json']) {
    const p = JSON.parse(read(path));
    expect(p.private, path).toBe(path === 'package.json' ? true : undefined);
    expect(p.license, path).toBe('MIT');
    expect(p.homepage, path).toBe(path === 'package.json' ? 'https://tinylittleoffice.com' : `${URL}/blob/main/docs/library.md`);
    expect(p.repository, path).toEqual({ type: 'git', url: URL, ...(path === 'package.json' ? {} : { directory: 'packages/doc' }) });
    expect(p.bugs, path).toEqual({ url: `${URL}/issues` });
  }
  expect(JSON.parse(read('package.json')).name).toBe('tinylittleoffice');
  expect(JSON.parse(read('packages/doc/package.json')).name).toBe('tinylittleoffice');
  expect(JSON.parse(read('package-lock.json')).name).toBe('tinylittleoffice');
});

// The repository has only a license and a README, both short: no code of conduct, contributing guide, security policy
// or templates. The README says that a security problem is reported through GitHub's private vulnerability reporting.
// test/docs.test.ts checks what it says about saving.
test('the repository has a license and a short README, and no other such files', () => {
  expect(read('LICENSE')).toMatch(/^MIT License\n\nCopyright \(c\) 2026 Paul Ford\n/);
  expect(read('LICENSE').trim().split('\n').length).toBeLessThanOrEqual(21);
  // The README lists the apps with a sample document for each, in one or two screens.
  expect(read('README.md').trim().split('\n').length).toBeLessThanOrEqual(90);
  expect(read('README.md')).not.toMatch(/security@/);
  for (const f of ['CODE_OF_CONDUCT.md', 'CONTRIBUTING.md', 'SECURITY.md', '.github/PULL_REQUEST_TEMPLATE.md', '.github/ISSUE_TEMPLATE']) expect(existsSync(join(root, f)), f).toBe(false);
  expect(readdirSync(join(root, '.github')).sort()).toEqual(['dependabot.yml', 'workflows']);
});

/**
 * What the deploy runs before it ships (run(what, cmd) in scripts/deploy.mjs), without Wrangler's deploys and the full
 * e2e run.
 */
const deployChecks = () =>
  [...read('scripts/deploy.mjs').matchAll(/run\('([^']+)', '([^']+)'\)/g)].map((m) => m[2].replaceAll(' -s ', ' ')).filter((cmd) => !cmd.startsWith('npx wrangler') && cmd !== 'npx playwright test');

test("CI runs the deploy's checks on pushes and pull requests, in both browsers", () => {
  const ci = yaml(read('.github/workflows/ci.yml')) as { on: Record<string, unknown>; jobs: Record<string, { 'runs-on': string; steps: { run?: string }[] }> };
  expect(Object.keys(ci.on).sort()).toEqual(['pull_request', 'push', 'workflow_dispatch']);
  const job = Object.values(ci.jobs)[0];
  expect(Object.keys(ci.jobs)).toEqual(['check']);
  expect(job['runs-on']).toBe('ubuntu-latest');
  const runs = job.steps.flatMap((s) => (s.run ?? '').split('\n').map((l) => l.trim().replaceAll(' -s ', ' '))).filter(Boolean);
  const checks = deployChecks();
  expect(checks.length).toBeGreaterThanOrEqual(7);
  // CI runs every end-to-end spec; a deploy, unless told --full, runs a few.
  for (const cmd of checks) expect(runs, cmd).toContain(cmd.replace(/^npx playwright test .*/, 'npx playwright test'));
  for (const cmd of ['npm ci', 'npx playwright install --with-deps chromium webkit', 'npm run lint']) expect(runs, cmd).toContain(cmd);
  expect(runs.indexOf('npm ci')).toBe(0);
  expect(runs.join('\n')).toMatch(/apt-get install -y[^\n]*fonts-noto-core fonts-noto-cjk fonts-noto-extra/);
});

test('dependabot asks for npm updates weekly, grouped', () => {
  const d = yaml(read('.github/dependabot.yml')) as { version: number; updates: { 'package-ecosystem': string; schedule: { interval: string }; groups: Record<string, unknown> }[] };
  expect(d.version).toBe(2);
  const npm = d.updates.find((u) => u['package-ecosystem'] === 'npm')!;
  expect(npm.schedule.interval).toBe('weekly');
  expect(Object.keys(npm.groups).length).toBeGreaterThan(0);
});
