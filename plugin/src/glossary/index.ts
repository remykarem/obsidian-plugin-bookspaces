// Public entry of the glossary feature: what code outside glossary/ may import.
export { GlossaryView } from "./glossaryView";
export { VIEW_TYPE_GLOSSARY, openGlossary, openGeneratedView, openFromGeneratedView } from "./glossaryOpen";
export { openAtTarget, openGlossaryEntry, type Locate, type Target } from "./glossaryJump";
export { FlashcardsModal, openFlashcardsDialog } from "./flashcardsModal";
export { drawSentence } from "./glossaryText";
export { GlossaryPanel } from "./glossaryPanel";
export { GlossaryModel } from "./glossaryModel";
export { indexFor } from "./glossaryIndex";
export { NO_DEFINITION_TEXT, entryText, isAlias, type GlossaryEntry, type ImportedFrom } from "./glossary";
export { bookOf, importedBooks, mergeEntries, type MentionedEntry } from "./importedTerms";
export { conceptsPath } from "./glossaryConcepts";
export { settingsFor } from "./glossarySettings";
export { cleanInline } from "./glossaryInline";
export { tryLine } from "./glossaryDefinition";
export { isSlow } from "./patternProbe";
export {
  BUILTINS,
  compilePatterns,
  compileSource,
  glossaryFromData,
  PATTERN_COUNT_MAX,
  type GlossarySettings,
  type PatternEntry,
} from "./glossaryPatterns";
