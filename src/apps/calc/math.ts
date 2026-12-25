/**
 * The Calculator's second engine, for what model.ts does not read: units and conversions ("3 inch to cm", "2 cups + 3
 * tbsp"), numbers too large for a double, and some algebra (derivative, simplify). It is a build of mathjs with only
 * the parts this needs. mathjs compiles an expression to closures and not to code, so it works under a content
 * security policy without eval.
 *
 * The browser has no safe replacement: only eval and the Function constructor read expressions, and Intl formats
 * units without converting them.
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
  parseDependencies,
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
  type MathNode,
  type MathType,
  type SymbolNode,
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
    parseDependencies,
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
  // BigNumber, so that 171! is not infinity and 0.1 + 0.2 is 0.3.
  { number: 'BigNumber', precision: 32 },
);
// Units that mathjs does not know by these names, and the logs as the keys name them: ln is natural, and log has base
// ten.
math.createUnit({ mph: '1 mi/h', kph: '1 km/h', tbsp: '1 tablespoon', tsp: '1 teaspoon' });
const { log: natural, log10, factorial, pow, sinh, cosh, tanh } = math;
/** Past 10,000! (some 35,000 digits) a line would hold the page for seconds. */
const LARGEST = 40_000;
const within = (v: unknown): unknown => {
  if (math.isBigNumber(v) && !v.isNaN() && !(Math.abs(v.e) <= LARGEST)) throw new Error('Too large');
  return v;
};
/** A function that takes too long on a large number, held to smaller ones. */
const small =
  (f: (x: number) => unknown) =>
  (x: MathType): unknown => {
    if (Math.abs(Number(x)) > LARGEST) throw new Error('Too large');
    return f(x as number);
  };
/** Past so many parts, an expression takes seconds to simplify. */
const PARTS = 200;
/** An expression, given as words or as another's answer, when it is short enough to work on. */
const short = (e: string | MathNode): MathNode => {
  const node = typeof e === 'string' ? math.parse(e) : e;
  let parts = 0;
  node.traverse(() => void parts++);
  if (parts > PARTS) throw new Error('Too large');
  return node;
};
const { simplify, derivative } = math;
math.import(
  {
    simplify: (e: string | MathNode) => simplify(short(e)),
    derivative: (e: string | MathNode, x: string | SymbolNode) => simplify(short(derivative(short(e), x, { simplify: false }))),
    sinh: small(sinh),
    cosh: small(cosh),
    tanh: small(tanh),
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

/** The functions a line may use. mathjs brings others (matrices, words, its own settings), which could fill the memory or change the engine. */
const USED = new Set(
  'abs acos add asin atan atan2 cbrt ceil cos cosh derivative divide exp factorial floor gcd lcm ln log log10 log2 max min mod multiply nthRoot number pow round simplify sin sinh sqrt subtract tan tanh to unit'.split(
    ' ',
  ),
);
/** The kinds of part an expression may have. The others make lists, ranges, functions or several lines. */
const KINDS = new Set(['AssignmentNode', 'ConditionalNode', 'ConstantNode', 'FunctionNode', 'OperatorNode', 'ParenthesisNode', 'RelationalNode', 'SymbolNode']);
/** Throws for an expression with a part that a calculator has no use for, also inside the words given to `simplify`. */
function plain(node: MathNode, scope: Record<string, unknown>): MathNode {
  node.traverse((n) => {
    if (!KINDS.has(n.type)) throw new Error(n.type);
    const { name, value } = n as unknown as { name: string; value: unknown };
    if (n.type === 'SymbolNode' && !Object.hasOwn(scope, name) && !USED.has(name) && typeof (math as unknown as Record<string, unknown>)[name] === 'function')
      throw new Error(`Undefined symbol ${name}`);
    if (typeof value === 'string') plain(math.parse(value), scope);
  });
  return node;
}

/** A result as text: a number as the calculator shows it, a quantity with its unit, or an expression. */
const textOf = (v: unknown): string => {
  if (v !== null && typeof v === 'object' && 'isNode' in v && v.isNode) return String(v);
  return math.format(v, { precision: 10, lowerExp: -7, upperExp: 12 }).replace(/^-/, '−');
};

/** A result as a number. NaN for a quantity or an expression. */
const numberOf = (v: unknown): number => (typeof v === 'number' || math.isBigNumber(v) ? math.number(v as number) : NaN);

/**
 * Temperatures as people write them. C and F are read as degrees only when one is converted to the other, because
 * alone they are coulombs and farads.
 */
const DEGREES = /(-?(?<![\d.])[\d.]+)\s*(?:°\s*|degrees?\s+)?(c|celsius|f|fahrenheit)\s+(to|in)\s+(?:°\s*|degrees?\s+)?(c|celsius|f|fahrenheit)\s*$/i;
const degree = (s: string) => (/^c/i.test(s) ? 'celsius' : 'fahrenheit');
/**
 * Replaces units as people write them with mathjs's own: "72 f to c", "5 ft 3 in", "sq ft". `min` is minutes unless
 * a bracket follows, when it is the function.
 */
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

/** The reason for an error, from mathjs's message. */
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
    const value: unknown = plain(math.parse(inUnits(src)), scope).evaluate({ π: math.pi, ...scope });
    const text = textOf(value);
    if (/^−?Infinity|^NaN/.test(text)) return { ...none, ...(src.includes('/') && { why: 'zero' }) };
    return { value, text, number: numberOf(value) };
  } catch (e) {
    return { ...none, ...reason((e as Error).message) };
  }
};
