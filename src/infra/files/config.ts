import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ConfirmationSpec } from "../../domain/confirmation.ts";
import type { RuleId } from "../../domain/rule.ts";

const NominateVote = z.strictObject({
  kind: z.literal("nominate-vote"),
  nominations: z.number().int().positive(),
  votes: z.number().int().positive(),
  needed: z.number().int().positive(),
});

const Single = z.strictObject({ kind: z.literal("single") });

export const ConfirmationFile = z.discriminatedUnion("kind", [Single, NominateVote]);

export const RuleConfigFile = z.strictObject({
  enabled: z.boolean().default(true),
  model: z.string().optional(),
  confirmation: ConfirmationFile.optional(),
  options: z.unknown().optional(),
});

export const ConfigFile = z.strictObject({
  model: z.string().optional(),
  thinking: z.string().optional(),
  concurrency: z.number().int().positive().optional(),
  rules: z.record(z.string(), RuleConfigFile).default({}),
});

export type RuleConfig = {
  enabled: boolean;
  model?: string | undefined;
  confirmation?: ConfirmationSpec | undefined;
  options?: unknown;
};

export type Config = {
  model?: string | undefined;
  thinking?: string | undefined;
  concurrency?: number | undefined;
  rules: Record<RuleId, RuleConfig>;
};

export function readConfig(file: string): Config | undefined {
  return read(file, ConfigFile) as Config | undefined;
}

export function writeConfig(file: string, config: Config): void {
  write(file, config);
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
