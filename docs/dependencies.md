# Dependencies

Every package Tiny Little Office depends on, with its exact version, its license, why the browser's own APIs are not
enough, and what it adds to the site. Use a browser API where one does the job. A new dependency needs a reason in
`scripts/dependencies.json`.

`npm run docs:deps` writes this page from package.json, package-lock.json and those reasons. A test fails when it is
stale.

"Adds" is the minified JavaScript in the build for that package and the packages it brings, with its own share in
brackets where that differs. `npm run docs:deps -- --sizes` measures it by building the site. The code in
the site comes from npm through the committed lockfile. Only `command-graph`, which the tests use, is a copy in this
repository (`vendor/`).

## Built into the site

| Package | Version | License | What it does, and why not the browser | Adds |
| --- | --- | --- | --- | --- |
| `@fluent/bundle` | 0.19.1 | Apache-2.0 | Every string a person sees (src/kit/core/i18n.ts reads src/i18n/<code>.ftl). Intl picks a plural form, writes a number and names a language, and Fluent uses it for those. The browser has no message format: stable ids, a file with comments for translators, and plurals written in each language's own categories. | none (its own: not measured) |
| `d3-sankey` | 0.12.3 | BSD-3-Clause | Sankey charts (src/kit/draw/chart.ts). SVG draws the picture, but no browser API places the nodes in columns so the links cross least. | 10.8 KB (its own: 6.8 KB) |
| `fflate` | 0.8.3 | MIT | The link codec and every zip (src/kit/core/codec.ts, src/kit/file/zip.ts). CompressionStream takes no preset dictionary, which makes short documents 20 to 35 percent smaller. It is also asynchronous, and it does not write zip archives (.docx, .xlsx, .pptx). | 16.1 KB |
| `lit` | 3.3.3 | BSD-3-Clause | Draws every element (the kit and the editors). Custom elements are native, but the browser does not redraw only the changed parts of a template. | 18.1 KB (its own: none) |
| `lucide` | 1.79.0 | ISC | The icons (src/kit/draw/icons.ts). The browser has no icon set, and emoji look different on every system. The whole set is in the app file, so a document can name any icon, online or off. | 461.5 KB |
| `maplibre-gl` | 6.19.0 | BSD-3-Clause | A trip's map (src/apps/trip/editor.ts, src/apps/trip/picture.ts), drawn from OpenFreeMap's vector tiles. The browser has no map. It is a file of its own in the build, fetched with the first map. | 900.3 KB |
| `mathjs` | 15.3.0 | Apache-2.0 | The Calculator's units, big numbers and algebra (src/apps/calc/math.ts). The browser's only expression reader is eval, which the page's policy forbids. Intl formats units but does not convert them. A custom build, run only by the Calculator. | 469.0 KB (its own: 381.9 KB) |

## What those bring with them

| Package | Version | License | Comes with | Adds |
| --- | --- | --- | --- | --- |
| `@babel/runtime` | 7.29.10 | MIT | `mathjs` | 1.1 KB |
| `@lit-labs/ssr-dom-shim` | 1.6.0 | BSD-3-Clause | `lit` | none |
| `@lit/reactive-element` | 2.1.2 | BSD-3-Clause | `lit` | 6.2 KB |
| `@mapbox/jsonlint-lines-primitives` | 2.0.3 | MIT | `maplibre-gl` | none |
| `@mapbox/point-geometry` | 1.1.0 | ISC | `maplibre-gl` | none |
| `@mapbox/tiny-sdf` | 2.3.0 | BSD-2-Clause | `maplibre-gl` | none |
| `@mapbox/unitbezier` | 1.0.0 | BSD-2-Clause | `maplibre-gl` | none |
| `@mapbox/vector-tile` | 3.0.0 | BSD-3-Clause | `maplibre-gl` | none |
| `@maplibre/geojson-vt` | 6.3.3 | ISC | `maplibre-gl` | none |
| `@maplibre/maplibre-gl-style-spec` | 26.9.0 | ISC | `maplibre-gl` | none |
| `@maplibre/mlt` | 1.3.0 | (MIT OR Apache-2.0) | `maplibre-gl` | none |
| `@maplibre/vt-pbf` | 4.3.3 | MIT | `maplibre-gl` | none |
| `@types/geojson` | 7946.0.16 | MIT | `maplibre-gl` | none |
| `@types/trusted-types` | 2.0.7 | MIT | `lit` | none |
| `bidi-js` | 1.1.0 | MIT | `maplibre-gl` | none |
| `complex.js` | 2.4.2 | MIT | `mathjs` | 11.2 KB |
| `d3-array` | 2.12.1 | BSD-3-Clause | `d3-sankey` | 838 B |
| `d3-path` | 1.0.9 | BSD-3-Clause | `d3-sankey` | 2.0 KB |
| `d3-shape` | 1.3.7 | BSD-3-Clause | `d3-sankey` | 1.2 KB |
| `decimal.js` | 10.6.0 | MIT | `mathjs` | 37.7 KB |
| `earcut` | 3.2.4 | ISC | `maplibre-gl` | none |
| `escape-latex` | 1.2.0 | MIT | `mathjs` | 1.4 KB |
| `fraction.js` | 5.2.1 | MIT | `mathjs` | 9.4 KB |
| `gl-matrix` | 3.4.4 | MIT | `maplibre-gl` | none |
| `internmap` | 1.0.1 | ISC | `d3-sankey` | none |
| `javascript-natural-sort` | 0.7.1 | MIT | `mathjs` | none |
| `json-stringify-pretty-compact` | 4.0.0 | MIT | `maplibre-gl` | none |
| `kdbush` | 4.1.0 | ISC | `maplibre-gl` | none |
| `lit-element` | 4.2.2 | BSD-3-Clause | `lit` | 665 B |
| `lit-html` | 3.3.3 | BSD-3-Clause | `lit` | 11.3 KB |
| `minimist` | 1.2.8 | MIT | `maplibre-gl` | none |
| `murmurhash-js` | 1.0.0 | MIT | `maplibre-gl` | none |
| `pbf` | 5.1.2 | BSD-3-Clause | `maplibre-gl` | none |
| `potpack` | 2.1.0 | ISC | `maplibre-gl` | none |
| `protocol-buffers-schema` | 3.6.1 | MIT | `maplibre-gl` | none |
| `quickselect` | 3.0.0 | ISC | `maplibre-gl` | none |
| `require-from-string` | 2.0.2 | MIT | `maplibre-gl` | none |
| `resolve-protobuf-schema` | 2.1.0 | MIT | `maplibre-gl` | none |
| `seedrandom` | 3.0.5 | MIT | `mathjs` | none |
| `tiny-emitter` | 2.1.0 | MIT | `mathjs` | 877 B |
| `tinyqueue` | 3.0.0 | ISC | `maplibre-gl` | none |
| `typed-function` | 4.2.1 | MIT | `mathjs` | 25.4 KB |
| `zustand` | 5.1.0 | MIT | `maplibre-gl` | not measured |

## Type

The type is IBM Plex. The site serves the files itself (`font-src 'self'`), copied as released into `public/fonts/`
with their license (`public/fonts/LICENSE.txt`, the SIL Open Font License 1.1). `src/styles/fonts.css` declares
each face with a `unicode-range`, so a page loads only the faces its words need.

System fonts differ in width, so the same words would fit a slot on one device and not on another. Plex is the same
everywhere, and it is what the box measures in. Plex has no Hebrew or Arabic in its Serif and Mono, so those looks use
the device's. Bengali, Korean, Japanese, Chinese and Urdu use the device's type.

| Family | From | Version | License | For | Files |
| --- | --- | --- | --- | --- | --- |
| IBM Plex Sans | `@ibm/plex-sans` | 1.1.0 | OFL-1.1 | The interface and the Sans look | `IBMPlexSans-Regular.woff2`, `IBMPlexSans-Italic.woff2`, `IBMPlexSans-SemiBold.woff2`, `IBMPlexSans-SemiBoldItalic.woff2` (261.7 KB) |
| IBM Plex Serif | `@ibm/plex-serif` | 2.0.0 | OFL-1.1 | The Serif look, and the name on the home page | `IBMPlexSerif-Regular.woff2`, `IBMPlexSerif-Italic.woff2`, `IBMPlexSerif-SemiBold.woff2`, `IBMPlexSerif-SemiBoldItalic.woff2` (288.7 KB) |
| IBM Plex Mono | `@ibm/plex-mono` | 2.5.0 | OFL-1.1 | Code, keys and the Typewriter look | `IBMPlexMono-Regular.woff2`, `IBMPlexMono-SemiBold.woff2` (97.5 KB) |
| IBM Plex Sans Arabic | `@ibm/plex-sans-arabic` | 1.1.0 | OFL-1.1 | Arabic | `IBMPlexSansArabic-Regular.woff2`, `IBMPlexSansArabic-SemiBold.woff2` (144.8 KB) |
| IBM Plex Sans Hebrew | `@ibm/plex-sans-hebrew` | 1.1.0 | OFL-1.1 | Hebrew and Yiddish | `IBMPlexSansHebrew-Regular.woff2`, `IBMPlexSansHebrew-SemiBold.woff2` (66.8 KB) |
| IBM Plex Sans Devanagari | `@ibm/plex-sans-devanagari` | 1.1.0 | OFL-1.1 | Hindi | `IBMPlexSansDevanagari-Regular.woff2`, `IBMPlexSansDevanagari-SemiBold.woff2` (206.3 KB) |

## Data, not packages

`src/kit/draw/emoji-data.ts` lists every base emoji's character, name, keywords and group for the icon picker. The
browser has no such list. The system's own font draws the characters. `npm run emoji` (`scripts/emoji.ts`) writes the
file from Unicode's [emoji-test.txt](https://unicode.org/Public/17.0.0/emoji/emoji-test.txt) and CLDR's English
[annotations](https://cdn.jsdelivr.net/npm/cldr-annotations-full@48.2.0/annotations/en/annotations.json) and [derived annotations](https://cdn.jsdelivr.net/npm/cldr-annotations-derived-full@48.2.0/annotationsDerived/en/annotations.json), at those pinned
versions, under the Unicode license (Unicode-3.0).

## For building and testing

None of these reaches the site. With what they bring, the lockfile holds 307 packages for development.

| Package | Version | License | What it does, and why not the browser | Adds |
| --- | --- | --- | --- | --- |
| `@axe-core/playwright` | 4.13.0 | MPL-2.0 | The accessibility checks in e2e/a11y.spec.ts. Chromium exposes its accessibility tree but has no rules to check it with. Tests only. | not shipped |
| `@fluent/syntax` | 0.19.0 | Apache-2.0 | Reads and writes the .ftl files with their comments (scripts/ftl.ts, scripts/i18n-extract.ts), which carry the groups, `# same` and `# draft from`. @fluent/bundle's parser drops comments. Not built into the site. | not shipped |
| `@playwright/test` | 1.64.0 | Apache-2.0 | The end-to-end runner (e2e/). node:test has no browser, and WebDriver BiDi is a protocol without a runner. It also runs WebKit at phone size, as on an iPhone. Tests only. | not shipped |
| `@storybook/web-components-vite` | 10.6.2 | MIT | Storybook's renderer for custom elements, on Vite. Not built into the site. | not shipped |
| `@types/d3-sankey` | 0.12.5 | MIT | Types for d3-sankey, which ships none. Not built into the site. | not shipped |
| `@types/node` | 26.6.4 | MIT | Types for the scripts and tests that run under node. Not built into the site. | not shipped |
| `@vitest/browser-playwright` | 5.0.5 | MIT | Runs the DOM tests in a real Chromium through Playwright (test/browser/, src/apps/*/tests/). A simulated DOM passes things a browser fails. Tests only. | not shipped |
| `command-graph` | 0.1.0 | MIT | Checks over the commands: one key bound twice (test/commands-graph.ts), and every command run from many states of each editor (test/browser/commands-states.test.ts). A copy of ftrain/command-graph in vendor/, with its commit in COPIED.md. Tests only. | not shipped |
| `fast-check` | 4.10.2 | MIT | Property tests from TLO's grammar (test/doc/tlo-grammar.ts, test/doc/properties.test.ts) and random walks over the chrome (test/browser/walks.test.ts). It generates cases and shrinks a failure to its smallest. No browser or node API does either. Tests only. | not shipped |
| `playwright` | 1.64.0 | Apache-2.0 | The browsers themselves (Chromium, WebKit) for the browser tests and e2e, pinned to @playwright/test's version. Tests only. | not shipped |
| `prettier` | 3.9.10 | MIT | Formats the code (npm run format writes, npm run lint checks). Node has no formatter. Not built into the site. | not shipped |
| `storybook` | 10.6.2 | MIT | A catalog of the kit's elements and the editors, each alone on a page with controls and a theme toggle (npm run storybook, .storybook/, stories/). The browser has no such catalog. It has its own Vite config. Not built into the site. | not shipped |
| `typescript` | 7.0.2 | Apache-2.0 | The type check, and the scanner the code's lints read the source with (test/lints.ts). Node strips types and runs the scripts as written, but does not check them, and has no tokenizer for TypeScript. Not built into the site. | not shipped |
| `vite` | 8.4.4 | MIT | The build. Browsers load ES modules unbundled, but they do not minify code, hash file names so they can be cached for good, list the service worker's files or hash the scripts for the policy. Not built into the site. | not shipped |
| `vitest` | 5.0.5 | MIT | The unit and browser tests. node:test does not run in a browser, and one runner means one way to write a test. Not built into the site. | not shipped |
| `wrangler` | 4.157.0 | MIT OR Apache-2.0 | Cloudflare's own tool to deploy the three Workers and run them locally (npm run deploy, tinier:dev). The alternative is its REST API by hand. Not built into the site. | not shipped |
