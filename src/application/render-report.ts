import { identityOf } from "../domain/finding.ts";
import type { Report, Reported } from "../domain/report.ts";
import type { RuleId } from "../domain/rule.ts";
import { RULES } from "../rules/registry.ts";
import type { RuleModule } from "../rules/types.ts";

/** The report as Markdown, for people. The JSON is the authority. */
export function renderReport(report: Report, rules: readonly RuleModule[] = RULES): string {
  const { findings, gone, unchecked, rootCauses, gaps, notices } = report;
  const severityOf = (rule: RuleId): string => rules.find(({ meta }) => meta.id === rule)?.meta.severity ?? "optional";
  const mustFix = findings.filter(({ rule }) => severityOf(rule) === "must-fix");
  const optional = findings.filter(({ rule }) => severityOf(rule) === "optional");
  const isNew = findings.filter(({ status }) => status === "new").length;

  return [
    `# ${report.kind === "full" ? "Lint" : "Change lint"}`,
    [
      `提交 \`${report.commit}\`${report.base === undefined ? "" : `，相对于 \`${report.base}\``}，完成于 ${report.finishedAt}。`,
      `共 ${findings.length} 条 Finding：Must-fix ${mustFix.length}，Optional ${optional.length}；新出现 ${isNew}，仍存在 ${findings.length - isNew}，已消失 ${gone.length}，被豁免 ${report.exempted}。`,
      ...(gaps.length > 0 ? [`**有 ${gaps.length} 处没查完整，见“没查的部分”。没列出不代表没问题。**`] : []),
    ].join("\n\n"),
    ...notices.map((notice) => `> ${notice}`),
    ...section("各规则的数量", countsOf(findings)),
    ...section("Must-fix", mustFix.map(describe)),
    ...section("Optional", optional.map(describe)),
    ...section(
      "同一根因",
      rootCauses.map(({ summary, findings: members }) => `- ${summary}\n${members.map((id) => `  - \`${id}\``).join("\n")}`),
    ),
    ...section(
      "已消失",
      gone.map(
        ({ finding, because }) =>
          `- \`${identityOf(finding)}\`：${because === "code-changed" ? "代码已改" : "代码未变，仅判断改变"}`,
      ),
    ),
    ...section("上次报告过、这次没能复查", unchecked.map((finding) => `- \`${identityOf(finding)}\`：${finding.problem}`)),
    ...section(
      "没查的部分",
      gaps.map(({ rule, scope, reason }) => `- ${rule === undefined ? "" : `[${rule}] `}${scope}：${reason}`),
    ),
    "",
  ].join("\n\n");
}

function section(title: string, items: readonly string[]): string[] {
  return items.length === 0 ? [] : [`## ${title}`, items.join(items[0]?.startsWith("-") ? "\n" : "\n\n")];
}

function countsOf(findings: readonly Reported[]): string[] {
  return [...Map.groupBy(findings, ({ rule }) => rule)].map(([rule, group]) => `- \`${rule}\`：${group.length}`);
}

function describe(finding: Reported): string {
  const { rule, location, target, lines, problem, cost, fix, confirmation, fingerprint, status } = finding;
  const exemption = JSON.stringify({ rule, location, ...(target === undefined ? {} : { target }), reason: "", fingerprint });
  const confirmationText =
    confirmation.kind === "program"
      ? "程序判定"
      : confirmation.kind === "single"
        ? "单次 LLM 判断"
        : `${confirmation.votes.of} 票中 ${confirmation.votes.for} 票赞成`;
  return [
    `### ${problem}`,
    [
      `- 位置：\`${location}\`${lines.length > 0 ? `，第 ${lines.join("、")} 行` : ""}`,
      `- 规则：\`${rule}\`（${status === "new" ? "新出现" : "仍存在"}，${confirmationText}）`,
      `- 代价：${cost}`,
      `- 修复方向：${fix}`,
      `- 不认同时，补上理由后加入 exemptions.json：\`${exemption}\``,
    ].join("\n"),
  ].join("\n\n");
}
