import { z } from "zod";
import type { Location } from "../domain/codebase.ts";
import { mergeCandidates, type Candidate, type ConfirmationInfo } from "../domain/finding.ts";
import { tally, verdictOn, type ConfirmationSpec, type NominateVote } from "../domain/confirmation.ts";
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
  betterFix: z.string().nullish().catch(undefined),
  reason: z.string(),
});

/** What is asked about one target, and how its answers are read. */
export type Inquiry = {
  /** What the Rule asks about a Target, before the task is added. */
  question: (target: Target) => string;
  target: Target;
  rule: RuleMeta;
  isOfChange: boolean;
  subject?: Subject | undefined;
  /** The exact location a loosely written one means. */
  resolve: (location: Location) => Location;
};

/** Runs the confirmation a Rule chose for one target. */
export async function confirm(spec: ConfirmationSpec, reviewer: Reviewer, inquiry: Inquiry): Promise<ConfirmationResult> {
  return spec.kind === "single" ? confirmSingle(reviewer, inquiry) : confirmNominateVote(spec, reviewer, inquiry);
}

async function confirmSingle(reviewer: Reviewer, inquiry: Inquiry): Promise<ConfirmationResult> {
  try {
    const answer = await reviewer.ask(nominationQuestion(inquiry), "single", NominationAnswer);
    return {
      accepted: candidatesFrom(answer.candidates, inquiry).map((candidate) => ({ candidate, confirmation: { kind: "single" } })),
    };
  } catch (error) {
    return { accepted: [], failure: (error as Error).message };
  }
}

async function confirmNominateVote(
  spec: NominateVote,
  reviewer: Reviewer,
  inquiry: Inquiry,
): Promise<ConfirmationResult> {
  const question = nominationQuestion(inquiry);
  const nominate = (turn: number) => reviewer.ask(question, `nomination ${turn}`, NominationAnswer);
  // The first goes ahead: once the model server has read the question, the others need not wait for that again.
  const [first] = await Promise.allSettled([nominate(0)]);
  const others = await Promise.allSettled(Array.from({ length: spec.nominations - 1 }, (_, turn) => nominate(turn + 1)));
  const turns = [first, ...others];
  const raw = turns.flatMap((turn) => (turn.status === "fulfilled" ? turn.value.candidates : []));
  const failed = turns.filter((turn) => turn.status === "rejected");
  const candidates = mergeCandidates(candidatesFrom(raw, inquiry));
  const accepted: Accepted[] = [];
  let failure = failed.length === 0 ? undefined : `${spec.nominations} 次提名有 ${failed.length} 次失败：${(failed[0]?.reason as Error).message}`;

  for (const candidate of candidates) {
    const result = await voteOn(reviewer, candidate, inquiry, spec);
    if (result.failure !== undefined) failure ??= result.failure;
    if (result.verdict === "accepted") {
      const fix = result.betterFix ?? candidate.fix;
      accepted.push({ candidate: { ...candidate, fix }, confirmation: { kind: "nominate-vote", votes: result.votes } });
    }
  }
  return { accepted, failure };
}

async function voteOn(
  reviewer: Reviewer,
  candidate: Candidate,
  inquiry: Inquiry,
  spec: NominateVote,
): Promise<{ verdict: ReturnType<typeof verdictOn>; votes: CandidateVotes; betterFix?: string | undefined; failure?: string | undefined }> {
  const question = voteQuestion(candidate, inquiry);
  const votes: boolean[] = [];
  let betterFix: string | undefined;
  let failure: string | undefined;
  for (let turn = 0; turn < spec.votes && verdictOn(votes, spec.votes, spec.needed) === "undecided"; turn += 1) {
    try {
      const answer = await reviewer.ask(question, `vote ${turn}`, VoteAnswer);
      // A real problem is worth reporting even if its fix is not, as long as the voter knows a fix that works.
      const replacement = answer.fixIsHarmful ? answer.betterFix?.trim() || undefined : undefined;
      const approves = answer.holds && (!answer.fixIsHarmful || replacement !== undefined);
      votes.push(approves);
      if (approves) betterFix ??= replacement;
    } catch (error) {
      failure ??= (error as Error).message;
    }
  }
  return {
    verdict: verdictOn(votes, spec.votes, spec.needed),
    votes: tally(votes),
    ...(betterFix === undefined ? {} : { betterFix }),
    ...(failure === undefined ? {} : { failure }),
  };
}

type CandidateVotes = ReturnType<typeof tally>;

function candidatesFrom(
  raw: readonly z.infer<typeof CandidateAnswer>[],
  { target, rule, subject, resolve }: Inquiry,
): Candidate[] {
  return raw.flatMap((item) => {
    // A concept has no single place; pinning it to the target keeps its identity stable.
    const location = subject === "concept" ? target.location : resolve(item.location);
    if (!withinScope(location, target.location)) return [];
    if (target.symbols?.includes(location) === false) return [];
    const named = item.target?.trim() ?? "";
    const about = subject === "other-place" ? resolve(named) : named;
    // Without it the finding could not be told apart, and the Rule demands it.
    if (subject !== undefined && (about === "" || about === location)) return [];
    return [
      {
        rule: rule.id,
        location,
        ...(subject === undefined ? {} : { target: about }),
        lines: item.lines,
        problem: item.problem,
        cost: item.cost,
        fix: item.fix,
        ...(item.package === undefined || item.package === null ? {} : { package: item.package }),
      },
    ];
  });
}

const SUBJECT_ASKED: Record<Subject, string> = {
  "other-place": "每条还必须有 target：与它重复的另一处的位置，写法与 location 相同。",
  concept: "每条还必须有 target：这个概念的名字。每个概念只提一条，location 写 `./`，在 problem 里写明它出现在哪些位置。",
};

function nominationQuestion({ question, target, isOfChange, subject }: Inquiry): string {
  return [
    question(target),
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
      '输出：{"candidates":[{"location":"位置",' +
        (subject === undefined ? "" : '"target":"见上",') +
        '"lines":[行号],"problem":"哪里违反了规则","cost":"不修的代价","fix":"修复方向","package":{"registry":"crates.io 或 npm","name":"包名"}}]}',
      "package 只在规则要求推荐新依赖时给出。",
    ].join("\n"),
  ].join("\n\n");
}

function voteQuestion(candidate: Candidate, { question, target, isOfChange }: Inquiry): string {
  return [
    // A vote is about one symbol, so it sees only that one, however many were asked about together.
    question(target.symbols === undefined ? target : { location: candidate.location }),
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
      "1. 先尽力反驳它：去看代码和文档，找出它不成立、已有理由、或不值得改的证据。逐条对照规则的“什么不算”；查证它说的位置、使用者和 API 是否属实，依赖的源码可以在包管理器的目录里查，例如 `~/.cargo/registry/src` 或 `node_modules`。",
      "2. 再判断：反驳之后它是否仍然成立，而且代码库的主人会同意值得改。拿不准就算不成立。",
      "3. 判断修复方向是否有害：会引入另一类问题，或者行不通，就算有害。行不通包括：用了不存在的 API，违反仓库文档规定的职责或依赖方向，丢掉现有的保证。问题成立而修复有害时，在 betterFix 里写出正确的修复方向；想不出就留空。",
      ...(isOfChange ? ["4. 对照变更前的样子：变更之前就有，而且这次没有加重的，算不成立。"] : []),
      '输出：{"refutation":"最有力的反驳","holds":true 或 false,"fixIsHarmful":true 或 false,"betterFix":"见上，修复无害时留空","reason":"一句话结论"}',
    ].join("\n"),
  ].join("\n\n");
}
