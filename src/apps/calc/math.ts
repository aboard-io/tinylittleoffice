/**
 * The calculator's second engine, for what the hand parser (model.ts) does
 * not read: units and conversions ("3 inch to cm", "60 mph in km/h",
 * "2 cups + 3 tbsp"), numbers past what a double holds, and a little
 * algebra (derivative, simplify). A custom mathjs with only what that
 * takes; mathjs compiles an expression to closures, never to code, so it
 * runs under a policy with no eval. Imported lazily by editor.ts when the
 * calculator opens (in the built site, part of the one app file).
 *
 * Native first: the browser has no expression reader but eval and the
 * Function constructor, which the page's policy forbids, and Intl formats
 * units without converting them; so mathjs, pinned, here alone.
 */
import {
  absDependencies,
  acosDependencies,
  addDependencies,
  asinDependencies,
  atan2Dependencies,
  atanDependencies,
  cbrtDependencies,
  ceilDependencies,
  cosDependencies,
  coshDependencies,
  create,
  createUnitDependencies,
  derivativeDependencies,
  divideDependencies,
  eDependencies,
  evaluateDependencies,
  expDependencies,
  factorialDependencies,
  floorDependencies,
  formatDependencies,
  gcdDependencies,
  lcmDependencies,
  log10Dependencies,
  log2Dependencies,
  logDependencies,
  maxDependencies,
  minDependencies,
  modDependencies,
  multiplyDependencies,
  nthRootDependencies,
  numberDependencies,
  phiDependencies,
  piDependencies,
  powDependencies,
  roundDependencies,
  simplifyDependencies,
  sinDependencies,
  sinhDependencies,
  sqrtDependencies,
  subtractDependencies,
  tanDependencies,
  tanhDependencies,
  tauDependencies,
  toDependencies,
  unitDependencies,
  type MathType,
} from 'mathjs';
import type { Engine, Result } from './model.ts';

const math = create(
  {
    absDependencies,
    acosDependencies,
    addDependencies,
    asinDependencies,
    atan2Dependencies,
    atanDependencies,
    cbrtDependencies,
    ceilDependencies,
    cosDependencies,
    coshDependencies,
    createUnitDependencies,
    derivativeDependencies,
    divideDependencies,
    eDependencies,
    evaluateDependencies,
    expDependencies,
    factorialDependencies,
    floorDependencies,
    formatDependencies,
    gcdDependencies,
    lcmDependencies,
    log10Dependencies,
    log2Dependencies,
    logDependencies,
    maxDependencies,
    minDependencies,
    modDependencies,
    multiplyDependencies,
    nthRootDependencies,
    numberDependencies,
    phiDependencies,
    piDependencies,
    powDependencies,
    roundDependencies,
    simplifyDependencies,
    sinDependencies,
    sinhDependencies,
    sqrtDependencies,
    subtractDependencies,
    tanDependencies,
    tanhDependencies,
    tauDependencies,
    toDependencies,
    unitDependencies,
  },
  // Numbers as big as they are written: 171! is a number, not infinity; 0.1 + 0.2 is 0.3.
  { number: 'BigNumber', precision: 32 },
);
// Units people type that mathjs does not know by those names, and the logs as the keys name them (ln natural, log base ten).
math.createUnit({ mph: '1 mi/h', kph: '1 km/h', tbsp: '1 tablespoon', tsp: '1 teaspoon' });
const { log: natural, log10, factorial, pow } = math;
/** Past 10,000! (some 35,000 digits) a line would hold the page for seconds. */
const LARGEST = 40_000;
const within = (v: unknown): unknown => {
  if (math.isBigNumber(v) && !v.isNaN() && !(Math.abs(v.e) <= LARGEST)) throw new Error('Too large');
  return v;
};
math.import(
  {
    ln: natural,
    log: (x: MathType, base?: MathType) => (base === undefined ? log10(x as number) : natural(x as number, base as number)),
    factorial: (n: MathType) => {
      if (Number(n) > 10_000) throw new Error('Too large');
      return factorial(n as number);
    },
    pow: (a: MathType, b: number) => within(pow(a, b)),
  },
  { override: true },
);
// Names in any alphabet, as the hand parser reads them.
(math.parse as unknown as { isAlpha: (c: string) => boolean }).isAlpha = (c) => /[\p{L}\p{M}_$]/u.test(c);

/** What a result reads as: a number as the calculator shows numbers, a quantity with its unit, an expression as algebra writes it. */
const textOf = (v: unknown): string => {
  if (v !== null && typeof v === 'object' && 'isNode' in v && v.isNode) return String(v);
  return math.format(v, { precision: 10, lowerExp: -7, upperExp: 12 }).replace(/^-/, '−');
};

/** A result is a plain number where it is one; a quantity or an expression is NaN to the lines that want a number, and itself to the scope. */
const numberOf = (v: unknown): number => (typeof v === 'number' || math.isBigNumber(v) ? math.number(v as number) : NaN);

/** A temperature's names as people write them, the letters read only from one to the other: C and F alone are coulombs and farads. */
const DEGREES = /(-?(?<![\d.])[\d.]+)\s*(?:°\s*|degrees?\s+)?(c|celsius|f|fahrenheit)\s+(to|in)\s+(?:°\s*|degrees?\s+)?(c|celsius|f|fahrenheit)\s*$/i;
const degree = (s: string) => (/^c/i.test(s) ? 'celsius' : 'fahrenheit');
/** Units as people write them, in mathjs's words: "72 f to c", "5 ft 3 in", "sq ft"; `min` and `hrs` are times, not a function. */
const inUnits = (src: string): string =>
  src
    .replace(DEGREES, (_, n: string, from: string, to: string, into: string) => `${n} ${degree(from)} ${to} ${degree(into)}`)
    .replace(/\bmins?\b(?!\s*\()/gi, 'minutes')
    .replace(/(?<=[\d.\s])hrs?\b/gi, 'hours')
    .replace(/\bsq(?:uare)?\.?\s+([a-z]+)/gi, '$1^2')
    .replace(
      /(?<![\d.])([\d.]+)\s*(ft|feet|foot|lbs?|pounds?|h|hours?)\s+([\d.]+)\s*(in|inch|inches|oz|ounces?|minutes?)(?![a-z(])/gi,
      (_, a, big, b, small) => `(${a} ${big} + ${b} ${/^in$/i.test(small) ? 'inch' : small})`,
    );

/** What went wrong, from mathjs's words for it. */
function reason(message: string): Pick<Result, 'why' | 'word'> {
  const unknown = /Undefined (?:symbol|function) (\S+)/.exec(message);
  if (unknown) return { why: 'unknown', word: unknown[1] };
  if (/^Too large/.test(message)) return { why: 'large' };
  const extra = /Unexpected part "(\d[\d.]*)"/.exec(message);
  if (extra) return { why: 'unknown', word: extra[1] };
  if (/Units do not match|expected: Unit,/.test(message)) return { why: 'units' };
  return /Unexpected end|Parenthesis|Value expected|Too few/.test(message) ? { why: 'unfinished' } : {};
}

export const engine: Engine = (src, scope) => {
  const none = { value: NaN, text: '', number: NaN };
  try {
    const value: unknown = math.evaluate(inUnits(src), { π: math.pi, ...scope });
    const text = textOf(value);
    if (/^−?Infinity|^NaN/.test(text)) return { ...none, ...(src.includes('/') && { why: 'zero' }) };
    return { value, text, number: numberOf(value) };
  } catch (e) {
    return { ...none, ...reason((e as Error).message) };
  }
};
