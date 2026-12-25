#!/usr/bin/env node
/**
 * Publishes packages/doc to npm, for a tag v* of this repository (.github/workflows/package.yml).
 *
 *   node scripts/publish.mjs v2.0.0-beta.1             publishes, if npm does not have that version
 *   node scripts/publish.mjs v2.0.0-beta.1 --dry-run   prints the command
 *
 * A prerelease goes under its own name (`npm install tinylittleoffice@beta`) and leaves `latest` where it is. NPM_TOKEN
 * goes to npm alone, as NODE_AUTH_TOKEN, through a .npmrc in a temporary folder: no build sees it. On a GitHub runner with
 * id-token: write, npm records where the package was built.
 */
import { execSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const stop = (sentence) => (console.error(sentence), process.exit(1));
const token = process.env.NPM_TOKEN;
delete process.env.NPM_TOKEN;

const { name, version } = JSON.parse(readFileSync('packages/doc/package.json', 'utf8'));
const [tag] = process.argv.slice(2);
if (tag !== `v${version}`) stop(`Not published: the tag is ${tag ?? 'missing'} and packages/doc is ${version}.`);
const under = version.includes('-') ? version.split('-')[1].split('.')[0] : 'latest';
const command = `npm publish --access public --provenance=${Boolean(process.env.ACTIONS_ID_TOKEN_REQUEST_URL)} --tag ${under}`;
if (process.argv.includes('--dry-run')) {
  console.log(`${name} ${version}: ${command}`);
  process.exit(0);
}
if (!token) stop('Not published: NPM_TOKEN is not set.');

let has = '';
try {
  has = execSync(`npm view ${name}@${version} version`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch {
  // npm does not have it.
}
if (has) {
  console.log(`npm has ${name} ${version} already.`);
  process.exit(0);
}
execSync('npm run -s build:cli && npm run -s build:lib', { stdio: 'inherit' });
const dir = mkdtempSync(join(tmpdir(), 'tlo-npm-'));
try {
  writeFileSync(join(dir, '.npmrc'), '//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}\n');
  execSync(command, { cwd: 'packages/doc', stdio: 'inherit', env: { ...process.env, NODE_AUTH_TOKEN: token, NPM_CONFIG_USERCONFIG: join(dir, '.npmrc') } });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
