import assert from "node:assert/strict";
import { test } from "node:test";
import { accuracyByCategory, stabilityOf } from "./evaluation.ts";
import type { Finding } from "./finding.ts";
import { avoidedWordsIn, termsOf } from "./glossary.ts";
import { layerOf, type LayerMap } from "./layer-map.ts";
import { compareWithPrevious } from "./report.ts";
import { verdictOn } from "./voting.ts";

const finding = (location: string, fingerprint = "same"): Finding => ({
  rule: "naming/vague",
  location,
  lines: [],
  problem: "",
  cost: "",
  fix: "",
  fingerprint,
});

test("four of five votes are needed, and two against settle it early", () => {
  assert.equal(verdictOn([true, true, true, true, false]), "accepted");
  assert.equal(verdictOn([true, true, true, false, false]), "rejected");
  assert.equal(verdictOn([false, false]), "rejected");
  assert.equal(verdictOn([true, true, true]), "undecided");
});

test("a finding that is gone tells whether the code or only the judgement changed", () => {
  const previous = ["kept", "fixed", "removed", "reconsidered", "skipped"].map((location) => finding(location));
  const now: Record<string, string> = { kept: "same", fixed: "other", reconsidered: "same", skipped: "same" };
  const { findings, gone, unchecked } = compareWithPrevious([finding("kept"), finding("brand-new")], previous, {
    fingerprint: (location) => now[location],
    wasChecked: ({ location }) => location !== "skipped",
  });
  assert.deepEqual(findings.map(({ location, status }) => [location, status]), [
    ["brand-new", "new"],
    ["kept", "persisting"],
  ]);
  assert.deepEqual(gone.map(({ finding: { location }, because }) => [location, because]), [
    ["fixed", "code-changed"],
    ["removed", "code-changed"],
    ["reconsidered", "judgement-changed"],
  ]);
  assert.deepEqual(unchecked.map(({ location }) => location), ["skipped"]);
});

test("stability is the share of findings both runs made, however they are worded", () => {
  const reworded = { ...finding("a"), problem: "in other words" };
  assert.equal(stabilityOf([finding("a"), finding("b")], [reworded]), 0.5);
  assert.equal(stabilityOf([], []), 1);
});

test("accuracy is kept apart by category", () => {
  const label = { location: "", fingerprint: "", commit: "" };
  const accuracy = accuracyByCategory([
    { ...label, rule: "layer/misplaced", agreed: true },
    { ...label, rule: "layout/mixed-kinds", agreed: false },
    { ...label, rule: "naming/vague", agreed: true },
  ]);
  assert.deepEqual([...accuracy], [
    ["layering", { agreed: 1, labelled: 2 }],
    ["naming", { agreed: 1, labelled: 1 }],
  ]);
});

test("avoided words are found as whole words, and remarks in the glossary are not words", () => {
  const terms = termsOf([
    { path: "CONTEXT.md", text: "**Work**:\n一条记录。\n_Avoid_: task、job、issue（那是 GitHub 上的东西）\n\n**Machine**:\nA host.\n_Avoid_: Node, host" },
  ]);
  assert.deepEqual(terms[0], { name: "Work", avoid: ["task", "job", "issue"] });
  assert.deepEqual(avoidedWordsIn("startJobQueue", terms), [{ word: "job", term: "Work" }]);
  assert.deepEqual(avoidedWordsIn("host_name", terms), [{ word: "host", term: "Machine" }]);
  assert.deepEqual(avoidedWordsIn("hostile", terms), []);
});

test("the innermost layer path wins, and a name that merely starts alike is not inside", () => {
  const layer = (path: string) => ({ paths: [path], mayUse: [], externalPackages: true });
  const map: LayerMap = { reviewed: true, documents: {}, exceptions: [], layers: { app: layer("src"), domain: layer("src/domain") } };
  assert.equal(layerOf(map, "src/domain/a.ts#A"), "domain");
  assert.equal(layerOf(map, "src/domain.rs"), "app");
  assert.equal(layerOf(map, "crates/x.rs"), undefined);
});
