// The shell: the home page and its list of kept documents, routing by link, writing the link after edits, titles and
// names of new documents, Display Links, and where the focus goes when a document opens.
import { test, expect, afterEach, vi } from 'vitest';
import { page } from 'vitest/browser';
import { link, mount, openShare, tick, until } from './helpers.ts';
import { apps } from '../../src/kit/core/apps.ts';
import { editDoc } from '../../src/kit/ui/doc-dialog.ts';
import { decodeDoc, isSealed } from '../../src/kit/core/codec.ts';
import { forgetAll, keep, Keeper, library, localDay } from '../../src/kit/share/library.ts';
import { encodeDoc } from '../../src/kit/core/codec.ts';
import { keeping, setKeeping, store } from '../../src/kit/core/store.ts';
import { lockWith } from '../../src/kit/share/privacy.ts';
import { pack } from '../../src/kit/share/crypt.ts';
import { setLanguage } from '../../src/kit/core/i18n.ts';
import { currentHash } from '../../src/kit/core/route.ts';
import type { ToShell } from '../../src/kit/core/shell.ts';
import type { ToText } from '../../src/kit/text/text.ts';

/** Types in Write's editor with the caret at `at`, by default the end. */
async function type(shell: ToShell, words: string, at = 0) {
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const text = shell.querySelector<ToText>('to-text')!;
  await text.updateComplete;
  text.focus();
  text.sel = { anchor: { block: 0, offset: at }, focus: { block: 0, offset: at } };
  for (const ch of words) {
    text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
    await text.updateComplete;
  }
  await shell.updateComplete;
}
/** Runs `body` with Save in browser on, then turns it off, which deletes all documents. */
async function saved(body: () => Promise<void>) {
  setKeeping(true);
  try {
    await body();
  } finally {
    setKeeping(false);
  }
}

afterEach(() => (history.replaceState(null, '', location.pathname), afterEachRemove()));
/** Clears the list of documents reported as copies, so that a test that opens a link sees the notice. */
const afterEachRemove = () => store.remove('tinyoffice.copiesSaid');

/**
 * Removes from a document's text the time that the shell writes at its first change (kit/core/envelope.ts), after
 * checking that it is there.
 */
function unstamped(text: string): string {
  expect(text).toMatch(/\ncreated: \d{4}-\d\d-\d\dT\d\d:\d\dZ\n/);
  return text.replace(/\ncreated: [^\n]*\n/, '\n').replace(/^---\n---\n/, '');
}

/** The name of a new Write document today: "New Document 2026-10-09 #1". */
const fresh = (n = 1) => `New Document ${localDay()} #${n}`;

test('the home page lists the apps as rows, each with its templates', async () => {
  const shell = await mount('');
  const tile = shell.querySelector('.to-app')!;
  expect(tile.querySelector('.to-app-name')!.textContent).toBe('Word Processor');
  expect(tile.querySelector<HTMLAnchorElement>('.to-app-open')!.getAttribute('href')).toBe('#/b2/write');
  const picker = tile.querySelector<HTMLButtonElement>('.to-templates-btn')!;
  // The button is only an icon at the right of the name.
  expect(picker.textContent!.trim()).toBe('');
  expect(picker.getAttribute('aria-label')).toBe('Templates for Word Processor');
  expect(tile.querySelector('.to-app-head')!.contains(picker)).toBe(true);
  expect(picker.getBoundingClientRect().left).toBeGreaterThan(tile.querySelector('.to-app-open')!.getBoundingClientRect().right - 1);
  picker.click();
  // Blank shows at once. The templates are in a separate file and show when it arrives.
  await until(() => tile.querySelectorAll('[role=option] svg').length >= 26);
  const options = [...tile.querySelectorAll('[role=option]')];
  const names = options.map((o) => o.querySelector('.to-option-words span')!.textContent);
  expect(names.slice(0, 5)).toEqual(['Blank', 'A letter', 'Cover letter', 'Memo', 'Meeting notes']);
  expect(names.length).toBeGreaterThanOrEqual(26);
  expect(options[0].getAttribute('aria-selected')).toBe('true');
  // Choosing a template opens the app with that document.
  (options[4] as HTMLElement).click();
  await until(() => location.hash.startsWith('#/b2/write/'));
  expect(decodeDoc(location.hash.slice('#/b2/write/'.length))).toContain('# Meeting {.title}');
});

test('the Diagram Maker lists a blank page for each kind, and Write starts with Blank', async () => {
  const shell = await mount('');
  const tile = [...shell.querySelectorAll<HTMLElement>('.to-app')].find((x) => x.querySelector('.to-app-open .to-app-name')!.textContent === 'Diagram Maker')!;
  expect(tile.querySelector<HTMLAnchorElement>('.to-app-open')!.getAttribute('href')).toBe('#/b2/diagram');
  tile.querySelector<HTMLButtonElement>('.to-templates-btn')!.click();
  await until(() => !!tile.querySelector('[role=option] svg'));
  const options = [...tile.querySelectorAll('[role=option]')];
  const names = options.map((o) => o.querySelector('.to-option-words span')!.textContent!);
  expect(names).not.toContain('Blank');
  for (const name of names) expect(name).not.toMatch(/blank/i);
  expect(names[0]).toBe('Mind map');
  expect(options[0].getAttribute('aria-selected')).toBe('true');
  expect(options.filter((o) => o.getAttribute('aria-selected') === 'true').length).toBe(1);
  (options[0] as HTMLElement).click();
  await until(() => location.hash.startsWith('#/b2/diagram/'));
  expect(decodeDoc(location.hash.slice('#/b2/diagram/'.length))).toContain('kind: mind');
  // The Word Processor still has its Blank first.
  const home = await mount('');
  const write = home.querySelector<HTMLElement>('.to-app')!;
  write.querySelector<HTMLButtonElement>('.to-templates-btn')!.click();
  await until(() => !!write.querySelector('[role=option] svg'));
  expect(write.querySelector('[role=option] .to-option-words span')!.textContent).toBe('Blank');
});

test("the logo followed from the keyboard puts the focus in the home page's column", async () => {
  const shell = await mount(`#/b2/write/${encodeDoc('---\ntitle: Plans\n---\nWords.\n')}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const home = shell.querySelector<HTMLAnchorElement>('a.to-here')!;
  home.focus();
  home.click();
  await until(() => !!shell.querySelector('to-home'));
  await shell.updateComplete;
  await tick(50);
  expect(document.activeElement).toBe(shell.querySelector('main.to-main'));
});

test('the home page has only the apps, in order, with icons, names and templates', async () => {
  const shell = await mount('');
  const h1 = shell.querySelector('to-home h1')!;
  expect(h1.textContent).toBe('Tiny Little Office');
  expect(h1.classList.contains('sr-only')).toBe(true);
  // The heading in a templates dialog and the footer are not counted (see test/browser/home.test.ts for the footer).
  expect(shell.querySelector('to-home p:not(.to-home-foot p), to-home h2:not(.to-dialog h2), .to-app-open small')).toBeNull();
  for (const a of apps()) expect(shell.textContent).not.toContain(a.blurb);
  const tiles = [...shell.querySelectorAll('.to-app')];
  expect(tiles.map((t) => t.querySelector('.to-app-open .to-app-name')!.textContent)).toEqual(apps().map((a) => a.name));
  for (const tile of tiles) {
    expect(tile.querySelector('.to-app-open svg')!.getAttribute('width')).toBe('20');
    expect(tile.querySelector('.to-app-open')!.textContent!.trim()).toBe(tile.querySelector('.to-app-name')!.textContent);
    expect(tile.querySelector('to-templates .to-templates-btn')).not.toBeNull();
  }
});

test('the static text of index.html is removed when the shell starts', async () => {
  document.body.innerHTML = '<header id="to-first"><h1>Tiny Little Office</h1><ul><li><a href="write/">Word Processor</a></li></ul></header>';
  history.replaceState(null, '', location.pathname);
  const shell = document.createElement('to-shell') as ToShell;
  document.body.append(shell);
  await shell.updateComplete;
  expect(document.getElementById('to-first')).toBeNull();
  expect(document.querySelectorAll('h1')).toHaveLength(1);
  expect(shell.querySelector('.to-app-name')?.textContent).toBe('Word Processor');
});

test('with Save in browser off, an edit is not kept and the home page lists nothing', async () => {
  expect(keeping()).toBe(false);
  const shell = await mount('#/b2/write');
  await type(shell, 'Not kept');
  await tick(1000);
  expect(library()).toEqual([]);
  expect(Object.keys(localStorage).filter((k) => k.startsWith('tinyoffice.'))).toEqual([]);
  const home = await mount('');
  expect(home.querySelector('.to-drive')).toBeNull();
});

test('with Save in browser on, a document is kept, listed, updated and forgotten', () =>
  saved(async () => {
    // A blank document is not kept until something is typed.
    let shell = await mount('#/b2/write');
    await tick(1000);
    expect(library()).toEqual([]);
    await type(shell, 'Launch notes');
    // Reading the link, as Share does, writes it, and the document is then kept.
    link();
    await until(() => library().length === 1);
    const first = library()[0];
    // It is named by its first words.
    expect(first).toMatchObject({ app: 'write', title: 'Launch notes', hash: location.hash });
    expect(history.state).toMatchObject({ kept: first.id });
    // The home page lists it under Write, with its time.
    shell = await mount('');
    const write = shell.querySelector('.to-app')!;
    const rows = write.querySelectorAll('.to-drive li');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelector('.to-drive-words > span')!.textContent).toBe('Launch notes');
    expect(rows[0].querySelector('.to-drive-words small')!.textContent).toBe('now');
    expect(shell.querySelectorAll('.to-drive')).toHaveLength(1);
    // It opens from there, and a second edit updates the same entry.
    rows[0].querySelector<HTMLAnchorElement>('.to-drive-open')!.click();
    await until(() => shell.querySelector('to-text .tx p')?.textContent === 'Launch notes');
    await type(shell, ', again', 'Launch notes'.length);
    link();
    await until(() => decodeDoc(library()[0].hash.split('/')[3]).includes('Launch notes, again'));
    expect(library()[0].title).toBe('Launch notes, again');
    expect(library()).toHaveLength(1);
    expect(library()[0].id).toBe(first.id);
    shell = await mount('');
    expect(shell.querySelectorAll('.to-drive li')).toHaveLength(1);
    // Forget removes it, and the list is gone when it is empty.
    shell.querySelector<HTMLButtonElement>('.to-drive li button')!.click();
    await shell.updateComplete;
    await shell.querySelector<ToShell>('to-home')!.updateComplete;
    expect(library()).toEqual([]);
    expect(shell.querySelector('.to-drive')).toBeNull();
  }));

/** The document in an entry of the library. */
const words = (i = 0) => unstamped(decodeDoc(library()[i].hash.split('/')[3]));
/** The page left by the browser's Back, to the address before. */
async function back(shell: ToShell) {
  history.back();
  await until(() => !shell.querySelector('to-write-editor'));
}

test('a reload shows the words kept last, though the address is older', () =>
  saved(async () => {
    const shell = await mount('#/b2/write');
    await type(shell, 'One.');
    const older = link();
    await type(shell, ' Two.', 4);
    link();
    await until(() => library().length === 1 && words() === 'One. Two.\n');
    // A browser reloads the address as it was before the page's last write.
    history.replaceState(history.state, '', older);
    document.body.innerHTML = '';
    const again = document.body.appendChild(document.createElement('to-shell') as ToShell);
    await until(() => again.querySelector('to-text .tx p')?.textContent === 'One. Two.');
    await type(again, ' Three.', 9);
    link();
    await until(() => words() === 'One. Two. Three.\n');
    expect(library()).toHaveLength(1);
  }));

test('Back in the middle of typing keeps the words, and Forward shows them, with Save in browser on or off', async () => {
  const there = async () => {
    const shell = await mount('');
    location.hash = '#/b2/write';
    await type(shell, 'Not yet in the link');
    await back(shell);
    if (keeping()) expect(words()).toBe('Not yet in the link\n');
    history.forward();
    await until(() => shell.querySelector('to-text .tx p')?.textContent === 'Not yet in the link');
    expect(unstamped(decodeDoc(location.hash.split('/')[3]))).toBe('Not yet in the link\n');
  };
  await there();
  await saved(there);
});

test('going back and forward twice shows the last words, not those of the first time', async () => {
  const shell = await mount('');
  location.hash = '#/b2/write';
  await type(shell, 'First');
  await back(shell);
  history.forward();
  await until(() => shell.querySelector('to-text .tx p')?.textContent === 'First');
  await type(shell, ' second', 5);
  link();
  await back(shell);
  history.forward();
  await until(() => !!shell.querySelector('to-text .tx p')?.textContent);
  expect(shell.querySelector('to-text .tx p')!.textContent).toBe('First second');
});

test('with storage full, a reload shows the link’s newer words, and a new password leaves no unlocked copy', () =>
  saved(async () => {
    const shell = await mount('#/b2/write');
    await type(shell, 'Saved.');
    link();
    await until(() => library().length === 1);
    const real = Storage.prototype.setItem;
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k, v) {
      if (localStorage.getItem('tinyoffice.library') !== null || v.length > 2000) throw new DOMException('full', 'QuotaExceededError');
      real.call(this, k, v);
    });
    try {
      await type(shell, ' Later.', 6);
      const newer = link();
      await until(() => shell.querySelector('to-toast')!.textContent!.includes('full'));
      history.replaceState(history.state, '', newer);
      document.body.innerHTML = '';
      const again = document.body.appendChild(document.createElement('to-shell') as ToShell);
      await until(() => !!again.querySelector('to-text .tx p'));
      expect(again.querySelector('to-text .tx p')!.textContent).toBe('Saved. Later.');
      const keeper = new Keeper();
      keeper.adopt('');
      keeper.soon({ app: 'write', title: '', hash: `#/b2/write/${await pack('Secret', await lockWith('pw'))}` });
      keeper.flush();
      expect(library().map((k) => isSealed(k.hash.split('/')[3]))).toEqual([true]);
    } finally {
      set.mockRestore();
    }
  }));

test('an edit to a document opened by its saved link survives an immediate reload', () =>
  saved(async () => {
    const hash = `#/b2/write/${encodeDoc('Base.\n')}`;
    keep({ id: 'k1', app: 'write', title: 'Base.', hash, at: Date.now() - 5000 });
    const shell = await mount(hash);
    await type(shell, ' More.', 5);
    expect(history.state).toMatchObject({ kept: 'k1' });
  }));

test('a document too long for its link says so, and the link keeps the last text that fits; it is not kept', () =>
  saved(async () => {
    const shell = await mount(`#/b2/write/${encodeDoc('Short.\n')}`);
    await until(() => !!shell.querySelector('to-write-editor'));
    const before = location.hash;
    shell.querySelector('to-write-editor')!.dispatchEvent(new CustomEvent('docchange', { detail: 'long '.repeat(900_000), bubbles: true, composed: true }));
    shell.flushLink();
    expect(location.hash).toBe(before);
    await until(() => shell.querySelector('to-toast')!.textContent!.includes('too long'));
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    shell.keepNow();
    expect(library().filter((k) => k.hash.length > 1000)).toEqual([]);
    expect(shell.querySelector('to-toast')!.textContent).toContain('too long');
  }));

test('one saved document changed in two tabs becomes two, and neither is lost', () =>
  saved(async () => {
    const shell = await mount('#/b2/write');
    await type(shell, 'Base.');
    link();
    await until(() => library().length === 1);
    // The other tab's change.
    keep({ ...library()[0], hash: `#/b2/write/${encodeDoc('Theirs.\n')}`, at: Date.now() });
    await type(shell, ' Ours.', 5);
    link();
    await until(() => library().length === 2);
    expect(words()).toBe('Base. Ours.\n');
    expect(decodeDoc(library()[1].hash.split('/')[3])).toBe('Theirs.\n');
    expect(history.state).toMatchObject({ kept: library()[0].id });
  }));

test('with the browser’s storage full the link is still written, and closing asks', () =>
  saved(async () => {
    const shell = await mount('#/b2/write');
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      await type(shell, 'No room');
      expect(unstamped(decodeDoc(link().split('/')[3]))).toBe('No room\n');
      await until(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
    } finally {
      set.mockRestore();
    }
  }));

test('a locked document opened as another kind is locked too', async () => {
  const shell = await mount(`#/b2/write/${await pack('# Terms\n\n- Ana\n', await lockWith('pw'))}`);
  await until(() => !!document.querySelector('to-dialog.to-unlock-dialog dialog[open]'));
  const field = shell.querySelector<HTMLInputElement>('.to-unlock-field')!;
  field.value = 'pw';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  shell.querySelector<HTMLButtonElement>('.to-unlock-go')!.click();
  await until(() => !!shell.querySelector('to-write-editor to-text'));
  const drawer = shell.querySelector<HTMLElement & { downloads: { group?: string; does(): void }[] }>('to-drawer')!;
  drawer.downloads.find((x) => x.group)!.does();
  await until(() => !location.hash.startsWith('#/b2/write'));
  expect(location.hash).toMatch(/^#\/b2\/\w+\/e/);
  await until(() => !!shell.editor);
  expect(document.title).toContain('Locked document');
});

test('when a redraw removes what had the focus, the focus stays in the document', async () => {
  const shell = await mount(`#/b2/deck/${encodeDoc('---\nformat: brochure\n---\n# One\n\nWords\n')}`);
  await until(() => !!shell.querySelector('.deck-stage button'));
  shell.querySelector<HTMLElement>('.deck-stage button')!.focus();
  (shell.editor as unknown as { sheets: boolean }).sheets = true;
  await until(() => !!shell.querySelector('.deck-sheets'));
  await until(() => document.activeElement === shell.querySelector('main.to-main'));

  const anim = await mount('#/b2/anim');
  await until(() => !!anim.querySelector('.draw-wrap'));
  const editor = anim.editor as unknown as { setMode(m: string): void };
  editor.setMode('move');
  await until(() => !anim.querySelector('.draw-wrap') && !!anim.querySelector('.anim-wrap'));
  anim.querySelector<HTMLElement>('.anim-wrap [tabindex="0"], .anim-wrap[tabindex="0"]')!.focus();
  expect(anim.editor!.contains(document.activeElement)).toBe(true);
  editor.setMode('draw');
  await until(() => document.activeElement === anim.querySelector('.draw-wrap'));
});

test('when a control with the focus is hidden or disabled, the focus goes to the document, or to the open dialog', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const main = shell.querySelector<HTMLElement>('main.to-main')!;
  const button = main.appendChild(document.createElement('button'));
  button.textContent = 'Here';
  button.focus();
  button.disabled = true;
  await until(() => document.activeElement === main);
  button.disabled = false;
  button.focus();
  button.style.display = 'none';
  await until(() => document.activeElement === main);
  button.remove();
  shell.showKeys();
  await until(() => !!shell.querySelector('dialog[open]'));
  const close = shell.querySelector<HTMLButtonElement>('dialog[open] .to-dialog-head button')!;
  close.focus();
  close.disabled = true;
  await until(() => document.activeElement === shell.querySelector('dialog[open]'));
  close.disabled = false;
  shell.querySelector<HTMLDialogElement>('dialog[open]')!.close();
});

test('while a placed document is edited in its dialog, no key opens the menu, Share or another dialog over it', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const done = editDoc({ app: 'diagram', text: '- Plan\n' });
  await until(() => !!document.querySelector('.to-doc-dialog to-diagram-editor .dg-pic'));
  const at = document.querySelector('.to-doc-dialog-body')!;
  for (const [key, shiftKey] of [
    ['k', false],
    ['f', false],
    ['/', false],
    ['s', true],
    ['d', true],
  ] as const) {
    const e = new KeyboardEvent('keydown', { key, shiftKey, ctrlKey: true, bubbles: true, cancelable: true });
    at.dispatchEvent(e);
    expect(e.defaultPrevented, key).toBe(true);
  }
  await tick(100);
  expect([...document.querySelectorAll('dialog:modal')].map((d) => d.className)).toEqual(['to-doc-dialog']);
  document.querySelector<HTMLButtonElement>('.to-doc-dialog-cancel')!.click();
  await done;
  shell.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  await until(() => !!document.querySelector('dialog.to-drawer:modal'));
});

test('See more on a slide of a locked deck opens the document sealed', async () => {
  const text = `# Long\n\n\`\`\`write\n${'A secret line of the letter.\n\n'.repeat(60)}\`\`\`\n`;
  const shell = await mount(`#/b2/deck/${await pack(text, await lockWith('pw'))}`);
  await until(() => !!document.querySelector('to-dialog.to-unlock-dialog dialog[open]'));
  const field = shell.querySelector<HTMLInputElement>('.to-unlock-field')!;
  field.value = 'pw';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  shell.querySelector<HTMLButtonElement>('.to-unlock-go')!.click();
  await until(() => !!shell.querySelector('a.see-more'));
  const opened = vi.spyOn(window, 'open').mockReturnValue(null);
  shell.querySelector('a.see-more text, a.see-more')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  await until(() => opened.mock.calls.length > 0);
  expect(opened.mock.calls[0][0]).toMatch(/#\/b2\/write\/e/);
});

test('more than five documents under an app show five and "n more"', () =>
  saved(async () => {
    for (let i = 0; i < 8; i++) keep({ id: `d${i}`, app: 'write', title: i ? `Doc ${i}` : '', hash: `#/b2/write/y${i}`, at: Date.now() - i * 3600e3 });
    const shell = await mount('');
    const write = shell.querySelector('.to-app')!;
    expect([...write.querySelectorAll('.to-drive-words > span')].map((s) => s.textContent)).toEqual(['Untitled', 'Doc 1', 'Doc 2', 'Doc 3', 'Doc 4']);
    expect(write.querySelectorAll('.to-drive-words small')[2].textContent).toBe('2 hours ago');
    const more = write.querySelector<HTMLButtonElement>('.to-drive-more')!;
    expect(more.textContent).toBe('3 more');
    more.click();
    await shell.querySelector<ToShell>('to-home')!.updateComplete;
    expect(write.querySelectorAll('.to-drive li')).toHaveLength(8);
    expect(write.querySelector('.to-drive-more')).toBeNull();
  }));

test('at 390px nothing is wider than the screen and tap targets are 44px', async () => {
  await page.viewport(390, 844);
  try {
    await saved(async () => {
      keep({ id: 'long', app: 'write', title: 'A document with a name far too long to fit on one line of a phone', hash: '#/b2/write/ylong', at: Date.now() });
      const shell = await mount('');
      await tick(50);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
      const lefts = new Set([...shell.querySelectorAll('.to-app')].map((t) => Math.round(t.getBoundingClientRect().left)));
      expect(lefts.size).toBe(1);
      for (const el of shell.querySelectorAll<HTMLElement>('.to-app-open, .to-templates-btn, .to-drive-open, .to-drive button')) {
        const r = el.getBoundingClientRect();
        expect(r.height).toBeGreaterThanOrEqual(44);
        expect(r.right).toBeLessThanOrEqual(390);
      }
    });
  } finally {
    await page.viewport(1100, 800);
  }
});

test('a link opens its app, and edits go into the link', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  // A new document's name shows in the title box and the tab at once, and is written only at the first change.
  expect(document.title).toBe(`${fresh()} · Tiny Little Office`);
  expect(shell.querySelector<HTMLInputElement>('.to-title')!.value).toBe(fresh());
  expect(location.hash).toBe('#/b2/write');
  expect(shell.querySelector('.to-here')!.getAttribute('aria-label')).toBe('Home');
  const text = shell.querySelector<ToText>('to-text')!;
  await text.updateComplete;
  text.focus();
  text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  for (const ch of 'Hello, link.') {
    text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
    await text.updateComplete;
  }
  // The link is written after typing pauses, or at once when read.
  await until(() => /^#\/b2\/write\/[wv]/.test(link()), 'the link never followed the typing');
  await shell.updateComplete;
  expect(location.hash).toMatch(/^#\/b2\/write\/[wv]/);
  // The first change also writes the creation time in the head. The editor's own document does not get it.
  expect(unstamped(decodeDoc(location.hash.split('/')[3]))).toBe('Hello, link.\n');
  expect(shell.querySelector<HTMLInputElement>('.to-title')!.value).toBe('Hello, link.');
  expect(shell.editor!.value).toBe('Hello, link.\n');
  // The title field writes the head, and the tab's title changes.
  const title = shell.querySelector<HTMLInputElement>('.to-title')!;
  title.value = 'A note';
  title.dispatchEvent(new Event('change', { bubbles: true }));
  await shell.updateComplete;
  expect(unstamped(decodeDoc(location.hash.split('/')[3]))).toBe('---\ntitle: A note\n---\nHello, link.\n');
  expect(document.title).toBe('A note · Tiny Little Office');
  // The link opens the same document.
  const again = await mount(location.hash);
  await until(() => !!again.querySelector('to-text .tx p'));
  expect(again.querySelector('to-text .tx p')!.textContent).toBe('Hello, link.');
  expect(again.querySelector<HTMLInputElement>('.to-title')!.value).toBe('A note');
});

// Each write of the address adds to the browser's history and its sync. So it is written fifteen seconds after typing
// stops (PAUSE in kit/core/shell.ts), or at once when it is read or the page is hidden.
test('the link is written once after typing stops, or at once when needed', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const text = shell.querySelector<ToText>('to-text')!;
  await text.updateComplete;
  text.focus();
  text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  const key = async (ch: string) => {
    text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
    await text.updateComplete;
    await shell.updateComplete;
  };
  const body = () => unstamped(decodeDoc(location.hash.split('/')[3] ?? '')).replace(/^---\n[^]*?\n---\n/, '');
  const written = vi.spyOn(history, 'replaceState');
  /** The writes of the address; the first key also puts the document's id in history.state. */
  const links = () => written.mock.calls.filter(([, , url]) => url);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    // Two keys ten seconds apart: the address is written once, fifteen seconds after the second.
    await key('a');
    vi.advanceTimersByTime(10000);
    await key('b');
    vi.advanceTimersByTime(14999);
    expect(location.hash).toBe('#/b2/write');
    expect(links()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(body()).toBe('ab\n');
    expect(links()).toHaveLength(1);
    // A key, then the window's blur: at once.
    await key('c');
    expect(body()).toBe('ab\n');
    window.dispatchEvent(new Event('blur'));
    expect(body()).toBe('abc\n');
    // A key, then the page is hidden, as by a phone's Home button: at once.
    await key('d');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
    } finally {
      delete (document as { visibilityState?: string }).visibilityState;
    }
    expect(body()).toBe('abcd\n');
    // A key, then the link is read: at once.
    await key('e');
    expect(body()).toBe('abcd\n');
    expect(decodeDoc(currentHash().split('/')[3])).toMatch(/\nabcde\n$/);
    expect(links()).toHaveLength(4);
  } finally {
    vi.useRealTimers();
    written.mockRestore();
  }
});

// Changing a diagram's kind is a single choice and not typing, so it is written at once and a reload keeps it.
test("changing a diagram's kind writes the link at once", async () => {
  const shell = await mount(`#/b2/diagram/${encodeDoc('---\nkind: family\n---\n- Ada + Charles\n  - Byron\n')}`);
  await until(() => !!shell.querySelector('to-diagram-editor .cmd-diagram-kind > button'));
  const written = vi.spyOn(history, 'replaceState');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    shell.querySelector<HTMLButtonElement>('to-diagram-editor .cmd-diagram-kind > button')!.click();
    vi.useRealTimers();
    await until(() => !!document.querySelector('[popover]:popover-open [role^=menuitem]'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    [...document.querySelectorAll<HTMLElement>('[popover]:popover-open [role^=menuitem]')].find((x) => x.textContent!.includes('Swimlanes'))!.click();
    expect(decodeDoc(location.hash.split('/')[3] ?? '')).toMatch(/kind: lanes/);
  } finally {
    vi.useRealTimers();
    written.mockRestore();
  }
});

// ?c= is the id of a link's preview card (kit/share/card.ts), used only by the network that fetches it.
test("a link with ?c= opens its document, and the card's id leaves the address", async () => {
  /** Starts the shell at an address with a query, as a visitor from a network does. */
  const arrive = async (address: string) => {
    document.body.innerHTML = '';
    history.replaceState(null, '', `${location.pathname}${address}`);
    const shell = document.createElement('to-shell') as ToShell;
    document.body.append(shell);
    await shell.updateComplete;
    return shell;
  };
  const doc = '---\ntitle: Shared\n---\nFrom a post.\n';
  const shell = await arrive(`?c=k8hwicw#/b2/write/${encodeDoc(doc)}`);
  await until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
  expect(shell.querySelector('to-text .tx p')!.textContent).toBe('From a post.');
  expect(location.search).toBe('');
  expect(location.hash).toBe(`#/b2/write/${encodeDoc(doc)}`);
  // A link copied afterwards has no card.
  expect(new URL(shell.link).search).toBe('');
  // The query is not used for routing. A card's id with no document shows the home page, and other queries are kept.
  const home = await arrive('?c=k8hwicw&keep=1');
  expect(home.querySelector('to-home')).not.toBeNull();
  expect(location.search).toBe('?keep=1');
});

// New links have the card's id in the path, /c/<id>, a page that the site's Worker serves with the card's tags. The
// shell changes the address to the app's own page, so that a copied link has no card.
test("a link at /c/<id> opens its document at the app's own address", async () => {
  const path = location.pathname;
  const dir = path.replace(/[^/]*$/, '');
  const arrive = async (address: string) => {
    document.body.innerHTML = '';
    history.replaceState(null, '', address);
    const shell = document.createElement('to-shell') as ToShell;
    document.body.append(shell);
    await shell.updateComplete;
    return shell;
  };
  try {
    const doc = '---\ntitle: Shared\n---\nFrom a post.\n';
    const shell = await arrive(`${dir}c/k8hwicw#/b2/write/${encodeDoc(doc)}`);
    await until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
    expect(shell.querySelector('to-text .tx p')!.textContent).toBe('From a post.');
    expect(location.pathname).toBe(`${dir}write/`);
    expect(location.hash).toBe(`#/b2/write/${encodeDoc(doc)}`);
    expect(new URL(shell.link).pathname).toBe(`${dir}write/`);
    const home = await arrive(`${dir}c/k8hwicw`);
    expect(home.querySelector('to-home')).not.toBeNull();
    expect(location.pathname).toBe(dir);
  } finally {
    document.body.innerHTML = '';
    history.replaceState(null, '', path);
  }
});

test('a link that cannot be read shows a message', async () => {
  const shell = await mount('#/b2/write/yNOTREALLY');
  await shell.updateComplete;
  expect(shell.querySelector('.to-empty')!.textContent).toContain('can’t be read');
  expect(shell.querySelector('.to-empty a')!.getAttribute('href')).toBe('#/b2/write');
});

test('an unknown app shows the home page', async () => {
  const shell = await mount('#/b2/nothing/abc');
  expect(shell.querySelector('to-home')).not.toBeNull();
});

test('Mod+Z outside the editor does not undo in the document', async () => {
  const shell = await mount('#/b2/write');
  await until(() => !!shell.querySelector('to-write-editor to-text .tx'));
  const text = shell.querySelector<ToText>('to-text')!;
  await text.updateComplete;
  text.focus();
  text.sel = { anchor: { block: 0, offset: 0 }, focus: { block: 0, offset: 0 } };
  for (const ch of 'abc') {
    text.tx.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: ch, bubbles: true, cancelable: true }));
    await text.updateComplete;
  }
  // The link is written after typing pauses, or at once when read.
  await until(() => /^#\/b2\/write\/./.test(link()), 'the link never followed the typing');
  await shell.updateComplete;
  const doc = () => decodeDoc(link().split('/')[3] ?? '');
  expect(unstamped(doc())).toBe('abc\n');
  const z = (target: EventTarget, init: KeyboardEventInit = {}) => {
    const ev = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(ev);
    return ev;
  };
  // A field in a dialog inside the editor has its own undo.
  const dialog = document.createElement('dialog');
  const field = document.createElement('input');
  dialog.append(field);
  shell.editor!.append(dialog);
  dialog.show();
  field.focus();
  expect(z(field).defaultPrevented).toBe(false);
  dialog.remove();
  // The header's title, and an IME composition in the text.
  expect(z(shell.querySelector('.to-title')!).defaultPrevented).toBe(false);
  expect(z(text.tx, { isComposing: true }).defaultPrevented).toBe(false);
  await shell.updateComplete;
  expect(unstamped(doc())).toBe('abc\n');
  // In the text it undoes in the document. When the document is blank again it has no name.
  expect(z(text.tx).defaultPrevented).toBe(true);
  await text.updateComplete;
  await until(() => doc() === '', 'the link never followed the undo');
  await shell.updateComplete;
  expect(doc()).toBe('');
});

test('an unnamed document is named by its words, and new ones are numbered', () =>
  saved(async () => {
    let shell = await mount(`#/b2/write/${encodeDoc('Old words\n')}`);
    await until(() => !!shell.querySelector('to-write-editor to-text .tx p'));
    expect(document.title).toBe('Old words · Tiny Little Office');
    shell = await mount(`#/b2/write/${encodeDoc('***\n')}`);
    await until(() => !!shell.querySelector('to-write-editor :is(.write-rule, .write-break)'));
    expect(document.title).toBe('Untitled document · Tiny Little Office');
    expect(shell.querySelector<HTMLInputElement>('.to-title')!.value).toBe('');
    expect(shell.querySelector<HTMLInputElement>('.to-title')!.placeholder).toBe('Untitled document');
    keep({ id: 'a', app: 'write', title: fresh(1), hash: '#/b2/write/ya', at: Date.now() });
    keep({ id: 'b', app: 'write', title: fresh(3), hash: '#/b2/write/yb', at: Date.now() });
    keep({ id: 'c', app: 'sheet', title: `New Spreadsheet ${localDay()} #2`, hash: '#/b2/sheet/yc', at: Date.now() });
    shell = await mount('#/b2/write');
    const box = shell.querySelector<HTMLInputElement>('.to-title')!;
    expect(box.value).toBe(fresh(2));
    // The suggested name is selected when edited, so typing replaces it.
    box.focus();
    expect([box.selectionStart, box.selectionEnd]).toEqual([0, fresh(2).length]);
    shell = await mount('#/b2/sheet');
    expect(shell.querySelector<HTMLInputElement>('.to-title')!.value).toBe(`New Spreadsheet ${localDay()} #1`);
  }));

test('a Display Link shows the pages with no editor, and Edit goes back', async () => {
  const payload = encodeDoc('---\ntitle: Notes\n---\nFirst words.\n');
  const shell = await mount(`#/b2/write/${payload}`);
  await until(() => !!shell.querySelector('to-write-editor'));
  const base = `${location.origin}${location.pathname}#/b2/write/${payload}`;
  expect(shell.link).toBe(base);
  expect(shell.displayLink).toBe(`${base}?d`);

  // The Display Link has the pages, the title and Edit, but no header, bar or editor.
  const display = await mount(`#/b2/write/${payload}?d`);
  await until(() => !!display.querySelector('.to-display-page svg'));
  expect(display.querySelector('.to-header, to-bar, to-write-editor, to-drawer')).toBeNull();
  expect(display.querySelector('.to-display-title')!.textContent).toBe('Notes');
  expect(display.querySelector('.to-display')!.textContent).toContain('First words.');
  expect(document.title).toBe('Notes · Tiny Little Office');
  const edit = display.querySelector<HTMLAnchorElement>('.to-display-edit')!;
  expect(edit.getAttribute('href')).toBe(`#/b2/write/${payload}`);
  edit.click();
  await until(() => !!display.querySelector('to-write-editor to-text .tx p'));
  expect(display.querySelector('.to-display')).toBeNull();
  expect(display.querySelector('to-write-editor to-text .tx p')!.textContent).toBe('First words.');
});

test("at 390px a Display Link's pages fit the screen", async () => {
  await page.viewport(390, 844);
  try {
    const shell = await mount(`#/b2/write/${encodeDoc('Words on a phone.\n')}?d`);
    await until(() => !!shell.querySelector('.to-display-page svg'));
    await tick(50);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    const svg = shell.querySelector('.to-display-page svg')!.getBoundingClientRect();
    expect(svg.width).toBeGreaterThan(300);
    expect(svg.right).toBeLessThanOrEqual(390);
    expect(shell.querySelector<HTMLElement>('.to-display-edit')!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  } finally {
    await page.viewport(1100, 800);
  }
});

test("the home page's rows are one full-width column at 1100 and at 390", () =>
  saved(async () => {
    keep({ id: 'x', app: 'write', title: 'Kept here', hash: '#/b2/write/yx', at: Date.now() });
    const shapes: { lefts: number; widths: number[]; border: string; shadow: string }[] = [];
    for (const [w, h] of [
      [1100, 800],
      [390, 844],
    ] as const) {
      await page.viewport(w, h);
      const shell = await mount('');
      await tick(50);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
      const rows = [...shell.querySelectorAll<HTMLElement>('.to-app')];
      const main = shell.querySelector('.to-home')!.getBoundingClientRect();
      for (const r of rows) expect(Math.round(r.getBoundingClientRect().width)).toBe(Math.round(main.width));
      const css = getComputedStyle(rows[0]);
      shapes.push({ lefts: new Set(rows.map((r) => Math.round(r.getBoundingClientRect().left))).size, widths: [], border: css.borderTopWidth + css.borderLeftWidth, shadow: css.boxShadow });
      // Documents are under their app, with the preview at the icon's edge. home.test.ts has the rest of the
      // measurements.
      const preview = rows[0].querySelector('.to-drive-open to-preview')!.getBoundingClientRect();
      expect(Math.abs(preview.left - rows[0].querySelector('.to-app-open > .to-icon')!.getBoundingClientRect().left)).toBeLessThan(1);
      // The line between rows is 1px, or the device pixel it is rounded to at this zoom.
      expect(parseFloat(css.borderBottomWidth)).toBeGreaterThan(0.5);
      expect(parseFloat(css.borderBottomWidth)).toBeLessThanOrEqual(1);
    }
    expect(shapes[0]).toEqual(shapes[1]);
    expect(shapes[0]).toEqual({ lefts: 1, widths: [], border: '0px0px', shadow: 'none' });
    await page.viewport(1100, 800);
  }));

test('the templates list has a Close at its top', async () => {
  const shell = await mount('');
  const tile = shell.querySelector('.to-app, .to-tile')!;
  const picker = tile.querySelector<HTMLButtonElement>('.to-templates-btn')!;
  picker.click();
  await until(() => !!tile.querySelector('dialog[open] .to-listbox'));
  const close = tile.querySelector<HTMLButtonElement>('.to-listbox-close')!;
  expect(close.getAttribute('aria-label')).toBe('Close');
  // The heading belongs to the dialog, and the list scrolls under it.
  expect(tile.querySelector('.to-listbox-head')!.getBoundingClientRect().bottom).toBeLessThanOrEqual(tile.querySelector('.to-listbox')!.getBoundingClientRect().top + 1);
  close.click();
  await until(() => !tile.querySelector('dialog[open] .to-listbox'));
});

test('a document opens with the focus in its content, not in the title box', async () => {
  const typing = (shell: ToShell) => shell.querySelector<ToText>('to-write-editor to-text.write-text');
  const shell = await mount('#/b2/write');
  await until(() => !!typing(shell)?.hasFocus());
  expect(document.activeElement).not.toBe(shell.querySelector('.to-title'));
  expect(typing(shell)!.sel?.focus).toEqual({ block: 0, offset: 0 });
  expect(document.scrollingElement!.scrollTop).toBe(0);
  // Another document in the same editor, by a link: its first words.
  location.hash = `#/b2/write/${encodeDoc('# Plans\n\nWords.\n')}`;
  await until(() => typing(shell)?.querySelector('h1')?.textContent === 'Plans');
  typing(shell)!.sel = { anchor: { block: 1, offset: 2 }, focus: { block: 1, offset: 2 } };
  location.hash = `#/b2/write/${encodeDoc('# Other\n\nMore.\n')}`;
  await until(() => typing(shell)?.querySelector('h1')?.textContent === 'Other' && typing(shell)!.sel?.focus.block === 0);
  expect(typing(shell)!.hasFocus()).toBe(true);
  // From the home page: the Spreadsheet's A1.
  location.hash = '';
  await until(() => !!shell.querySelector('to-home'));
  shell.querySelector<HTMLAnchorElement>('.to-app-open[href="#/b2/sheet"]')!.click();
  await until(() => document.activeElement?.getAttribute('aria-label') === 'A1');
});

test('a Display Link focuses nothing, and a locked document only once unlocked', async () => {
  const payload = encodeDoc('---\ntitle: Notes\n---\nFirst words.\n');
  const display = await mount(`#/b2/write/${payload}?d`);
  await until(() => !!display.querySelector('.to-display-page svg'));
  await tick(100);
  expect(document.activeElement).toBe(document.body);
  const shell = await mount(`#/b2/write/${await pack('Secret words.\n', await lockWith('pw'))}`);
  await until(() => !!document.querySelector('to-dialog.to-unlock-dialog dialog[open]'));
  await until(() => document.activeElement === shell.querySelector('.to-unlock-field'), 'the unlock field never took the focus');
  const field = shell.querySelector<HTMLInputElement>('.to-unlock-field')!;
  expect(document.activeElement).toBe(field);
  field.value = 'pw';
  field.dispatchEvent(new Event('input', { bubbles: true }));
  shell.querySelector<HTMLButtonElement>('.to-unlock-go')!.click();
  await until(() => !!shell.querySelector<ToText>('to-write-editor to-text')?.hasFocus());
});

// A deck's Display Link has Present, so that a reader can play it without editing it.
test("a deck's Display Link has Present beside Edit, and a text's only Edit", async () => {
  const deck = await mount(`#/b2/deck/${encodeDoc('## One\n\n- a\n\n---\n\n## Two\n\n- b\n')}?d`);
  await until(() => !!deck.querySelector('.to-display-edit'));
  const present = deck.querySelector<HTMLAnchorElement>('.to-display-present')!;
  expect(present).not.toBeNull();
  expect(present.getAttribute('href')).toBe(`${deck.querySelector<HTMLAnchorElement>('.to-display-edit')!.getAttribute('href')}?show`);
  const text = await mount(`#/b2/write/${encodeDoc('Words\n')}?d`);
  await until(() => !!text.querySelector('.to-display-edit'));
  expect(text.querySelector('.to-display-present')).toBeNull();
});

// A visitor who arrives by a Display Link sees a line under the header, once for each document, that says it is a copy.
// A document made here does not show it.
test('a Display Link says once that it is a copy, unless it was made here', async () => {
  afterEachRemove();
  const words = 'Arrived words.\n';
  const line = (s: ToShell) => s.querySelector<HTMLElement>('.to-copies');
  let display = await mount(`#/b2/write/${encodeDoc(words)}?d`);
  await until(() => !!display.querySelector('.to-display-page svg'));
  expect(line(display)!.textContent).toContain('Anyone who opens this link gets their own copy.');
  // A line under the header and above the pages, not a dialog.
  expect(line(display)!.previousElementSibling!.matches('.to-display-head')).toBe(true);
  expect(line(display)!.closest('dialog')).toBeNull();
  line(display)!.querySelector<HTMLButtonElement>('.to-copies-close')!.click();
  await display.updateComplete;
  expect(line(display)).toBeNull();
  // Opening the same link again shows nothing.
  display = await mount(`#/b2/write/${encodeDoc(words)}?d`);
  await until(() => !!display.querySelector('.to-display-page svg'));
  expect(line(display)).toBeNull();
  // A document made here and then shown as pages does not have the line.
  const shell = await mount('#/b2/write');
  await type(shell, 'Made here.');
  location.hash = new URL(shell.displayLink).hash;
  await until(() => !!shell.querySelector('.to-display-page svg'));
  expect(line(shell)).toBeNull();
});

// A document in the library belongs to the reader, so its Display Link has no such line.
test('a Display Link of a kept document has no line about copies', async () => {
  afterEachRemove();
  await saved(async () => {
    const hash = `#/b2/write/${encodeDoc('Kept words.\n')}`;
    keep({ id: 'kept-copy', app: 'write', title: 'Kept words.', hash, at: Date.now() });
    const display = await mount(`${hash}?d`);
    await until(() => !!display.querySelector('.to-display-page svg'));
    expect(display.querySelector('.to-copies')).toBeNull();
  });
});

// A document changed here is remembered by its app and its `created` time as well as by its links, because a reload
// forgets the links. In this test another link to the same document takes the place of a reload. The library is
// emptied, so that it cannot be the reason for the missing line.
test('a document made here has no line about copies after a reload', async () => {
  afterEachRemove();
  await saved(async () => {
    const shell = await mount('#/b2/write');
    await type(shell, 'Made here.');
    const made = new URL(shell.displayLink).hash.match(/^#\/b2\/write\/([^?]+)/)![1];
    const text = decodeDoc(made);
    expect(text).toMatch(/\ncreated: /);
    expect(localStorage.getItem('tinyoffice.copiesSaid')).not.toBeNull();
    forgetAll();
    const display = await mount(`#/b2/write/${encodeDoc(text.replace('Made here.', 'Made here, then reloaded.'))}?d`);
    await until(() => !!display.querySelector('.to-display-page svg'));
    expect(display.querySelector('.to-copies')).toBeNull();
  });
});

// Both sentences are translated, so a missing translation fails here.
test('the sentences about copies are in the chosen language, here Haitian Creole', async () => {
  afterEachRemove();
  // The language is set for this page only, because the other test files share the origin's storage.
  const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {});
  const remove = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {});
  await setLanguage('ht');
  try {
    const ht = 'Nenpòt moun ki louvri lyen sa a jwenn pwòp kopi pa l. Chanjman yo p ap parèt nan pa w. Mande yo voye lyen pa yo ba ou.';
    const display = await mount(`#/b2/write/${encodeDoc('Mo ki rive.\n')}?d`);
    await until(() => !!display.querySelector('.to-display-page svg'));
    expect(display.querySelector('.to-copies p')!.textContent).toBe(ht);
    const shell = await mount(`#/b2/write/${encodeDoc('Bonjou\n')}`);
    await until(() => !!shell.querySelector('to-write-editor'));
    await openShare(shell);
    await until(() => !!shell.querySelector('.to-share-copies'));
    expect(shell.querySelector('.to-share-copies')!.textContent).toBe(ht);
  } finally {
    await setLanguage(null);
    set.mockRestore();
    remove.mockRestore();
  }
});
