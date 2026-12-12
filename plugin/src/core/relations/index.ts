// The one public entry of the relations core (SPEC 6n). Everything outside this folder imports from here.

export * from "./relationTypes";
export * from "./relationPatterns";
export { normKey, resolverOf, resolveName, resolveForms, nameVariants, type Resolve } from "./relationResolve";
export { parseMember, type ParsedMember } from "./relationMembers";
export { extractRelations } from "./relationExtract";
export { RelationGraph, type TermRelations, type UndefinedMember } from "./relationGraph";
export { termCard, CARD_SECTIONS, type TermCard, type CardSource } from "./termCard";
export { termAtColumn, followTerm } from "./cursorTerm";
