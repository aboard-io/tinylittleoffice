/**
 * The command registry for a program: the npm package serves this as `tinylittleoffice/commands` (docs/library.md,
 * Commands for a program). It uses no DOM.
 *
 * A label that is a message's id is given in English, the only language in this file. `keysText` writes keys as on
 * Windows unless asked for a Mac's. This registry is separate from the one in `tinylittleoffice/editors`.
 */
export { command, docsOf, inScope, keysText, labelOf, live, register, registered, run, tools, type Command, type Schema, type Where, type Words } from './kit/core/commands.ts';
