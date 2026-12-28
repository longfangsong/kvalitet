import assert from "node:assert/strict";
import test from "node:test";
import { identityOf, mergeCandidates, type Candidate } from "./finding.ts";

function candidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    rule: "naming/vague",
    location: "src/a.ts#value",
    lines: [3],
    problem: "名字含糊",
    cost: "读者需要看实现",
    fix: "改成具体名字",
    ...overrides,
  };
}

test("identity is the rule and the place, not the wording", () => {
  assert.equal(identityOf(candidate()), identityOf(candidate({ problem: "换一种说法" })));
  assert.notEqual(identityOf(candidate()), identityOf(candidate({ location: "src/a.ts#other" })));
});

test("merging keeps one candidate per identity and collects every line", () => {
  const merged = mergeCandidates([candidate({ lines: [3] }), candidate({ lines: [9], problem: "另一种说法" })]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0]?.lines, [3, 9]);
});
