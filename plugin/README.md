# Bookspaces (prototype)

An Obsidian plugin that shows each book as a side nav panel, driven by a `BOOKSPACE.md` file in the book's folder. See [../SPEC.md](../SPEC.md).

**What this prototype does (M0 + M1, read-only):** parses `BOOKSPACE.md`; shows parts, separators, nesting and a fixed order; greys out stubs (plain `- Title` lines, links to missing pages); highlights the current page; groups unlisted pages under "Unsorted"; has a Bookspaces list (searchable list of books, grouped by the parent folder of each book, alphabetical) with a back control from each book, "Open Bookspace…" and "Show bookspaces" commands, and a title filter; remembers per device whether each book is fully expanded or collapsed, plus branches you toggled by hand (collapsible books also get "Expand all" / "Collapse all" in the gear and empty-space menus).

**Glossary:** a "Glossary" row above Unsorted opens a generated, read-only page listing every boldfaced term of the book alphabetically with its sentence (like a printed glossary). A definition is extracted from lines such as `**term** — definition` (also `–`, ` - `, `**term**: …`, `**term:** …`), so the line reads `term — definition` without repeating the term. Add your own regexes (named groups `(?<term>…)` and `(?<def>…)`) in Settings, Bookspaces, Glossary definition patterns; there is a "Try it" box. Click a term to jump to the page and highlight the term. Turn it off with `bookspaceGlossary: false` or "Show glossary" in the gear menu; command "Open glossary".

**Glossary term marks:** in a page of a book, that book's glossary terms get a dotted underline and a small "?" icon (editing view and reading view; not inside code, links, headings, bold or frontmatter). Every occurrence is underlined; the first one on the page also has the icon, unless the page itself defines the term (then underline only). Hover a term to see its definition; click or tap the icon to jump to the definition on its page (the Glossary opens at the term when it is defined on several pages). Whole words, any case. Turn it off in Settings, Bookspaces, "Underline glossary terms" (on by default, for all books).

**Page glossary:** its tab appears in the right sidebar next to Backlinks and Outline the first time the plugin loads (closing it keeps it closed). The right-sidebar panel shows the page you are reading (there is no command or ribbon icon for it): "Defined in this page" (terms this page defines) and "Mentioned in this page" (other glossary terms of the book that appear in its text, outside code, links, headings and bold), each with its definition and a "+N more" when other pages define the term too. It follows the active page and updates as you edit. Click a term to jump to its definition (in place on this page, on its page, or in the Glossary when several pages define it). A page outside a book, or a book with the glossary off, shows a short message instead.

**Flashcards:** open a book's Glossary and choose "Flashcards" in its "..." menu (tab menu). Each glossary term becomes a card in random order: the term on the front, and tapping flips it to the sentence that defines it (a term alone on its page has no sentence) with a small "from <page>" link that opens the page. Previous and next buttons (or the left and right arrow keys; Space or Enter flips) go through the deck and wrap around, a counter shows "3 / 24", and Shuffle deals again. Nothing is saved or scored. The Quotes page's "..." menu has the same "Flashcards" item: each quote becomes a card with its comment on the front and the quote on the back (a quote without a comment is shown as a card with only the quote, no flip). The tab is titled "Flashcards · Glossary · book" or "Flashcards · Quotes · book". There is no command or ribbon icon for it.

**Tags:** a "Tags" row below Glossary opens a generated, read-only page that groups the book's pages by tag (inline `#tags` and frontmatter `tags`). Each tag is a heading; under it each page shows its title and, in grey, where it sits in the book (`Part › Parent page`). Nested tags are separate groups (`#interview/google` is not under `#interview`). Click a page to open it with the first `#tag` selected. The row appears only when the book has tags. Turn it off with `bookspaceTags: false` or "Show tags" in the gear menu.

**Quotes:** a "Quotes" row below Tags opens a generated, read-only page that lists every quote (`>` blockquote) of the book's pages in navigation order, with a filter box at the top. Each item shows the paragraph just above the quote in bold (if there is one), the quote itself with its formatting and links, and in grey where it is (`Part › Parent › Page`). A long quote is clipped; tap it to read all of it. Click the grey line to open the page with the quote selected. Callouts and code blocks are not quotes. A last quote paragraph written `— Source` is shown as the quote's reference, and `#tags` in the comment are listed under it. Quotes that are not in a page yet can live in `BOOKSPACE_QUOTES.md` (the Bookspace's inbox, written by the plugin; they appear last with the source "Inbox"). Add one with the command "Add quote…" or the "Add quote…" button on the Quotes page; select text in a page and run "Add selection to Quotes" (command, or the editor's right-click menu) to start from it. The dialog has Quote, Comment, Tags (`faith, category/topic`), Reference and, when needed, the Bookspace; "Save and add another" keeps the Bookspace; Ctrl/Cmd+Enter saves. An inbox quote's "⋯" menu has Edit… and Delete. Tags show as chips under the comment (the comment is shown without them); tap chips to keep only quotes with all of them (`category` also matches `category/topic`), "Clear all" resets. Turn it off with `bookspaceQuotes: false` or "Show quotes" in the gear menu.

**Concepts:** keep terms in `BOOKSPACE_CONCEPTS.md` next to `BOOKSPACE.md`, one per line as `- **term** — definition` (the definition is optional). Run the command "Add concept…" to add one (it starts on the book of the page you are reading; a repeated term is warned about first). On a page, "Add to concepts" (the note's "•••" menu, the file explorer's right-click menu, or the page's right-click menu in the left nav) opens the same dialog with the page's title as the term and its first paragraph as the definition, both editable. A "Concepts" row below Quotes opens a page listing them, with a filter, an "Add concept…" button and a "⋯" button on each item to edit it, delete it, or "Create page" (pick where it goes with "Place new page under…"; the page starts with the term and its definition, opens ready to write more, and the concept leaves the list). A concept without a definition is shown as still to do; one that a page defines in bold shows "defined in <page>". Every concept also appears in the Glossary (source "Concepts"; one without a definition shows "No definition yet"), is underlined like other terms and listed in the Page glossary; a page's own bold definition wins. The "defined in <page>" badge works even when the book's Glossary is turned off (the Glossary and the underlines then stay off too). The page's "..." menu has "Flashcards". The file is not a page. Turn it off with `bookspaceConcepts: false` or "Show concepts" in the gear menu.

**Import Bookspace:** a book can import other Bookspaces. In the gear menu choose "Import from other Bookspaces…", tick the Bookspaces and Save (it is kept as `bookspaceImports`, a list of book folders, in `BOOKSPACE.md`; the old name `bookspaceImportGlossary` is still read, with a warning to rename it, and is removed when you save from the dialog). An imported Bookspace brings two things. First, its glossary terms (boldfaced terms and concepts): they are underlined in every page of this book, with a tooltip ending "(from <Bookspace>)", and a click on the icon opens the definition in the other Bookspace. If both define a term, this book's own definition is the one the underline opens. The Glossary page gets tabs, "This book" and "From <Bookspace>", the latter listing the other Bookspace's terms that appear in this book's pages, with the pages; the Page glossary lists them under "Mentioned in this page" with a small "from <Bookspace>" tag. Second, its pages join Related pages: this book's pages are compared with the imported Bookspace's pages by the terms of both, in one list (so "Related pages shown" covers both), and a row from another Bookspace carries a small "from <Bookspace>" tag. Links between the pages count; shared tags count only within one Bookspace. Only a Bookspace's own terms and pages are imported, not the ones it imports itself, and it works even if that Bookspace has its Glossary or Related pages turned off. A path in the list that is the book itself, a repeat or not a book is ignored with a warning.

**Term aliases:** a term can have other forms. Write `**main** / **alias** — definition` or `**main** (aka "**alias**", "**other**") — definition` (the label can be `aka` or a short abbreviation such as `pl.` or `adj.`; the label and the quotes are both optional, so `**SSR** (**server-side rendering**)` and `**main** (“**alias**”) — definition` work too; the same works mid-sentence, and in `BOOKSPACE_CONCEPTS.md` lines). The Glossary lists the term and one row per alias (`alias — see main`; "see main" jumps to the main row, and the filter shows a term and its aliases together). Every form is underlined, each with its own "?" icon on its first occurrence; an alias's icon opens the main term. The Page glossary lists the forms a page defines or mentions: the main term (or, when only aliases are on the page, the first alias in the text) shows the definition and the others say "see" that form. Flashcards have one card per term with "also: aliases" above the definition on the back. A parenthetical with no bold alias, such as `(see below)`, is left alone.

**Tags display:** `bookspaceTagsDisplay: deep` (the default; gear menu: "Tags display: Deep title". `page` gives plain page-title rows) labels each row by where the tag sits instead of by page: the nearest heading above it, or the callout title if it is in a titled callout, else the page title. A tag gets one row per place, and the grey line is the path in navigation order, ending with the page title (`Part › Parent › Page title`). Clicking a row selects that occurrence.

**Editing:** right-click (desktop) a row, a part, a separator, an Unsorted page, or empty space. On a phone or tablet, holding a row never opens a menu (it starts a drag); tap a part, separator or stub to select it and use the "More actions" button in the toolbar (it opens the menu of the selected row, else of the open page), or the small ⋯ button at the right of an Unsorted row. The menu lets you move, indent, add, create a page from a stub, link, make a stub, insert or remove separators and parts, rename a part (only its heading line changes; no file is renamed), and place Unsorted pages. The gear in the header sets per-book options.

**Related pages:** at the bottom of each page of a book, in reading view and in the editor (desktop and mobile), a "Related pages" block lists up to three other pages (Settings, Related pages: 1 to 20) of the same book (and of any imported Bookspace, tagged "from <Bookspace>") that mention the same glossary terms, rarest terms weighing most (pages that link to each other or share tags get a small boost). Each row shows the page title (click to open; ctrl/cmd-click for a new tab), a "linked" tag when the pages link to each other, a muted similarity percentage on the right (e.g. "87%"; Settings, Related pages, "Show similarity score", on by default), and "shares: term, term" (every shared term, rarest first; the setting "Shared terms shown per page" limits it, 0 shows all). The heading collapses the block (remembered on this device). The first time you open a page of a book, the pages are counted in the background ("Indexing 34 / 120 pages…"); results appear when it is done, and edits update them. Nothing is stored on disk. It is not shown on `BOOKSPACE.md`, `BOOKSPACE_CONCEPTS.md` or pages outside a book. Turn it off with `bookspaceRelated: false` or "Show related pages" in the gear menu. See [../SPEC.md](../SPEC.md) section 6m.

**Relations (core built, no screen yet):** the plugin can read lists that follow a lead-in line, such as `Types of queue:`, `**Argument** has a few parts:` or `Eg. of queue:`, into kinds, parts and examples of a term defined in the Bookspace, with no tag needed. Only the engine exists so far; the Relations view, flashcards and Glossary cards are planned. See [../SPEC.md](../SPEC.md) section 6n.

**Reading progress:** off by default; turn it on with "Show reading progress" in the gear menu (`bookspaceProgress: true`). When on, clicking a page's row marks it read. Every real page gets a dot (grey unread, pastel green read; stubs, missing links and parts get none) and each book shows a progress bar with a percentage under its header. Right-click a row for "Mark as read" / "Mark as unread"; the gear menu has "Mark bookspace as unread" for the whole book. Progress is stored in the plugin's `data.json`, never in your notes, and follows renamed or moved pages. A note's three-dots menu also offers "Mark page as read" / "Mark page as unread". Turn it all off per book with `bookspaceProgress: false` or "Show reading progress" in the gear menu (pages you open are still recorded, so turning it back on shows your history). See [../SPEC.md](../SPEC.md) section 6b.

**Reveal:** right-click or long-press a Bookspaces row for "Open book" / "Reveal in Files"; in the Files explorer, book folders and pages get "Reveal in Bookspaces" (also a command for the active file).

**Convert a note:** right-click (or long-press) a note in the Files explorer and choose "Convert note into a Bookspace" (or run the command on the active note). Pick the deepest heading level to split at, check the preview, and the note is split into a new book folder next to it with a page per heading. The note itself is never changed. See [../SPEC.md](../SPEC.md) section 3b.

**Split by heading:** in a page's three-dots menu, the Files explorer menu, or the command "Split page by heading…", choose a heading level that has at least two headings. Each heading becomes a new page next to the original (heading line dropped, deeper headings kept inside), and if a book lists the page the new pages are added right after it. The original page is never changed. See [../SPEC.md](../SPEC.md) section 3c.

**Mobile:** in a book, swipe left or right anywhere on the panel to go back to the Bookspaces list (the swipe does not block scrolling or Obsidian's drawer gestures).

**Drag and drop:** drag a page or an Unsorted page onto the top, middle or bottom of a page, onto a part heading, or onto empty space below the list. On a phone or tablet, hold a row for half a second until it highlights, then drag it (a page, a part heading, a separator or an Unsorted page); lifting without moving does nothing. The "Move to…" item in the page menu still works.

**Not built yet:** nothing from the plan. "Create page" now also works on missing links (the link stays as written; the file is created to match it).

Requires Obsidian 1.8.7 or newer (for the per-device local storage API).

## Try it in the test vault

`../test-vault` is a vault made from copies of two of your books (cybersecurity and number theory), with the plugin already installed.

1. In Obsidian: **Open folder as vault** and pick `test-vault`.
2. **Settings, Community plugins**: turn off Restricted mode if it is on, then make sure **Bookspaces** is switched on.
3. Open the **Bookspaces** tab in the left sidebar (book icon), or run the command **Bookspaces: Open panel**.
4. Open a page in a book. The panel should show that book.

## Install in your own vault

```sh
npm install
npm run build
node install.mjs /path/to/your/vault
```

This copies `main.js`, `manifest.json` and `styles.css` to `<vault>/.obsidian/plugins/bookspaces/`. Then enable the plugin as above. The vault syncs it to your phone the same way it syncs everything else.

## Titles

Parts are written as H2 headings (`## Part`). Older books that use `# Part` still work; new Parts then match the book's own style.

A page made from a stub has one title: its file name, exactly as you typed it (only characters that can't be in file names or wikilinks are dropped; a name already taken gets ` 2`, ` 3`). The new file is empty, with no `# Title` line; add a heading or `title` property later if you want a different display title.

A bare `[[Note]]` page stays bare in `BOOKSPACE.md` and the nav shows that page's current title (its `title` property, first heading or file name), updating as you retitle the page. The plugin never writes `[[Note|Alias]]`. "Refresh titles from pages" (gear menu, empty-space menu or the command) makes the pages the source of truth: it turns older aliased wikilinks into bare ones (`[[a/Note#Intro|X]]` becomes `[[a/Note#Intro]]`; links that don't resolve keep their alias) and refreshes `[Title](page.md)` text. It asks before changing anything, and runs by itself right after "Make this a Bookspace" imports from SUMMARY.md.

## Page action toolbar

Above the filter box, eight icons act on the current row (the last, More actions, opens that row's whole right-click menu and is greyed out with no current row). The current row is the part, separator or stub you last tapped (tap a part's title, not its chevron, which collapses it; a tapped row is highlighted), else the page you have open; tapping a page opens it and clears the selection: Create page, Add stub below, Add child stub, Make stub, Insert separator below, Insert part below, Remove from Bookspace. Each of the first seven does what the same item in the page's right-click menu does. "Below" means after the page and all its children: a new `---` or Part heading goes after that whole branch (so the pages after it leave the part above, or join the new part). Create page asks for a title, makes an empty page named after it (in the folder `bookspaceNewPages` says, never overwriting) and adds and opens it. Create page, Add stub below, Insert separator below and Insert part below always work: with no current page (empty book, a page outside the book, a Glossary or Tags tab) they add at the end of the book. The other three are greyed out then, and everything is greyed out in a read-only book. On a selected stub, Create page makes that stub's own page. On a selected part, Create page and Add stub below add the first item under its heading, and Insert separator below and Insert part below go after the whole part; on a selected separator they go right after it (a separator takes no separator below it), and Remove becomes Remove heading or Remove separator. A nested page cannot take a separator or part below it, and a page already followed by a `---` cannot take another.

## Database folders and file badges

A folder inside a book that directly contains a `.base` file (an Obsidian Bases database) is a database folder. Under "Unsorted", the folder becomes one row (its notes never show individually) named after the folder, with a small BASE badge; click it to open the `.base`, or drag it into the book to add a link to the `.base`. The row disappears once `BOOKSPACE.md` lists the `.base` itself. In the book, a bare link to a `.base` shows its folder's name (a `.base` in the book's root folder shows its file name; an explicit title wins). Any row for a file that isn't a Markdown page (BASE, PDF, CANVAS, PNG...) gets such a badge, no progress dot, and doesn't count in the percentage. The notes of a database folder still belong to the book for the Glossary, Tags and term marks. If a PDF, canvas or `.base` that is a row is open, the toolbar acts on it like on a page.

If the book lists a page and also lists the `.base` of the database folder the page sits in, the page's row shows a small muted info icon ("Also in the Logic concepts database"; a tap shows it on a phone). It is only a note: listing both is allowed. A page in a nested database counts for that nested database only.

## Behaviour notes

- A part's scope ends at the first `---` (or the next Part heading). Pages after a separator are top-level: they don't collapse, number or move with the part above.
- A new page uses the page's title as its file name and starts empty (no `# Title` line).
- A bare `[[Note]]` shows the page's live title and follows it when the page is retitled.

## Node version

Node 22 (tested on 22.20.0; vitest and vite need 22.12 or newer). With nvm, run `nvm use` in this folder: it reads `.nvmrc`.

## Develop

```sh
npm test            # parser and view-model tests
npm run typecheck
npm run dev         # rebuilds main.js on change
```

Start a book from any folder: right-click it (long-press on mobile) and choose **Make this a Bookspace**, or run **Create BOOKSPACE.md in this note's folder**. Pick *From the folder structure*, *From SUMMARY.md* (mdBook; offered when the folder has one) or *Start empty*. Nothing existing is modified. The one-off script `../scripts/summary_to_bookspace.py` still works for batch conversion.

**Renaming parts:** "Rename part…" in a part's menu rewrites just its heading line, keeping its level (typed `#` and extra spaces are dropped; empty or unchanged titles are refused). Pages and folders are not renamed, and a part you collapsed by hand stays collapsed.

**Moving parts:** a Part heading moves with its own pages, up to the first `---` or the next part (separators and the pages after them stay put). Drag it (desktop, or hold then drag on touch) onto another part heading (lands before it) or empty space (the end), or use "Move up" / "Move down" in its menu.

**What a part contains:** its pages up to the first `---` or the next Part heading. Pages after a `---` with no new part are top-level: collapsing the part above never hides them, and numbering counts them as chapters. Delete the `---` to put them back in the part.

**Moving separators:** a `---` row moves alone, by dragging it (desktop, or hold then drag on touch) onto a top-level page or part heading, or with "Move up" / "Move down" in its menu.
