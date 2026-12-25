# What each app exports

The files each app can save, from the Download menu. Each is built in the browser from the document, and nothing is sent
anywhere. The menu offers these for a format:

- **View** opens the file in a new tab, if the browser can show it.
- **Share** opens the device's share sheet, if it takes the file.
- **Download** saves the file.
- **Copy link** copies a link that downloads the file when it is opened. Such a link has the extension after the app's
  name: `sheet.xlsx` downloads a workbook, and `write.print` opens the print dialog.

Mod+S does not download. It keeps the document on the device, if Save in browser is on.

`node scripts/exports-doc.ts` writes this page from the app definitions (`src/apps/<id>/def.ts`) and the kit
(`src/kit/file/exports.ts`). A test fails when it is out of date.

## Every app

| Format | What the file holds |
| --- | --- |
| Print, or save as PDF | The browser's print dialog, which can save a PDF. The words stay text. Mod+P. |
| `.pdf` | PDF file: each page as a picture. |
| `.png` | Picture (PNG): the whole document as one picture, its pages stacked. |
| `.html` | Web page (HTML): its pages as pictures on a web page. An app with a web page format below uses that one. |
| `.md` | Markdown: the document’s text, as its link holds it ([tlo.md](tlo.md)). |
| `.tlo` | Text (TLO): the document’s text, as its link holds it ([tlo.md](tlo.md)). |
| `.json` | Data (JSON): the document as JSON, to the schema in packages/doc/schema/tlo.schema.json. Drop it on the page to open it. |

Text files are UTF-8. Only CSV has a byte order mark, which Excel needs. A file is named after the document's title, or
after its kind if it has none.

In CSV, words that a spreadsheet would read as a formula have an apostrophe in front: those that begin with `=` or `@`,
and those that begin with `+` or `-` and hold `(`, `!` or `|`.

An animation plays in a link, an embed, a slideshow and a web page. In print, a PDF or a PNG it is a still picture.

## Each app's own

| App | Format | Menu item |
| --- | --- | --- |
| Word Processor | `.docx` | Word (DOCX) |
| Word Processor | `.md` | Markdown |
| Word Processor | `.rtf` | Rich Text (RTF) |
| Word Processor | `.html` | Web page (HTML) |
| Outliner | `.opml` | OPML (for outliners) |
| Outliner | `.md` | Markdown |
| Outliner | `.pdf` | PDF: sections and bullets |
| Outliner | `.txt` | Plain text |
| Presentation Builder | `.pptx` | PowerPoint (PPTX) |
| Presentation Builder | `.html` | Web page (HTML) |
| Presentation Builder | `.zip` | A picture of every slide (ZIP of PNGs) |
| Presentation Builder | `.gif` | An animation of the deck (GIF) |
| Presentation Builder | `.webm` | A film of the deck (WebM) |
| Spreadsheet | `.xlsx` | Excel (XLSX) |
| Spreadsheet | `.csv` | CSV |
| Spreadsheet | `.chart.svg` | Chart (SVG) |
| Spreadsheet | `.chart.png` | Chart (PNG) |
| Calculator | `.txt` | Tape as text |
| Drawing Tool | `.svg` | Picture (SVG) |
| Drawing Tool | `.tile.svg` | Background tile (SVG) |
| Drawing Tool | `.tile.png` | Background tile (PNG) |
| Diagram Maker | `.svg` | Picture (SVG) |
| Animator | `.gif` | Animated GIF |
| Animator | `.webm` | Video (WebM) |
| Animator | `.svg` | Animated SVG |
| Calendar | `.ics` | iCalendar (ICS) |
| Calendar | `.csv` | CSV |
| Trip Planner | `.gpx` | GPX route |
| Trip Planner | `.geojson` | GeoJSON |

A seating chart (Diagram Maker, `kind: seating`) prints place cards from its bar, eight to a letter
sheet, with lines to cut along.

## Open in another app

"Open in", under Download, converts the document for another app and opens it in this tab. The conversions are in each
app's `convert.ts`.

| From | Opens in | Menu item |
| --- | --- | --- |
| Word Processor | Presentation Builder | Show as slides |
| Word Processor | Outliner | Open as an outline |
| Outliner | Presentation Builder | Show as slides |
| Outliner | Diagram Maker | Draw as a mind map |
| Outliner | Diagram Maker | Draw as swimlanes |
| Outliner | Diagram Maker | Draw as an org chart |
| Outliner | Diagram Maker | Draw as a family tree |
| Outliner | Diagram Maker | Draw as a network |
| Outliner | Calendar | Calendar |
| Spreadsheet | Calendar | Put the dated rows on a calendar |
| Drawing Tool | Animator | Animate this drawing |
| Diagram Maker | Outliner | Show as outline |
| Diagram Maker | Drawing Tool | Open in Drawing Tool |
| Trip Planner | Calendar | Put the stops on a calendar, a day each |
