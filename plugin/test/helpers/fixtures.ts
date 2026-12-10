// The small vault the panel tests run on.
import { FakeApp } from "./fakeApp";

export interface VaultOpts {
  /** Extra frontmatter lines for the Guide book. */
  guideFm?: string;
  /** Leave out the books other than Guide. */
  onlyGuide?: boolean;
  /** No books at all. */
  empty?: boolean;
}

export const GUIDE = "Guide/BOOKSPACE.md";

/** Guide: bare wikilinks, a markdown link, a stub, a missing link, a separator, parts, nesting, Unsorted. */
const guideBody = `
- [[Intro]]
- [Setup guide](./setup.md)
- Draft idea
- [Ghost](./ghost.md)

---

# Part One

- [[Basics]]
  - [[Advanced]]
- [Later](./later.md)

---

- [[After]]

# Part Two

- [[Intro|Hello alias]]
`;

export function guideManifest(fm = "bookspaceNumbered: true\nbookspaceCollapsible: true"): string {
  // Reading progress is off by default; the fixture book turns it on unless a test says otherwise.
  if (!/^bookspaceProgress:/m.test(fm)) fm += "\nbookspaceProgress: true";
  return `---\nbookspaceVersion: 1\nbookspaceTitle: "Guide"\n${fm}\n---\n${guideBody}`;
}

export function makeVault(o: VaultOpts = {}): FakeApp {
  if (o.empty) return new FakeApp({ "Loose.md": "# Loose\n\nnot a book" });
  const files: Record<string, string> = {
    [GUIDE]: guideManifest(o.guideFm),
    "Guide/Intro.md": "# Welcome\n\nBody",
    "Guide/setup.md": "# Setup Heading\n\ntext",
    "Guide/Basics.md": "# Basics Live\n\ntext",
    "Guide/Advanced.md": "# Advanced\n\ntext",
    "Guide/later.md": "text",
    "Guide/After.md": "# After\n\ntext",
    "Guide/Extra.md": "# Extra page\n\ntext",
  };
  if (!o.onlyGuide) {
    Object.assign(files, {
      "Notes/BOOKSPACE.md": "---\nbookspaceVersion: 1\nbookspaceTitle: \"Notes\"\n---\n\n- [[Alpha note]]\n- [[Beta note]]\n",
      "Notes/Alpha note.md": "# Alpha note\n\nx",
      "Notes/Beta note.md": "# Beta note\n\nx",
      "Courses/Math/BOOKSPACE.md": "---\nbookspaceVersion: 1\n---\n\n- [[Sets]]\n",
      "Courses/Math/Sets.md": "# Sets\n\nx",
    });
  }
  return new FakeApp(files, "Test Vault");
}
