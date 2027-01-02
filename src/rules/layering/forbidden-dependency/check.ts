import { z } from "zod";
import { fileOf, isEntryFile, parentOf, type Codebase } from "../../../domain/codebase.ts";
import { identityOf } from "../../../domain/finding.ts";
import { defineRule } from "../../define.ts";
import { allFiles } from "../../targets.ts";
import type { InputRef, ProgramCheck, Target } from "../../types.ts";
import { defaultLayers, Layer, layerOf } from "../layers.ts";

const Options = z
  .strictObject({ layers: z.array(Layer).min(1, "options.layers 是空的").optional() })
  .superRefine(({ layers = [] }, issues) => {
    const names = layers.map(({ name }) => name);
    for (const name of new Set(names.filter((name, index) => names.indexOf(name) !== index))) {
      issues.addIssue({ code: "custom", message: `层 ${name} 声明了多次` });
    }
    for (const { name, mayUse } of layers) {
      for (const used of mayUse.filter((candidate) => !names.includes(candidate))) {
        issues.addIssue({ code: "custom", message: `层 ${name} 的 mayUse 里有未声明的层 ${used}` });
      }
    }
  });

type Options = z.infer<typeof Options>;

const WIDESPREAD_FILES = 3;
const WIDESPREAD_SHARE = 0.5;

const check: ProgramCheck<Options> = {
  kind: "program",
  options: Options,
  targets: (codebase: Codebase): Target[] => allFiles(codebase),
  inputs: (target: Target): InputRef[] => [{ kind: "dependencies", path: target.location }, { kind: "tree" }],
  program: ({ location: file }, { codebase, options }) => {
    const layers = options.layers ?? defaultLayers(codebase);
    const from = layerOf(file, layers);
    if (from === undefined) return [];
    const linesByUsed = new Map<string, Set<number>>();
    for (const reference of codebase.references) {
      if (reference.file !== file || reference.test) continue;
      const used = fileOf(reference.target);
      const to = layerOf(used, layers);
      if (to === undefined || to === from || from.mayUse.includes(to.name)) continue;
      linesByUsed.set(used, (linesByUsed.get(used) ?? new Set()).add(reference.line));
    }
    return [...linesByUsed].sort().map(([used, lines]) => {
      const to = layerOf(used, layers)?.name ?? "";
      return {
        location: file,
        target: used,
        lines: [...lines].sort((a, b) => a - b),
        problem: `${from.name} 层使用了 ${to} 层的 ${used}`,
        cost: `${from.name} 会随 ${to} 的改动而改动，也不能脱离它单独理解和测试。`,
        fix: `把用到的部分移到 ${from.name} 可以依赖的层，或由允许依赖 ${to} 的一层取得结果后传入。${options.layers === undefined ? "这是默认的分层；本仓库允许这种依赖时，在 options.layers 里声明。" : ""}`,
      };
    });
  },
  overview: (findings, { codebase, options }) => {
    const layers = options.layers ?? defaultLayers(codebase);
    if (layers.length === 0) {
      const reason = "没有在 options.layers 里声明各层，也没有找到与 application/ 或 infra/ 并列的 domain/";
      return { rootCauses: [], gaps: [{ rule: rule.meta.id, scope: "./", reason }] };
    }
    const files = allFiles(codebase).map(({ location }) => location);
    const byRule = Map.groupBy(
      findings,
      ({ location, target = "" }) => `${layerOf(location, layers)?.name} 层使用 ${layerOf(target, layers)?.name} 层`,
    );
    const rootCauses = [...byRule].flatMap(([dependency, group]) => {
      const layer = layerOf(group[0]?.location ?? "", layers);
      const violating = new Set(group.map(({ location }) => location)).size;
      const all = files.filter((file) => layerOf(file, layers) === layer).length;
      if (violating < WIDESPREAD_FILES || violating / all < WIDESPREAD_SHARE) return [];
      const summary = `${dependency}：${all} 个文件中有 ${violating} 个违反，声明与代码很可能不一致，先决定改哪边`;
      return [{ summary, findings: group.map(identityOf) }];
    });
    // By default an entry file beside the layers sits on top of them and may use everything.
    const roots = new Set(options.layers === undefined ? layers.flatMap(({ paths }) => paths.map(parentOf)) : []);
    const outside = files.filter(
      (file) => layerOf(file, layers) === undefined && !(isEntryFile(file) && roots.has(parentOf(file))),
    );
    return {
      rootCauses,
      gaps: outside.length === 0 ? [] : [{ rule: rule.meta.id, scope: outside.join("、"), reason: "不属于任何已声明的层" }],
    };
  },
};

const rule = defineRule("layering", check, import.meta.url);
export default rule;
