import type { Change } from "../../domain/change.ts";
import type { Codebase } from "../../domain/codebase.ts";
import { identityOf, mergeCandidates, type Candidate, type Votes } from "../../domain/finding.ts";
import type { LayerMap } from "../../domain/layer-map.ts";
import type { Gap } from "../../domain/report.ts";
import { smallestPlace, type ReviewUnit } from "../../domain/review-unit.ts";
import { ruleOf } from "../../domain/rule.ts";
import { isPackageConfirmed } from "./confirm-package.ts";
import { Evidence } from "./evidence.ts";
import { nominate } from "./nominate.ts";
import type { Reviewer } from "./reviewer.ts";
import { voteOn } from "./vote.ts";

/**
 * The part of an evaluation that takes judgement:
 *
 * - nominate.ts         several reviews of each unit collect candidates
 * - confirm-package.ts  a recommended package must exist
 * - vote.ts             several votes decide on each candidate
 *
 * evidence.ts is what the model is shown, reviewer.ts how it is asked. group.ts is used once
 * the findings are complete.
 */

export type Progress = { stage: "nominating" | "voting"; done: number; total: number };

export type ReviewInput = {
  codebase: Codebase;
  map: LayerMap | undefined;
  change: Change | undefined;
  units: ReviewUnit[];
  /** Candidates that need no nomination, because they were findings last time. */
  known: Candidate[];
  /** Candidates that are exempt are not worth a vote. */
  isExempt: (candidate: Candidate) => boolean;
  onProgress: (progress: Progress) => void;
};

export type Judgement = {
  accepted: (Candidate & { votes: Votes })[];
  /** Identities the vote settled either way. */
  decided: Set<string>;
  exempted: string[];
  gaps: Gap[];
};

export async function review(reviewer: Reviewer, input: ReviewInput): Promise<Judgement> {
  const { codebase, map, change, units, known } = input;
  const evidence = new Evidence(codebase, map, change);
  const gaps: Gap[] = [];

  const nominated = await withProgress("nominating", units, input.onProgress, async (unit) => {
    const { candidates, failure } = await nominate(reviewer, evidence, unit, change !== undefined);
    if (failure !== undefined) gaps.push({ topic: unit.topic, scope: unit.location, reason: failure, mayRetry: true });
    return candidates.map((candidate) => ({
      ...candidate,
      location: smallestPlace(codebase, unit.topic, candidate.location),
    }));
  });
  const candidates = mergeCandidates([...known, ...nominated.flat()]);
  const [exempt, open] = [candidates.filter(input.isExempt), candidates.filter((candidate) => !input.isExempt(candidate))];

  const accepted: Judgement["accepted"] = [];
  const decided = new Set<string>();
  await withProgress("voting", open, input.onProgress, async (candidate) => {
    const gap = (reason: string): void => {
      gaps.push({ topic: ruleOf(candidate.rule).topic, scope: candidate.location, reason, mayRetry: true });
    };
    if (candidate.rule === "reinvention/new-dependency") {
      try {
        if (!(await isPackageConfirmed(candidate))) {
          decided.add(identityOf(candidate));
          return;
        }
      } catch (error) {
        gap(`无法核实推荐的包 ${candidate.package?.name}：${(error as Error).message}`);
        return;
      }
    }
    const { verdict, votes, failure } = await voteOn(reviewer, evidence, candidate, change !== undefined);
    if (verdict === "undecided") return gap(`对 ${candidate.rule} 的投票没有完成：${failure}`);
    decided.add(identityOf(candidate));
    if (verdict === "accepted") accepted.push({ ...candidate, votes });
  });

  return { accepted, decided, exempted: exempt.map(identityOf), gaps };
}

async function withProgress<T, R>(
  stage: Progress["stage"],
  items: readonly T[],
  report: (progress: Progress) => void,
  run: (item: T) => Promise<R>,
): Promise<R[]> {
  let done = 0;
  report({ stage, done, total: items.length });
  return Promise.all(
    items.map(async (item) => {
      const result = await run(item);
      done += 1;
      report({ stage, done, total: items.length });
      return result;
    }),
  );
}
