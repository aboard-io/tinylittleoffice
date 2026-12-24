/**
 * The separator that this person's spreadsheet program expects in a CSV: a semicolon where the decimal mark is a
 * comma (most of Europe and South America), as Excel uses there, and a comma elsewhere. Intl gives the locale's
 * decimal mark.
 */
export const csvSeparator = (): string => (new Intl.NumberFormat().formatToParts(1.5).find((p) => p.type === 'decimal')?.value === ',' ? ';' : ',');
const csvCell = (s: string, sep: string) => (s.includes(sep) || /["\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s);
/** Rows as CSV. With a semicolon as the separator, numbers are written with a decimal comma. */
export const csv = (rows: (string | number)[][], sep = ',') =>
  rows.length ? rows.map((r) => r.map((c) => csvCell(sep === ';' && /^-?\d+\.\d+$/.test(String(c)) ? String(c).replace('.', ',') : String(c), sep)).join(sep)).join('\r\n') + '\r\n' : '';
