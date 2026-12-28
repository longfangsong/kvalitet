import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const SAMPLES = ["shop-typescript", "shop-rust"] as const;

/** A fresh copy of a sample as a git repository of its own. The list of planted problems is left out. */
export function copySample(name: (typeof SAMPLES)[number]): string {
  const root = mkdtempSync(path.join(tmpdir(), `kvalitet-${name}-`));
  cpSync(path.join(import.meta.dirname, "samples", name), root, {
    recursive: true,
    filter: (source) => !source.endsWith("planted.json") && !source.includes(`${path.sep}target`),
  });
  git(root, "init", "-q", "-b", "main");
  commitAll(root, "sample");
  return root;
}

/** At a fixed time, so that every copy of a sample has the same commit and its reports can be compared. */
export function commitAll(root: string, message: string): void {
  git(root, "add", "-A");
  const author = ["-c", "user.name=sample", "-c", "user.email=sample@example.invalid"];
  const time = "2026-01-01T00:00:00Z";
  execFileSync("git", [...author, "commit", "-q", "-m", message], {
    cwd: root,
    env: { ...process.env, GIT_AUTHOR_DATE: time, GIT_COMMITTER_DATE: time },
  });
}

export function git(root: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" });
}

export function discard(directory: string): void {
  rmSync(directory, { recursive: true, force: true });
}
