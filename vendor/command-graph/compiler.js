// @ts-check
// Portable structure only. The host owns its source, commands and output format. MIT
import { createCommandMap } from './map.js';
/** @import { MapViewPlan, MapCompiler, CompiledMap, CommandMapSource, CommandMapOptions, CommandMap, Preview } from './index.js' */

/** Compile the stable destinations once, and the controls against current evidence
 * on every read or action. A host adapter may supply its own surface factory.
 * @param {CommandMapSource | ((options: CommandMapOptions) => CommandMap)} source
 * @param {MapCompiler} spec
 * @returns {CompiledMap} */
function compileMap(source, { project, views }) {
  const options = { placements: project };
  const map = typeof source === 'function' ? source(options) : createCommandMap(source, options);
  const plan = views ?? [...new Set(map.read().map(i => i.group))].map(group =>
    ({ key: group || 'commands', label: group || 'Commands', groups: [group] }));
  const keys = new Set();
  const viewPlan = plan.map((/** @type {MapViewPlan} */ v) => {
    if (!v.key || keys.has(v.key)) throw Error('Expected a unique view key, got ' + v.key);
    keys.add(v.key);
    return Object.freeze({ ...v, ...v.groups && { groups: Object.freeze([...v.groups]) } });
  });
  return {
    viewPlan: Object.freeze(viewPlan),
    ...map.history && { history: map.history },
    read: () => map.read(),
    run: (key, values, how) => map.run(key, values, how),
    subscribe: fn => map.subscribe(fn),
  };
}

/** Run one build at a time, skipping obsolete work on both sides of await.
 * Publication is synchronous. A host can enqueue the result at its next safe
 * boundary. Cancellation invalidates pending work without undoing the last good result.
 * @template Input, Output
 * @param {{build(input: Input): Output | Promise<Output>, publish(output: Output, input: Input): void,
 *   failed(error: unknown, input: Input): void}} hooks
 * @returns {Preview<Input>} */
function createPreview({ build, publish, failed }) {
  let version = 0;
  let tail = Promise.resolve();
  return {
    request(input) {
      const id = ++version;
      const run = async () => {
        if (id !== version) return;
        try {
          const output = await build(input);
          if (id === version) publish(output, input);
        } catch (error) {
          if (id === version) failed(error, input);
        }
      };
      tail = tail.then(run, run);
      return tail;
    },
    cancel() { ++version; },
    settled: () => tail,
  };
}

export { compileMap, createPreview };
