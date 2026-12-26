import path from "node:path";
import { runProcess } from "../process.ts";

const LIMIT_MS = 15 * 60_000;

/**
 * Indexes a Cargo workspace or package. This runs its build scripts and procedural macros,
 * so only ever point it at code that is trusted.
 */
export async function indexRust(projectDir: string, output: string): Promise<void> {
  await runProcess("rust-analyzer", ["scip", ".", "--output", path.resolve(output)], { cwd: projectDir, timeoutMs: LIMIT_MS });
}
