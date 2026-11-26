import { describe, expect, it } from "vitest";
import { addSiblingsAfter } from "../../src/edits/edits";

const add = (t: string, line: number, c: string[]) => addSiblingsAfter(t, line, c)?.text;

describe("addSiblingsAfter", () => {
  it("places siblings in order right after the entry at its indent", () => {
    expect(add("- [[G]]\n- [[Z]]\n", 0, ["[[A]]", "[[B]]"])).toBe("- [[G]]\n- [[A]]\n- [[B]]\n- [[Z]]\n");
  });
  it("goes after the entry's subtree, nested", () => {
    const t = "- [[P]]\n  - [[G]]\n    - [[K]]\n  - [[Z]]\n";
    expect(add(t, 1, ["[[A]]"])).toBe("- [[P]]\n  - [[G]]\n    - [[K]]\n  - [[A]]\n  - [[Z]]\n");
  });
  it("stays inside a part, before its separator", () => {
    const t = "# Part\n\n- [[G]]\n\n---\n\n- [[Z]]\n";
    expect(add(t, 2, ["[[A]]"])).toBe("# Part\n\n- [[G]]\n- [[A]]\n\n---\n\n- [[Z]]\n");
  });
  it("keeps CRLF and the bullet", () => {
    expect(add("* [[G]]\r\n", 0, ["[[A]]"])).toBe("* [[G]]\r\n* [[A]]\r\n");
  });
  it("is null for a non-entry line or nothing to add", () => {
    expect(add("# Part\n- [[G]]\n", 0, ["[[A]]"])).toBeUndefined();
    expect(add("- [[G]]\n", 0, [])).toBeUndefined();
  });
});
