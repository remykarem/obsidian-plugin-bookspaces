# TODO

## Refactor: modularise the plugin and keep functions small

Goal: every module does one job, pure logic is kept apart from Obsidian glue, and functions stay short. Do this **before** adding drag and drop, which would otherwise make `view.ts` bigger. No behaviour changes: refactor behind the existing tests (113 at the time of writing), then have a fresh reviewer check the result.

### Guidelines

- Aim for functions of about 30 lines or fewer, doing one thing each. A function that needs a comment per paragraph should be several functions.
- Aim for files of about 300 lines or fewer, with one responsibility per file.
- Pure logic (no `obsidian` import) goes in its own modules and keeps unit tests. Obsidian-facing code stays thin.
- Prefer data over branching: tables (option schema, menu item lists) instead of long if/else or repeated blocks.
- Extract helpers instead of nesting callbacks more than two levels deep.

### Result (done 2026-11-14)

Behaviour was checked by two independent reviewers against the original at git HEAD: the `view.ts` split by a method-by-method comparison (27 of 27 preserved), and model, edits, actions and parser by running old and new code on 600 fuzzed documents plus the real fixtures. The only difference found is cosmetic: when both `bookspaceNumbered` and `bookspaceCollapsible` are invalid, their two warnings appear in the opposite order.

| File | Before | After |
|---|---|---|
| `view.ts` | 774 lines | 405, plus `contextGesture`, `deviceState`, `books`, `rowRenderer`, `menus`, `entryMenu`, `menuHost`, `menuSpec`, `viewHeader`, `optionsMenu` |
| `model.ts` | 242 | 32, plus `modelTypes`, `modelBuild`, `modelEmit` |
| `edits.ts` | 526 | 15, plus nine files in `editOps/` |
| `actions.ts` | 357 | 8, plus `dialogs`, `guardedWrite`, `pageCreation` |
| `parser.ts` | 306 | 175, plus `frontmatter` and `options` (a table-driven option schema that also generates the gear menu) |

- [x] Split `view.ts`, `model.ts`, `edits.ts`, `actions.ts` and `parser.ts`.
- [x] Break up `buildRows`, `render`, `onOpen`, `openEntryMenu`, `openOptionsMenu`, `parseBookspace`, `createPageForStub`.
- [x] Make the options table-driven (`OPTION_SCHEMA` in `options.ts`), used by validation and by the gear menu.
- [x] All tests pass (150), `tsc` is clean, and a fresh reviewer confirmed behaviour.

## Features not built yet

- [x] Glossary: generated read-only page (`bookspaces-glossary` view) of every boldfaced term, opened from a plain row above Unsorted; option `bookspaceGlossary` (default on); pure extractor `glossaryExtract.ts`, cache `glossaryIndex.ts`. See SPEC section 6a.
- [ ] Glossary: verify in real Obsidian (not possible in tests): the click jump (editing mode `setSelection` + `scrollIntoView`, reading mode `setEphemeralState` with `match`, `eState` on open), the leaf choice (most recent Markdown tab, new tab if none), the view restoring after a restart, the row's active state on `active-leaf-change`, focus not raising the keyboard on a phone, and scan smoothness on a large book on a phone (chunks of 8 files / 8 ms).
- [x] Glossary definition patterns: settings tab (`settingsTab.ts`, `patternRows.ts`, `patternTry.ts`), `data.json` via `pluginData.ts`, pure `glossaryPatterns.ts` / `glossaryDefinition.ts`, built-in dash and colon patterns, label stoplist. See SPEC sections 5a and 6a.
- [ ] Glossary patterns: verify in real Obsidian (not possible in tests): the settings tab renders and is usable on a phone (row layout with toggle, text box and three icon buttons; keyboard; 44 px targets), `loadData` / `saveData` round-trip to `.obsidian/plugins/bookspaces/data.json`, open Glossary pages and the panel row refresh after a change, and `RegExp` named groups plus the `d` flag on the oldest supported iOS (a fallback without `d` exists but is untested on a device). JavaScript cannot interrupt a catastrophic regex: only the length limits and the settings-tab probe mitigate it; check the probe's 30 ms threshold on a phone.
- [x] Tags: generated read-only page (`bookspaces-tags` view) grouping the book's linked pages by tag (flat nesting, case-insensitive, book order, breadcrumb under each page), opened from a row below Glossary; option `bookspaceTags` (default on, gear "Show tags"); pure `core/tags.ts`, per-page cache `tags/tagsIndex.ts`. See SPEC section 6c.
- [ ] Tags: verify in real Obsidian (not possible in tests): the click jump in editing mode (`setSelection` + `scrollIntoView`) versus reading mode (`setEphemeralState` with `match`, does it highlight `#tag`?), frontmatter tag forms (list, comma string, space string, with and without `#`, `tag:` alias) through `getAllTags`, code blocks excluded, the cache `changed` event timing (row appears and disappears while typing a tag), the row below Glossary with its divider rule, and the mobile layout (44 px rows, drawer closes, long breadcrumbs wrap).
- [x] Tags display `deep` (`bookspaceTagsDisplay`, gear choice): one row per heading or titled-callout place, `core/tagsDeep.ts`, `tags/tagsPlaces.ts`. See SPEC section 6c.
- [ ] Tags deep display: verify in real Obsidian: `sections` and `position` offsets for callouts and for tags inside lists, nested callouts, reading the callout title from the section's first line (`cachedRead`), `headings[].heading` text, and the jump to a specific occurrence (editing and reading mode).
- [x] Glossary term marks: dotted underline plus a "?" icon after each glossary term of the page's own book, in the editor (CodeMirror 6 view plugin) and reading view (post-processor); global setting "Underline glossary terms" (`termMarks` in `data.json`, default on); icon only on the first occurrence per page and term, and none on a page that defines the term itself (editor: first in the document, cached; reading view: first section, tracked per page), hover tooltip, icon click opens the defining page at the definition (Glossary at the term when defined on several pages); the Glossary scrolls letter heading and term into view and re-applies while it fills. Pure `core/termMatcher.ts`, `core/termSkip.ts`; `termMarks/`. See SPEC section 6d.
- [ ] Term marks: verify in real Obsidian (not possible in tests): the CM6 decorations in Live Preview and in Source mode (underline and icon appear, update while typing, survive scrolling a long page); the `syntaxTree` node names Obsidian uses for code, links, wikilinks, embeds, headings, math, `%%` comments, frontmatter and bold, against the `isSkipNode` pattern (`core/termSkip.ts`); the icon widget's cursor movement, selection and copy (arrow keys across the icon, shift-select over it, clipboard holds only the text); the reading-view post-processor on embedded and transcluded notes (`ctx.sourcePath`), callouts and tables; a tap on the icon on a phone (opens the Glossary at the term, the drawer closes); the hover tooltip (`title`) on desktop; the toggle taking effect at once in editors (`editor.cm` dispatch, fallback `updateOptions`) and reading views (`previewMode.rerender`); `data.json` sync of the toggle; `circle-help` versus `help-circle` icon id; performance on long pages and a big glossary (thousands of terms, cap 5000).
- [ ] Term marks, first occurrence and jump: verify in real Obsidian: in reading view with several sections (and lazy rendering of a long page) the icon sits on the first occurrence and later ones are underline only, a page that defines a term has underline and no icon for it, and what a single-block re-render and an edit in a split view do (`ReadingSeen`, `getSectionInfo`); in Live Preview scrolling a long page never moves or duplicates the icon; the icon click jumps to the definition on another page, and opens the Glossary when defined on several pages; the Glossary opened at a term shows the letter heading and term together (desktop and phone), survives the chunked redraws, and a manual scroll stops the re-apply.
- [x] Page glossary: right-sidebar panel (`bookspaces-page-glossary`, kept in the right sidebar unless closed; no command or ribbon icon) with "Defined in this page" and "Mentioned in this page" for the active page; pure `pageGlossary/pageMentions.ts`, `pageGroups.ts`. See SPEC section 6e.
- [ ] Page glossary tab: verify in real Obsidian: after first load the tab icon appears in the right sidebar next to Backlinks / Outgoing links / Tags / All properties / Outline without running the command; a collapsed right sidebar stays collapsed and focus is not stolen; a plugin reload / toggle / Cmd+R keeps or returns the tab; closing it by hand keeps it closed across reloads and restarts (device-local `bookspaces-page-glossary-dismissed`), and that a reload or disable does NOT count as a close (the unload-order assumption); Settings, Bookspaces, "Show Page glossary in the right sidebar" brings it back; on mobile the drawer is not opened and a missing right split retries next load.
- [ ] Page glossary background-tab fix (`ensureOpen`, driven by the plugin on layout-ready / layout-change / active-leaf-change): verify in real Obsidian that a tab restored as a non-selected tab in the right sidebar draws without clicking it, after Cmd+R.
- [ ] Page glossary showed a blank panel for `0. Software teams/second heading.md` (expected "Mentioned in this page: Scope (see page)"); logic is covered by test/pageGlossary/softwareTeamsBook.test.ts. Verify in real Obsidian after reinstall: the tab loads (deferred view), shows Loading, then the terms; open the console for "Bookspaces: Page glossary failed" if it shows "Couldn't load".
- [ ] Page glossary: verify in real Obsidian (not possible in tests): the view is created in the right sidebar (`getRightLeaf(false)`) and an open one is revealed; following the active page on tab switches, splits and the mobile right drawer, and keeping the last Markdown page when a graph/PDF/image view is active (and what `getActiveFile` returns then); click-to-definition in place (the tab showing the page, `setSelection` in the editor, highlight in reading view) and the drawer closing on a phone; the `book-a` / `book-open-text` icon ids from `getIconIds()` (`lucide-` prefix); that the regex skip rules for mentions agree with the marks' syntax-tree rules (code, links, bold, math, comments, tags, callouts, tables); live update while typing (`modify` fires after Obsidian's save delay); performance on long pages and big glossaries (cap 5000 terms; mentions are cached per page, but a new term set re-matches the page).
- [ ] Glossary: tune noise on real books (bold that is a whole sentence ending in a full stop, short acronyms such as `CA`, bold with a trailing dash definition `**term** \u2014 ...`).

- [x] "Make this a Bookspace": folder context menu (`file-menu`, also the mobile long-press menu) and the existing command share one flow with a start modal (folder structure, SUMMARY.md, empty). Pure: `seedFromFolder.ts`, `convertSummary.ts`, `newBook.ts`; glue: `makeBook.ts`, `makeBookModal.ts`. Output of `convertSummary` is identical to `summary_to_bookspace.py` on all 20 real SUMMARY.md bodies. Differences: frontmatter title is the folder name (the script reads `book.toml`); an empty stub title `[]()` becomes `- Untitled`; link targets with one level of parentheses are recognised; stray lines (such as `## Goals`) are reported.
- [ ] Split by heading: verify in real Obsidian: the item in the three-dots menu (`more-options`) and in the file explorer right-click menu (source `file-explorer-context-menu`) on desktop and phone, not on non-Markdown files or BOOKSPACE.md; new pages appear as siblings after the original in the panel (nested, inside a Part before `---`); the level dialog is comfortable on a phone; the new pages show up in progress, tags and glossary without a reload.
- [ ] Make-book: check on a real phone and in real Obsidian (menu item appears for folders only, modal tap sizes, Notice length, `file-menu` on the vault root).

- [x] Move separators. A `---` is a single line, so it moves alone, by drag or by "Move up" / "Move down" in its menu. Reuse the insert boundary rules and the leading-`---` guard (never make it line 0 in a file with no frontmatter). (Superseded: a part now ends at its first separator, so a separator never travels with a part.) Reuse the insert padding rules for blank lines.
- [x] Drag whole parts (the heading plus its own pages, up to the first `---` or the next part). Desktop: drag the heading onto another part heading (before it) or empty space (end of book). Touch: "Move up" / "Move down" in the part menu.
- [x] A part's scope ends at the first `---` or the next part (collapse, depth, numbering with one running counter, move/drop targets, new-page folders). Pages after a separator are top-level. Needs a check in real Obsidian, and on a real book that used `---` inside parts.
- [x] Create a page for a missing link, not just a stub (`missingTarget.ts` plans, `missingPage.ts` creates; the link text is never changed).

- [x] Bookspaces list view: searchable book list (`library.ts` pure, `libraryView.ts` DOM), "‹ Bookspaces" back control replacing the dropdown, "Open book…" and "Show bookspaces" commands, per-device level.
- [x] Bookspaces list grouped by parent folder (deep parents as "A / B"), alphabetical, no stub count, last-opened marked in place.
- [x] "Reveal in Files" (Bookspaces row menu) and "Reveal in Bookspaces" (file-menu + command); pure logic tested.
- [x] "Refresh titles from pages": pure `refreshTitles.ts` (19 tests incl. a 300-document fuzz), glue `refreshActions.ts`, modal `refreshModal.ts`; gear menu, empty-space menu, command, and automatic after import.
- [x] Titles: bare `[[Note]]` stays bare and shows the page's live title (`Entry.titled`, `displayTitle` lookup in `buildRows`, `Row.label`, `TitleWatch` on metadata `changed`); refresh no longer touches bare links; `linkTo` no longer writes aliases for wikilinks.
- [ ] Live titles: verify in real Obsidian that retitling a page updates the nav without losing scroll, collapse state or the filter text, and that the file name shows (not blank) before indexing.
- [ ] New pages: verify in real Obsidian that "Create page" makes an empty file named exactly as the title (spaces, case kept; `Title 2.md` on a clash), that the nav shows the file name, that a stub is still styled as empty, and that a Markdown-link style book gets a correctly encoded link.
- [x] Refresh titles now also drops aliases from resolved wikilinks (`kind: "retitle" | "dropAlias"`, `refreshSummary.ts` wording, modal explains titles come from pages); tests updated (380 total).
- [ ] Refresh titles: verify in real Obsidian that after an import the cache wait (`changed` / `resolved`, 5 s timeout) lets titles refresh, that the Notice reads well, and that the confirm modal is comfortable on a phone.
- [ ] Reveal: verify in real Obsidian (desktop + phone) that the explorer leaf `revealInFolder` highlights the folder.
- [ ] Bookspaces list: check on a real phone (tap sizes, keyboard behaviour). (The DOM-level test is done: see "Panel tests".)

### Still over the guidelines (re-measured 2026-11-15)

Done: `view.ts` went from 432 to 305 lines. Moved out: `bookRender.ts` (Book render pipeline), `libraryLevel.ts`, `vaultEvents.ts`, `entryOpen.ts` (open, activate, add at end), `viewHosts.ts` (menu and row hosts), `collapseState.ts` (`BookState`). `createGesture` (79) is now the `ContextGesture` class and `createSwipe` (54) the `Swipe` class, with handlers under 20 lines. `buildHeader` (50) is split into helpers, `structuralEntries` (45) into `moveEntries` and `addEntryHere`, and `onload` (51) into `registerCommands`, `registerFolderMenu` and `placePanel`. Dead code from `tsc --noUnusedLocals --noUnusedParameters` is removed (it is clean), and exports used only inside their own file are no longer exported.

- [x] No function over 40 lines. The longest is `createPageForStub` (35), then `parseItemContent` (33, one linear classification), `buildEntry` and `buildItems` (32 each).
- [ ] Optional: bring those four to about 30 lines; `view.ts` is 305, about on target.
- [x] Add a DOM-level test for the panel (fake `obsidian` module plus a DOM) so view changes aren't checked only by review. See "Panel tests" below.

- [x] "Convert note into a Bookspace" (`explode`): file-menu item on Markdown files plus a command; pure `explodeParse.ts`, `explodePlan.ts`; glue `explodeNote.ts`, `explodeModal.ts`. See SPEC section 3b.
- [ ] Convert note: verify in real Obsidian (not possible in tests): the item appears on Markdown files only (desktop right-click and mobile long-press), the `<select>` and buttons are comfortable to tap, `generateMarkdownLink` with a not-yet-existing BOOKSPACE.md path (links are written after the notes exist), `vault.delete(folder, true)` in the rollback, the panel opening on the new book once the index catches up, and a large note on a phone.
- [ ] Convert note: known gaps. Setext headings are not split; the note's frontmatter is not copied; relative links, footnotes and attachments inside copied text are left as they are.

## Reading progress (done 2026-11-18)

- [x] Dots, progress bar, row-menu "Mark as read/unread", gear "Mark bookspace as unread", storage in `data.json` through a shared serialized `PluginData`, external reload, following renames and deletes. See SPEC section 6b. Tests: `test/progress/`, `test/storage/`, `test/panel/progress.test.ts`.
- [ ] Verify in real Obsidian: the dots on mobile (size, alignment with the collapse arrows, tapping a row still opens it and the long-press menu still works), the dot colours in a few themes (light and dark), ctrl/cmd-click and middle-click on a row (middle-click may not fire `click` at all, so check it marks), `onExternalSettingsChange` when `data.json` is changed by sync (a dot and the percentage change without reloading; also check that the plugin's own saves do not trigger a reload loop), renaming a page and a book folder in the file explorer (dot stays green), and that a folder rename that fires per-file rename events does not lose progress.

## Rename part (done 2026-11-18)

- [x] "Rename part…" in the part menu: pure `renamePart` (src/edits/editOps/rename.ts), guarded write, saved collapse flip moved to the new key (renameKeys.ts), tests in test/edits/rename.test.ts and test/panel/rename.test.ts.
- [ ] Verify in real Obsidian: the prompt opens with the title selected (desktop and phone keyboard), the row updates and a hand-collapsed part stays collapsed.

## Page action toolbar (done 2026-11-27)

- [x] Seven icon buttons above the filter box acting on the open page's row; shared pure `entryActions`; menu label "Remove from book" renamed "Remove from Bookspace". See SPEC section 6f. Tests: `test/panel/entryActions.test.ts`, `test/panel/toolbar.test.ts`.
- [x] Round 2 (2026-11-29): one fixed Lucide icon per action (no `getIconIds` fallback); labels "Insert separator below" / "Insert part below…" and behaviour after the page's whole subtree (`insertSeparatorBelow`, `insertPartBelow`); new "Create page" (first button, `bookCreation/createPageBelow.ts`); Create page, Add stub below, separator and part work with no current page (end of the book); shared `entryFlows.ts`. The stub menu item "Create page" is now "Create page for this stub". Tests: `test/edits/below.test.ts`, `entryActions.test.ts`, `toolbar.test.ts`, `menus.test.ts`.
- [ ] Verify in real Obsidian: the seven icons look identical on desktop and phone (file-plus, plus, corner-down-right, square-dashed, separator-horizontal, heading, trash-2), mobile layout and 44 px tap size, the row scrolling on a narrow sidebar, live enable/disable while switching tabs and focusing the sidebar, and that the Glossary, Tags and Page glossary tabs leave only the four end-of-book actions on (a canvas or PDF that is not a row of the book does too; one that is a row acts like a page, see Database folders).
- [ ] Verify in real Obsidian with real books: "below" lands after the whole subtree (page with children, last page, page in a Part, page before a `---`); Create page (title prompt, file name, folder per `bookspaceNewPages` including `ask` and cancel, " 2" naming, page opens, phone drawer closes); end-of-book adds in an empty book and with a Glossary tab active.

## Database folders and file badges (done 2026-11-30)

- [x] Database folders (a folder directly containing a `.base`): one Unsorted row per folder instead of its notes; `.base` rows show the folder name in the book; file-type badge on every non-Markdown row; no dot / not counted for them; the toolbar works on any open file that is a row. See SPEC section 6g. Tests: `test/core/databaseFolders.test.ts`, `test/panel/databaseFolders.test.ts`.
- [ ] Verify in real Obsidian: a Bases view opens from the folder row and from a `.base` row in the book (`leaf.openFile` on a `.base`, phone drawer closes); the badge look on mobile and in dark mode (size, alignment with the dot slot, numbering and chevrons, 44 px rows, long folder names wrapping); dragging the folder row into the book (the written link: does `generateMarkdownLink` give `[[Name.base]]`, and the path-qualified form when two `.base` files share a name; Markdown-link style books); renaming the folder (not just the file) updates the title live and the filter matches it; the toolbar enabling while a Bases view is the active tab (does the Bases view expose `file`?) and for a PDF or canvas row; `getFirstLinkpathDest` resolving `[[x.base]]`.

- [x] Info marker on a page row listed while its database is also listed ("Also in the X database"). See SPEC section 6g. Tests in `test/core/databaseFolders.test.ts` and `test/panel/databaseFolders.test.ts`.
- [ ] Verify in real Obsidian: the `info` icon look and alignment next to the title, badge and dot slot (desktop, phone, dark theme, 44 px rows), the muted colour, the tooltip on desktop and the tap Notice on a phone (and that the tap does not open the page).

## Expand all / Collapse all (done 2026-11-14)

Gear menu and empty-space menu, collapsible books only. Per-device, never touches `BOOKSPACE.md`. `bookspaceExpand` was removed (2026-11-14): the device remembers a collapse mode (`expanded`/`collapsed`) per book plus hand-toggled flips (`{mode, keys}`); a node is collapsed iff mode is collapsed XOR flipped. Expand/Collapse all set the mode and clear flips (`setAll` in `view.ts`; `toggleAll.ts` deleted). Old `{expand, keys}` state loads as expanded, no flips. Not yet checked in a running Obsidian (menu placement, desktop and mobile).

## Panel tests

DOM-level tests mount the real `BookspaceView` on a fake Obsidian (`test/helpers/`) under happy-dom (`test/panel/*.test.ts`, each file opts in with `// @vitest-environment happy-dom`). Run the refactor of `view.ts` against them; they pin the Bookspaces list, Book, collapse, filter, context and gear menus, mobile gestures, and desktop drag and drop.

- `vitest.config.mts` aliases `obsidian` to `test/helpers/obsidian.ts` (Menu records items, Notice records messages, `setPlatform("phone" | "desktop")`, the `createDiv`/`addClass`/... helpers on `HTMLElement`). `test/helpers/fakeApp.ts` is the in-memory vault, metadata cache (computed live from the file text; fire `metadataCache.trigger("changed", file)` yourself), workspace and per-device storage. `fixtures.ts` is the small vault; `panel.ts`/`events.ts` mount and drive it.
- Fake timers are always on; call `settle()` after an action to run the debounced refresh and pending promises.
- Not covered by the fake: real layout (happy-dom reports no sizes; drop zones use a stubbed `getBoundingClientRect`), scroll position and `scrollIntoView`, CSS, real `Modal`/suggest dialogs (Add stub, Link to existing page, Place under and the Refresh confirm are only checked up to the point the dialog opens), and Obsidian's own indexing timing.
- Two bugs found while writing them were fixed (2026-11-15) and their `it.fails` dropped: the Bookspaces filter re-rendered the Book (`setFilter` now draws the level on show, leaving the filter input alone), and reopening the panel did not restore the saved collapse mode and flips (`onOpen` now goes through `select`).

- [ ] Page glossary: verify in real Obsidian (control script): create a leaf via `getRightLeaf(false)` + `setViewState({type: "bookspaces-page-glossary", active: true})` and check `leaf.containerEl.contains(leaf.view.containerEl)`. The cause of the earlier unattached view (suspected: field `file`, missing getState/setState, onload/onResize overrides) is still a hypothesis until this returns true.
