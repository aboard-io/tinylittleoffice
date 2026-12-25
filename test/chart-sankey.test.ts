import { expect, test } from 'vitest';
import { chartPage } from '../src/kit/draw/chart.ts';

/** The bold labels of a Sankey chart (the names of its bars) by column, as baselines in drawing order. */
function labels(svg: string): Map<string, number[]> {
  const by = new Map<string, number[]>();
  for (const m of svg.matchAll(/<text x="([\d.]+)" y="([\d.]+)" font-size="12" font-weight="600"/g)) by.set(m[1], [...(by.get(m[1]) ?? []), +m[2]]);
  return by;
}

test('labels of thin bars do not overlap or go below the chart', () => {
  // One income, one rent that takes most of it, and eight small amounts whose bars are a few pixels apart.
  const flows = [{ from: 'Pay', to: 'Rent', value: 4000 }, ...['Water', 'Gas', 'Phone', 'Bus', 'Lunch', 'Coffee', 'Paper', 'Stamps'].map((to) => ({ from: 'Pay', to, value: 20 }))];
  const p = chartPage({ labels: [], series: [], flows }, 'sankey', '', 720, 440);
  const by = labels(p.svg);
  expect(by.size).toBe(2);
  for (const ys of by.values()) {
    const sorted = [...ys].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeGreaterThanOrEqual(30);
    for (const y of sorted) expect(y + 15).toBeLessThanOrEqual(440);
  }
  // All sinks are named, and the smallest amount is still under its name.
  for (const to of ['Water', 'Stamps']) expect(p.svg).toContain(`>${to}</text>`);
  expect(p.alt).toContain('Pay → Stamps 20');
});

test('in a column with room each label is beside its own bar', () => {
  const p = chartPage(
    {
      labels: [],
      series: [],
      flows: [
        { from: 'A', to: 'B', value: 1 },
        { from: 'A', to: 'C', value: 1 },
      ],
    },
    'sankey',
    'Two',
    720,
    440,
  );
  const [bars, names] = [[...p.svg.matchAll(/<rect x="(\d+)" y="([\d.]+)" width="14"/g)], labels(p.svg)];
  expect(bars.length).toBe(3);
  // The two labels of the right column are at the tops of their bars. A tall bar's label is 60 below its top, with the
  // name's baseline one line lower.
  const right = [...names.entries()].sort((a, b) => +a[0] - +b[0])[1][1];
  const tops = bars
    .filter((b) => b[1] !== '0')
    .map((b) => +b[2])
    .sort((a, b) => a - b);
  expect(right.sort((a, b) => a - b).map((y, i) => y - tops[i])).toEqual([61, 61]);
});

test('a long label wraps after a space or a hyphen to fit before the next column', async () => {
  const { textWidth } = await import('../src/kit/draw/draw.ts');
  // A company's money flow with five columns and names wider than the space between them.
  const f = (from: string, to: string, value: number) => ({ from, to, value });
  const flows = [
    f('Fabrics, yarns & leather', 'Garment manufacturing', 42),
    f('Garment manufacturing', 'Branded apparel', 64),
    f('Branded apparel', 'Direct-to-consumer & wholesale', 90),
    f('Direct-to-consumer & wholesale', 'Individual consumers', 180),
    f('Direct-to-consumer & wholesale', 'E-commerce marketplaces', 25),
  ];
  const p = chartPage({ labels: [], series: [], flows }, 'sankey', '', 720, 440);
  const bars = [...new Set([...p.svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="14"/g)].map((m) => +m[1]))].sort((a, b) => a - b);
  for (const m of p.svg.matchAll(/<text x="([\d.]+)" y="[\d.]+" font-size="12" font-weight="600"[^>]*>([^<]*)<\/text>/g)) {
    const [x, words] = [+m[1], m[2].replace(/&amp;/g, '&')];
    const next = bars.find((b) => b > x) ?? 720;
    expect(x + textWidth(words, 12, true)).toBeLessThanOrEqual(next);
  }
  expect(p.svg).toContain('>Direct-to-</text>');
  expect(p.svg).not.toMatch(/>[^<]*[a-z]-[a-z][^<]*…<\/text>/);
});
