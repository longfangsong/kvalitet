import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { copySample, discard, type SAMPLES } from "../../evals/sample.ts";
import { readLayerMap, type EvaluationInput, type Report } from "../index.ts";
import type { Reply } from "./fake-pi.ts";

const temporary: string[] = [];
process.on("exit", () => temporary.forEach(discard));

/** A sample repository that goes away when the test file is done. */
export function sampleRepository(name: (typeof SAMPLES)[number]): string {
  const root = copySample(name);
  temporary.push(root);
  return root;
}

export function inputFor(root: string, extra: Partial<EvaluationInput> = {}): EvaluationInput {
  const workDir = mkdtempSync(path.join(tmpdir(), "kvalitet-test-work-"));
  temporary.push(workDir);
  const layerMap = readLayerMap(path.join(root, ".kvalitet/layer-map.json"));
  return { root, workDir, layerMap, model: "fake", concurrency: 6, ...extra };
}

/** For tests that need the whole course of an evaluation but not every topic; each question starts a process. */
export const ONLY_NAMING = { disabledTopics: ["depth", "reinvention", "layout", "concepts"] } satisfies Partial<EvaluationInput>;

export const nominated = (rule: string, location: string) => ({
  candidates: [{ rule, location, lines: [9], problem: `suspect ${location}`, cost: "cost", fix: "fix" }],
});

export const vote = (holds: boolean, fixIsHarmful = false) => ({ refutation: "r", holds, fixIsHarmful, reason: "r" });

/** A planted problem: a getter that deletes what it reads. */
export const GET_ORDER = "src/infra/order-file.ts#getOrder";

export const nominateGetOrder: Reply = {
  when: ["## 文件 src/infra/order-file.ts", "naming/misleading", "location 只能从这里选"],
  answer: nominated("naming/misleading", GET_ORDER),
};

export const approveGetOrder: Reply = { when: [`位置：${GET_ORDER}`], answer: vote(true) };

export const rulesIn = (report: Report): string[] => report.findings.map(({ rule, location }) => `${rule} ${location}`);
