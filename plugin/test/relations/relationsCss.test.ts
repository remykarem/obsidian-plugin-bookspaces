import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("styles", () => {
  it("every bookspaces-relations-* class used in src/relations has a rule in styles.css, with a 44px touch size on mobile for the rows", () => {
    const dir = resolve(__dirname, "../../src/relations");
    const css = readFileSync(resolve(__dirname, "../../styles.css"), "utf8");
    const used = new Set<string>();
    for (const f of readdirSync(dir)) for (const m of readFileSync(resolve(dir, f), "utf8").matchAll(/bookspaces-relations-[a-z-]+/g)) used.add(m[0]);
    // custom properties (--bookspaces-relations-level) are not classes
    const missing = [...used].filter((c) => !new RegExp(`(?<!-)\\.${c}(?![\\w-])`).test(css) && !css.includes(`--${c}`));
    expect(missing).toEqual([]);
    for (const c of ["row", "section-head", "filter", "suggestion"]) expect(css).toMatch(new RegExp(`body\\.is-mobile \\.bookspaces-relations-${c}[^{]*\\{[^}]*44px`));
  });
});
