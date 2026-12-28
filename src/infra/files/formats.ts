import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Label } from "../../domain/evaluation.ts";
import type { Exemption } from "../../domain/exemption.ts";
import type { Report } from "../../domain/report.ts";

const Package = z.object({ registry: z.enum(["crates.io", "npm"]), name: z.string() });

const Votes = z.object({ for: z.number(), of: z.number() });

const Confirmation = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("program") }),
  z.object({ kind: z.literal("single") }),
  z.object({ kind: z.literal("nominate-vote"), votes: Votes }),
]);

const Finding = z.object({
  rule: z.string(),
  location: z.string(),
  target: z.string().optional(),
  lines: z.array(z.number()),
  problem: z.string(),
  cost: z.string(),
  fix: z.string(),
  package: Package.optional(),
  confirmation: Confirmation,
  fingerprint: z.string(),
});

const ReportFile = z.object({
  version: z.literal(1),
  kind: z.enum(["full", "change"]),
  commit: z.string(),
  base: z.string().optional(),
  model: z.string(),
  finishedAt: z.string(),
  findings: z.array(Finding.extend({ status: z.enum(["new", "still"]) })),
  gone: z.array(z.object({ finding: Finding, because: z.enum(["code-changed", "judgement-changed"]) })),
  unchecked: z.array(Finding),
  rootCauses: z.array(z.object({ summary: z.string(), findings: z.array(z.string()) })),
  exempted: z.number(),
  gaps: z.array(
    z.object({
      rule: z.string().optional(),
      scope: z.string(),
      reason: z.string(),
      mayRetry: z.boolean().optional(),
    }),
  ),
  notices: z.array(z.string()),
});

const ExemptionsFile = z.array(
  z.strictObject({
    rule: z.string(),
    location: z.string(),
    target: z.string().optional(),
    reason: z.string().min(1),
    fingerprint: z.string(),
  }),
);

const LabelsFile = z.array(
  z.object({
    rule: z.string(),
    location: z.string(),
    target: z.string().optional(),
    fingerprint: z.string(),
    commit: z.string(),
    agreed: z.boolean(),
    reason: z.string().optional(),
  }),
);

export function readLabels(file: string): Label[] {
  return read(file, LabelsFile) ?? [];
}

export function writeLabels(file: string, labels: readonly Label[]): void {
  write(file, labels);
}

export function readExemptions(file: string): Exemption[] {
  return read(file, ExemptionsFile) ?? [];
}

export function writeExemptions(file: string, exemptions: readonly Exemption[]): void {
  write(file, exemptions);
}

export function readReport(file: string): Report | undefined {
  return read(file, ReportFile) as Report | undefined;
}

export function writeReport(file: string, report: Report): void {
  write(file, report);
}

/** Undefined when there is no such file; a file that makes no sense is an error, never silently nothing. */
export function read<T>(file: string, schema: z.ZodType<T>): T | undefined {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  try {
    return schema.parse(JSON.parse(text));
  } catch (error) {
    throw new Error(`${file}: ${error instanceof z.ZodError ? z.prettifyError(error) : (error as Error).message}`);
  }
}

export function write(file: string, content: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(content, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}
