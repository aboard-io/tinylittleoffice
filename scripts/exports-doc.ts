/**
 * Writes docs/exports.md from the apps' definitions: the files a document can be saved as (the kit's formats and each
 * app's `exports`) and the other apps it opens in (`handoffs`).
 *
 *   node scripts/exports-doc.ts           write docs/exports.md
 *   node scripts/exports-doc.ts --check   write nothing; fail if docs/exports.md is out of date
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apps, appOf } from '../src/kit/core/apps.ts';
import { KIT_FORMATS } from '../src/kit/file/exports.ts';
import { generate } from './generated.ts';

const cell = (s: string) => s.replace(/\|/g, '\\|');

function exportsDoc(): string {
  const all = apps();
  const own = all.flatMap((a) => (a.exports ?? []).map((x) => `| ${a.name} | \`.${x.ext}\` | ${cell(x.label())} |`));
  const opens = all.flatMap((a) => (a.handoffs ?? []).filter((h) => appOf(h.to)).map((h) => `| ${a.name} | ${appOf(h.to)!.name} | ${cell(h.label())} |`));
  return `# What each app exports

The files each app can save, from the Download menu. Each is built in the browser from the document, and nothing is sent
anywhere. The menu offers these for a format:

- **View** opens the file in a new tab, if the browser can show it.
- **Share** opens the device's share sheet, if it takes the file.
- **Download** saves the file.
- **Copy link** copies a link that downloads the file when it is opened. Such a link has the extension after the app's
  name: \`sheet.xlsx\` downloads a workbook, and \`write.print\` opens the print dialog.

Mod+S does not download. It keeps the document on the device, if Save in browser is on.

\`node scripts/exports-doc.ts\` writes this page from the app definitions (\`src/apps/<id>/def.ts\`) and the kit
(\`src/kit/file/exports.ts\`). A test fails when it is out of date.

## Every app

| Format | What the file holds |
| --- | --- |
| Print, or save as PDF | The browser's print dialog, which can save a PDF. The words stay text. Mod+P. |
${KIT_FORMATS.map(
  (x) =>
    `| \`.${x.ext}\` | ${cell(x.label())}${x.ext === 'png' ? ': the whole document as one picture, its pages stacked' : x.ext === 'html' ? ': its pages as pictures on a web page. An app with a web page format below uses that one' : x.ext === 'pdf' ? ': each page as a picture' : x.ext === 'json' ? ': the document as JSON, to the schema in packages/doc/schema/tlo.schema.json. Drop it on the page to open it' : ': the document’s text, as its link holds it ([tlo.md](tlo.md))'}. |`,
).join('\n')}

Text files are UTF-8. Only CSV has a byte order mark, which Excel needs. A file is named after the document's title, or
after its kind if it has none.

In CSV, words that a spreadsheet would read as a formula have an apostrophe in front: those that begin with \`=\` or \`@\`,
and those that begin with \`+\` or \`-\` and hold \`(\`, \`!\` or \`|\`.

An animation plays in a link, an embed, a slideshow and a web page. In print, a PDF or a PNG it is a still picture.

## Each app's own

| App | Format | Menu item |
| --- | --- | --- |
${own.join('\n')}

A seating chart (Diagram Maker, \`kind: seating\`) prints place cards from its bar, eight to a letter
sheet, with lines to cut along.

## Open in another app

"Open in", under Download, converts the document for another app and opens it in this tab. The conversions are in each
app's \`convert.ts\`.

| From | Opens in | Menu item |
| --- | --- | --- |
${opens.join('\n')}
`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) generate({ 'docs/exports.md': exportsDoc() }, 'npm run docs:exports');
