/**
 * Tiny Little Office for programs and agents. The site serves it at /api.js, the npm package as `tinylittleoffice`, and
 * the command line uses it (packages/doc/README.md, In code). It uses no DOM.
 *
 * The apps' definitions, the lint and the examples are imported when first asked for, which is why `apps`, `templates`
 * and others are async. budgets.json limits the size of /api.js.
 */
import { parse as parseText, plainText, textMarkdown, textOf, write as writeDoc, withHead, type Doc } from './doc/index.ts';
import { docJson, jsonDoc } from './doc/json.ts';
import { decodeDoc, encodeDoc, packDoc, URL_LIMIT } from './kit/core/codec.ts';
import { newLocker, seal } from './kit/share/crypt.ts';
import { generatePassword } from './kit/share/passwords.ts';
import { isLang, LINK_VERSION, parseHash, routeHash } from './kit/core/route.ts';
import { appInHead, plainLink, readPlain, tloText } from './kit/core/plain.ts';
import { diff, tally, type Change } from './kit/text/diff.ts';
import { origin } from './kit/core/network.ts';

export type { Change, Doc };
export { diff, URL_LIMIT };

/**
 * The copy of the site that links open on, when a caller names none: TINYOFFICE_SITE in the environment, or ''. There is no
 * other default, because this version's links do not open on tinylittleoffice.com, which runs version 1.
 */
const siteSet = (): string => (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.TINYOFFICE_SITE ?? '';

/** A document's text as a link's payload. */
export const encode = (text: string): string => encodeDoc(text);
/** A payload's text; '' for one that cannot be read. */
export const decode = (payload: string): string => decodeDoc(payload);
/** TLO text as the kernel's document: `{ head, blocks }` (docs/kernel.md). */
export const parse = (text: string): Doc => parseText(text);
/** The kernel's document as canonical TLO text. */
export const write = (doc: Doc): string => writeDoc(doc);
/**
 * TLO text as the document in JSON, to the schema in packages/doc/schema/tlo.schema.json. The keys are in the order the
 * types name them.
 */
export const toJson = (text: string): string => docJson(parseText(text));
/** A document in JSON as canonical TLO text. Throws if it does not fit the schema, with the path of the fault. */
export const fromJson = (json: string): string => writeDoc(jsonDoc(json));

export interface LinkOptions {
  /** The document's name (into its head). */
  title?: string;
  /** Who made it: a person's or an agent's name. It is a claim, and is shown as one. */
  by?: string;
  /** A view: a file to download on arrival ('pdf', 'docx', 'csv', …), or 'embed'. */
  view?: string;
  /** Open as pages to read (a Present link), not in the editor. */
  display?: boolean;
  /** A deck's show link: open presenting. */
  show?: boolean;
  /** The language the link opens in, as src/i18n names it ('ht', 'pt-br'); the reader's browser's when absent. */
  lang?: string;
  /** The address of the copy of the site it opens on, 'https://office.example.org/'. Without it, TINYOFFICE_SITE's. */
  site?: string;
  /** Refused, so that nobody uses a weak one. `seal: true` makes a password. */
  password?: never;
}

/** Encrypts the document under a new password, which is returned with the link. */
export interface SealOptions extends LinkOptions {
  seal: true;
}

/** A sealed link and its password. Send the two by different ways. */
export interface Sealed {
  url: string;
  password: string;
}

/** The error for a caller that gives a password. */
export const PASSWORD_REFUSED = 'The app makes the password; ask for one with seal.';

const APP = /^[a-z][a-z0-9-]*$/;

/**
 * The link for a document in an app: "<site><app>/#/b2/<app>/<payload>". With no site it starts at the app's name, for the
 * caller to put an address before it; `read` takes it either way. With `seal: true` the document is encrypted
 * and the result is a promise of the link and its password (kit/share/crypt.ts).
 */
export function link(app: string, text: string, opts: SealOptions): Promise<Sealed>;
export function link(app: string, text: string, opts?: LinkOptions): string;
export function link(app: string, text: string, opts: LinkOptions & { seal?: boolean } = {}): string | Promise<Sealed> {
  if ((opts as { password?: unknown }).password !== undefined) throw new Error(PASSWORD_REFUSED);
  if (!APP.test(app)) throw new Error(`Not an app id: "${app}"`);
  const head: Record<string, string> = {};
  if (opts.title) head.title = opts.title.replace(/\s+/g, ' ').trim();
  if (opts.by) head.by = opts.by.replace(/\s+/g, ' ').trim();
  const doc = Object.keys(head).length ? withHead(text, head) : text;
  if (opts.lang && !isLang(opts.lang)) throw new Error(`Not a language code: "${opts.lang}" (as src/i18n names them: ht, pt-br, zh-hant)`);
  const site = (opts.site ?? siteSet()).replace(/([^/])$/, '$1/');
  const at = (payload: string) => {
    const hash = routeHash(app, payload, opts.view ?? '', !!opts.display, null, opts.lang || null);
    return `${site}${app}/${hash}${opts.show ? (hash.includes('?') ? '&show' : '?show') : ''}`;
  };
  if (!opts.seal) return at(encodeDoc(doc));
  return (async () => {
    const password = generatePassword();
    const { flag, bytes } = packDoc(doc);
    return { url: at(await seal(await newLocker(password), flag, bytes)), password };
  })();
}

/**
 * A link a person can read and write by hand, "<site><app>/#title=…&doc=…". It is longer than `link`'s. Every version of the
 * site reads it, so with no site it opens on tinylittleoffice.com.
 */
export const plain = (app: string, text: string, opts: Pick<LinkOptions, 'title' | 'by' | 'view' | 'site'> = {}): string => plainLink(opts.site || siteSet() || `${origin('site')}/`, app, text, opts);

export interface Read {
  app: string;
  /** '' for the editor, a file's extension, or 'embed'. */
  view: string;
  /** The document's TLO text. */
  text: string;
  /** The same document as JSON (toJson). */
  json: string;
  /** The title in the head, or ''. */
  title: string;
  /** Who the head says made it, or ''. */
  by: string;
  display: boolean;
  /** The language the link opens in, when it names one. */
  lang?: string;
}

/** Reads a link from `link` or `plain`, or only its fragment. Throws if it is not one. */
export function read(url: string): Read {
  const at = url.indexOf('#');
  const hash = at < 0 ? '#' + url : url.slice(at);
  const route = parseHash(hash);
  // This codec could read a newer format as some other document.
  if (route.app && route.version > LINK_VERSION) throw new Error(`The link was made by a newer Tiny Little Office (version ${route.version}); open it on the site`);
  if (route.sealed) throw new Error('The document is sealed under a password: open the link on the site, which asks for it');
  let app = route.app ?? '';
  let text = '';
  let view = route.view;
  if (route.app) {
    text = decodeDoc(route.payload);
    if (route.payload && !text) throw new Error('The link holds something that cannot be read (cut short when it was copied?)');
  } else {
    const page = /\/([a-z][a-z0-9-]*)\/(?:index\.html)?#/.exec(url)?.[1] ?? '';
    const p = readPlain(hash, page, (id) => APP.test(id));
    if (!p) throw new Error('Not a Tiny Little Office link');
    ({ app, view } = p);
    text = p.title ? withHead(p.text, { title: p.title }) : p.text;
  }
  const doc = parseText(text);
  const head = doc.head;
  return { app, view, text, json: docJson(doc), title: head.title ?? '', by: head.by ?? '', display: route.display, ...(route.lang ? { lang: route.lang } : {}) };
}

/**
 * What a document says, in Markdown: the text a screen reader reads in its Present link (src/doc/text.ts). The title
 * comes first if the document's head names one and the first heading does not already say it.
 */
export async function markdown(app: string, text: string): Promise<string> {
  const [{ appOf }, { textLayer }] = await Promise.all([import('./kit/core/apps.ts'), import('./kit/text/text-layer.ts')]);
  const def = appOf(app);
  const nodes = def ? textLayer(def, text) : textOf(parseText(text));
  const title = (parseText(text).head.title ?? '').trim();
  const first = nodes[0];
  const said = first?.k === 'h' && first.level === 1 && plainText(first.runs).trim() === title;
  return textMarkdown(title && !said ? [{ k: 'h', level: 1, runs: [{ t: title }] }, ...nodes] : nodes);
}
/** What a link's document says, in Markdown. */
export async function text(url: string): Promise<string> {
  const r = read(url);
  return markdown(r.app, r.text);
}

/** A document as a .tlo file's text, with its app in its head. `fromTlo` reads one. */
export const tlo = (app: string, text: string): string => tloText(app, text);
export function fromTlo(file: string): { app: string; text: string } {
  const [app, text] = appInHead(file.replace(/\r\n?/g, '\n'));
  return { app, text };
}

/** What the second document changed in the first, block by block. */
export function compare(a: string, b: string): { same: boolean; removed: number; added: number; changes: Change[] } {
  const [ra, rb] = [read(a), read(b)];
  const changes = diff(ra.text, rb.text);
  return { same: ra.app === rb.app && changes.every((c) => c.kind === ' '), ...tally(changes), changes };
}

export type { Finding, Measure } from './lint.ts';

/**
 * What a reader would see wrong in a document: a label too long for its box, a cut headline, a connection to a
 * missing thing, a link too long to paste (src/lint.ts). Embedded documents are checked too. [] means it is clean.
 */
export async function lint(app: string, text: string, opts: LinkOptions = {}): Promise<import('./lint.ts').Finding[]> {
  // The lint needs every icon's name to report a `:name:` that is none of them.
  const [m] = await Promise.all([import('./lint.ts'), import('./kit/draw/icons.ts').then((i) => i.loadIcons())]);
  return m.lint(app, text, link(app, text, opts));
}

/** The sizes the layouts chose, slide by slide or label by label, what was cut, and whether the link fits in a short link (`short: { fits, over }`). */
export async function measure(app: string, text: string, opts: LinkOptions = {}): Promise<import('./lint.ts').Measure> {
  return (await import('./lint.ts')).measure(app, text, link(app, text, opts));
}

/** Every app. `noun` is what one of its documents is called. */
export async function apps(): Promise<{ id: string; name: string; noun: string; group: string; blurb: string }[]> {
  const { apps: all } = await import('./kit/core/apps.ts');
  return all().map((a) => ({ id: a.id, name: a.name, noun: a.noun, group: a.group, blurb: a.blurb }));
}

/** An app's templates, with each one's document. */
export async function templates(app: string): Promise<{ id: string; name: string; blurb: string; text: string }[]> {
  const { appOf } = await import('./kit/core/apps.ts');
  const def = appOf(app);
  if (!def) throw new Error(`No app "${app}"`);
  return (await def.templates()).map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, text: t.doc }));
}

/** The extensions `file` can be asked for. */
export async function formats(app: string): Promise<string[]> {
  const { appOf } = await import('./kit/core/apps.ts');
  return ['md', 'tlo', 'json', ...(appOf(app)?.exports ?? []).map((x) => x.ext).filter((x) => x !== 'md')];
}

/**
 * A document as a file: 'md', 'tlo' and 'json' for every app, and the app's own formats. Throws for a format the app
 * does not have, or one that needs a browser.
 *
 * On a server, `image` gives a kept picture's data: URL by its reference (doc/image.ts), for a .docx or an .rtf.
 * `raster` draws SVG as a PNG, for the pictures in a .pptx.
 */
export async function file(
  app: string,
  text: string,
  ext: string,
  ctx: { title?: string; link?: string; image?: (ref: string) => string | null; raster?: (svg: string, w: number, h: number, paper: string | null) => Promise<Uint8Array | null> } = {},
): Promise<Uint8Array | string> {
  const [{ appOf }, { formatOf }] = await Promise.all([import('./kit/core/apps.ts'), import('./kit/file/exports.ts')]);
  const def = appOf(app);
  if (!def) throw new Error(`No app "${app}"`);
  // A format that needs a browser's encoder, such as WebM, throws its own error saying where it is made.
  const format = (await formats(app)).includes(ext) ? (formatOf(def, ext) ?? def.exports?.find((x) => x.ext === ext)) : undefined;
  if (format)
    return format.build(text, {
      def,
      title: ctx.title ?? def.title(text),
      // With no site there is no address to print in the file.
      link: ctx.link ?? (siteSet() && link(app, text)),
      ...(ctx.image ? { image: ctx.image } : {}),
      ...(ctx.raster ? { raster: ctx.raster } : {}),
    });
  throw new Error(`${def.name} makes no .${ext} without a browser: ${(await formats(app)).join(', ')}`);
}

/** Something an app can hold: a heading, a money column, a title slide. */
export interface Shape {
  id: string;
  name: string;
  for: string;
}
/** The smallest document that shows a shape. `link` is a plain link. */
export interface Example extends Shape {
  /** The template it was cut from: "template budget". */
  from: string;
  text: string;
  link: string;
  json: Doc;
  lint: import('./lint.ts').Finding[];
  measure: import('./lint.ts').Measure;
}
type Kept = Omit<Example, 'lint' | 'measure'>;

/** An app's examples, from packages/doc/examples/<app>.json, which scripts/make-skill.ts writes. */
async function kept(app: string): Promise<Kept[]> {
  if (!APP.test(app)) throw new Error(`Not an app id: "${app}"`);
  try {
    return ((await import(`../packages/doc/examples/${app}.json`, { with: { type: 'json' } })) as { default: { shapes: Kept[] } }).default.shapes;
  } catch {
    throw new Error(`No app "${app}"`);
  }
}

/** The shapes an app reads, to ask `example` for. */
export async function shapes(app: string): Promise<Shape[]> {
  return (await kept(app)).map(({ id, name, for: f }) => ({ id, name, for: f }));
}

/** A shape's example, or every shape's if none is named. Throws for a shape the app does not have. */
export async function example(app: string, shape?: string): Promise<Example[]> {
  const all = await kept(app);
  const some = shape ? all.filter((x) => x.id === shape) : all;
  if (!some.length) throw new Error(`${app} has no shape "${shape}"; its shapes: ${all.map((x) => x.id).join(', ')}`);
  return Promise.all(some.map(async (x) => ({ ...x, lint: await lint(app, x.text), measure: await measure(app, x.text) })));
}

/** Checks a draft in one call: the lint, the measures and the JSON. */
export async function tryDraft(app: string, text: string): Promise<{ lint: import('./lint.ts').Finding[]; measure: import('./lint.ts').Measure; json: Doc }> {
  return { lint: await lint(app, text), measure: await measure(app, text), json: parseText(text) };
}

export type { DocStore, Stored } from './doc-commands.ts';
export type { Tool, ToolResult } from './mcp.ts';

/** An assistant's tools over a host's own documents, from `documentTools`. */
export interface DocumentTools {
  /** The tools, for a model provider: a name, a description and the JSON Schema of the input. */
  tools: import('./mcp.ts').Tool[];
  /** Runs a call the model asked for. A call that does not fit is refused in the result, for the model to put right. */
  call(name: string, input: unknown): Promise<import('./mcp.ts').ToolResult>;
  /** Answers one message of the Model Context Protocol, as JSON text. Undefined when there is nothing to answer. */
  mcp(message: string): Promise<string | undefined>;
}

/**
 * Tools that let an assistant list, read, make, edit, check and export the documents in a host's store
 * (docs/library.md, "An assistant for your documents"). The store answers for one person, so make one for each request.
 * `about` names your system to a client of the Model Context Protocol.
 */
export async function documentTools(store: import('./doc-commands.ts').DocStore, about: { name?: string; title?: string; version?: string } = {}): Promise<DocumentTools> {
  const [{ storeCommands }, { ABOUT_STORE, session, toolkit }] = await Promise.all([import('./doc-commands.ts'), import('./mcp.ts')]);
  const kit = toolkit(storeCommands(store), 'assistant');
  const { answer } = session(kit, { name: 'documents', title: 'Documents', version: '1', ...about, instructions: ABOUT_STORE });
  return { tools: kit.tools, call: kit.call, mcp: answer };
}
