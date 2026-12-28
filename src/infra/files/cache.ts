import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Finding } from "../../domain/finding.ts";

/** Final results of a (Rule, target) pair, keyed by everything they depend on. */
export class ResultCache {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
    mkdirSync(directory, { recursive: true });
  }

  get(key: string): Finding[] | undefined {
    const file = path.join(this.#directory, `${key}.json`);
    let text: string;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
    return JSON.parse(text) as Finding[];
  }

  set(key: string, findings: readonly Finding[]): void {
    const file = path.join(this.#directory, `${key}.json`);
    writeFileSync(`${file}.tmp`, `${JSON.stringify(findings, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
  }
}
