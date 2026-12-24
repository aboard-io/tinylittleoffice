#!/usr/bin/env bash
# Adds links to test/links/corpus.json: links that past releases made, which every later release must still open
# (test/links.test.ts). For each tag it checks out a worktree, runs test/links/make.ts there and merges the links. An
# entry already there is never changed or removed. A sealed link has a fresh salt and nonce, so each run adds a
# release's sealed links again, which is harmless.
#
#   scripts/link-corpus.sh                 the v1 releases where the link changed, and HEAD
#   scripts/link-corpus.sh v2.0.0          add a release's links
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tags=("$@")
[ ${#tags[@]} -eq 0 ] && tags=(v1.0.0 v1.1.0 v1.2.0 v1.2.32 v1.2.36 v1.2.37 v1.2.38 HEAD)
work=$(mktemp -d)
trap 'for d in "$work"/tree-*; do git -C "$root" worktree remove --force "$d" 2>/dev/null || true; done; rm -rf "$work"' EXIT
for tag in "${tags[@]}"; do
  sha=$(git -C "$root" rev-parse --short "$tag^{commit}")
  name=$tag; [ "$tag" = HEAD ] && name=$(git -C "$root" describe --tags HEAD)
  tree="$work/tree-$sha"
  git -C "$root" worktree add --detach --quiet "$tree" "$sha"
  ln -s "$root/node_modules" "$tree/node_modules"
  sed "s|'\.\./\.\./src/|'../src/|g" "$root/test/links/make.ts" >"$tree/test/zz-make-links.test.ts"
  echo "== $name ($sha)"
  (cd "$tree" && LINK_CORPUS_OUT="$work/$sha.json" LINK_CORPUS_TAG="$name" npx vitest run --project unit test/zz-make-links.test.ts --reporter=dot >/dev/null)
  git -C "$root" worktree remove --force "$tree"
done
node --input-type=module - "$root/test/links/corpus.json" "$work"/*.json <<'JS'
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const [out, ...runs] = process.argv.slice(2);
const had = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { entries: [] };
const byLink = new Map(had.entries.map((e) => [e.link, e]));
for (const f of runs) {
  const { tag, entries } = JSON.parse(readFileSync(f, 'utf8'));
  for (const e of entries) {
    // v1.0.0 used another key derivation for passwords and was never public. v1.1.0 replaced it (f228ad07).
    if (tag === 'v1.0.0' && e.kind === 'sealed') continue;
    const at = byLink.get(e.link);
    if (at) { if (!at.made.includes(tag)) at.made.push(tag); continue; }
    byLink.set(e.link, { ...e, made: [tag] });
  }
}
const entries = [...byLink.values()];
writeFileSync(out, JSON.stringify({ about: 'Links the releases of tinylittleoffice.com made (scripts/link-corpus.sh); frozen: test/links.test.ts', entries }, null, 1) + '\n');
console.log(`${entries.length} links`);
JS
