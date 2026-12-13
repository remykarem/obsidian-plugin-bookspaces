import { describe, expect, it } from "vitest";
import { TEMPLATE_MAX, compileTemplate, templateFromName } from "../../src/core/patternTemplate";

const ok = (t: string, o?: Parameters<typeof compileTemplate>[1]) => {
  const r = compileTemplate(t, o);
  if ("error" in r) throw new Error(r.error);
  return r;
};
const err = (t: string, o?: Parameters<typeof compileTemplate>[1]) => {
  const r = compileTemplate(t, o);
  if (!("error" in r)) throw new Error(`no error for ${JSON.stringify(t)}`);
  return r.error;
};
const subject = (t: string, line: string, o?: Parameters<typeof compileTemplate>[1]) => ok(t, o).re.exec(line)?.groups?.term ?? null;

describe("syntax", () => {
  it("literal text with one {term}", () => {
    expect(subject("Types of {term}", "Types of claim")).toBe("claim");
    expect(subject("{term} types", "claim types")).toBe("claim");
    expect(subject("Types of {term} by kind", "Types of claim by kind")).toBe("claim");
  });
  it("returns the source, the regex and the placeholder names", () => {
    const r = ok("Types of {term}");
    expect(r.placeholders).toEqual(["term"]);
    expect(r.re.source).toBe(r.source);
    expect(r.re.flags).toBe("iu");
  });
  it("the subject is lazy and the line is matched whole", () => {
    expect(subject("{term} types", "big queue types")).toBe("big queue");
    expect(subject("{term} types", "queue types here")).toBeNull();
    expect(subject("Types of {term}", "The Types of claim")).toBeNull();
    expect(subject("Types of {term}", "Types of")).toBeNull();
  });
  it("trims the template and tolerates spaces inside the braces", () => {
    expect(subject("  Types of { term }  ", "Types of claim")).toBe("claim");
  });
  it("the placeholder name is the caller's", () => {
    const r = ok("Parts of {thing}", { placeholder: "thing" });
    expect(r.placeholders).toEqual(["thing"]);
    expect(r.re.exec("Parts of x")?.groups?.thing).toBe("x");
    expect(err("Parts of {term}", { placeholder: "thing" })).toContain("{term}");
  });
});

describe("literal text", () => {
  it("escapes regex characters", () => {
    expect(subject("Is it a (real) {term}?", "Is it a (real) cat?")).toBe("cat");
    expect(subject("Is it a (real) {term}?", "Is it a real cat")).toBeNull();
    expect(subject("e.g. {term}", "e.g. cat")).toBe("cat");
    expect(subject("e.g. {term}", "eXgX cat")).toBeNull();
    expect(subject("a+b {term}", "a+b cat")).toBe("cat");
    expect(subject("a+b {term}", "aab cat")).toBeNull();
    expect(subject("x|y {term}", "x cat")).toBeNull();
    expect(subject("x|y {term}", "x|y cat")).toBe("cat");
    expect(subject("[a] \\ ^ $ * . {term}", "[a] \\ ^ $ * . cat")).toBe("cat");
    expect(subject("what? {term}", "what? cat")).toBe("cat");
    expect(subject("what? {term}", "wha cat")).toBeNull();
  });
  it("a run of whitespace matches any run of whitespace", () => {
    expect(subject("Types   of {term}", "Types of claim")).toBe("claim");
    expect(subject("Types of {term}", "Types \t  of   claim")).toBe("claim");
    expect(subject("Types of {term}", "Typesof claim")).toBeNull();
  });
  it("whitespace around the placeholder is required", () => {
    expect(subject("{term} types", "claimtypes")).toBeNull();
    expect(subject("Types of {term}", "Types ofclaim")).toBeNull();
  });
  it("no whitespace around the placeholder means none required", () => {
    expect(subject("<{term}> types", "<cat> types")).toBe("cat");
  });
  it("is case-insensitive and unicode", () => {
    expect(subject("types of {term}", "TYPES OF Claim")).toBe("Claim");
    expect(subject("Arten von {term}", "arten VON Äpfel")).toBe("Äpfel");
    expect(subject("種類の {term}", "種類の 猫")).toBe("猫");
    expect(subject("Ünder {term}", "ünder x")).toBe("x");
  });
});

describe("article", () => {
  it("tolerates a, an, the before the subject (on by default)", () => {
    expect(subject("Types of {term}", "Types of a claim")).toBe("claim");
    expect(subject("Types of {term}", "Types of an apple")).toBe("apple");
    expect(subject("Types of {term}", "Types of THE claim")).toBe("claim");
    expect(subject("{term} types", "the claim types")).toBe("claim");
  });
  it("does not strip a word that merely starts like an article", () => {
    expect(subject("Types of {term}", "Types of another claim")).toBe("another claim");
    expect(subject("Types of {term}", "Types of theory")).toBe("theory");
    expect(subject("Types of {term}", "Types of animal")).toBe("animal");
  });
  it("off: the article stays in the subject", () => {
    expect(subject("Types of {term}", "Types of a claim", { article: false })).toBe("a claim");
  });
});

describe("errors", () => {
  it("empty", () => {
    expect(err("")).toMatch(/empty/i);
    expect(err("   ")).toMatch(/empty/i);
    expect(err(undefined as never)).toMatch(/empty/i);
    expect(err(5 as never)).toMatch(/empty/i);
  });
  it("no placeholder", () => expect(err("Types of")).toContain("Missing {term}"));
  it("more than one placeholder", () => expect(err("{term} and {term}")).toContain("more than once"));
  it("unknown placeholder", () => {
    expect(err("Types of {thing}")).toContain("Unknown placeholder {thing}");
    expect(err("Types of {}")).toContain("Empty placeholder");
  });
  it("unbalanced or stray braces", () => {
    expect(err("Types of {term")).toContain("Unbalanced");
    expect(err("Types {of {term}")).toContain("Unbalanced");
    expect(err("Types of term}")).toContain("Stray");
    expect(err("{term} of }")).toContain("Stray");
  });
  it("too long", () => {
    expect(err("a ".repeat(TEMPLATE_MAX) + "{term}")).toContain("Too long");
    expect(ok("a".repeat(TEMPLATE_MAX - 6) + "{term}").re).toBeInstanceOf(RegExp);
  });
  it("only the placeholder", () => {
    expect(err("{term}")).toContain("every line");
    expect(err("  {term}  ")).toContain("every line");
  });
  it("no letter or digit besides the placeholder", () => {
    expect(err("... {term}")).toContain("at least one word");
    expect(err("({term})")).toContain("at least one word");
  });
  it("a digit counts as a word", () => expect(subject("Top 10 {term}", "Top 10 apps")).toBe("apps"));
  it("never throws on a bad placeholder option", () => {
    expect(compileTemplate("x {1bad}", { placeholder: "1bad" })).toHaveProperty("error");
  });
});

describe("templateFromName", () => {
  it("shows <term> as {term}", () => {
    expect(templateFromName("Types of <term>")).toBe("Types of {term}");
    expect(templateFromName("<term> has N parts")).toBe("{term} has N parts");
  });
});

describe("safety", () => {
  it("has no nested quantifier in the source", () => {
    const { source } = ok("A b  c {term} d e");
    expect(source).not.toMatch(/\)[*+]|\)\{|[*+?]\)[*+]/);
    expect(source.match(/\.\+\?/g)).toHaveLength(1);
  });
  it("a worst case line is quick", () => {
    const re = ok("a b c d e f g h {term} i j k l m n o p").re;
    const line = "a b c d e f g h " + "a ".repeat(130) + "i j k l m n o";
    const t = performance.now();
    re.exec(line);
    expect(performance.now() - t).toBeLessThan(50);
  });
  it("fuzz: random templates never throw and never produce a slow regex", () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const alphabet = ["a", "b", " ", "  ", "{term}", "{", "}", "(", ")", "*", "+", "?", ".", "\\", "[", "]", "|", "^", "$", "é", "猫", "\n", "{x}", "e.g.", "the", "(?<term>"];
    const lines = [" ".repeat(300), "a ".repeat(150), "a".repeat(300), "a a a a b ".repeat(30), ("the " + "a ".repeat(70)).repeat(2) + "!"];
    let compiled = 0;
    for (let n = 0; n < 1500; n++) {
      const len = 1 + Math.floor(rnd() * 25);
      let t = "";
      for (let k = 0; k < len; k++) t += alphabet[Math.floor(rnd() * alphabet.length)];
      if (rnd() < 0.5 && !t.includes("{term}")) t += " {term} x";
      const r = compileTemplate(t);
      if ("error" in r) continue;
      compiled++;
      for (const line of lines) {
        const s = performance.now();
        r.re.exec(line);
        expect(performance.now() - s, `${JSON.stringify(t)}`).toBeLessThan(50);
      }
    }
    expect(compiled).toBeGreaterThan(50);
  });
  it("fuzz: random strings of any characters never throw", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
    for (let n = 0; n < 2000; n++) {
      let t = "";
      for (let k = 0, len = Math.floor(rnd() * 60); k < len; k++) t += String.fromCharCode(Math.floor(rnd() * (rnd() < 0.2 ? 0xffff : 128)));
      expect(() => compileTemplate(t)).not.toThrow();
    }
  });
});
