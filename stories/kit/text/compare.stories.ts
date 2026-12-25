/**
 * <to-compare> (kit/ui/compare.ts): two documents side by side, block by block, with what the second changed marked.
 * Its sides `a` and `b` are an app and a payload, as in a link. Here they are the contract template and Carol's
 * version of it (contract.ts). The site's page.css draws it, so the story loads that. Swap and a pasted link fire
 * "compare-change", which the story prevents, so that the Storybook's address does not change.
 */
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { action } from 'storybook/actions';
import { encodeDoc } from '../../../src/kit/core/codec.ts';
import type { CompareChange, Side } from '../../../src/kit/ui/compare.ts';
import '../../../src/kit/ui/compare.ts';
import { CONTRACT, LATEST } from './contract.ts';

interface Args {
  /** Which sides are given. */
  sides: 'both' | 'first' | 'none';
}

const side = (text: string): Side => ({ app: 'write', payload: encodeDoc(text) });
const A = side(CONTRACT);
const B = side(LATEST);

const meta = {
  title: 'Kit/Text/Compare',
  component: 'to-compare',
  parameters: { page: true },
  args: { sides: 'both' },
  argTypes: { sides: { control: 'inline-radio', options: ['both', 'first', 'none'], description: '`a` and `b`: the documents as they were and as they are' } },
  render: ({ sides }) =>
    html`<to-compare
      .a=${sides === 'none' ? null : A}
      .b=${sides === 'both' ? B : null}
      @compare-change=${(e: CustomEvent<CompareChange>) => {
        e.preventDefault();
        action('compare-change')(e.detail);
      }}
    ></to-compare>`,
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<Args>;

/** The template, and the contract after three people's edits: deleted blocks on the left, added ones on the right. */
export const TwoVersions: Story = {};
/** One side is given, and it asks for the second link. */
export const OneSide: Story = { args: { sides: 'first' } };
/** Neither side is given, as when "#/compare" opens. */
export const Empty: Story = { args: { sides: 'none' } };
