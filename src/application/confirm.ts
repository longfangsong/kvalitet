import { z } from "zod";
import { mergeCandidates, type Candidate, type ConfirmationInfo } from "../domain/finding.ts";
import { tally, verdictOn, type ConfirmationSpec } from "../domain/confirmation.ts";
import type { RuleMeta } from "../domain/rule.ts";
import { withinScope } from "../domain/scope.ts";
import type { Subject, Target } from "../rules/types.ts";
import type { Reviewer } from "./llm/reviewer.ts";

export type Accepted = { candidate: Candidate; confirmation: ConfirmationInfo };

export type ConfirmationResult = {
  accepted: Accepted[];
  /** Something did not finish; the target is not fully checked. */
  failure?: string | undefined;
};

const CandidateAnswer = z.object({
  location: z.string(),
  target: z.string().nullish().catch(undefined),
  lines: z.array(z.number()).catch([]),
  problem: z.string(),
  cost: z.string(),
  fix: z.string(),
  package: z.object({ registry: z.enum(["crates.io", "npm"]), name: z.string() }).nullish().catch(undefined),
});

const NominationAnswer = z.object({ candidates: z.array(CandidateAnswer) });

const VoteAnswer = z.object({
  refutation: z.string(),
  holds: z.boolean(),
  fixIsHarmful: z.boolean(),
  reason: z.string(),
});

/** What a Rule asks about a Target, before the task is added. */
export type BaseQuestion = (target: Target) => string;

/** Runs the confirmation a Rule chose for one target. */
export async function confirm(
  spec: ConfirmationSpec,
  reviewer: Reviewer,
  baseQuestion: BaseQuestion,
  target: Target,
  rule: RuleMeta,
  isOfChange: boolean,
  subject?: Subject,
): Promise<ConfirmationResult> {
  return spec.kind === "single"
    ? confirmSingle(reviewer, baseQuestion, target, rule, isOfChange, subject)
    : confirmNominateVote(spec, reviewer, baseQuestion, target, rule, isOfChange, subject);
}

async function confirmSingle(
  reviewer: Reviewer,
  baseQuestion: BaseQuestion,
  target: Target,
  rule: RuleMeta,
  isOfChange: boolean,
  subject?: Subject,
): Promise<ConfirmationResult> {
  try {
    const answer = await reviewer.ask(nominationQuestion(baseQuestion(target), target, isOfChange, subject), "single", NominationAnswer);
    return { accepted: acceptedFrom(answer.candidates, rule, target, { kind: "single" }, subject) };
  } catch (error) {
    return { accepted: [], failure: (error as Error).message };
  }
}

async function confirmNominateVote(
  spec: Extract<ConfirmationSpec, { kind: "nominate-vote" }>,
  reviewer: Reviewer,
  baseQuestion: BaseQuestion,
  target: Target,
  rule: RuleMeta,
  isOfChange: boolean,
  subject?: Subject,
): Promise<ConfirmationResult> {
  const question = nominationQuestion(baseQuestion(target), target, isOfChange, subject);
  const turns = await Promise.allSettled(
    Array.from({ length: spec.nominations }, (_, turn) => reviewer.ask(question, `nomination ${turn}`, NominationAnswer)),
  );
  const raw = turns.flatMap((turn) => (turn.status === "fulfilled" ? turn.value.candidates : []));
  const failed = turns.filter((turn) => turn.status === "rejected");
  const candidates = mergeCandidates(acceptedFrom(raw, rule, target, { kind: "single" }, subject).map(({ candidate }) => candidate));
  const accepted: Accepted[] = [];
  let failure = failed.length === 0 ? undefined : `${spec.nominations} 次提名有 ${failed.length} 次失败：${(failed[0]?.reason as Error).message}`;

  for (const candidate of candidates) {
    // A vote is about one symbol, so it sees only that one, however many were asked about together.
    const voteBase = baseQuestion(target.symbols === undefined ? target : { location: candidate.location });
    const result = await voteOn(reviewer, voteBase, candidate, target, rule, spec, isOfChange);
    if (result.failure !== undefined) failure ??= result.failure;
    if (result.verdict === "accepted") {
      accepted.push({ candidate, confirmation: { kind: "nominate-vote", votes: result.votes } });
    }
  }
  return { accepted, failure };
}

async function voteOn(
  reviewer: Reviewer,
  baseQuestion: string,
  candidate: Candidate,
  target: Target,
  rule: RuleMeta,
  spec: Extract<ConfirmationSpec, { kind: "nominate-vote" }>,
  isOfChange: boolean,
): Promise<{ verdict: ReturnType<typeof verdictOn>; votes: CandidateVotes; failure?: string | undefined }> {
  const question = voteQuestion(baseQuestion, candidate, target, isOfChange);
  const votes: boolean[] = [];
  let failure: string | undefined;
  for (let turn = 0; turn < spec.votes && verdictOn(votes, spec.votes, spec.needed) === "undecided"; turn += 1) {
    try {
      const answer = await reviewer.ask(question, `vote ${turn}`, VoteAnswer);
      votes.push(answer.holds && !answer.fixIsHarmful);
    } catch (error) {
      failure ??= (error as Error).message;
    }
  }
  return {
    verdict: verdictOn(votes, spec.votes, spec.needed),
    votes: tally(votes),
    ...(failure === undefined ? {} : { failure }),
  };
}

type CandidateVotes = ReturnType<typeof tally>;

function acceptedFrom(
  raw: readonly z.infer<typeof CandidateAnswer>[],
  rule: RuleMeta,
  target: Target,
  confirmation: ConfirmationInfo,
  subject: Subject | undefined,
): Accepted[] {
  return raw.flatMap((item) => {
    // A concept has no single place; pinning it to the target keeps its identity stable.
    const location = subject === "concept" ? target.location : item.location;
    if (!withinScope(location, target.location)) return [];
    if (target.symbols?.includes(location) === false) return [];
    const about = item.target?.trim() ?? "";
    // Without it the finding could not be told apart, and the Rule demands it.
    if (subject !== undefined && (about === "" || about === location)) return [];
    const candidate: Candidate = {
      rule: rule.id,
      location,
      ...(subject === undefined ? {} : { target: about }),
      lines: item.lines,
      problem: item.problem,
      cost: item.cost,
      fix: item.fix,
      ...(item.package === undefined || item.package === null ? {} : { package: item.package }),
    };
    return [{ candidate, confirmation }];
  });
}

const SUBJECT_ASKED: Record<Subject, string> = {
  "other-place": "每条还必须有 target：与它重复的另一处的位置，写法与 location 相同。",
  concept: "每条还必须有 target：这个概念的名字。每个概念只提一条，location 写 `./`，在 problem 里写明它出现在哪些位置。",
};

function nominationQuestion(baseQuestion: string, target: Target, isOfChange: boolean, subject: Subject | undefined): string {
  return [
    baseQuestion,
    ...(target.symbols === undefined
      ? []
      : [`## 要检查的符号\n只检查下面这些，每个都要单独对照规则判断：\n${target.symbols.map((symbol) => `- ${symbol}`).join("\n")}`]),
    [
      "## 任务",
      `只提出很可能有问题、值得改的地方。没有就给空数组，这很正常。`,
      ...(isOfChange ? ["只提出本次变更引入或加重的问题；变更之前就有的不要提。"] : []),
      target.symbols === undefined
        ? `location 必须落在 \`${target.location}\` 之内：文件写 \`路径\`，符号写 \`路径#名字\`（方法是 \`路径#类型.方法\`）。`
        : "location 必须照抄上面清单中的一项。",
      ...(subject === undefined ? [] : [SUBJECT_ASKED[subject]]),
      "修复方向不得引入另一类问题。",
      '输出：{"candidates":[{"location":"位置",' +
        (subject === undefined ? "" : '"target":"见上",') +
        '"lines":[行号],"problem":"哪里违反了规则","cost":"不修的代价","fix":"修复方向","package":{"registry":"crates.io 或 npm","name":"包名"}}]}',
      "package 只在规则要求推荐新依赖时给出。",
    ].join("\n"),
  ].join("\n\n");
}

function voteQuestion(baseQuestion: string, candidate: Candidate, target: Target, isOfChange: boolean): string {
  return [
    baseQuestion,
    [
      "## 待判断的疑似问题",
      ...(candidate.target === undefined ? [] : [`对象：${candidate.target}`]),
      `位置：${candidate.location}${candidate.lines.length > 0 ? `，第 ${candidate.lines.join("、")} 行` : ""}`,
      `问题：${candidate.problem}`,
      `代价：${candidate.cost}`,
      `修复方向：${candidate.fix}`,
    ].join("\n"),
    [
      "## 任务",
      "1. 先尽力反驳它：去看代码和文档，找出它不成立、已有理由、或不值得改的证据。",
      "2. 再判断：反驳之后它是否仍然成立，而且代码库的主人会同意值得改。拿不准就算不成立。",
      "3. 判断修复方向是否有害：会引入另一类问题就算有害。",
      ...(isOfChange ? ["4. 对照变更前的样子：变更之前就有，而且这次没有加重的，算不成立。"] : []),
      '输出：{"refutation":"最有力的反驳","holds":true 或 false,"fixIsHarmful":true 或 false,"reason":"一句话结论"}',
    ].join("\n"),
  ].join("\n\n");
}
