/**
 * The separator that this person's spreadsheet program expects in a CSV: a semicolon where the decimal mark is a
 * comma (most of Europe and South America), as Excel uses there, and a comma elsewhere. Intl gives the locale's
 * decimal mark.
 */
export const csvSeparator = (): string => (new Intl.NumberFormat().formatToParts(1.5).find((p) => p.type === 'decimal')?.value === ',' ? ';' : ',');
/**
 * Words that a spreadsheet would read as a formula, with an apostrophe in front, as asWords writes them in a sheet. After a
 * "+" or "-" only words with "(", "!" or "|" are, so phone numbers stay as they are. Words that already have an
 * apostrophe there get one more, so taking one off gives the words back.
 */
const asText = (s: string) => (/^'*(?:[=@\t\r]|[+-][^]*[(!|])/.test(s) ? `'${s}` : s);
const csvCell = (s: string, sep: string) => (s.includes(sep) || /["\r\n]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s);
/** Rows as CSV. With a semicolon as the separator, numbers are written with a decimal comma. */
export const csv = (rows: (string | number)[][], sep = ',') =>
  rows.length ? rows.map((r) => r.map((c) => csvCell(sep === ';' && /^-?\d+\.\d+$/.test(String(c)) ? String(c).replace('.', ',') : asText(String(c)), sep)).join(sep)).join('\r\n') + '\r\n' : '';
