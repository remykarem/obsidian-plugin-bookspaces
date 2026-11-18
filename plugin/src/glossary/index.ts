// Public entry of the glossary feature: what code outside glossary/ may import.
export { GlossaryView } from "./glossaryView";
export { VIEW_TYPE_GLOSSARY, openGlossary } from "./glossaryOpen";
export { GlossaryPanel } from "./glossaryPanel";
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
