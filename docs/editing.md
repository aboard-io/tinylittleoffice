# Editing

How editing works in every app, by keyboard, mouse and finger. Every app follows sections 1 to 7. Section 8 lists each
app's exceptions and additions; any other difference is a bug. Whatever a shortcut does, a button or a gesture also does.

- **Mod** is ⌘ on Apple devices and Ctrl elsewhere.
- A thing is **chosen** when it is selected whole: a shape, a row, a card, a slide.
- The **context bar** is the small bar for what is selected. The **drawer** is the menu behind the menu button.
- The code cites these section numbers, so keep them. Section 10's tables are generated.

## 1. Everywhere

| Keys | What they do | Without a keyboard |
|---|---|---|
| Mod+Z; Mod+Shift+Z or Mod+Y | undo; redo | Undo and Redo, the last two buttons of every bar |
| Mod+C, Mod+X, Mod+V | copy, cut, paste the selected words or the chosen things | the context bar |
| Mod+A | select all the words in the box; again, everything in the document | |
| Delete, Backspace | delete the selection, or one character; at the edge of a block, join it to its neighbor | the context bar's Delete |
| Escape | step out, one step a press (below) | a tap outside |
| Enter | on a chosen thing, edit its words; in a dialog, its main button; in words, a new block | a double tap |
| Tab, Shift+Tab | in a list, indent and outdent the item; in a grid, the next and previous cell; elsewhere, move the focus | Indent and Outdent in the bar |
| Arrows | move the caret, the cell or the row; nudge a chosen shape | a tap, a drag |
| Shift+Arrows | extend the selection | Shift and a tap, a drag |
| Alt+Up, Alt+Down | move an item, row, slide or card past its neighbor | a drag by the handle, Move up and Move down |
| Mod+Alt+Left, Mod+Alt+Right | move a thing across columns or days | a drag |
| Mod+D | duplicate the chosen thing | the context bar |
| Mod+B, Mod+I, Mod+U, Mod+K | bold, italic, underline, link | the bar, the context bar |
| Mod+Enter | check or uncheck a task; elsewhere, done | the task's 44px box |
| Space | check or uncheck a focused checkbox | a tap |
| `:` and letters | complete an icon or an emoji (§2) | Insert ▾ |

A shortcut in this table has no other meaning in any app but those in §8. Alt+Left and Alt+Right alone are never taken:
they move the caret by a word on a Mac.

**Undo**

- Each change is one step. So is a burst of typing in one place, and a drag.
- Undo puts back the caret or the selection too.
- Mod+Z reaches the document only from its editor or with nothing focused. In a dialog, a popover, the header or one of the
  kit's own fields it belongs to that field.

**Escape** does the first of these that applies:

1. close the open popover or dialog
2. collapse selected words to a caret
3. let go of the chosen thing, or leave the words being edited
4. put the tool back to Select

The focus goes back to where it came from, never to the page's body.

**A copy** holds the words as plain text, and HTML that carries the exact TLO, so another of our apps can paste the thing
whole: shapes become a table in a Spreadsheet, outline items a list in the Word Processor.

**Where the focus starts**

A document, new or opened from a link, opens with the focus here, without scrolling (`focusFirst()`,
[kernel.md](kernel.md) §3):

| App | Focus |
|---|---|
| Word Processor | the start of the first words |
| Outliner | the first row's words |
| Presentation Builder | the first slide's headline |
| Spreadsheet | cell A1, its words selected |
| Calculator | the entry line |
| Drawing Tool | the canvas, with the Select tool and nothing chosen |
| Diagram Maker | the picture |
| Animator | the stage |
| Calendar | today, else the first of the month shown; in the schedule, the first task |
| Trip Planner | the first stop's name, else the map |
| Board | the first card's title, else the first lane's name |

- The Display Link and a locked document focus nothing. Once unlocked, a document takes the focus.
- iOS raises the keyboard only for a focus taken in a tap, so a new document has it and one opened from a link does not.

**The page and its header**

- The header and the bar stay still while the document scrolls in a column ([kernel.md](kernel.md) §7). The bar is under
  the header, or on a touch screen at the column's foot, above the keyboard.
- The header holds the app's icon (the link home), the title, a lock if there is a password, a meter of how full the link
  is, Share and the menu button.
- The title is edited where it is drawn, on a narrow screen in a second row with larger type. A new document's automatic
  name is selected whole. Enter or a tap elsewhere keeps what was typed; Escape restores the title.
- A document with no title is named by its first heading, else by its first words.

**The drawer**, from the top:

1. the language, the way home (in a document) and Close
2. What is this?, which opens the manual
3. Save in browser, off by default
4. the size of everything
5. one search for apps, documents, templates and commands (§7)
6. This document: New, Share… (Mod+Shift+S), Download (Mod+Shift+D), Find in this document (Mod+F) and, on a touch screen,
   the app's commands that need nothing selected
7. Theme, Add to home screen, About

- Keys are written only where there is a keyboard: with a mouse, or once Ctrl, ⌘ or Alt has been pressed. They are the
  control's `aria-keyshortcuts` and not part of its name.
- On a touch screen the drawer does not focus its search, which would raise the keyboard.

**Leaving a document that is not saved**

- With Save in browser off, leaving a document changed since it was opened or its link was copied asks first: Copy link and
  leave, Save in browser and leave, or Leave without saving. Escape stays.
- The browser's Back does not ask. Forward brings the document back with its last words. Closing the tab gets the
  browser's own warning.

**A saved document in two tabs.** If both change it, the library keeps both: the second to save becomes a document of
its own.

**A file dropped anywhere on the page** opens:

| File | What happens |
|---|---|
| `.tlo`, or a `.json` from Download | opens in its own app |
| `.md`, `.txt` | opens in the app that is open, else the Word Processor |
| `.html` | opens in the Word Processor as its words would paste |
| `.zip` | its one document opens. Several are kept if Save in browser is on; if not, a dialog lists them and offers to save them |
| another program's (`.docx`, `.pdf`, `.xlsx`) | a dialog says to copy and paste the contents, or to convert the file to Markdown with pandoc |
| a picture | refused with a message, unless the host keeps pictures |

**Find in this document** has Replace and Replace all in the Word Processor. Each is one undo step. The words keep their
marks. Locked cells, formulas and placed documents are skipped.

**On a phone**

- The bar shows while something in the document has the focus from the person's own tap or key, and slides away while they
  read. The Calculator's and the Calendar's bars always show.
- The context bar takes the bar's place at the foot, because iOS draws its own callout over anything near the words. For
  selected words it begins with Cut, Copy and Paste. If the browser refuses to read the clipboard, a line says to use the
  keyboard's paste.
- While a box is edited the header slides away. Share and the menu button stay in the top corner, translucent.
- When the keyboard opens or closes, the column glides to its new height, the bar fades while it moves, and then the caret is
  brought into view. Under reduced motion only the fade remains.

**A read-only editor** (`readOnly`, [library.md](library.md#read-only); the site has none)

- It has no bar and refuses every edit. A Calendar keeps back, forward and Today.
- Its items stay in the focus order. Enter or a click on one fires `docpick`. An outline's fold arrow folds the item in the
  view only, and its pick says `part: 'fold'`.
- Selected words show the context bar only where the page takes comments, with Comment alone.

## 2. Words (`<to-text>`, everywhere words are typed)

**Enter, Backspace and Delete**

- Enter splits the block. In an empty item or an empty quote it leaves the list or the quote. At the end of an item with
  children it makes the first child. At the start of a paragraph, heading or quote it opens an empty paragraph above.
- Shift+Enter is a line break in a paragraph, an item or a quote. In a heading it splits.
- In a one-line box (`shape=line`) Enter tells the host, which decides: an outline makes the next item.
- Backspace at the start of a block joins it to the one before, which keeps its kind. If one of the two is empty, that one
  is removed. In a document an item becomes a paragraph first and joins on the next press. An empty item is removed and its
  children come out a level.
- Delete at the end joins the next block in, by the same rules. In a one-line box, Backspace at the start and Delete at the
  end are the host's.
- A heading is one line in the format. When several lines are joined or pasted into one, the first goes into the heading and
  the rest become a paragraph after it.

**Lists and Markdown**

- Tab and Shift+Tab indent and outdent an item that can move. Anywhere else Tab moves the focus. The bar's Indent also makes
  a plain paragraph a quote, and Outdent makes a quote a paragraph.
- Typed with a space at the start of a line: `- `, `* `, `1. `, `# `, `## ` and `> ` set the kind of block, `[ ] ` and `[x] `
  make a task, and `---` alone makes a horizontal rule. One undo gives back the characters typed.
- Straight quotes become curly.

**Marks and links**

- The six marks are bold, italic, underline, strikethrough (Mod+Shift+X), highlight (Mod+Shift+H) and code (Mod+E).
- With no selection, a mark applies to what is typed next.
- A space at the edge of a mark has no mark, because the format cannot write one there. The mark stays on, and the next word
  typed carries it, with the space between. So a selection's marks are those of its words, not of the spaces at its ends.
- Letters typed at the end of a link join it. A space there ends it, since a phone's keyboard has no other way out.
- With the caret in a link, a small box offers open, edit and remove.
- Selected words show the context bar: the marks, link and footnote, and the lists when whole blocks are selected. A host
  turns it off with `no-bubble`. `marks-only` leaves the six marks alone.

**Icons and emoji**

- `:` and a letter, at the start of a block or after a space, lists matching icons and emoji under the caret.
- Up and Down move, and Enter or Tab picks. Escape, a space or moving the caret away closes the list and keeps what was
  typed.
- A known `:name:` typed whole becomes its icon or emoji. A box that cannot hold icons offers only emoji.

**Footnotes**

- A note is typed where notes are drawn: at the end of the page, at a slide's foot, under an outline. It is one line with
  marks and links.
- A tap or Enter on a mark, or the Footnote command, puts the caret in the note. Enter or Escape goes back to the words after
  the mark.
- A note left empty is removed with its mark. Backspace in an empty note does the same.

**Cards**

A table, a placed document, a page break and a horizontal rule are each one character to the caret: the arrows skip it, one
Backspace or Delete removes it, a tap chooses it.

**Paste**

- Our own HTML comes back exactly, with the spaces at its ends. A link to one of our documents, pasted alone, becomes that
  document. Any other address stays words.
- HTML from elsewhere keeps lists with their depth and numbers, headings, tables, links and the six marks. Nothing else
  arrives. Plain text is read as Markdown, and `•` as an item.
- Words that look like syntax stay words.
- A paste is fitted to the box: a label takes the words, a slide items and paragraphs.

**Input**

- During an IME composition the browser edits and no selection is written. The result is read back once, when it ends.
- Focusing never scrolls the page. The caret is kept above the bar and the keyboard. Typing below the middle of the column
  brings its line to the middle.
- Every input is at least 16px, so Safari does not zoom.
- On a host's page that shows tracked changes ([library.md](library.md)), Alt+Enter opens the change the caret is in, else
  the nearest in the paragraph (`text-ghost`).

## 3. Lists and outlines (the Outliner, the lists in the Word Processor and the Presentation Builder)

These are the Outliner's rules. Lists inside a document are words in one box and follow §2, with no handles: Shift+Arrows
select characters there.

- Enter at the end of an item makes the next one, or its first child if its children are showing. At the start it makes an
  empty item above. In the middle it splits.
- Backspace at the start joins the item to the one before. An empty item is removed and its children come out a level.
- Delete at the end joins the next item in.
- Shift+Up and Shift+Down choose whole items with their children. So does a tap on the handle, Escape in the words, or Mod+A
  twice. §6 says what the keys then do.
- A drag by the handle moves the item: dropped on the right half of a row it goes under it, on the left half after it. A
  line shows where.
- Numbered or bulleted belongs to the whole list. `1. ` at the start of an item numbers its list.

## 4. Grids (the Spreadsheet, and a table in the Word Processor)

**Moving and typing**

- The arrows and Tab move between cells. Enter goes down and Shift+Enter up. Shift+Arrows, or a drag, select a range.
- Typing on a selected cell replaces what it holds. F2 or a second tap edits it, with the caret at the end.
- Escape restores what the cell held and keeps the focus on it.
- Delete or Backspace clears the selected cells, and never removes a row or column.
- Copy gives tab-separated text and our table's HTML. A paste moves relative references with it, and widens a table that is
  too narrow for it.
- The handle at the selection's corner fills. A tap on a column's head or a row's number selects it and opens its menu.

**Formulas**

- A selected cell shows its value, so a screen reader reads the result. Its formula is in the formula strip, which edits the
  same cell, and in the cell only while it is edited in place.
- `=` starts a formula. A tap on another cell puts in its reference. A drag, Shift and a click, or Shift+Arrows from there
  make it a range. A missing last `)` is added when the cell is left.
- F4 switches the reference at the caret between `A1`, `$A$1`, `A$1` and `$A1`. A `$` holds that part through a fill, a
  copy or a sort.
- A total row stays at the foot when a column is sorted, is left out of the chart, and takes in a row added right above it
  ([kernel.md](kernel.md) §5).
- Any column can be deleted. References to it become `#REF`.

**Column types**

- A checkbox cell is checked by a tap anywhere in it, or by Space.
- An option cell offers the words its column holds and takes new ones.
- A rich cell is a one-line `<to-text>`. The strip shows its words read-only.
- In a new sheet the first column holds words, the second numbers and the rest words. A column added later holds words.
- On a phone, number, money and percent columns open the numbers keyboard and dates the digits. A formula switches to
  letters at its `=`, and the bar's ABC button does so for the column.
- On a phone, while a cell is edited, the strip is at the top, the column heads take one line, and the cell stays in view.

## 5. Canvases (the Drawing Tool, the Animator, the Diagram Maker)

**Choosing, moving and resizing**

- A tap chooses a shape and a tap on nothing lets go. Shift and a tap adds to the choice. A drag on empty canvas chooses
  every shape inside its box, and Shift adds them.
- A drag moves the chosen shapes, and the handle resizes one. Shift while drawing makes a box square or holds a line to an
  axis.
- The arrows nudge by one grid step, Shift+Arrows by five, and Mod+Arrows resize by one, within the canvas.
- A handle has a 44px hit area under a finger, however small it is drawn.

**Words**

- Words are edited where they are drawn. A form is used only for a value that is not words: a date, an address, an icon.
- A double tap or Enter opens the words. Enter or a tap outside keeps them, Escape restores them.
- Their box lies exactly over the shape's own words, set at 16px or more and scaled to the size shown. It takes the focus in
  the same tap, so iOS raises the keyboard.
- With one shape chosen, a typed character goes after its words. Space, `[` and `]` do not.

**Tools and lines**

- The Drawing Tool's letters pick tools only while the canvas has the focus and no single shape is chosen. Escape returns
  to Select.
- An end of a line let go on a shape, or within a grid step of it, attaches to it and follows it. Ctrl or ⌘ held attaches
  nothing. A chosen line has a handle at each end, which attaches or frees it.

**The context bar and the view**

- The context bar is under the chosen shape, or in the Diagram Maker under the picture's frame. Its order is color, style,
  text size and alignment, then edit, duplicate, front and back, then copy, cut and paste, then delete.
- Mod and the wheel, or a pinch, zooms. The wheel alone scrolls.
- While the drawing fits its frame, a finger's drag on empty canvas chooses. Zoomed in, it pans.
- The hint above a canvas has a fixed height. A sentence that does not fit is left out whole.

## 6. Things in rows and columns (Outliner items, Calendar tasks, Trip Planner stops, Calculator lines, Board cards, slides)

`src/kit/text/rows.ts` implements choosing for every app with rows.

- A tap on a thing's handle (its grip, bullet, number or thumbnail) chooses it. Shift and a tap, or Shift+Up and
  Shift+Down, extend the choice. On a touch screen a handle held for half a second extends it, and a second tap starts
  afresh.
- The context bar's order is Edit, Move up, Move down, the app's own, Indent and Outdent where things nest, Duplicate |
  Copy, Cut, Paste | Delete. Their keys act on everything chosen.
- Enter or Escape puts the caret back in the words, a plain arrow in the row next to the choice. Mod+A chooses every row.
- Escape in the words chooses the row.
- A drag by the handle moves the thing, with a line where it would land. Drags use pointer events, because iOS starts HTML5
  drag and drop only from a long press.
- A one-line thing follows §3's rules for Enter, Backspace and Delete. A paste of several lines makes several things.
- A new thing goes after the current one.
- A name drawn on a thing, such as a column's head, becomes a field in place. Enter or a tap elsewhere keeps it, Escape
  lets it go.

## 7. Pointer and finger

**The bar**

- Left and Right walk its buttons and wrap at the ends, Home and End go to its ends, and Tab leaves it.
- A bar shows at most eight controls, and six at a phone's width (760px). That count includes Insert ▾, More ▾, Undo and
  Redo, and all of them fit without scrolling. The other commands are under More ▾, grouped under headings.
- A command's `more` field decides (kit/core/commands.ts): `true` puts it under More ▾ at every width, `'phone'` at a
  phone's width. Its keys work either way.
- The active drawing tool is shown in the bar even if it belongs under More ▾. Pixel mode's inks are not counted.
- On a touch screen Undo and Redo are pinned at the inline end, outside the scroll. A bar under 360px pins Undo alone.
- test/browser/bar-rest.test.ts checks every app.

**Buttons**

Each is a real `<button>` with a name, 44px under a finger. One that acts on the selection never takes the focus (`keep`),
so a phone's keyboard stays up.

**Menus**

| Keys | In a menu |
|---|---|
| Up, Down | the previous and next item, wrapping |
| Home, End | the first and last item |
| letters | find an item; in Insert ▾ they narrow the list, and Backspace widens it |
| Enter, Space | choose |
| Right, Left | open a submenu and go back, or move between a row's buttons (Download) |
| Escape, Tab | close, with the focus back on the button |

- Right and Left swap in a right-to-left language.
- Opened by a key, a menu focuses its first item. Opened by a pointer, it holds the focus itself. A mouse over an item
  focuses it.
- More ▾ leaves the caret in the words if a command under it acts on them. A command that is on has a check. A submenu
  opens in the menu's place.

**Mod+K** opens the drawer with its search focused, and Enter runs the first result. In words Mod+K is Link.

**Popovers and dialogs**

- Both are native elements, kept inside the visible column. Escape or a tap outside closes them, and the focus goes back to
  what opened them. A document edited in a dialog closes on Escape only while nothing has changed.
- Only one dialog is open at a time: the drawer closes first, and Share closes for Password… and comes back.
- The app makes every password. Only the unlock dialog takes a typed one ([crypto/password.md](crypto/password.md)).

**Gestures**

- Drags work the same with a mouse and a finger. `touch-action: none` is only on what is dragged, and the page does not pan
  during a drag.
- A double tap never zooms the page (`touch-action: manipulation`).
- Nothing needs a long press, since iOS uses it for its selection callout. The browser's own context menu stays.

## 7½. Pinch and size

**The size of everything** scales the whole site for a reader who needs large type.

- It runs from 70% to 200%, by tens in the drawer. A pinch moves it freely and keeps the nearest 5%.
- Words reflow within the screen, and what was under the fingers stays there. The browser's own pinch zoom is off.
- The bar, header, drawer, dialogs and menus stop growing at 120%.
- 100% draws the stylesheet's lengths at 1.3 times (`BASE` in kit/ui/zoom.ts, which explains the mechanism). On an iPhone
  the first size follows the device's text size.
- Lengths are `rem` in the document, `em` in the navigation, and `px` only for hairlines and media queries
  (test/stylesheets.test.ts).
- Print, pictures and exports ignore the size.

**In a spatial picture** (its frame marked `data-spatial`) a pinch zooms the picture about the fingers and two fingers pan
it. The size of everything does not change.

| Picture | Zoom |
|---|---|
| Drawing Tool's canvas, and the Animator's in Draw mode | 50% to 400% |
| Diagram Maker's picture | 25% to 300% |
| Animator's stage in Move mode | 100% to 400% |
| a slide in the show, the Display Link's pages | from 100% to 400% |
| Trip Planner's map | the map's own |

- The zoom rounds to a quarter when the fingers lift. A second finger cancels what the first began.
- On a desktop, Mod and the wheel zoom the picture. Elsewhere they are the browser's own zoom.

## 8. Each app

Deliberate differences from the sections above, and what each app adds. Section 10 lists every key.

### Word Processor

- The document is one box, so Mod+A takes all of it at once, cards included.
- Mod+Shift+L, E, R and J align the block, only while the words have the focus. Mod+Shift+R is otherwise the browser's
  reload.
- Mod+Shift+Enter puts in a page break, which starts a new page in print and in exports. A horizontal rule is a light line
  that never starts one.
- A chosen card has the context bar of §6. Escape or an arrow goes back to the words.
- In a table, Mod+Enter goes back to the words after it, and a second Escape chooses the table.

### Outliner

- Mod+Alt+Up and Mod+Alt+Down fold and unfold an item. Mod+Shift+. and Mod+Shift+, zoom in and out.
- Mod+A while zoomed in takes the zoomed items.
- A placed document is a whole row.
- Drawn as a mind map, family tree or swimlanes, the outline is a Diagram Maker picture.

### Presentation Builder

- Enter in the headline goes to the slide's words, as Delete does at its end.
- Mod+Shift+Enter makes a new slide in every format. Mod+Alt+Enter presents.
- PageUp and PageDown change slides only while the thumbnails have the focus.
- In the show, P or its button opens the presenter window: the slide, the next one, the notes and the time. N shows or hides
  the notes.
- In the show, a finger's swipe turns the slide.
- Something from Insert ▾ goes under the headline of a slide that has nothing else, or on a new slide.
- The editing canvas keeps the slide's shape at every width, and its type shrinks with it.
- On a phone, while a box is being typed in, the thumbnails sit right above the bar. A tap on one goes to that slide with the
  caret in the same box and the keyboard up.
- A horizontal rule is dropped here; a page break is the next slide.

### Spreadsheet

- Mod+D fills down. Mod+Alt+= and Mod+Alt+- insert and delete rows.
- Alt+Up and Alt+Down move the selected rows. Formulas follow.

### Calculator

- In the entry line, Up and Down recall lines of the tape and Escape clears it. The entry is not in the undo history.
- A sign (`+ − × ÷ ^ % !`) typed right after Enter or `=` goes on from the last answer (`ans`).
- A line with no answer says why beside it.
- Calculator and Graph in the bar put the focus in the entry line.

### Drawing Tool

- A label holds the six marks and nothing else. Shift+Enter makes a line break, written ` | ` in the table.
- A round handle above a shape rotates it, and Shift holds it to 15° steps. `[`, `]` and the bar's buttons rotate by 15°.
  Lines and joins do not rotate.
- A text shape is left, centered or right: one Align button goes to the next, and Mod+Shift+L, E and R set each. Words in a
  box are always centered.
- Alt+Up and Alt+Down move the chosen shapes one place in the stack.
- With the Join tool, the arrows go from shape to shape and Enter takes each end. K joins two chosen shapes.
- A text shape left with no words is removed.

### Diagram Maker

Tapping and typing:

- One tap opens a thing's words. A drag of more than 6px moves the thing. There is no grip.
- A tap on empty space makes a thing there with its words selected, so typing replaces them. Escape removes it again.
- Words are plain, with no marks. Shift+Enter is a second line where the kind draws one: a role, a family's years, what
  happened on a date.
- No separator of the format has to be typed or avoided: the code escapes them. Two keys act, only at the end of the words:
  a comma after a guest or a thing in a set makes the next one, and a `+` after a family's name starts the partner's.
- Enter ends editing. After a new thing, it also offers the next one as a faint ghost, which is not in the document. A tap,
  Enter, Space or a letter on the ghost makes it real. Anything else drops it.
- The names of lanes, tables and sets, and a connection's words, are typed where they are drawn.

Trees and swimlanes:

- In a tree and in swimlanes, Tab puts a thing under the one before it and Shift+Tab brings it out. Where it cannot move,
  Tab moves the focus.
- In swimlanes a tap in a lane adds its step last. A dragged step goes to the lane and place where it is dropped, and the
  others stay. The empty band under the last lane is a new lane.
- Swimlanes wider than the frame scroll sideways and keep the lanes' names in view.
- A change of kind between swimlanes and a tree keeps every line with its arrow and words, and every step's lane.

Lines and shapes:

- Join in the bar starts from the current thing, or from the next one tapped. The next tap makes the connection. Escape or
  Join again cancels.
- A tap on a line opens its words, with its kind and Delete in the context bar. This includes a tree's own lines and the
  lines between a swimlane's steps.
- A thing drawn as a box has Shape in its context bar, written as a class such as `{.diamond}`.

### Animator

- Draw mode is the Drawing Tool without pixel mode. The rest of these are Move mode's.
- Space plays. `,` and `.` step a frame, and so do Left and Right with nothing chosen. K adds a keyframe.
- At the first frame, a move of a shape with no keyframes is recorded at the last frame, and the time goes there. The shape
  then travels from where it was drawn to where it was dropped. Any other move is recorded at the current time.
- Play from the last frame starts at the first.
- Depth is which shape is in front, Spin a turn in the plane, and Turn a turn about the upright axis, like a card's.

### Calendar

- A tap on an entry opens a dialog, because dates need fields. Done writes it as one step, Escape writes nothing.
- In the month, the arrows walk the days and PageUp and PageDown the months. Shift+Arrows select days, and Enter makes an
  event over them.
- A time typed at the start or end of an event's words ("Standup 10am") sets its time and leaves the words on Done, unless
  the time was set by hand. A lone "10:30" sets the time and stays in the words, since "John 3:16" is not a time.
- The schedule's tasks are rows. Mod+Alt+Left and Mod+Alt+Right move a task a day, and Alt+Enter opens its dates.
- Entries in the month are drawn small. Every entry is also in the list below it, in 44px rows.

### Trip Planner

- Enter in a stop's name goes to its note, and Enter in the note asks for the next stop by name. Backspace at the start of
  a note goes back to the name. Backspace in an empty stop removes it. Stops do not split or join.
- A tap on the map adds a stop. A double tap zooms and adds none. The map keeps its own wheel and pinch.
- The arrows nudge a focused pin, and Delete removes its stop.
- A tap on a stop's row outside its words chooses it.

### Board

The Board is in the library and not on the site ([library.md](library.md)), so section 10 does not list its keys. They are
in src/apps/board/commands.ts.

Cards:

- A title is typed where it is drawn. The other cells are fields in a dialog, opened by Alt+Enter, Open or a double tap
  outside the title. Done writes only the fields that were edited, as one step. Escape writes nothing.
- A tap outside a title being typed chooses the card.
- A card is dragged from anywhere on it: by a mouse once it has moved 6px, by a finger once it has been held still for
  200ms. A finger that moves at once scrolls.
- Mod+Alt+Left and Mod+Alt+Right carry a card across lanes. Chosen cards also take Mod+Left and Mod+Right, which stay the
  caret's in a title. Move to… in the context bar does it without a drag.
- Left at a title's start and Right at its end go to the card beside it in the next lane.

Lanes:

- A double click, Enter or F2 on a lane's name renames it. An empty name or another lane's is refused with a message.
- A double click or a tap on a lane's head selects the lane. It then shows handles for its width, a row of colors, and
  buttons for Move left, Move right, Add a card and Delete lane. Each change is made at once. Escape or a press elsewhere
  lets it go.
- Add a card is under every lane. An empty lane takes a click.
- Lanes scroll sideways, and stack where the board is narrower than two lanes.

## 9. Checking an app

Walk every rule above with the keyboard, then the mouse, then WebKit at 390px. Fix a shortcut that means something else
first.

## 10. The commands

Every bar, menu, context bar and key comes from one registry, src/kit/core/commands.ts. A command declares its words, icon,
keys, scope, where it is drawn and when it applies, beside the editor that runs it: an app's `commands.ts`, or the kit's
`keys.ts`, `text-commands.ts` and `rows-commands.ts`.

`npm run commands` writes the tables below. Do not edit them; a test fails when they are out of date. In them:

- Keys are written `Mod+Alt+Shift+Key`.
- `at:` is where in the app the key works: the canvas, a cell, the thumbnails (`rail`), the show.
- The drawer's search offers every command that applies now, except one that only its keys can run (`press: true`): an
  arrow, a key at the caret, Escape.
- The search also finds a command by its `words`, other words people type for it ("photo" finds Picture…). They are
  translated and never shown.
- Rows of data (`data: true`: a theme, a color, a new document of each app) are left out. So are menus of the document's own
  data, such as a sheet's column types.

test/commands.test.ts checks the registry: among other things, that no key is bound twice in one place, that a key an inner
scope takes from an outer one is listed with its reason, and that a test runs every command.
test/browser/commands-states.test.ts runs each app's commands from many states of its editor. After each one the text must be
in its standard form, and one undo must give back the text from before.

<!-- commands:begin (generated by `npm run commands` from the registry, src/kit/core/commands.ts: do not edit by hand) -->

### Everywhere (the page) (`kit`)

| Keys | Command | Where |
|---|---|---|
| `Mod+Z` | Undo | bar |
| `Mod+Shift+Z`, `Mod+Y` | Redo | bar |
| `Mod+F` | Find in this document | drawer |
| `Mod+S` | Save to this device | keys only |
| `Mod+Shift+S` | Share… | drawer |
| `Mod+Shift+D` | Download | drawer |
| `Mod+P` | Print, or save as PDF | keys only |
| `Mod+/` | Show these shortcuts | keys only |
|  | Zoom in | drawer |
|  | Zoom out | drawer |
|  | Reset zoom | drawer |
| `Mod+K` | Find app, doc, template, or command | keys only |

### Words (wherever words are typed) (`text`)

| Keys | Command | Where |
|---|---|---|
|  | Comment | context |
| `Mod+X` | Cut | context |
| `Mod+C` | Copy | context |
| `Mod+V` | Paste | context |
| `Mod+B` | Bold | More ▾, context |
| `Mod+I` | Italic | More ▾, context |
| `Mod+U` | Underline | More ▾, context |
| `Mod+Shift+X` | Strikethrough | More ▾, context |
| `Mod+Shift+H` | Highlight | More ▾, context |
| `Mod+E` | Code | More ▾, context |
| `Mod+K` | Link | More ▾, context |
|  | Footnote | More ▾, context |
|  | Bulleted list | bar, context |
|  | Numbered list | More ▾, context |
| `Tab` | Indent | More ▾ |
| `Shift+Tab` | Outdent | More ▾ |
| `Alt+ArrowUp` | Move up | keys only |
| `Alt+ArrowDown` | Move down | keys only |
| `Mod+Enter` | Check or uncheck a task | keys only |
| `Mod+A` | Select all (this field first, then the whole document) | keys only |
| `Alt+Enter` | Open this change | keys only, a host’s page alone |

### Rows chosen whole (`rows`)

| Keys | Command | Where |
|---|---|---|
| `Enter` | Edit | context |
| `Escape` | Close or deselect | keys only |
| `Alt+ArrowUp` | Move up | context |
| `Alt+ArrowDown` | Move down | context |
| `Tab` | Indent | context |
| `Shift+Tab` | Outdent | context |
| `Mod+D` | Duplicate | context |
| `Mod+C` | Copy | context |
| `Mod+X` | Cut | context |
| `Mod+V` | Paste | context |
| `Delete`, `Backspace` | Delete | context |
| `Shift+ArrowUp`, `Shift+ArrowDown` | Extend selection | keys only |
| `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` | Back to text | keys only |
| `Mod+A` | Select all (this field first, then the whole document) | keys only |

### Word Processor (`write`)

| Keys | Command | Where |
|---|---|---|
|  | Table | insert ▾ |
|  | Tiny Little Office Doc… | insert ▾ |
|  | QR code of this document | insert ▾ |
|  | Picture… | insert ▾ |
|  | Date | insert ▾ |
|  | Horizontal rule | insert ▾ |
| `Mod+Shift+Enter` | Page break | insert ▾, at: words |
|  | Title | bar (More ▾ on a phone) |
|  | Heading | bar |
|  | Subheading | More ▾ |
|  | Paragraph | More ▾ |
| `Mod+Shift+L` | Align left | align ▾, at: words |
| `Mod+Shift+E` | Center | align ▾, at: words |
| `Mod+Shift+R` | Align right | align ▾, at: words |
| `Mod+Shift+J` | Justify | align ▾, at: words |
|  | Letter | paper ▾ |
|  | A4 | paper ▾ |
|  | Icon | More ▾ |
| `Enter` | Edit | context, at: card |
|  | Align left | context, at: card |
|  | Center | context, at: card |
|  | Align right | context, at: card |
|  | Open in a new tab | context |
| `Alt+ArrowUp` | Move up | context, at: card |
| `Alt+ArrowDown` | Move down | context, at: card |
| `Mod+D` | Duplicate | context, at: card |
| `Mod+C` | Copy | context, at: card |
| `Mod+X` | Cut | context, at: card |
| `Mod+V` | Paste | context, at: card |
| `Delete`, `Backspace` | Delete | context, at: card |
| `Escape`, `ArrowDown`, `ArrowRight` | Back to text | keys only, at: card |
| `ArrowUp`, `ArrowLeft` | Back to text | keys only, at: card |

### Outliner (`outline`)

| Keys | Command | Where |
|---|---|---|
|  | Item | insert ▾ |
|  | Tiny Little Office Doc… | insert ▾ |
|  | Task | insert ▾ |
|  | Due date | insert ▾ |
|  | Statuses | insert ▾ |
| `Tab` | Indent | bar, at: words |
| `Shift+Tab` | Outdent | bar, at: words |
| `Alt+ArrowUp` | Move up | More ▾, at: words |
| `Alt+ArrowDown` | Move down | More ▾, at: words |
|  | Numbered | More ▾ |
| `Mod+Shift+,` | Zoom out | More ▾, at: words, drawer on a phone |
| `Mod+Shift+.` | Zoom in | More ▾, at: words |
|  | Collapse all | More ▾, drawer on a phone |
|  | Expand all | More ▾, drawer on a phone |
|  | Connect | More ▾ |
|  | Icon | More ▾ |
|  | As a page | view ▾ |
|  | Agenda | view ▾, drawer on a phone |
|  | By status | view ▾, drawer on a phone |
|  | Show as slides | view ▾ |
|  | Draw as a mind map | view ▾ |
|  | Draw as swimlanes | view ▾ |
|  | Draw as an org chart | view ▾ |
|  | Draw as a family tree | view ▾ |
|  | Draw as a network | view ▾ |
|  | Calendar | view ▾ |
| `Mod+Enter` | Check or uncheck a task | keys only, at: words |
| `Mod+Alt+ArrowUp`, `Mod+Alt+ArrowDown` | Collapse or expand | keys only, at: words |
| `Mod+D` | Duplicate | keys only, at: words |
| `Delete`, `Backspace` | Delete | keys only, at: words |
| `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` | Next or previous | keys only, at: words |

### Presentation Builder (`deck`)

| Keys | Command | Where |
|---|---|---|
|  | Bullets slide | insert ▾ |
|  | Title slide | insert ▾ |
|  | Two-column slide | insert ▾ |
|  | Big icon slide | insert ▾ |
|  | Four more pages | insert ▾ |
|  | Table | insert ▾ |
|  | Tiny Little Office Doc… | insert ▾ |
|  | QR code of this document | insert ▾ |
|  | Picture… | insert ▾ |
| `Mod+Alt+Enter` | Present | bar, at: slide, drawer on a phone |
|  | Print layout | bar, drawer on a phone |
|  | Bullets | layout ▾ |
|  | Title | layout ▾ |
|  | Two columns | layout ▾ |
|  | Big icon | layout ▾ |
|  | The theme's color | look ▾ |
|  | Fade | transition ▾ |
|  | Cut | transition ▾ |
|  | Slide | transition ▾ |
|  | Zoom | transition ▾ |
|  | Slides | format ▾ |
|  | Zine | format ▾ |
|  | Booklet | format ▾ |
|  | Brochure | format ▾ |
|  | Comic | format ▾ |
|  | Poster | format ▾ |
|  | Name badges | format ▾ |
|  | One-sided | format ▾ |
|  | Two-sided | format ▾ |
|  | End with a QR code of this deck | More ▾, drawer on a phone |
| `Alt+ArrowUp` | Move slide up | More ▾, at: words |
| `Alt+ArrowDown` | Move slide down | More ▾, at: words |
|  | Delete slide | More ▾ |
|  | Icon | More ▾ |
| `Mod+Shift+Enter` | A new slide | keys only, at: slide |
| `Mod+Enter` | Done | keys only, at: words |
| `Mod+D` | Duplicate | keys only, at: slide |
| `PageUp`, `PageDown` | Previous or next slide | keys only, at: rail |
| `ArrowRight`, `Space`, `PageDown`, `Enter` | Next line or slide (presenting) | keys only, at: show |
| `ArrowLeft`, `PageUp`, `Backspace` | Back (presenting) | keys only, at: show |
| `End` | Whole slide (presenting) | keys only, at: show |
| `N`, `Shift+N` | Notes | keys only, at: show |
| `P` | Presenter window | keys only, at: show |
| `Escape` | Stop presenting | keys only, at: show |

### Spreadsheet (`sheet`)

| Keys | Command | Where |
|---|---|---|
|  | Letters keyboard | bar |
| `Mod+Alt+=` | Row above | insert ▾, at: cell |
|  | Row below | insert ▾ |
|  | Column after | insert ▾ |
|  | Chart | insert ▾ |
|  | No chart | chart ▾ |
|  | Bars | chart ▾ |
|  | Lines | chart ▾ |
|  | Pie | chart ▾ |
|  | Flows (Sankey) | chart ▾ |
| `Mod+D` | Fill down from the top row | More ▾, context, at: cell |
|  | Fill right from the first column | More ▾, context |
|  | Fit the columns to the page | More ▾, drawer on a phone |
|  | Show all the text | More ▾, drawer on a phone |
|  | Lock these cells so readers can’t change them | More ▾ |
| `Mod+C` | Copy | context, at: cell |
| `Mod+X` | Cut | context, at: cell |
| `Mod+V` | Paste | context, at: cell |
| `Delete`, `Backspace` | Clear cells | context, at: cell |
|  | Insert a row above | row ▾ |
|  | Insert a row below | row ▾ |
| `Alt+ArrowUp` | Move up | row ▾, at: cell |
| `Alt+ArrowDown` | Move down | row ▾, at: cell |
| `Mod+Alt+-` | Delete  | row ▾, at: cell |
| `Mod+A` | Select all (this field first, then the whole document) | keys only, at: cell |
| `Mod+Enter` | Done | keys only, at: cell |
| `Tab`, `Shift+Tab` | Indent or outdent a list item; next cell in a table | keys only, at: cell |
| `F2` | Edit cell with cursor at end | keys only, at: cell |
| `F4` | Switch between A1 and $A$1 | keys only, at: cell |
| `Shift+ArrowUp`, `Shift+ArrowDown`, `Shift+ArrowLeft`, `Shift+ArrowRight` | Extend selection | keys only, at: cell |
| `Space` | Check or uncheck a task | keys only, at: cell |
| `Escape` | Close or deselect | keys only, at: cell |
| `Escape` | Restore cell value | keys only, at: cell |
| `Enter`, `Shift+Enter`, `ArrowDown`, `ArrowUp`, `ArrowLeft`, `ArrowRight` | Next or previous | keys only, at: cell |

### Calculator (`calc`)

| Keys | Command | Where |
|---|---|---|
|  | Calculator | bar, drawer on a phone |
|  | Graph | bar, drawer on a phone |
|  | Sine | insert ▾ |
|  | Cosine | insert ▾ |
|  | Tangent | insert ▾ |
|  | Natural log | insert ▾ |
|  | Log base ten | insert ▾ |
|  | Square root | insert ▾ |
|  | Absolute value | insert ▾ |
|  | Factorial | insert ▾ |
|  | e, the number | insert ▾ |
|  | x, for a graph | insert ▾ |
|  | Convert to | insert ▾ |
|  | Derivative | insert ▾ |
|  | Simplify | insert ▾ |
|  | Clear the tape | bar, drawer on a phone |
| `Enter` | Done | keys only, at: entry |
| `ArrowUp`, `ArrowDown` | Next or previous | keys only, at: entry |
| `Escape` | Clear the line | keys only, at: entry |
| `Mod+A` | Select all (this field first, then the whole document) | keys only, at: entry |
| `Enter` | Done | keys only, at: line |
| `Escape` | Close or deselect | keys only, at: line |
| `Alt+ArrowUp`, `Alt+ArrowDown` | Move the selected items up or down | keys only, at: line |
| `Shift+ArrowUp`, `Shift+ArrowDown` | Extend selection | keys only, at: line |
| `ArrowUp`, `ArrowDown` | Next or previous | keys only, at: line |
| `Mod+D` | Duplicate | keys only, at: line |
| `Mod+A` | Select all (this field first, then the whole document) | keys only, at: line |
| `Backspace` | Delete | keys only, at: line |

### Drawing Tool (`draw`)

| Keys | Command | Where |
|---|---|---|
|  | Rectangle | insert ▾ |
|  | Rounded box | insert ▾ |
|  | Ellipse | insert ▾ |
|  | Diamond | insert ▾ |
|  | Hexagon | insert ▾ |
|  | Parallelogram | insert ▾ |
|  | Cylinder | insert ▾ |
|  | Note | insert ▾ |
|  | Text | insert ▾ |
|  | Line | insert ▾ |
|  | Arrow | insert ▾ |
|  | Join two shapes | insert ▾ |
|  | Icon… | insert ▾ |
|  | Pen | insert ▾ |
|  | Freehand | insert ▾ |
| `V` | Select | bar, at: canvas |
| `R` | Rectangle | bar (More ▾ on a phone), at: canvas |
| `E` | Ellipse | More ▾, at: canvas |
| `D` | Diamond | More ▾, at: canvas |
| `L` | Line | More ▾, at: canvas |
| `A` | Arrow | More ▾, at: canvas |
| `T` | Text | bar (More ▾ on a phone), at: canvas |
| `K`, `Shift+K` | Join two shapes | More ▾, at: canvas |
| `P` | Pen | More ▾, at: canvas |
| `F` | Freehand | bar, at: canvas |
|  | Shapes | mode ▾ |
|  | Pixels 8×8 | mode ▾ |
|  | Pixels 16×16 | mode ▾ |
|  | Pixels 32×32 | mode ▾ |
|  | Pixels 64×64 | mode ▾ |
|  | Remove background | mode ▾ |
|  | Place an icon | More ▾ |
|  | Add alt text: describe this drawing for people who cannot see it | More ▾, drawer on a phone |
|  | Zoom out | More ▾, drawer on a phone |
|  | Zoom in | More ▾, drawer on a phone |
|  | Solid line | context |
|  | Dashed line | context |
|  | Dotted line | context |
|  | No fill | context |
|  | Gray fill | context |
|  | Solid fill | context |
|  | Small text | context |
|  | Medium text | context |
|  | Large text | context |
|  | Extra large text | context |
|  | Align: left | context |
| `[` | Rotate left | context, at: canvas |
| `]` | Rotate right | context, at: canvas |
| `Enter` | Edit text | context, at: canvas |
|  | Join two shapes | context |
| `Mod+D` | Duplicate | context, arrange ▾, at: canvas |
|  | Bring to front | context, arrange ▾ |
|  | Send to back | context, arrange ▾ |
| `Mod+C` | Copy | context, at: canvas |
| `Mod+X` | Cut | context, at: canvas |
| `Mod+V` | Paste | context, insert ▾, at: canvas |
| `Delete`, `Backspace` | Delete | context, arrange ▾, at: canvas |
| `Enter` | Done | keys only, at: canvas |
| `Escape` | Close or deselect | keys only, at: canvas |
| `Backspace` | Delete | keys only, at: canvas |
| `Escape` | Close or deselect | keys only, at: canvas |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Enter` | Join two shapes | keys only, at: canvas |
| `Mod+A` | Select all (this field first, then the whole document) | keys only, at: canvas |
| `Mod+Shift+L` | Align: left | keys only, at: canvas |
| `Mod+Shift+E` | Align: center | keys only, at: canvas |
| `Mod+Shift+R` | Align: right | keys only, at: canvas |
| `Alt+ArrowUp`, `Alt+ArrowDown` | Move the selected items up or down | keys only, at: canvas |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Shift+ArrowLeft`, `Shift+ArrowRight`, `Shift+ArrowUp`, `Shift+ArrowDown`, `Mod+ArrowLeft`, `Mod+ArrowRight`, `Mod+ArrowUp`, `Mod+ArrowDown` | Nudge selected shapes | keys only, at: canvas |
|  | Eraser | bar |
|  | Pencil | bar |
|  | Fill | bar |
|  | Clear the grid | More ▾ |
|  | Background | More ▾ |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown` | Tap or drag to paint; the arrow keys move, Enter paints. | keys only, at: pixels |
| `Enter`, `Space` | Tap or drag to paint; the arrow keys move, Enter paints. | keys only, at: pixels |

### Diagram Maker (`diagram`)

| Keys | Command | Where |
|---|---|---|
|  | Mind map | kind ▾ |
|  | Org chart | kind ▾ |
|  | Family tree | kind ▾ |
|  | Swimlanes | kind ▾ |
|  | Timeline | kind ▾ |
|  | Venn | kind ▾ |
|  | Seating chart | kind ▾ |
|  | Network | kind ▾ |
|  | Idea | insert ▾ |
|  | Join | bar |
|  | Print place cards | More ▾, drawer on a phone |
|  | Zoom out | More ▾, drawer on a phone |
|  | Zoom in | More ▾, drawer on a phone |
| `Alt+ArrowUp` | Move up | context, at: thing |
| `Alt+ArrowDown` | Move down | context, at: thing |
|  | Add after | context |
|  | Add a branch | context |
|  | Icon | context |
|  | Shape | context |
|  | Add a step | context |
|  | Join | context |
|  | Arrow | context |
| `Tab` | Indent | context, at: thing |
| `Shift+Tab` | Outdent | context, at: thing |
| `Mod+D` | Duplicate | context, at: thing |
| `Mod+C` | Copy | context, at: thing |
| `Mod+X` | Cut | context, at: thing |
| `Mod+V` | Paste | context, at: thing |
| `Delete`, `Backspace` | Delete | context, at: thing |
| `Enter`, `Space` | Edit | keys only, at: thing |
| `Mod+Alt+ArrowLeft` | Move left | keys only, at: thing |
| `Mod+Alt+ArrowRight` | Move right | keys only, at: thing |
| `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` | Next or previous | keys only, at: thing |
| `ArrowDown`, `ArrowRight` | Next or previous | keys only, at: picture |
| `Escape` | Close or deselect | keys only, at: picture |
| `Mod+Enter` | Done | keys only, at: words |

### Animator (`anim`)

| Keys | Command | Where |
|---|---|---|
| `Space` | Play | bar, at: stage, drawer on a phone |
|  | Impact | fx ▾ |
|  | 3D | fx ▾ |
|  | Shadow | fx ▾ |
|  | Neon | fx ▾ |
|  | Outline | fx ▾ |
|  | Rainbow | fx ▾ |
|  | Mirror | fx ▾ |
|  | Wobble | fx ▾ |
|  | Blur | fx ▾ |
|  | Settings | bar |
|  | Duplicate this frame | frame ▾ |
|  | A frame earlier | frame ▾ |
|  | A frame later | frame ▾ |
|  | Delete this frame | frame ▾ |
|  | Draw | drawer |
|  | Move | drawer |
|  | Loop forever | loop ▾ |
|  | Play once | loop ▾ |
|  | Back and forth | loop ▾ |
|  | 2 times | loop ▾ |
|  | 3 times | loop ▾ |
|  | 5 times | loop ▾ |
|  | 10 times | loop ▾ |
|  | Loop forever | loop ▾ |
| `K` | Add keyframe | context, at: stage |
|  | Remove keyframe | context |
| `Enter` | Edit text | context, at: stage |
| `Mod+D` | Duplicate | context, at: stage |
| `Mod+C` | Copy | context, at: stage |
| `Mod+X` | Cut | context, at: stage |
| `Mod+V` | Paste | context, at: stage |
| `Delete`, `Backspace` | Delete | context, at: stage |
| `,`, `.` | Previous or next frame | keys only, at: stage |
| `Home`, `End` | First or last frame | keys only, at: stage |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Shift+ArrowLeft`, `Shift+ArrowRight`, `Shift+ArrowUp`, `Shift+ArrowDown`, `Mod+ArrowLeft`, `Mod+ArrowRight`, `Mod+ArrowUp`, `Mod+ArrowDown` | Nudge selected shapes, or step one frame | keys only, at: stage |
| `Mod+A` | Select all (this field first, then the whole document) | keys only, at: stage |
| `Escape` | Close or deselect | keys only, at: stage |

### Calendar (`cal`)

| Keys | Command | Where |
|---|---|---|
|  | Previous month | bar, drawer on a phone |
|  | Today | bar, drawer on a phone |
|  | Next month | bar, drawer on a phone |
|  | Month | view ▾ |
|  | Year | view ▾ |
|  | Schedule | view ▾ |
|  | Event | insert ▾ |
|  | Task | insert ▾ |
|  | Time zone | More ▾, drawer on a phone |
| `Mod+Alt+ArrowLeft` | A day earlier | context, at: rows |
| `Mod+Alt+ArrowRight` | A day later | context, at: rows |
| `Alt+Enter` | Edit dates… | context, at: rows |
| `Tab`, `Shift+Tab` | Indent or outdent a list item; next cell in a table | keys only, at: words |
| `Alt+ArrowUp`, `Alt+ArrowDown` | Move the selected items up or down | keys only, at: words |
| `ArrowUp`, `ArrowDown` | Next or previous | keys only, at: words |
| `Mod+D` | Duplicate | keys only, at: words |
| `Mod+Enter` | Check or uncheck a task | keys only, at: words |
| `Mod+Alt+ArrowLeft` | A day earlier | keys only, at: words |
| `Mod+Alt+ArrowRight` | A day later | keys only, at: words |
| `Alt+Enter` | Edit dates… | keys only, at: words |
| `Enter` | Event | keys only, at: day |
| `Escape` | Close or deselect | keys only, at: day |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Shift+ArrowLeft`, `Shift+ArrowRight`, `Shift+ArrowUp`, `Shift+ArrowDown`, `Home`, `End`, `PageUp`, `PageDown` | Next or previous | keys only, at: day |
| `Delete`, `Backspace` | Delete | keys only, at: entry |
| `Mod+D` | Duplicate | keys only, at: entry |

### Trip Planner (`trip`)

| Keys | Command | Where |
|---|---|---|
|  | A place by name… | insert ▾ |
|  | Add a stop at the map’s center | insert ▾ |
|  | Hours of driving | units ▾ |
|  | Miles | units ▾ |
|  | Kilometers | units ▾ |
|  | Connect stops in order | More ▾, drawer on a phone |
|  | Show the whole route | More ▾, drawer on a phone |
|  | Where I am | More ▾, drawer on a phone |
|  | Map | bar, drawer on a phone |
| `Mod+Alt+Enter` | Present | bar, drawer on a phone |
|  | Show on the map | context, at: rows |
| `Alt+ArrowUp`, `Alt+ArrowDown` | Move the selected items up or down | keys only, at: words |
| `Mod+D` | Duplicate | keys only, at: words |
| `ArrowUp`, `ArrowDown` | Next or previous | keys only, at: words |
| `ArrowRight`, `Space`, `PageDown`, `Enter` | Next stop (presenting) | keys only, at: show |
| `ArrowLeft`, `PageUp`, `Backspace` | Previous stop (presenting) | keys only, at: show |
| `Home`, `End` | First or last | keys only, at: show |
| `Escape` | Stop presenting | keys only, at: show |
| `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Shift+ArrowLeft`, `Shift+ArrowRight`, `Shift+ArrowUp`, `Shift+ArrowDown` | Nudge selected shapes | keys only, at: pin |
| `Delete`, `Backspace` | Delete | keys only, at: pin |
| `Escape` | Close or deselect | keys only, at: pin |

<!-- commands:end -->
