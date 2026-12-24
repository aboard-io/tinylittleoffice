/**
 * Writes iCalendar text (RFC 5545) for any app with dates. Lines end with CRLF and are folded at 75 octets of UTF-8,
 * without splitting a character. A continuation starts with a space. No DOM.
 */

/** A TEXT value: backslashes, semicolons and commas escaped, and a newline as \n. */
export const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
/** "2027-03-01" as a DATE value: 20270301. */
export const icsDate = (iso: string) => iso.replace(/-/g, '');
/** A time in ms as a UTC DATE-TIME: 20270301T100000Z. */
export const icsStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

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

/** A calendar of components, each the lines of one VEVENT or VTODO from BEGIN to END. */
export function vcalendar(components: string[][], product = 'Calendar'): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//TinyLittleOffice//${product}//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...components.flat(), 'END:VCALENDAR'];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}
