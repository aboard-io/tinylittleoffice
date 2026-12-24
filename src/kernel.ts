/**
 * The document kernel for a program: the npm package serves this as `tinylittleoffice/doc` (docs/library.md, On a server).
 * It uses no DOM, so it runs in Node, a Worker or a page.
 *
 * `track`, `changesOf`, `rejectOps` and `diffLines` are the kit's modules, which are pure. The kit also has a `textOf`,
 * which counts a block's words as the editor does. It is not exported here, because the kernel's own `textOf` has the name.
 */
export * from './doc/index.ts';
export { docJson, jsonDoc } from './doc/json.ts';
export {
  blockFrom,
  changesOf,
  isHead,
  kindTo,
  lookOf,
  lookTo,
  marksOf,
  OTHER,
  restylings,
  runOf,
  track,
  trackOn,
  type Change,
  type Step,
  type Tok,
  type Tracked,
  type Under,
} from './kit/text/changes.ts';
export { rejectOps } from './kit/text/reject.ts';
export { diffLines } from './kit/text/diff.ts';
