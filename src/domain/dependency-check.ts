import { fileOf, isTestPath, type Codebase, type CodeSymbol, type Location, type Reference } from "./codebase.ts";
import { mergeCandidates, type Candidate } from "./finding.ts";
import { EXTERNAL, isExcepted, layerOf, type LayerMap } from "./layer-map.ts";

/** Below either of these, wrong dependencies are the code's fault; at both, the document may be the one that is wrong. */
const MISMATCH_FILES = 5;
const MISMATCH_SHARE = 0.3;

type Breach = { file: string; line: number; from: string; to: string; what: string; typesOnly: boolean };

/** Every use of a layer or package that the map forbids: one candidate per file and layer used. */
export function forbiddenDependencies(codebase: Codebase, map: LayerMap): Candidate[] {
  return mergeCandidates(breachesIn(codebase, map).map(toCandidate));
}

/** Replaces the breaches of a rule that a layer breaks all over with one candidate about the document. */
export function foldMismatches(codebase: Codebase, map: LayerMap, breaches: readonly Candidate[]): Candidate[] {
  const filesIn = new Map<string, number>();
  for (const file of codebase.files) {
    const layer = file.test ? undefined : layerOf(map, file.path);
    if (layer !== undefined) filesIn.set(layer, (filesIn.get(layer) ?? 0) + 1);
  }

  const byRule = Map.groupBy(breaches, (breach) => `${layerOf(map, breach.location)} -> ${breach.target}`);
  return [...byRule].flatMap(([broken, group]) => {
    const layer = layerOf(map, group[0]?.location ?? "") ?? "";
    const isWidespread = group.length >= MISMATCH_FILES && group.length >= MISMATCH_SHARE * (filesIn.get(layer) ?? 0);
    if (!isWidespread) return group;
    return [
      {
        rule: "docs/mismatch" as const,
        location: `${map.layers[layer]?.paths[0]?.replace(/\/$/, "")}/`,
        target: group[0]?.target,
        lines: [],
        problem: `${layer} 层有 ${group.length} 个文件违反同一条依赖规则（${broken}）：${group.map(({ location }) => location).join("、")}`,
        cost: "文档与代码不一致，读者和 agent 都不知道该信哪边，新代码会继续偏离。",
        fix: "由人决定：或者修正代码，或者修改文档中的规则并重新起草 Layer map。不得为消除 Finding 自行放宽文档。",
      },
    ];
  });
}

function breachesIn(codebase: Codebase, map: LayerMap): Breach[] {
  const symbols = new Map<Location, CodeSymbol>(codebase.symbols.map((symbol) => [symbol.location, symbol]));
  const typescript = new Set(codebase.files.filter((file) => file.language === "typescript").map((file) => file.path));

  const betweenLayers = codebase.references.flatMap((reference): Breach[] => {
    const { file, line, target, test } = reference;
    // In TypeScript the import is the dependency; later uses of the name add nothing.
    if (test || isTestPath(file) || (typescript.has(file) && reference.imported === undefined)) return [];
    const from = layerOf(map, file);
    const to = layerOf(map, target);
    if (from === undefined || to === undefined || from === to || isExcepted(map, file, to)) return [];

    const allowed = map.layers[from]?.mayUse.find(({ layer }) => layer === to);
    const typesOnly = allowed?.only === "types";
    if (allowed !== undefined && !(typesOnly && usesMoreThanTypes(reference, symbols.get(target)))) return [];
    return [{ file, line, from, to, what: target, typesOnly }];
  });

  const onPackages = codebase.packageImports.flatMap((used): Breach[] => {
    const from = isTestPath(used.file) ? undefined : layerOf(map, used.file);
    if (from === undefined || map.layers[from]?.externalPackages !== false || isExcepted(map, used.file, EXTERNAL)) return [];
    return [{ file: used.file, line: used.line, from, to: EXTERNAL, what: used.package, typesOnly: false }];
  });

  return [...betweenLayers, ...onPackages];
}

function usesMoreThanTypes(reference: Reference, target: CodeSymbol | undefined): boolean {
  if (reference.imported !== undefined) return reference.imported === "value";
  return target?.kind === "function" || target?.kind === "method" || target?.kind === "constant";
}

function toCandidate({ file, line, from, to, what, typesOnly }: Breach): Candidate {
  const used = to === EXTERNAL ? `外部包 ${what}` : `${to} 层的 ${what.includes("#") ? what : fileOf(what)}`;
  return {
    rule: "layer/forbidden-dependency",
    location: file,
    target: to,
    lines: [line],
    problem: typesOnly ? `${from} 层只能使用 ${to} 层的类型，这里却使用了 ${used}` : `${from} 层不能使用${used}`,
    cost: `${from} 层因此依赖了它不该知道的东西，两层无法再各自变化、单独测试。`,
    fix: typesOnly
      ? `把需要 ${to} 层规则的部分移到允许调用它的层；若只需要类型，就只引入类型。`
      : `把这段依赖移到允许使用它的层，再把结果作为普通值传进来。`,
  };
}
