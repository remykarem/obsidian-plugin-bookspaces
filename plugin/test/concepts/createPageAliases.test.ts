import { describe, expect, it } from "vitest";
import { parseConcepts } from "../../src/core/concepts";
import { conceptPageText } from "../../src/concepts/createConceptPage";

describe("Create page writes the head as stored", () => {
  it("a concept without aliases: as before", () => {
    expect(conceptPageText("Cache", "Fast.")).toBe("# Cache\n\n**Cache** — Fast.\n");
    expect(conceptPageText("Cache", "")).toBe("# Cache\n\n**Cache** — ?\n");
  });
  it("a concept with aliases keeps its head", () => {
    const [c] = parseConcepts('- **Cache** (aka "**Store**") — Fast.');
    expect(conceptPageText(c.term, c.definition, c.head)).toBe('# Cache\n\n**Cache** (aka "**Store**") — Fast.\n');
  });
});
