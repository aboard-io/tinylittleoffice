// A person's initials and color (kit/ui/initials.ts), used by the Board, a typed table and <to-avatar>.
import { expect, test } from 'vitest';
import { hueOf, initial } from '../src/kit/ui/initials.ts';
import { hueOf as boardHue, initials as boardInitials } from '../src/apps/board/fields.ts';

test('initials are the first letters of the first and last words', () => {
  expect(initial('Maya Patel')).toBe('MP');
  expect(initial('  leo  ')).toBe('L');
  expect(initial('Ana María de la Cruz')).toBe('AC');
  expect(initial('émile zola')).toBe('ÉZ');
  expect(initial('')).toBe('');
  expect(initial('   ')).toBe('');
});

test("a name's hue is the same whatever its case and spaces, and names differ", () => {
  const h = hueOf('Maya Patel');
  expect(h).toBeGreaterThanOrEqual(0);
  expect(h).toBeLessThan(360);
  expect(Number.isInteger(h)).toBe(true);
  expect(hueOf(' maya patel ')).toBe(h);
  expect(hueOf('MAYA PATEL')).toBe(h);
  expect(new Set(['Maya Patel', 'Leo', 'Ana Cruz', 'Bob Brown', 'Carol Chen'].map(hueOf)).size).toBeGreaterThan(3);
});

test('the Board uses the same functions (src/apps/board/fields.ts)', () => {
  expect(boardInitials).toBe(initial);
  expect(boardHue).toBe(hueOf);
});
