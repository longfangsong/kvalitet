import path from "node:path";
import type { Change } from "../domain/change.ts";
import type { Codebase } from "../domain/codebase.ts";
import { foldMismatches, forbiddenDependencies } from "../domain/dependency-check.ts";
import { isExempt, type Exemption } from "../domain/exemption.ts";
import { identityOf, type Candidate, type Finding } from "../domain/finding.ts";
import { digest, fingerprintOf } from "../domain/fingerprint.ts";
import { layerMapProblems, type LayerMap } from "../domain/layer-map.ts";
import { compareWithPrevious, openFindings, type Gap, type Report, type RootCause } from "../domain/report.ts";
import { reviewUnits } from "../domain/review-unit.ts";
import { ruleOf, type Topic } from "../domain/rule.ts";
import { Checkpoints } from "../infra/files/checkpoints.ts";
import { currentCommit, differenceFrom, forkPoint, textAt } from "../infra/git.ts";
import { readCodebase } from "./read-codebase.ts";
import { groupByRootCause } from "./review/group.ts";
import { review, type Judgement, type Progress } from "./review/index.ts";
import { Reviewer } from "./review/reviewer.ts";

export type EvaluationInput = {
  /** A git repository whose dependencies are installed and whose code is trusted: indexing Rust runs its build scripts. */
  root: string;
  /** For intermediate files. Keep it after an interruption to go on from there; empty it for an independent run. */
  workDir: string;
  layerMap?: LayerMap | undefined;
  exemptions?: Exemption[] | undefined;
  /** The report to compare with. */
  previous?: Report | undefined;
  /** As pi knows it. Without one, only the rules a program can judge are checked. */
  model?: string | undefined;
  thinking?: string | undefined;
  concurrency?: number | undefined;
  timeoutMs?: number | undefined;
  /** What the findings are written in. */
  language?: string | undefined;
  /** Topics not to look at, for example because they proved too inaccurate. */
  disabledTopics?: Topic[] | undefined;
  onProgress?: ((progress: Progress) => void) | undefined;
};

/** Takes stock of every problem in the codebase, compared with last time. */
export async function takeInventory(input: EvaluationInput): Promise<Report> {
  return evaluate(input, undefined);
}

/** Judges the work since it forked off `base` (by default off the main branch), uncommitted edits included. */
export async function reviewChange(input: EvaluationInput & { base?: string | undefined }): Promise<Report> {
  const base = await forkPoint(input.root, input.base);
  const { lines, added, removed, formerPaths } = await differenceFrom(input.root, base);
  const before = await Promise.all(
    [...formerPaths].map(async ([present, former]) => [present, await textAt(input.root, base, former)] as const),
  );
  return evaluate(input, { base, lines, added, removed, before: new Map(before) });
}

async function evaluate(input: EvaluationInput, change: Change | undefined): Promise<Report> {
  const commit = await currentCommit(input.root);
  const { codebase, gaps, notices } = await readCodebase(input.root, input.workDir);
  const map = usableMap(input.layerMap, codebase, gaps, notices);
  const fingerprint = (location: string): string | undefined => fingerprintOf(codebase, location);
  const isExempted = (candidate: Candidate): boolean =>
    isExempt(input.exemptions ?? [], candidate, fingerprint(candidate.location) ?? "");

  const disabled = new Set(input.disabledTopics ?? []);
  for (const topic of disabled) gaps.push({ topic, scope: "./", reason: "已停用" });

  const breaches = map === undefined || disabled.has("layer") ? [] : breachesOf(codebase, map, change);
  // Two reviews of different changes have nothing to say about each other.
  const comparable = input.previous?.base === change?.base ? input.previous : undefined;
  const previous = (comparable === undefined ? [] : openFindings(comparable)).filter((finding) => !isExempted(finding));
  const reviewer =
    input.model === undefined
      ? undefined
      : new Reviewer(
          {
            root: input.root,
            model: input.model,
            thinking: input.thinking ?? "high",
            concurrency: input.concurrency ?? 4,
            timeoutMs: input.timeoutMs ?? 10 * 60_000,
            language: input.language ?? "简体中文",
          },
          new Checkpoints(path.join(input.workDir, "answers")),
        );

  const judgement: Judgement = { accepted: [], decided: new Set(), exempted: [], gaps: [] };
  if (reviewer === undefined) {
    gaps.push({ scope: "./", reason: "没有指定模型，需要判断的规则都没查" });
  } else {
    const units = reviewUnits(codebase, map, change?.lines).filter(({ topic }) => !disabled.has(topic));
    const known = previous.filter(
      ({ rule, location }) =>
        ruleOf(rule).judgedBy === "reviewer" && !disabled.has(ruleOf(rule).topic) && fingerprint(location) !== undefined,
    );
    const onProgress = input.onProgress ?? (() => {});
    Object.assign(
      judgement,
      await review(reviewer, { codebase, map, change, units, known, isExempt: isExempted, onProgress }),
    );
  }

  const findings = [...breaches.filter((breach) => !isExempted(breach)), ...judgement.accepted].map(
    (candidate): Finding => ({ ...candidate, fingerprint: fingerprint(candidate.location) ?? "" }),
  );
  const comparison = compareWithPrevious(findings, previous, {
    fingerprint,
    wasChecked: (finding) =>
      ruleOf(finding.rule).judgedBy === "reviewer"
        ? judgement.decided.has(identityOf(finding))
        : map !== undefined && !disabled.has("layer"),
  });

  return {
    version: 1,
    kind: change === undefined ? "inventory" : "change-review",
    commit,
    base: change?.base,
    model: input.model ?? "",
    finishedAt: new Date().toISOString(),
    ...comparison,
    rootCauses: reviewer === undefined ? [] : await rootCausesOf(reviewer, comparison.findings, notices),
    exempted: breaches.filter(isExempted).length + judgement.exempted.length,
    gaps: [...gaps, ...judgement.gaps],
    notices,
  };
}

/** The map if it may be acted on; if not, says why the layers were not checked. */
function usableMap(map: LayerMap | undefined, codebase: Codebase, gaps: Gap[], notices: string[]): LayerMap | undefined {
  const skip = (reason: string): undefined => {
    gaps.push({ topic: "layer", scope: "./", reason });
  };
  if (map === undefined) return skip("没有 Layer map，不检查分层");
  if (!map.reviewed) return skip("Layer map 还没有经人审查（reviewed 不是 true），不检查分层");
  const problems = layerMapProblems(map);
  if (problems.length > 0) return skip(`Layer map 有误：${problems.join("；")}`);

  const present = new Map(codebase.conventions.map(({ path: file, text }) => [file, digest(text)]));
  const outdated = Object.entries(map.documents).filter(([file, then]) => present.get(file) !== then);
  if (outdated.length > 0) {
    notices.push(`${outdated.map(([file]) => file).join("、")} 在起草 Layer map 之后变过，请核对或重新起草。`);
  }
  return map;
}

function breachesOf(codebase: Codebase, map: LayerMap, change: Change | undefined): Candidate[] {
  const breaches = forbiddenDependencies(codebase, map);
  if (change === undefined) return foldMismatches(codebase, map, breaches);
  return breaches.flatMap((breach) => {
    const lines = breach.lines.filter((line) => change.lines.get(breach.location)?.has(line));
    return lines.length > 0 ? [{ ...breach, lines }] : [];
  });
}

async function rootCausesOf(reviewer: Reviewer, findings: readonly Finding[], notices: string[]): Promise<RootCause[]> {
  try {
    return await groupByRootCause(reviewer, findings);
  } catch (error) {
    notices.push(`没能按根因分组：${(error as Error).message}`);
    return [];
  }
}
