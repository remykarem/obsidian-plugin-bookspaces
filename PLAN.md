# Bookspaces

_History note: the working name of the plugin was "Syllabus" (manifest `SYLLABUS.md`, `syllabus*` keys); it is now Bookspaces / `BOOKSPACE.md`._

Goal: a notes app that feels like my mdBooks (side nav, search, one "book" per topic such as Statistics or Number Theory) but is easy to edit, including on my phone. My current mdBooks are git-ted and published as GitHub Pages (https://remykarem.github.io/books/). They are lovely to read and awkward to edit.

## Requirements

### Must

- **Side nav per book, modelled on mdBook's `SUMMARY.md`.** Together these give me a mind map of a subject.
  - Scoped to the current book, not one global tree of all pages
  - Whole outline visible at once (not collapsed by default)
  - Chapter feel: custom, fixed sort order and a clear "you are here" highlight
  - Separators (`---` between groups of chapters)
  - Subheadings (`# Part title` groups in the nav)
  - Greyed-out stub pages, as a sign that I'm not familiar with a topic yet. The trigger doesn't matter (empty page, flag, or unresolved link)
- **Nested pages**: a chapter has its own content and sub-pages. Confirmed from my existing books, which nest up to 4 levels deep.
- **Multiple books**, as a collection of books
- **WYSIWYG or easily editable** (unlike mdBook)
- **Math / LaTeX** (critical)
- **Sync**
- **Mobile**, for both reading and editing
- **Works offline**
- **Not SaaS.** No self-hosting either, since I don't want to run a server. About $5/month is fine.
- **No manual bookkeeping of the nav.** mdBook makes me hand-edit `SUMMARY.md` every time I add, rename or delete a page. New pages should show up automatically, and I should arrange the nav through a UI.
- **Uninstall-safe.** If I remove the plugin, my notes and nav files must still be readable and usable. Everything that matters lives in plain files.

### Should

- **Cross-page links**, both within a book and across books (mdBook can't do this)
- **Scoped search** (per book)
- **Personal-use focus**: no team or org features cluttering the UI (GitBook is too cluttered)

### Nice to have / not required

- **Portable**: a one-time export is enough. Real `.md` files on disk are not required.
- Desktop or web, in addition to mobile
- Public web version of the books (not a priority)

### Dislikes (from trying Notion)

- One global tree for everything, collapsed by default, with no chapter feel. Clutter and truncated titles are fine.

## Research

Scoring: ✅ = 1.0, ⚠️ = 0.5, ❌ = 0. Unweighted. The Must-have score counts every row marked Must. "Unverified" means the cell is from memory and has not been checked. Some Joplin cells come from my own testing of the app.

| **Feature**                                        | **Priority**                   | **mdBook (baseline)**    | **Obsidian**                                                                                                                                                          | **Notion**                                               | **Outline**              | **BookStack**            | **GitBook**                                                        | **Joplin**                                    |
| :-------------------------------------------------- | :------------------------------ | :------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- | :------------------------ | :------------------------ | :------------------------------------------------------------------ | :--------------------------------------------- |
| Side nav tree: Scoped to the current book | Must | ✅ | ✅ via Folder Spaces plugin (desktop only; mobile gets the global tree) | ❌ one global tree | ⚠️ all collections in one sidebar (unverified) | ✅ book navigation | ✅ per space | ⚠️ notes pane is scoped to a notebook, but flat |
| Side nav tree: Whole outline visible (not collapsed by default) | Must | ✅ | ✅ via Folder Spaces plugin, depth set to all levels (desktop only) | ❌ collapsed by default | ⚠️ unverified | ⚠️ unverified | ⚠️ unverified | ❌ no tree of notes |
| Side nav tree: Chapter feel (fixed order, "you are here" highlight) | Must | ✅ | ✅ manual order via Notebook Navigator plugin (mobile OK, 1.1M downloads); "you are here" highlight unverified | ❌ | ⚠️ unverified | ⚠️ unverified | ✅ docs-style sidebar | ⚠️ manual note order unverified |
| Side nav tree: Separators (`---` between groups of chapters) | Must | ✅ | ❌ no plugin found (see survey below) | ❌ | ❌ unverified | ❌ unverified | ⚠️ unverified | ❌ |
| Side nav tree: Subheadings (`# Part title` groups in the nav) | Must | ✅ | ❌ no plugin found | ❌ | ❌ unverified | ❌ unverified | ⚠️ page groups, unverified | ❌ |
| Side nav tree: Greyed-out stub pages | Must | ✅ | ⚠️ no plugin greys out empty notes; Notebook Navigator can colour files by hand, or frontmatter flag + CSS, both untested | ❌ | ❌ | ❌ | ❌ | ❌ (completed to-do idea, untested) |
| Side nav tree: Nested pages (a chapter has its own content and sub-pages) | Must (confirmed: my books nest up to 4 levels, and 27% of entries are stubs) | ✅ | ⚠️ folders nest; a parent page needs a folder-note plugin | ✅ | ✅ | ⚠️ book > chapter > page only; chapters hold no content | ✅ | ⚠️ sub-notebooks nest; notes can't |
| WYSIWYG or easy edit                               | Must                           | ❌                        | ✅ Live Preview                                                                                                                                                        | ✅                                                        | ✅                        | ✅                        | ✅ | ✅ (checked in app) |
| Plain `.md` files underneath                       | Nice (1-time export is enough) | ✅                        | ✅                                                                                                                                                                     | ❌ export only                                            | ❌ database               | ❌ database               | ✅ via Git Sync                                                     | ⚠️ own format, md export                      |
| Sync                                               | Must                           | ⚠️ git, manual           | ✅ paid Sync, or iCloud/git                                                                                                                                            | ✅                                                        | ✅                        | ✅                        | ✅                                                                  | ✅ Dropbox, WebDAV, Joplin Cloud               |
| Mobile (read + edit)                               | Must                           | ⚠️ read only             | ✅                                                                                                                                                                     | ✅                                                        | ⚠️ web/PWA               | ⚠️ responsive web        | ⚠️ web                                                             | ✅                                             |
| Cross-page links (within and across books)         | Should                         | ⚠️ within a book         | ✅ wikilinks, backlinks                                                                                                                                                | ✅                                                        | ✅                        | ✅                        | ✅                                                                  | ✅                                             |
| Scoped search                                      | Should                         | ✅ per book               | ✅ `path:` operator                                                                                                                                                    | ⚠️                                                       | ✅ per collection         | ✅                        | ✅ per space                                                        | ✅ `notebook:`                                 |
| Multiple books                                     | Must                           | ❌                        | ✅ folders or vaults                                                                                                                                                   | ✅                                                        | ✅ collections            | ✅ shelves > books        | ✅ collections of spaces                                            | ✅                                             |
| Math (LaTeX)                                       | Must (critical)                | ✅                        | ✅                                                                                                                                                                     | ✅                                                        | ✅                        | ⚠️ unsure                | ✅                                                                  | ✅                                             |
| Works offline                                      | Must                           | ⚠️ only if built locally | ✅ local files, mobile too                                                                                                                                             | ⚠️ pages marked offline, verify                          | ❌                        | ❌                        | ❌                                                                  | ✅ local database                              |
| Not SaaS | Must | ✅ static site | ✅ local app | ❌ SaaS | ❌ SaaS (self-host also possible) | ✅ self-host only (needs a server) | ❌ SaaS | ✅ local app (sync is optional) |
| Personal-use focus (no team or org features cluttering the UI) | Should | ✅ | ✅ | ⚠️ workspaces, teamspaces, sharing everywhere | ❌ team wiki: users, groups, permissions | ❌ roles, permissions, multi-user admin | ❌ orgs, sites, collaboration (you said too cluttered) | ✅ |
| **Total score (all 18 features, max 18)** | | **14.0** | **15.0** | **8.5** | **9.0** | **9.5** | **12.0** | **12.0** |
| **Must-have score (14 Must features, max 14)** | | **10.5** | **11.0** | **6.5** | **7.0** | **7.5** | **9.0** | **8.5** |

### Obsidian plugin survey

Obsidian leads, so I searched its community plugins for the nav. The survey was a sample of searches, not an exhaustive sweep of the directory.

| Plugin | What it does | Mobile | Verdict |
|---|---|---|---|
| [Folder Spaces](https://community.obsidian.md/plugins/folder-spaces) | Turns a folder into its own scoped file tree panel; depth can be all levels | No (desktop only) | Closest to mdBook's tree on desktop. v0.6.1, about 1k downloads. No manual sort. |
| [Notebook Navigator](https://community.obsidian.md/plugins/notebook-navigator) | Replaces the file explorer with a two-pane browser; manual folder and note ordering; file colours and icons | Yes | Mature (1.1M downloads). No separators or section headings. |
| Custom sort plugins (Custom File Explorer Sorting, Explorer Sort, Quiet Tree, Drag and Drop Sort) | Manual order in the file explorer | Not checked | Order only. Reports of breakage after Obsidian updates. |
| [Books](https://community.obsidian.md/plugins/books) | Manuscript writing tool with a book navigator and a spine view for chapter order | Yes | Aimed at long-form writing; v0.2.3. Not a fit for a nav tree. |
| [BookNav](https://obsidianstats.com/plugins/booknav) | Previous/next links in a note, written by hand | Not stated | Not a sidebar. |
| [Sidecar](https://community.obsidian.md/plugins/sidecar) | Opens an index note in a popout window | No | Not a sidebar and not on mobile. |
| [NN Bridge](https://community.obsidian.md/plugins/nn-bridge) | Add-on for Notebook Navigator; custom collapsible sections of shortcuts | Yes | Doesn't turn a note's structure into a nav. |
| Outline plugins (Unified Outliner, Mixed Outline, Bullet List Outline) | Show a note's own headings or lists as a tree | Not checked | Outline of one note, not a book nav. |
| mdBook-to-Obsidian tooling | Searched for a `SUMMARY.md` plugin and found none | n/a | One guide mentions an experimental `mdbook-obsidian` preprocessor (unverified). |

None of these reads a `SUMMARY.md` or draws separators, part titles, or greyed-out stubs.

### Takeaways

- Obsidian scores highest, mainly on offline, mobile, WYSIWYG, sync and math, and because plugins cover part of the nav.
- No app, plugin or combination gives the full `SUMMARY.md` nav (separators, subheadings, custom order, greyed-out stubs) on both desktop and mobile.
- Joplin is the runner-up: nothing depends on plugins, but its nav is a notebook list with a separate flat note list, and it has no stubs.
- GitBook, Outline and BookStack fail offline or "Not SaaS" and are not serious contenders.

### Open questions and next steps

- Build the Bookspaces plugin (see [SPEC.md](./SPEC.md)): an Obsidian plugin that renders each book's `BOOKSPACE.md` as a sidebar panel (parts, separators, order, stubs greyed out), keeps it in sync with the pages, and lets me arrange it through a UI. It must not be desktop-only, so it works on mobile. Confirm early that a plugin sidebar view works on mobile.
- Test Notebook Navigator and Folder Spaces on one existing book.
- Try Joplin's nesting and the completed to-do idea for stubs on one existing book.
- BookStack's "Not SaaS" tick is a judgment call (it is self-host only).
- Verify the cells marked unverified for the shortlist.
- Refactor for smaller modules and functions: see [TODO.md](./TODO.md).
