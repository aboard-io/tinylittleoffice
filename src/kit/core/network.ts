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
  carries: 'The document’s title and its link, which holds the whole document',
  stops: 'Not choosing that service in Share. It opens in a new tab, and nothing is posted until you post it there',
  by: 'kit/share/share.ts',
});

export const NETWORK = {
  site: {
    host: 'tinylittleoffice.com',
    what: 'The site’s own files: the page, the app file and its stylesheet, an app’s templates when its list opens, a language when it is chosen, and the fonts a page’s words need',
    when: 'while shown',
    carries: 'Which file. Never the document, which is after the "#" and stays in the browser',
    stops: 'Not opening the site: these files are the app',
    by: 'the whole site',
  },
  worker: {
    host: 'tinylittleoffice.com',
    what: 'The service worker, /sw.js, while Save in browser is on. It keeps the site’s own files on the device, so the site opens offline',
    when: 'after a tap',
    carries: 'Which file. Never the document, which is after the "#"',
    stops: 'Turning Save in browser off, which removes the worker and deletes what it kept. It is off by default',
    by: 'kit/share/offline.ts, sw.ts',
  },
  card: {
    host: 'tinylittleoffice.com',
    what: 'A preview card, sent to the site’s own /card when you share to Bluesky, Mastodon, X, LinkedIn or the share sheet with “Show a preview of the first page” on. The network fetches it later',
    when: 'on share',
    carries: 'A picture of the first page, the title, the first words and the app’s name. Anyone with the card’s id can read them for a month. Never the document or its link',
    stops: 'Turning off “Show a preview of the first page” in Share. It is on by default. Edit link, Present link, Email and a document with a password never send one',
    by: 'kit/share/card.ts',
  },
  openfreemap: {
    host: 'tiles.openfreemap.org',
    what: 'A trip’s map, in the Trip Planner and wherever a trip is drawn (a slide, a page, a card, an export): OpenFreeMap’s style, vector tiles, sprites and fonts',
    when: 'while shown',
    carries: 'Which squares of the map are shown, so roughly where the trip goes. No referrer, and nothing else of the document',
    stops: 'Turning off Map in the Trip Planner’s bar, which turns it off everywhere. It is on by default. The home page’s pictures of the templates never ask',
    by: 'apps/trip/maplibre.ts, apps/trip/editor.ts, apps/trip/picture.ts, kit/draw/maps.ts',
    csp: ['connect'],
  },
  placeSearch: {
    host: 'nominatim.openstreetmap.org',
    what: 'Place search in the Trip Planner',
    when: 'after a tap',
    carries: 'The words searched for, and the site’s origin as the referrer, which Nominatim’s usage policy asks for. Not the page’s path, and nothing else of the document',
    stops: 'Not searching. Typing a stop’s place by hand sends nothing',
    by: 'apps/trip/editor.ts',
    csp: ['connect'],
  },
  osm: {
    host: 'www.openstreetmap.org',
    what: 'The credit to OpenStreetMap on a trip’s map, a link',
    when: 'after a tap',
    carries: 'Nothing of the document. It opens OpenStreetMap’s copyright page in a new tab',
    stops: 'Not following the link',
    by: 'apps/trip/editor.ts, apps/trip/view.ts',
  },
  tinier: {
    host: 'tinier.tinylittleoffice.com',
    what: 'Short links: made or opened',
    when: 'after a tap',
    carries: 'The long link, encrypted in the browser so the service cannot read it, and how long to keep it',
    stops: 'Not making or opening a short link. A long link needs no service',
    by: 'kit/share/short.ts',
    csp: ['connect'],
  },
  source: {
    host: 'github.com',
    what: 'Links to the site’s source: “GitHub” at the foot of the home page, and the commit this copy was built from, in About',
    when: 'after a tap',
    carries: 'Which page of the source. It opens in a new tab, with nothing of the document',
    stops: 'Not following the link. The commit’s name comes from the site’s own /version.json',
    by: 'kit/ui/home.ts, kit/ui/drawer.ts, kit/core/version.ts',
  },
  maker: {
    host: 'aboard.com',
    what: 'A link to Aboard, who made the site, at the foot of the home page and in About',
    when: 'after a tap',
    carries: 'That the visit came from Tiny Little Office (utm_source=tlo in the address). It opens in a new tab, with nothing of the document',
    stops: 'Not following the link',
    by: 'kit/ui/home.ts, kit/ui/drawer.ts',
  },
  pandoc: {
    host: 'pandoc.org',
    what: 'A link to pandoc’s converter, offered when a file this site does not read (.docx, .odt, .epub…) is dropped here. It turns the file into Markdown, which opens here',
    when: 'after a tap',
    carries: 'Nothing. It opens in a new tab, and gets the file only if you choose it there',
    stops: 'Not following the link',
    by: 'kit/file/open.ts',
  },
  bskyShare: compose('bsky.app', 'Bluesky’s compose box'),
  xShare: compose('x.com', 'X’s compose box'),
  linkedin: compose('www.linkedin.com', 'LinkedIn’s share box'),
  mastodon: compose('*', 'The compose box of the Mastodon server you name'),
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
