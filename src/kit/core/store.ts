/**
 * Everything the site keeps on the device goes through here. By default settings live in memory for the visit and
 * nothing is written. With Save in browser on, they go to localStorage; turning it off removes them. The choice
 * itself is written only when it is on.
 *
 * The size of everything (kit/ui/zoom.ts) and the theme (kit/ui/theme.ts) are kept on the device either way, since
 * they hold nothing of a document. Forget everything removes them too. The language is not stored: the link carries
 * it (kit/core/i18n.ts).
 */
const KEEP = 'tinyoffice.keep';
const memory = new Map<string, string>();
/** Preferences kept on the device whether or not Save in browser is on. */
const DEVICE = ['tinyoffice.size', 'to-theme'];
/** The keys this site clears when Save in browser is turned off. Other localStorage keys are not ours. */
const ours = (k: string) => k !== KEEP && !DEVICE.includes(k) && k.startsWith('tinyoffice.');

function local(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/** Whether Save in browser is on. */
export function keeping(): boolean {
  return local()?.getItem(KEEP) === '1';
}

export const store = {
  get(key: string): string | null {
    return keeping() || DEVICE.includes(key) ? (local()?.getItem(key) ?? null) : (memory.get(key) ?? null);
  },
  /** Returns false when the browser's storage is full, and then the old value stays. */
  set(key: string, value: string): boolean {
    if (!keeping() && !DEVICE.includes(key)) memory.set(key, value);
    else
      try {
        local()?.setItem(key, value);
      } catch {
        return false;
      }
    return true;
  },
  remove(key: string) {
    if (keeping() || DEVICE.includes(key)) local()?.removeItem(key);
    else memory.delete(key);
  },
  /** Every key of ours that has a value. */
  keys(): string[] {
    const l = local();
    const device = DEVICE.filter((k) => l?.getItem(k) != null);
    if (!keeping()) return [...memory.keys(), ...device];
    return l ? [...Object.keys(l).filter(ours), ...device] : [];
  },
};

/**
 * A preference that belongs to a page holding an editor (kit/ui/theme.ts `keepThemeAt`, kit/ui/zoom.ts `keepSizeAt`).
 * It is kept under the page's key whatever Save in browser says, or in memory when the key is null.
 */
export function prefAt(key: string | null) {
  const mine = new Map<string, string>();
  return {
    get: (): string | null => (key === null ? (mine.get('') ?? null) : (local()?.getItem(key) ?? null)),
    set: (value: string) => void (key === null ? mine.set('', value) : local()?.setItem(key, value)),
    remove: () => void (key === null ? mine.delete('') : local()?.removeItem(key)),
  };
}

/**
 * Turns Save in browser on, keeping what the visit has set so far, or off, clearing the device and memory, the size
 * and the theme included. If those two are changed later they are written again.
 */
export function setKeeping(on: boolean) {
  const l = local();
  if (!l) return;
  if (on) {
    l.setItem(KEEP, '1');
    for (const [k, v] of memory) l.setItem(k, v);
    memory.clear();
  } else {
    for (const k of Object.keys(l).filter(ours)) l.removeItem(k);
    for (const k of DEVICE) l.removeItem(k);
    memory.clear();
    l.removeItem(KEEP);
  }
}
