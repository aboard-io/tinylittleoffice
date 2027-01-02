// @ts-check
// A public command can have several controls. Keys identify placements, never authority to run a command.
// Readers and callers see the same fields, bindings and current availability. MIT
import { named, plain, wrong } from './json.js';
/** @import { CommandMap, CommandMapOptions, CommandMapSource, Json, JsonObject, MapField, MapItem, MapPlacement, Schema } from './index.js' */

/** @param {Schema | undefined} s */
const single = s => !!(s && (s.enum || (s.type && s.type !== 'object')));

/** A scalar input is one field called value. Lists and nested objects travel intact.
 * @param {Schema | undefined} input @param {JsonObject} bind @returns {MapField[]} */
function fieldsOf(input, bind) {
  if (!input) return [];
  const one = single(input);
  const entries = Object.entries(one ? { value: input } : input.properties || {});
  return entries.filter(([name]) => !Object.hasOwn(bind, name)).map(([name, s]) => ({
    name, label: s.description || name, required: (one || !!input.required?.includes(name)) && s.default === undefined,
    ...(s.default === undefined ? {} : { value: s.default }),
    ...(s.enum ? { kind: /** @type {const} */ ('choice'), choices: s.enum.map(value => ({
      value, label: typeof value === 'string' ? value : JSON.stringify(value),
    })) } : (s.type === 'number' || s.type === 'integer') ? { kind: /** @type {const} */ ('number'),
      ...(s.minimum === undefined ? {} : { min: s.minimum }),
      ...(s.maximum === undefined ? {} : { max: s.maximum }),
      ...(s.type === 'integer' ? { step: 1 } : {}),
    } : { kind: s.type === 'string' ? 'text' : s.type === 'boolean' ? 'boolean' : 'json' }),
  }));
}

/** @param {MapField} field @param {Json | undefined} value */
function issue(field, value) {
  if (value === undefined) return field.required ? 'Give ' + field.label : '';
  if (field.kind === 'json') return '';
  if (field.kind === 'choice') return wrong({ enum: (field.choices || []).map(c => c.value) }, value, field.name);
  if (field.kind === 'number') return wrong({ type: 'number',
    ...(field.min === undefined ? {} : { minimum: field.min }),
    ...(field.max === undefined ? {} : { maximum: field.max }),
  }, value, field.name);
  return wrong({ type: field.kind === 'text' ? 'string' : 'boolean' }, value, field.name);
}

/** Check whether an actor's role(s) may access a command declaring `roles`.
 * Commands without `roles` (or empty `roles`) are unrestricted. Passing no `actor` applies no filter.
 * A wildcard actor `'*'` matches any role.
 * @param {readonly string[] | undefined} roles @param {string | readonly string[] | undefined} actor @returns {boolean} */
function roleAllowed(roles, actor) {
  if (!roles?.length || actor === undefined) return true;
  const held = typeof actor === 'string' ? [actor] : actor;
  if (held.includes('*')) return true;
  return roles.some(r => held.includes(r));
}

/** @param {CommandMapSource} source @param {CommandMapOptions} [options] @returns {CommandMap} */
function createCommandMap(source, { placements, actor } = {}) {
  /** @param {string} [only] */
  function current(only) {
    const commands = source.registry.commands;
    /** @type {readonly MapPlacement[]} */
    const places = typeof placements === 'function' ? placements() : placements ??
      (only === undefined ? [...new Set(Array.from(commands.values(), e => e.id))] :
        commands.get(only)?.id === only ? [only] : []).map(id => ({ key: id, command: id }));
    const seen = new Set();
    return places.flatMap(p => {
      const e = commands.get(p.command);
      if (!e || e.command.touch === 'inner') return [];
      if (!p.key || seen.has(p.key)) throw Error('Expected a unique placement key, got ' + p.key);
      seen.add(p.key);
      if (!roleAllowed(e.command.roles, actor)) return [];
      if (only !== undefined && p.key !== only) return [];
      const scalar = single(e.command.input);
      const bind = p.bind || {}, fields = p.fields ?? source.fields?.(e.id, bind) ?? fieldsOf(e.command.input, bind);
      if (new Set(fields.map(f => f.name)).size !== fields.length || fields.some(f => Object.hasOwn(bind, f.name))) {
        throw Error('Duplicate or bound field in ' + p.key);
      }
      const base = { key: p.key, command: e.id, group: p.group ?? e.owner, bind, fields,
        label: p.label ?? e.command.label ?? e.command.doc, tip: p.tip ?? e.command.doc,
        ...(e.command.roles?.length ? { roles: [...e.command.roles] } : {}),
        ...(p.meta === undefined ? {} : { meta: p.meta }) };
      /** @param {JsonObject} values */
      function check(values) {
        const extra = Object.keys(values).find(k => !fields.some(f => f.name === k));
        if (extra !== undefined) return { why: 'Cannot set ' + extra + ' here' };
        const entries = [];
        for (const f of fields) {
          const value = Object.hasOwn(values, f.name) ? values[f.name] : f.value;
          const why = issue(f, value);
          if (why) return { why };
          if (value !== undefined) entries.push([f.name, value]);
        }
        /** @type {JsonObject} */
        const args = { ...bind, ...Object.fromEntries(entries) };
        const input = scalar ? args['value'] : args;
        const can = source.can(base.command, input);
        return { input, why: can === true ? '' : can };
      }
      return [{ base, check }];
    });
  }
  return {
    ...source.history && { history: source.history },
    read() {
      return current().map(({ base, check }) => {
        const { why } = check({}), on = source.pressed?.(base.command, base.bind);
        const item = { ...base, enabled: !why, why, ...(typeof on === 'boolean' ? { pressed: on } : {}) };
        return /** @type {MapItem} */ (/** @type {unknown} */ (plain(item)));
      });
    },
    run(key, values = {}, options) {
      if (typeof key !== 'string' || !key) return { ok: false, why: 'Give a placement key' };
      const [which] = current(key);
      if (!which) return { ok: false, why: 'No public placement ' + key };
      if (!named(values)) return { ok: false, why: 'Give fields by name' };
      const { input, why } = which.check(values);
      return why ? { ok: false, why } : source.run(which.base.command, input, options);
    },
    // Native state notifications include history.undo/redo and completed effects.
    // An adapter with no state channel can report the commands it observes.
    subscribe(fn) { return source.on?.(() => fn()) ?? source.heard?.(() => fn()) ?? (() => {}); },
  };
}

/** A view shares the map's history and subscriptions. Recheck membership on every
 * invocation so a stale control cannot fire after leaving this view.
 * @param {CommandMap} map @param {readonly string[] | ((item: MapItem) => boolean)} select
 * @returns {CommandMap} */
function selectCommands(map, select) {
  /** @param {MapItem} item */
  const chosen = item => typeof select === 'function' ? select(item) : select.includes(item.key);
  return {
    ...map.history && { history: map.history },
    read: () => map.read().filter(chosen),
    run(key, values, options) {
      const item = map.read().find(i => i.key === key);
      if (!item || !chosen(item)) return { ok: false, why: 'Placement is not in this view: ' + key };
      return map.run(key, values, options);
    },
    subscribe: fn => map.subscribe(fn),
  };
}

export { createCommandMap, roleAllowed, selectCommands };
