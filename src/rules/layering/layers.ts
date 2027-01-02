import { z } from "zod";
import { parentOf, type Codebase, type Location } from "../../domain/codebase.ts";
import { allFiles } from "../targets.ts";
import type { Target } from "../types.ts";

export const Layer = z.strictObject({
  name: z.string().min(1, "层的 name 不能为空"),
  /** Directories or files, relative to the root. The longest match decides. */
  paths: z.array(z.string().min(1)).min(1, "每一层至少要有一个路径"),
  mayUse: z.array(z.string()).default([]),
});

export type Layer = z.infer<typeof Layer>;

/** Domain-driven layers, for a repository that has them and declares nothing else. */
const DEFAULT_LAYERS = [
  { name: "domain", directories: ["domain"], mayUse: [] },
  { name: "infra", directories: ["infra", "infrastructure"], mayUse: ["domain"] },
  { name: "application", directories: ["application"], mayUse: ["domain", "infra"] },
];

/** The places where `domain/` sits beside another default layer. */
function layeredRoots(codebase: Codebase): { roots: Location[]; inRoot: (root: string, names: readonly string[]) => string[] } {
  const directories = new Set<string>();
  for (const { location } of allFiles(codebase)) {
    for (let path = parentOf(location); path !== "./"; path = parentOf(path)) directories.add(path);
  }
  const inRoot = (root: string, names: readonly string[]): string[] =>
    names.map((name) => `${root === "./" ? "" : root}${name}/`).filter((path) => directories.has(path));
  const roots = ["./", ...directories].filter((root) =>
    inRoot(root, ["domain"]).length > 0 && inRoot(root, ["application", "infra", "infrastructure"]).length > 0,
  );
  return { roots, inRoot };
}

/**
 * Leaves out what lies beside the layered part of a repository, such as another crate without layers of its own.
 * Where no default layers are found the documents may describe others, so nothing is left out.
 */
export function withinLayers(targets: readonly Target[], codebase: Codebase): Target[] {
  const { roots } = layeredRoots(codebase);
  if (roots.length === 0) return [...targets];
  return targets.filter(({ location }) => roots.some((root) => root === "./" || location.startsWith(root)));
}

/** The default layers where `domain/` sits beside another of them; one repository may hold several such places. */
export function defaultLayers(codebase: Codebase): Layer[] {
  const { roots, inRoot } = layeredRoots(codebase);
  if (roots.length === 0) return [];
  return DEFAULT_LAYERS.map(({ name, directories: names, mayUse }) => ({
    name,
    // Rust may keep the root of a module beside its directory.
    paths: roots.flatMap((root) => inRoot(root, names)).flatMap((path) => [path, path.replace(/\/$/, ".rs")]),
    mayUse,
  }));
}

export function layerOf(file: string, layers: readonly Layer[]): Layer | undefined {
  let best: { layer: Layer; length: number } | undefined;
  for (const layer of layers) {
    for (const declared of layer.paths) {
      const path = declared.replace(/^\.\//, "").replace(/\/$/, "");
      const isInside = file === path || file.startsWith(`${path}/`);
      if (isInside && path.length > (best?.length ?? -1)) best = { layer, length: path.length };
    }
  }
  return best?.layer;
}
