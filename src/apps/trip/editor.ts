/**
 * <to-trip-editor>: the Trip Planner, a map (MapLibre with OpenFreeMap's tiles, loaded lazily) and a list of the
 * stops. docs/editing.md, sections 6 and 8, describes the keys.
 *
 * This app uses the network by itself. While the map is on, its tiles come from OpenFreeMap. A search for a place
 * asks OpenStreetMap's Nominatim, and only when Search is tapped. "Where I am" asks the browser for the position
 * once, to center the map; the position is never stored or written in the document.
 *
 * An empty trip opens on the country of the site's language (home.ts).
 */
import { html, nothing, type PropertyDeclarations, type PropertyValues } from 'lit';
import type * as ML from 'maplibre-gl';
import { loaded, MAP_STYLE, maplibre, Z, type L } from './maplibre.ts';
import { applyAll, parse, plainText, write, type Block, type Doc, type Op } from '../../doc/index.ts';
import { btn, cmdBar } from '../../kit/ui/bar.ts';
import { drawnIn, runKey } from '../../kit/core/commands.ts';
import TRIP, { AT } from './commands.ts';
import { clipText, docToHtml, GENERATOR, htmlToBlocks, pasted } from '../../kit/text/clipboard.ts';
import { DocElement, type Entry } from '../../kit/core/element.ts';
import { icon, UI } from '../../kit/draw/icons.ts';
import { language, t } from '../../kit/core/i18n.ts';
import type { ToDialog } from '../../kit/ui/dialog.ts';
import { lastCopied, Rows, type Clip, type RowItem, type RowRange } from '../../kit/text/rows.ts';
import { caret } from '../../kit/text/textops.ts';
import type { TextOps, ToText } from '../../kit/text/text.ts';
import {
  addStop,
  distanceKm,
  duplicateStops,
  formatLeg,
  MAX_STOPS,
  moveStops,
  pasteStops,
  placesIn,
  putAfter,
  readTrip,
  removeStops,
  routeKm,
  setPlace,
  setText,
  stopsTable,
  tabulate,
  type Stop,
  type TripView,
} from './model.ts';
import { mapOn, setMapOn } from './view.ts';
import '../../kit/ui/bar.ts';
import '../../kit/ui/insert.ts';
import '../../kit/ui/menu.ts';
import '../../kit/ui/dialog.ts';
import '../../kit/text/text.ts';
import './style.css';
import { origin } from '../../kit/core/network.ts';
import { CITY, homeView } from './home.ts';
import { reveal } from '../../kit/ui/scroll.ts';

export const tag = 'to-trip-editor';

const SEARCH = `${origin('placeSearch')}/search`;
/** How long a tap on the map waits, in ms, in case it is the first of a double tap, which zooms. */
const DOUBLE = 300;
/** How far an arrow key moves a focused pin, in screen px. Shift moves it five times as far. */
const NUDGE = 10;

export interface Place {
  name: string;
  detail: string;
  lat: number;
  lon: number;
}
type Field = 'name' | 'note';
/** The selection before an edit, for undo: chosen stops, or the caret in a stop's words. */
type Mark = { range: RowRange<number> } | { i: number; field: Field; offset: number };
const words = (b: Block[]): string =>
  b
    .map((x) => ('runs' in x ? plainText(x.runs) : ''))
    .join(' ')
    .replace(/\n/g, ' ');
const plainBlock = (s: string): Block => ({ k: 'p', runs: s ? [{ t: s }] : [] });

export class ToTripEditor extends DocElement<TripView> {
  static properties: PropertyDeclarations = {
    mapStyle: { attribute: false },
    cur: { state: true },
    showMap: { state: true },
    query: { state: true },
    found: { state: true },
    searching: { state: true },
    presenting: { state: true },
  };
  /** The address of the map's style. '' draws an empty map, for tests. */
  declare mapStyle: string;
  /** The current stop, by its place in the route, or -1. It has the caret or was picked last. */
  declare cur: number;
  declare showMap: boolean;
  declare query: string;
  /** The search's results: null before one, 'failed' when it got no answer. */
  declare found: Place[] | 'failed' | null;
  declare searching: boolean;
  /** While presenting, the stop the map shows, by its place in the route. Otherwise -1. */
  declare presenting: number;
  private map: ML.Map | null = null;
  /** The stops' pins, in the stops' order. */
  private pins: ML.Marker[] = [];
  private mapEl: HTMLElement | null = null;
  /** What the pins were last drawn from, so that other renders leave the map alone. */
  private drawn: { view: TripView; sel: string } | null = null;
  /** Fit the map to the stops at the next drawing, for a new document or a new map. */
  private refit = true;
  /** The timer of a tap that may be the first of a double tap. */
  private tapping = 0;
  /** The pin to focus after the pins are drawn again. */
  private pinFocus = -1;
  /** The stop the map last panned to, so that it pans once per choice. */
  private panned = -1;
  /** The stop that a found place goes after. Null for the route's end. */
  private findAfter: number | null = null;
  /** Each name and note as its editor holds it. The table drops a space typed at the end. */
  private drafts = new Map<string, Block>();
  private ones = new WeakMap<Block, Block[]>();
  /** Chosen stops (kit/text/rows.ts). */
  readonly rows = new Rows<number>(this, {
    rows: () => this.rowItems(),
    box: () => this.querySelector<HTMLElement>('.trip-stops'),
    handle: '.trip-n',
    label: t('trip-chosen-stops'),
    contextClass: 'trip-context',
    current: () => (this.view.stops[this.cur] ? this.cur : null),
    edit: (i, offset) => void this.focusField(i, 'name', offset),
    remove: (_s, ids) => this.deleteStops(ids),
    canMove: (s, by) => (by < 0 ? s.from > 0 : s.to < this.view.stops.length),
    move: (s, by) => this.moveRange(s.from, s.to, by),
    duplicate: (s) => this.duplicateRange(s.from, s.to),
    copy: (s) => this.clip(s.from, s.to),
    paste: (data, s) => this.pasteData(data, s ? { replace: [s.from, s.to] } : { after: this.view.stops[this.cur] ? this.cur : null }),
    drop: (i, to) => this.dropAfter(i, to),
    extra: () => drawnIn(AT('rows'), 'context', this),
  });

  constructor() {
    super();
    this.mapStyle = MAP_STYLE;
    this.cur = -1;
    this.showMap = mapOn();
    this.query = '';
    this.found = null;
    this.searching = false;
    this.presenting = -1;
  }
  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this.onKey);
    // Captured, before a stop's own editor handles a paste.
    this.addEventListener('paste', this.onPaste, true);
    this.addEventListener('focusout', this.onFocusOut);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.removeEventListener('keydown', this.onKey);
    this.removeEventListener('paste', this.onPaste, true);
    this.removeEventListener('focusout', this.onFocusOut);
    clearTimeout(this.tapping);
    this.dropMap();
    this.mapEl = null;
  }

  protected read(doc: Doc): TripView {
    return readTrip(doc);
  }
  protected willUpdate(changed: PropertyValues) {
    const before = this.doc;
    super.willUpdate(changed);
    if (this.doc === before) return;
    // A new document: fit the map to it, and turn loose words with coordinates into the table.
    this.refit = true;
    this.cur = -1;
    if (this.view.loose) this.edit(tabulate(this.doc));
  }
  protected updated(changed: PropertyValues) {
    super.updated(changed);
    void this.syncMap();
    if (changed.has('presenting')) this.hidePins();
    // Pan the map to a chosen stop that is out of view.
    const f = this.rows.range?.focus ?? -1;
    if (f !== this.panned) {
      this.panned = f;
      const s = this.view.stops[f];
      if (s && this.map && !this.map.getBounds().contains([s.lon, s.lat])) this.map.panTo([s.lon, s.lat]);
    }
  }

  /* ---------- undo ---------- */

  private mark(): Mark | undefined {
    const r = this.rows.range;
    if (r) return { range: { ...r } };
    const field = this.fieldOf(document.activeElement);
    return this.view.stops[this.cur] ? { i: this.cur, field: field ?? 'name', offset: field ? this.caretIn(this.cur, field) : 0 } : undefined;
  }
  /** Records the selection with every edit, for undo. */
  edit(ops: Op[], key?: string, mark?: unknown) {
    super.edit(ops, key, mark ?? this.mark());
  }
  /**
   * After an undo, restores the caret or the chosen stops. Otherwise, and after a redo, focuses the first stop that
   * changed.
   */
  protected undone(entry: Entry, redo: boolean) {
    this.rows.release();
    const n = this.view.stops.length;
    const m = entry.mark as Mark | undefined;
    if (m && !redo && 'range' in m) {
      const r = m.range;
      if (r.anchor < n && r.focus < n) return void this.updateComplete.then(() => this.rows.select(r));
    } else if (m && !redo && 'i' in m && m.i < n) return void this.focusField(m.i, m.field, m.offset);
    const row = entry.ops.find((o) => o.op === 'rows' || o.op === 'cells');
    const r = row && (row.op === 'rows' || row.op === 'cells') ? row.r : 0;
    const stops = this.view.stops;
    if (!stops.length) return void (this.cur = -1);
    const i = Math.max(
      0,
      stops.findIndex((s) => s.row >= r),
    );
    void this.focusField(stops[i] ? i : stops.length - 1, 'name', 'end');
  }

  /* ---------- the map ---------- */

  /** The Map switch. It also controls the map pictures of trips drawn elsewhere, such as on a slide. */
  toggleMap() {
    this.showMap = !this.showMap;
    setMapOn(this.showMap);
  }

  private async syncMap() {
    const el = this.querySelector<HTMLElement>('.trip-map');
    if (el !== this.mapEl) {
      this.dropMap();
      this.mapEl = el;
      if (el) await this.makeMap(el);
      return;
    }
    if (this.map && (this.drawn?.view !== this.view || this.drawn.sel !== this.selKey())) void this.drawPins();
  }
  private async makeMap(el: HTMLElement) {
    const ml = await maplibre();
    if (this.mapEl !== el || !el.isConnected) return;
    // The reader's likely country, until the map is fitted to the stops.
    const home = homeView(language(), navigator.languages ?? []);
    let map: ML.Map;
    try {
      map = new ml.Map({
        container: el,
        style: this.mapStyle || { version: 8, sources: {}, layers: [] },
        center: [home.lon, home.lat],
        zoom: Z(home.zoom),
        renderWorldCopies: true,
        attributionControl: { compact: false },
      });
    } catch {
      // No WebGL. The map stays blank, and the list still works.
      return;
    }
    // Wait, because a double tap zooms and must not add stops.
    map.on('click', (e) => {
      // A click on a pin also arrives here. The pin's own listener handles it.
      if ((e.originalEvent.target as Element).closest('.trip-pin')) return;
      clearTimeout(this.tapping);
      const p = e.lngLat.wrap();
      this.tapping = window.setTimeout(() => this.add(p.lat, p.lng), DOUBLE);
    });
    map.on('dblclick', () => clearTimeout(this.tapping));
    // Update which pins are out of view as the map moves.
    map.on('move', () => this.hidePins());
    map.on('resize', () => this.hidePins());
    this.map = map;
    this.refit = true;
    void this.drawPins();
    this.dispatchEvent(new Event('trip-map'));
  }
  /**
   * Where I am: asks the browser for the position once and centers the map there. If that fails, the map goes to the
   * reader's country (home.ts). The position is not stored.
   */
  locate() {
    const map = this.map;
    if (!map) return;
    const home = () => {
      if (this.map !== map) return;
      const h = homeView(language(), navigator.languages ?? []);
      map.jumpTo({ center: [h.lon, h.lat], zoom: Z(h.zoom) });
    };
    const geo = navigator.geolocation;
    if (!geo) return home();
    try {
      geo.getCurrentPosition((p) => this.map === map && map.jumpTo({ center: [p.coords.longitude, p.coords.latitude], zoom: Z(CITY) }), home, {
        timeout: 5000,
        maximumAge: 600000,
        enableHighAccuracy: false,
      });
    } catch {
      // An insecure page, where some browsers throw.
      home();
    }
  }
  private dropMap() {
    this.map?.remove();
    this.map = null;
    this.pins = [];
    this.drawn = null;
  }
  /** Whether a stop's pin is drawn as picked. */
  private isSel(i: number): boolean {
    return i === this.cur || this.rows.has(i);
  }
  private selKey(): string {
    return this.view.stops.map((_, i) => (this.isSel(i) ? 1 : 0)).join('');
  }
  /** Draws the pins and the line between them again. */
  private async drawPins() {
    const ml = await maplibre();
    const { map } = this;
    if (!map) return;
    const v = this.view;
    this.drawn = { view: v, sel: this.selKey() };
    // Remember which pin has the focus, to focus it again.
    const had = [...(this.mapEl?.querySelectorAll('.trip-pin') ?? [])].indexOf(document.activeElement as Element);
    if (had >= 0) this.pinFocus = had;
    for (const pin of this.pins) pin.remove();
    this.pins = v.stops.map((s, i) => {
      // The pin is 44px to a finger, with a smaller dot inside (style.css). It is a tab stop with the stop's name.
      const el = document.createElement('div');
      el.className = `trip-pin${this.isSel(i) ? ' sel' : ''}`;
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      el.setAttribute('aria-label', s.name || t('trip-stop-n', { n: i + 1 }));
      el.innerHTML = `<span>${i + 1}</span>`;
      const pin = new ml.Marker({ element: el, draggable: true }).setLngLat([s.lon, s.lat]).addTo(map);
      let dragged = false;
      pin.on('dragstart', () => (dragged = true));
      pin.on('dragend', () => {
        const p = pin.getLngLat().wrap();
        this.edit(setPlace(this.view, this.view.stops[i], p.lat, p.lng));
        this.cur = i;
      });
      // Ignore the click that ends a drag.
      el.addEventListener('click', () => (dragged ? (dragged = false) : this.pick(i, false)));
      el.addEventListener('keydown', (e) => this.onPinKey(e, i));
      if (this.pinFocus === i) el.focus({ preventScroll: true });
      return pin;
    });
    this.pinFocus = -1;
    this.drawRoute(v);
    if (this.refit) {
      this.refit = false;
      this.fit(false);
    }
    this.hidePins();
  }
  /** The line between the stops, added once the style has loaded. */
  private drawRoute(v: TripView) {
    const map = this.map;
    if (!map) return;
    const data = {
      type: 'Feature' as const,
      properties: {},
      geometry: { type: 'LineString' as const, coordinates: v.stops.length > 1 && v.linked ? v.stops.map((s) => [s.lon, s.lat]) : [] },
    };
    if (!map.isStyleLoaded()) return void map.once('load', () => this.map === map && this.drawRoute(this.view));
    const source = map.getSource('trip-route') as ML.GeoJSONSource | undefined;
    if (source) return source.setData(data);
    map.addSource('trip-route', { type: 'geojson', data });
    map.addLayer({
      id: 'trip-route',
      type: 'line',
      source: 'trip-route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#4f46e5', 'line-width': 4, 'line-opacity': 0.85 },
    });
  }
  /**
   * Makes pins outside the map's view inert, so that Tab and screen readers skip them. The focused pin stays
   * reachable. While presenting, every pin is inert.
   */
  private hidePins() {
    const map = this.map;
    const box = this.mapEl;
    if (!map || !box) return;
    const w = box.clientWidth;
    const h = box.clientHeight;
    for (const pin of this.pins) {
      const el = pin.getElement();
      const p = map.project(pin.getLngLat());
      const out = p.x < 0 || p.y < 0 || p.x > w || p.y > h;
      el.inert = this.presenting >= 0 || (out && el !== document.activeElement);
    }
  }
  /** Fits the map to the whole route. */
  fit(animate = true) {
    const map = this.map;
    const s = this.view.stops;
    if (!map || !s.length) return;
    if (s.length === 1) return void map[animate ? 'easeTo' : 'jumpTo']({ center: [s[0].lon, s[0].lat], zoom: Z(12) });
    const bounds = s.reduce((b, p) => b.extend([p.lon, p.lat]), new (this.ml()!.LngLatBounds)());
    map.fitBounds(bounds, { padding: 36, maxZoom: Z(16), animate });
  }
  /** The map library. It is loaded whenever there is a map. */
  private ml(): L | null {
    return loaded;
  }
  /* ---------- presenting ---------- */

  /**
   * Present: the map fills the screen and moves from stop to stop. A click, Space or the right arrow goes on, and
   * Escape ends.
   */
  async present() {
    if (!this.view.stops.length) return;
    this.showMap = true;
    this.presenting = 0;
    await this.updateComplete;
    // Wait for the map, which may still be loading.
    for (let n = 0; !this.map && this.mapEl && n < 100; n++) await new Promise((r) => setTimeout(r, 20));
    this.map?.resize();
    this.goStop(0);
    this.querySelector<HTMLElement>('.trip-present')?.focus({ preventScroll: true });
  }
  /** Moves to a stop and names it. It stops at the first and the last. */
  goStop(i: number) {
    const stops = this.view.stops;
    if (this.presenting < 0 || !stops.length) return;
    this.presenting = Math.max(0, Math.min(stops.length - 1, i));
    const s = stops[this.presenting];
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const zoom = Math.max(this.map?.getZoom() ?? 0, Z(10));
    if (still) this.map?.jumpTo({ center: [s.lon, s.lat], zoom });
    else this.map?.flyTo({ center: [s.lon, s.lat], zoom, duration: 1600 });
  }
  endPresenting() {
    if (this.presenting < 0) return;
    this.presenting = -1;
    void this.updateComplete.then(() => {
      this.map?.resize();
      this.fit(false);
      this.querySelector<HTMLElement>('.trip-bar .cmd-trip-present')?.focus();
    });
  }
  private onPresentKey = (e: KeyboardEvent) => {
    if (runKey(e, AT('show'), this)) e.stopPropagation();
  };
  private renderPresent() {
    const stops = this.view.stops;
    const s = stops[this.presenting];
    if (!s) return nothing;
    const n = stops.length;
    const leg = this.presenting > 0 && this.view.linked ? formatLeg(distanceKm(stops[this.presenting - 1], s), this.view.units) : '';
    return html`<div class="trip-present" role="dialog" aria-modal="true" tabindex="-1" aria-label=${t('trip-presenting-trip')} @keydown=${this.onPresentKey}>
      <div class="trip-present-words" aria-live="polite">
        <b>${t('common-n-of-count', { n: this.presenting + 1, count: n })} · ${s.name || `${s.lat}, ${s.lon}`}</b>
        ${s.note ? html`<span>${s.note}</span>` : nothing}
        ${leg ? html`<small>${leg}</small>` : nothing}
      </div>
      <div class="trip-present-ctl">
        <button type="button" class="to-btn to-tool" aria-label=${t('trip-stop-before')} title=${t('trip-stop-before')} ?disabled=${this.presenting === 0} @click=${() => this.goStop(this.presenting - 1)}>${icon(UI.up, 20)}</button>
        <button type="button" class="to-btn to-tool" aria-label=${t('trip-next-stop')} title=${t('trip-next-stop')} ?disabled=${this.presenting >= n - 1} @click=${() => this.goStop(this.presenting + 1)}>${icon(UI.down, 20)}</button>
        <button type="button" class="to-btn to-tool" aria-label=${t('common-stop-presenting')} title=${t('common-stop-presenting')} @click=${() => this.endPresenting()}>${icon(UI.close, 20)}</button>
      </div>
    </div>`;
  }

  /** Makes a stop current. `toMap` pans the map to it; otherwise its row is scrolled into view. */
  private pick(i: number, toMap = true) {
    const s = this.view.stops[i];
    if (!s) return;
    this.cur = i;
    if (toMap && this.map) this.map.jumpTo({ center: [s.lon, s.lat], zoom: Math.max(this.map.getZoom(), Z(11)) });
    if (!toMap) {
      this.panned = i;
      this.rows.choose(i);
      void this.updateComplete.then(() => reveal(this.querySelector(`.trip-stop[data-i="${i}"]`)));
    }
  }
  /** The focused pin, while its key's command runs. */
  pinAt = -1;
  /** The keys on a focused pin. Several nudges in a row are one undo step. */
  private onPinKey(e: KeyboardEvent, i: number) {
    if (!this.map || !this.view.stops[i]) return;
    this.pinAt = i;
    try {
      // Stop the map from panning on the same arrow key.
      if (runKey(e, AT('pin'), this)) e.stopPropagation();
    } finally {
      this.pinAt = -1;
    }
  }
  nudgePin(e: KeyboardEvent): boolean {
    const i = this.pinAt;
    const map = this.map;
    const s = this.view.stops[i];
    if (!map || !s) return false;
    const by = e.shiftKey ? NUDGE * 5 : NUDGE;
    const k = e.key;
    const d = k === 'ArrowLeft' ? [-by, 0] : k === 'ArrowRight' ? [by, 0] : k === 'ArrowUp' ? [0, -by] : k === 'ArrowDown' ? [0, by] : null;
    if (!d) return false;
    const p = map.project([s.lon, s.lat]);
    const to = map.unproject([p.x + d[0], p.y + d[1]]).wrap();
    this.cur = i;
    this.pinFocus = i;
    this.edit(setPlace(this.view, s, to.lat, to.lng), `place:${s.row}`);
    return true;
  }
  leavePin() {
    this.cur = -1;
    this.mapEl?.focus({ preventScroll: true });
  }

  /* ---------- the words ---------- */

  private stopEl(i: number): HTMLElement | null {
    return this.querySelector<HTMLElement>(`.trip-stop[data-i="${i}"]`);
  }
  private textOf(i: number, field: Field): ToText | null {
    return this.querySelector<ToText>(`.trip-stop[data-i="${i}"] to-text.trip-${field}`);
  }
  private fieldOf(el: Element | null): Field | null {
    const x = el?.closest?.('to-text');
    return x?.classList.contains('trip-name') ? 'name' : x?.classList.contains('trip-note') ? 'note' : null;
  }
  /** A name or note as its editor takes it: the draft while it matches the table, else the table's text. */
  private blocksFor(s: Stop, field: Field): Block[] {
    const key = `${field}:${s.row}`;
    let b = this.drafts.get(key);
    if (!b || words([b]).replace(/\s+/g, ' ').trim() !== s[field]) this.drafts.set(key, (b = plainBlock(s[field])));
    let a = this.ones.get(b);
    if (!a) this.ones.set(b, (a = [b]));
    return a;
  }
  private onOps(e: CustomEvent<TextOps>, i: number, field: Field) {
    e.stopPropagation();
    const s = this.view.stops[i];
    if (!s) return;
    const { ops, kind, before } = e.detail;
    const key = `${field}:${s.row}`;
    // The cells are plain text on one line, so read the edited words back without marks.
    const now = words(applyAll({ head: {}, blocks: this.blocksFor(s, field) }, ops).blocks);
    this.drafts.set(key, plainBlock(now));
    const mark: Mark = { i, field, offset: before ? before.focus.offset : 0 };
    this.edit(setText(this.doc, this.view, s, field, now), kind ? key : undefined, mark);
    this.requestUpdate();
  }
  /** Focuses the first stop's name, or the map when there are no stops. */
  async focusFirst() {
    await this.updateComplete;
    const x = this.view.stops.length ? this.textOf(0, 'name') : null;
    if (!x) {
      // Wait for MapLibre to create the map. With the map off, focus Insert.
      if (this.showMap) await maplibre();
      // The canvas is the map's tab stop, and MapLibre listens for keys on it.
      return (this.querySelector<HTMLElement>('.trip-map .maplibregl-canvas') ?? this.querySelector<HTMLElement>('.trip-map') ?? this.querySelector<HTMLElement>('to-insert button'))?.focus({
        preventScroll: true,
      });
    }
    this.cur = 0;
    await x.updateComplete;
    x.sel = caret(0, words(x.blocks).length);
  }
  /** The caret in a stop's name or note, once drawn. */
  private async focusField(i: number, field: Field, offset: number | 'end' = 'end') {
    this.cur = i;
    await this.updateComplete;
    const x = this.textOf(i, field);
    if (!x) return;
    await x.updateComplete;
    const len = words(x.blocks).length;
    x.sel = caret(0, offset === 'end' ? len : Math.min(offset, len));
    reveal(this.stopEl(i));
  }
  /** The caret's offset in a stop's name or note, or their length. */
  private caretIn(i: number, field: Field): number {
    const x = this.textOf(i, field);
    return x?.sel ? x.sel.focus.offset : words(x?.blocks ?? []).length;
  }
  /** Adds a stop after stop `after`: by default the current one, and null for the route's end. */
  private add(lat: number, lon: number, name = '', after: number | null = this.view.stops[this.cur] ? this.cur : null) {
    const ops = addStop(this.doc, this.view, lat, lon, name, after);
    if (!ops.length) return;
    this.edit(ops);
    this.cur = after === null ? this.view.stops.length - 1 : after + 1;
    // A stop tapped on the map has no name yet, so put the caret there.
    if (!name) void this.focusField(this.cur, 'name', 0);
  }
  /**
   * Enter in the name goes to the note. In the note it opens the search for the next stop, because a stop needs a
   * place.
   */
  private onEnter(i: number, field: Field) {
    if (field === 'name') return void this.focusField(i, 'note', 0);
    if (this.view.stops.length >= MAX_STOPS) return;
    this.findAfter = i;
    void this.openSearch();
  }
  /**
   * Backspace at the start of the words or Delete at their end. Removes a stop without a name and a note. Backspace
   * at the start of a note goes to the name.
   */
  private onExit(i: number, field: Field, dir: 'back' | 'forward') {
    const s = this.view.stops[i];
    if (!s) return;
    if (field === 'note' && dir === 'back') return void this.focusField(i, 'name', 'end');
    if (s.name || s.note || words(this.blocksFor(s, field)).length) return;
    this.edit(removeStops(this.view, [i]));
    const n = this.view.stops.length;
    if (!n) return void this.leave();
    if (dir === 'back' && i > 0) void this.focusField(i - 1, 'note', 'end');
    else void this.focusField(Math.min(i, n - 1), 'name', 0);
  }
  /** Alt+Up and Alt+Down: moves the stop and keeps the caret. */
  moveOne(i: number, by: -1 | 1, field: Field) {
    const ops = moveStops(this.doc, this.view, i, i + 1, by);
    if (!ops.length) return;
    const offset = this.caretIn(i, field);
    this.edit(ops);
    void this.focusField(i + by, field, offset);
  }
  /** Mod+D: copies the stop after itself, with the caret at the same place in the copy. */
  duplicateOne(i: number, field: Field) {
    const ops = duplicateStops(this.doc, this.view, i, i + 1);
    if (!ops.length) return;
    const offset = this.caretIn(i, field);
    this.edit(ops);
    void this.focusField(i + 1, field, offset);
  }
  /** The stop and field a key was typed in, while its command runs. */
  here: { i: number; field: Field } | null = null;
  private onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    // Mod+Alt+Enter presents, from anywhere in the editor.
    if (
      runKey(
        e,
        TRIP.filter((c) => c.id === 'trip.present'),
        this,
      )
    )
      return;
    const target = e.composedPath()[0] as HTMLElement;
    // The other keys apply only in a stop's words.
    if (target.closest?.('[popover], dialog')) return;
    const row = target.closest?.<HTMLElement>('.trip-stop');
    const field = this.fieldOf(target);
    if (!row || !field) return;
    const i = Number(row.dataset.i);
    if (!this.view.stops[i]) return;
    this.here = { i, field };
    try {
      runKey(e, AT('words'), this);
    } finally {
      this.here = null;
    }
  };
  /** Up and Down: the same field of the stop before or after. */
  stepStop(by: -1 | 1): boolean {
    const { i, field } = this.here!;
    if (!this.view.stops[i + by]) return false;
    void this.focusField(i + by, field, this.caretIn(i, field));
    return true;
  }
  /** The focus left the editor, so no stop is current. */
  private onFocusOut = (e: FocusEvent) => {
    const to = e.relatedTarget as Node | null;
    if (!to || !this.contains(to)) this.cur = -1;
  };
  /** With no stops left, focus Insert. */
  private leave() {
    this.cur = -1;
    void this.updateComplete.then(() => this.querySelector<HTMLElement>('to-insert button')?.focus({ preventScroll: true }));
  }

  /* ---------- chosen stops (kit/text/rows.ts) ---------- */

  private rowItems(): RowItem<number>[] {
    const host = this;
    return this.view.stops.map((_, i) => ({
      id: i,
      span: { from: i, to: i + 1 },
      get el() {
        return host.stopEl(i)!;
      },
    }));
  }
  /** Removes stops, by their places in the route, and puts the caret in the one before or after. */
  deleteStops(ids: number[]) {
    if (!ids.length) return;
    const first = Math.min(...ids);
    this.edit(removeStops(this.view, ids));
    const n = this.view.stops.length;
    if (!n) return this.leave();
    if (first > 0) void this.focusField(first - 1, 'name', 'end');
    else void this.focusField(0, 'name', 0);
  }
  private moveRange(from: number, to: number, by: -1 | 1): RowRange<number> | null {
    const r = this.rows.range;
    const ops = moveStops(this.doc, this.view, from, to, by);
    if (!r || !ops.length) return r;
    this.edit(ops);
    return { anchor: r.anchor + by, focus: r.focus + by };
  }
  /** Copies the chosen stops after themselves and chooses the copies. */
  private duplicateRange(from: number, to: number): RowRange<number> | null {
    const r = this.rows.range;
    const ops = duplicateStops(this.doc, this.view, from, to);
    if (!r || !ops.length) return r;
    this.edit(ops);
    return { anchor: r.anchor + to - from, focus: r.focus + to - from };
  }
  /** Puts a dragged stop after another. The caret follows it. */
  private dropAfter(i: number, to: number) {
    const p = putAfter(this.doc, this.view, i, to);
    if (!p.ops.length) return;
    this.edit(p.ops);
    void this.focusField(p.at, 'name', 'end');
  }

  /* ---------- the clipboard ---------- */

  /** Stops for the clipboard, as a table in TLO and in the suite's HTML. */
  private clip(from: number, to: number): Clip {
    const table = stopsTable(this.view, from, to);
    return { text: write({ head: {}, blocks: [table] }), html: docToHtml([table]) };
  }
  /** The places in pasted data: the suite's HTML or plain text read as TLO, other HTML converted. */
  private placesOf(data: Clip) {
    const ours = data.html.includes(`content="${GENERATOR}"`);
    const fromHtml = !ours && data.html.trim() ? placesIn({ head: {}, blocks: htmlToBlocks(data.html) }) : [];
    return fromHtml.length ? fromHtml : placesIn(parse(clipText(data)));
  }
  /**
   * A paste into a stop's words. Places become stops after it, and other words are left to the words' editor. The
   * rows controller handles a paste onto chosen stops.
   */
  private onPaste = (e: ClipboardEvent) => {
    const el = e.target as HTMLElement;
    const dt = e.clipboardData;
    if (!dt || this.rows.range || !el.closest?.('to-text') || el.closest('dialog, [popover]')) return;
    const row = el.closest<HTMLElement>('.trip-stop');
    if (!row) return;
    const { text, html } = pasted(dt);
    const mine = lastCopied();
    const data = { text, html: html || (mine?.text === text ? mine.html : '') };
    if (!this.placesOf(data).length) return;
    e.preventDefault();
    e.stopPropagation();
    this.pasteData(data, { after: Number(row.dataset.i) });
  };
  /** Adds pasted places as stops, with the caret at the end of the last one's name. */
  private pasteData(data: Clip, at: { replace: [number, number] } | { after: number | null }) {
    const r = pasteStops(this.doc, this.view, this.placesOf(data), at);
    if (!r) return;
    this.edit(r.ops);
    this.fit();
    this.rows.release();
    void this.focusField(r.at + r.n - 1, 'name', 'end');
  }

  /* ---------- finding a place by name ---------- */

  async openSearch() {
    this.found = null;
    const d = this.querySelector<ToDialog>('to-dialog.trip-find');
    await d?.show();
    this.querySelector<HTMLInputElement>('.trip-find input[type=search]')?.focus();
  }
  private async search(e: Event) {
    e.preventDefault();
    const q = this.query.trim();
    if (!q || this.searching) return;
    this.searching = true;
    try {
      // Nominatim's usage policy requires a request to identify the application. Send the site's origin as the
      // referrer, never the page's path or its "#", which holds the document.
      const res = await fetch(`${SEARCH}?format=jsonv2&limit=6&q=${encodeURIComponent(q)}`, { headers: { Accept: 'application/json' }, referrerPolicy: 'strict-origin' });
      const rows = (await res.json()) as { name?: string; display_name: string; lat: string; lon: string }[];
      this.found = rows.map((r) => ({ name: r.name || r.display_name.split(',')[0], detail: r.display_name, lat: parseFloat(r.lat), lon: parseFloat(r.lon) }));
    } catch {
      this.found = 'failed';
    } finally {
      this.searching = false;
    }
  }
  private choose(p: Place) {
    this.querySelector<ToDialog>('to-dialog.trip-find')?.close();
    this.query = '';
    this.found = null;
    this.add(p.lat, p.lon, p.name, this.findAfter);
    this.fit();
    if (this.view.stops[this.cur]) void this.focusField(this.cur, 'note', 0);
  }

  /* ---------- the bar ---------- */

  /** Whether the map is loaded and shown. */
  get hasMap(): boolean {
    return !!this.map;
  }
  /** Insert ▾: finds a place by name, to add after the current stop. */
  findPlace() {
    this.findAfter = this.view.stops[this.cur] ? this.cur : null;
    void this.openSearch();
  }
  /** Insert ▾: adds a stop at the map's center, after the current one. */
  addAtMiddle() {
    const c = this.map?.getCenter().wrap();
    if (c) this.add(c.lat, c.lng, '', this.view.stops[this.cur] ? this.cur : null);
  }
  /** Shows the first chosen stop on the map. */
  showChosen() {
    const s = this.rows.span();
    if (s) this.pick(s.from);
  }

  /* ---------- drawing ---------- */

  private leg(i: number) {
    const v = this.view;
    if (!i || !v.linked) return nothing;
    const d = formatLeg(distanceKm(v.stops[i - 1], v.stops[i]), v.units);
    return html`<span class="trip-leg">${v.units === 'h' ? t('trip-about-time-by-car', { time: d }) : d}</span>`;
  }
  private wordsBox(s: Stop, i: number, field: Field) {
    const n = i + 1;
    return html`<to-text
      class="trip-${field}"
      shape="line"
      no-bubble
      .blocks=${this.blocksFor(s, field)}
      label=${field === 'name' ? t('trip-name-of-stop-n', { n }) : t('trip-note-for-stop-n', { n })}
      placeholder=${field === 'name' ? t('common-name') : t('common-note')}
      @text-ops=${(e: CustomEvent<TextOps>) => this.onOps(e, i, field)}
      @text-enter=${(e: Event) => (e.stopPropagation(), this.onEnter(i, field))}
      @text-exit=${(e: CustomEvent<{ dir: 'back' | 'forward' }>) => (e.stopPropagation(), this.onExit(i, field, e.detail.dir))}
      @text-selectall=${(e: Event) => (e.stopPropagation(), this.rows.selectAll())}
    ></to-text>`;
  }
  /**
   * A tap on a stop's row outside its words chooses the stop, as a tap on its number does. The rows controller
   * handles the number.
   */
  private rowTap(i: number, e: MouseEvent) {
    const target = e.target as HTMLElement;
    if (target.closest?.('to-text, button, input, a, [popover], dialog')) return;
    this.rows.choose(i, e.shiftKey);
  }
  private row(s: Stop, i: number) {
    const n = i + 1;
    const ranged = this.rows.has(i);
    const label = t('trip-stop-n-tap-chooses-it', { n });
    return html`<li class="trip-stop ${i === this.cur ? 'sel' : ''} ${ranged ? 'ranged' : ''} ${this.rows.drag?.id === i ? 'dragging' : ''}" data-i=${i} @focusin=${() => (this.cur = i)} @click=${(e: MouseEvent) => this.rowTap(i, e)}>
      ${this.leg(i)}
      <button type="button" class="trip-n to-rows-handle" aria-pressed=${String(ranged)} aria-label=${label} title=${label}>${n}</button>
      <div class="trip-fields">${this.wordsBox(s, i, 'name')}${this.wordsBox(s, i, 'note')}</div>
    </li>`;
  }
  private findBody() {
    return html`<form class="trip-find-form" role="search" @submit=${(e: Event) => this.search(e)}>
        <input type="search" enterkeyhint="search" autocomplete="off" aria-label=${t('trip-find-place')} placeholder=${t('trip-town-address-museum')} .value=${this.query} @input=${(e: Event) => (this.query = (e.target as HTMLInputElement).value)} />
        <button type="submit" class="to-btn" ?disabled=${!this.query.trim() || this.searching}>${icon(UI.search)}<span>${t('trip-search')}</span></button>
      </form>
      <p class="to-hint">${t('trip-searching-sends-words-you-type')}</p>
      ${this.searching ? html`<p class="to-hint" role="status">${t('trip-searching')}</p>` : nothing}
      ${
        this.found
          ? this.found !== 'failed' && this.found.length
            ? html`<ul class="trip-found" aria-label=${t('trip-places-found')}>
              ${this.found.map((p) => html`<li><button type="button" @click=${() => this.choose(p)}><b>${p.name}</b><span>${p.detail}</span></button></li>`)}
            </ul>`
            : html`<p class="to-hint" role="status">${this.found === 'failed' ? t('search-failed') : t('trip-nothing-found')}</p>`
          : nothing
      }`;
  }
  render() {
    const v = this.view;
    const n = v.stops.length;
    const total = n > 1 && v.linked ? formatLeg(routeKm(v.stops), v.units) : '';
    return html`${
      this.readOnly
        ? nothing
        : html`<to-bar class="trip-bar">
            ${cmdBar([[TRIP, this]])}
            <span class="to-hint trip-count">${t('trip-n-stops', { n })}${total ? html` · <b>${total}</b>` : nothing}</span>
            ${this.undoTools()}
          </to-bar>`
    }
      <div class="trip ${this.showMap ? '' : 'no-map'} ${this.presenting >= 0 ? 'presenting' : ''}">
        ${
          this.showMap
            ? html`<div class="trip-side">
              <div class="trip-map" data-spatial role="region" aria-label=${t('trip-map-tap-to-add-stop')}></div>
              <p class="to-hint trip-privacy">${t('trip-map-comes-from-openfreemap')} ${n ? nothing : t('trip-your-location-is-asked-for')}</p>
            </div>`
            : nothing
        }
        ${
          n
            ? html`<ol class="trip-stops" tabindex="-1" aria-label=${t('trip-stops')}>${v.stops.map((s, i) => this.row(s, i))}</ol>`
            : html`<div class="trip-empty">${this.showMap ? html`<p class="to-hint">${t('trip-tap-map-to-add-first')}</p>` : nothing}${this.readOnly ? nothing : btn({ label: t('trip-find-place'), icon: UI.search, does: () => this.findPlace() })}</div>`
        }
      </div>
      ${this.presenting >= 0 ? this.renderPresent() : this.rows.renderContext()}
      <to-dialog class="trip-find" heading=${t('trip-place-by-name')} .body=${this.findBody()}></to-dialog>`;
  }
}
if (!customElements.get(tag)) customElements.define(tag, ToTripEditor);

declare global {
  interface HTMLElementTagNameMap {
    'to-trip-editor': ToTripEditor;
  }
}
