import type { Change } from "../domain/change.ts";
import { differenceFrom, forkPoint, textAt } from "../infra/git.ts";

/** What changed since `ref`, or since the fork point off the main branch when none is given. */
export async function readChange(root: string, ref?: string): Promise<Change> {
  const base = await forkPoint(root, ref);
  const { lines, added, removed, formerPaths } = await differenceFrom(root, base);
  const before = await Promise.all(
    [...formerPaths].map(async ([present, former]) => [present, await textAt(root, base, former)] as const),
  );
  const moved = new Set([...formerPaths].flatMap(([present, former]) => (present === former ? [] : [present])));
  return { base, lines, added, removed, moved, before: new Map(before) };
}
