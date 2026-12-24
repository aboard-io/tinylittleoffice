# Translation

Tiny Little Office is in twenty-one languages: English, Arabic, Bengali, Chinese (Simplified and Traditional), Dutch,
French, German, Haitian Creole, Hebrew, Hindi, Italian, Japanese, Korean, Polish, Portuguese (Brazil), Russian, Spanish,
Ukrainian, Urdu and Yiddish. Arabic, Hebrew, Urdu and Yiddish run right to left. Each should read as if it were written
in that language: its words, numbers, dates, direction and type.

## Strings

Every string a person sees goes through `t('id')` (`src/kit/core/i18n.ts`). The strings are in
[Fluent](https://projectfluent.org) files: `src/i18n/en.ftl` is the source, and each other language is
`src/i18n/<code>.ftl` with the same ids and groups. English ships in the app file. Another language loads when it is
used, and a message it lacks is shown in English.

- **Ids** are kebab-case: where the message is used (an app, a part of the kit, or `common-`), then its first words, as in
  `sheet-row-above`. A change of wording keeps the id. A new meaning needs a new id. A command file's labels
  (`label: 'bar-bold'`) are ids too.
- **Comments** above a message in en.ftl explain anything not plain, such as "a verb on a button".
- **Placeables** are `{ $name }`.
- **Plurals** are a select on the number, with a variant for each of the language's plural categories and `*[other]`.
  `{ $n }` writes the number as the language does. Arabic has six categories, Russian, Ukrainian and Polish four, Hebrew
  three, and Chinese, Japanese and Korean one. A variant for an exact number (`[0]`) may be added.

  ```ftl
  example-n-slides = { $n ->
          [one] one slide
         *[other] { $n } slides
      }
  ```

- **The file's head** (`###`) states the language's rules: its form of address, its quotation marks and spacing, and how
  buttons are worded.

Three comment lines above a message are marks for the checks. The build removes them.

| Mark | Meaning |
| --- | --- |
| `# en: <sha1>` | The hash of the English this was translated from. Required in every language but English. When the English changes, the check names the message |
| `# same` | The message is the same as the English on purpose ("CSV"). Without it the check fails |
| `# draft from <id>` | Words nobody has read yet: an old translation offered for a new or changed message, or an id with no English yet (`# draft from the code`). Correct the words and remove the line. The check fails until you do |

When you add or change a message in en.ftl, translate it into the other twenty files in the same change.

| Command | What it does |
| --- | --- |
| `npm run i18n:extract` | Adds each id the code uses and en.ftl lacks to the end of en.ftl, as a draft in a group to sort |
| `npm run i18n:gaps -- <code>` | Prints what a language lacks or has out of date, ready to paste, with old translations as drafts |
| `npm run i18n:check` | Fails on a missing, unreadable, mismatched, outdated or draft message, a missing plural category, or an unmarked copy of the English. Warns of an id nothing uses |
| `node scripts/i18n-extract.ts --rehash <code> <id>…` | Records that a translation follows the English as it is now |

The English is American, with Letter paper as the default. `test/american.test.ts` checks en.ftl, the templates, the
README and the docs against a list of British spellings and words (`test/british.ts`). Templates are in English, in each
app's `templates.ts`, and do not go through `t()`. Those with a setting are set in New York.

## Checks

- **The glossary** (`test/i18n-glossary.test.ts`, `test/glossary.ts`). Each product term (an app's name, Share, link,
  slide…) has one translation in each language. A second word for the same term fails, with the ids named.
- **Label widths** (`test/browser/label-widths.test.ts`). Every command's words, in every language, must fit their button
  or menu row at 390 pixels. Shorten a label that does not fit.
- **Each language drawn** (`test/browser/i18n-switch.test.ts`, `test/browser/languages.test.ts`). Each opens, takes its
  direction, keeps the bar to one row and fits the menu on a phone.
- **Text widths on drawn pages** (`test/browser/metrics.test.ts`). `textWidth` (`kit/draw/draw.ts`), which wraps words on
  SVG pages, must be within a tenth of the browser's width for each script.

## Translating in bulk

1. `npm run i18n:work -- fr de` prints a worklist as JSON (every language, with no code). For each language it has the
   rules in its file's head, its notes from this page, its glossary, its plural forms, and the messages to translate,
   each with its English, comment, group and old translation.
2. Write the translations as JSON, `{ "fr": { "<id>": "<words>" } }`. Write a plural in the one-line form the worklist
   uses: `{n|une diapositive|# diapositives}`. Where the words stay as the English, write
   `{ "text": "…", "same": true }`.
3. `npm run i18n:apply -- work.json` writes them into the files with their hashes. It does not write a file that would
   fail the check, and names the errors. Then run `npm run i18n:check`.

## Choosing a language

The site starts in the nearest match to the browser's language. `ru-RU` finds `ru`. A Chinese tag finds its script
through `Intl.Locale(…).maximize()`: `zh-TW`, `zh-HK` and `zh-MO` are Traditional, and `zh-CN`, `zh-SG` and `zh` are
Simplified. The menu lists each language by its own name.

A language chosen in the menu goes into the link as `?lang=ht` after the document, so every link made from then on opens
in it. Choosing the browser's language removes it. The language is never written to the device. The API's
`link(app, text, { lang })` and the command line's `--lang` set it too.

`Intl` chooses plural forms, writes numbers and dates, names languages, and gives the direction for `dir` on the page's
root.

## Type

The site serves IBM Plex (`public/fonts/`, `src/styles/fonts.css`): Plex Sans for Latin, Greek and Cyrillic, and its
Arabic, Hebrew (also Yiddish) and Devanagari (Hindi) faces. A page loads only the faces its words need.

Other text uses the device's fonts: Bengali, Korean, Japanese, Chinese, Urdu, and Hebrew, Yiddish and Arabic in the
Serif and Typewriter looks, which Plex does not cover. Urdu is set in Nastaliq, the style its readers expect, with Naskh
as the fallback. Nastaliq is taller, so Urdu gets more line spacing.

## For a translator

Use the words people see on their phones, not a textbook's. Many of these languages are spoken widely in New York City,
and the translations are written for those communities.

- **Russian:** `вы`; the infinitive on buttons and menus (Копировать, Поделиться). Long: check the bar and the
  menus at 390 pixels.
- **Ukrainian:** translate from the English, never from the Russian file; its own words (посилання), the 2019
  orthography, `ви`.
- **Polish:** four plural forms, *many* for 5 to 21 and 25 to 31 alike; the infinitive or the imperative on
  buttons as Polish office suites do (Kopiuj, Udostępnij), consistently.
- **Bengali:** standard Bangla as the city's Bangladeshi community writes it; Bengali digits in counts, as Intl
  writes them.
- **Hindi:** the everyday Hindi of the interfaces people use (लिंक, फ़ाइल, टेम्पलेट where those are the words),
  not a Sanskritized register; `आप`; Western digits.
- **Urdu:** right to left; `آپ`; Western digits; set in Nastaliq (above).
- **Haitian Creole:** the official orthography of 1979 (Kreyòl, *-syon*, *k*, `ou`, `yo`), no French spellings.
  Intl has no Kreyòl, so the kit writes a date's month and weekday itself (`kit/core/dates.ts`: janvye, fevriye…,
  dimanch, lendi…), laid out day, month, year.
- **Korean:** `합니다`-style polite forms on buttons and messages; a counter where Korean uses one (파일 3개).
- **Hebrew:** as Israeli software writes it: a button is a verbal noun (הורדה, שיתוף, העתקת קישור) or an infinitive
  (לשכוח), a sentence asks with "יש ל…" or "אפשר ל…", and nobody is addressed as a man or a woman. Three plural
  forms: one, two (יומיים) and other.
- **Yiddish:** the Yiddish of the Hasidic communities of Williamsburg, Borough Park, Crown Heights and Kiryas Joel,
  in their spelling rather than YIVO's: no vowel points (א, יי, פ where YIVO writes אַ, ײַ, פֿ), נישט, the
  Hebrew-origin words as always written, and the English loanwords of computing (לינק, פאסווארד, דאונלאודן). Buttons
  are infinitives; sentences say `איר`. Chromium's Intl has no Yiddish and WebKit's uses YIVO's spelling, so the kit
  names the language (ייִדיש) and writes a date's month and weekday itself (`kit/core/dates.ts`: יאנואר, פעברואר…,
  זונטאג, מאנטאג…, שבת).
- **Traditional Chinese:** its own translation for the Hong Kong and Taiwan usage of the city's communities,
  never a character conversion of the Simplified file (檔案, 連結, 範本, 投影片, 試算表), with full-width
  punctuation and 「」 for quotes.
