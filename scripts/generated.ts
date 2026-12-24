/**
 * Shared by every script that writes a file from the code. Never edit such a file by hand; run its script.
 * test/lints.test.ts runs each with --check.
 *
 *   node scripts/<script>.ts           write its files
 *   node scripts/<script>.ts --check   write nothing; print each stale file and exit 1
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');

/** The files whose committed text differs from `files`. Paths are from the root. */
export function staleFiles(files: Record<string, string>, root = ROOT): string[] {
  return Object.entries(files)
    .filter(([path, want]) => (existsSync(resolve(root, path)) ? readFileSync(resolve(root, path), 'utf8') : null) !== want)
    .map(([path]) => path);
}

/** Writes the files, or with --check exits 1 if any is stale, naming `by`, the command that writes it. */
export function generate(files: Record<string, string>, by: string, argv = process.argv.slice(2), root = ROOT): void {
  if (argv.includes('--check')) {
    const stale = staleFiles(files, root);
    for (const path of stale) console.error(`${path} is out of date: run ${by} (it is generated; never edit it by hand).`);
    if (stale.length) process.exit(1);
    return;
  }
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(resolve(root, path)), { recursive: true });
    writeFileSync(resolve(root, path), text);
  }
}
