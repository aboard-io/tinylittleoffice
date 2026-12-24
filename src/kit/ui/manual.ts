/**
 * The manual behind "What is this?" in the drawer: a deck that introduces the suite and each app. It is manual.tlo in
 * this folder, built into the app and opened as a link.
 */
import raw from './manual.tlo?raw';
import { encodeDoc } from '../core/codec.ts';
import { appInHead } from '../core/plain.ts';
import { routeHash } from '../core/route.ts';

let hash = '';

/** The address that opens the manual: the Presentation Builder's route with the deck as its payload. */
export function manualHash(): string {
  if (!hash) {
    const [app, text] = appInHead(raw);
    hash = routeHash(app || 'deck', encodeDoc(text));
  }
  return hash;
}
