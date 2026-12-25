// A diagram as text (def.text): a heading for each item, then the connections as a list.
import { expect, test } from 'vitest';
import diagram from '../def.ts';

test("a mind map's items are headings by depth, with a list of connections", () => {
  expect(diagram.text!('---\nkind: mind\n---\n- Launch\n  - Press\n  - Site: six pages\n~ Press -> Site: links to\n')).toStrictEqual([
    { k: 'h', level: 2, runs: [{ t: 'Launch' }] },
    { k: 'h', level: 3, runs: [{ t: 'Press' }] },
    { k: 'h', level: 3, runs: [{ t: 'Site' }] },
    { k: 'p', runs: [{ t: 'six pages' }] },
    { k: 'h', level: 2, runs: [{ t: 'Connections' }] },
    { k: 'list', ord: false, items: [{ runs: [{ t: 'Press → Site: links to' }] }] },
  ]);
});

test('in an org chart the name is the heading and the role is text', () => {
  expect(diagram.text!('---\nkind: org\n---\n- Ada Diaz | Chief executive\n  - Ben Ode | Design\n')).toStrictEqual([
    { k: 'h', level: 2, runs: [{ t: 'Ada Diaz' }] },
    { k: 'p', runs: [{ t: 'Chief executive' }] },
    { k: 'h', level: 3, runs: [{ t: 'Ben Ode' }] },
    { k: 'p', runs: [{ t: 'Design' }] },
  ]);
});

test('all templates give headings, except the blank pages', async () => {
  for (const tp of await diagram.templates()) {
    const nodes = diagram.text!(tp.doc);
    if (!tp.doc.includes('\n- ') && !tp.doc.startsWith('- ')) {
      expect(nodes, tp.id).toEqual([]);
      continue;
    }
    expect(nodes.length, tp.id).toBeGreaterThan(0);
    expect(nodes[0].k, tp.id).toBe('h');
  }
});
