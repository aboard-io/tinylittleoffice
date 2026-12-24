/**
 * A comment's quote: the selected words and where they begin, which pinComments (kit/text/redline.ts) uses to find
 * them again. Comment in the bubble (kit/text/text-commands.ts) sends it in "text-comment". No DOM.
 */
import { textOf } from './changes.ts';
import type { Block } from '../../doc/index.ts';
import type { Sel } from './textops.ts';

/** The words selected in the editor, one line per block, and the block and offset where they begin. Null without a selection, or for one with no words. */
export interface Quote {
  quote: string;
  block: number;
  offset: number;
}
export function quoteAt(text: { model: readonly Block[]; sel: Sel | null }): Quote | null {
  const sel = text.sel;
  if (!sel) return null;
  const [s, e] = [sel.anchor, sel.focus].sort((a, b) => a.block - b.block || a.offset - b.offset);
  const lines: string[] = [];
  for (let i = s.block; i <= e.block; i++) lines.push(textOf(text.model[i]).slice(i === s.block ? s.offset : 0, i === e.block ? e.offset : undefined));
  const quote = lines.join('\n');
  return quote.trim() ? { quote, block: s.block, offset: s.offset } : null;
}
