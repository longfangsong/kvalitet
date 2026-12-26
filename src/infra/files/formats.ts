import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Label } from "../../domain/evaluation.ts";
import type { Exemption } from "../../domain/exemption.ts";
import type { LayerMap } from "../../domain/layer-map.ts";
import type { Report } from "../../domain/report.ts";
import { type RuleId, RULE_IDS } from "../../domain/rule.ts";

/** The files a host keeps for kvalitet. Where they live is up to the host. */

const Rule = z.enum(RULE_IDS as [RuleId, ...RuleId[]]);
const Place = { rule: Rule, location: z.string(), target: z.string().optional() };

const Finding = z.object({
  ...Place,
  lines: z.array(z.number()),
  problem: z.string(),
  cost: z.string(),
  fix: z.string(),
  package: z.object({ registry: z.enum(["crates.io", "npm"]), name: z.string() }).optional(),
  votes: z.object({ for: z.number(), of: z.number() }).optional(),
  fingerprint: z.string(),
});

const ReportFile = z.object({
  version: z.literal(1),
  kind: z.enum(["inventory", "change-review"]),
  commit: z.string(),
  base: z.string().optional(),
  model: z.string(),
  finishedAt: z.string(),
  findings: z.array(Finding.extend({ status: z.enum(["new", "persisting"]) })),
  gone: z.array(z.object({ finding: Finding, because: z.enum(["code-changed", "judgement-changed"]) })),
  unchecked: z.array(Finding),
  rootCauses: z.array(z.object({ summary: z.string(), findings: z.array(z.string()) })),
  exempted: z.number(),
  gaps: z.array(
    z.object({
      topic: z.enum(["layer", "layout", "naming", "reinvention", "depth", "concepts", "docs"]).optional(),
      scope: z.string(),
      reason: z.string(),
      mayRetry: z.boolean().optional(),
    }),
  ),
  notices: z.array(z.string()),
});

const ExemptionsFile = z.array(z.strictObject({ ...Place, reason: z.string().min(1), fingerprint: z.string() }));

const LabelsFile = z.array(
  z.object({
    ...Place,
    fingerprint: z.string(),
    commit: z.string(),
    agreed: z.boolean(),
    reason: z.string().optional(),
  }),
);

/** `path` may be one path or several; a layer that may be used freely is written as just its name. */
export const LayerMapFile = z.object({
  reviewed: z.boolean().default(false),
  documents: z.record(z.string(), z.string()).default({}),
  layers: z.record(
    z.string(),
    z.object({
      path: z.union([z.string(), z.array(z.string())]),
      mayUse: z.array(z.union([z.string(), z.object({ layer: z.string(), only: z.literal("types").optional() })])),
      externalPackages: z.boolean().default(true),
    }),
  ),
  exceptions: z.array(z.object({ from: z.string(), to: z.string(), reason: z.string() })).default([]),
});

export function toLayerMap(file: z.infer<typeof LayerMapFile>): LayerMap {
  const layers = Object.entries(file.layers).map(([name, { path: paths, mayUse, externalPackages }]) => [
    name,
    {
      paths: [paths].flat(),
      mayUse: mayUse.map((used) => (typeof used === "string" ? { layer: used } : used)),
      externalPackages,
    },
  ]);
  return { ...file, layers: Object.fromEntries(layers) };
}

export function readLayerMap(file: string): LayerMap | undefined {
  const content = read(file, LayerMapFile);
  return content && toLayerMap(content);
}

export function writeLayerMap(file: string, map: LayerMap): void {
  const layers = Object.entries(map.layers).map(([name, { paths, mayUse, externalPackages }]) => [
    name,
    {
      path: paths.length === 1 ? paths[0] : paths,
      mayUse: mayUse.map((used) => (used.only === undefined ? used.layer : used)),
      externalPackages,
    },
  ]);
  write(file, { ...map, layers: Object.fromEntries(layers) });
}

export function readExemptions(file: string): Exemption[] {
  return read(file, ExemptionsFile) ?? [];
}

export function readReport(file: string): Report | undefined {
  return read(file, ReportFile);
}

export function writeReport(file: string, report: Report): void {
  write(file, report);
}

export function readLabels(file: string): Label[] {
  return read(file, LabelsFile) ?? [];
}

export function writeLabels(file: string, labels: readonly Label[]): void {
  write(file, labels);
}

/** Undefined when there is no such file; a file that makes no sense is an error, never silently nothing. */
function read<T>(file: string, schema: z.ZodType<T>): T | undefined {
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

function write(file: string, content: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(content, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}
