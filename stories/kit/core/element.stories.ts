import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { templates } from '../../../src/apps/outline/templates.ts';
import { addStrings, appOf, cmdTool, commandsOf, defineApp, DocElement, html, nothing, onLanguage, rect, registerApp, runKey, t, text, UI, type Picked } from '../../../src/kit.ts';
import { parse, plainText, write, type Doc } from '../../../src/kernel.ts';
import { editorBox } from '../../support.ts';

/**
 * An app built outside the suite (docs/library.md, An app built outside), made with only `tinylittleoffice/kit` and
 * the kernel, as in test/browser/kit.test.ts. It counts marks. Its editor is a short DocElement: `read` gives the
 * view, `edit` the operations, `pickOf` the item picked when read-only, and `undoTools` the bar's last two buttons.
 * It has its own command and strings, and is registered and mounted as the suite's apps are. The marks are the items
 * of a list, here the Outliner's first template.
 */
interface Mark {
  at: number;
  words: string;
}
const marksOf = (doc: Doc): Mark[] => doc.blocks.flatMap((b, at) => (b.k === 'li' ? [{ at, words: plainText(b.runs) }] : []));

const ID = 'sbtally';
const TAG = 'sb-tally-editor';

class TallyEditor extends DocElement<Mark[]> {
  private off?: () => void;
  protected read(doc: Doc): Mark[] {
    return marksOf(doc);
  }
  connectedCallback() {
    super.connectedCallback();
    this.off = onLanguage(() => this.requestUpdate());
    this.addEventListener('keydown', this.onKey);
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.off?.();
    this.removeEventListener('keydown', this.onKey);
  }
  private onKey = (e: KeyboardEvent) => runKey(e, TALLY, this);
  add() {
    this.edit([{ op: 'splice', at: this.doc.blocks.length, n: 0, blocks: [{ k: 'li', depth: 0, runs: [] }] }]);
  }
  private type(m: Mark, words: string) {
    this.edit([{ op: 'text', at: m.at, from: 0, to: m.words.length, runs: [{ t: words }] }], `tally:${m.at}`);
  }
  protected pickOf(el: Element): Picked | null {
    const li = el.closest<HTMLElement>('li[data-at]');
    return li ? { at: Number(li.dataset.at), mark: Number(li.dataset.n) } : null;
  }
  render() {
    return html`${this.readOnly ? nothing : html`<to-bar>${cmdTool(ADD, this)}${this.undoTools()}</to-bar>`}
      <ol class="sb-tally">
        ${this.view.map(
          (m, n) =>
            html`<li data-at=${m.at} data-n=${n}>
              <input type="text" .value=${m.words} aria-label=${t('sbtally-mark-n', { n: n + 1 })} ?readonly=${this.readOnly} @input=${(e: Event) => this.type(m, (e.target as HTMLInputElement).value)} />
            </li>`,
        )}
      </ol>`;
  }
}

const ADD = commandsOf<TallyEditor>(ID)('add', 'sbtally-add', { icon: UI.plus, keys: 'Alt+Shift+A', where: ['bar'], does: (ed) => ed.add() });
const TALLY = [ADD];

// An element and an app can be registered only once per page, and several stories load this.
if (!customElements.get(TAG)) customElements.define(TAG, TallyEditor);
if (!appOf(ID)) {
  addStrings('en', `sbtally-tally = Tally\nsbtally-tally-lowercase = tally\nsbtally-marks = Marks counted, one a line.\nsbtally-add = Add a mark\nsbtally-mark-n = Mark { $n }\n`);
  addStrings('es', 'sbtally-tally = Recuento\nsbtally-add = Añadir una marca\nsbtally-mark-n = Marca { $n }\n');
  registerApp(
    defineApp({
      id: ID,
      get name() {
        return t('sbtally-tally');
      },
      get noun() {
        return t('sbtally-tally-lowercase');
      },
      get group() {
        return t('common-plan');
      },
      icon: UI.plus,
      get blurb() {
        return t('sbtally-marks');
      },
      blank: () => '-\n',
      templates: async () => [],
      editor: async () => ({ tag: TAG }),
      commands: async () => ({ default: TALLY }),
      title: (doc) => parse(doc).head.title ?? '',
      retitle: (doc, title) => write({ ...parse(doc), head: { ...parse(doc).head, title } }),
      view: (doc) => {
        const marks = marksOf(parse(doc));
        return [{ w: 480, h: 32 + marks.length * 32, svg: marks.map((m, i) => rect(16, 16 + i * 32, 8, 24, '#18181b') + text(32, 34 + i * 32, m.words)).join(''), alt: `${marks.length} marks` }];
      },
    }),
  );
}
const meta = {
  title: 'Kit/Core/DocElement',
  args: { readOnly: false },
  render: (args) => editorBox(ID, templates()[0].doc, { readOnly: args.readOnly }),
} satisfies Meta<{ readOnly: boolean }>;
export default meta;

/** The mounted app. Type in a mark, add one from the bar or with Alt+Shift+A, and undo it. The Actions panel shows the operations. */
export const AnAppOfItsOwn: StoryObj<{ readOnly: boolean }> = {};
/** Read-only: without a bar. Choosing a mark fires "docpick" with the app's own key, `mark`. */
export const ReadOnly: StoryObj<{ readOnly: boolean }> = { args: { readOnly: true } };
