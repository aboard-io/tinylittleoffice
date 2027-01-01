// @ts-check
// DOM invariant checks (`RULES`, `look`, `nameOf`) runnable in tests, `stroll` walks, or the console.
// Each rule inspects the current document and returns an error string or ''. MIT
/** @typedef {{ within?: ParentNode, least?: number, slack?: number }} Options within: what of the page. least: how large what is pressed must be, in px */

/** through shadow roots @param {ParentNode} [r] @returns {Element[]} */
const all = (r = document) => [...r.querySelectorAll('*')].flatMap(e => e.shadowRoot ? [e, ...all(e.shadowRoot)] : [e]);
const up = (/** @type {Element} */ e) => e.assignedSlot || e.parentElement || /** @type {ShadowRoot} */ (e.getRootNode()).host || null;
const inside = (/** @type {Element} */ e, /** @type {(q: Element) => boolean} */ f) => { for (let q = /** @type {Element | null} */ (e); q; q = up(q)) if (f(q)) return true; return false; };
const focused = () => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return e; };
const PRESSED = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=tab],[role=menuitem],[role=checkbox],[role=switch]';
const seen = (/** @type {Element} */ e) => { const q = e.getBoundingClientRect(); return q.width > 1 && q.height > 1 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !inside(e, p => /** @type {HTMLElement} */ (p).inert); };
const said = (/** @type {Element | null} */ e) => e ? `<${e.localName}${e.id ? '#' + e.id : ''}${e.classList.length ? '.' + [...e.classList].join('.') : ''}> ${(e.textContent || '').trim().slice(0, 30)}`.trim() : 'nothing';
const modals = () => all().filter(e => e.matches('dialog:modal'));
/** @param {Element} e */
function nameOf(e) {
  const by = e.getAttribute('aria-labelledby')?.split(/\s+/).map(i => /** @type {Document} */ (e.getRootNode()).getElementById(i)?.textContent).join(' ');
  return (by || e.getAttribute('aria-label') || [.../** @type {HTMLInputElement} */ (e).labels || []].map(l => l.textContent).join(' ') || e.textContent || [...e.querySelectorAll('[alt],[aria-label],title')].map(q => q.getAttribute('alt') || q.getAttribute('aria-label') || q.textContent).join(' ')
    || e.getAttribute('title') || e.getAttribute('placeholder') || (/^(submit|reset|button)$/.test(e.getAttribute('type') || '') ? /** @type {HTMLInputElement} */ (e).value : '') || '').trim();
}

/** @type {Record<string, (o: Options) => string>} */
const RULES = {
  /** the focus is where a person can see it, and in the dialog when one is open */
  focus() {
    const e = focused(), top = modals().at(-1);
    if (!e || e === document.body) return '';
    if (inside(e, p => /** @type {HTMLElement} */ (p).inert || p.getAttribute('aria-hidden') === 'true')) return `the focus is on ${said(e)}, which is away`;
    if (!e.checkVisibility({ visibilityProperty: true })) return `the focus is on ${said(e)}, which nobody sees`;
    return top && !inside(e, p => p === top) ? `the focus is on ${said(e)}, behind the open ${said(top)}` : '';
  },
  /** one dialog at a time */
  modal() { const l = modals(); return l.length > 1 ? `${l.length} dialogs are open: ${l.map(said).join(', ')}` : ''; },
  /** the page is no wider than the window */
  wide({ slack = 1 }) { const e = document.scrollingElement || document.documentElement, n = Math.max(e.scrollWidth - e.clientWidth, Math.abs(e.scrollLeft)); return n > slack ? `the page is ${n} px wider than the window` : ''; },
  /** what is pressed, and a dialog, has a name */
  named({ within }) { const e = all(within).find(q => q.matches(PRESSED + ',dialog[open]') && seen(q) && !nameOf(q)); return e ? `${said(e)} has no name` : ''; },
  /** what is pressed is large enough. A link in a line of text is as large as its words */
  small({ within, least = 0 }) {
    if (!least) return '';
    const e = all(within).find(q => { const b = q.getBoundingClientRect(); return q.matches(PRESSED) && seen(q) && getComputedStyle(q).display !== 'inline' && Math.min(b.width, b.height) < least - 0.5 && !q.closest('label'); });
    return e ? `${said(e)} is ${Math.round(e.getBoundingClientRect().width)} by ${Math.round(e.getBoundingClientRect().height)}, and ${least} is the least` : '';
  },
};
/** All that is wrong with the page now. A rule of the same name, or a new one, may be given; null leaves one out
 * @param {Options} [o] @param {Record<string, ((o: Options) => string) | null>} [more] @returns {{ rule: string, why: string }[]} */
const look = (o = {}, more = {}) => Object.entries({ ...RULES, ...more }).flatMap(([rule, f]) => { const why = f?.(o); return why ? [{ rule, why }] : []; });
export { RULES, look, nameOf };
