/** Opens a document in its app: in a new tab, or with `here` in this one. The shell seals what comes from a locked document. */
import { encodeDoc } from './codec.ts';
import { go, routeHash } from './route.ts';
import { placedLink } from '../share/locked.ts';

export const opener = {
  open(lang: string, body: string, here = false): void {
    if (here) go(routeHash(lang, encodeDoc(body)));
    else window.open(placedLink(lang, body, encodeDoc, location.origin + location.pathname), '_blank', 'noopener');
  },
};
