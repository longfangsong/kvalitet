import { realpathSync } from "node:fs";
import path from "node:path";
import pLimit from "p-limit";
import { ZodError } from "zod";
import type { Change } from "../domain/change.ts";
import { fileOf, isDirectory, overlaps, resolveLocation, type Codebase, type Document, type Location } from "../domain/codebase.ts";
import { DEFAULT_NOMINATE_VOTE, type ConfirmationSpec } from "../domain/confirmation.ts";
import { isExempt, type Exemption } from "../domain/exemption.ts";
import { asOrderedPair, identityOf, mergeFindings, type Finding } from "../domain/finding.ts";
import { digest, fingerprintOf } from "../domain/fingerprint.ts";
import { compareWithPrevious, openFindings, type Gap, type Report } from "../domain/report.ts";
import type { RuleId, RuleMeta } from "../domain/rule.ts";
import { withinScope } from "../domain/scope.ts";
import { ResultCache } from "../infra/files/cache.ts";
import { Checkpoints } from "../infra/files/checkpoints.ts";
import { currentCommit, exportAt } from "../infra/git.ts";
import type { Config, RuleConfig } from "../infra/files/config.ts";
import { RULES } from "../rules/registry.ts";
import type { CheckCandidate, CheckContext, RuleModule, Target } from "../rules/types.ts";
import { confirm } from "./confirm.ts";
import { isPackageConfirmed } from "./confirm-package.ts";
import { groupByRootCause } from "./group.ts";
import { inputDigest } from "./inputs.ts";
import { Reviewer } from "./llm/reviewer.ts";
import { readCodebase } from "./read-codebase.ts";

export type Progress = { stage: "checking"; done: number; total: number };

export type LintInput = {
  root: string;
  /** Where the library may write cache, checkpoints and indexing files. */
  workDir: string;
  config?: Config | undefined;
  exemptions?: readonly Exemption[] | undefined;
  /** The report to compare with. */
  previous?: Report | undefined;
  model?: string | undefined;
  /** Asks no model at all, whatever the configuration says; Rules that need one become gaps. */
  noLlm?: boolean | undefined;
  thinking?: string | undefined;
  concurrency?: number | undefined;
  timeoutMs?: number | undefined;
  language?: string | undefined;
  /** When present, only targets touched by this change are checked. */
  change?: Change | undefined;
  rules?: readonly RuleModule[] | undefined;
  onProgress?: ((progress: Progress) => void) | undefined;
};

export type LintCodebaseInput = Omit<LintInput, "root" | "change"> & {
  codebase: Codebase;
  root: string;
  commit: string;
  change?: Change | undefined;
  gaps?: readonly Gap[] | undefined;
  notices?: readonly string[] | undefined;
};

/** What checking one target came to. */
type TargetResult = { findings: Finding[]; checked: { rule: RuleId; scope: Location }[]; gaps: Gap[] };

/** Runs lint on a repository: reads the codebase, then applies every enabled Rule. */
export async function lint(input: LintInput): Promise<Report> {
  const root = realpathSync(input.root);
  const { codebase, gaps, notices } = await readCodebase(root, input.workDir);
  const commit = await currentCommit(root);
  return lintCodebase({ ...input, root, codebase, commit, gaps, notices });
}

/** Runs lint on facts already gathered; useful to tests and hosts that index themselves. */
export async function lintCodebase(input: LintCodebaseInput): Promise<Report> {
  const modules = input.rules ?? RULES;
  const config: Config = input.config ?? { rules: {} };
  const gaps: Gap[] = [...(input.gaps ?? [])];
  const notices: string[] = [...(input.notices ?? [])];
  const cache = new ResultCache(path.join(input.workDir, "cache"));
  const checkpoints = new Checkpoints(path.join(input.workDir, "checkpoints"));
  const documents = allDocuments(input.codebase);

  const globalModel = input.noLlm === true ? "" : (input.model ?? config.model ?? "");
  const globalThinking = input.thinking ?? config.thinking ?? "high";
  const concurrency = input.concurrency ?? config.concurrency ?? 4;
  const timeoutMs = input.timeoutMs ?? 10 * 60_000;
  const language = input.language ?? "简体中文";

  const modelCalls = pLimit(concurrency);
  const reviewers = new Map<string, Reviewer>();
  const reviewerFor = (model: string, thinking: string): Reviewer => {
    const key = `${model}|${thinking}`;
    const existing = reviewers.get(key);
    if (existing !== undefined) return existing;
    const created = new Reviewer(
      { root: input.root, model, thinking, timeoutMs, language },
      checkpoints,
      modelCalls,
    );
    reviewers.set(key, created);
    return created;
  };

  const byId = new Map(modules.map((module) => [module.meta.id, module]));
  for (const id of Object.keys(config.rules)) {
    if (!byId.has(id)) notices.push(`配置里有未知的 Rule：${id}`);
  }

  const exemptedCandidates: Finding[] = [];
  let totalTargets = 0;
  let doneTargets = 0;

  const active: {
    module: RuleModule;
    ruleConfig: RuleConfig;
    options: unknown;
    model: string;
    confirmation?: ConfirmationSpec;
  }[] = [];
  for (const module of modules) {
    const ruleConfig = config.rules[module.meta.id] ?? { enabled: true };
    if (!ruleConfig.enabled) {
      gaps.push({ rule: module.meta.id, scope: "./", reason: "已停用" });
      continue;
    }
    let options: unknown = ruleConfig.options ?? {};
    if (module.check.options !== undefined) {
      try {
        options = module.check.options.parse(options);
      } catch (error) {
        gaps.push({ rule: module.meta.id, scope: "./", reason: `配置有误：${optionsProblem(error)}` });
        continue;
      }
    }
    if (module.check.kind === "llm" && input.noLlm === true) {
      gaps.push({ rule: module.meta.id, scope: "./", reason: "本次不使用模型，需要判断的 Rule 没有查" });
      continue;
    }
    const model = ruleConfig.model ?? globalModel;
    if (module.check.kind === "llm" && model === "") {
      gaps.push({ rule: module.meta.id, scope: "./", reason: "没有指定模型，需要判断的 Rule 没有查" });
      continue;
    }
    const confirmation =
      module.check.kind === "llm"
        ? (ruleConfig.confirmation ?? module.check.confirmation ?? DEFAULT_NOMINATE_VOTE)
        : undefined;
    active.push({ module, ruleConfig, options, model, ...(confirmation === undefined ? {} : { confirmation }) });
  }

  let baseDir: string | undefined;
  if (input.change !== undefined && active.some(({ module }) => module.check.kind === "llm")) {
    const directory = path.join(input.workDir, "base");
    try {
      await exportAt(input.root, input.change.base, directory);
      baseDir = directory;
    } catch (error) {
      gaps.push({ scope: "./", reason: `无法导出基准版本代码：${(error as Error).message}`, mayRetry: true });
    }
  }

  const planned = active.flatMap(({ module }) =>
    module.check.targets(input.codebase).map((target) => ({ module, target })),
  );
  const targets = planned.flatMap(({ module, target }) => {
    const part = input.change === undefined ? target : touchedPart(target, input.codebase, input.change);
    return part === undefined ? [] : [{ module, target: part }];
  });
  totalTargets = targets.length;
  input.onProgress?.({ stage: "checking", done: 0, total: totalTargets });

  const checkTarget = async ({ module, target }: (typeof targets)[number]): Promise<TargetResult> => {
    const entry = active.find(({ module: candidate }) => candidate.meta.id === module.meta.id);
    if (entry === undefined) return { findings: [], checked: [], gaps: [] };
    const { meta, check, fingerprint: moduleFingerprint } = module;
    const ruleConfig = entry.ruleConfig;
    const model = entry.model;
    const thinking = globalThinking;
    const key = digest(
      JSON.stringify({
        rule: meta.id,
        module: moduleFingerprint,
        config: ruleConfig,
        model,
        thinking,
        changeBase: input.change?.base,
        symbols: target.symbols,
        inputs: inputDigest(check.inputs(target, input.codebase), input.codebase),
      }),
    );
    const cached = cache.get(key);
    // Only the symbols asked about were looked at, not the rest of their file.
    const checked = (target.symbols ?? [target.location]).map((scope) => ({ rule: meta.id, scope }));
    if (cached !== undefined) return { findings: cached, checked, gaps: [] };
    const gaps: Gap[] = [];

    const ctx: CheckContext = {
      codebase: input.codebase,
      documents,
      rule: meta,
      options: entry.options,
      ...(input.change === undefined ? {} : { change: input.change }),
      ...(baseDir === undefined ? {} : { baseDir }),
    };

    if (check.kind === "program") {
      try {
        const raw = await check.program(target, ctx);
        const relevant = input.change === undefined ? raw : raw.filter((candidate) => isIntroduced(candidate, input.change));
        const produced = relevant.flatMap((candidate) => toFinding(candidate, meta, target, input.codebase, { kind: "program" }, gaps));
        cache.set(key, produced);
        return { findings: produced, checked, gaps };
      } catch (error) {
        gaps.push({ rule: meta.id, scope: target.location, reason: (error as Error).message, mayRetry: true });
        return { findings: [], checked: [], gaps };
      }
    }
    const question = (asked: Target): string =>
      [
        check.prompt(asked, ctx),
        ...(input.change === undefined
          ? []
          : [
              `## 变更前的代码\n基准提交 \`${input.change.base}\` 的代码${
                baseDir === undefined ? "无法导出" : `在只读目录 \`${baseDir}\`，可以用工具查看`
              }。`,
            ]),
      ].join("\n\n");
    const result = await confirm(entry.confirmation ?? DEFAULT_NOMINATE_VOTE, reviewerFor(model, thinking), {
      question,
      target,
      rule: meta,
      isOfChange: input.change !== undefined,
      subject: check.subject,
      resolve: (location) => resolveLocation(input.codebase, location),
    });
    const produced = result.accepted.flatMap(({ candidate, confirmation }) =>
      toFinding(candidate, meta, target, input.codebase, confirmation, gaps),
    );
    if (result.failure !== undefined) {
      gaps.push({ rule: meta.id, scope: target.location, reason: result.failure, mayRetry: true });
      return { findings: produced, checked: [], gaps };
    }
    cache.set(key, produced);
    return { findings: produced, checked, gaps };
  };

  const checkCounted = async (planned: (typeof targets)[number]): Promise<TargetResult> => {
    const result = await checkTarget(planned);
    doneTargets += 1;
    input.onProgress?.({ stage: "checking", done: doneTargets, total: totalTargets });
    return result;
  };
  // File by file, and the first question about a file ahead of the others: a model server that remembers what it has read
  // then reads each file once, not again for every Rule. As many files as model calls keep those busy.
  const inProgress = pLimit(concurrency);
  const places = Map.groupBy(targets, ({ target }) => fileOf(target.location));
  const byTarget = new Map<(typeof targets)[number], TargetResult>();
  await Promise.all(
    [...places.values()].map((place) =>
      inProgress(async () => {
        const first = place.find(({ module }) => module.check.kind === "llm");
        if (first !== undefined) byTarget.set(first, await checkCounted(first));
        await Promise.all(place.filter((planned) => planned !== first).map(async (planned) => byTarget.set(planned, await checkCounted(planned))));
      }),
    ),
  );
  const results = targets.flatMap((planned) => byTarget.get(planned) ?? []);
  // In the planned order, so that a report does not depend on which answer came first.
  const findings = results.flatMap((result) => result.findings);
  const checked = results.flatMap((result) => result.checked);
  gaps.push(...results.flatMap((result) => result.gaps));

  const confirmed: Finding[] = [];
  for (const finding of findings) {
    if (finding.rule === "reinvention/new-dependency") {
      try {
        if (!(await isPackageConfirmed(finding))) continue;
      } catch (error) {
        gaps.push({
          rule: finding.rule,
          scope: finding.location,
          reason: `无法核实推荐的包 ${finding.package?.name ?? ""}：${(error as Error).message}`,
          mayRetry: true,
        });
        continue;
      }
    }
    confirmed.push(finding);
  }

  const exemptions = input.exemptions ?? [];
  const pairRules = new Set(
    modules.filter(({ check }) => check.kind === "llm" && check.subject === "other-place").map(({ meta }) => meta.id),
  );
  const paired = confirmed.map((finding) =>
    pairRules.has(finding.rule) ? asOrderedPair(finding, (location) => pairSide(location, input)) : finding,
  );
  const kept = mergeFindings(paired).filter((finding) => {
    const exempt = isExempt(exemptions, finding, finding.fingerprint);
    if (exempt) exemptedCandidates.push(finding);
    return !exempt;
  });

  const previous =
    input.previous !== undefined && comparable(input.previous, input.change)
      ? openFindings(input.previous).filter((finding) => !isExempt(exemptions, finding, finding.fingerprint))
      : [];
  const comparison = compareWithPrevious(kept, previous, {
    fingerprint: (location) => fingerprintOf(input.codebase, location),
    wasChecked: (finding) => checked.some(({ rule, scope }) => rule === finding.rule && withinScope(finding.location, scope)),
  });

  const severityOf = (rule: RuleId): number => (byId.get(rule)?.meta.severity === "must-fix" ? 0 : 1);
  const sorted = [...comparison.findings].sort(
    (a, b) =>
      severityOf(a.rule) - severityOf(b.rule) ||
      (a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0) ||
      (a.location < b.location ? -1 : a.location > b.location ? 1 : 0),
  );

  const groupingModel = globalModel !== "" ? globalModel : (active.find((entry) => entry.model !== "")?.model ?? "");
  const rootCauses: Report["rootCauses"] = [];
  for (const { module, options } of active) {
    if (module.check.kind !== "program" || module.check.overview === undefined) continue;
    const own = sorted.filter(({ rule }) => rule === module.meta.id);
    const overview = module.check.overview(own, { codebase: input.codebase, documents, rule: module.meta, options });
    rootCauses.push(...overview.rootCauses);
    gaps.push(...overview.gaps);
  }
  const grouped = new Set(rootCauses.flatMap(({ findings: members }) => members));
  const ungrouped = sorted.filter((finding) => !grouped.has(identityOf(finding)));
  if (groupingModel !== "" && ungrouped.length >= 2) {
    try {
      rootCauses.push(...(await groupByRootCause(reviewerFor(groupingModel, globalThinking), ungrouped)));
    } catch (error) {
      notices.push(`没能按根因分组：${(error as Error).message}`);
    }
  }

  return {
    version: 1,
    kind: input.change === undefined ? "full" : "change",
    commit: input.commit,
    ...(input.change === undefined ? {} : { base: input.change.base }),
    model: globalModel,
    finishedAt: new Date().toISOString(),
    findings: sorted,
    gone: comparison.gone,
    unchecked: comparison.unchecked,
    rootCauses,
    exempted: exemptedCandidates.length,
    gaps,
    notices,
  };
}

function optionsProblem(error: unknown): string {
  return error instanceof ZodError ? error.issues.map(({ message }) => message).join("；") : (error as Error).message;
}

/** A program sees the whole target; only what sits on changed lines comes from the change. */
function isIntroduced({ location, lines }: CheckCandidate, change: Change | undefined): boolean {
  const file = fileOf(location);
  const changed = change?.lines.get(file);
  return change?.moved?.has(file) === true || lines.length === 0 || lines.some((line) => changed?.has(line) === true);
}

/** The fingerprint of the other side of a pair; undefined when the finding must stay where it was seen. */
function pairSide(location: Location, { codebase, change }: LintCodebaseInput): string | undefined {
  // In a change the finding belongs to the touched side, unless both were touched.
  if (change !== undefined && !isTouched({ location }, codebase, change)) return undefined;
  return fingerprintOf(codebase, location);
}

function toFinding(
  candidate: CheckCandidate,
  meta: RuleMeta,
  target: Target,
  codebase: Codebase,
  confirmation: Finding["confirmation"],
  gaps: Gap[],
): Finding[] {
  if (!withinScope(candidate.location, target.location)) {
    gaps.push({ rule: meta.id, scope: target.location, reason: `返回了范围外的位置：${candidate.location}` });
    return [];
  }
  return [
    {
      ...candidate,
      rule: meta.id,
      fingerprint: fingerprintOf(codebase, candidate.location) ?? "",
      confirmation,
    },
  ];
}

/** What a change leaves to check of a target; undefined when it leaves nothing. */
function touchedPart(target: Target, codebase: Codebase, change: Change): Target | undefined {
  if (target.symbols === undefined) return isTouched(target, codebase, change) ? target : undefined;
  const symbols = target.symbols.filter((location) => isTouched({ location }, codebase, change));
  return symbols.length === 0 ? undefined : { ...target, symbols };
}

function isTouched(target: Target, codebase: Codebase, change: Change): boolean {
  if (target.location === "./") return change.lines.size > 0;
  if (isDirectory(target.location)) {
    return [...change.lines.keys()].some((file) => file.startsWith(target.location));
  }
  if (target.location.includes("#")) {
    const symbol = codebase.symbols.find((candidate) => candidate.location === target.location);
    if (symbol === undefined) return false;
    return [...(change.lines.get(symbol.file) ?? [])].some((line) =>
      overlaps({ file: symbol.file, startLine: line, endLine: line }, symbol),
    );
  }
  return change.lines.has(target.location);
}

function comparable(previous: Report, change: Change | undefined): boolean {
  return change === undefined ? previous.kind === "full" : previous.kind === "change" && previous.base === change.base;
}

function allDocuments(codebase: Codebase): Document[] {
  return [...codebase.conventions, ...codebase.glossaries, ...codebase.decisions, ...codebase.manifests];
}

