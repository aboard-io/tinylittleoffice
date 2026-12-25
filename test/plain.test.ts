// Plain links ("#title=…&doc=…"), which hold a document as text and not packed, and .tlo files.
import { test, expect } from 'vitest';
import { appInHead, plainLink, readFile, readPlain, readZip, tloText } from '../src/kit/core/plain.ts';

const known = (id: string) => ['write', 'sheet', 'outline', 'deck'].includes(id);

test('a plain link has the text, the title, the author, and the app from one of three places', () => {
  expect(readPlain('#title=Budget&doc=Item+%7C+Cost%0A---+%7C+---%0ARent+%7C+1200', 'sheet', known)).toEqual({
    app: 'sheet',
    text: 'Item | Cost\n--- | ---\nRent | 1200\n',
    view: '',
    title: 'Budget',
  });
  expect(readPlain('#app=outline&doc=-+%5B+%5D+Milk&by=chores-agent', '', known)).toEqual({ app: 'outline', text: '---\nby: chores-agent\n---\n- [ ] Milk\n', view: '', title: '' });
  // The head can name the app, which is then removed from it.
  expect(readPlain('#doc=' + encodeURIComponent('---\napp: sheet\nchart: bar\n---\nA | B\n'), '', known)).toEqual({ app: 'sheet', text: '---\nchart: bar\n---\nA | B\n', view: '', title: '' });
  // md means the same as doc. With no app named, it opens in the Word Processor.
  expect(readPlain('#md=%23+Hello%0A%0AWorld', '', known)!.app).toBe('write');
  expect(readPlain('#md=%23+Hello', 'deck', known)!.app).toBe('deck');
  // An unknown app is ignored, and a view is kept.
  expect(readPlain('#app=nope&doc=x&view=pdf', 'sheet', known)).toEqual({ app: 'sheet', text: 'x\n', view: 'pdf', title: '' });
  expect(readPlain('#view=show&doc=%23%23+One', 'deck', known)!.view).toBe('show');
});

test('a packed link, the home page and other fragments are not plain links', () => {
  expect(readPlain('#/v1/write/yABC', '', known)).toBeNull();
  expect(readPlain('', '', known)).toBeNull();
  expect(readPlain('#/', '', known)).toBeNull();
  expect(readPlain('#section-2', '', known)).toBeNull();
});

test('a plain link reads back as the same document', () => {
  const text = 'Name & place | 100% sure\n--- | ---\n#1 | a+b=c\n';
  const url = plainLink('https://tinylittleoffice.com', 'sheet', text, { title: 'Odd # title', by: 'agent' });
  expect(url.startsWith('https://tinylittleoffice.com/sheet/#title=Odd+%23+title&by=agent&doc=')).toBe(true);
  const back = readPlain(url.slice(url.indexOf('#')), 'sheet', known)!;
  expect(back).toEqual({ app: 'sheet', text: '---\nby: agent\n---\n' + text, view: '', title: 'Odd # title' });
});

test('a .tlo file has its app in its head, which is removed on opening', () => {
  const doc = '---\ntitle: Groceries\n---\n- [ ] Milk\n';
  const file = tloText('outline', doc);
  expect(file).toBe('---\ntitle: Groceries\napp: outline\n---\n- [ ] Milk\n');
  expect(appInHead(file)).toEqual(['outline', doc]);
  expect(readFile('groceries.tlo', file, 'write', known)).toEqual({ app: 'outline', text: doc, view: '', title: 'groceries' });
  // Windows line endings and a byte order mark make no difference.
  expect(readFile('g.tlo', '﻿' + file.replace(/\n/g, '\r\n'), 'write', known)!.text).toBe(doc);
  // A Markdown file opens in the app that is open, or else in the Word Processor. A file that is not text does not
  // open.
  expect(readFile('notes.md', '# Notes\n', 'deck', known)).toEqual({ app: 'deck', text: '# Notes\n', view: '', title: 'notes' });
  expect(readFile('notes.md', '# Notes\n', '', known)!.app).toBe('write');
  expect(readFile('pic.png', 'PNG\u0000\u0001', 'write', known)).toBeNull();
  // If the head names an unknown app, the file opens where it otherwise would, and the name is removed from the head.
  expect(readFile('x.tlo', '---\napp: nope\n---\nHi\n', 'sheet', known)).toEqual({ app: 'sheet', text: 'Hi\n', view: '', title: 'x' });
});

test('a locked document in a zip is its link, whatever line comes before it', () => {
  const link = 'https://tinylittleoffice.example/#/v1/write/Eabc';
  const read = (words: string) => readZip({ 'write/x.txt': new TextEncoder().encode(words) }, 'write', known);
  expect(read(`${link}\n`)).toEqual([{ app: 'write', text: '', title: '', payload: 'Eabc' }]);
  expect(read(`title: Salaries\n${link}\n`)).toEqual([{ app: 'write', text: '', title: '', payload: 'Eabc' }]);
});
