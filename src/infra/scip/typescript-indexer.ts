import { createRequire } from "node:module";
import path from "node:path";
import { runProcess } from "../process.ts";

const LIMIT_MS = 10 * 60_000;
const indexer = createRequire(import.meta.url).resolve("@sourcegraph/scip-typescript/dist/src/main.js");

/** Indexes the projects whose directories hold a `tsconfig.json`; their dependencies must be installed. */
export async function indexTypescript(root: string, projectDirs: readonly string[], output: string): Promise<void> {
  const args = ["index", "--cwd", root, "--output", path.resolve(output), "--no-progress-bar", ...projectDirs];
  await runProcess(process.execPath, [indexer, ...args], { cwd: root, timeoutMs: LIMIT_MS });
}
