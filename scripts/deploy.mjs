#!/usr/bin/env node
/**
 * Deploys the site, the shortener and the journal to Cloudflare, and the package to npm. A tag v* runs it on GitHub
 * (.github/workflows/deploy.yml); a maintainer may run it locally (docs/self-host.md).
 *
 *   npm run deploy                 checks, then deploys
 *   npm run deploy -- --visual     always run the smoke tests
 *   npm run deploy -- --full       run every e2e spec first (slow)
 *   npm run deploy -- --dry-run    only the checks (uncommitted changes allowed)
 *
 * The checks are the types, the strings, the unit and browser tests, the build and scripts/check-build.ts. If
 * something on screen changed since the last deploy (recorded in .wrangler/deployed), the smoke tests run on the
 * built site too. Then it deploys, in order: the shortener's migrations, the site, the shortener, the journal, and
 * packages/doc on npm if npm does not have its version.
 *
 * CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and NPM_TOKEN come from the environment or .env. They are removed from
 * the environment before any check runs, so no test, build or dependency sees them, and are given only to Wrangler
 * and npm. The script stops before the checks if one is missing, or if a Worker has no BRAKE_KEY.
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = new Set(process.argv.slice(2));
const known = ['--dry-run', '--visual', '--full'];
for (const a of args) if (!known.includes(a)) (console.error(`Unknown option ${a}; the options are ${known.join(', ')}.`), process.exit(2));
const dry = args.has('--dry-run');
const stop = (sentence) => (console.error(sentence), process.exit(1));

// The three secrets, from the environment or .env, removed from the environment.
const dotenv = existsSync('.env')
  ? Object.fromEntries([...readFileSync('.env', 'utf8').matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/gm)].map(([, k, v]) => [k, v.replace(/^(["'])(.*)\1$/, '$2')]))
  : {};
const secret = {};
for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'NPM_TOKEN']) {
  const v = process.env[k] || dotenv[k];
  delete process.env[k];
  if (v) secret[k] = v;
}
// A beta is served elsewhere and must not become npm's `latest`. This script would do both wrong.
const version = existsSync('package.json') ? (JSON.parse(readFileSync('package.json', 'utf8')).version ?? '') : '';
if (version.includes('-beta')) stop(`Not deployed: ${version} is a beta, and this script replaces the live site and npm's latest.`);
const cli = existsSync('packages/doc/package.json') ? JSON.parse(readFileSync('packages/doc/package.json', 'utf8')) : { private: true };
const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', ...(cli.private ? [] : ['NPM_TOKEN'])].filter((k) => !secret[k]);
if (missing.length) {
  const names = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}`;
  stop(
    `Not deployed: ${names} ${missing.length === 1 ? 'is' : 'are'} not set. On GitHub ${missing.length === 1 ? 'it is a repository secret' : 'each is a repository secret'} the deploy workflow names; ` +
      `on a machine, put ${missing.length === 1 ? 'it' : 'them'} in the environment or in this checkout's .env (never committed). docs/self-host.md says where each comes from.`,
  );
}
/** The environment for Wrangler: this one, with the Cloudflare token and account. */
const cloudflare = { ...process.env, CLOUDFLARE_API_TOKEN: secret.CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID: secret.CLOUDFLARE_ACCOUNT_ID };

const run = (what, cmd, env = process.env) => {
  const t = Date.now();
  process.stdout.write(`\n▸ ${what}\n`);
  execSync(cmd, { stdio: 'inherit', env });
  console.log(`  ✓ ${what} (${((Date.now() - t) / 1000).toFixed(0)} s)`);
};

// Checks that each Worker has its BRAKE_KEY, which a person sets with `wrangler secret put`. This also tests the
// token.
for (const [who, config] of [
  ['the shortener', 'backends/cloudflare/tinier/wrangler.jsonc'],
  ['the site', 'backends/cloudflare/site/wrangler.jsonc'],
  ['the journal', 'backends/cloudflare/journal/wrangler.jsonc'],
]) {
  process.stdout.write(`\n▸ ${who} has its BRAKE_KEY\n`);
  let names;
  try {
    names = JSON.parse(execSync(`npx wrangler secret list -c ${config} --format json`, { encoding: 'utf8', env: cloudflare, stdio: ['ignore', 'pipe', 'pipe'] })).map((s) => s.name);
  } catch (e) {
    stop(
      `Not deployed: Wrangler could not list ${who}'s secrets with this token and account (${String(e.stderr || e.message)
        .trim()
        .split('\n')
        .find((l) => /\S/.test(l))}).`,
    );
  }
  if (!names.includes('BRAKE_KEY')) stop(`Not deployed: ${who} has no BRAKE_KEY. Set it once, by hand: openssl rand -base64 32 | npx wrangler secret put BRAKE_KEY -c ${config}`);
  console.log(`  ✓ ${who} has its BRAKE_KEY`);
}
const git = (cmd) => execSync(`git ${cmd}`, { encoding: 'utf8' }).trim();

if (git('status --porcelain') && !dry) {
  console.error('There are changes not committed: commit them first, so what ships is a commit.');
  process.exit(1);
}
const head = git('rev-parse HEAD');
const RECORD = '.wrangler/deployed';
const last = existsSync(RECORD) ? readFileSync(RECORD, 'utf8').trim() : '';
/** The files changed since the last deploy, or null when that is unknown. */
let changed = null;
try {
  if (last) changed = git(`diff --name-only ${last} ${head}`).split('\n').filter(Boolean);
} catch {
  changed = null;
}

/** Whether a file can change what is on screen: the kit, an editor, a style or the page. Not a definition, a model, templates or tests. */
const onScreen = (f) =>
  /\.css$/.test(f) ||
  /^src\/main\.ts$/.test(f) ||
  /^src\/(kit|styles|i18n)\//.test(f) ||
  (/^src\/apps\/[^/]+\/[^/]+\.ts$/.test(f) && !/\/(def|model|templates)\.ts$/.test(f)) ||
  /^(index\.html|vite\.config\.ts|package-lock\.json)$/.test(f) ||
  /^e2e\//.test(f) ||
  (/^public\//.test(f) && !/^public\/og\//.test(f));

const seen = (changed ?? []).filter(onScreen);
const smoke = args.has('--visual') || args.has('--full') || !changed || seen.length > 0;
console.log(
  changed
    ? `Since the last deploy (${last.slice(0, 7)}): ${changed.length} files changed, ${seen.length} on screen${seen.length ? ': ' + seen.slice(0, 6).join(', ') + (seen.length > 6 ? '…' : '') : ''}.`
    : 'No record of the last deploy here: everything is checked.',
);

run('types', 'npm run -s typecheck');
run('strings', 'npm run -s i18n:check');
run('unit tests', 'npm run -s test:unit');
run('the kit and the editors, in Chromium', 'npm run -s test:browser');
// Playwright builds the site itself (playwright.config.ts); dist/ is that build afterwards.
if (args.has('--full')) run('every e2e spec on the built site', 'npx playwright test');
else if (smoke) run('the smoke run on the built site', 'npx playwright test e2e/smoke.spec.ts e2e/keyboard.spec.ts e2e/a11y.spec.ts e2e/offline.spec.ts');
else run('build', 'npm run -s build');
run('the policy and the version', 'node scripts/check-build.ts');

/** On a GitHub runner with id-token: write, npm records where the package was built. */
const provenance = Boolean(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
const ship = [
  // The tables first, so the shortener never runs without them. CI stops wrangler asking a question.
  ["the shortener's tables", 'npx wrangler d1 migrations apply tinier --remote -c backends/cloudflare/tinier/wrangler.jsonc', { ...cloudflare, CI: 'true' }],
  ['the site', 'npx wrangler deploy -c backends/cloudflare/site/wrangler.jsonc', cloudflare],
  ['the shortener', 'npx wrangler deploy -c backends/cloudflare/tinier/wrangler.jsonc', cloudflare],
  ['the journal', 'npx wrangler deploy -c backends/cloudflare/journal/wrangler.jsonc', cloudflare],
];
if (dry) {
  console.log(`\nDry run: ${head.slice(0, 7)} checked, nothing deployed. A deploy would now run:`);
  for (const [what, cmd] of ship) console.log(`  ${what}: ${cmd}`);
  console.log(
    `  the command line, on npm: ${cli.private ? 'nothing (packages/doc is private)' : `${cli.name} ${cli.version}, if npm has not that version: npm publish --access public --provenance=${provenance}`}`,
  );
  process.exit(0);
}
for (const [what, cmd, env] of ship) run(what, cmd, env);
mkdirSync('.wrangler', { recursive: true });
writeFileSync(RECORD, head + '\n');
publishCli();
console.log(`\nDeployed ${head.slice(0, 7)}.`);

/**
 * Publishes packages/doc if it is not private and npm does not have its version. NPM_TOKEN goes to npm as
 * NODE_AUTH_TOKEN, through a .npmrc in a temporary folder. A prerelease (1.0.0-next) needs its own dist-tag; `latest`
 * is then moved to it too, because every version so far is a prerelease. The site is already deployed when this runs,
 * and a failure says so.
 */
function publishCli() {
  const what = 'the command line, on npm';
  process.stdout.write(`\n▸ ${what}\n`);
  if (cli.private) return console.log(`  ✓ ${what}: packages/doc is private, so nothing is published`);
  let published = '';
  try {
    published = execSync(`npm view ${cli.name} version`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    published = ''; // Not on npm yet.
  }
  if (published === cli.version) return console.log(`  ✓ ${what}: ${cli.version} is published already`);
  const dir = mkdtempSync(join(tmpdir(), 'tlo-npm-'));
  try {
    writeFileSync(join(dir, '.npmrc'), '//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}\n');
    execSync('npm run -s build:cli && npm run -s build:lib', { stdio: 'inherit' });
    const tag = cli.version.includes('-') ? ` --tag ${cli.version.split('-')[1].split('.')[0]}` : '';
    const env = { ...process.env, NODE_AUTH_TOKEN: secret.NPM_TOKEN, NPM_CONFIG_USERCONFIG: join(dir, '.npmrc') };
    execSync(`npm publish --access public --provenance=${provenance}${tag}`, { cwd: 'packages/doc', stdio: 'inherit', env });
    if (tag) execSync(`npm dist-tag add ${cli.name}@${cli.version} latest`, { stdio: 'inherit', env });
    console.log(`  ✓ ${what}: ${cli.version} published (npm had ${published || 'none'})`);
  } catch {
    console.error(`  ✗ ${what}: npm publish failed (above); the site, the shortener and the journal are deployed`);
    process.exitCode = 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
