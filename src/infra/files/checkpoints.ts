import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Answers already paid for in this run, kept by what was asked, so that an interrupted run can go on. */
export class Checkpoints {
  readonly #directory: string;

  constructor(directory: string) {
    this.#directory = directory;
    mkdirSync(directory, { recursive: true });
  }

  find(question: readonly string[]): string | undefined {
    const file = this.#fileFor(question);
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  }

  keep(question: readonly string[], answer: string): void {
    const file = this.#fileFor(question);
    writeFileSync(`${file}.tmp`, answer);
    renameSync(`${file}.tmp`, file);
  }

  #fileFor(question: readonly string[]): string {
    return path.join(this.#directory, `${createHash("sha256").update(JSON.stringify(question)).digest("hex")}.txt`);
  }
}
