import { z } from "zod";
import type { Candidate, Votes } from "../../domain/finding.ts";
import { ruleOf } from "../../domain/rule.ts";
import { tally, verdictOn, VOTES, type Verdict } from "../../domain/voting.ts";
import type { Evidence } from "./evidence.ts";
import type { Reviewer } from "./reviewer.ts";

const Answer = z.object({
  refutation: z.string(),
  holds: z.boolean(),
  fixIsHarmful: z.boolean(),
  reason: z.string(),
});

export type Ballot = { verdict: Verdict; votes: Votes; failure?: string };

/** Puts a candidate to the vote. Voters do not know who nominated it or how the others voted. */
export async function voteOn(
  reviewer: Reviewer,
  evidence: Evidence,
  candidate: Candidate,
  isOfChange: boolean,
): Promise<Ballot> {
  const question = questionAbout(evidence, candidate, isOfChange);
  const votes: boolean[] = [];
  let failure: string | undefined;
  for (let turn = 0; turn < VOTES && verdictOn(votes) !== "rejected"; turn += 1) {
    try {
      const { holds, fixIsHarmful } = await reviewer.ask(question, `vote ${turn}`, Answer);
      votes.push(holds && !fixIsHarmful);
    } catch (error) {
      failure = (error as Error).message;
    }
  }
  return { verdict: verdictOn(votes), votes: tally(votes), ...(failure === undefined ? {} : { failure }) };
}

function questionAbout(evidence: Evidence, candidate: Candidate, isOfChange: boolean): string {
  const { rule, location, lines, problem, cost, fix } = candidate;
  const { topic, meaning } = ruleOf(rule);
  return [
    evidence.background(topic),
    evidence.about(topic, location),
    `## 规则\n\`${rule}\`：${meaning}`,
    [
      "## 待判断的疑似问题",
      `位置：${location}${lines.length > 0 ? `，第 ${lines.join(", ")} 行` : ""}`,
      `问题：${problem}`,
      `代价：${cost}`,
      `修复方向：${fix}`,
    ].join("\n"),
    [
      "## 任务",
      "1. 先尽力反驳它：去看代码和文档，找出它不成立、已有理由、或不值得改的证据。",
      "2. 再判断：反驳之后它是否仍然成立，而且代码库的主人会同意值得改。拿不准就算不成立。",
      "3. 判断修复方向是否有害：会引入另一类问题（放错层、命名变差、重复实现、浅 Module、概念过多）就算有害。互相冲突时，分层优先于深度，深度优先于概念数。",
      ...(isOfChange ? ["4. 对照变更前的样子：变更之前就有，而且这次没有加重的，算不成立。"] : []),
      '输出：{"refutation":"最有力的反驳","holds":true 或 false,"fixIsHarmful":true 或 false,"reason":"一句话结论"}',
    ].join("\n"),
  ].join("\n\n");
}
