// @ts-check
// Headless and live pointer-gesture simulator (`createHand`).
// Models hover, press, double-press, drag, context-press, scroll, and pinch on named
// surfaces using domain coordinates rather than pixels, so logs replay across window sizes.
//   hand.put('notes', surface)                       register an interactive surface
//   hand.press('notes', { s: 0, n: 60 })             returns { ok, did, travel, why? }
//   hand.log, hand.play(log), hand.friction()        inspect, replay, and measure effort
// Off-screen targets fail until scrolled into view via `reach()`. In browsers, `saw()` and
// `begin()` record real pointer events in the same format. MIT
/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ shift?: boolean, alt?: boolean, own?: boolean, touch?: boolean }} Keys own: Cmd on a Mac, Ctrl elsewhere */
/** @typedef {import('./index.js').Json} Json */
/** @typedef {import('./index.js').HandEvent} HandEvent */
/** @typedef {import('./index.js').HandSurface} Surface
 * box: where its window is on the page. point: where a place is in that window (it may be outside), or null when there is none.
 * place: the place at a point, in plain JSON */
/** @typedef {import('./index.js').Motion} Motion via: the places that a drag, or the pointer, goes by */
/** @typedef {import('./index.js').HandLine} Line */
const LINES = 5000, STEPS = 6;
const KINDS = ['over', 'press', 'twice', 'drag', 'rest', 'scroll', 'pinch'];
const far = (/** @type {Point} */ a, /** @type {Point} */ b) => Math.hypot(a.x - b.x, a.y - b.y);

/** @param {{ heard?: (f: (q: { command: string, ok: boolean }) => void) => unknown, goes?: (id: string) => boolean, log?: number }} [o]
 * heard: tells of each command that is asked for (an engine's, or a help's source). goes: does a command only go about, and change nothing? */
function createHand(o = {}) {
  /** @type {Map<string, Surface>} */ const things = new Map();
  /** @type {Line[]} */ const log = [];
  /** where the pointer is on the page @type {Point | null} */ let at = null;
  /** the commands that came of the motion under way @type {string[] | null} */ let did = null;
  /** (what is heard after a motion has ended, and before the next, came of it late: it had to wait for something) */
  // (a drag may ask for one command at each step of its way: in a row, it is told once)
  // (the pointer may well have gone on over the page by then, of which nothing comes: that is not what asked for it)
  // (nor is it the hand's when somebody asked by another way since, as with a key)
  let mine = true;
  const asked = () => { if (mine) for (let i = log.length - 1; i >= 0; --i) { const l = /** @type {Line} */ (log[i]); if (l.hand !== 'over' || l.did.length) return l.did; } return null; };
  const stop = o.heard?.(q => { const l = did || asked(); if (q.ok && l && l.at(-1) !== q.command) l.push(q.command); });
  const keep = (/** @type {Line} */ l) => { mine = true; log.push(l); if (log.length > (o.log ?? LINES)) log.shift(); return l; };

  /** one motion: F does it, and says how far the pointer went, or why it can't be done
   * @param {Motion} m @param {(s: Surface, box: { x: number, y: number, w: number, h: number }) => number | string} f @returns {Line} */
  function motion(m, f) {
    const s = things.get(m.on);
    if (did) throw Error('A hand does one thing at a time');
    if (!s) return keep({ ...m, ok: false, travel: 0, did: [], why: `There is no ${m.on} here. There is ${[...things.keys()].join(', ') || 'nothing'}` });
    did = [];
    try {
      const r = f(s, s.box()), l = did;
      return keep(typeof r === 'string' ? { ...m, ok: false, travel: 0, did: l, why: r } : { ...m, ok: true, travel: Math.round(r), did: l });
    } finally { did = null; }
  }
  /** the point of a place that is in sight, or why not @param {Surface} s @param {{ w: number, h: number }} b @param {Json | undefined} place @returns {Point | string} */
  function seen(s, b, place) {
    const p = s.point ? s.point(place ?? null) : { x: b.w / 2, y: b.h / 2 };
    if (!p) return `There is no place ${JSON.stringify(place)} in it`;
    return p.x >= 0 && p.y >= 0 && p.x <= b.w && p.y <= b.h ? p : 'It is out of sight. Scroll to it first';
  }
  /** @param {Point} p @param {Point} b @param {Keys} [k] @returns {HandEvent} */
  const event = (p, b, k = {}) => ({
    x: p.x, y: p.y, clientX: b.x + p.x, clientY: b.y + p.y, pointerId: 1, pointerType: k.touch ? 'touch' : 'mouse', isPrimary: true, button: 0,
    shiftKey: !!k.shift, altKey: !!k.alt, metaKey: !!k.own, ctrlKey: false, preventDefault() {}, stopPropagation() {},
  });
  /** the pointer goes to a point of a thing @param {Point} p @param {{ x: number, y: number }} b */
  const go = (p, b) => { const to = { x: b.x + p.x, y: b.y + p.y }, n = at ? far(at, to) : 0; at = to; return n; };
  /** @param {'over' | 'press' | 'twice' | 'rest'} hand @param {(s: Surface, e: HandEvent) => void} f */
  const simple = (hand, f) => (/** @type {string} */ on, /** @type {Json | undefined} */ place = undefined, /** @type {Keys | undefined} */ keys = undefined) =>
    motion({ hand, on, ...(place !== undefined && { at: place }), ...(keys && { keys }) }, (s, b) => {
      const p = seen(s, b, place);
      if (typeof p === 'string') return p;
      const n = go(p, b);
      f(s, event(p, b, keys));
      return n;
    });
  const click = (/** @type {Surface} */ s, /** @type {HandEvent} */ e) => { s.down?.(e); s.up?.(e); };

  const hand = {
    /** a thing that can be pointed at. Gives back how it is taken away. (its places are its own: whoever names one knows whose it is)
     * @template {Json} P @param {string} name @param {import('./index.js').HandSurface<P>} s */
    put(name, s) { const own = /** @type {Surface} */ (s); things.set(name, own); return () => { if (things.get(name) === own) things.delete(name); }; },
    get things() { return [...things.keys()]; },
    over: simple('over', (s, e) => s.over?.(e)),
    press: simple('press', click),
    twice: simple('twice', (s, e) => { click(s, e); click(s, e); s.twice?.(e); }),
    rest: simple('rest', (s, e) => s.menu?.(e)),
    /** @param {string} on @param {Json} from @param {Json} to @param {Keys} [keys] @param {readonly Json[]} [via] the places it goes by, for a stroke that is not straight */
    drag: (on, from, to, keys, via) => motion({ hand: 'drag', on, at: from, to, ...(via && { via }), ...(keys && { keys }) }, (s, b) => {
      /** @type {Point[]} */ const l = [];
      for (const place of [from, ...(via || []), to]) { const p = seen(s, b, place); if (typeof p === 'string') return p; l.push(p); }
      const first = /** @type {Point} */ (l[0]);
      let n = go(first, b), p = first;
      s.down?.(event(first, b, keys));
      for (const q of l.slice(1)) {
        for (let i = 1; i <= STEPS; ++i) s.move?.(event({ x: p.x + (q.x - p.x) * i / STEPS, y: p.y + (q.y - p.y) * i / STEPS }, b, keys));
        n += go(q, b);
        p = q;
      }
      s.up?.(event(p, b, keys));
      return n;
    }),
    /** by so many pixels @param {string} on @param {{ x?: number, y?: number }} by */
    scroll: (on, by) => motion({ hand: 'scroll', on, by }, s => {
      if (!s.scroll) return 'It does not scroll';
      s.scroll(by.x || 0, by.y || 0);
      return Math.hypot(by.x || 0, by.y || 0);
    }),
    /** by: 2 is twice as large @param {string} on @param {number} by @param {Json} [place] */
    pinch: (on, by, place) => motion({ hand: 'pinch', on, by, ...(place !== undefined && { at: place }) }, (s, b) => {
      if (!s.pinch) return 'It has one size';
      const p = seen(s, b, place);
      if (typeof p === 'string') return p;
      s.pinch(by, p);
      return 0;
    }),
    /** scrolls until a place is in sight, and not at all when it is @param {string} on @param {Json} [place] @param {number} [edge] @returns {Line | null} */
    reach(on, place = null, edge = 24) {
      const s = things.get(on), b = s?.box(), p = s?.point?.(place);
      if (!b || !p) return null;
      const past = (/** @type {number} */ v, /** @type {number} */ most) => v < 0 ? v - Math.min(edge, most / 2) : v > most ? v - most + Math.min(edge, most / 2) : 0;
      const by = { x: past(p.x, b.w), y: past(p.y, b.h) };
      return by.x || by.y ? hand.scroll(on, by) : null;
    },
    /** What a real pointer does, written in the same words. F is what the page does of it: its commands are counted to the motion
     * @template T @param {Motion & { travel?: number }} m @param {() => T} f @returns {T} */
    saw(m, f) {
      if (did) return f();
      const { travel = 0, ...rest } = m;
      did = [];
      try { return f(); } finally { keep({ ...rest, ok: true, travel: Math.round(travel), did }); did = null; }
    },
    /** The same for a motion that lasts, as a drag does: it has begun, and what is asked for until it ends came of it. Null: the hand
     * is busy. end: with what is known by then, such as { to }. drop: it was nothing after all
     * @param {Motion} m @returns {{ end: (more?: Partial<Motion> & { travel?: number }) => Line | null, drop: () => void } | null} */
    begin(m) {
      if (did) return null;
      /** @type {string[]} */ const mine = did = [];
      let open = true;
      const shut = () => { const was = open; open = false; if (was && did === mine) did = null; return was; };
      return {
        end({ travel = 0, ...more } = {}) { return shut() ? keep({ ...m, ...more, ok: true, travel: Math.round(travel), did: mine }) : null; },
        drop() { shut(); },
      };
    },
    /** What F asks for is not the hand's, nor what comes late of it: a key, a script, an agent. Without this it is told to the last
     * motion, as if that had only had to wait @template T @param {() => T} f @returns {T} */
    apart(f) {
      const was = did;
      did = null; mine = false;
      try { return f(); } finally { did = was; }
    },
    get log() { return log.slice(); },
    clear() { log.length = 0; at = null; },
    /** the same motions again. It stops at the first that can't be done @param {readonly Motion[]} l @returns {Line[]} */
    play(l) {
      /** @type {Line[]} */ const out = [];
      for (const m of l) {
        if (!KINDS.includes(m.hand)) throw Error(`A hand can't ${m.hand}. It can ${KINDS.join(', ')}`);
        const r = m.hand === 'drag' ? hand.drag(m.on, m.at ?? null, m.to ?? null, m.keys, m.via) : m.hand === 'scroll' ? hand.scroll(m.on, typeof m.by === 'object' ? m.by : {})
          : m.hand === 'pinch' ? hand.pinch(m.on, typeof m.by === 'number' ? m.by : 1, m.at) : hand[m.hand](m.on, m.at, m.keys);
        out.push(r);
        if (!r.ok) break;
      }
      return out;
    },
    /** Where the work went. made: motions that changed something. about: those that only went about (a tool, a scroll, a choice).
     * idle: presses and drags of which nothing came. between: how often the hand left one thing for another @param {readonly Line[]} [l] @returns {import('./index.js').HandFriction} */
    friction(l = log) {
      const goes = o.goes || (() => false), sum = { motions: 0, made: 0, about: 0, idle: 0, refused: 0, between: 0, scrolls: 0, travel: 0 };
      /** @type {Record<string, number>} */ const about = {};
      let last = '';
      for (const m of l) {
        ++sum.motions; sum.travel += m.travel;
        if (last && last !== m.on) ++sum.between;
        last = m.on;
        if (m.hand === 'scroll') ++sum.scrolls;
        if (!m.ok) ++sum.refused;
        else if (m.did.some(c => !goes(c))) ++sum.made;
        else if (m.did.length || ['scroll', 'pinch', 'over'].includes(m.hand)) { ++sum.about; const k = m.did[0] || m.hand; about[k] = (about[k] || 0) + 1; }
        else ++sum.idle;
      }
      return { ...sum, goings: Object.entries(about).sort((a, b) => b[1] - a[1]) };
    },
    close() { if (typeof stop === 'function') stop(); things.clear(); },
  };
  return hand;
}
export { createHand };
