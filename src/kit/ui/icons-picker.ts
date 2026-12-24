/**
 * chooseIcon(): a searchable dialog of Lucide's icons and the emoji. Import it lazily: it loads the rest of Lucide
 * (about 1,800 icons) with their tags (icons-meta.ts) and adds them to LIBRARY in kit/draw/icons.ts, so a document
 * may name any of them.
 */
import { html, nothing, type TemplateResult } from 'lit';
import { icon, iconNamed, UI } from '../draw/icons.ts';
import { allIcons } from '../draw/icons-full.ts';
import { addIconNames, iconCategories, iconCount, iconsIn, searchIcons } from '../draw/icons-search.ts';
import { CATEGORIES, META } from '../draw/icons-meta.ts';
import { EMOJI_GROUPS, emojiIn, emojiName, searchEmoji } from '../draw/emoji.ts';
import { t } from '../core/i18n.ts';
import type { ToDialog } from './dialog.ts';
import './dialog.ts';

/** Adds all of Lucide's tags and categories to the search, once. */
addIconNames(allIcons, META, CATEGORIES);

export interface IconChoice {
  /** The names of icons to offer first, above the library. */
  suggested?: string[];
  /** The current icon, marked as pressed. */
  current?: string;
  /** Offers "No icon", which resolves to ''. */
  none?: boolean;
  /** Offers emoji beside the icons. This is the default, for a caller that inserts the result as text. Set false where an icon's name is needed. */
  emoji?: boolean;
}

/** Unicode's groups in the reader's language, in the order of EMOJI_GROUPS. */
const groupNames = () => [
  t('icons-smileys-emotion'),
  t('icons-people-body'),
  t('icons-animals-nature'),
  t('icons-food-drink'),
  t('icons-travel-places'),
  t('icons-activities'),
  t('icons-objects'),
  t('icons-symbols'),
  t('icons-flags'),
];

/**
 * Opens the library in a dialog. Resolves to an icon's name, an emoji character (isIconName tells them apart), '' for
 * No icon, or null when closed. A switch chooses which set is browsed, because one scroll would put the emoji below
 * some forty sections of icons. The search covers both sets, the one being browsed first.
 */
export function chooseIcon(opts: IconChoice = {}): Promise<string | null> {
  const withEmoji = opts.emoji !== false;
  return new Promise((done) => {
    const dialog = document.createElement('to-dialog') as ToDialog;
    dialog.heading = withEmoji ? t('common-icon-or-emoji') : t('common-icon');
    dialog.className = 'to-icons';
    let picked: string | null = null;
    let query = '';
    let set: 'icons' | 'emoji' = 'icons';
    const pick = (name: string) => {
      picked = name;
      dialog.close();
    };
    const button = (name: string) => {
      const node = iconNamed(name);
      return node
        ? html`<button type="button" class="to-icon-btn" title=${name} aria-label=${name} aria-pressed=${opts.current === name ? 'true' : 'false'} @click=${() => pick(name)}>${icon(node, 22)}</button>`
        : nothing;
    };
    const emojiButton = (char: string) => {
      const name = emojiName(char);
      return html`<button type="button" class="to-icon-btn to-emoji-btn" title=${name} aria-label=${name} @click=${() => pick(char)}>${char}</button>`;
    };
    const section = (name: string, items: string[], draw: (x: string) => unknown, count = true) =>
      html`<section class="to-icons-section">${name ? html`<h3>${name}${count ? html` <span>${items.length}</span>` : nothing}</h3>` : nothing}<div class="to-icons-grid" role="group" aria-label=${name || t('common-icons')}>${items.map(draw)}</div></section>`;
    const body = (): TemplateResult => {
      const typed = query.trim();
      const suggested = opts.suggested?.filter((n) => iconNamed(n)) ?? [];
      const icons = typed ? searchIcons(query) : [];
      const emoji = typed && withEmoji ? searchEmoji(query) : [];
      const sections: { name: string; items: string[]; emoji: boolean }[] = typed
        ? withEmoji
          ? (set === 'emoji' ? [1, 0] : [0, 1])
              .map((k) => (k ? { name: t('icons-emoji'), items: emoji, emoji: true } : { name: t('common-icons'), items: icons, emoji: false }))
              .filter((x) => x.items.length)
          : [{ name: '', items: icons, emoji: false }]
        : set === 'emoji'
          ? EMOJI_GROUPS.map((_, i) => ({ name: groupNames()[i], items: emojiIn(i), emoji: true }))
          : [{ name: t('icons-favorites'), items: searchIcons(''), emoji: false }, ...iconCategories().map((c) => ({ name: c.name, items: iconsIn(c.id), emoji: false }))];
      const first = sections.find((x) => x.items.length)?.items[0];
      const label = withEmoji ? t('icons-search-icons-and-emoji') : t('icons-search-icons');
      return html`<input class="to-icons-search" type="search" placeholder=${label} aria-label=${label} autocomplete="off" .value=${query} @input=${(e: Event) => ((query = (e.target as HTMLInputElement).value), draw())} @keydown=${(e: KeyboardEvent) => e.key === 'Enter' && first && pick(first)} />
        ${
          withEmoji
            ? html`<div class="to-seg to-icons-sets" role="group" aria-label=${t('icons-or-emoji')}>
              <button type="button" class="to-btn" aria-pressed=${String(set === 'icons')} @click=${() => ((set = 'icons'), draw())}>${t('common-icons')}</button>
              <button type="button" class="to-btn" aria-pressed=${String(set === 'emoji')} @click=${() => ((set = 'emoji'), draw())}>${t('icons-emoji')}</button>
            </div>`
            : nothing
        }
        ${!typed && set === 'icons' && suggested.length ? section(t('icons-suggested'), suggested, button, false) : nothing}
        ${sections.map((x) => section(x.name, x.items, x.emoji ? emojiButton : button))}
        ${first ? nothing : html`<p class="to-hint">${withEmoji ? t('icons-no-icons-or-emoji-match', { q: typed }) : t('icons-no-icons-match-q', { q: typed })}</p>`}
        ${typed || set === 'emoji' ? nothing : html`<p class="to-hint">${t('icons-search-by-name-or-by', { n: iconCount().toLocaleString(document.documentElement.lang || undefined) })}</p>`}
        ${opts.none ? html`<div class="to-row"><button type="button" class="to-btn" @click=${() => pick('')}>${icon(UI.close, 16)}<span>${t('icons-no-icon')}</span></button></div>` : nothing}`;
    };
    const draw = () => {
      dialog.body = body();
    };
    draw();
    dialog.addEventListener('to-close', () => {
      dialog.remove();
      done(picked);
    });
    document.body.append(dialog);
    void dialog.show().then(() => dialog.querySelector<HTMLInputElement>('.to-icons-search')?.focus());
  });
}
