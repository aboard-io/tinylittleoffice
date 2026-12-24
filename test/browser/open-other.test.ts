// Files from other places, dropped on the page (kit/file/open.ts): a web page opens as its words would paste, in the
// Word Processor; another program's file (.docx, .rtf, .pdf…) is never opened as text, and a dialog says what to do
// instead: copy and paste it, or turn it into Markdown with pandoc's converter, linked in a new tab.
import { test, expect, afterEach } from 'vitest';
import { dropFile, mount, said, until } from './helpers.ts';
import { decodeDoc } from '../../src/kit/core/codec.ts';
import { parseHash } from '../../src/kit/core/route.ts';
import type { ToDialog } from '../../src/kit/ui/dialog.ts';

afterEach(() => {
  document.querySelector<ToDialog>('to-dialog.to-unread-dialog')?.close();
  history.replaceState(null, '', location.pathname);
});

test('a web page opens in the Word Processor as its words: headings, lists, tables and links, not its tags, named by its file', async () => {
  const page = `<!doctype html><html><head><title>Ignored</title><style>p{color:red}</style></head><body>
    <h1>Trip notes</h1><p>We leave <b>Friday</b>; see <a href="https://example.com/map">the map</a>.</p>
    <ul><li>Tickets</li><li>Snacks</li></ul>
    <table><tr><th>Day</th><th>Where</th></tr><tr><td>Fri</td><td>Albany</td></tr></table></body></html>`;
  await mount('#/v1/sheet/');
  dropFile(new File([page], 'trip notes.html', { type: 'text/html' }));
  await until(() => location.hash.startsWith('#/b2/write/'));
  const doc = decodeDoc(parseHash(location.hash).payload);
  expect(doc).toContain('# Trip notes');
  expect(doc).toContain('**Friday**');
  expect(doc).toContain('[the map](https://example.com/map)');
  expect(doc).toMatch(/^- Tickets$/m);
  expect(doc).toMatch(/Day \| Where/);
  expect(doc).not.toMatch(/<|color:red/);
});

test('another program’s file is not opened as text: a dialog offers copy and paste, or pandoc’s converter in a new tab', async () => {
  await mount('');
  // An .rtf is text, and would open as its own code if it were read as words.
  dropFile(new File(['{\\rtf1\\ansi Hello}'], 'letter.rtf', { type: 'application/rtf' }));
  const dialog = () => document.querySelector<ToDialog>('to-dialog.to-unread-dialog');
  await until(() => !!dialog()?.dialog?.open);
  expect(location.hash).toBe('');
  expect(dialog()!.heading).toBe('Tiny Little Office can’t open letter.rtf');
  expect(dialog()!.querySelector('.to-dialog-body')!.textContent).toContain('Google Docs');
  const pandoc = dialog()!.querySelector<HTMLAnchorElement>('.to-unread-pandoc')!;
  expect(pandoc.href).toBe('https://pandoc.org/app/');
  expect(pandoc.target).toBe('_blank');
  expect(pandoc.rel).toContain('noopener');
  for (const name of ['report.docx', 'Slides.PPTX', 'scan.pdf', 'book.epub', 'budget.xlsx', 'notes.odt']) {
    dialog()!.close();
    dropFile(new File([new Uint8Array([80, 75, 3, 4, 0, 0])], name));
    await until(() => !!dialog()?.dialog?.open && dialog()!.heading.includes(name));
  }
  expect(location.hash).toBe('');
});

test('a picture dropped or pasted says why it does not go in, once; cells copied with a picture of them are words', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const why = /^Pictures can’t go in/;
  const picture = new File([new Uint8Array([137, 80, 78, 71])], 'cat.png', { type: 'image/png' });
  dropFile(picture);
  await until(() => why.test(said()));
  const paste = (words = '') => {
    const dt = new DataTransfer();
    dt.items.add(picture);
    if (words) dt.setData('text/plain', words);
    shell.querySelector('to-text .tx')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  };
  for (const r of document.querySelectorAll('.to-said')) r.textContent = '';
  paste('a\tb');
  expect(said()).toBe('');
  paste();
  await until(() => why.test(said()));
});
