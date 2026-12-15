// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { FakeApp } from "../helpers/fakeApp";
import { recentFirst } from "../../src/bookCreation/bookPicker";
import { loadBooks } from "../../src/vault/books";

const man = (t: string) => `---\nbookspaceVersion: 1\nbookspaceTitle: "${t}"\n---\n\n- [[P]]\n`;

describe("Open Bookspace… order", () => {
  it("lists the most recently edited Bookspace first, counting its pages as well as its BOOKSPACE.md", async () => {
    const app = new FakeApp({ "A/BOOKSPACE.md": man("Alpha"), "A/P.md": "# P", "B/BOOKSPACE.md": man("Beta"), "B/P.md": "# P", "C/BOOKSPACE.md": man("Gamma"), "C/P.md": "# P" });
    const books = await loadBooks(app as never);
    const order = () => recentFirst(app as never, books).map((b) => b.root);
    // files were written A..C in order, so C is the newest
    expect(order()).toEqual(["C", "B", "A"]);
    // editing a page of A (not its manifest) makes A the newest
    await app.vault.modify(app.vault.getAbstractFileByPath("A/P.md") as never, "# P edited");
    expect(order()).toEqual(["A", "C", "B"]);
  });
});
