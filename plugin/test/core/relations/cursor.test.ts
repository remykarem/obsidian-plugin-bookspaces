import { describe, expect, it } from "vitest";
import { buildTermList } from "../../../src/core/relatedTerms";
import { followTerm, termAtColumn } from "../../../src/core/relations";

const list = buildTermList([{ term: "queue" }, { term: "priority queue" }, { term: "line", aliasOf: "queue" }, { term: "FIFO" }]);
const at = (line: string, ch: number) => termAtColumn(line, ch, list.matcher, list.mainOf);

describe("termAtColumn", () => {
  it("finds a bold term, with the cursor inside it, at its edges, or in the markers' reach", () => {
    const line = "A **queue** is here";
    expect(at(line, 5)).toBe("queue");
    expect(at(line, 4)).toBe("queue"); // just before the word
    expect(at(line, 9)).toBe("queue"); // just after it
    expect(at(line, 10)).toBeNull(); // on the closing markers' far side
    expect(at(line, 0)).toBeNull();
  });
  it("finds a plain mention, case-insensitively, the longest term winning", () => {
    expect(at("Use a Priority Queue here", 10)).toBe("priority queue");
    expect(at("Use a Priority Queue here", 20)).toBe("priority queue");
    expect(at("a queue and a FIFO", 17)).toBe("fifo");
  });
  it("an alias gives its main term", () => {
    expect(at("stand in a line", 13)).toBe("queue");
  });
  it("whole words only, no term, empty line, a column outside the line", () => {
    expect(at("a dequeue is not it", 5)).toBeNull();
    expect(at("nothing here", 3)).toBeNull();
    expect(at("", 0)).toBeNull();
    expect(at("queue", 99)).toBeNull();
    expect(at("queue", -1)).toBeNull();
    expect(termAtColumn("queue", 1, null, new Map())).toBeNull();
  });
});

describe("followTerm", () => {
  it("a cursor on no term keeps the last term", () => {
    expect(followTerm("queue", null)).toBe("queue");
    expect(followTerm("queue", "stack")).toBe("stack");
    expect(followTerm(null, null)).toBeNull();
  });
});
