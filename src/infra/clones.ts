import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { z } from "zod";
import type { Clone } from "../domain/codebase.ts";
import { runProcess } from "./process.ts";

const detector = createRequire(import.meta.url).resolve("jscpd/run-jscpd.js");

const Side = z.object({ name: z.string(), start: z.number(), end: z.number() });
const Output = z.object({ duplicates: z.array(z.object({ firstFile: Side, secondFile: Side })) });

/** Finds code that is copied, or that has the same structure under other names. */
export async function findClones(root: string, outputDir: string): Promise<Clone[]> {
  mkdirSync(outputDir, { recursive: true });
  const args = [".", "--reporters", "json", "--output", path.resolve(outputDir), "--min-tokens", "50", "--similarity=0.8"];
  await runProcess(process.execPath, [detector, ...args, "--format", "rust,typescript,tsx"], {
    cwd: root,
    timeoutMs: 5 * 60_000,
  });
  const { duplicates } = Output.parse(JSON.parse(readFileSync(path.join(outputDir, "jscpd-report.json"), "utf8")));
  return duplicates.map(({ firstFile, secondFile }) => ({ first: rangeOf(firstFile), second: rangeOf(secondFile) }));
}

function rangeOf({ name, start, end }: z.infer<typeof Side>): Clone["first"] {
  return { file: path.normalize(name), startLine: start, endLine: end };
}
