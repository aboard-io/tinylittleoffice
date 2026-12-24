/**
 * The contract between an app and the kit: a definition (AppDef) and an editor element, in src/apps/<id>/. The home
 * page, routes, templates, downloads and pictures are built from the definitions. A definition touches no DOM, so the
 * build and the tests can read it under node. The editor is a lazy import, left out of the API's build
 * (vite.api.config.ts).
 *
 * A document passes through the kit as its TLO text, and an app parses it with src/doc (docs/kernel.md).
 */
import type { IconNode } from 'lucide';
import type { Command } from './commands.ts';
import type { TextNode } from '../../doc/index.ts';

/** A document as TLO text. */
export type Doc = string;

/** One drawn page of a document. `svg` is the content of the <svg> element (viewBox 0 0 w h). */
export interface Page {
  w: number;
  h: number;
  svg: string;
  /** What the page shows, in words. */
  alt?: string;
}

export interface ViewOpts {
  /** Drawn inside another document or as a thumbnail: show the gist. A view that places another document passes it with its `still`. */
  small?: boolean;
  /**
   * Drawn where nothing can move: print, a PDF, a PNG. When absent the page may move, as in a browser. A view that
   * places another document passes its `still` through. Read it with isStill(), which also counts `thumb`.
   */
  still?: boolean;
  /**
   * Drawn as a thumbnail (a template, a kept document's preview), with `small`: a wide document shows what can be
   * read at that size on a landscape page. Not passed to a slide, a print or a file.
   */
  thumb?: boolean;
  /** Presented a step at a time: draw the first `upTo` of the document's `steps`. The rest keep their places. */
  upTo?: number;
  /**
   * Drawn still at this frame of its motion, for a film of a slide that holds an animation (deck/view.ts deckFrames).
   * A document that does not move ignores it.
   */
  frame?: number;
  /** Drawn in an editor: a locked document opened this visit is drawn open (kit/share/locked.ts). Not passed to a page, a print or a file. */
  open?: boolean;
  /**
   * Drawn as a shared link's preview picture (kit/share/card.ts), with `still`: the page that says most about the
   * document, where that is not its first (a sheet's chart instead of its table).
   */
  card?: boolean;
}

/** Whether a page is drawn where nothing can move: `still` or `thumb`. */
export const isStill = (opts?: ViewOpts): boolean => !!(opts?.still || opts?.thumb);

/** A starting document. The home page shows Blank first (unless `blankInTemplates`), then these, each drawn small. */
export interface Template {
  id: string;
  name: string;
  blurb: string;
  doc: Doc;
}

/** What a format needs to build a file without the shell: the app, the document's name and its link. */
export interface ExportContext {
  def: AppDef;
  /** The document's name, or '' for none; a format then names the file from the document or the app. */
  title: string;
  /** The link to the document, for a file that points back to it. */
  link: string;
  /**
   * A host-kept picture's bytes by its reference (doc/image.ts), as an address or a data: URL, or null. Absent, the
   * host's `images` is used (kit/draw/image-picture.ts imageHref).
   */
  image?: (ref: string) => string | null;
  /**
   * Draws SVG markup as a PNG of w by h over `paper` (a color, or null). For a file built where there is no browser,
   * such as a server's .pptx; without it the file has no such pictures.
   */
  raster?: (svg: string, w: number, h: number, paper: string | null) => Promise<Uint8Array | null>;
}

/**
 * A file a document can become. The kit's formats are in kit/file/exports.ts. An app's own replaces a kit format with
 * the same `ext` (formatsOf there lists them all).
 */
export interface Export {
  ext: string;
  mime: string;
  label: () => string;
  /**
   * How a browser shows the file: as itself (a PDF, a picture, a web page), as plain text (Markdown, CSV), or not at
   * all (a .docx). Decides View in the Download table.
   */
  shows: 'own' | 'text' | null;
  /** Drawn still (ViewOpts.still): a PDF, a PNG. */
  still?: boolean;
  /**
   * Whether this browser can make the file (a video needs an encoder). Asked once a session (kit/file/exports.ts
   * formatsReady); a format that cannot be made is not listed. Absent: always.
   */
  available?: () => Promise<boolean>;
  /** The file's bytes or text. Returns a promise where the browser must draw something. */
  build(doc: Doc, ctx: ExportContext): Uint8Array | string | Promise<Uint8Array | string>;
}

/** Opens this document in another app, converted if needed ("Animate this drawing"). Listed under Download only when the other app is in the registry. */
export interface Handoff {
  /** The other app's id. */
  to: string;
  label: () => string;
  /** This document as the other app reads it, often unchanged. */
  convert(doc: Doc): Doc;
  /** A kind the other app then changes it to with its `takes`: the Diagram Maker's swimlanes from a tree. */
  as?: string;
}

/**
 * An app's editor element. The shell sets `value`, and the element fires "docchange" with the new text on every edit.
 * It answers "docundo" and "docredo" events, which the shell sends for Mod+Z and Mod+Shift+Z. DocElement
 * (kit/core/element.ts) implements all of it.
 */
export interface Editor extends HTMLElement {
  value: Doc;
  /** Shown and not edited: the `readonly` attribute. */
  readOnly: boolean;
  focusFirst?(): void | Promise<void>;
}
export type DocChange = CustomEvent<Doc>;

export interface AppDef {
  /** Route name and folder: "text". */
  id: string;
  /** A getter through t(), so the name follows the language. */
  readonly name: string;
  /** What one document of the app is called, in lower case ("presentation"), for "Untitled presentation" and file names. Through t(). */
  readonly noun: string;
  /** The heading it is listed under on the home page. */
  readonly group: string;
  icon: IconNode;
  /** One line for the home page, link previews and search engines. */
  readonly blurb: string;
  /** A new document. */
  blank(): Doc;
  /**
   * The app's templates, in a file of their own (`() => import('./templates.ts').then((m) => m.templates())`) so that
   * the home page does not load them with the registry. Asked for again when the language changes.
   */
  templates(): Promise<Template[]>;
  /** The templates include the app's blank pages (a Diagram Maker's blank for each kind), so no Blank is added. */
  blankInTemplates?: boolean;
  /** Loads the editor and gives its element's tag. */
  editor(): Promise<{ tag: string }>;
  /** The document's name, or ''. */
  title(doc: Doc): string;
  /** The document with this name. */
  retitle(doc: Doc, title: string): Doc;
  /** The document drawn as pages, at least one. For the Display Link, embeds, print, PDF, PNG, previews and thumbnails. */
  view(doc: Doc, opts?: ViewOpts): Page[];
  exports?: Export[];
  handoffs?: Handoff[];
  /** Changes a document handed to it to the kind `as`, by the app's own change of kind, so a hand-off and that command give the same result. */
  takes?(doc: Doc, as: string): Doc;
  /**
   * The app's commands (kit/core/commands.ts), lazily. Its bar, menus and keys are built from them, and the shortcuts
   * dialog, the drawer's search and docs/editing.md's tables list them. They sit in commands.ts beside the editor, so
   * the home page does not load them.
   */
  commands?: () => Promise<{ default: readonly Command[] }>;
  /**
   * What the document says, as text-layer nodes (src/doc/text.ts). An app whose model is spatial gives this;
   * otherwise the kernel builds it from the blocks (kit/text/text-layer.ts).
   */
  text?(doc: Doc): TextNode[];
  /**
   * How many steps the document builds up in when presented (a list's items, a trip's stops). `view(doc, { upTo })`
   * draws part of it. Absent or 0: shown whole.
   */
  steps?(doc: Doc): number;
  /**
   * The frames the document moves through, in playing order, and how long each stays, so a film of a slide can play
   * it (`view(doc, { still, frame })` draws one). Absent: it does not move.
   */
  motion?(doc: Doc): { frames: number[]; delayMs: number };
  /**
   * Its page is words that may be longer than a slide (the Word Processor's): on a slide it is cut at the foot with
   * "See more". Absent, the document is a picture and is shrunk to fit.
   */
  long?: boolean;
}

/** The registry's lookup, for a definition that draws other apps' documents. src/kit/core/apps.ts sets it, so no definition imports the registry. */
export const lookup: { appOf: (id: string) => AppDef | undefined } = { appOf: () => undefined };

/** Types an app's definition. Registration is in src/kit/core/apps.ts. */
export const defineApp = (def: AppDef): AppDef => def;
