import { z } from "zod";
import type { Candidate } from "../../domain/finding.ts";
import { NOMINATIONS } from "../../domain/voting.ts";
import type { ReviewUnit } from "../../domain/review-unit.ts";
import { RULE_IDS, reviewedRules, type RuleId } from "../../domain/rule.ts";
import type { Evidence } from "./evidence.ts";
import type { Reviewer } from "./reviewer.ts";

const Answer = z.object({
  candidates: z.array(
    z.object({
      rule: z.string(),
      location: z.string(),
      lines: z.array(z.number()).catch([]),
      problem: z.string(),
      cost: z.string(),
      fix: z.string(),
      package: z.object({ registry: z.enum(["crates.io", "npm"]), name: z.string() }).nullish().catch(undefined),
    }),
  ),
});

export type Nominations = { candidates: Candidate[]; failure?: string };

/** Has a unit reviewed several times, each unaware of the others, and collects whatever any of them suspects. */
export async function nominate(
  reviewer: Reviewer,
  evidence: Evidence,
  unit: ReviewUnit,
  isOfChange: boolean,
): Promise<Nominations> {
  const question = questionAbout(evidence, unit, isOfChange);
  const turns = await Promise.allSettled(
    Array.from({ length: NOMINATIONS }, (_, turn) => reviewer.ask(question, `nomination ${turn}`, Answer)),
  );
  const candidates = turns.flatMap((turn) =>
    turn.status === "fulfilled" ? turn.value.candidates.flatMap((raw) => toCandidate(raw, unit)) : [],
  );
  const failed = turns.filter((turn) => turn.status === "rejected");
  if (failed.length === 0) return { candidates };
  return {
    candidates,
    failure: `${NOMINATIONS} 次提名有 ${failed.length} 次失败：${(failed[0]?.reason as Error).message}`,
  };
}

/** A candidate for a rule or place that was not on offer is no candidate. */
function toCandidate(raw: z.infer<typeof Answer>["candidates"][number], unit: ReviewUnit): Candidate[] {
  const rule = RULE_IDS.find((id): id is RuleId => id === raw.rule);
  const isPlace = unit.places.includes(raw.location) || unit.inside?.includes(raw.location) === true;
  const isOffered = isPlace && reviewedRules(unit.topic).some(({ id }) => id === rule);
  if (rule === undefined || !isOffered) return [];
  const { location, lines, problem, cost, fix } = raw;
  const recommended = rule === "reinvention/new-dependency" ? (raw.package ?? undefined) : undefined;
  return [{ rule, location, lines, problem, cost, fix, ...(recommended === undefined ? {} : { package: recommended }) }];
}

function questionAbout(evidence: Evidence, unit: ReviewUnit, isOfChange: boolean): string {
  const rules = reviewedRules(unit.topic);
  return [
    evidence.background(unit.topic),
    unit.scope === "directory-names"
      ? `## 目录\n只评估目录的名字。\n${evidence.tree()}`
      : evidence.about(unit.topic, unit.location),
    `## 规则\n${rules.map(({ id, meaning }) => `- \`${id}\`：${meaning}`).join("\n")}`,
    [
      "## 任务",
      `对照上面的规则${unit.places.length > 1 ? "，逐个检查下列位置" : "检查下列位置"}，只提出很可能有问题、值得改的地方。没有就给空数组，这很正常。`,
      ...(isOfChange ? ["只提出本次变更引入或加重的问题；变更之前就有的不要提。"] : []),
      // Every level of the tree is reviewed, so without this one problem is reported at each of them.
      "每个问题只提一次，放在问题本身所在的最小位置：符号自己的问题指向那个符号，不指向它的文件、目录或使用者；文件自己的问题指向那个文件，不指向目录或入口文件；只有目录这一级自己的问题才指向目录。",
      unit.inside === undefined
        ? "问题出在下列位置之外时不要提，那里另有人评估。"
        : "目录里的文件和符号另有人评估，不必专门去查。但如果你要提的问题其实出在其中某个文件或符号上，location 必须写它：文件写 `路径`，符号写 `路径#名字`（方法是 `路径#类型.方法`），不要写目录。",
      ...(unit.topic === "layer" ? ["层与层之间的依赖方向已由程序检查，不要再提；只看代码本身该属于哪一层。"] : []),
      "修复方向不得引入另一类问题（分层、命名、造轮子、浅 Module、概念过多）。",
      `location 只能从这里选，原样照抄${unit.inside === undefined ? "" : "（上面说的文件和符号除外）"}：\n${unit.places.map((place) => `- ${place}`).join("\n")}`,
      '输出：{"candidates":[{"rule":"规则编号","location":"位置","lines":[行号],"problem":"哪里违反了规则","cost":"不修的代价","fix":"修复方向","package":{"registry":"crates.io 或 npm","name":"包名"}}]}',
      "package 只在 reinvention/new-dependency 时给出。",
    ].join("\n"),
  ].join("\n\n");
}
