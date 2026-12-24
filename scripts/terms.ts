/**
 * The product's terms. Each has one word in each language (test/i18n-glossary.test.ts), and the translators' worklist
 * gives that word (scripts/i18n-extract.ts --work). `words` gives the word where no message is the term alone. `not`
 * lists messages that use the English word in another sense.
 */
import type { Term } from '../test/glossary.ts';

export const TERMS: Term[] = [
  { term: 'document' },
  { term: 'link', not: [/quick links/i] },
  { term: 'short link' },
  { term: 'Display Link' },
  { term: 'template' },
  // These cards are things in a template, not a document's card inside another.
  { term: 'card', not: [/rate card|birthday card|title card|flash card|place card/i] },
  // "Slide" alone is a transition ("Slide in"); "Slides" alone is the Presentation Builder's short name.
  { term: 'slide', not: ['Slide', 'Slides'] },
  { term: 'sheet' },
  { term: 'cell' },
  { term: 'row' },
  // A page's layout columns are not a table's.
  { term: 'column', not: [/two.columns?|left column|right column|one column/i] },
  { term: 'page' },
  { term: 'bar' },
  { term: 'Share' },
  { term: 'Download' },
  { term: 'Undo' },
  { term: 'Redo' },
  { term: 'Keep' },
  { term: 'Kept' },
  // The site says delete, not "take away" or "forget"; save, not "keep"; select, not "choose"; outdent, not "bring
  // out".
  { term: 'Delete' },
  { term: 'select' },
  { term: 'outdent' },
  {
    term: 'save',
    words: {
      ar: 'حفظ',
      bn: 'সংরক্ষণ',
      de: 'speichern',
      es: 'guardar',
      fr: 'enregistrer',
      // The root's two letters: שמירה, לשמור, נשמר.
      he: 'שמ',
      hi: 'सेव',
      ht: 'anrejistre',
      it: 'salva',
      ja: '保存',
      ko: '저장',
      // opslaan, opgeslagen, op te slaan.
      nl: 'sla',
      pl: 'zapis',
      'pt-br': 'salvar',
      ru: 'сохран',
      uk: 'збер',
      ur: 'محفوظ',
      yi: 'היט',
      'zh-hans': '保存',
      'zh-hant': '儲存',
    },
  },
  { term: 'Save in browser' },
  { term: 'password' },
  // The Calculator's keys are on a keyboard; an animation's key is a keyframe.
  { term: 'key', not: ['Keys', /arrow keys/i] },
  // "Present" is to show a deck; "a present" is a gift.
  { term: 'Present', not: [/a present\b/i] },
  { term: 'Insert' },
  { term: 'Look' },
  // "Paper" alone is a color of the looks; "Paper: {paper}" is the paper's size.
  { term: 'paper', not: ['Paper'] },
  { term: 'Print' },
  // "A copy of" is the noun; Copy alone is the verb.
  { term: 'Copy', not: [/copy of/i] },
  { term: 'Paste' },
  // The page's theme (light, dark), not a document's colors.
  { term: 'Theme', not: [/theme's color|as the theme is/i] },
  { term: 'footnote' },
  // An org chart and a seating chart are diagrams; "to chart" is to draw.
  { term: 'chart', not: [/org chart|seating chart|nothing to chart/i] },
];
