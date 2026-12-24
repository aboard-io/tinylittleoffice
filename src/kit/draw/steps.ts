/**
 * Presents a document one step at a time (AppDef.steps; a slide that embeds it builds on each click). It draws the
 * part shown so far at the size of the whole, so that nothing moves as it builds. An app that lays things out from
 * the top (a list) draws the part of its document and takes the whole's size from here. One that fits its drawing to
 * everything (a map) handles `upTo` itself.
 */
import type { Page } from '../core/app.ts';

export const partOf = (whole: Page, part: Page): Page => ({ ...whole, svg: part.svg });
