# TODO

## Refactor: modularise the plugin and keep functions small

Goal: every module does one job, pure logic is kept apart from Obsidian glue, and functions stay short. Do this **before** adding drag and drop, which would otherwise make `view.ts` bigger. No behaviour changes: refactor behind the existing tests (113 at the time of writing), then have a fresh reviewer check the result.

### Guidelines

- Aim for functions of about 30 lines or fewer, doing one thing each. A function that needs a comment per paragraph should be several functions.
- Aim for files of about 300 lines or fewer, with one responsibility per file.
- Pure logic (no `obsidian` import) goes in its own modules and keeps unit tests. Obsidian-facing code stays thin.
- Prefer data over branching: tables (option schema, menu item lists) instead of long if/else or repeated blocks.
- Extract helpers instead of nesting callbacks more than two levels deep.

### Where the code is big today

Sizes measured on 2026-11-14.

| File | Lines | Problem |
|---|---|---|
| `src/view.ts` | 774 | One class handles state, loading books, rendering rows, every menu, and touch gestures |
| `src/edits.ts` | 526 | All text-edit operations and their helpers in one file |
| `src/actions.ts` | 357 | Dialogs, guarded writes and page creation together |
| `src/parser.ts` | 306 | Frontmatter parsing, options validation and body parsing together |

Longest functions: `buildRows` (117 lines, `model.ts`), `render` (71), `onOpen` (69), `parseSyllabus` (69, `parser.ts`), `openEntryMenu` (66), `attachContext` (60), `openOptionsMenu` (57), `toOptions` (54, `parser.ts`), `renderRow` (47).

### Tasks

- [ ] **Split `view.ts`.**
  - `view.ts`: lifecycle and state only.
  - `rowRenderer.ts`: building the DOM for parts, entries, separators and Unsorted rows.
  - `menus.ts`: the options, entry, structural, unsorted and book menus.
  - `contextGesture.ts`: `attachContext` (right-click and long-press), which has no dependency on this plugin and can be tested with fake events.
  - `deviceState.ts`: reading and writing per-device local storage (collapsed branches, last book).
- [ ] **Break up `buildRows`** into a numbering pass, a filter pass, and the row emitter (entries, parts, separators).
- [ ] **Break up `render`, `onOpen`, `openEntryMenu`, `openOptionsMenu`** into small steps. Build menus from a list of item descriptions instead of repeated `menu.addItem` blocks.
- [ ] **Make the options table-driven.** Define each `syllabus*` option once (key, type, default, allowed values, menu label) and use that one table in the parser's validation, the gear menu, and the spec's options table. This replaces `toOptions` (54 lines of repeated `if` blocks).
- [ ] **Split `parser.ts`** into frontmatter (`frontmatter.ts`: the YAML subset and option validation) and body parsing.
- [ ] **Split `edits.ts`** by concern: shared line and indent helpers, move and indent operations, insert and remove operations.
- [ ] **Split `actions.ts`**: dialogs (`dialogs.ts`), the guarded write (`applyEdit`), and page creation.
- [ ] **Check the result:** all tests still pass, `npx tsc --noEmit` is clean, no function over about 40 lines without a reason, and a separate review agent confirms behaviour is unchanged.
- [ ] Re-measure sizes and update the table above.
