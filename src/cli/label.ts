import { createInterface } from "node:readline/promises";
import { ACCURACY_NEEDED, accuracyByCategory, isLabelled, type Label } from "../domain/evaluation.ts";
import type { Report } from "../domain/report.ts";
import { ruleById } from "../rules/registry.ts";

/** Goes through the findings nobody has judged yet, saving after each, so that it can be left at any time. */
export async function label(report: Report, labels: Label[], save: (labels: Label[]) => void): Promise<void> {
  const open = report.findings.filter((finding) => !isLabelled(labels, finding));
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answers = terminal[Symbol.asyncIterator]();
  const ask = async (question: string): Promise<string | undefined> => {
    process.stdout.write(question);
    const { value, done } = await answers.next();
    return done === true ? undefined : value.trim();
  };

  try {
    for (const [index, finding] of open.entries()) {
      const { rule, location, target, lines, problem, cost, fix, fingerprint } = finding;
      console.log(`\n[${index + 1}/${open.length}] ${rule}\n${location}${lines.length > 0 ? `:${lines.join(",")}` : ""}`);
      console.log(`问题：${problem}\n代价：${cost}\n修复：${fix}`);
      const answer = await ask("值得改吗？ y 认同 / n 不认同 / s 跳过 / q 退出：");
      if (answer === undefined || answer === "q") break;
      if (answer !== "y" && answer !== "n") continue;
      const reason = answer === "n" ? await ask("为什么（可留空）：") : undefined;
      labels.push({
        rule,
        location,
        ...(target === undefined ? {} : { target }),
        fingerprint,
        commit: report.commit,
        agreed: answer === "y",
        ...(reason ? { reason } : {}),
      });
      save(labels);
    }
  } finally {
    terminal.close();
  }
  console.log(`\n${describeAccuracy(labels)}`);
}

export function describeAccuracy(labels: readonly Label[]): string {
  const lines = [...accuracyByCategory(labels, (rule) => ruleById(rule)?.meta.category)].map(
    ([category, { agreed, labelled }]) => {
      const share = agreed / labelled;
      return `${category}：${agreed}/${labelled}（${Math.round(share * 100)}%）${share < ACCURACY_NEEDED ? "，未达标" : ""}`;
    },
  );
  return lines.length === 0 ? "还没有标注。" : `认同率（目标 ${ACCURACY_NEEDED * 100}%）\n${lines.join("\n")}`;
}
