/**
 * Where the map of an empty trip opens: the country of the site's language. A region in the browser's languages wins
 * (es-AR is Argentina); otherwise it is the country with most of the language's speakers. English without a region,
 * the United States and unknown languages open on New York City. Nothing is requested from the device or the network.
 */
import { COUNTRIES } from './countries.ts';

/** A city's zoom, for New York City and for the device's position. */
export const CITY = 12;
// Zooms here are for 256px tiles. MapLibre's are 512px, so the editor subtracts one (maplibre.ts `Z`).
/** New York City: City Hall. */
export const NYC = { lat: 40.7128, lon: -74.006, zoom: CITY };

/** Each language's country, by the code of its file in src/i18n/. */
export const HOMES: Record<string, string> = {
  ar: 'EG',
  bn: 'BD',
  de: 'DE',
  es: 'MX',
  fr: 'FR',
  he: 'IL',
  hi: 'IN',
  ht: 'HT',
  it: 'IT',
  ja: 'JP',
  ko: 'KR',
  nl: 'NL',
  pl: 'PL',
  'pt-br': 'BR',
  ru: 'RU',
  uk: 'UA',
  ur: 'PK',
  // Yiddish opens on New York City, where many of its readers live.
  yi: 'US',
  'zh-hans': 'CN',
  'zh-hant': 'TW',
};

export interface View {
  lat: number;
  lon: number;
  zoom: number;
}

/** A tag's language, script and region (zh-TW is written in Hant), or null for an invalid tag. */
function parts(tag: string): { language: string; script: string; region: string } | null {
  try {
    const loc = new Intl.Locale(tag);
    return { language: loc.language, script: loc.maximize().script ?? '', region: loc.region ?? '' };
  } catch {
    return null;
  }
}

/**
 * The code of the country to open on: the first region in `locales` for the site's language, else the language's own
 * country. '' for none.
 */
export function homeCountry(language: string, locales: readonly string[]): string {
  const site = parts(language);
  if (!site) return '';
  for (const tag of locales) {
    const p = parts(tag);
    // The script must match too: zh-CN does not fit a site in Traditional Chinese.
    if (!p || p.language !== site.language || p.script !== site.script) continue;
    if (p.region) return COUNTRIES[p.region] ? p.region : (HOMES[language.toLowerCase()] ?? '');
    break;
  }
  return HOMES[language.toLowerCase()] ?? '';
}

/**
 * Where the map opens: the whole country, or New York City when the country is unknown or is the United States, which
 * is too large to be useful.
 */
export function homeView(language: string, locales: readonly string[]): View {
  const code = homeCountry(language, locales);
  const c = code && code !== 'US' ? COUNTRIES[code] : undefined;
  return c ? { lat: c[0], lon: c[1], zoom: c[2] } : { ...NYC };
}
