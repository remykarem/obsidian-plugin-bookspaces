// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { FakeApp } from "../helpers/fakeApp";
import { mount, q, resetWorld, type Panel } from "../helpers/panel";

beforeEach(resetWorld);

const R = "📚 Books/🤔 Philosophy/Formal logic";
const HEAD = "---\nbookspaceVersion: 1\nbookspaceProgress: false\nbookspaceNumbered: true\n---\n\n";
const TOP = `- [[${R}/Formal logic]]\n\n- [[What is logic]]\n\n- [[Meaning]]\n- [[Definition]]\n\n- [[Laws of logic]]\n\n---\n\n- [[Logic systems]]\n  - [[Categorical logic]]\n  - [[Propositional logic]]\n  - [[Predicate logic]]\n\n- [[Logic rules]]\n\n---\n\n- [[Fallacies]]\n\n`;
const CONCEPTS = "\n---\n\n# Concepts\n\n- [[Terms]]\n- [[Existential import]]\n- [[Sufficient condition]]\n- [[Necessary condition]]\n- [[Rhetoric Sufficient vs. necessary condition]]\n- [[Analytic truth]]\n- [[Synthetic truth]]\n";
const NOTES = ["Terms", "Existential import", "Sufficient condition", "Necessary condition", "Rhetoric Sufficient vs. necessary condition", "Analytic truth", "Synthetic truth"];

function vault(manifestBody: string): FakeApp {
  const files: Record<string, string> = { [`${R}/BOOKSPACE.md`]: HEAD + manifestBody, [`${R}/Logic concepts/Logic concepts Base.base`]: "filters:\n" };
  for (const p of ["Formal logic", "2. Meaning/Definition", "2. Meaning/Meaning", "Laws of logic/Laws of logic", "Logic rules/Logic rules", "1. What is logic/What is logic", "4. Fallacies/Fallacies", "3. Logic systems/Propositional logic", "3. Logic systems/Logic systems", "3. Logic systems/Predicate logic", "3. Logic systems/Categorical logic"]) files[`${R}/${p}.md`] = `# ${p}\n\nx`;
  for (const n of NOTES) files[`${R}/Logic concepts/${n}.md`] = `# ${n}\n\nx`;
  return new FakeApp(files);
}
const titles = (p: Panel) => Array.from(q(p.el, ".bookspaces-unsorted")?.querySelectorAll(".bookspaces-entry-title") ?? []).map((e) => e.textContent);

describe("real Formal logic book", () => {
  it("manifest as on disk (lists all 7 notes under # Concepts): still one Logic concepts BASE row", async () => {
    const p = await mount(vault(TOP + CONCEPTS), { root: R });
    expect(titles(p)).toEqual(["Logic concepts"]);
    expect(q(q(p.el, ".bookspaces-unsorted")!, ".bookspaces-badge")!.textContent).toBe("BASE");
  });
  it("manifest that lists the .base itself: no Unsorted group", async () => {
    const p = await mount(vault(TOP + "- [[Logic concepts Base.base]]\n"), { root: R });
    expect(q(p.el, ".bookspaces-unsorted")).toBeNull();
  });
  it("manifest without the # Concepts section: the same one Logic concepts row with BASE badge", async () => {
    const p = await mount(vault(TOP), { root: R });
    expect(titles(p)).toEqual(["Logic concepts"]);
    expect(q(q(p.el, ".bookspaces-unsorted")!, ".bookspaces-badge")!.textContent).toBe("BASE");
  });
});

describe("real Sociology book and robustness", () => {
  const S = "📚 Books/Social sciences/🤼 Sociology";
  const sociology = (body: string) =>
    new FakeApp({
      [`${S}/BOOKSPACE.md`]: `---\nbookspaceVersion: 1\n---\n\n${body}`,
      [`${S}/People.md`]: "# People\n\nx",
      [`${S}/Sociology concepts/Ideology.md`]: "# Ideology\n\nx",
      [`${S}/Sociology concepts/Social capital.md`]: "# Social capital\n\nx",
      [`${S}/Sociology concepts/Sociology concepts Base.base`]: "",
    });
  it("manifest lists the .base: the folder row is hidden, so no Unsorted group", async () => {
    const p = await mount(sociology("- [[People]]\n\n---\n\n- [[Sociology concepts Base.base]]\n"), { root: S });
    expect(q(p.el, ".bookspaces-unsorted")).toBeNull();
  });
  it("without the .base link: one Sociology concepts row", async () => {
    const p = await mount(sociology("- [[People]]\n"), { root: S });
    expect(titles(p)).toEqual(["Sociology concepts"]);
  });
  it("NFD-decomposed names on disk do not break ownership (emoji and accents)", async () => {
    const d = (s: string) => s.normalize("NFD");
    const app = new FakeApp({ [`${R}/BOOKSPACE.md`]: HEAD + "- [[Terms]]\n", [`${R}/${d("Café")}.md`]: "# Cafe\n\nx", [`${R}/Terms.md`]: "# Terms\n\nx" });
    const p = await mount(app, { root: R });
    expect(titles(p)).toEqual(["Cafe"]);
  });
  it("shows a hint instead of dropping the group when listing throws", async () => {
    const app = vault(TOP);
    const original = app.vault.getFiles.bind(app.vault);
    app.vault.getFiles = () => { if (new Error().stack?.includes("bookDatabaseFolders")) throw new Error("boom"); return original(); };
    const p = await mount(app, { root: R });
    expect(q(p.el, ".bookspaces-hint")?.textContent).toBe("Couldn't list unsorted pages.");
  });
});
