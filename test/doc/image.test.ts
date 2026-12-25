// A picture kept by a host (src/doc/image.ts), written as an image fence with the host's reference in it, and not a web
// address or the bytes. imageRefs lists a document's references without a DOM, for a server's storage and access
// checks. The site itself keeps no pictures.
import { expect, test } from 'vitest';
import { IMAGE_LANG, imageBlock, imageOf, imageRefs, isImage, parse, textMarkdown, textOf, withAlign, write } from '../../src/doc/index.ts';
import { lint } from '../../src/lint.ts';

test('an image fence has a reference, alt text, and a size in whole pixels', () => {
  const [b] = parse('```image {alt="A cat on a mat" w=640 h=480}\nasset:7f3a9c\n```\n').blocks;
  expect(isImage(b)).toBe(true);
  expect(imageOf(b)).toStrictEqual({ ref: 'asset:7f3a9c', alt: 'A cat on a mat', w: 640, h: 480 });
  expect(imageOf(parse('```image {w=wide h=0}\natlas:img_7Hq\n```\n').blocks[0])).toStrictEqual({ ref: 'atlas:img_7Hq', alt: '' });
  expect(imageOf(parse('```image\n  asset:x  \n```\n').blocks[0])).toStrictEqual({ ref: 'asset:x', alt: '' });
  // Not a picture: another fence, plain text, a fence with no body.
  expect(imageOf(parse('```qr\nasset:x\n```\n').blocks[0])).toBeNull();
  expect(imageOf(parse('asset:x\n').blocks[0])).toBeNull();
  expect(imageOf(parse('```image\n```\n').blocks[0])).toBeNull();
  expect(imageOf(undefined)).toBeNull();
});

test('a reference is one word, not a web address and not the bytes', () => {
  for (const body of ['https://pictures.example/cat.png', 'http://x.y/a.jpg', 'data:image/png;base64,AAAA', 'blob:https://x.y/1', 'file:///a.png', 'JAVASCRIPT:alert(1)', 'two words', 'a\nb'])
    expect(imageOf({ k: 'fence', lang: IMAGE_LANG, body }), body).toBeNull();
  for (const body of ['asset:7f3a9c', 'atlas:img_7Hq', 'img_7Hq', '7f3a9c', 'a/b/c.png', 'cid:x']) expect(imageOf({ k: 'fence', lang: IMAGE_LANG, body })?.ref, body).toBe(body);
});

test('imageBlock writes a fence that reads back, and keeps other attributes', () => {
  const b = imageBlock('asset:7f3a9c', 'A cat on a mat', 640, 480);
  expect(write({ head: {}, blocks: [b] })).toBe('```image {alt="A cat on a mat" w=640 h=480}\nasset:7f3a9c\n```\n');
  expect(imageOf(parse(write({ head: {}, blocks: [b] })).blocks[0])).toStrictEqual(imageOf(b));
  expect(imageBlock(' asset:x ')).toStrictEqual({ k: 'fence', lang: 'image', body: 'asset:x' });
  expect(imageBlock('asset:x', '', 10.4, 20.6)).toStrictEqual({ k: 'fence', lang: 'image', body: 'asset:x', a: { kv: { w: '10', h: '21' } } });
  // Changed alt text on a fence with a class and a caption from the host: those are kept, after the kernel's
  // attributes.
  const theirs = parse('```image {#fig1 .wide alt=cat w=1 h=2 class=thumb caption="On the stoop"}\natlas:img_7Hq\n```\n').blocks[0];
  const next = imageBlock('atlas:img_7Hq', 'A cat', 1, 2, theirs.a);
  expect(write({ head: {}, blocks: [next] })).toBe('```image {#fig1 .wide alt="A cat" w=1 h=2 class=thumb caption="On the stoop"}\natlas:img_7Hq\n```\n');
});

test('imageRefs lists each reference once, in order, also in nested documents', () => {
  const text = [
    '# Plan',
    '```image {alt=one}\nasset:1\n```',
    '```deck\n## Slide\n\n```image {alt=two}\nasset:2\n```\n```',
    '```image\nasset:1\n```',
    '```js\nconst x = 1;\n```',
    '```image\nhttps://x.y/not-a-ref.png\n```',
  ].join('\n\n');
  expect(imageRefs(parse(text))).toStrictEqual(['asset:1', 'asset:2']);
  expect(imageRefs(parse('Words.\n'))).toStrictEqual([]);
  expect(imageRefs(parse(text).blocks)).toStrictEqual(['asset:1', 'asset:2']);
});

test("the text layer gives a picture's alt text, or nothing if it has none", () => {
  const doc = parse('Before.\n\n```image {alt="A cat on a mat" w=640 h=480}\nasset:7f3a9c\n```\n\n```image\nasset:x\n```\n\nAfter.\n');
  expect(textOf(doc)).toStrictEqual([
    { k: 'p', runs: [{ t: 'Before.' }] },
    { k: 'p', runs: [{ t: 'A cat on a mat' }] },
    { k: 'p', runs: [{ t: 'After.' }] },
  ]);
  expect(textMarkdown(textOf(doc))).toBe('Before.\n\nA cat on a mat\n\nAfter.\n');
});

test('the lint reports a picture with no alt text, or on a page without pictures', () => {
  expect(lint('write', '```image\nasset:x\n```\n').map((f) => f.kind)).toStrictEqual(['image-no-alt', 'image-not-kept']);
  expect(lint('deck', '## Slide\n\n```image {alt="The stoop"}\nasset:x\n```\n').map((f) => [f.kind, f.at])).toStrictEqual([['image-not-kept', 'slide 1']]);
});

test('withAlign sets left, right or center and keeps the other attributes', () => {
  const [b] = parse('```image {.thumb alt="A pair of earbuds" w=240 h=240 align=right}\nasset:9c\n```\n').blocks;
  expect(imageOf(b)).toStrictEqual({ ref: 'asset:9c', alt: 'A pair of earbuds', w: 240, h: 240, align: 'right' });
  // An unknown alignment means the full width of the column.
  expect(imageOf(parse('```image {align=diagonal}\nasset:9c\n```\n').blocks[0])).toStrictEqual({ ref: 'asset:9c', alt: '' });
  if (b.k !== 'fence') throw new Error('a fence');
  const left = withAlign(b, 'left');
  expect(imageOf(left)?.align).toBe('left');
  expect(left.a?.cls).toStrictEqual(['thumb']);
  expect(left.a?.kv).toMatchObject({ alt: 'A pair of earbuds', w: '240', h: '240', align: 'left' });
  const full = withAlign(b, null);
  expect(imageOf(full)?.align).toBeUndefined();
  expect(write({ head: {}, blocks: [full] })).toBe('```image {.thumb alt="A pair of earbuds" w=240 h=240}\nasset:9c\n```\n');
  expect(write({ head: {}, blocks: [withAlign(full, 'center')] })).toContain('align=center');
});

test("an aligned picture is a floated figure in the Word Processor's HTML", async () => {
  const { file } = await import('../../src/api.ts');
  const text = '# A story\n\n```image {alt="Earbuds" w=240 h=240 align=right}\nasset:9c\n```\n\nThe words wrap round it.\n\n```image {alt="Wide"}\nasset:wide\n```\n';
  const html = String(await file('write', text, 'html', { title: 'T', image: (ref: string) => `/a/${ref.slice(6)}` }));
  expect(html).toContain('<figure class="picture align-right"><img src="/a/9c" alt="Earbuds" width="240" height="240">');
  expect(html).toContain('<figure class="picture"><img src="/a/wide" alt="Wide">');
  expect(html).toMatch(/figure\.picture\.align-right\{float:right;max-width:45%/);
  expect(html).toContain('h1,h2,h3,h4,hr{clear:both}');
});
