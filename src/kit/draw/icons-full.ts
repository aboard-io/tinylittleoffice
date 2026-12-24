/**
 * Adds the rest of Lucide (about 1,800 icons) to LIBRARY (kit/draw/icons.ts), under Lucide's own kebab-case names. It
 * is imported lazily, by loadIcons() when a document names an icon outside the starter set, or with the picker
 * (icons-picker.ts). In the built site it is part of the app file.
 */
import { icons } from 'lucide';
import { addIcons, fullJoined } from './icons.ts';

/** "ChartColumn" as a document names it: "chart-column". */
export const kebab = (name: string) =>
  name
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .replace(/([a-z])([A-Z0-9])/g, '$1-$2')
    .replace(/([0-9])([A-Z])/g, '$1-$2')
    .toLowerCase();

/** The names added. A starter icon's short name keeps its own icon. */
export const allIcons: string[] = addIcons(Object.fromEntries(Object.entries(icons).map(([name, node]) => [kebab(name), node])));
fullJoined();
