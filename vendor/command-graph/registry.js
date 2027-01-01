// @ts-check
// Command, effect, kind, and setting registry.
// Namespaces each part's entries as `part:name` and validates uniqueness and shortcut conflicts
// unless an override explicitly declares `replaces`. MIT
import { FaultError, fault, near, told } from './faults.js';
import { list, named, plain, wrong } from './json.js';
/** @typedef {import('./index.js').AnyCommand} Command */
/** @typedef {import('./index.js').AnyEffect} Effect */
/** @typedef {import('./index.js').Fault} Fault */
/** the library's own plug-in has no name, and so its commands have no prefix
 * @template [K=unknown]
 * @typedef {import('./index.js').AnyPart & { needs?: readonly string[], replaces?: readonly string[], kinds?: Record<string, K> }} Part */
/** @typedef {import('./index.js').Setting} Setting */
/** @typedef {import('./index.js').JsonObject} JsonObject */
/** local: its keys are for when what it shows has the focus. They are in no list of all keys, and in nobody's way.
 * passing: its state is where one is, and not what one has made. To undo gives back what was made, and leaves one where one is
 * @typedef {{ id: string, owner: string, name: string, command: Command, keys: readonly string[] }} Entry */

const TOUCH = ['bar', 'more', 'tap', 'view', 'inner'];
const COMMAND = ['doc', 'label', 'pressed', 'input', 'keys', 'touch', 'replaces', 'roles', 'can', 'does', 'words', 'examples', 'needs', 'next', 'spares', 'goes'], EFFECT = ['doc', 'input', 'does'];
const SETTING = ['doc', 'type', 'default', 'choices', 'least', 'most', 'address'];
const SETTING_TYPES = ['boolean', 'number', 'text', 'choice'];
const SAFE_NAME = /^[a-zA-Z0-9._-]+$/;
/** @param {string} owner @param {string} name */
const full = (owner, name) => owner ? owner + ':' + name : name;
/** @param {string} id */
const last = id => id.slice(id.indexOf(':') + 1);

/** @template [K=unknown] @param {readonly Part<K>[]} parts in order @param {Record<string, string | readonly string[] | null>} [wanted] a person's
 * own keys, from a command to its key */
function register(parts, wanted = {}) {
  /** @type {Fault[]} */ const faults = [];
  const bad = (/** @type {string} */ code, /** @type {string} */ at, /** @type {string} */ found,
    /** @type {string} */ want, /** @type {string} */ repair) => { faults.push(fault(code, at, found, want, repair)); };
  /** @type {Map<string, Entry>} */ const commands = new Map();
  /** @type {Map<string, Effect>} */ const effects = new Map();
  /** @type {Map<string, { owner: string, kind: K }>} */ const kinds = new Map();
  /** @type {Map<string, Setting>} */ const settings = new Map();
  /** @type {Map<string, JsonObject>} */ const states = new Map();
  /** what was taken over, so that its own plug-in still finds it by its short name @type {Map<string, string>} */
  const owners = new Map();

  for (const p of parts) {
    const at = p.name || 'the library', takes = new Set(p.replaces || []), used = /** @type {Set<string>} */ (new Set());
    if (states.has(p.name)) {
      if (!takes.has(p.name)) {
        bad('plugin.twice', at, `there are two plug-ins with the name ${at}`, 'one of each name',
          `another name, or replaces: ['${p.name}'] in the later one`);
        continue;
      }
      used.add(p.name);
      for (const m of [commands, effects, kinds, settings]) {
        for (const id of [...m.keys()]) if (id.startsWith(p.name + ':') || owners.get(id) === p.name) m.delete(id);
      }
    }
    for (const n of p.needs || []) if (!states.has(n)) {
      bad('plugin.needs', at + ' needs', `${n} does not come before it`, 'every plug-in that it needs, earlier in the list',
        `use: [${n.split('/').pop()}, ${p.name.split('/').pop()}]`);
    }
    try {
      const s = plain(p.state ?? {}, 'state');
      if (!named(s)) throw Error('state is no object');
      states.set(p.name, s);
    } catch (e) {
      states.set(p.name, {});
      bad('plugin.state', at + ' state', told(e), 'plain JSON', 'a state of text, numbers, lists and objects');
    }
    for (const [name, s] of Object.entries(p.settings || {})) {
      const place = `${at} settings.${name}`;
      if (!SAFE_NAME.test(name)) bad('setting.name', place, `"${name}" has letters a name cannot have`, 'letters, digits, dots, dashes or underscores', `'${last(name).replace(/[^a-zA-Z0-9._-]/g, '') || 'mine'}'`);
      if (!s || typeof s !== 'object') { bad('setting.option', place, 'it is not an object', 'a setting', `{ doc: '…', type: 'boolean', default: false }`); continue; }
      for (const k of Object.keys(s)) if (!SETTING.includes(k)) bad('setting.option', place, `"${k}" is not something a setting has`, SETTING.join(', '), near(k, SETTING) || 'leave it out');
      if (typeof s.doc !== 'string' || !s.doc) bad('setting.doc', place, 'it does not say what it is for', 'a sentence', `doc: 'Says …'`);
      if (!SETTING_TYPES.includes(s.type)) {
        bad('setting.type', place, `type is ${JSON.stringify(s.type)}`, SETTING_TYPES.join(', '), `type: '${near(String(s.type), SETTING_TYPES) || 'text'}'`);
        continue;
      }
      if (s.address !== undefined && typeof s.address !== 'boolean') bad('setting.address', place, 'address is not true or false', 'true or false', 'address: true');
      if (s.type === 'choice') {
        if (!list(s.choices) || !s.choices.length || !s.choices.every(c => typeof c === 'string')) {
          bad('setting.choices', place, 'choices is missing or not a list of text', 'a non-empty list of text', `choices: ['a', 'b']`);
        } else if (typeof s.default !== 'string' || !s.choices.includes(s.default)) {
          bad('setting.default', place, `default is ${JSON.stringify(s.default)}`, 'one of ' + s.choices.join(', '), `default: '${s.choices[0]}'`);
        }
      } else if (s.type === 'number') {
        if (s.least !== undefined && (typeof s.least !== 'number' || !Number.isFinite(s.least))) bad('setting.range', place, 'least is not a number', 'a number', 'least: 0');
        if (s.most !== undefined && (typeof s.most !== 'number' || !Number.isFinite(s.most))) bad('setting.range', place, 'most is not a number', 'a number', 'most: 10');
        if (typeof s.least === 'number' && typeof s.most === 'number' && s.least > s.most) bad('setting.range', place, `least (${s.least}) is over most (${s.most})`, 'least at most most', `least: ${s.most}, most: ${s.least}`);
        if (typeof s.default !== 'number' || !Number.isFinite(s.default) || s.default < (s.least ?? -Infinity) || s.default > (s.most ?? Infinity)) {
          bad('setting.default', place, `default is ${JSON.stringify(s.default)}`, 'a number in range', `default: ${s.least ?? 0}`);
        }
      } else {
        const want = s.type === 'boolean' ? 'boolean' : 'string';
        if (typeof s.default !== want) bad('setting.default', place, `default is ${typeof s.default}`, s.type, s.type === 'boolean' ? 'default: false' : `default: ''`);
      }
      settings.set(full(p.name, name), s);
    }

    for (const [name, c] of Object.entries(p.commands || {})) {
      const id = full(p.name, name), place = `${at} commands.${name}`;
      if (!SAFE_NAME.test(name)) bad('command.name', place, name.includes(':') ? `"${name}" has a colon` : `"${name}" has letters a command name cannot have`, 'letters, digits, dots, dashes or underscores', `'${last(name).replace(/[^a-zA-Z0-9._-]/g, '') || 'do'}'`);
      if (!c || typeof c.does !== 'function') bad('command.does', place, 'it has no does()', 'what is done, as a function', 'does: ctx => ({ set: { … } })');
      if (!c?.doc) bad('command.doc', place, 'it does not say what it does', 'a sentence', `doc: 'Says that …'`);
      if (c?.label !== undefined && (typeof c.label !== 'string' || !c.label.trim() || c.label.length > 40)) bad('command.label', place, `label is ${JSON.stringify(c.label)?.slice(0, 60)}`, 'one or two words, 40 letters at most', `label: 'Export'`);
      if (c?.pressed !== undefined && typeof c.pressed !== 'function') bad('command.pressed', place, 'pressed is not a function', 'whether it is on, as a function', 'pressed: ctx => ctx.state.on');
      if (c?.touch && !TOUCH.includes(c.touch)) bad('command.touch', place, `touch is "${c.touch}"`, TOUCH.join(', '), `touch: '${near(c.touch, TOUCH) || 'more'}'`);
      for (const k of Object.keys(c || {})) if (!COMMAND.includes(k)) {
        bad('command.option', place, `"${k}" is not something a command has`, COMMAND.join(', '), near(k, COMMAND) || 'leave it out');
      }
      const help = /** @type {Record<string, unknown>} */ ({ ...c });
      for (const k of ['needs', 'next']) if (help[k] !== undefined && typeof help[k] !== 'function') bad('command.' + k, place, `${k} is not a function`, 'a function that gives a list', k === 'needs' ? `needs: ctx => [['open', {}]]` : `next: ctx => [{ command: 'close', why: '…' }]`);
      for (const k of ['words', 'spares']) if (help[k] !== undefined && !(Array.isArray(help[k]) && help[k].every((/** @type {unknown} */ w) => typeof w === 'string'))) bad('command.' + k, place, `${k} is not a list of text`, 'a list of text', `${k}: ['…']`);
      if (help['roles'] !== undefined && !(Array.isArray(help['roles']) && help['roles'].every((/** @type {unknown} */ r) => typeof r === 'string' && r.trim().length > 0))) {
        bad('command.roles', place, 'roles is not a list of non-empty role names', 'a list of non-empty role names', `roles: ['editor']`);
      }
      if (c?.examples !== undefined && !list(c.examples)) bad('command.examples', place, 'examples is not a list', 'a list', `examples: [{ say: '…', args: {} }]`);
      else for (const x of c?.examples || []) {
        const why = typeof x?.say !== 'string' || !x.say ? 'it does not say what it is for' : wrong(c.input || { type: 'object' }, x.args ?? {});
        if (why) bad('command.examples', place, why, 'an input that the command takes, and what it is for', `examples: [{ say: '…', args: {} }]`);
      }
      // (another's command is taken by the same short name: replaces: ['acme/review:done'] with a `done` of its own)
      // (or the command says it itself, and then it may have another name)
      const said = c?.replaces, taken = said && commands.has(said) ? said
        : [...takes].find(t => t !== p.name && last(t) === name && commands.has(t));
      if (said && !taken) {
        const n = near(said, commands.keys());
        bad('command.replaces', place, `there is no command ${said}`, 'the whole name of one that is there', n ? `replaces: '${n}'` : 'leave it out');
      }
      const e = { id: taken || id, owner: p.name, name, command: c, keys: [] };
      if (taken) { used.add(taken); commands.set(taken, e); owners.set(taken, p.name); }
      if (commands.has(id) && !takes.has(id)) {
        bad('command.twice', place, `${id} is there already`, 'one command of each name', `another name, or replaces: ['${id}']`);
      } else commands.set(id, taken ? { ...e, id: taken } : e);
    }
    for (const [name, e] of Object.entries(p.effects || {})) {
      const place = `${at} effects.${name}`;
      if (!e || typeof e.does !== 'function') bad('effect.does', place, 'it has no does()', 'what is asked, as a function', 'does: (input, { signal }) => fetch(…)');
      for (const k of Object.keys(e || {})) if (!EFFECT.includes(k)) bad('effect.option', place, `"${k}" is not something an effect has`, EFFECT.join(', '), near(k, EFFECT) || 'leave it out');
      effects.set(full(p.name, name), e);
    }
    for (const [name, k] of Object.entries(p.kinds || {})) {
      const was = kinds.get(name), t = was && [full(was.owner, name), name].find(q => takes.has(q));
      if (was && was.owner !== p.name && !t) {
        bad('kind.twice', `${at} kinds.${name}`, `${was.owner || 'the library'} has the kind ${name} too`, 'one owner of each kind',
          `another name, or replaces: ['${full(was.owner, name)}']`);
        continue;
      }
      if (t) used.add(t);
      kinds.set(name, { owner: p.name, kind: k });
      owners.set(name, p.name);
    }
    for (const t of takes) if (!used.has(t)) {
      const n = near(t, [...commands.keys(), ...kinds.keys()]);
      bad('plugin.replaces', at + ' replaces', `there is no ${t} that something here takes the place of`,
        'the name of a thing that is there, and one of its own with the same short name', n ? `'${n}'` : 'leave it out');
    }
  }

  // ---- keys: a person's own come first, and are not a conflict
  /** @type {Map<string, string>} */ const keys = new Map();
  const seen = /** @type {Set<string>} */ (new Set()), apart = new Map(parts.filter(p => p.local).map(p => [p.name, /** @type {Map<string, string>} */ (new Map())]));
  const keyList = (/** @type {string | readonly string[] | null | undefined} */ k) => k == null ? [] : typeof k === 'string' ? [k] : [...k];
  for (const id of Object.keys(wanted)) if (!commands.has(id)) {
    const n = near(id, commands.keys());
    bad('keys.command', `keys['${id}']`, `there is no command ${id}`, 'the name of a command', n ? `'${n}'` : 'leave it out');
  }
  for (const own of [true, false]) for (const e of commands.values()) {
    if (Object.hasOwn(wanted, e.id) !== own || seen.has(e.id)) continue;
    seen.add(e.id);
    const got = /** @type {string[]} */ ([]), mine = apart.get(e.owner) || keys;
    for (const k of keyList(own ? wanted[e.id] : e.command?.keys)) {
      const was = mine.get(k);
      if (was && !own && Object.hasOwn(wanted, was)) continue;
      if (was) bad('key.twice', `${e.owner || 'the library'} commands.${e.name}.keys`, `${k} is the key of ${was} too`, 'one command for a key',
        `another key, or keys: { '${e.id}': null } in the options`);
      else { mine.set(k, e.id); got.push(k); }
    }
    for (const q of commands.values()) if (q.id === e.id) q.keys = Object.freeze(got);
  }
  if (faults.length) throw new FaultError(faults);

  /** a command, by what it is called in a plug-in, or by its whole name @param {string} name @param {string} [from]
   * @returns {Entry | null} */
  const find = (name, from = '') => (from && commands.get(full(from, name))) || commands.get(name) || null;
  return { commands, effects, kinds, settings, states, keys, find };
}

/** a part as it is written: its types come from what is in it (index.d.ts) @template T @param {T} p @returns {T} */
const part = p => p;
export { full, last, part, register };
