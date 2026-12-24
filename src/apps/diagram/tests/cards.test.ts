// Print place cards, a button in the bar of a seating chart. The kit prints through a hidden frame, and the browser's
// print dialog is stubbed here.
import { expect, test } from 'vitest';
import '../../../styles.css';
import '../editor.ts';
import type { ToDiagramEditor } from '../editor.ts';
import { inBar, tapBar, until } from '../../../../test/browser/helpers.ts';

async function editor(value: string): Promise<ToDiagramEditor> {
  document.body.innerHTML = '';
  const el = document.createElement('to-diagram-editor') as ToDiagramEditor;
  el.value = value;
  document.body.append(el);
  await el.updateComplete;
  return el;
}

test('Print place cards puts the cards on sheets and opens one print dialog', async () => {
  const el = await editor('---\ntitle: Dinner\nkind: seating\n---\n- Top table: Jo, Sam, Maria\n- Table 2: Pat, Ray\n');
  let printed = 0;
  const watch = new MutationObserver(() => {
    const f = document.querySelector<HTMLIFrameElement>('iframe.to-print');
    if (f && !f.dataset.stubbed) {
      f.dataset.stubbed = '1';
      // The frame's window, stubbed now and again once its page loads, because browsers differ in which comes first.
      const stub = () => (f.contentWindow!.print = () => void printed++);
      stub();
      f.addEventListener('load', stub);
    }
  });
  watch.observe(document.body, { childList: true });
  expect(inBar(el, 'diagram.cards')!.textContent).toMatch(/eight to a letter sheet/);
  await tapBar(el, 'diagram.cards');
  await until(() => printed === 1);
  watch.disconnect();
  const html = document.querySelector<HTMLIFrameElement>('iframe.to-print')!.srcdoc;
  expect(html).toContain('<title>Dinner</title>');
  expect(html).toContain('@page{size:8.5in 11in;margin:0}');
  expect((html.match(/<figure>/g) ?? []).length).toBe(1);
  expect((html.match(/stroke-dasharray="6 5"/g) ?? []).length).toBe(5);
  for (const name of ['Jo', 'Sam', 'Maria', 'Pat', 'Ray']) expect(html).toContain(`>${name}</text>`);
  document.querySelector('iframe.to-print')?.remove();
});

test('only a seating chart has place cards', async () => {
  const el = await editor('---\nkind: mind\n---\n- Idea\n');
  expect(inBar(el, 'diagram.cards')).toBeNull();
});
