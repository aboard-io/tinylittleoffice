/**
 * The presenter's window: beside the show, on the speaker's own screen, the slide as it stands, what the next click
 * brings, the notes, and the time since it opened. It is an empty window of this page's, drawn by it (editor.ts), with
 * copies of its stylesheets; its keys are the show's. Closed, or the show over, it is gone.
 */
import { html, render, type TemplateResult } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import type { Page } from '../../kit/core/app.ts';
import { t } from '../../kit/core/i18n.ts';

/** What the window shows: the slide now, what comes next (null at the end), the notes, where in the deck, and the buttons. */
export interface Speaking {
  now: Page;
  next: Page | null;
  notes: string[];
  place: string;
  controls: TemplateResult;
}

const clock = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${s >= 3600 ? two(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${two(s % 60)}`;
};

export class Presenter {
  private since = Date.now();
  private shown: Speaking | null = null;
  private timer: number;
  private constructor(
    private win: Window,
    onKey: (e: KeyboardEvent) => void,
    gone: () => void,
  ) {
    const doc = win.document;
    for (const el of document.querySelectorAll('style, link[rel=stylesheet]')) doc.head.append(doc.importNode(el, true));
    for (const a of document.documentElement.attributes) doc.documentElement.setAttribute(a.name, a.value);
    doc.title = t('deck-presenter-window');
    doc.body.className = 'deck-presenter';
    win.addEventListener('keydown', onKey);
    this.timer = window.setInterval(() => (win.closed ? (this.close(), gone()) : this.draw()), 500);
  }
  /** The window, or null where the browser does not let the page open one. `gone` is said when the person closes it. */
  static open(onKey: (e: KeyboardEvent) => void, gone: () => void): Presenter | null {
    const win = window.open('', 'deck-presenter', 'popup,width=960,height=640');
    return win ? new Presenter(win, onKey, gone) : null;
  }
  close() {
    clearInterval(this.timer);
    this.win.close();
  }
  draw(s: Speaking | null = this.shown) {
    this.shown = s;
    if (!s || this.win.closed) return;
    const slide = (p: Page | null, words: string) =>
      html`<figure><figcaption>${words}</figcaption>${p ? html`<svg viewBox="0 0 ${p.w} ${p.h}" role="img" aria-label=${p.alt || ''}>${unsafeSVG(p.svg)}</svg>` : html`<p>${t('deck-nothing-after')}</p>`}</figure>`;
    render(
      html`<header><time role="timer" aria-label=${t('deck-time-elapsed')}>${clock(Date.now() - this.since)}</time><span>${s.place}</span><div class="ctl">${s.controls}</div></header>
        <main>${slide(s.now, t('deck-on-screen'))}${slide(s.next, t('common-next'))}</main>
        <section class="notes" tabindex="0" aria-label=${t('common-notes')}>${s.notes.length ? s.notes.map((n) => html`<p>${n}</p>`) : html`<p class="none">${t('deck-no-notes')}</p>`}</section>`,
      this.win.document.body,
      { creationScope: this.win.document },
    );
  }
}
