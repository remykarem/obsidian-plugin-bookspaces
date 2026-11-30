# Bookspaces: spec

Bookspaces is an Obsidian plugin that shows each book as a side nav panel, in the style of mdBook. The nav comes from a `BOOKSPACE.md` file in the book's folder. The plugin keeps that file in sync with your pages, and you arrange the nav through a UI. It works on mobile. See [PLAN.md](./PLAN.md) for why it exists.

Status: draft. Nothing is built yet.

## Naming

The plugin is called Bookspaces; one book with its manifest is "a bookspace". The manifest is `BOOKSPACE.md`, uppercase like `README.md` and `SUMMARY.md`: tool-read manifest files are conventionally uppercase, and an underscore prefix would mean "partial/hidden" in Hugo and Jekyll. The file name lives in one constant (`MANIFEST_NAME`). The working name was "Syllabus"; `SYLLABUS.md` files and `syllabus*` keys are no longer read (no fallback). Migration: rename the file to `BOOKSPACE.md` and replace the `syllabus` key prefix with `bookspace` (`syllabusTitle` becomes `bookspaceTitle`).

## 1. Goals and non-goals

**Goals**

1. A scoped, fully expanded nav per book: parts, separators, fixed order, nesting, greyed-out stubs.
2. Works on desktop and mobile, offline.
3. **No manual bookkeeping.** New, renamed and deleted pages show up without me editing a manifest. This is mdBook's biggest pain.
4. **Uninstall-safe.** Everything that matters lives in plain files, so removing the plugin loses nothing (section 7).
5. Reuse my existing mdBook content: `BOOKSPACE.md` is deliberately close to `SUMMARY.md`, so converting a book is a small one-off job (section 7).

**Non-goals:** building or publishing books, mdBook import, export or sync, replacing Obsidian's editor or search, rendering mdBook-only syntax in pages (section 9), multi-user features, using `SUMMARY.md` as the source of truth.

## 2. What the real books look like

I checked all 20 books in `books-src` (grep counts, approximate).

| Fact | Consequence |
|---|---|
| 20 books, up to 201 pages each, about 1,390 in total | Must handle 200 items on a phone |
| About 27% of pages are stubs (`[Title]()`); cybersecurity-book: 51 of 99 | Stubs are core; the one-off conversion must handle them |
| Parts and `---` separators in 18 of 20 books | Must render and survive conversion |
| Nesting at least 4 levels deep | Nested pages are required |
| Indent is 2 spaces, 4 spaces, or both in one file | Parser accepts any consistent nesting |
| About 1,200 relative Markdown links between pages | Obsidian already resolves these |
| Cross-book links are absolute GitHub Pages URLs | Not handled in v1 |

**Edge cases (parser and conversion fixtures)**

1. A bare `[Preface](./index.md)` line before the first part (number-theory-book).
2. A part with no items (`# Access control`).
3. A stub parent with children (`[Group-like]()`), so greyed does not mean childless.
4. Duplicate pages (`[Obscurity]` twice).
5. Pages in `src/` that no page links to (`phishing.md` and two others).
6. A path that doesn't match its section (OAuth 2.0 listed under Authentication, file in `authorisation/`). The nav follows the manifest, not the folders.
7. No blank line between a part title and its list; `---` straight after a part title.
8. A leading `# Summary` title line, which is not a part.

## 3. The `BOOKSPACE.md` format

Plain Markdown in the book's folder. That folder is the book root. The file name is a setting.

```markdown
---
bookspaceVersion: 1
bookspaceTitle: Cybersecurity Book
---

- [[Preface]]

---

# Principles

- Principle of Least Privilege
- [[Reduce blast radius]]

# Trust models

- [[Chain of Trust]]
- Trust On First Use
  - Direct trust
- [Zero Trust](./trust-models/zero-trust.md)
```

| Thing | Syntax | Shown as |
|---|---|---|
| Book options | YAML frontmatter at the very top (section 5) | Not shown |
| Part | `# Title` | Non-clickable heading |
| Separator | `---` on its own line | Horizontal rule |
| Page | `- [[Note]]`, `- [[Note\|Title]]`, or `- [Title](./path.md)` | Clickable page |
| **Stub** | `- Title` (plain text, no link) | Greyed page |
| Nesting | Indent under the parent | Child page |

Items before the first part are ordinary top-level pages.

**What a part contains.** A part's scope is its heading plus the pages after it, **up to the first `---` separator or the next `# Part`, whichever comes first**. Pages after a separator that has no new `# Part` heading after it belong to no part: they are top-level pages, like the items before the first part. They are never hidden when the part above is collapsed, never numbered under it, never moved with it, and a part's "end" (Move to…, Add stub at end of part, drop-as-child) is just before its first separator. A part with no separator still owns everything up to the next part; two parts back to back are two empty-or-short scopes. Separators are never hidden by collapsing. Inserting a `---` in the middle of a part splits it (the later pages leave the part); removing the `---` between a part and the pages after it merges them into the part again. Files are unchanged on disk, only the reading changed: books that relied on pages after a `---` belonging to the part above now show those pages at top level, and deleting that `---` restores the old grouping. Code: `partScope.ts` (`partScopeEnd`).

**Parsing rules.** The parser is a pure function from text to tree, with no Obsidian dependency.
- Frontmatter counts only at the very start; any later `---` is a separator.
- Nesting comes from relative indent depth (any width; a tab is one level).
- A link whose target doesn't exist is a "missing" stub.
- Every node keeps its source line number. Unrecognised lines (comments, stray text) are kept and never rewritten.
- Markdown link targets: strip `./`, resolve against the book root, decode `%20`, ignore `#anchors`. Wikilinks resolve the way Obsidian resolves them.

## 3b. Convert a note into a Bookspace

Right-click (or long-press) a Markdown note in the Files explorer, or run "Convert active note into a Bookspace". A dialog asks for the deepest heading level to split at, previews BOOKSPACE.md and shows counts; OK creates a new book. The original note is only read, never changed.

- **Levels.** Headings are ATX only (`#` to `######`, up to 3 leading spaces, a space after the hashes, optional closing `#`s). Setext headings (underlined) are not headings. Headings inside fenced code (``` and ~~~), `$$` blocks and HTML comments are ignored, and so is the note's frontmatter (it is not copied). The **Part level** is the shallowest heading level in the note (usually H1); the dialog offers the deeper levels that exist, shallowest first. A note with no headings, or headings at one level only, is refused ("Nothing to split").
- **Layout.** A new folder `<note's folder>/<note name>/` (` 2`, ` 3` if the name is taken, ignoring case) holds BOOKSPACE.md. Each Part-level heading is a `# Part` and a folder named after it. Deeper headings down to the chosen level are pages, nested by relative level (a skipped level nests under the nearest shallower heading). A page with children has its folder beside its note: `Part/Heading 1.1.md` and `Part/Heading 1.1/Heading 1.1.2.md`, the same layout "Make this a Bookspace" seeds, so it round-trips. Headings above the first Part go at the top, before it. Names are sanitised like new pages and made unique per folder (` 2`, ` 3`, ignoring case); an empty title is "Untitled"; a page cannot be named BOOKSPACE at the book's top.
- **Page text.** Everything under a heading up to the next heading at or above the chosen level, without leading or trailing blank lines. The page's own heading line is dropped (the file name is the title); deeper headings stay in the text. Lists, tables, code, quotes and images count as content.
- **No content.** A heading with no text creates no note. With children it is a plain stub (`- Heading`, greyed) whose children are in a folder named after it; with none it is a stub with no folder. A Part with no text and no pages keeps its `# Part` line and gets no folder.
- **Intro text.** Text directly under a Part heading becomes the first page of that Part, named after it (`Part/Part.md`, listed first). Text before any heading becomes a page named after the original note, listed first in the book.
- **BOOKSPACE.md.** Frontmatter is only `bookspaceVersion: 1` (the title follows the folder name). Links are written in the vault's link style by the same helper as "Create page": bare wikilinks (path-qualified when the name is not unique in the vault) or `[Title](path.md)`.
- **Atomic.** Folders and notes are created first and BOOKSPACE.md last; if anything fails, everything this operation created is removed again and a Notice says so. Nothing existing is overwritten. On success a Notice reports the counts and the Bookspaces panel opens on the new book.
- **Limits.** Text is copied as is: relative Markdown links, footnotes and attachments in it are not rewritten and may break when the text moves to another folder. Output uses LF line endings.
- **Code.** Pure: `explode/explodeParse.ts` (headings, sections), `explode/explodePlan.ts` (plan, BOOKSPACE text). Glue: `explode/explodeNote.ts`, `explode/explodeModal.ts`.

## 3c. Split by heading

"Split by heading…" is in a Markdown page's three-dots menu, in the Files explorer's right-click (long-press) menu, and as the command "Split page by heading…" (active page). It works on any Markdown file except BOOKSPACE.md, in a book or not. It is not "Convert note into a Bookspace": it makes sibling pages next to the original, not a new book.

- **Levels.** Same heading rules as 3b (ATX only; fenced code, `$$`, HTML comments, frontmatter and indented code give no headings). A small dialog lists only the levels that have at least two headings, each with its count ("H2 (3 sections)"). If none qualifies, a Notice says "No heading level has two or more headings".
- **Pages.** One new page per heading of the chosen level, in the original's folder, in document order. A page holds the text under its heading up to the next heading of the same or a shallower level (deeper headings stay in it), without leading or trailing blank lines, and without the heading line itself. Text before the first chosen heading, shallower headings and the text under them are copied nowhere. A section without text still gets an empty page.
- **Names.** The heading as plain text (links, emphasis, code marks removed), sanitised like new pages; an empty heading is "Untitled". Names that clash with a file in the folder, or with another new page, ignoring case, get ` 2`, ` 3`. BOOKSPACE.md is never used. Nothing is overwritten.
- **Book.** If a book lists the original (the owning book first, then any book; the first page if listed more than once), the new pages are added as sibling pages directly after that page's subtree, same indent and bullet, in document order, in the vault's link style (bare wikilinks). The write goes through `guardedWrite` (`vault.process`), so a Part's scope (`---`) is respected. A page that no book lists gets no manifest edit.
- **Safety.** The original is never changed. If creating a page or writing the book fails, the pages created in this run are deleted and a Notice says so. On success: Notice "Created N pages". The new pages are not opened; progress, tags and glossary update through the usual vault events.
- **Code.** Pure: `split/splitPlan.ts` (reuses `explode/explodeParse.ts`). Glue: `split/splitPage.ts`, `split/splitModal.ts`, `split/splitManifest.ts`; the manifest op is `addSiblingsAfter` in `edits/editOps/add.ts`. Layering: `split/` imports core, vault, edits, bookCreation and explode, never panel.

## 4. Automatic upkeep

The plugin maintains `BOOKSPACE.md`. Hand edits are allowed and re-read live, but shouldn't be needed. A book's pages are the Markdown files under its folder, except `BOOKSPACE.md` and any folders in `bookspaceExclude`.

| Event | What happens |
|---|---|
| New page in the book folder | Appears in a virtual **Unsorted** group at the bottom of the panel. The file is not touched until I place it. |
| I place an Unsorted page | A page is written at that position. |
| Page renamed or moved | Obsidian updates links to it (to be verified for `BOOKSPACE.md`), so the page follows. |
| Page deleted | The page becomes a greyed "missing" stub with a warning icon. I can remove it or keep it as a stub. |
| Stub clicked | Offer to create the page; the page becomes a link. |

Unsorted is virtual so new notes don't cause file writes, sync conflicts or noisy diffs.

**Write safety.** Each edit is one atomic read-modify-write through Obsidian's file API. It changes only the lines it needs, and keeps indent width, bullets, blank lines and unknown lines.

## 4a. Titles

`BOOKSPACE.md` is the source of truth for the structure, and for any title written as text. Display text comes in two kinds:

- **Bare wikilinks** (`[[Note]]`, also `[[Note|]]`) carry no title. They stay bare forever, and the nav shows the page's **current** title live (`pageTitle`: the `title` property, else the first `# ` heading, else the file name). It updates when the page's heading or title changes (Obsidian's metadata `changed` event, debounced, only for a page in the open book and only when its title differs from the last one seen). If the page isn't resolved or indexed yet, the file name is shown, never blank. The live title is used in rows, the filter, notices, the "Move to…" / "Place under…" pickers and drag text. Keys (and so collapsed state), stale-line guards and saved state keep using the parsed file name (`Entry.titled` is false, `Entry.title` is the basename), so retitling a page loses nothing. The pure model gets the live title through an optional `displayTitle(page)` lookup, like the resolver.
- **Explicit text** (`[Title](path.md)`, or an aliased wikilink `[[Note|Alias]]` from older files) keeps showing that text until "Refresh titles from pages" is run. The plugin never writes an alias itself. New pages from "Place under…", drag from Unsorted and creating a page from a stub write a bare wikilink (or, in Markdown-link style, a link whose text is the title).

**Refresh titles from pages** makes the pages the source of truth: it refreshes Markdown link text and removes aliases from wikilinks. It is in the gear menu and the empty-space menu (writable books only) and is the command "Refresh titles from pages" (for the book on show).
- `[Old](p.md "tip")` changes its text only (`[`, `]` and `\` in the title are escaped; path and `"tip"` kept). Every aliased wikilink whose target resolves to a Markdown page becomes bare: `[[Note|Old]]` to `[[Note]]`, `[[a/Note#Intro|X]]` to `[[a/Note#Intro]]` (target text, folder path, `#heading` and `^block` kept exactly), and `[[Note|]]` to `[[Note]]`. An aliased wikilink that does not resolve (missing or not yet indexed) keeps its alias. Bare links are never touched. In Markdown link text, whitespace and newlines collapse to single spaces and an empty title is skipped. Each change has a kind, `retitle` (Markdown text) or `dropAlias`.
- Only pages whose shown title would change are touched, so a second run changes nothing. Stubs, external links, missing links, pages not yet indexed, parts, separators, frontmatter, fenced code and comments are never touched; indentation, bullets and line endings are kept byte for byte.
- It reads `BOOKSPACE.md`, plans the change, asks to confirm (text that titles come from the pages, counts per kind and up to 8 "old to new" examples; Apply / Cancel) only if something would change, then writes once with `vault.process`; if the file changed in between, nothing is written. Notices: "Titles are already up to date." / "Updated N titles, removed M aliases." (either part omitted when zero)
- **After an import** ("Make this a Bookspace" from SUMMARY.md or from the folder structure) it runs automatically without the confirmation, once the pages are in Obsidian's metadata cache (Markdown-link pages, i.e. SUMMARY imports, and any aliased wikilinks, follow the same rules; folder imports write bare wikilinks) (waits for the cache's `changed` / `resolved` events, up to 5 seconds). The import Notice then includes "Refreshed N titles from the pages." If the cache isn't ready in time, titles are left alone and the Notice says "Run Refresh titles from the menu once indexing finishes." "Start empty" does not refresh.

Code: `refreshTitles.ts` (pure, tested), `refreshSummary.ts` (wording), `titleWatch.ts` (live-update trigger), `vaultIndex.makeDisplayTitle`, `refreshActions.ts` (glue and cache wait), `refreshModal.ts`.

## 5. Configuration

There is no separate layout config file. **The tree's structure is `BOOKSPACE.md` itself.** Display options come in three layers:

| Layer | Stored in | Holds |
|---|---|---|
| Per book | Frontmatter of `BOOKSPACE.md` | The options below |
| Defaults | The plugin's `data.json`, edited in Settings, Bookspaces (the plugin settings tab, section 5a) | Today: the Glossary definition patterns (one list for all books) and the "Underline glossary terms" switch (section 6d). Planned: defaults for the options, file name, link style for new pages |
| Per device | Obsidian's local storage (not synced) | Collapsed branches, last book, filter text |

Frontmatter overrides defaults. Every option is prefixed `bookspace` so it can't collide with properties from other plugins, and it stays a flat key so Obsidian's Properties panel can edit it. Device state stays local because a phone and a laptop want different collapsed branches.

| Option | Values | Default |
|---|---|---|
| `bookspaceVersion` | integer | `1` |
| `bookspaceTitle` | text | Folder name (new books omit it, so renaming the folder renames the book) |
| `bookspaceNumbered` | `true` / `false` | `false`. When on there is one running chapter counter: every top-level page outside any part's scope (before the first part, or after a `---` that is not followed by a new part heading) takes the next number (1, 2, …), and each part is a chapter that takes the next number too; pages in a part's scope are N.1, N.2, …, their children N.1.1. Example: `- a`, `- b`, `# P` with `p1`, `---`, `- x`, `# Q` gives 1 a, 2 b, 3 P, 3.1 p1, 4 x, 5 Q. |
| `bookspaceCollapsible` | `true` / `false` | `false` |
| `bookspaceStubs` | any of `draft`, `missing`, `empty` | `[draft, missing]` |
| `bookspaceUnsorted` | `show` / `hide` | `show` |
| `bookspaceGlossary` | `true` / `false` | `true`. Shows the generated Glossary row above Unsorted (section 6a). Also in the gear menu as "Show glossary". |
| `bookspaceTags` | `true` / `false` | `true`. Shows the generated Tags row below the Glossary row (section 6c). Also in the gear menu as "Show tags". |
| `bookspaceTagsDisplay` | `page` / `deep` | `deep`. How the Tags page labels each row: by the heading or callout title the tag sits under (`deep`), or by page title (`page`) (section 6c). Unknown values warn and use `deep`. In the gear menu as "Tags display: Page title" / "Tags display: Deep title" (a choice group, after the toggles). |
| `bookspaceProgress` | `true` / `false` | `true`. Shows reading progress (section 6b): dots, the progress bar and the mark-as-read items. Also in the gear menu as "Show reading progress". Pages are still recorded as read while it is off. |
| `bookspaceExclude` | folder names | none |
| `bookspaceNewPages` | `parent` / `root` / `ask` | `parent` |

Stub kinds: `draft` is a plain `- Title`; `missing` is a link to a nonexistent file; `empty` is a file with no content (a new page starts this way) or only a heading.

**`bookspaceNewPages`** decides where a page created from a stub is saved. It never moves existing files, and moving pages in the nav never moves files.
- `parent`: in the folder of the nearest ancestor page that has a page. If none does, in a folder named after the part whose scope holds the page (`# Principles` gives `Principles/`). If the page is before the first part, or after a `---` that no new part follows, it is in no part and goes in the book root.
- `root`: always in the book root (flat).
- `ask`: show a folder picker each time.

**`bookspaceVersion`** is the version of the file format (currently `1`). A missing value means `1`. The plugin writes it the first time it edits the file. If the number is higher than the plugin supports, the plugin shows the book read-only with a warning and doesn't write. If it is lower, the plugin migrates the file on the next edit. Without the plugin it is just an ignored property.

New folders are created as needed. **One title.** A new page has a single title, its file name, and the file starts **empty** (no `# Title` line). The name is the page's title as typed (`sanitiseFileName`): whitespace collapsed, case kept, and characters that file systems or wikilinks can't take dropped (`\ / : * ? " < > |`, `# ^ [ ]`, control characters), no leading or trailing dots or spaces, at most 100 bytes (cut on a character boundary), `Untitled` if nothing is left. A Windows reserved name (CON, PRN, AUX, NUL, COM1-9, LPT1-9, with or without an extension) gets a trailing `_` (`CON_`). Part folders use the same rule on the part title. If the name is taken (in any letter case) a space and a number is added: `Title 2.md`, `Title 3.md`. The nav title then comes from `pageTitle` (property, else first `# ` heading, else the file name), so it reads the name until the user adds a heading. A bare `[[Title]]` link is therefore exact; a Markdown link uses the title as text and an encoded path (`%20` for spaces). A missing link keeps the file name its link gives, and the file is also created empty.

## 5a. Plugin settings

Settings, Bookspaces (a `PluginSettingTab`, works on phones: plugin is not desktop-only) edits the plugin's `data.json`, shared by every book: `{ "termMarks": { "enabled": true }, "glossary": { "useBuiltins": true, "patterns": [{ "source": "<regex>", "enabled": true }] } }`. Loading is defensive: missing, mistyped or corrupt data falls back to the defaults per field and never throws; other keys of `data.json` are kept when saving. `pluginData.ts` loads and saves; `glossarySettings.ts` is the per-app holder (get/set and change listeners) that the glossary index and views read, because views are built with only a leaf. A change notifies listeners only when the effective pattern set changes.

**Section "Glossary term marks".** One toggle, "Underline glossary terms" (default on; see 6d), above the patterns. It saves at once to the `termMarks` key through `storage/pluginData.ts` (`termMarks/termMarksData.ts`), updates the per-app holder `termMarksFor(app)` and so every open page, and is reloaded with the glossary settings on `onExternalSettingsChange`. Missing or mistyped data means on.

**Section "Glossary definition patterns".** "Use built-in patterns" toggle (default on); an ordered list of the user's patterns, each row an enable toggle, a monospace text box, Move up, Move down and Delete (44 px touch targets on mobile); "Add pattern"; a live message under each row (syntax error, missing `term` / `def` group, too long, slow, or valid); a "Try it" box (type a line, see which pattern matched and the extracted term and definition); and a read-only list of the built-in regexes to copy. Typing is saved 600 ms after the last key or when the tab closes; toggles, moves, deletes and adds save at once.


## 6. The panel

A left-sidebar view showing one book: book switcher and title, a filter box, the tree, then Unsorted.

| Behaviour | Rule |
|---|---|
| Which book | The one containing the active file; otherwise the last book. The panel has two levels: a **Bookspaces** list (a searchable list of every book found by its `BOOKSPACE.md`, grouped under a header for the parent folder of each book's root, nested parents shown as "A / B"; books with no parent folder come first with no header; groups and books alphabetical, case-insensitive; each book has a hint such as "34 pages"; the last-opened book keeps its place and gets a pin icon; the filter also matches the header) and the **Book** nav, which has a "‹ Bookspaces" back control in place of a dropdown. The panel reopens on the last book and level (per device). The Bookspaces list is shown even with one book, so the control is always there. Commands: "Show bookspaces", "Open book…" and "Reveal active file in Bookspaces". Right-click or long-press a Bookspaces row: "Open book" / "Reveal in Files" (highlights the book folder in the Files explorer via the undocumented `revealInFolder`; a Notice if unavailable). In the Files explorer, a book-root folder and any file inside a book get "Reveal in Bookspaces" (shows the book; for a page, scrolls to and highlights its row for one render, without opening the file; the manifest itself and files in no book get no item). Code: `reveal.ts` (pure), `revealActions.ts`, `libraryMenu.ts`. |
| Expansion | Each parent has a toggle. The start state is the per-device collapse mode (see below), fully expanded by default. |
| You are here | The active page is highlighted and scrolled into view; collapsed ancestors expand. Duplicate pages all highlight. |
| Click a page / a stub | Open it / offer to create it. |
| Parts | Not clickable; can collapse their own pages (up to the first `---` or next part). Separators and pages after a separator stay visible and at top level. |
| Filter box | Filters the nav by title, keeping ancestors of matches. Not full-text search. |
| Scoped search | A command opens Obsidian search with the book's path prefilled. |

**Options button.** A gear in the panel header opens a menu for the current book: collapsible branches, numbered chapters, show Unsorted, show glossary, show tags, show reading progress, plus "Open BOOKSPACE.md". Each choice is written to that book's frontmatter (and adds `bookspaceVersion: 1` if missing), so it follows the book to every device. By default the nav is a static list: no chevrons, parts are plain headings, and everything is always expanded. Turning on `bookspaceCollapsible: true` adds chevrons so branches can be collapsed. (The old `bookspaceExpand` option is gone; a leftover `bookspaceExpand:` line in a `BOOKSPACE.md` is ignored silently.)

**Expand all / Collapse all.** In a collapsible book the gear menu and the empty-space context menu also offer "Expand all" and "Collapse all". They only change this device's collapsed state (never `BOOKSPACE.md`). The device remembers, per book, the collapse **mode** (fully expanded or fully collapsed, default expanded) plus the individual nodes you flipped by hand since: "Expand all" / "Collapse all" set the mode and clear those flips, and each hand toggle flips one node from the mode. Both survive a reload. Saved state from the older format (`{expand, keys}`) loads as fully expanded with no flips. Collapse all stays collapsed even when the active page is inside a branch; the active page re-opens its ancestors only when you next navigate to a page.

**Filter box.** It has a clear button. Enter closes the keyboard on a phone, and Escape clears it.

**Editing** is how the nav is normally arranged. Right-click (desktop) or long-press (touch) a row, or empty space, to open a menu:

| Action | How |
|---|---|
| Add stub | Child or sibling (below the page's subtree), with an inline text field; it starts as a stub |
| Create page | A new empty page as a page below the current page, or at the end of the book (section 6f) |
| Create page from a stub | Creates the note where `bookspaceNewPages` says (section 5) and turns the page into a link; wikilink or Markdown link follows Obsidian's setting |
| Link to an existing page / make a stub | Page picker / turn the page back into plain text |
| Move, reorder, indent | Drag on desktop; on touch, a "Move to…" picker plus up/down and indent buttons |
| Insert part or separator | Row menu: a page's "Insert separator below" / "Insert part below…" go after its whole subtree (section 6f) |
| Remove from Bookspace | Removes the page from the manifest; never deletes the page |
| Place an Unsorted page | Drag, or "Place under…" |

**Status of editing (M3).** There is no separate edit mode. Right-click (desktop) or long-press (touch) on a page, part, separator, Unsorted page or empty space opens the menu: move, indent, add, create page, link, make stub, insert, remove, place, and "Add stub/part at end" (also in the gear menu). Writes are atomic and refuse to apply if the file changed since the panel was drawn. On desktop, pages and Unsorted pages can also be dragged: onto the top, middle or bottom of a page (before, as its last child, after), onto a part heading (as its first page), or onto empty space (as the last page). Dropping a page onto itself or its own children is refused. A `---` row can be dragged too (desktop) onto the top or bottom half of a top-level page or a part heading, or onto empty space (the end); nested pages are not valid drops. "Move up" / "Move down" in a separator's menu moves it past one top-level row (a page counts with its subtree), using the same boundary and padding rules as "Insert separator", and never lands on line 0 of a file without frontmatter. A part moves with its own block only (heading to just before its first `---` or the next part: pages and subtrees); separators and the pages after them stay where they are, so "Move up" / "Move down" jump over any such section between parts (drag lands before the target part heading): drag its heading onto another part heading (it lands before that part) or onto empty space (end of book), or use "Move up" / "Move down" in its menu; the blank lines after each block stay in their slot, a no-op or a drop on itself is refused, and the items before the first part are not a part. On touch screens, "Move to…" in the page menu does the same with a picker (a part means the end of that part, i.e. just before its first `---`; pages after a separator cannot be indented, moved or dropped into the part above, only dropped onto the part itself or after its last page). "Create page" on a *missing* link creates the file the link names and leaves the link text unchanged: `[[Note]]` gives `Note.md` in the folder section 5 picks, `[[a/Note]]` gives `a/Note.md` from the vault root, `[T](./p.md)` gives that path relative to BOOKSPACE.md (folders are created). It refuses non-`.md` targets, paths that leave the book (`..`, absolute, encoded or backslash forms), names with illegal characters or trailing spaces, files that already exist in any letter case, and bare names that already exist in another folder. "Rename part…" (first item of a part's menu, also on touch) opens the text prompt pre-filled with the title (selected) and rewrites only that `# heading` line to `# New title`: whitespace and newlines collapse to single spaces, leading `#` characters and spaces the user typed are dropped ("## Foo" gives "Foo", so a title can never change the heading level, and a title of only `#` is empty), empty and unchanged titles are refused (the usual "isn't possible" Notice), and a title of only `-` is kept (`# ---` is a part, not a separator). Every other line, each line's own ending (CRLF, even mixed) and the frontmatter are byte-for-byte unchanged; trailing whitespace on the heading is dropped; a line inside a fence, comment or frontmatter is not a part and is refused. Two parts may share a title. The write is guarded by the exact heading line (a concurrent edit aborts with the usual Notice) and read-only newer-format books refuse as for every edit. The part's saved per-device collapse flip (key `part:<title>~N`, N = number of parts before it, so it never changes on rename) moves to the new key; page keys (`/title`) do not embed the part key and need no migration. **No file or folder is renamed or moved:** a part is only a heading (the new-page folder rule reads the Part title when a page is created, never afterwards). Code: `src/edits/editOps/rename.ts`, `renameKeys.ts`, `renamePartFlow.ts`. The command "Create BOOKSPACE.md in this note's folder" starts a new book.

**Mobile.** The panel lives in the mobile sidebar drawer, with rows at least 44 px tall. The plugin is not desktop-only and uses no Node or Electron APIs. A 500 ms long-press (cancelled if the finger moves or the list is scrolling) highlights the row, and the menu opens when the finger lifts, so the release can't dismiss it. iOS text selection and callouts are disabled on rows and the empty area so they do not compete. In the Book level, a quick swipe either way anywhere on the panel (header included) goes back to the Bookspaces list, like the "‹ Bookspaces" control: at least 60 px mostly sideways within 600 ms, starting within 300 ms; vertical scrolling, a rested finger, a long-press or two fingers never count. The swipe neither prevents default nor stops propagation, so scrolling is untouched and Obsidian's own drawer gestures still see the touch (checked on an iPhone: it works). Code: `panel/gestures/swipeGesture.ts` (pure), `panel/gestures/panelGestures.ts`.

## 6a. The Glossary

Like the glossary at the back of a printed book: every boldfaced term of the book, listed alphabetically with its sentence. It is **generated** and **read-only**: a custom view (`bookspaces-glossary`), not a file, so nothing is created in the vault, it is always current, and there is nothing to clean up on uninstall.

**Panel row.** A plain row labelled "Glossary" above the Unsorted group: no chevron, no count, no saved state. A divider (the same `bookspaces-sep` Unsorted uses) is drawn above it unless the book's last row is already a `---`; it is visual only and never written to `BOOKSPACE.md`. Unsorted keeps its own divider below. The row shows only when `bookspaceGlossary` is on and the book has at least one term. While the panel filter is active it shows only when the filter text matches "glossary". It is highlighted while its page is the active view. Clicking opens the page (a phone also closes the drawer, as for pages).

**The page.** One Glossary view per book, reusing a single leaf: opening another book's glossary switches it. The view state holds the book root, so it restores after a restart; a book that no longer exists shows "This book is no longer available." Layout: a filter box, a rule, `# Glossary` (no repeated book title), letter headings (A, B, ... and `#` for digits and symbols), the terms, a closing rule. Each line is **term** — the containing sentence (the term bold). The source page's title is not printed; it is the line's tooltip. Duplicates are all shown, one line per (page, bold occurrence); the same term repeated in one sentence is one term. Terms sort case-insensitively in natural order (leading punctuation and accents ignored), ties by the page's place in the book, then position. The filter matches term, sentence or page title. "Scanning glossary…" shows until the first scan ends. Command: "Open glossary" (the book of the active page, else the last book).

**Which bold.** `**x**` runs only (`__x__` is not a term), minus noise: labels ending in a colon (`**Note:**`, `**Note**:`), bold in headings (ATX and setext), fenced and inline code, tables, math (`$..$`, `$$..$$`), frontmatter, HTML comments, URLs, runs with no letter or digit, runs over 80 characters, and bold spanning lines. Escaped `\*\*` is not bold. Bold in link text counts. A bold that is the whole line or list item (its sentence is only the term) is still a term; it is listed as **term** — (see page), with the placeholder muted and italic.

**Sentence.** Sentences end at `.` `!` `?` `…` (and CJK `。！？`) followed by space; not after `e.g.`, `i.e.`, `vs.`, other listed abbreviations, initials, or inside decimals. `etc.` ends a sentence only before a capital. Blank lines, headings, list items, blockquote changes and callout titles end a block; a single line break is a space. The displayed sentence is Markdown-cleaned (links and wikilinks as text, emphasis and code markers removed) and cut to about 200 characters around the term with an ellipsis.

**Pages.** `bookPages` (so `bookspaceExclude` applies) plus pages the book lists, never `BOOKSPACE.md` or `SUMMARY.md`. Only a book on show is scanned, lazily, with `vault.cachedRead`, a few files per chunk with a yield between chunks. Terms are cached per file keyed by modification time and size and only changed files are rescanned; create, modify, rename and delete update it incrementally. The panel redraws only if a rescan changed some page's terms. One cache serves the panel row and the page.

**Click a page.** The page opens in the most recent Markdown tab (a new tab if none; on a phone in the current leaf, so the Glossary stays open on a wide screen) with `eState: { line, match: { content, matches: [[from, to]] } }`, the state Obsidian's search uses. Afterwards, in an editing view the term is selected (`editor.setSelection`) and scrolled to the centre (`scrollIntoView`), focusing the editor except on a phone; in a reading view `setEphemeralState` is called with the same match. The term is located again in the current text first (the editor buffer if open): the scanned offsets if they still hold the term, else the same term nearest the old line; if it is gone the page just opens at the line. Every call is guarded, so a failure leaves the page open. **Risk:** none of this can be run without Obsidian, and the `match` / `setEphemeralState` shape and `getLeavesOfType("markdown")` leaf choice are undocumented behaviour. Code: `glossaryBlocks.ts`, `glossaryInline.ts`, `glossaryExtract.ts` (pure extractor), `glossary.ts` (pure sort, group, filter), `glossaryIndex.ts` (cache and scanning), `glossaryModel.ts`, `glossaryPanel.ts` (row), `glossaryView.ts`, `glossaryOpen.ts`, `glossaryJump.ts`.

**Definition patterns.** For `**some keyword phrase** — xxx` the term is **some keyword phrase** — xxx, not the term followed by its whole sentence. A pattern is a JavaScript regex source (flag `u` only; `d` is added internally for group positions, with a fallback) with required named groups `(?<term>…)` and `(?<def>…)`, at most 500 characters. One that fails to compile, lacks either group or is too long is invalid: ignored at run time (never throws into the panel) and flagged in the settings tab. The effective list is the user's enabled valid patterns in order, then, when "Use built-in patterns" is on, the built-ins (all not anchored at line start, so `A line **x** — y` matches): em dash `**term** — def`, en dash `**term** – def`, spaced hyphen `**term** - def`, colon after bold `**term**: def`, colon inside bold `**term:** def`. A small label stoplist (note, tip, warning, caution, important, example, examples, summary, remark, hint, see also, todo; case-insensitive) is excluded for the two built-in colon patterns only, so `**Note:** text` stays noise; user patterns are never subject to it.

For each bold run that survives the noise filter, the extractor takes the raw source line holding the run, strips quote markers `>`, a list marker (`-`, `*`, `+`, `1.`, `1)`), a task checkbox and surrounding whitespace, caps it at 1000 characters, and tries the patterns in order. The first whose `term` group is the bold run (markers included or not), lies inside it or contains it wins; a pattern whose term group does not hold the run is skipped. A run inside the definition part of a match for another run therefore falls back to the sentence behaviour. The shown definition is the cleaned `def` (like sentences), cut to about 200 characters with an ellipsis; a definition that cleans to nothing is a lone term ("(see page)"). The shown term is still the bold run's text (a trailing colon removed), `hl` is empty so nothing is re-bolded, and the dedup key uses the line start offset. **Colon relaxation:** the old rule that a colon label (`**Key:**`, `**Key**:`) is noise now applies only when no pattern gives it a non-empty definition (and, for built-in colon patterns, a non-stoplisted term). A run that matches no pattern keeps the containing sentence. The cache key of each page includes the pattern set, so changing the patterns rescans unchanged files; open Glossary pages and the panel row refresh. Pure code: `glossaryPatterns.ts` (built-ins, compile and validate, normalise), `glossaryDefinition.ts` (line stripping and matching), `glossaryExtract.ts` (`extractTerms(markdown, patterns = built-ins)`, no global state).

**Regex safety.** User regexes can backtrack catastrophically, and JavaScript cannot interrupt a running regex, so this is mitigation, not protection: the 500-character pattern limit, the 1000-character line cap, and in the settings tab a self-test of each enabled valid pattern (`patternProbe.ts`: pathological inputs such as 1000 repeated characters and repeated `**a** - `, climbing a ladder of small sizes first and stopping at steep growth) that shows a "slow" warning when one match takes over about 30 ms. The pattern is still allowed. The probe itself can stall the settings tab for as long as a truly catastrophic pattern needs, and a pattern that is only slow on a particular real line is not caught.

## 6b. Reading progress

Per book, the plugin remembers which pages you have read.

- **What counts as read.** Opening a page from its row in the Bookspaces panel (click, ctrl/cmd-click, middle-click, or "Open" in the row menu). Opening a page any other way (file explorer, links, search) does not mark it. "Mark as read" / "Mark as unread" in the row menu set it by hand.
- **Dot.** A small bullet to the left of every page that is a real, existing page (after the collapse arrow, before the number): grey when unread, soft pastel green when read, with the label and tooltip "Unread" / "Read" so it is not colour-only. Stubs, missing links, part headings, separators and Unsorted pages get no dot (each page keeps an empty slot of the same width so titles line up).
- **Bar.** Under the header of a book, above the list: a light grey track with a fill in the same pastel green as the read dot, and the percentage to its right. Percent = distinct read real pages / distinct real existing pages in the book, floored, so 100% shows only when every page is read. It reflects the whole book, not the filter. No real pages: no bar. Not shown on the Bookspaces list or in the glossary. A page listed twice counts once.
- **Colours.** Two CSS custom properties at the top of `styles.css`: `--bookspaces-read` (pastel green, also the bar fill) and `--bookspaces-unread` (muted theme grey, from `--text-faint`).
- **Note menu.** A note's three-dots menu (the `file-menu` event with source `more-options`) has "Mark page as read" / "Mark page as unread" for a page that a page of its owning book lists, when that book shows progress. It uses the books as last loaded by the panel or the plugin.
- **Turning it off (`bookspaceProgress: false`).** No dots and no empty dot slot (titles realign), no bar, no "Mark as read/unread" in the row menu, no note-menu item, no "Mark bookspace as unread". Opening a page from its row is still recorded, silently, so turning progress back on shows the history.
- **Reset.** The gear menu has "Mark bookspace as unread" (only when something is read); it asks first, then clears that book only.
- **Storage.** The plugin's `data.json`, key `progress`: `{ "<book root>": ["<page path>", ...] }`. Never in the notes or `BOOKSPACE.md`, so uninstalling leaves nothing behind in the vault except that key. All of `data.json` is read and written through `storage/pluginData.ts`: each write re-reads the file, replaces only its own key and runs after the previous write (a single queue), so glossary settings and progress never clobber each other. Progress is kept in memory and saved about 1.5 s after the last change, and on unload. When `data.json` changes outside the session (`onExternalSettingsChange`, for example sync), glossary settings and progress are reloaded and the panel redraws; a local change that is still waiting to be saved wins over the file.
- **Following the vault.** Renaming or moving a page updates its stored path; renaming or moving a book's root folder re-keys the book; deleting a page or folder drops its pages. Paths that are no longer pages of the book (for example after removing a page) stay stored but are ignored in the count.
- **Code.** Pure: `progress/progressCore.ts` (counting, percent, relocate, drop), `progress/progressStore.ts` (in-memory store with debounced save, one per app). Glue: `progress/progressData.ts`, `progress/progressEvents.ts`, and in `panel/`: `progressBar.ts`, `progressActions.ts`, the dot in `rowRenderer.ts`. `progress/` imports only `core/` and `storage/`, never `panel/`.

Not included: a setting to turn it off, per-part progress, totals across books.

## 6c. Tags

Like an index by topic: the book's pages grouped under the tags they carry. It is **generated** and **read-only**: a custom view (`bookspaces-tags`), not a file, so nothing is written to the vault.

**Panel row.** A plain row labelled "Tags" directly below the Glossary row, with the same look, behaviour and mobile handling (a phone also closes the drawer). The divider rule is the Glossary's: one `bookspaces-sep` above the pair, drawn by whichever row comes first, and none when the book's last row is already `---`. So with the Glossary row showing, Tags has no divider of its own; without it, Tags draws the divider. The row shows only when `bookspaceTags` is on **and** at least one page of the book has a tag (the option stays in the gear menu either way). While the panel filter is active it shows only when the filter text matches "tags". It is highlighted while its page is the active view. It redraws the panel only when a page change adds or removes the row.

**Which pages.** The pages the book links (as the Glossary's list does): resolved pages of `BOOKSPACE.md`, each page once at its first place; stubs, missing pages, external links, Unsorted pages and `BOOKSPACE.md` itself are not scanned.

**Which tags.** What Obsidian's metadata cache reports (`getAllTags`): inline `#tags` and the frontmatter `tags` property in any of its forms (list, comma or space separated string, with or without `#`). Code blocks and inline code are excluded by Obsidian. Tags are normalised to a leading `#`. Matching is case-insensitive; a group shows the casing seen first in book order. Nesting is **flat**: `#interview/google` is its own group, and a page tagged only with it is not listed under `#interview`. A page appears once per tag however often the tag occurs in it.

**The page.** One Tags view per book, reusing a single leaf; the view state holds the book root, so it restores after a restart, and a book that no longer exists shows "This book is no longer available." Layout: a rule, then one group per tag, then a closing rule; there is no title and no repeated book title. A group is the tag as a heading with a rule under it, then one bulleted row per page: the page's live title (`pageTitle`, as the nav shows it) and under it, small and muted, the breadcrumb: the part title, then the ancestor pages (by their live titles) joined with ` › `; the page's own title is not repeated, and a top-level page outside any part has no breadcrumb line (a part's scope ends at the first `---`). Groups sort alphabetically (locale, case-insensitive); pages inside a group keep the book's order. No counts, filter box or search. Messages: "Tags are turned off for this book." and "No tags found in this book."

**Click a page.** The page opens as for the Glossary (most recent Markdown tab, or the current leaf on a phone) with `eState: { line, match }` for the first inline occurrence of the tag (position from the metadata cache, so code blocks are skipped); in an editing view the `#tag` is selected and scrolled to the centre (focus is not taken on a phone), in a reading view `setEphemeralState` gets the same match. The position is re-checked in the editor buffer first (same spot if it still holds the tag, else the first whole-tag match). A tag found only in the frontmatter just opens the page. Every call is guarded. **Risk:** as for the Glossary, none of this can be run without Obsidian.

**Live.** A per-page tag cache (`tagsIndex.ts`) reads a page's tags once and drops that page on its metadata `changed`, on modify, rename (the page moves) and delete; everything is dropped on `resolved`. The view and the row redraw (debounced, 150 ms) when a page of the book changes or the manifest changes, so one edit re-reads one page. The view skips the redraw when the groups are identical.

**Deep title** (`bookspaceTagsDisplay: deep`). Each occurrence is labelled by its place in the page, using only what Obsidian's metadata cache reports (`headings`, `sections`, `tags` with offsets; no Markdown parsing): the nearest heading above the tag, at any level; if the tag is in a callout **with a title**, the callout title only (not combined with the heading); a callout without a title falls back to the nearest heading, else the page title; a tag before any heading, or only in the frontmatter, gets the page title. A tag's section is the innermost one the cache reports (a callout nested in another is part of the outer callout's section; a callout in a list is a list section, so it gets the heading). The cache has no callout title, so it is read from the first line of the callout section's text (`> [!type]± Title`, via `vault.cachedRead`, only for pages that have a callout); links, wikilinks, emphasis and code in it show as plain text. **One row per place:** under each tag, each distinct (page, heading or titled callout) gets a row, in document order within a page and book order across pages; repeats under the same heading or callout collapse. A tag in the frontmatter and also inline is listed for its inline places only; a frontmatter-only tag is one row titled with the page. **Grey line:** the breadcrumb as in page display; when the row title is not the page title, it is ended by the page title, in navigation order: `Part › Parent › Page title` (just `Page title` when there are no crumbs). **Click** opens the page and selects that occurrence (its offset, re-checked in the editor buffer as before); a frontmatter-only row just opens the page. The places of a page are read once per cache change (`tagsIndex.placesOf`), and only when the book is in deep display, so page display costs nothing extra. Changing the option rewrites the frontmatter and the open Tags page redraws. Pure mapping and the callout title regex: `core/tagsDeep.ts`; reading the cache: `tags/tagsPlaces.ts`. **Risk:** sections and offsets for callouts and tags in lists, the title read and the jump to one occurrence cannot be verified without Obsidian.

**Code.** Pure: `core/tags.ts` (normalise, breadcrumbs from the parsed book, grouping). Obsidian side in `tags/`: `tagsIndex.ts`, `tagsModel.ts`, `tagsLocate.ts`, `tagsPanel.ts` (row), `tagsView.ts`, `tagsOpen.ts`. It reuses the Glossary's `openGeneratedView`, `openFromGeneratedView` and `openAtTarget` (open, select, highlight). `tags/` imports only `core/`, `vault/` and `glossary/`, never `panel/`.

## 6d. Glossary term marks

Inside a page of a book, the book's glossary terms are underlined (dotted) on every occurrence; the **first occurrence of each term on the page** (case-insensitive term identity, an occurrence in a skipped region does not count) is also followed by a small round "?" icon, except on a page that **defines the term itself** (see below). A page outside any book shows nothing; a page marks only **its own book's** terms (the book is `owningRoot` of the page path; a nested book owns its pages).

**Pages that define the term.** If the glossary index lists the term whose page is the page being edited or read (also when the term is defined on other pages too), that page shows no icon for the term at all: its occurrences there get only the dotted underline (the icon is not moved to a later occurrence; the underline keeps its `title`). Other pages are unchanged: underline on every occurrence, icon on the first. `BookTerms.definedOn(path)` gives the term keys a page defines; it is derived from the terms already held by the book's matcher build (no scan), cached per page path, and dropped with the rest when the index version changes (the matcher itself stays one per book).

**Setting.** Global, "Underline glossary terms" in Settings, Bookspaces (section 5a); `data.json` key `termMarks: { "enabled": true }`, default **on**. Toggling takes effect at once in open editors and reading views and syncs through `data.json`. No per-book override and no exclusion list (not requested).

**Which terms.** Exactly the terms the Glossary index already extracts for the book (`indexFor(app)`, via `GlossaryModel.data`): bold terms, terms with a definition from the built-in or the user's patterns, and lone terms. Nothing is rescanned. Nothing is marked while the book's glossary option (`bookspaceGlossary`) is off. When a page edit changes the term set the index notifies, and open pages redraw after 300 ms. One matcher per book is cached (`termMarks/termSource.ts`) and rebuilt only when the index version, the pattern set, the page list or the loaded book changed; with the setting off, or no book or no terms, no work is done.

**Matching (`core/termMatcher.ts`, pure).** Whole word, case-insensitive (per code point, `toLowerCase`), every occurrence. Word characters are letters, digits, combining marks and `_` of any script. A term that starts with a word character needs a non-word character (or the start) before it; one that ends with a word character needs a non-word character (or the end) after it; a term starting or ending in punctuation (`C++`, `C#`, `.NET`, `(a)`) has no boundary on that side, so no `\b` is used. The longest term wins where terms overlap (`load balancer` over `load`; if the longer one is not a whole word the shorter can still match), and marks never overlap. Terms are literal (a trie over code points, so there is nothing to escape and a scan costs about one step per character however many terms there are). Blank terms, terms over 80 characters and case-insensitive duplicates are dropped; at most 5000 terms are kept, in glossary order. The editor draws at most 3000 marks per recompute.

**Skipped.** Fenced and inline code, links and URLs (`[[wikilinks]]`, embeds, autolinks), headings, math, HTML and comments, frontmatter, tags, and everything in **bold**. Bold is skipped as a whole, which also leaves the defining `**term**` itself unmarked (a later bold occurrence of a term is not marked either). Glossary and Tags pages are views, not Markdown, so they are never marked; the nav panel is not marked. Pure rules: `core/termSkip.ts` (`isSkipNode` on syntax node names, `frontmatterEnd`, `dropExcluded`).

**Look.** CSS classes `bookspaces-term` (dotted underline in `--text-faint`) and `bookspaces-term-icon` (0.9em, `--text-faint`, accent on hover; 1.1em on mobile with padding for a finger). The icon is Obsidian's lucide `circle-help` (`help-circle` on versions that lack it), set with `setIcon`.

**Interaction (judgement call).** Desktop: hovering the term or the icon shows the definition as a `title` tooltip: the text of the term's first Glossary term as the Glossary page shows it (the sentence or definition; "(see page)" for a lone term). With several definitions the first is shown (book order). Clicking the icon (a tap on mobile; `termMarks/openTerm.ts`) goes to the definition: if the glossary index lists the term on exactly one page, that page opens at the bold definition with the term selected (editor) or scrolled to and highlighted (reading view), the same as clicking a Glossary row (`openGlossaryEntry`); a page that defines the term has no icon, so there is no same-page jump; if the term is defined on more than one page, the Glossary opens at the term (`openGlossary(app, root, term)`) so the reader can choose. Clicking the underlined text does nothing, so editing is undisturbed. Hover does not exist on phones: there the icon tap is the only route.

**Glossary opened at a term** (`glossary/glossaryReveal.ts`, `glossaryView.ts`). The view clears its filter, scrolls so the letter heading (`h2.bookspaces-glossary-letter`) above the term and the term are both in view (the heading to the top, `scrollIntoView({ block: "start" })`, when heading-to-entry-bottom fits the view; otherwise the term to the top), and flashes the term for 2.5 s. `scroll-margin-top: 8px` on headings and terms is the offset (the page has no sticky header). The index is scanned in chunks and the list is redrawn as pages arrive, shifting the layout, so the scroll is applied again after every redraw until scanning is done; a wheel, touch, pointer or key event in the view stops it. A redrawn term is flashed again until the 2.5 s are over.

**Editor** (`termMarks/editorMarks.ts`). A CodeMirror 6 `ViewPlugin` registered with `registerEditorExtension`, for Live Preview and Source. It computes underlines only for the visible lines (`view.visibleRanges` widened to whole lines) and recomputes on `docChanged`, `viewportChanged`, a finished parse (`syntaxTree` changed) and the `refreshMarks` effect. Skipped regions come from `syntaxTree(state)` plus the frontmatter. `Decoration.mark` draws the underline; `Decoration.widget({ side: 1 })` draws the icon on the term's first occurrence **in the document** (none for a term the page defines), never the first in the viewport, so scrolling does not move it: `firstOccurrences` scans the document in whole-line chunks of 20k characters with the same skip rules (stopping once every term was seen, and after 400k characters), and is cached per editor until the document, the parse or the terms change (not on scrolling). Past the cap, a term not yet seen gets its icon on its first visible occurrence instead. The widget's click handler gets the page path from `editorInfoField`. The widget is not text of the document: it writes nothing, is not copied and sits between positions, so the cursor and selection treat the term as before; its `mousedown` is cancelled so a tap does not move the cursor. The file comes from `editorInfoField`. Toggling and glossary changes dispatch `refreshMarks` to every open editor (`editor.cm`; fallback `workspace.updateOptions()`, instead of a Compartment) and call `previewMode.rerender(true)` on reading views.

**Reading view** (`termMarks/readingMarks.ts`). A `registerMarkdownPostProcessor` walks the text nodes of each rendered section and wraps matches in `span.bookspaces-term` plus an icon span. It skips `code, pre, a, h1-h6, strong, b, svg, .math, mjx-container, .frontmatter, .internal-embed, .tag` and existing marks, so running again on the same element changes nothing. The page is `ctx.sourcePath`. Post-processors run per section, so `ReadingSeen` (per page path, at most 50 pages) records for each term the first source line (`ctx.getSectionInfo(el).lineStart`) of the section holding its icon: a section gets the icon when nobody claimed the term, or the claim is in this or a later section; an earlier section that renders later takes it over and removes the other icon. Limits: re-rendering one block alone shows the icon again in that block if it held the first occurrence; the claims are cleared when the page is modified and on a full re-render (setting or glossary change), not when only some blocks re-render, so an edit that removes the first occurrence in a split view may leave later sections without an icon until the next full render; content without section info (hover previews, embeds) only claims unclaimed terms. A term split across two text nodes by inline markup (`load *balancer*`) is not matched.

**Code.** `core/termMatcher.ts`, `core/termSkip.ts` (pure); `termMarks/`: `termMarksSettings.ts`, `termMarksData.ts`, `termSource.ts`, `termIcon.ts`, `editorMarks.ts`, `readingMarks.ts`, `registerTermMarks.ts`. `termMarks/` imports only `core/`, `vault/`, `glossary/` and `storage/`, never `panel/`. **Risk:** the CodeMirror extension is tested against a real `EditorView` with the standard Markdown parser, not inside Obsidian (whose syntax node names differ); see TODO.md.

## 6e. Page glossary

Note: view field names avoid Obsidian View members like `file` (a clash may stop Obsidian attaching the view); `getIcon()` is a precomputed string; the tab is checked for attachment and repaired once per session if Obsidian left a shell tab.

A right-sidebar panel (`ItemView` type `bookspaces-page-glossary`, title "Page glossary") listing the glossary terms of the page being read. It is placed once in the right split (`getRightLeaf(false)`) on first load; there is no command and no ribbon icon, so a closed tab stays closed. Icon `book-a` if this Obsidian has it (`getIconIds()` lists `lucide-book-a`), else `book-open-text`, else `book-open`; `getIcon()` uses it. No setting, no filter.

**Tab in the sidebar.** Obsidian shows a view's tab icon only while a leaf of it exists, so on `onLayoutReady`, if no leaf of the view exists anywhere, the plugin creates one with `getRightLeaf(false)` and `setViewState({ type, active: false })`: no `revealLeaf`, no `setActiveLeaf`, so focus is not taken and a collapsed sidebar (or the mobile drawer) stays closed. The tab is kept, not placed once: Obsidian detaches a plugin's leaves when the plugin unloads (reload, disable) and rewrites workspace.json without them, so this runs on **every** layout-ready (the plugin's `ensureAll` also runs it on layout-change and active-leaf-change) and the tab is created whenever none exists, unless the user dismissed it. **Dismissal** is device-local (the layout is per device): `app.saveLocalStorage("bookspaces-page-glossary-dismissed", "1")`. The view's `onClose` does not set it at once, because Obsidian also closes the view when the plugin unloads or the window closes: it waits 250 ms and sets it only if nothing marked the plugin as unloading meanwhile (marks: `plugin.onunload`, a `plugin.register` callback, `beforeunload`, the workspace `quit` event; cleared on load) and the layout is ready. Limit: if Obsidian detaches the leaf and runs none of those hooks within the grace, a plugin unload would count as a close. The flag is cleared whenever a leaf of the view exists again (by any means). The old per-device `bookspaces-page-glossary-placed` key and a synced `pageGlossaryPlaced` in data.json are neither read nor written (so the tab returns after this update; other data.json keys are untouched). **Way back:** Settings, Bookspaces, "Show Page glossary in the right sidebar" clears the dismissal, creates the tab if missing and reveals it. If `getRightLeaf` returns null (mobile with no right split yet) nothing is created, so the next layout-ready retries. A leaf restored by Obsidian (1.7.2+) is a deferred view until shown, so on every layout-ready the plugin calls `leaf.loadIfDeferred?.()` on each leaf of the view (and on a new one). **Background tabs.** Obsidian can build the view for a background tab (created inactive, or restored from workspace.json as a non-selected tab) without ever calling `onOpen`, leaving `contentEl` empty. So setup lives in a public, idempotent `ensureOpen()` (builds `contentEl`/list, registers events once, first refresh; re-runs when the list element is missing or no longer inside `contentEl`; `onClose` resets it). `onOpen`, `onload` and `onResize` call it, and the plugin calls it (after `loadIfDeferred`) for every leaf of the view on layout-ready, `active-leaf-change` and `layout-change`, whether or not the one-time placement runs. Repeated calls are no-ops. **Never blank:** the panel draws "Loading the page glossary…" at once and "Couldn't load the page glossary" (plus `console.error`) if building the list throws.

**Which page.** It follows the active Markdown page (`active-leaf-change`, `file-open`). Like the Outline, when a non-Markdown view (graph, PDF, image, another panel) becomes active it **keeps showing the last Markdown page**; it empties ("Open a page to see its glossary") only when that page is deleted and nothing else is active. A rename is followed.

**Empty states.** Page outside any book: "This page isn't in a book". Book with `bookspaceGlossary: false`: "Glossary is off for this book". Neither group has anything: "No glossary terms on this page". Panel without a page: "Open a page to see its glossary". The panel works whether or not "Underline glossary terms" is on.

**Groups.** "Defined in this page": terms the page defines (`BookTerms.definedOn(path)`, from the book's glossary index terms). "Mentioned in this page": the book's other terms found in the page text; a term in "Defined in this page" is not repeated. Each group is sorted by term (`Intl.Collator`, case-insensitive, numeric); an empty group is hidden; headings carry a muted count ("Defined in this page . 3"); the Mentioned count is distinct terms, not occurrences.

**Mentions** (`pageGlossary/pageMentions.ts`, pure). The same matcher as the marks (`core/termMatcher.ts`: whole word, case-insensitive, longest term) over the page text read with `vault.cachedRead`. The editor marks skip by syntax-tree node, which a text has no access to, so the same set is approximated by regexes: frontmatter, fenced code (an unclosed fence runs to the end), inline code, wikilinks and embeds, Markdown links and images, URLs, headings, **bold** (so the defining `**term**` is not a mention), math, `%%` and HTML comments, HTML tags, `#tags`. Cached per page (mtime and size) per `BookTerms` object, so a new term set drops the cache; nothing is rescanned, the index is reused.

**Pages.** Bold term, then its text as the Glossary page shows it (`entryText`; a lone term shows "(see page)"). For a term defined here the definition on this page is shown, for a mentioned term the first one of the book. If other pages also define the term a muted "+N more" follows (N = other defining pages). Text wraps (`overflow-wrap: anywhere`); rows are 44 px high on mobile.

**Click** (`termMarks/openTerm.ts`, `openTermOnPage`; the icon's `openTerm` is unchanged). Defined on this page: that definition opens in place (`openInPlace`: the tab already showing the page, else the most recent Markdown tab as a Glossary row does) and is selected (editor) or highlighted (reading view). Defined on exactly one other page: that page opens at the definition. Defined on several pages (and not here): the Glossary opens at the term. On a phone the right drawer closes afterwards.

**Refresh** (150 ms debounce): active file change, vault create/modify/delete/rename, glossary index or pattern change, book manifest/option change (books are reloaded each time). `TermSource` is now shared per app (`termSourceFor`) between the marks and this panel, and `forPath(path, ignoreSetting)` lets the panel bypass the marks setting. While the index is still scanning the panel shows what is known so far and redraws as scanning finishes.

**Code.** `pageGlossary/`: `pageMentions.ts`, `pageGroups.ts` (pure), `pageGlossaryModel.ts`, `pageGlossaryOpen.ts`, `pageGlossaryView.ts`, `index.ts`. It imports only `core/`, `vault/`, `glossary/` and `termMarks/`, never `panel/` (`test/layering.test.ts`).

## 6f. Page action toolbar

A row of seven icon buttons sits directly above the "Filter…" box in the Book level (hidden in the Bookspaces list and the empty state; a read-only book shows it disabled). It acts on the **current page**: the page of the book on show that the page open in the editor is. It adds no selection state.

| Button (tooltip = menu label) | Icon (fixed) | Same as menu item | No current page |
|---|---|---|---|
| Create page | `file-plus` | Create page | on: end of the book |
| Add stub below… | `plus` | Add stub below… | on: end of the book |
| Add child stub… | `corner-down-right` | Add child stub… | off |
| Make stub | `square-dashed` | Make stub | off |
| Insert separator below | `separator-horizontal` | Insert separator below | on: end of the book |
| Insert part below… | `heading` | Insert part below… | on: end of the book |
| Remove from Bookspace | `trash-2` | Remove from Bookspace | off |

- **Below means after the subtree.** "Add stub below…", "Create page", "Insert separator below" and "Insert part below…" all land after the current page **and all its children**. The new page is a sibling (same indent and bullet). A new `---` ends the part's scope (SPEC section 3), so the pages after it become top-level. A new `# Part` heading takes over the pages that follow it, up to the next `---` or `# Part`. Edit ops: `addEntry(..., "sibling-after")`, `insertSeparatorBelow`, `insertPartBelow` (`edits/editOps/structural.ts`), all through `applyEdit`, so a stale line refuses the edit. A `---` or `# Part` is a top-level node, so **a nested page** (a child of another page) cannot take one below it (it would cut its list in two): both are disabled, as they were before. A top-level page that is **directly followed by a `---`** cannot take another separator (they would double); a Part can still go there.
- **No current page.** The open page is not a page of this book (empty book, Unsorted page, another book's page), or the active view has no file (a Glossary, Tags or Page glossary tab). A file of any type counts when it is a row of the book (a `.base`, a PDF, a canvas; section 6g). Create page, Add stub below…, Insert separator below and Insert part below… then add at the **end of the book** (the same insertion as "Add stub at end…" / "Add part at end…" on empty space; in an empty book the first line). A separator at the end is allowed. Add child stub…, Make stub and Remove from Bookspace stay disabled. A read-only book (newer format) disables all seven.
- **Create page.** Asks for a title (the title prompt), adds the stub as above, then creates the page exactly as "Create page for this stub" does for a stub (SPEC section 5): the file name is the title (`sanitiseFileName`), empty, in the folder `bookspaceNewPages` says (`parent`: next to the nearest linked ancestor, else the part's folder, else the book root; `root`; `ask`), never overwriting (a taken name becomes "Name 2"). The page becomes the bare link to it, and the page opens. If the page cannot be created (cancelled folder pick, error) the stub is removed again. At the end of a book that finishes inside a Part, the page follows the part-folder rule, like any page of that part. Code: `bookCreation/createPageBelow.ts`.
- **One source of truth.** `entryActions(row | null, text, writable)` (`src/panel/menus/entryActions.ts`) gives each action's label, fixed icon (`ENTRY_ACTION_ICONS`) and whether it applies; `panel/menus/entryFlows.ts` (`runEntryAction`) is what picking one does. The right-click page menu and the toolbar both use them, so they cannot drift. In the menu, the old stub item "Create page" is now "Create page for this stub" (it creates that stub's or missing link's own page), so the label is free for the new action. Part and separator rows keep their own "Insert separator above" / "Insert part above…" (they are not pages).
- **Icons.** One hard-coded Lucide id per action, the same on desktop and phone; no `getIconIds` probing and no per-device fallback. All seven exist in the Lucide set bundled by Obsidian (checked in 1.15.1; long-standing names). Buttons are the same size and spacing on both; only the mobile 44 px minimum tap target differs.
- **Enabled exactly as the menu.** Disabled buttons use `aria-disabled`, are greyed and not clickable. Stubs and Part headings cannot be the open page. Focusing the sidebar does not disable it (the page is read from the most recent main-area leaf). A filter does not change it.
- **Live.** Updated on active-leaf-change, file-open, every refresh (manifest or vault change, an edit from any action, book or level switch). It sets button state only; the list, filter text, focus and scroll are not redrawn.
- **Look.** `clickable-icon` buttons like the gear, side by side in one row (flex, no wrap, scrolls sideways when narrow); 44 px tap targets on mobile. Classes `bookspaces-entry-toolbar` and `bookspaces-action-btn` have rules in `styles.css`. Code: `panel/entryToolbar.ts`, `panel/entryToolbarState.ts`.

## 6g. Database folders and file badges

**Database folder.** A folder inside a book (never the book's own root folder) that **directly** contains a `.base` file (extension `base`, case-insensitive). Several `.base` files: the first by file name defines it. Nested database folders: the deepest one owns the notes inside it. A `.base` directly in the book's root folder defines nothing (it would swallow the whole book); it is just a file you can link. Folders under a `bookspaceExclude` name never qualify. Pure code: `core/databaseFolders.ts` (`databaseFolders`, `databaseOf`, `groupUnsorted`); the vault glue is `bookDatabaseFolders` (`vault/vaultIndex.ts`).

**Unsorted.** Every Markdown page under a database folder (and its subfolders) is replaced in Unsorted by **one** row for the folder, titled with the **folder name**, with a BASE badge. Clicking it opens the folder's `.base` (the same open helper as any row, so the phone drawer closes). Dragging it into the book (or "Place under…") inserts a link to the `.base` made by `linkTo` (a bare wikilink; Obsidian writes the extension for a non-Markdown file, e.g. `[[Sociology concepts Base.base]]`, and a path-qualified form only when the name is ambiguous). Rules and judgement calls:
- Pages the manifest lists show where they are listed, not in Unsorted. The folder row shows whenever the manifest does not list the `.base` itself (the `.base` is an unplaced file), even if every member note is listed. It is hidden only once the manifest lists the `.base`.
- Only the **listing** collapses. The member notes still belong to the book for the Glossary, Tags, term marks, Page glossary and mentions (`bookPages` is unchanged), and are not counted in progress (Unsorted never was).
- `bookspaceUnsorted: hide` hides the row, and so does `bookspaceExclude` for its folder. The group count "Unsorted (N)" counts rows. The filter hides the whole Unsorted group, as before.
- A `.base` in the book's root folder is not listed in Unsorted (only database folders produce a row there).

**In the book.** An entry that resolves to a `.base` shows, when it has no title of its own (a bare link), the **name of the folder the `.base` sits in**; in the book's root folder, or with an explicit title (`[[x.base|Title]]`, `[Title](x.base)`), it shows the explicit title, else the file name without `.base`. This is display only: nothing is written to `BOOKSPACE.md`. It uses the live-title machinery (`makeDisplayTitle`, `core/databaseFolders.ts baseTitle`), so renaming the folder or file updates the title and the filter matches it. "Refresh titles from pages" skips these rows, as it skips every non-Markdown row.

**Pages also covered by a listed database.** When the manifest lists a Markdown page on its own and also lists the `.base` of the database that page sits in, the page's row gets a small muted info icon (Lucide `info`, fixed id) after its title, with `aria-label` and `title` "Also in the <Database title> database" (<Database title> = the folder name, as the database row shows it). It is information, not a warning: neutral `--text-faint`, no warning styling, nothing is flagged as wrong and listing both is allowed. Rules: the page's database is its **deepest** database folder (`databaseOf`), so a page in a nested database is marked only when that nested `.base` is listed, never because an outer one is. Either order counts, nested or top-level, in any Part. Every row of a page listed twice is marked, and a `.base` listed twice still gives one marker per row. No marker on stubs, missing links, non-Markdown rows, the database row itself, or when the `.base` is not listed (Unsorted shows the database row then). An empty page keeps its stub styling and also gets the marker. The filter and read-only books do not change it. On a phone a tap on the icon shows the same text in a Notice (and does not open the page); on desktop it is the tooltip. Code: pure `coveredByListedDatabase` in `core/databaseFolders.ts`; `buildRows` takes an optional `covering` callback and sets `coveredBy` on the entry row; `panel/bookRender.ts` gathers the database folders and the listed paths once per render; `rowRenderer.ts` draws it. If listing the database folders throws, the marker is skipped and the book still draws.

**Badge.** Every row that resolves to a **non-Markdown** file (in the book, and the folder row in Unsorted) gets a small muted, upper-case pill with the file extension after the title: BASE, CANVAS, PDF, PNG... (`fileBadge`; `aria-label` and `title` "Obsidian Base" for `.base`, else "File type: PDF"). No badge on Markdown pages, stubs, missing links or external links. Class `bookspaces-badge` (rule in `styles.css`, theme variables, slightly larger on mobile; it never changes the row height). `Resolved.ext` and `Row.ext` carry the extension (absent/`null` for Markdown).

**Progress.** Rows for non-Markdown files keep the empty dot slot (titles line up) but have no dot, are not in the percentage's numerator or denominator (`pagePaths`; stored paths for them are ignored), opening them marks nothing read, and "Mark as read/unread" is not offered in the row menu or the note menu.

**Toolbar and menus.** The toolbar's current page is the file of the most recent main-area leaf of **any type** (`openPagePath`), matched to the book's rows by path. A `.base`, PDF or canvas row therefore enables the same actions a page row does (`entryActions` is unchanged, so the right-click menu agrees). Glossary, Tags, Page glossary and other file-less views still count as no current page.

**Unchanged.** Glossary/Tags/Page glossary scanning, missing-link creation, Split, Convert, Refresh titles and folder seeding stay Markdown-only (no `.base` is ever seeded).

## 7. Backward compatibility (uninstall-safe)

Rule: **the plugin is only a view and an editor. Everything that matters is in plain files.**

- **Pages.** The plugin never edits an existing page and never adds plugin-specific syntax or metadata to one. It only creates new pages when I click a stub.
- **`BOOKSPACE.md`** uses only standard Markdown and standard Obsidian properties (frontmatter). Without the plugin it still opens as a readable outline, wikilinks and links are clickable, and stubs show as plain text that is visibly not a link.
- **Config** is in the frontmatter, so it travels with the book and is ignored without the plugin.
- **Plugin-only state** (Unsorted, collapsed branches, filter text) is disposable. Reading progress lives in the plugin's `data.json`, not in the vault's notes. Unsorted pages are still ordinary files.
- **Migrating my existing books** is a one-off job outside the plugin, since the formats are close: rename `SUMMARY.md` to `BOOKSPACE.md`, turn `[Title]()` into `- Title`, drop the `# Summary` line, and add `bookspaceVersion: 1` and a `bookspaceTitle` to the frontmatter. A small script can do this for all 20 books. Duplicates and orphan pages are only reported.
- **In-plugin start ("Make this a Bookspace").** Right-click (or long-press on mobile) a folder, or run "Create BOOKSPACE.md in this note's folder". It refuses if the folder already has a `BOOKSPACE.md`, then asks how to start: *From the folder structure*, *From SUMMARY.md* (only when the folder has one) or *Start empty*. It only creates `BOOKSPACE.md`; existing notes and `SUMMARY.md` are never changed. The folder seed lists root notes first as `- [[name]]`, each subfolder as a `# Part` of its notes, all in natural (numeric-aware) order. Deeper folders nest: a folder with an index note (`<folder>.md`, `index.md` or `README.md`) becomes that note's page with the folder's notes as children; otherwise it becomes a plain `- Folder` group page. Hidden files and folders, `SUMMARY.md`, and sub-books (folders with their own `BOOKSPACE.md`) are skipped; a duplicate file name uses `[[path/name|name]]`, and names a wikilink cannot hold use a `[Name](./encoded%20path.md)` link. The SUMMARY.md conversion follows the one-off script and reports missing files, duplicates, orphans and stray lines in a Notice without blocking. Code: `seedFromFolder.ts`, `convertSummary.ts` (pure), `makeBook.ts` and `makeBookModal.ts` (Obsidian).
- **mdBook.** The plugin doesn't read or write `SUMMARY.md`, so building with mdBook is not supported by it. Keeping an old `SUMMARY.md` next to `BOOKSPACE.md` is fine, but it won't be kept up to date.

**Lost when the plugin is removed:** the panel, greying for missing or empty pages, the Unsorted group, and the editing menus. Nothing else.

## 8. Architecture

- **Parser** (pure TypeScript, unit-tested): `parseBookspace`.
- **Model:** `Book { root, options, nodes[] }`; `Node` is `Part | Separator | Entry { title, target | null, children[], line }`.
- **Index:** finds books by scanning for `BOOKSPACE.md`; maps files to pages; finds unreferenced pages (Unsorted); rebuilt on file and manifest changes.
- **View:** an Obsidian `ItemView` for the tree and the editing menus.
- **Edits:** tree operations that produce minimal line patches.
- **Target:** parse and render 200 pages in under 100 ms on a mid-range phone.

## 9. Out of scope, but you'll notice

- **Cross-book links** today are absolute GitHub Pages URLs, so they open in a browser. Rewriting them as vault links is a later option. Within the vault, Obsidian already resolves wikilinks and relative links.
- **`admonish` blocks** (about 65 files) appear as plain code blocks in Obsidian, which uses `> [!note]` callouts. A converter could fix this.
- **Math** (about 136 files) should render natively, since Obsidian uses MathJax. Unverified for `\(...\)`. **Mermaid** (about 10 files) renders natively.

## 10. Open questions and risks

1. **Does a plugin sidebar view work well in Obsidian mobile's drawer?** The largest risk. Prototype first.
2. **Does renaming a page update links in `BOOKSPACE.md`** (wikilinks and Markdown links) with default settings? The "no bookkeeping" goal depends on it.
3. **Is a "Move to…" picker enough on a phone,** or do I need touch drag and drop?
4. **Should a plain `- Title` auto-link** when a note with that name appears? Proposal: no, v1 is explicit.
5. **Should Unsorted be virtual** (proposal) or written into the file?
6. **Duplicate pages:** is highlighting all of them enough?
7. **Git:** if the vault is also a repo, `.obsidian` should be ignored.
8. **Name:** "Bookspaces" had no clash in the community list. Re-check at submission.

## 11. Milestones

| Milestone | Deliverable | Done when |
|---|---|---|
| M0 | Parser, with fixtures from cybersecurity-book and number-theory-book (converted by the one-off script) | All section 2 edge cases pass |
| M1 | Read-only panel on desktop (stubs, highlight, switcher, Unsorted) | Converted cybersecurity-book looks like its mdBook sidebar |
| M2 | Mobile drawer | Usable on my phone, offline |
| M3 | Editing menus | I can restructure a book from my phone |
| M4 | Drag and drop | Optional |

## 12. Acceptance test (M0 to M3)

1. Convert cybersecurity-book with the one-off script: the new `BOOKSPACE.md` has 51 plain-text stubs among 99 pages, plus its parts and separators.
2. Open `books-src` as a vault on desktop and phone. The panel shows the book fully expanded, matching the original, with the active page highlighted.
3. Create a note in the book folder. It appears under Unsorted with no file edit.
4. On my phone, move it under a part. `BOOKSPACE.md` changes by one line only.
5. Click a stub and create its page. The page is no longer greyed.
6. Rename a page. Its page still points to it.
7. Works in airplane mode.
8. **Uninstall test:** disable the plugin. All pages still open, `BOOKSPACE.md` is a readable outline, and no page file has changed.
