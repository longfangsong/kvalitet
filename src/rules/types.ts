import type { ZodType } from "zod";
import type { Codebase, Document, Location } from "../domain/codebase.ts";
import type { Change } from "../domain/change.ts";
import type { ConfirmationSpec } from "../domain/confirmation.ts";
import type { Candidate } from "../domain/finding.ts";
import type { Finding } from "../domain/finding.ts";
import type { Gap, RootCause } from "../domain/report.ts";
import type { RuleMeta } from "../domain/rule.ts";

/** A place a Check examines. */
export type Target = {
  location: Location;
  lines?: number[] | undefined;
  /**
   * The symbols in this file to judge, when they are asked about together. Findings are about one of them,
   * and each is voted on as a Target of its own, so `prompt` must also answer for a single symbol.
   */
  symbols?: Location[] | undefined;
};

/** A piece of input whose fingerprint is part of the cache key. */
export type InputRef =
  | { kind: "file"; path: string }
  | { kind: "document"; path: string }
  | { kind: "symbol"; location: Location }
  /** Every use of the location or of anything inside it, with the text of the using line. */
  | { kind: "references"; location: Location }
  /** What the code in one file uses. */
  | { kind: "dependencies"; path: string }
  /** The paths of all production files. */
  | { kind: "tree" }
  /** Signatures of production symbols, of the whole codebase unless limited. An inferred one can change with other files. */
  | { kind: "signatures"; within?: Location | undefined }
  | { kind: "clones" }
  | { kind: "glossaries" }
  | { kind: "manifests" };

/** A Candidate before the engine stamps it with the Rule's identifier. */
export type CheckCandidate = Omit<Candidate, "rule">;

export type CheckContext<Options = unknown> = {
  codebase: Codebase;
  /** Repository documents: conventions, ADRs, glossaries and manifests. */
  documents: Document[];
  rule: RuleMeta;
  options: Options;
  /** Present in a change-scoped run. */
  change?: Change | undefined;
  /** A read-only export of the base commit's tree, present in a change-scoped run. */
  baseDir?: string | undefined;
};

type BaseCheck<Options> = {
  /** Validates and fills defaults for the Rule's per-repository options. */
  options?: ZodType<Options> | undefined;
  /** What this Rule examines. */
  targets(codebase: Codebase): Target[];
  /** Which inputs the result depends on, for cache invalidation. */
  inputs(target: Target, codebase: Codebase): InputRef[];
};

export type ProgramCheck<Options = unknown> = BaseCheck<Options> & {
  kind: "program";
  program(target: Target, ctx: CheckContext<Options>): CheckCandidate[] | Promise<CheckCandidate[]>;
  /** What only shows when all of this Rule's findings are seen together. */
  overview?(findings: readonly Finding[], ctx: CheckContext<Options>): { rootCauses: RootCause[]; gaps: Gap[] };
};

/**
 * What a finding is about besides its location, when the location alone does not identify it:
 * another place it pairs with (the pair is one finding, whichever side it is seen from), or a concept.
 */
export type Subject = "other-place" | "concept";

export type LlmCheck<Options = unknown> = BaseCheck<Options> & {
  kind: "llm";
  /** The question shown to the model for one target. */
  prompt(target: Target, ctx: CheckContext<Options>): string;
  subject?: Subject | undefined;
  /** Default confirmation when the repository configuration does not choose one. */
  confirmation?: ConfirmationSpec | undefined;
};

export type Check<Options = unknown> = ProgramCheck<Options> | LlmCheck<Options>;

/** One Rule as the engine sees it: its metadata from `rule.md` and its Check implementation. */
export type RuleModule = {
  meta: RuleMeta;
  check: Check;
  /** Digest of `rule.md`, the Check implementation and the code that words the questions, for cache invalidation. */
  fingerprint: string;
};
