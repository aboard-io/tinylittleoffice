/**
 * The light theme's custom properties, read from src/styles/tokens.css in the file's order with their values as
 * written, so a new token shows up here. A swatch is drawn with `var(--name)`, so it follows the current theme.
 */
import source from '../../src/styles/tokens.css?raw';

export interface Token {
  name: string;
  value: string;
}

/** The custom properties of the first `:root { … }` rule, without comments. */
export const tokens: Token[] = (() => {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  return [...root.matchAll(/(--to-[\w-]+)\s*:\s*([^;]+);/g)].map((m) => ({ name: m[1], value: m[2].trim().replace(/\s+/g, ' ') }));
})();

/** Whether a token is a color: a color function, or another color token. */
export const isColor = (t: Token) => /^(hsl|rgb|#|oklch)/.test(t.value) || (/^var\(--to-/.test(t.value) && !/font|radius|shadow|line|gutter|nav|scale|touch/.test(t.name));
