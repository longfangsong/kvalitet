import {
  allSignatures,
  backgroundDocuments,
  codeOf,
  documentsBlock,
  fileClones,
  fileEvidence,
  numbered,
  symbolEvidence,
  usesOf,
} from "../application/evidence.ts";
import { fileOf, isDirectory, parentOf, type Location } from "../domain/codebase.ts";
import type { CheckContext, Target } from "./types.ts";

/** What the place looked like before the change, when this is a change-scoped run. */
export function beforeChange(ctx: CheckContext, location: Location): string {
  const change = ctx.change;
  if (change === undefined) return "";
  if (isDirectory(location)) {
    const isChild = (path: string): boolean => parentOf(path) === location || path.startsWith(location) || location === "./";
    const added = change.added.filter(isChild);
    const removed = change.removed.filter(isChild);
    return `## 本次变更\n新增：${added.join("、") || "无"}\n删除：${removed.join("、") || "无"}`;
  }
  const file = fileOf(location);
  const earlier = change.before.get(file);
  const changed = [...(change.lines.get(file) ?? [])];
  return [
    "## 本次变更",
    `改动的行：${changed.join(", ") || "只有删除"}`,
    earlier === undefined ? "这是新文件。" : `变更前的 ${file}：\n${numbered(earlier, 1)}`,
  ].join("\n\n");
}

/**
 * One question, from what most questions share to what only this one has: the documents, `shared`, then the place, and the Rule last.
 * A model server reads again only what follows the first difference, so the order decides how much that is.
 */
export function withChange(
  ctx: CheckContext,
  location: Location,
  parts: readonly string[],
  shared: readonly string[] = [],
): string {
  return [
    backgroundDocuments(ctx.codebase),
    ...shared,
    ...parts,
    ...(ctx.change === undefined ? [] : [beforeChange(ctx, location)]),
    `## 规则\n\`${ctx.rule.id}\`：${ctx.rule.meaning}`,
  ].join("\n\n");
}

/** The whole file when its symbols are asked about together, otherwise one symbol and its uses. */
export function symbolsPrompt({ location, symbols }: Target, ctx: CheckContext): string {
  return withChange(
    ctx,
    location,
    symbols === undefined
      ? [codeOf(ctx.codebase, location), usesOf(ctx.codebase, location)]
      : [fileEvidence(ctx.codebase, location, { uses: true })],
  );
}

/** Code that something else may already provide, with the dependencies and, if asked for, what else this repository has. */
export function replaceablePrompt(
  { location, symbols }: Target,
  ctx: CheckContext,
  { elsewhere = false }: { elsewhere?: boolean } = {},
): string {
  const code =
    symbols === undefined
      ? [symbolEvidence(ctx.codebase, location, { clones: elsewhere })]
      : [fileEvidence(ctx.codebase, location, { uses: true }), ...(elsewhere ? [fileClones(ctx.codebase, location)] : [])];
  // The signatures are long and the same for every file.
  const shared = elsewhere ? [allSignatures(ctx.codebase)] : [];
  return withChange(ctx, location, [...code, documentsBlock(ctx.codebase.manifests, "依赖清单")], shared);
}
