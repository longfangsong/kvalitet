import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { runProcess } from "./process.ts";
import { currentCommit, exportAt } from "./git.ts";

test("exports the tree at a commit without touching the working tree", async () => {
  const root = mkdtempSync(path.join(tmpdir(), "kvalitet-git-"));
  await runProcess("git", ["init", "-q"], { cwd: root, timeoutMs: 10_000 });
  writeFileSync(path.join(root, "a.txt"), "first\n");
  await runProcess("git", ["add", "a.txt"], { cwd: root, timeoutMs: 10_000 });
  await runProcess("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", "commit", "-qm", "first"], {
    cwd: root,
    timeoutMs: 10_000,
  });
  const commit = await currentCommit(root);
  writeFileSync(path.join(root, "a.txt"), "second\n");

  const out = mkdtempSync(path.join(tmpdir(), "kvalitet-base-"));
  await exportAt(root, commit, out);
  assert.equal(readFileSync(path.join(out, "a.txt"), "utf8"), "first\n");
  assert.equal(readFileSync(path.join(root, "a.txt"), "utf8"), "second\n");
});
