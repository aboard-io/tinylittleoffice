/**
 * The dialog behind Insert > Tiny Little Office Doc, shared by the Word Processor, the Presentation Builder and the
 * Outliner. A person pastes a document's link and sees its first page under the field.
 *
 * askDocLink() resolves to the fence that holds the document (refFence), or null when it is closed without OK. It
 * opens a short link first to get the document. A link with a password is inserted as a link, drawn as the locked
 * card (kit/share/locked.ts).
 */
import { html, nothing, type TemplateResult } from 'lit';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import type { Block } from '../../doc/index.ts';
import { lookup } from '../core/app.ts';
import { linkToFence } from '../text/clipboard.ts';
import { LOCKED_LANG } from '../share/locked.ts';
import type { ToDialog } from './dialog.ts';
import { t } from '../core/i18n.ts';
import { TINIER, unshorten } from '../share/short.ts';
import { origin } from '../core/network.ts';
import './dialog.ts';

interface Frame<T> {
  /** Draws the dialog again after the state changed. */
  draw: () => void;
  /** Closes the dialog with this answer. */
  finish: (v: T) => void;
}

/** Opens a dialog drawn from `body`. Resolves with what `finish` was given, or null. */
function ask<T>(heading: string, cls: string, body: (f: Frame<T>) => TemplateResult): Promise<T | null> {
  return new Promise((done) => {
    const dialog = document.createElement('to-dialog') as ToDialog;
    dialog.heading = heading;
    dialog.className = `to-ask-dialog ${cls}`;
    let answer: T | null = null;
    const f: Frame<T> = {
      draw: () => (dialog.body = body(f)),
      finish: (v) => {
        answer = v;
        dialog.close();
      },
    };
    f.draw();
    dialog.addEventListener('to-close', () => {
      dialog.remove();
      done(answer);
    });
    document.body.append(dialog);
    void dialog.show().then(() => dialog.querySelector<HTMLInputElement>('.to-ask-url')?.focus());
  });
}

/** The address field, with OK at its right. */
function urlRow(o: { label: string; placeholder: string; value: string; ok: boolean; input: (v: string) => void }): TemplateResult {
  return html`<div class="to-ask-row">
    <input class="to-ask-url" type="url" inputmode="url" aria-label=${o.label} placeholder=${o.placeholder} .value=${o.value} autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" @input=${(e: Event) => o.input((e.target as HTMLInputElement).value)} />
    <button type="submit" class="to-btn primary to-ask-ok" ?disabled=${!o.ok}>${t('common-ok')}</button>
  </div>`;
}
const form = (cls: string, submit: () => void, inner: TemplateResult) => html`<form class="to-ask ${cls}" novalidate @submit=${(e: Event) => (e.preventDefault(), submit())}>${inner}</form>`;

/* ---------- Tiny Little Office Doc ---------- */

/** The fence as a document holds it: its body without the final newline. */
const asFence = (b: Block | null): Block | null => (b?.k === 'fence' ? { ...b, body: b.body.replace(/\n$/, '') } : b);

/** The parts of a short link, …/<id>#<key>: its server, its id and its key. An extension after the key is ignored. */
export function shortParts(link: string): { at: string; id: string; key: string } | null {
  const m = /^(https?:\/\/\S+\/)([A-Za-z0-9_~-]{4,})#([A-Za-z0-9_~-]{16,})(?:\.[A-Za-z0-9_~-]+)?$/.exec(link.trim());
  if (!m) return null;
  // Only the shortener's own addresses are fetched.
  if (m[1] !== TINIER && m[1] !== `${origin('tinier')}/`) return null;
  return { at: m[1], id: m[2], key: m[3] };
}

/** Opens a short link and returns its document as a fence. Null when it is gone or is not a document. */
async function openShort(link: string): Promise<Block | null> {
  const p = shortParts(link);
  if (!p) return null;
  try {
    const r = await fetch(`${p.at}api/${p.id}`);
    if (!r.ok) return null;
    const { c, iv } = (await r.json()) as { c: string; iv: string };
    const long = await unshorten(c, iv, p.key);
    return long === null ? null : asFence(linkToFence(long));
  } catch {
    return null;
  }
}

/** Asks for another document's link, long or short, and shows its first page. Resolves to the fence that holds it. */
export function askDocLink(): Promise<Block | null> {
  let url = '';
  let fence: Block | null = null;
  let state: 'none' | 'opening' | 'ok' | 'bad' = 'none';
  let asked = 0;
  return ask<Block>(t('insert-tiny-little-office-doc'), 'to-ask-doc', (f) => {
    const typed = (v: string) => {
      url = v;
      const n = ++asked;
      fence = null;
      const s = v.trim();
      if (!s) state = 'none';
      else if ((fence = asFence(linkToFence(s)))) state = 'ok';
      else if (shortParts(s)) {
        state = 'opening';
        void openShort(s).then((got) => {
          if (n !== asked) return;
          fence = got;
          state = got ? 'ok' : 'bad';
          f.draw();
        });
      } else state = 'bad';
      f.draw();
    };
    const b = fence as Block | null;
    const def = b?.k === 'fence' ? lookup.appOf(b.lang) : undefined;
    const page = b?.k === 'fence' && def ? def.view(b.body, { small: true, still: true })[0] : null;
    const name = b?.k === 'fence' ? def?.title(b.body) || (b.lang === LOCKED_LANG ? def!.name : t('common-untitled-noun', { noun: def?.noun ?? b.lang })) : '';
    return form(
      'to-ask-doc-form',
      () => b && f.finish(b),
      html`${urlRow({ label: t('insert-tiny-little-office-link'), placeholder: `${origin('site')}/#/v1/…`, value: url, ok: state === 'ok', input: typed })}
        <div class="to-ask-preview" aria-live="polite">
          ${
            state === 'ok' && b?.k === 'fence'
              ? html`<figure class="to-ask-page">
                ${page ? html`<svg viewBox="0 0 ${page.w} ${page.h}" role="img" aria-label=${page.alt || name}>${unsafeSVG(page.svg)}</svg>` : nothing}
                <figcaption><b>${name}</b><small>${def?.name ?? b.lang}</small></figcaption>
              </figure>`
              : state === 'opening'
                ? html`<p class="to-hint">${t('insert-opening-short-link')}</p>`
                : state === 'bad'
                  ? html`<p class="to-hint to-ask-broken">${t('insert-this-is-not-tiny-little')}</p>`
                  : html`<p class="to-hint">${t('insert-paste-link-of-another-tiny')}</p>`
          }
        </div>`,
    );
  });
}
