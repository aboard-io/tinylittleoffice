/** The tests under Vitest: `unit` in Node and `browser` in Chromium. The smoke run on the built site is Playwright's (e2e/). */
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { egressCommands } from './test/egress.ts';

/**
 * Adds the commands the browser tests ran to test/commands-covered.json, which a lint reads to check that a test runs
 * every command (`trace` in src/kit/core/commands.ts). It only adds ids, so a run of a few files keeps the rest.
 */
const COVERED = new URL('./test/commands-covered.json', import.meta.url);
const recordCommands = (_ctx: unknown, ids: string[]) => {
  let had: string[] = [];
  try {
    had = JSON.parse(readFileSync(COVERED, 'utf8'));
  } catch {
    // None yet.
  }
  const all = [...new Set([...had, ...ids])].sort();
  if (all.length !== had.length) writeFileSync(COVERED, `${JSON.stringify(all, null, 1)}\n`);
};

/** A browser project's settings. Each project needs its own object, because Vitest names the instance in place. */
const browser = (name: string) => ({
  enabled: true,
  headless: true,
  provider: playwright(),
  instances: [{ browser: 'chromium' as const, name }],
  screenshotFailures: false,
  commands: { recordCommands, ...egressCommands },
});
/**
 * Vite's cache is in the checkout's .vite/ and not node_modules/.vite. Worktrees share one node_modules by a link, and
 * two suites running at once would overwrite each other's bundled dependencies: a page then gets a second copy of Lit, or
 * an iframe that never becomes ready.
 */
const cacheDir = fileURLToPath(new URL('./.vite', import.meta.url));
/** Browser tests that count what is stored or sent, or register a service worker. They run after the others. */
const ALONE = ['test/browser/egress.test.ts', 'test/browser/privacy.test.ts', 'test/browser/sw.test.ts'];

export default defineConfig({
  cacheDir,
  test: {
    // Off, because it caches modules with the environment written into them: VITE_FUZZ_RUNS would keep an earlier run's value.
    fsModuleCache: false,
    projects: [
      // Pure modules under Node. An app's are in src/apps/<id>/tests/*.unit.test.ts.
      { cacheDir, test: { name: 'unit', fsModuleCache: false, include: ['test/*.test.ts', 'test/doc/*.test.ts', 'src/**/tests/*.unit.test.ts'], environment: 'node' } },
      // Everything that touches the DOM, in Chromium.
      {
        cacheDir,
        test: {
          name: 'browser',
          include: ['test/browser/**/*.test.ts', 'src/**/tests/*.test.ts'],
          exclude: ['**/node_modules/**', 'src/**/tests/*.unit.test.ts', ...ALONE],
          setupFiles: ['test/browser/setup.ts'],
          browser: browser('browser'),
        },
      },
      {
        cacheDir,
        // Browser files share one origin's localStorage, so another file running at the same time would be counted.
        test: {
          name: 'browser-alone',
          include: ALONE,
          setupFiles: ['test/browser/setup.ts'],
          sequence: { groupOrder: 1 },
          browser: browser('browser-alone'),
        },
      },
    ],
  },
});
