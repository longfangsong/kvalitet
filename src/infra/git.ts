import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { readFiles } from "./files/source-tree.ts";
import { runProcess } from "./process.ts";

const git = (root: string, ...args: string[]): Promise<string> =>
  runProcess("git", ["-c", "core.quotePath=false", ...args], { cwd: root, timeoutMs: 60_000 });

/** Files that belong to the codebase: tracked, or new and not ignored. */
export async function listFiles(root: string): Promise<string[]> {
  const output = await git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
  return [...new Set(output.split("\0").filter((path) => path !== ""))].sort();
}

/** The commit checked out, or `uncommitted` in a repository without one. */
export async function currentCommit(root: string): Promise<string> {
  return git(root, "rev-parse", "--verify", "HEAD").then((commit) => commit.trim(), () => "uncommitted");
}

/** Where the work here forked off `ref`, or off the main branch when none is given. */
export async function forkPoint(root: string, ref?: string): Promise<string> {
  const candidates = ref === undefined ? ["origin/HEAD", "main", "master"] : [ref];
  for (const candidate of candidates) {
    const base = await git(root, "merge-base", "HEAD", candidate).catch(() => undefined);
    if (base !== undefined) return base.trim();
  }
  throw new Error(`no common commit with ${candidates.join(", ")}`);
}

export type Difference = {
  /** Added or edited lines by present path; a file with only deletions has an empty set. */
  lines: Map<string, Set<number>>;
  added: string[];
  removed: string[];
  /** The path each surviving file had at the base. */
  formerPaths: Map<string, string>;
};

/** What differs between `base` and the files on disk, new files included. */
export async function differenceFrom(root: string, base: string): Promise<Difference> {
  const [status, patch, untracked] = await Promise.all([
    git(root, "diff", "--relative", "-M", "--name-status", "-z", base),
    git(root, "diff", "--relative", "-M", "-U0", "--no-color", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/", base),
    git(root, "ls-files", "-z", "--others", "--exclude-standard"),
  ]);

  const unknownToGit = untracked.split("\0").filter((path) => path !== "");
  const added = [...unknownToGit];
  const removed: string[] = [];
  const formerPaths = new Map<string, string>();
  const fields = status.split("\0");
  for (let index = 0; index < fields.length - 1; ) {
    const kind = fields[index++] ?? "";
    const path = fields[index++] ?? "";
    if (kind.startsWith("R") || kind.startsWith("C")) formerPaths.set(fields[index++] ?? "", path);
    else if (kind === "A") added.push(path);
    else if (kind === "D") removed.push(path);
    else formerPaths.set(path, path);
  }

  const lines = new Map<string, Set<number>>([...added, ...formerPaths.keys()].map((path) => [path, new Set()]));
  // The patch says nothing of files git does not know yet: every line of them is new.
  for (const { path, text } of readFiles(root, unknownToGit)) {
    lines.set(path, new Set(text.split("\n").map((_line, index) => index + 1)));
  }
  let current: Set<number> | undefined;
  for (const line of patch.split("\n")) {
    const file = /^\+\+\+ b\/(.*?)\t?$/.exec(line);
    if (file) current = lines.get(file[1] ?? "");
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!hunk) continue;
    const start = Number(hunk[1]);
    for (let offset = 0; offset < Number(hunk[2] ?? 1); offset += 1) current?.add(start + offset);
  }
  return { lines, added, removed, formerPaths };
}

export function textAt(root: string, commit: string, path: string): Promise<string> {
  return git(root, "show", `${commit}:./${path}`);
}

/** Exports the tree at `commit` into `directory`, without touching the working tree or index. */
export async function exportAt(root: string, commit: string, directory: string): Promise<void> {
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  const archive = `${directory}.tar`;
  try {
    await git(root, "archive", "--format=tar", "-o", path.resolve(archive), commit);
    await runProcess("tar", ["-xf", archive, "-C", directory], { timeoutMs: 60_000 });
  } finally {
    rmSync(archive, { force: true });
  }
}
