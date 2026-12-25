// The page itself must not scroll (kit/ui/scroll.ts): the document is in a column that does. If the window scrolls, the
// page slides under a phone's keyboard. So only kit/ui/scroll.ts may read or set the window's scroll, and no other
// module may call scrollIntoView, which scrolls all boxes around the element, the window included.
import { test, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
function sources(dir: string): string[] {
  return readdirSync(new URL(dir, root)).flatMap((f) => {
    const path = `${dir}${f}`;
    if (statSync(new URL(path, root)).isDirectory()) return f === 'tests' ? [] : sources(`${path}/`);
    return /\.ts$/.test(f) ? [path] : [];
  });
}

/** The code without comments. */
const code = (path: string) =>
  readFileSync(new URL(path, root), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const WINDOW_SCROLL = /\b(?:window\.)?(?:scrollY|scrollX|pageYOffset|pageXOffset)\b|\bwindow\.scroll(?:To|By)?\s*\(|\.scrollIntoView\s*\(|document\.scrollingElement!?\.scroll(?:Top|To|By)\s*[=(+-]/;

test('the kit and the apps are found', () => {
  const all = sources('src/');
  expect(all).toContain('src/kit/ui/scroll.ts');
  expect(all).toContain('src/kit/text/text.ts');
  expect(all.length).toBeGreaterThan(50);
});

test("only kit/ui/scroll.ts reads or sets the window's scroll", () => {
  const found = sources('src/')
    .filter((p) => p !== 'src/kit/ui/scroll.ts')
    .flatMap((p) =>
      code(p)
        .split('\n')
        .map((line, i) => ({ at: `${p}:${i + 1}`, line: line.trim() }))
        .filter(({ line }) => WINDOW_SCROLL.test(line)),
    );
  expect(found).toEqual([]);
});

test('kit/ui/scroll.ts scrolls the window only back to its top', () => {
  const lines = code('src/kit/ui/scroll.ts')
    .split('\n')
    .filter((l) => /window\.scroll/.test(l));
  expect(lines.map((l) => l.trim())).toEqual(['if (window.scrollX || window.scrollY) window.scrollTo(0, 0);']);
});
