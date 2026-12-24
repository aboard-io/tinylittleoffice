/**
 * Every host the site can reach: what each request is for, when it happens, what it carries and what stops it. A
 * module that makes a request takes its host from here (`origin`); a host named anywhere else in src/ fails
 * test/network.test.ts. scripts/headers.ts writes the Content-Security-Policy's connect-src and img-src from `csp`,
 * and scripts/network-doc.ts writes docs/network.md and public/network.html from the whole list.
 *
 * A host is a name, "*.name" for every host under it, or "*" for any https address, where the person names the place
 * (their Mastodon server). No DOM.
 */

/** When the request is made: after a tap, while something is on the screen, or when sharing. */
export type When = 'after a tap' | 'while shown' | 'on share';
/** The CSP directive that allows the host (connect-src, img-src). Absent when no page requests it (it opens in a new tab). */
export type Directive = 'connect' | 'img';

export interface Reach {
  host: string;
  /** What the request is for. */
  what: string;
  when: When;
  /** What the request holds. */
  carries: string;
  /** What the person can do to prevent it. */
  stops: string;
  /** The module that makes the request. */
  by: string;
  csp?: readonly Directive[];
}

const compose = (host: string, what: string): Reach => ({
  host,
  what,
  when: 'on share',
  carries: 'The document’s title and its link, which is the whole document (it is in the link)',
  stops: 'Not choosing that service in Share; it opens in a new tab, which you then post from or close',
  by: 'kit/share/share.ts',
});

export const NETWORK = {
  site: {
    host: 'tinylittleoffice.com',
    what: 'The site’s own files: the page, the app file (every app, the English words, the icons, the emoji and the math), its stylesheet, an app’s templates when its list opens, a language when a page is in it, and the type (IBM Plex, a face when a page’s words need it), each fetched once and kept a year',
    when: 'while shown',
    carries: 'Which file; never the document, which is after the "#" and stays in the browser',
    stops: 'Nothing to stop but not opening the site: these files are the app itself',
    by: 'the whole site',
  },
  worker: {
    host: 'tinylittleoffice.com',
    what: 'The service worker, /sw.js, with Save in browser on: it keeps the pages, the app file, its stylesheet, the Latin faces and each file a page fetches after, so the site opens offline',
    when: 'after a tap',
    carries: 'Which file, as the pages ask; never the document, which is after the "#" and never reaches the worker, and never a shared link’s "/c/<id>" page with its card',
    stops: 'Save in browser, turned off: the worker is unregistered and everything it kept is deleted; while it is off there is none',
    by: 'kit/share/offline.ts, sw.ts',
  },
  card: {
    host: 'tinylittleoffice.com',
    what: 'A preview card, at the site’s own /card: posted when you share with a network (Bluesky, Mastodon, X, LinkedIn or the share sheet) with “Show a preview of the first page” on; fetched later by that network',
    when: 'on share',
    carries: 'A picture of the first page, the title and the first words, kept readable for a month so the network can fetch them; never the document, never its link',
    stops: 'The switch “Show a preview of the first page” in Share, turned off; Edit link, Present link and Email never make one, nor does a document with a password',
    by: 'kit/share/card.ts',
  },
  openfreemap: {
    host: 'tiles.openfreemap.org',
    what: 'A trip’s map, in the Trip Planner and drawn anywhere else (a slide, a page, an item, a card, an export): its style, its vector tiles, its sprites and its fonts, from OpenFreeMap (made for this; no key, no limit), drawn here by MapLibre, which is fetched with the first map and is never part of the app file; a map drawn as a picture is drawn once a visit',
    when: 'while shown',
    carries: 'Which squares of the map are on the screen or in the picture, and no referrer (the site sends none, and OpenFreeMap asks for none); nothing of the document',
    stops: 'Map, in the Trip Planner’s bar, turned off: no map then asks for them, anywhere a trip is drawn; the home page’s pictures of the templates never do',
    by: 'apps/trip/maplibre.ts, apps/trip/editor.ts, apps/trip/picture.ts, kit/draw/maps.ts',
    csp: ['connect'],
  },
  placeSearch: {
    host: 'nominatim.openstreetmap.org',
    what: 'Place search in the Trip Planner',
    when: 'after a tap',
    carries: 'The words searched for, and the site’s name as the referrer (the origin alone, as Nominatim’s usage policy asks of an application; never the page’s path or anything of the document)',
    stops: 'Not searching: typing a stop’s place by hand asks no one',
    by: 'apps/trip/editor.ts',
    csp: ['connect'],
  },
  osm: {
    host: 'www.openstreetmap.org',
    what: 'The credit to OpenStreetMap under the Trip Planner’s map (with OpenMapTiles’ and OpenFreeMap’s) and in the corner of a trip’s map drawn on its tiles, a link',
    when: 'after a tap',
    carries: 'Nothing of the document: it opens OpenStreetMap’s copyright page in a new tab',
    stops: 'Not following the link',
    by: 'apps/trip/editor.ts, apps/trip/view.ts',
  },
  tinier: {
    host: 'tinier.tinylittleoffice.com',
    what: 'Short links: made or opened',
    when: 'after a tap',
    carries: 'The long link encrypted here, which the service cannot read, and how long to keep it',
    stops: 'Not making a short link: the long link needs no one',
    by: 'kit/share/short.ts',
    csp: ['connect'],
  },
  source: {
    host: 'github.com',
    what: 'The site’s source: the repository, “GitHub” at the home page’s foot; the commit this copy was built from, in About; links',
    when: 'after a tap',
    carries: 'Which page of the source; it opens in a new tab, and nothing of the document goes with it',
    stops: 'Not following the link: the commit’s name comes from the site’s own /version.json',
    by: 'kit/ui/home.ts, kit/ui/drawer.ts, kit/core/version.ts',
  },
  maker: {
    host: 'aboard.com',
    what: 'Aboard, who made the site, named at the home page’s foot and in About, a link',
    when: 'after a tap',
    carries: 'That the visit came from Tiny Little Office (utm_source=tlo in the address); it opens in a new tab, and nothing of the document goes with it',
    stops: 'Not following the link',
    by: 'kit/ui/home.ts, kit/ui/drawer.ts',
  },
  pandoc: {
    host: 'pandoc.org',
    what: 'pandoc’s converter, offered when a file from another program (.docx, .odt, .epub…) is dropped here, which this site does not read; it turns the file into Markdown in your browser, and the Markdown opens here',
    when: 'after a tap',
    carries: 'Nothing: it opens in a new tab, and the file goes into it only if you choose it there',
    stops: 'Not following the link',
    by: 'kit/file/open.ts',
  },
  bskyShare: compose('bsky.app', 'Bluesky’s compose box'),
  xShare: compose('x.com', 'X’s compose box'),
  linkedin: compose('www.linkedin.com', 'LinkedIn’s share box'),
  mastodon: compose('*', 'A Mastodon server’s compose box: the one you name'),
} as const satisfies Record<string, Reach>;

export type Place = keyof typeof NETWORK;

/** Every entry, in order. */
export const reaches = (): Reach[] => Object.values(NETWORK);

/** An entry's https origin, with no trailing slash. */
export const origin = (place: Place): string => `https://${NETWORK[place].host}`;

/** The maker's address as the site links it, with a tag that says the visit came from here. */
export const MAKER = `${origin('maker')}/?utm_source=tlo`;

/** Whether `pattern` covers `host`: the same name, or a host under a "*." name. "*" matches nothing here. */
export function hostMatches(pattern: string, host: string): boolean {
  host = host.toLowerCase();
  if (pattern === '*') return false;
  if (pattern.startsWith('*.')) return host.endsWith(pattern.slice(1));
  return host === pattern;
}

/** Whether any entry covers a host. */
export function listed(host: string): boolean {
  return reaches().some((r) => hostMatches(r.host, host));
}
