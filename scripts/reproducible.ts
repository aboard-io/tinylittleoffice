/**
 * Checks that two builds of one commit are the same bytes (docs/threat-model.md, "Checking it yourself"). It builds
 * the commit twice, in fresh checkouts at different paths (scripts/builds.ts), and prints the first difference. A
 * difference means the build used the clock, the machine, its path or the order of files in a folder. CI and each
 * release run it.
 *
 *   npm run build:verify               HEAD, built twice
 *   node scripts/reproducible.ts v1.0  that commit or tag
 */
import { join } from 'node:path';
import { buildCommit, commitOf, distIs, firstDifference, hashTree, ROOT } from './builds.ts';

const ref = process.argv[2] ?? 'HEAD';
const commit = commitOf(ref);
if (!commit) {
  console.error(`No commit ${ref} in this checkout.`);
  process.exit(2);
}
console.log(`Building ${commit.slice(0, 7)} twice…`);
const a = buildCommit(commit, 'a');
let b;
try {
  b = buildCommit(commit, 'b', { deep: true });
} catch (e) {
  a.done();
  throw e;
}
try {
  const ha = hashTree(a.dist);
  const hb = hashTree(b.dist);
  const diff = firstDifference(ha, hb);
  if (diff) {
    console.error(`  ✗ the two builds differ. First: ${diff}`);
    process.exitCode = 1;
  } else console.log(`  ✓ the two builds of ${commit.slice(0, 7)} are the same bytes: ${ha.size} files`);
  // Also checks this checkout's dist/ when it is that commit's build.
  if (distIs(commit)) {
    const here = firstDifference(hashTree(join(ROOT, 'dist')), ha, ['dist/', 'a fresh build']);
    if (here) {
      console.error(`  ✗ dist/ is not the same. First: ${here}`);
      process.exitCode = 1;
    } else console.log('  ✓ and dist/ here is the same bytes');
  }
} finally {
  a.done();
  b.done();
}
