/**
 * Icons from Lucide, as inline SVG. UI is the set the interface uses, and an app's own icon is a Lucide node too
 * (AppDef.icon).
 *
 * A document can name any Lucide icon (":rocket Launch" in a drawing, ":rocket:" in words). LIBRARY starts with a set
 * under short names, which is drawn at once and under node. The rest is one lazy import (icons-full.ts) under
 * Lucide's own names. Drawing is synchronous, so onIcons() tells whoever drew an unknown name to draw again after the
 * import, and a caller that needs the icons first, such as an export, awaits ensureIcons(iconNames(doc)).
 */
import { svg, type TemplateResult } from 'lit/html.js';
import { unsafeSVG } from 'lit/directives/unsafe-svg.js';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FilePlus2,
  FileText,
  Folder,
  Globe,
  HardDrive,
  Heading1,
  Heading2,
  Highlighter,
  Image,
  IndentDecrease,
  IndentIncrease,
  Info,
  Italic,
  Keyboard,
  Languages,
  LayoutGrid,
  Link,
  List,
  ListOrdered,
  Menu,
  Minus,
  Moon,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Redo2,
  Search,
  Share2,
  ShieldCheck,
  Smile,
  Strikethrough,
  Sun,
  SunMoon,
  Superscript,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Unlink,
  X,
  LockOpen,
  KeyRound,
  Upload,
  GitCompare,
  Code,
  Play,
  Send,
  // The starter library.
  Rocket,
  Lightbulb,
  Target,
  TrendingUp,
  TrendingDown,
  BarChart3,
  PieChart,
  Users,
  User,
  Heart,
  Star,
  Flag,
  Mail,
  Phone,
  Clock,
  MapPin,
  Home,
  Building2,
  Briefcase,
  DollarSign,
  ShoppingCart,
  Gift,
  Coffee,
  Cloud,
  Zap,
  Flame,
  Leaf,
  Trees,
  Mountain,
  Car,
  Plane,
  Bike,
  Camera,
  Music,
  Book,
  Bookmark,
  GraduationCap,
  Megaphone,
  MessageCircle,
  Bell,
  Settings,
  Wrench,
  Hammer,
  Shield,
  Lock,
  Key,
  Compass,
  Map as MapIcon,
  Puzzle,
  Trophy,
  Award,
  Frown,
  ThumbsUp,
  ThumbsDown,
  AlertTriangle,
  CircleCheck,
  CircleX,
  HelpCircle,
  Package,
  Truck,
  Database,
  Server,
  Laptop,
  Smartphone,
  Scissors,
  Paintbrush,
  Palette,
  Film,
  Headphones,
  Gamepad2,
  Dumbbell,
  Apple,
  Pizza,
  Beer,
  Baby,
  Dog,
  Cat,
  Bird,
  Fish,
  Bug,
  Flower2,
  type IconNode,
} from 'lucide';

export type { IconNode };

export const UI = {
  alignCenter: AlignCenter,
  alignJustify: AlignJustify,
  alignLeft: AlignLeft,
  alignRight: AlignRight,
  bold: Bold,
  calendar: Calendar,
  check: Check,
  down: ChevronDown,
  up: ChevronUp,
  keys: Keyboard,
  minus: Minus,
  play: Play,
  copy: Copy,
  download: Download,
  open: ExternalLink,
  view: Eye,
  insert: FilePlus2,
  text: FileText,
  folder: Folder,
  globe: Globe,
  device: HardDrive,
  heading1: Heading1,
  heading: Heading2,
  highlight: Highlighter,
  image: Image,
  outdent: IndentDecrease,
  indent: IndentIncrease,
  info: Info,
  help: HelpCircle,
  italic: Italic,
  language: Languages,
  home: LayoutGrid,
  link: Link,
  list: List,
  listOrdered: ListOrdered,
  menu: Menu,
  moon: Moon,
  pen: Pencil,
  plus: Plus,
  print: Printer,
  qr: QrCode,
  redo: Redo2,
  search: Search,
  share: Share2,
  shield: ShieldCheck,
  icon: Smile,
  strike: Strikethrough,
  sun: Sun,
  auto: SunMoon,
  footnote: Superscript,
  table: Table2,
  trash: Trash2,
  underline: Underline,
  undo: Undo2,
  unlink: Unlink,
  close: X,
  lock: Lock,
  unlock: LockOpen,
  private: Shield,
  key: KeyRound,
  upload: Upload,
  compare: GitCompare,
  code: Code,
  mail: Mail,
  post: Send,
} as const;

/**
 * The icons a document can name. It has the starter set, whose keywords for suggestions are in icons-search.ts, and
 * the other Lucide icons after the full library has loaded.
 */
export const LIBRARY: Record<string, IconNode> = {
  rocket: Rocket,
  lightbulb: Lightbulb,
  target: Target,
  'trending-up': TrendingUp,
  'trending-down': TrendingDown,
  'bar-chart': BarChart3,
  'pie-chart': PieChart,
  users: Users,
  user: User,
  heart: Heart,
  star: Star,
  flag: Flag,
  globe: Globe,
  mail: Mail,
  phone: Phone,
  calendar: Calendar,
  clock: Clock,
  'map-pin': MapPin,
  home: Home,
  building: Building2,
  briefcase: Briefcase,
  dollar: DollarSign,
  cart: ShoppingCart,
  gift: Gift,
  coffee: Coffee,
  sun: Sun,
  moon: Moon,
  cloud: Cloud,
  zap: Zap,
  flame: Flame,
  leaf: Leaf,
  trees: Trees,
  mountain: Mountain,
  car: Car,
  plane: Plane,
  bike: Bike,
  camera: Camera,
  music: Music,
  book: Book,
  bookmark: Bookmark,
  graduation: GraduationCap,
  megaphone: Megaphone,
  message: MessageCircle,
  bell: Bell,
  settings: Settings,
  wrench: Wrench,
  hammer: Hammer,
  shield: Shield,
  lock: Lock,
  key: Key,
  search: Search,
  compass: Compass,
  map: MapIcon,
  idea: Lightbulb,
  puzzle: Puzzle,
  trophy: Trophy,
  award: Award,
  smile: Smile,
  frown: Frown,
  'thumbs-up': ThumbsUp,
  'thumbs-down': ThumbsDown,
  warning: AlertTriangle,
  check: CircleCheck,
  x: CircleX,
  info: Info,
  help: HelpCircle,
  package: Package,
  truck: Truck,
  database: Database,
  server: Server,
  laptop: Laptop,
  phone2: Smartphone,
  printer: Printer,
  scissors: Scissors,
  brush: Paintbrush,
  palette: Palette,
  film: Film,
  headphones: Headphones,
  gamepad: Gamepad2,
  dumbbell: Dumbbell,
  apple: Apple,
  pizza: Pizza,
  beer: Beer,
  baby: Baby,
  dog: Dog,
  cat: Cat,
  bird: Bird,
  fish: Fish,
  bug: Bug,
  flower: Flower2,
};

/** Adds icons by name (the full library). A name already taken keeps its icon. Returns the names added. */
export function addIcons(more: Record<string, IconNode>): string[] {
  const added: string[] = [];
  for (const [name, node] of Object.entries(more)) {
    if (Object.hasOwn(LIBRARY, name)) continue;
    LIBRARY[name] = node;
    added.push(name);
  }
  return added;
}

/* ---------- the rest of Lucide, once ---------- */

let full: Promise<void> | null = null;
let joined = false;
const listeners = new Set<() => void>();

/** Called by icons-full.ts when the rest of Lucide has been added. Those waiting then draw again. */
export function fullJoined() {
  if (joined) return;
  joined = true;
  for (const f of [...listeners]) f();
}
/** Whether all of Lucide has loaded, so that a name still unknown is not an icon. */
export const iconsComplete = () => joined;
/** Loads the rest of Lucide, once. It does not reject: if the import fails, the names stay unknown. */
export function loadIcons(): Promise<void> {
  if (joined) return Promise.resolve();
  return (full ??= import('./icons-full.ts').then(
    () => fullJoined(),
    () => void (full = null),
  ));
}
/** Calls `f` when the rest of Lucide has loaded. Returns the function that stops it. */
export function onIcons(f: () => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}
/** Resolves when these names can be drawn. Loads the rest of Lucide only if one is unknown. */
export function ensureIcons(names: Iterable<string>): Promise<void> {
  if (joined) return Promise.resolve();
  for (const n of names) if (!Object.hasOwn(LIBRARY, n)) return loadIcons();
  return Promise.resolve();
}
/**
 * The icon names in a document's text, each once: ":name:" in words, and ":name" at the start of a drawing's label. A
 * colon after a letter or digit ("10:30", "a:b") does not count. A word mistaken for a name only costs a lazy load.
 */
export function iconNames(doc: string): string[] {
  const out = new Set<string>();
  for (const m of doc.matchAll(/(?<![A-Za-z0-9]):([a-z][a-z0-9-]*)(?=:|\s|$)/gm)) out.add(m[1]);
  return [...out];
}

/** Whether the picker returned an icon's name ("car-front") and not an emoji. */
export const isIconName = (s: string): boolean => /^[a-z][a-z0-9-]*$/.test(s);

/** The icon with a name, or undefined if there is none. */
/** Own properties only, so that ":constructor:" is not an icon. */
export const iconNamed = (name: string): IconNode | undefined => (Object.hasOwn(LIBRARY, name) ? LIBRARY[name] : undefined);

function attrs(a: Record<string, string | number | undefined>): string {
  return Object.entries(a)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, '&quot;')}"`)
    .join(' ');
}

/** The inner markup of an icon, cached per icon. */
const inners = new WeakMap<IconNode, string>();
export const iconInner = (node: IconNode): string => {
  let inner = inners.get(node);
  if (inner === undefined) inners.set(node, (inner = node.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join('')));
  return inner;
};

/**
 * An icon as an inline <svg>, hidden from screen readers because its button or line has the words. Cached per icon,
 * size and class. `size` is in sixteenths of the scale around it (--i, kit.css .to-icon), which differs between the
 * nav and the document.
 */
const drawn = new WeakMap<IconNode, Map<string, TemplateResult>>();
export function icon(node: IconNode, size = 20, cls = ''): TemplateResult {
  let sizes = drawn.get(node);
  if (!sizes) drawn.set(node, (sizes = new Map()));
  const key = `${size} ${cls}`;
  let made = sizes.get(key);
  if (!made) {
    made = svg`<svg xmlns="http://www.w3.org/2000/svg" width=${size} height=${size} style=${`--i:${size / 16}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="to-icon ${cls}" aria-hidden="true">${unsafeSVG(iconInner(node))}</svg>`;
    sizes.set(key, made);
  }
  return made;
}

/** An icon in an SVG page, at x, y, `size` wide. A large one has a thinner line. */
export const iconGlyph = (node: IconNode, x: number, y: number, size: number, color: string): string =>
  `<g transform="translate(${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}) scale(${Math.round((size / 24) * 1000) / 1000})" fill="none" stroke="${color}" stroke-width="${size > 40 ? 1.6 : 2}" stroke-linecap="round" stroke-linejoin="round">${iconInner(node)}</g>`;

/** An icon by name in an SVG page, or '' for an unknown name. */
export const glyphNamed = (name: string, x: number, y: number, size: number, color: string): string => {
  const node = iconNamed(name);
  return node ? iconGlyph(node, x, y, size, color) : '';
};
