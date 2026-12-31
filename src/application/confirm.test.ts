import assert from "node:assert/strict";
import test from "node:test";
import type { RuleMeta } from "../domain/rule.ts";
import type { Reviewer } from "./llm/reviewer.ts";
import { confirm } from "./confirm.ts";

const rule: RuleMeta = { id: "naming/example", category: "naming", severity: "must-fix", meaning: "示例规则" };
const target = { location: "src/a.ts" };

function reviewer(holds: boolean): Reviewer {
  return {
    ask: async (_question: string, turn: string) => {
      if (turn.startsWith("nomination") || turn === "single") {
        return { candidates: [{ location: "src/a.ts", lines: [1], problem: "问题", cost: "代价", fix: "修复" }] };
      }
      return { refutation: "反驳", holds, fixIsHarmful: false, reason: "结论" };
    },
  } as unknown as Reviewer;
}

test("nominate-vote merges nominations and accepts a candidate with enough votes", async () => {
  const result = await confirm(
    { kind: "nominate-vote", nominations: 2, votes: 3, needed: 2 },
    reviewer(true),
    "规则与代码",
    target,
    rule,
    false,
  );
  assert.equal(result.failure, undefined);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.accepted[0]?.candidate.rule, rule.id);
  assert.deepEqual(result.accepted[0]?.confirmation, { kind: "nominate-vote", votes: { for: 3, of: 3 } });
});

test("nominate-vote rejects after enough no votes", async () => {
  const result = await confirm(
    { kind: "nominate-vote", nominations: 1, votes: 3, needed: 2 },
    reviewer(false),
    "规则与代码",
    target,
    rule,
    false,
  );
  assert.equal(result.accepted.length, 0);
});

test("single accepts candidates inside the target scope and drops those outside", async () => {
  const fake = {
    ask: async () => ({
      candidates: [
        { location: "src/a.ts", lines: [], problem: "问题", cost: "代价", fix: "修复" },
        { location: "src/other.ts", lines: [], problem: "问题", cost: "代价", fix: "修复" },
      ],
    }),
  } as unknown as Reviewer;
  const result = await confirm({ kind: "single" }, fake, "规则与代码", target, rule, false);
  assert.deepEqual(result.accepted.map(({ candidate }) => candidate.location), ["src/a.ts"]);
  assert.deepEqual(result.accepted[0]?.confirmation, { kind: "single" });
});

test("a rule about another place or a concept gets it as the finding's target, and drops answers without it", async () => {
  const answering = (targets: (string | undefined)[]): Reviewer =>
    ({
      ask: async (question: string) => {
        assert.match(question, /每条还必须有 target/);
        return {
          candidates: targets.map((other) => ({
            location: "src/a.ts", target: other, lines: [], problem: "问题", cost: "代价", fix: "修复",
          })),
        };
      },
    }) as unknown as Reviewer;
  const pair = await confirm(
    { kind: "single" }, answering(["src/b.ts", undefined, "src/a.ts"]), "规则", target, rule, false, "other-place",
  );
  assert.deepEqual(pair.accepted.map(({ candidate }) => candidate.target), ["src/b.ts"]);

  const concept = await confirm(
    { kind: "single" }, answering(["订单"]), "规则", { location: "./" }, rule, false, "concept",
  );
  assert.deepEqual(concept.accepted.map(({ candidate }) => [candidate.location, candidate.target]), [["./", "订单"]]);
});
