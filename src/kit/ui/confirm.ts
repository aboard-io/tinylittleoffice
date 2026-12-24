/**
 * `confirm({ title, body, yes, no, danger })` asks a question in the kit's dialog before something is done
 * (docs/library.md, The kit's small pieces). It resolves to true for yes, and to false for no, Escape, Close or a
 * click outside.
 *
 *   if (await confirm({ title: 'Delete Acme?', body: 'Its people and leads stay.', yes: 'Delete', danger: true })) remove(acme);
 *
 * The browser's own confirm() blocks the page and cannot be styled. The focus starts on yes, or on no when the
 * question is `danger`. It returns to where it was when the dialog closes.
 */
import { html, nothing, render } from 'lit';
import { t } from '../core/i18n.ts';
import { focusBack } from './dialog.ts';

export interface Confirm {
  title: string;
  body?: string;
  /** The yes button's words. The default is OK; a verb such as "Delete" is clearer. */
  yes?: string;
  /** The no button's words. The default is Cancel. */
  no?: string;
  /** Yes destroys something. It is drawn in the danger color, and the focus starts on no. */
  danger?: boolean;
  /** The element the dialog is added to, if the page's theme is not on the body. */
  into?: Element;
}

let n = 0;

/** Asks the question in a dialog. True for yes, false for anything else. */
export function confirm(ask: Confirm): Promise<boolean> {
  const id = `to-confirm-${++n}`;
  const at = document.activeElement;
  const from = at instanceof HTMLElement && at !== document.body ? at : null;
  const holder = document.createElement('div');
  (ask.into ?? document.body).append(holder);
  return new Promise<boolean>((done) => {
    let answer = false;
    const close = (yes: boolean) => {
      answer = yes;
      dialog.close();
    };
    render(
      html`<dialog class="to-dialog to-confirm" role="alertdialog" aria-labelledby="${id}-h" aria-describedby=${ask.body ? `${id}-b` : nothing} @click=${(e: Event) => e.target === e.currentTarget && close(false)}>
        <div class="to-dialog-inner">
          <header class="to-dialog-head"><h2 id="${id}-h">${ask.title}</h2></header>
          <div class="to-dialog-body">
            ${ask.body ? html`<p id="${id}-b">${ask.body}</p>` : nothing}
            <p class="to-confirm-acts">
              <button type="button" class="to-btn to-confirm-no" @click=${() => close(false)}>${ask.no || t('common-cancel')}</button>
              <button type="button" class="to-btn ${ask.danger ? 'to-danger' : 'primary'} to-confirm-yes" @click=${() => close(true)}>${ask.yes || t('common-ok')}</button>
            </p>
          </div>
        </div>
      </dialog>`,
      holder,
    );
    const dialog = holder.querySelector('dialog')!;
    dialog.addEventListener('close', () => {
      holder.remove();
      focusBack(from);
      done(answer);
    });
    dialog.showModal();
    holder.querySelector<HTMLElement>(ask.danger ? '.to-confirm-no' : '.to-confirm-yes')?.focus();
  });
}
