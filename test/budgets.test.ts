// Checks the build in dist/ against budgets.json and the expected set of files (scripts/budgets.ts): one app file, one
// stylesheet, a templates file for each app and a file for each language in assets/, and one API file under api/ with
// no editor in it. Each page names the app file and the stylesheet in its head. It needs a build: `npm run build` runs
// the same check as its last step, and with no dist/ the test has nothing to check. It is not part of `npm run lint`,
// because the build runs the lint first and an older build would be measured.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { measure, overBudget, readBudgets, shapeOf } from '../scripts/budgets.ts';

const dist = join(import.meta.dirname, '../dist');

test.skipIf(!existsSync(join(dist, 'assets')))('the build in dist/ is within its budgets', () => {
  expect(overBudget(measure(dist), readBudgets())).toStrictEqual([]);
});

test.skipIf(!existsSync(join(dist, 'assets')))('the build in dist/ is of the design’s shape: one app file, fetched once', () => {
  expect(shapeOf(dist)).toStrictEqual([]);
});
