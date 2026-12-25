// Measures rows with an icon before their text (in the drawer and the home page's list of apps). When the text wraps,
// the icon should stay beside its first line.

/**
 * For each such row under `root`: its text, whether it wraps, whether it is below the icon (a word too wide for the
 * space goes under it), and whether the icon's middle is within a quarter of a line of the first line's. A row is right
 * if its text is below the icon or the icon is at the first line.
 */
export function firstLines(root: Element) {
  return [...root.querySelectorAll<SVGElement>('.to-icon:first-child')].flatMap((icon) => {
    const words = icon.nextElementSibling;
    if (!(words instanceof HTMLElement) || words.tagName !== 'SPAN' || !words.offsetParent) return [];
    const style = getComputedStyle(words);
    const lh = parseFloat(style.lineHeight);
    const box = words.getBoundingClientRect();
    const top = box.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth);
    const height = box.bottom - parseFloat(style.paddingBottom) - parseFloat(style.borderBottomWidth) - top;
    const i = icon.getBoundingClientRect();
    const mid = (i.top + i.bottom) / 2;
    return [{ words: words.textContent!.trim(), under: box.top >= i.bottom, wraps: height > lh * 1.5, beside: Math.abs(mid - (top + lh / 2)) < lh / 4, off: Math.round(mid - (top + lh / 2)) }];
  });
}
