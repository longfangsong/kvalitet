import type { Location } from "./codebase.ts";

export type AllowedLayer = { layer: string; only?: "types" | undefined };

export type Layer = {
  /** Directory prefixes. */
  paths: string[];
  mayUse: AllowedLayer[];
  /** Whether it may use third-party packages. */
  externalPackages: boolean;
};

export type LayerException = { from: string; to: string; reason: string };

/** The machine-readable version of what the documents say about layers. The documents stay the authority. */
export type LayerMap = {
  /** Only a map a person has reviewed is acted on. */
  reviewed: boolean;
  /** The documents it was drafted from, each with the digest it had then. */
  documents: Record<string, string>;
  layers: Record<string, Layer>;
  exceptions: LayerException[];
};

export function layerOf(map: LayerMap, location: Location): string | undefined {
  let found: { name: string; length: number } | undefined;
  for (const [name, layer] of Object.entries(map.layers)) {
    for (const path of layer.paths) {
      if (isUnder(location, path) && path.length > (found?.length ?? -1)) found = { name, length: path.length };
    }
  }
  return found?.name;
}

export function isExcepted(map: LayerMap, file: string, to: string): boolean {
  return map.exceptions.some((exception) => exception.to === to && isUnder(file, exception.from));
}

function isUnder(location: Location, path: string): boolean {
  const prefix = path.replace(/\/$/, "");
  return location === prefix || location.startsWith(`${prefix}/`) || location.startsWith(`${prefix}#`);
}

/** What is wrong with a map as such, in words its author can act on. */
export function layerMapProblems(map: LayerMap): string[] {
  const names = new Set(Object.keys(map.layers));
  const problems: string[] = [];
  for (const [name, layer] of Object.entries(map.layers)) {
    if (layer.paths.length === 0) problems.push(`layer ${name} has no path`);
    for (const { layer: used } of layer.mayUse) {
      if (!names.has(used)) problems.push(`layer ${name} may use ${used}, which is not a layer`);
    }
  }
  for (const { from, to } of map.exceptions) {
    if (!names.has(to) && to !== EXTERNAL) problems.push(`the exception for ${from} names ${to}, which is not a layer`);
  }
  return problems;
}

/** Stands for third-party packages where a layer name is expected. */
export const EXTERNAL = "external";
