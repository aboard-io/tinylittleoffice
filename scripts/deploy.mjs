#!/usr/bin/env node
/**
 * Deploys your copy of the site, the shortener and the journal to Cloudflare (docs/self-host.md). Run it on your machine,
 * or let a tag v* run it in your fork on GitHub (.github/workflows/deploy.yml). The npm package is published by
 * scripts/publish.mjs.
 *
 *   npm run deploy                 checks, then deploys
 *   npm run deploy -- --visual     always run the smoke tests
 *   npm run deploy -- --full       run every e2e spec first (slow)
 *   npm run deploy -- --dry-run    only the checks (uncommitted changes allowed)
 *
 * The checks are the types, the strings, the unit and browser tests, the build and scripts/check-build.ts. If
 * something on screen changed since the last deploy (recorded in .wrangler/deployed), the smoke tests run on the
 * built site too. Then it deploys, in order: the shortener's migrations, the site, the shortener and the journal.
 *
 * CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID come from the environment or .env. They are removed from the environment
 * before any check runs, so no test, build or dependency sees them, and are given only to Wrangler. The script stops before the checks if one is missing, or if a Worker has no BRAKE_KEY.
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const args = new Set(process.argv.slice(2));
const known = ['--dry-run', '--visual', '--full'];
for (const a of args) if (!known.includes(a)) (console.error(`Unknown option ${a}; the options are ${known.join(', ')}.`), process.exit(2));
const dry = args.has('--dry-run');
const stop = (sentence) => (console.error(sentence), process.exit(1));

// The two secrets, from the environment or .env, removed from the environment.
const dotenv = existsSync('.env')
  ? Object.fromEntries([...readFileSync('.env', 'utf8').matchAll(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/gm)].map(([, k, v]) => [k, v.replace(/^(["'])(.*)\1$/, '$2')]))
  : {};
const secret = {};
for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) {
  const v = process.env[k] || dotenv[k];
  delete process.env[k];
  if (v) secret[k] = v;
}
// tinylittleoffice.com runs version 1, from its own branch. This would replace it.
for (const who of ['site', 'tinier', 'journal']) {
  const config = `backends/cloudflare/${who}/wrangler.jsonc`;
  if (existsSync(config) && /"pattern"\s*:\s*"([\w-]+\.)*tinylittleoffice\.com"/.test(readFileSync(config, 'utf8')))
    stop(`Not deployed: ${config} still names tinylittleoffice.com, which this version does not serve. Put your own addresses in it (docs/self-host.md, "Your names").`);
}
const missing = ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'].filter((k) => !secret[k]);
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
  process.exit(0);
}
for (const [what, cmd, env] of ship) run(what, cmd, env);
mkdirSync('.wrangler', { recursive: true });
writeFileSync(RECORD, head + '\n');
console.log(`\nDeployed ${head.slice(0, 7)}.`);
