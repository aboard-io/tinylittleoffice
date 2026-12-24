/**
 * The envelope: the head keys that belong to the document rather than its app (docs/kernel.md §1).
 *
 *   ---
 *   title: Q3 budget             the document's name
 *   by: Paul                     who made it, as they wrote it
 *   created: 2026-10-05T14:32Z   when it was first written, to the minute
 *   chart: bar                   (an app's setting)
 *   ---
 */
import { takeHead } from '../../doc/tlo.ts';

/** The head keys that belong to the document. */
export const SHELL_KEYS = ['title', 'by', 'created'];
/** The keys the shell writes, so an edit cannot drop them. The editor writes the title. */
export const ENVELOPE_KEYS = ['by', 'created'];

export interface Envelope {
  /** When it was first written, ms since the epoch to the minute, or null. */
  created: number | null;
  title?: string;
  by?: string;
  /** The text without the envelope's keys. */
  body: string;
}

/** A time rounded to the minute, as the head keeps it. */
export const quantizeCreated = (ms: number): number => Math.round(ms / 60000) * 60000;

/** A time as the head writes it: "2026-10-05T14:32Z". */
export const isoMinute = (ms: number): string => new Date(quantizeCreated(ms)).toISOString().slice(0, 16) + 'Z';

/** Reads a document's text into its envelope. */
export function readEnvelope(text: string): Envelope {
  const [head, body] = takeHead(text, SHELL_KEYS);
  const env: Envelope = { created: null, body };
  if (head.created) {
    const ms = Date.parse(head.created);
    if (Number.isFinite(ms)) env.created = quantizeCreated(ms);
  }
  if (head.title) env.title = head.title;
  if (head.by) env.by = head.by;
  return env;
}
