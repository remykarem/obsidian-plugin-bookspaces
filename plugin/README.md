# Syllabus (prototype)

An Obsidian plugin that shows each book as a side nav panel, driven by a `SYLLABUS.md` file in the book's folder. See [../SPEC.md](../SPEC.md).

**What this prototype does (M0 + M1, read-only):** parses `SYLLABUS.md`; shows parts, separators, nesting and a fixed order; greys out stubs (plain `- Title` entries, links to missing pages); highlights the current page; groups unlisted pages under "Unsorted"; has a book switcher and a title filter; remembers collapsed branches per device.

**Not built yet:** edit mode, creating a page from a stub (clicking a stub only shows a notice), drag and drop.

Requires Obsidian 1.8.7 or newer (for the per-device local storage API).

## Try it in the test vault

`../test-vault` is a vault made from copies of two of your books (cybersecurity and number theory), with the plugin already installed.

1. In Obsidian: **Open folder as vault** and pick `test-vault`.
2. **Settings, Community plugins**: turn off Restricted mode if it is on, then make sure **Syllabus** is switched on.
3. Open the **Syllabus** tab in the left sidebar (book icon), or run the command **Syllabus: Open panel**.
4. Open a page in a book. The panel should show that book.

## Install in your own vault

```sh
npm install
npm run build
node install.mjs /path/to/your/vault
```

This copies `main.js`, `manifest.json` and `styles.css` to `<vault>/.obsidian/plugins/syllabus/`. Then enable the plugin as above. The vault syncs it to your phone the same way it syncs everything else.

## Develop

```sh
npm test            # parser and view-model tests
npm run typecheck
npm run dev         # rebuilds main.js on change
```

Convert an existing mdBook `SUMMARY.md` with `../scripts/summary_to_syllabus.py`.
