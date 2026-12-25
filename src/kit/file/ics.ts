/**
 * Writes iCalendar text (RFC 5545) for any app with dates. Lines end with CRLF and are folded at 75 octets of UTF-8,
 * without splitting a character. A continuation starts with a space. No DOM.
 */

/** A TEXT value: backslashes, semicolons and commas escaped, a newline as \n, and no other control characters. */
export const icsText = (s: string) =>
  s
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
/** "2027-03-01" as a DATE value: 20270301. */
export const icsDate = (iso: string) => iso.replace(/-/g, '');
/** A time in ms as a UTC DATE-TIME: 20270301T100000Z. */
export const icsStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

/** A time on a zone's own clock, in ms as if that clock were UTC: 20270301T100000. */
const icsClock = (ms: number) => icsStamp(ms).slice(0, 15);
/** A property with a time on a zone's own clock: DTSTART;TZID=Europe/London:20270301T100000. */
export const icsLocal = (name: string, zone: string, ms: number) => `${name};TZID=${/[:;,]/.test(zone) ? `"${zone}"` : zone}:${icsClock(ms)}`;

/** A clock change: the instant in ms, and the offsets from UTC before and after it, in minutes. */
export interface ZoneChange {
  at: number;
  from: number;
  to: number;
}
/** The VTIMEZONE of a zone. Its first change, with the same offset before and after, is where the zone starts. */
export function vtimezone(zone: string, changes: ZoneChange[]): string[] {
  const offset = (min: number) => `${min < 0 ? '-' : '+'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}${String(Math.abs(min) % 60).padStart(2, '0')}`;
  const lines = ['BEGIN:VTIMEZONE', `TZID:${zone}`];
  // The changes between the same two offsets are one component.
  for (const { from, to } of new Map(changes.map((c) => [`${c.from} ${c.to}`, c])).values()) {
    const kind = to > from ? 'DAYLIGHT' : 'STANDARD';
    const at = changes.filter((c) => c.from === from && c.to === to).map((c) => icsClock(c.at + from * 60000));
    lines.push(`BEGIN:${kind}`, `DTSTART:${at[0]}`, `TZOFFSETFROM:${offset(from)}`, `TZOFFSETTO:${offset(to)}`, ...(at.length > 1 ? [`RDATE:${at.join(',')}`] : []), `END:${kind}`);
  }
  return [...lines, 'END:VTIMEZONE'];
}

/** A content line, folded if it is over the limit. */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  let out = '';
  let width = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    // 73, so that a continuation's space fits within the 75 octets.
    if (width + n > 73) {
      out += '\r\n ';
      width = 1;
    }
    out += ch;
    width += n;
  }
  return out;
}

/** A calendar of components, each the lines of one VTIMEZONE, VEVENT or VTODO from BEGIN to END. */
export function vcalendar(components: string[][], product = 'Calendar'): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//TinyLittleOffice//${product}//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...components.flat(), 'END:VCALENDAR'];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
