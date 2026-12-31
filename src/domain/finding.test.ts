import assert from "node:assert/strict";
import test from "node:test";
import { asOrderedPair, identityOf, mergeCandidates, mergeFindings, type Candidate, type Finding } from "./finding.ts";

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

test("a pair seen from both sides is one finding, unless one side must stay where it was seen", () => {
  const seenFrom = (location: string, target: string): Finding => ({
    ...candidate({ location, target }), confirmation: { kind: "single" }, fingerprint: `of ${location}`,
  });
  const both = [seenFrom("src/a.ts#f", "src/b.ts#g"), seenFrom("src/b.ts#g", "src/a.ts#f")];
  const merged = mergeFindings(both.map((finding) => asOrderedPair(finding, (location) => `of ${location}`)));
  assert.deepEqual(merged.map(({ location, target, fingerprint }) => [location, target, fingerprint]), [
    ["src/a.ts#f", "src/b.ts#g", "of src/a.ts#f"],
  ]);
  const pinned = seenFrom("src/b.ts#g", "src/a.ts#f");
  assert.equal(asOrderedPair(pinned, () => undefined), pinned);
});
