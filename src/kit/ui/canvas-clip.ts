/**
 * Copy, cut and paste for an editor whose things are drawn on a surface rather than typed (a graph's marks, a model's
 * solids): the one way every such editor does them, so each says only what it copies and what it takes in. The
 * browser's own clipboard events while the surface has the focus, the text and the HTML both (the HTML a table, so a
 * paste into the Word Processor is one); the bar's buttons through the system clipboard as the page may use it; this
 * page's own memory of the last copy where the browser refuses; and the keys' fallback, since Safari sends no event
 * where nothing is selected in the page: Mod+C, X or V wait a moment for the browser's event, and do it by hand if
 * none comes (whichever is first marks it done, so a paste is one paste).
 */
import { htmlToBlocks, readClip, writeClip, type Clip } from '../text/clipboard.ts';
import { write } from '../../doc/index.ts';

/** How long a Mod+C, X or V waits for the browser's own event before doing it by hand. */
const CLIP_WAIT = 120;

export interface CanvasClipOptions {
  /** The surface that answers the clipboard while it has the focus (the editor's canvas frame). */
  surface(): HTMLElement | null;
  /** What is in hand, as the clipboard carries it; null for nothing. */
  copy(): Clip | null;
  /** Text come in (the HTML, where there was no text, read as blocks and written as TLO); true where it was taken. */
  take(text: string): boolean;
  /** The things in hand taken away: a cut, once they are copied. */
  remove(): void;
}

/** The last copy made on this page, for a paste the browser will not let the page read. */
let copied: Clip | null = null;

export function canvasClipboard(o: CanvasClipOptions) {
  let press: { clip: 'copy' | 'cut' | 'paste'; done: boolean; at: number } | null = null;
  const focused = () => {
    const s = o.surface();
    return !!s && document.activeElement === s;
  };
  const textOf = (text: string, html: string) => (text.trim() ? text : html ? write({ head: {}, blocks: htmlToBlocks(html) }) : '');

  /** The bar's Copy and Cut: the system clipboard as the page may write it, and this page's memory of it. */
  const copyOut = (cut: boolean) => {
    const c = o.copy();
    if (!c) return;
    copied = c;
    void writeClip(c);
    if (cut) o.remove();
  };
  /** The bar's Paste: the system clipboard if the page may read it, else what was last copied here. */
  const pasteIn = async () => {
    const got = await readClip();
    const text = got ? textOf(got.text, got.html) : '';
    o.take(text || copied?.text || '');
  };
  const onEvent = (e: ClipboardEvent) => {
    if (!focused()) return;
    // A key's copy, cut or paste already done by hand (the browser's event came late): not again.
    if (press && press.clip === e.type && performance.now() - press.at < 2000) {
      if (press.done) return void e.preventDefault();
      press.done = true;
    }
    const dt = e.clipboardData;
    if (e.type === 'paste') {
      e.preventDefault();
      o.take(textOf(dt?.getData('text/plain') ?? '', dt?.getData('text/html') ?? ''));
      return;
    }
    const c = o.copy();
    if (!c || !dt) return;
    e.preventDefault();
    copied = c;
    dt.setData('text/plain', c.text);
    dt.setData('text/html', c.html);
    if (e.type === 'cut') o.remove();
  };
  return {
    copyOut,
    pasteIn,
    /**
     * A keydown on the surface: Mod+C, X or V left to the browser (true: it is the clipboard's), done by hand a moment
     * later where no event came. Any other key, false.
     */
    key(e: KeyboardEvent): boolean {
      const mod = e.metaKey || e.ctrlKey;
      const clip = mod && !e.altKey && !e.shiftKey ? ({ c: 'copy', x: 'cut', v: 'paste' } as const)[e.key.toLowerCase() as 'c' | 'x' | 'v'] : undefined;
      if (!clip) return false;
      const p = { clip, done: false, at: performance.now() };
      press = p;
      setTimeout(() => {
        if (p.done) return;
        p.done = true;
        if (clip === 'paste') void pasteIn();
        else copyOut(clip === 'cut');
      }, CLIP_WAIT);
      return true;
    },
    connect() {
      for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, onEvent as EventListener);
    },
    disconnect() {
      for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, onEvent as EventListener);
    },
  };
}
