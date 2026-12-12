import { describe, expect, it } from "vitest";
import { ex } from "./helpers";

const T = (term: string) => ({ tag: "term", term }) as const;
const X = (text: string) => ({ tag: "text", text }) as const;
const ex2 = (text: string, ...terms: string[]) =>
  ex(text, ...terms).map((r) => (r.tag === "example" ? [r.of, r.example, r.source.line] : [r.tag]));

const PAGE = `### Accuracy

**Accurate** (n. "**accuracy**") — how closely the report of evidence *matches* the evidence itself. 

> [!example] Example of accuracy
> - if someone checks on your quotations from a novel, will they discover than there's a mistake
> - if someone redo your measurement, will they get the same numbers?

### Precision
- Appropriately **precise**
  > "Too small"
`;

describe("example callouts", () => {
  it("the real page: title names the alias, items are whole-text members on their own lines", () => {
    expect(ex2(PAGE, "Accurate", "accuracy => Accurate", "Precision")).toEqual([
      ["accurate", X("if someone checks on your quotations from a novel, will they discover than there's a mistake"), 5],
      ["accurate", X("if someone redo your measurement, will they get the same numbers"), 6],
    ]);
  });
  it("[!eg] and [!examples], any case, with fold markers", () => {
    for (const head of ["[!eg] Eg. of queue", "[!EXAMPLES]- Examples of queues", "[!Example]+ E.g. of a queue"])
      expect(ex2(`> ${head}\n> - a b: c`, "queue")).toEqual([["queue", X("a b: c"), 1]]);
  });
  it("a bare callout takes the nearest preceding heading", () => {
    expect(ex2("## Queue\n\n> [!example]\n> - a\n> - b", "queue")).toEqual([["queue", X("a"), 3], ["queue", X("b"), 4]]);
    expect(ex2("## Queue\ntext\n## Other\n> [!example] Example\n> - a", "queue")).toEqual([]);
    expect(ex2("## Queue\n> [!examples] Some thoughts\n> - a", "queue")).toEqual([["queue", X("a"), 2]]);
    expect(ex2("> [!example]\n> - a", "queue")).toEqual([]);
  });
  it("a title naming an undefined term is ignored, even under a defined heading", () => {
    expect(ex2("## Queue\n> [!example] Example of stack\n> - a", "queue")).toEqual([]);
  });
  it("other callout types and plain quotes stay skipped", () => {
    expect(ex2("## Queue\n> [!note] Examples of queue\n> - a", "queue")).toEqual([]);
    expect(ex2("## Queue\n> [!tip]\n> - a", "queue")).toEqual([]);
    expect(ex2("## Queue\n> Example of queue\n> - a", "queue")).toEqual([]);
  });
  it("a paragraph body: each paragraph is a text member; bold names a term; nested bullets are detail", () => {
    expect(ex2("> [!example] Example of queue\n> A line\n> still it\n>\n> Another", "queue")).toEqual([["queue", X("A line still it"), 1], ["queue", X("Another"), 4]]);
    expect(ex2("> [!example] Examples of queue\n> - **Stack** - a thing\n>   - detail\n> - plain", "queue", "stack")).toEqual([
      ["queue", T("stack"), 1],
      ["queue", X("plain"), 3],
    ]);
  });
  it("a callout nested in a list is read; it ends the callout at the first non-quote line", () => {
    expect(ex2("- item\n  > [!example] Example of queue\n  > - a\n- b", "queue")).toEqual([["queue", X("a"), 2]]);
    expect(ex2("> [!example] Example of queue\n> - a\nnot quoted\n- b", "queue")).toEqual([["queue", X("a"), 1]]);
  });
  it("a callout does not join a lead-in to a list", () => {
    expect(ex2("Types of queue:\n> [!example] Example of queue\n> - a\n- b", "queue")).toEqual([["queue", X("a"), 2]]);
  });
});
