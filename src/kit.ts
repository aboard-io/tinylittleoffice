/**
 * The kit for an app built outside the suite: the npm package serves this as `tinylittleoffice/kit` (docs/library.md,
 * An app built outside; A host's page).
 *
 * At run time "./kit" is the editors' file, dist/editors.js, with this module's declarations. So an app shares one Lit,
 * one registry of apps, one of commands and one set of words with the editors. src/editors.ts must export every name
 * here (test/kit-entry.test.ts). Lit is exported for the same reason: a second copy on the page would break the editors.
 * Lit's `live` directive is `liveValue`, because `live` is the commands'.
 */
export { defineApp, isStill, type AppDef, type DocChange, type Editor, type Export, type ExportContext, type Handoff, type Page, type Template, type ViewOpts } from './kit/core/app.ts';
export { DocElement, firstAt, type DocOps, type DocPick, type DocRemote, type Entry, type Picked } from './kit/core/element.ts';
export { appOf, registerApp } from './kit/core/apps.ts';
export { editorTag, mount, setup, type Mounted, type Own } from './kit/core/mount.ts';
export { host, type Host, type HostImages, type Placed } from './kit/core/host.ts';
export { command, commandsOf, contextOf, drawnIn, inScope, keysText, labelOf, live, register, registered, run, runKey, type Command, type Drawn, type Where, type Words } from './kit/core/commands.ts';
export { addStrings, language, onLanguage, setLanguage, t } from './kit/core/i18n.ts';
export { toast, type Action } from './kit/core/say.ts';
export { ToToast } from './kit/ui/toast.ts';
export { btn, cmdBar, cmdBtn, cmdMenu, cmdTool, dateNav, tool, ToBar, type BtnOpts, type DateNavOpts } from './kit/ui/bar.ts';
export { ToMenu, type MenuItem } from './kit/ui/menu.ts';
export { ToInsert } from './kit/ui/insert.ts';
export { ToDialog } from './kit/ui/dialog.ts';
export { find, ToFind, type Findable, type Found } from './kit/ui/find.ts';
export { ToLinkPop } from './kit/ui/link-pop.ts';
export { ToContext, type ContextEntry, type ContextItem } from './kit/ui/context.ts';
export { ToComplete, type Completion } from './kit/ui/complete.ts';
export { ToPreview } from './kit/ui/preview.ts';
export { ToLockedDoc } from './kit/ui/locked-doc.ts';
export { editDoc, editTable, ToDocDialog } from './kit/ui/doc-dialog.ts';
export { chooseIcon, type IconChoice } from './kit/ui/icons-picker.ts';
export { pinWindow, reveal, scrollerOf, type Reveal } from './kit/ui/scroll.ts';
export { PageFrame, type FrameOpts } from './kit/ui/page-frame.ts';
export { ToText, type Ghost, type GhostAt, type Mention, type TextOps } from './kit/text/text.ts';
export {
  blockFrom,
  changesOf,
  isHead,
  kindTo,
  lookOf,
  lookTo,
  marksOf,
  OTHER,
  restylings,
  runOf,
  textOf,
  track,
  trackOn,
  type Change,
  type Step,
  type Tok,
  type Tracked,
  type Under,
} from './kit/text/changes.ts';
export { rejectOps } from './kit/text/reject.ts';
export { diffLines } from './kit/text/diff.ts';
export {
  colorAt,
  colorOf,
  COLORS,
  drawChanges,
  ghostsOf,
  initialsOf,
  paint,
  pinComments,
  PREFIX,
  slotOf,
  unpaint,
  unpin,
  wordsOf,
  type Drawing,
  type Painted,
  type Pinned,
  type Redraw,
} from './kit/text/redline.ts';
export { quoteAt, type Quote } from './kit/text/quote.ts';
export { covers, reviewsOf, threadsOf, type Comment, type Review, type Reviewed, type Standing, type Thread } from './kit/text/review.ts';
export { changeWords, ToReviewPanel, type Person, type ReviewAsk } from './kit/ui/review-panel.ts';
export { ToComments, type CommentSend } from './kit/ui/comments.ts';
export { ToCommentBox, type BoxSend } from './kit/ui/comment-box.ts';
export { caret, type Pos, type Sel } from './kit/text/textops.ts';
export { backends, link, multiparty, open, place, sealed, short, type Ask, type Backend, type Opened, type Placement } from './kit/share/backends.ts';
export { newShared, textAt, versions, type Status, type Version } from './kit/share/multiparty.ts';
export { readerAddressOf } from './kit/share/journal.ts';
export { SyncStore, type Kept } from './kit/share/sync.ts';
export { lastCopied, Rows, type DropHow, type RowDrag, type RowItem, type RowRange, type RowSpan, type RowsOptions } from './kit/text/rows.ts';
export { clipText, docToHtml, type Clip } from './kit/text/clipboard.ts';
export { choicesOf } from './kit/text/columns.ts';
export { ToTable, type RowAction, type RowActionPick, type RowChange } from './kit/ui/table.ts';
export { dateText } from './kit/ui/table-model.ts';
export type { ColumnType, EnumOption, LinkValue, RecordOption, RecordSearch, RecordValue, SortBy, TableColumn, TableRow } from './kit/ui/table-model.ts';
export { ToSearch, type SearchAction, type SearchHit, type SearchKind, type SearchPick, type Searcher } from './kit/ui/search-box.ts';
export { ToHeader, type Crumb } from './kit/ui/header.ts';
export { pickTemplate, ToTemplatePicker, type PickedTemplate } from './kit/ui/template-picker.ts';
export { ToSegmented, type Segment } from './kit/ui/segmented.ts';
export { confirm, type Confirm } from './kit/ui/confirm.ts';
export { ToField, type FieldChange, type FieldType } from './kit/ui/field.ts';
export { RecordPicking, type Picking } from './kit/ui/record-pick.ts';
export { ToSection } from './kit/ui/section.ts';
export { ToTabs, type Tab } from './kit/ui/tabs.ts';
export { ToAvatar } from './kit/ui/avatar.ts';
export { hueOf, initial } from './kit/ui/initials.ts';
export { ensureIcons, icon, iconNamed, loadIcons, UI, type IconNode } from './kit/draw/icons.ts';
export { mark } from './kit/draw/mark.ts';
export { setTheme, theme, themeName, THEMES, type Theme } from './kit/ui/theme.ts';
export { ACCENT, clip, FAINT, FONT, INK, LINE, MONO, MUTED, PAPER, pageSvg, rect, SHADE, text, textWidth, utf8, wrapText, xml, type TextStyle } from './kit/draw/draw.ts';
export { CHART_KINDS, chartData, chartPage, suggestChart, type ChartData, type ChartKind, type Flow } from './kit/draw/chart.ts';
export { cellText as cellAsShown, sheetToCsv as tableAsCsv } from './apps/sheet/view.ts';
export type { SheetMark } from './apps/sheet/editor.ts';
export { asWords } from './doc/index.ts';
export {
  css,
  html,
  LitElement,
  nothing,
  render,
  svg,
  type CSSResult,
  type PropertyDeclarations,
  type PropertyValues,
  type ReactiveController,
  type ReactiveControllerHost,
  type TemplateResult,
} from 'lit';
export { guard } from 'lit/directives/guard.js';
export { keyed } from 'lit/directives/keyed.js';
export { live as liveValue } from 'lit/directives/live.js';
export { repeat } from 'lit/directives/repeat.js';
export { unsafeHTML } from 'lit/directives/unsafe-html.js';
export { unsafeSVG } from 'lit/directives/unsafe-svg.js';
