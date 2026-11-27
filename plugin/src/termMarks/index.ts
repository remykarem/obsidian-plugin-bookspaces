// Public entry of the term marks: what code outside termMarks/ may import.
export { registerTermMarks, refreshAllPages } from "./registerTermMarks";
export { loadTermMarks, saveTermMarks } from "./termMarksData";
export { termMarksFor, type TermMarksSettings } from "./termMarksSettings";
export { TermSource, termSourceFor, type BookTerms } from "./termSource";
export { openTerm, openTermOnPage } from "./openTerm";
