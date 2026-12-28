/** kvalitet as a library. The host says where things are and keeps what comes back. */

export type { Codebase, CodeSymbol, Document, Location, Reference, SourceFile, SymbolKind } from "./domain/codebase.ts";
export { fileOf, isDirectory, linesOf, parentOf } from "./domain/codebase.ts";
export type { ConfirmationSpec } from "./domain/confirmation.ts";
export { DEFAULT_NOMINATE_VOTE } from "./domain/confirmation.ts";
export type { Exemption } from "./domain/exemption.ts";
export type { Candidate, ConfirmationInfo, Finding, Votes } from "./domain/finding.ts";
export { identityOf, mergeCandidates } from "./domain/finding.ts";
export type { Gap, Gone, Report, Reported, RootCause } from "./domain/report.ts";
export type { Category, RuleId, RuleMeta, Severity } from "./domain/rule.ts";
export { RULES, ruleById } from "./rules/registry.ts";
export type { Check, CheckCandidate, CheckContext, InputRef, LlmCheck, ProgramCheck, RuleModule, Target } from "./rules/types.ts";
