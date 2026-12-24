/**
 * The registry: every app's definition, in the home page's order. Definitions have no DOM and load their templates
 * and editors separately, so the builds and the API read this (vite.config.ts, vite.api.config.ts).
 *
 * A page adds an app built outside the suite with `registerApp` (docs/library.md, An app built outside). `appOf`
 * finds it, so `mount` and embedded documents work. `apps()` lists only the suite's.
 */
import { lookup, type AppDef, type Doc, type Handoff } from './app.ts';
import { siteOf } from './route.ts';
import write from '../../apps/write/def.ts';
import sheet from '../../apps/sheet/def.ts';
import draw from '../../apps/draw/def.ts';
import outline from '../../apps/outline/def.ts';
import deck from '../../apps/deck/def.ts';
import cal from '../../apps/cal/def.ts';
import diagram from '../../apps/diagram/def.ts';
import anim from '../../apps/anim/def.ts';
import trip from '../../apps/trip/def.ts';
import calc from '../../apps/calc/def.ts';
import { QR_LANG, qrPicture } from '../draw/qr-picture.ts';
import { IMAGE_LANG, imagePicture } from '../draw/image-picture.ts';
import { LOCKED_LANG, lockedDoc } from '../share/locked.ts';

const SUITE: AppDef[] = [write, outline, deck, sheet, calc, draw, diagram, anim, cal, trip];
/** The suite's apps, then any registered from outside. */
const ALL: AppDef[] = [...SUITE];

export const apps = (): AppDef[] => SUITE;
export const appOf = (id: string): AppDef | undefined => ALL.find((a) => a.id === id);
/** A document converted for a hand-off, then changed to the kind it asks for (`AppDef.takes`). */
export const handOff = (h: Handoff, doc: Doc): Doc => ((d, to) => (h.as && to?.takes ? to.takes(d, h.as) : d))(h.convert(doc), appOf(h.to));
// A QR code, a host-kept picture and a locked document are not apps, but a document can hold them and draw them the
// same way.
lookup.appOf = (id) => appOf(id) ?? (id === QR_LANG ? qrPicture : id === IMAGE_LANG ? imagePicture : id === LOCKED_LANG ? lockedDoc : undefined);

/**
 * Whether two definitions are the same app: the same object, or, for a module loaded twice, the same fields with
 * equal values and the same code for functions and getters.
 */
function sameDef(a: object, b: object): boolean {
  if (a === b) return true;
  const [da, db] = [Object.getOwnPropertyDescriptors(a), Object.getOwnPropertyDescriptors(b)];
  const keys = Object.keys(da);
  if (keys.length !== Object.keys(db).length) return false;
  const same = (x: unknown, y: unknown) =>
    x === y || (typeof x === 'function' && typeof y === 'function' ? String(x) === String(y) : typeof x !== 'function' && typeof y !== 'function' && JSON.stringify(x) === JSON.stringify(y));
  return keys.every((k) => k in db && same(da[k].value, db[k].value) && same(da[k].get, db[k].get));
}

/**
 * Registers an app built outside the suite. Throws when its id is taken, by an app or by one of the three above,
 * unless it is the same definition again (sameDef), which does nothing.
 */
export function registerApp(def: AppDef): void {
  if (!def || typeof def.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(def.id) || typeof def.editor !== 'function' || typeof def.view !== 'function' || typeof def.blank !== 'function')
    throw new TypeError('an app is a definition (defineApp): an id of lower-case letters, digits and dashes, an editor, a view and a blank document');
  const known = lookup.appOf(def.id);
  if (known && sameDef(known, def)) return;
  if (known) throw new Error(`an app "${def.id}" is registered already`);
  ALL.push(def);
}

/** The site's address, from any page of it (route.ts siteOf). */
export const siteRoot = (): string => siteOf(location.href, (id) => !!appOf(id));
