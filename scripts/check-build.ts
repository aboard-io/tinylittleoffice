/**
 * Checks a build before a deploy (scripts/deploy.mjs), for what the build writes after the bundler:
 *
 *   - dist/_headers holds the hash of every script the pages carry, or the browser would refuse to run them;
 *   - with VITE_CSP_META=1 (the mirror) every page has its policy in a <meta>;
 *   - dist/version.json has the right shape and the same hashes;
 *   - the guides for agents and each app's examples are there;
 *   - every font a stylesheet or a page names is there, with IBM's license;
 *   - what a crawler gets is right (scripts/seo.ts).
 *
 *   node scripts/check-build.ts      check dist/; a line per problem, and exit 1
 */
import { existsSync, readFileSync, readdirSync, type Dirent } from 'node:fs';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isVersion } from '../src/kit/core/version.ts';
import { headersFor, inlineScripts, metaPolicy, pageMetaPolicy, pagePath, scriptHash } from './headers.ts';

function builtFiles(dist: string): string[] {
  return (readdirSync(dist, { recursive: true, withFileTypes: true }) as Dirent[]).filter((f) => f.isFile()).map((f) => relative(dist, resolve(f.parentPath, f.name)).replaceAll('\\', '/'));
}

/** The problems with the build in `dist`, in words. `scripts` are the apps' page scripts. */
export function checkBuild(dist: string, scripts: string[] = []): string[] {
  const problems: string[] = [];
  const at = (p: string) => resolve(dist, p);
  if (!existsSync(at('index.html'))) return [`No build in ${dist}: run npm run build`];
  const built = builtFiles(dist);

  // The Content-Security-Policy.
  const headers = existsSync(at('_headers')) ? readFileSync(at('_headers'), 'utf8') : '';
  if (!headers) problems.push('_headers is missing');
  else {
    if (headers.includes('{{scripts}}')) problems.push('_headers still has {{scripts}}: the hashes were not written');
    const policies = [...headers.matchAll(/script-src ([^;]*);/g)].map((m) => m[1]);
    if (!policies.length) problems.push('_headers has no script-src');
    const allowed = (h: string) => policies.every((p) => p.split(/\s+/).includes(h));
    for (const code of scripts) if (!allowed(scriptHash(code))) problems.push(`a page script is not in the policy: ${code.slice(0, 40).replace(/\s+/g, ' ')}…`);
    // /version.json lists the same hashes.
    let version: unknown = null;
    try {
      version = JSON.parse(readFileSync(at('version.json'), 'utf8'));
    } catch {
      problems.push('version.json is missing or not JSON');
    }
    if (version !== null) {
      if (!isVersion(version)) problems.push('version.json is not { commit, tag, built, csp: { scripts } }');
      else if (
        policies.length &&
        version.csp.scripts.map((s) => `'${s}'`).join(' ') !==
          policies[0]
            .split(/\s+/)
            .filter((h) => h.startsWith("'sha256-"))
            .join(' ')
      )
        problems.push('version.json’s script hashes are not the policy’s');
    }
    const pages = built.filter((b) => b.endsWith('.html')).map((f) => ({ f, page: readFileSync(at(f), 'utf8') }));
    for (const { f, page } of pages) for (const code of inlineScripts(page)) if (!allowed(scriptHash(code))) problems.push(`${f} has an inline script the policy does not allow`);
    // A build with policies in <meta> must have one in every page, without what a <meta> cannot carry (NOT_IN_META).
    if (pages.some(({ page }) => pageMetaPolicy(page) !== null))
      for (const { f, page } of pages) {
        const want = metaPolicy(headersFor(headers, pagePath(f))['Content-Security-Policy'] ?? '');
        const got = pageMetaPolicy(page);
        if (got === null) problems.push(`${f} has no policy in a <meta>, where the other pages have theirs`);
        else if (got !== want) problems.push(`${f}: the policy in its <meta> is not the one _headers gives ${pagePath(f)}`);
      }
  }
  // The guides for agents (scripts/make-skill.ts) and each app's examples.
  for (const f of ['llms.txt', 'llms-full.txt', '.well-known/llms.txt']) if (!built.includes(f)) problems.push(`${f} is missing: the guide for agents (npm run skill)`);
  if (built.includes('llms.txt') && built.includes('.well-known/llms.txt') && readFileSync(at('llms.txt'), 'utf8') !== readFileSync(at('.well-known/llms.txt'), 'utf8'))
    problems.push('.well-known/llms.txt is not llms.txt');
  for (const f of built.filter((b) => /^llms\/[a-z]+\.txt$/.test(b))) {
    const json = `examples/${f.slice(5, -4)}.json`;
    if (!built.includes(json)) problems.push(`${json} is missing: ${f} sends agents to it`);
  }
  // The fonts that the stylesheets and preloads name, and their license.
  const fonts = new Set<string>();
  /** A file named by a built file, relative to the build. */
  const named = (from: string, url: string) => relative(dist, url.startsWith('/') ? resolve(dist, `.${url}`) : resolve(dist, from, '..', url)).replaceAll('\\', '/');
  for (const f of built.filter((b) => b.endsWith('.css'))) for (const m of readFileSync(at(f), 'utf8').matchAll(/url\(\s*['"]?([^'")]+\.woff2)['"]?\s*\)/g)) fonts.add(named(f, m[1]));
  for (const f of built.filter((b) => b.endsWith('.html'))) for (const m of readFileSync(at(f), 'utf8').matchAll(/<link rel="preload" href="([^"]+)" as="font"/g)) fonts.add(named(f, m[1]));
  for (const f of [...fonts].sort()) if (!built.includes(f)) problems.push(`${f} is named by the build but is not in it`);
  if (fonts.size && !built.includes('fonts/LICENSE.txt')) problems.push('fonts/LICENSE.txt is missing: the fonts’ licence goes with them');
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // The registry first, because the apps declare their page scripts as they load.
  await import('../src/kit/core/apps.ts');
  const { pageScripts } = await import('../src/kit/draw/page.ts');
  const { apps } = await import('../src/kit/core/apps.ts');
  const { checkSeo, listed } = await import('./seo.ts');
  const dist = resolve(import.meta.dirname, '..', 'dist');
  const problems = checkBuild(dist, pageScripts());
  if (!problems[0]?.startsWith('No build')) problems.push(...checkSeo(dist, await listed(apps())));
  for (const p of problems) console.error(`  ✗ ${p}`);
  if (problems.length) process.exit(1);
  const inline = inlineScripts(readFileSync(resolve(dist, 'index.html'), 'utf8')).length;
  console.log(
    `  ✓ the policy's script hashes (${pageScripts().length} page scripts, ${inline} inline in the pages) and version.json agree with the build; the sitemap, the structured data and the pages' first text are complete`,
  );
}
