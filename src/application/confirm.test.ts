import assert from "node:assert/strict";
import test from "node:test";
import { FEW_NOMINATIONS_ONE_VOTE } from "../domain/confirmation.ts";
import type { RuleMeta } from "../domain/rule.ts";
import type { Reviewer } from "./llm/reviewer.ts";
import { confirm, type Inquiry } from "./confirm.ts";

const rule: RuleMeta = { id: "naming/example", category: "naming", severity: "must-fix", meaning: "示例规则" };
const target = { location: "src/a.ts" };
const inquiry: Inquiry = { question: () => "规则与代码", target, rule, isOfChange: false, resolve: (location) => location };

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
    inquiry,
  );
  assert.equal(result.failure, undefined);
  assert.equal(result.accepted.length, 1);
  assert.equal(result.accepted[0]?.candidate.rule, rule.id);
  assert.deepEqual(result.accepted[0]?.confirmation, { kind: "nominate-vote", votes: { for: 2, of: 2 } }, "the third vote could change nothing");
});

test("nominate-vote rejects after enough no votes", async () => {
  const result = await confirm(
    { kind: "nominate-vote", nominations: 1, votes: 3, needed: 2 },
    reviewer(false),
    inquiry,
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
  const result = await confirm({ kind: "single" }, fake, inquiry);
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
    { kind: "single" }, answering(["src/b.ts", undefined, "src/a.ts"]), { ...inquiry, subject: "other-place" },
  );
  assert.deepEqual(pair.accepted.map(({ candidate }) => candidate.target), ["src/b.ts"]);

  const concept = await confirm(
    { kind: "single" }, answering(["订单"]), { ...inquiry, target: { location: "./" }, subject: "concept" },
  );
  assert.deepEqual(concept.accepted.map(({ candidate }) => [candidate.location, candidate.target]), [["./", "订单"]]);
});

test("symbols asked about together are nominated in one question and voted on one by one", async () => {
  const symbols = ["src/a.ts#one", "src/a.ts#two"];
  const questions: { question: string; turn: string }[] = [];
  const fake = {
    ask: async (question: string, turn: string) => {
      questions.push({ question, turn });
      if (!turn.startsWith("nomination")) return { refutation: "", holds: true, fixIsHarmful: false, reason: "" };
      return {
        candidates: [...symbols, "src/a.ts#unasked", "src/a.ts"].map((location) => ({
          location, lines: [], problem: "问题", cost: "代价", fix: "修复",
        })),
      };
    },
  } as unknown as Reviewer;
  const result = await confirm(
    { kind: "nominate-vote", nominations: 1, votes: 1, needed: 1 },
    fake,
    { ...inquiry, question: ({ location }) => `代码 ${location}。`, target: { location: "src/a.ts", symbols } },
  );
  assert.deepEqual(result.accepted.map(({ candidate }) => candidate.location), symbols);
  const [nomination, ...votes] = questions.map(({ question }) => question);
  assert.match(nomination ?? "", /代码 src\/a\.ts。[^]*- src\/a\.ts#one\n- src\/a\.ts#two/);
  assert.deepEqual(votes.map((question) => question.split("。")[0]), symbols.map((symbol) => `代码 ${symbol}`));
});

test("one vote decides where one is enough", async () => {
  for (const holds of [true, false]) {
    const { accepted } = await confirm(FEW_NOMINATIONS_ONE_VOTE, reviewer(holds), inquiry);
    assert.deepEqual(accepted.map(({ confirmation }) => confirmation), holds ? [{ kind: "nominate-vote", votes: { for: 1, of: 1 } }] : []);
  }
});

test("a method written without its type, or a concept in another case, is the same candidate", async () => {
  const answers = [
    { location: "src/a.ts#run", target: "src/b.ts#Work.start" },
    { location: "src/a.ts#Client.run", target: "src/b.ts#start" },
  ];
  const asking = (given: typeof answers): Reviewer =>
    ({
      ask: async (_question: string, turn: string) =>
        turn.startsWith("nomination")
          ? { candidates: [{ ...given[Number(turn.split(" ")[1])], lines: [], problem: "问题", cost: "代价", fix: "修复" }] }
          : { refutation: "", holds: true, fixIsHarmful: false, reason: "" },
    }) as unknown as Reviewer;
  const exact: Record<string, string> = { "src/a.ts#run": "src/a.ts#Client.run", "src/b.ts#start": "src/b.ts#Work.start" };
  const pair = await confirm(FEW_NOMINATIONS_ONE_VOTE, asking(answers), {
    ...inquiry,
    target: { location: "src/a.ts", symbols: ["src/a.ts#Client.run"] },
    subject: "other-place",
    resolve: (location) => exact[location] ?? location,
  });
  assert.deepEqual(pair.accepted.map(({ candidate }) => [candidate.location, candidate.target]), [["src/a.ts#Client.run", "src/b.ts#Work.start"]]);

  const concept = await confirm(
    FEW_NOMINATIONS_ONE_VOTE,
    asking([{ location: "./", target: "subnet index" }, { location: "./", target: "Subnet index" }]),
    { ...inquiry, target: { location: "./" }, subject: "concept" },
  );
  assert.deepEqual(concept.accepted.map(({ candidate }) => candidate.target), ["subnet index"]);
});

test("a real problem with a harmful fix is reported only with the fix a voter gave instead", async () => {
  const voting = (betterFix: string | undefined, holds = true): Reviewer =>
    ({
      ask: async (_question: string, turn: string) =>
        turn.startsWith("nomination")
          ? { candidates: [{ location: "src/a.ts", lines: [], problem: "问题", cost: "代价", fix: "有害的修复" }] }
          : { refutation: "", holds, fixIsHarmful: true, betterFix, reason: "" },
    }) as unknown as Reviewer;
  const fixes = async (fake: Reviewer) =>
    (await confirm(FEW_NOMINATIONS_ONE_VOTE, fake, inquiry)).accepted.map(({ candidate }) => candidate.fix);
  assert.deepEqual(await fixes(voting("可行的修复")), ["可行的修复"]);
  assert.deepEqual(await fixes(voting(" ")), []);
  assert.deepEqual(await fixes(voting(undefined)), []);
  assert.deepEqual(await fixes(voting("可行的修复", false)), []);
});
