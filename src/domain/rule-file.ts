import type { Category, RuleMeta, Severity } from "./rule.ts";

/** Parses a `rule.md`: simple `key: value` frontmatter, then the requirement text as the body. */
export function parseRuleFile(text: string, category: Category): RuleMeta {
  const lines = text.split("\n");
  if (lines[0]?.trim() !== "---") throw new Error("rule.md 必须以 --- 开头");
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
  if (end === -1) throw new Error("rule.md 的 frontmatter 没有结束的 ---");

  const fields = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    if (line.trim() === "") continue;
    const colon = line.indexOf(":");
    if (colon === -1) throw new Error(`rule.md 的 frontmatter 行无法解析：${line}`);
    const key = line.slice(0, colon).trim();
    const value = line.slice(colon + 1).trim();
    if (fields.has(key)) throw new Error(`rule.md 的 frontmatter 重复了 ${key}`);
    fields.set(key, value);
  }

  const id = required(fields, "id");
  if (!/^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/.test(id)) throw new Error(`rule.md 的 id 不合法：${id}`);
  if (!id.startsWith(`${category}/`)) throw new Error(`rule.md 的 id ${id} 不属于 ${category} 类别`);

  const severity = severityOf(required(fields, "severity"));
  const meaning = lines.slice(end + 1).join("\n").trim();
  if (meaning === "") throw new Error("rule.md 缺少正文");
  return { id, category, severity, meaning };
}

function required(fields: ReadonlyMap<string, string>, key: string): string {
  const value = fields.get(key);
  if (value === undefined || value === "") throw new Error(`rule.md 的 frontmatter 缺少 ${key}`);
  return value;
}

function severityOf(value: string): Severity {
  if (value === "must-fix" || value === "optional") return value;
  throw new Error(`rule.md 的 severity 只能是 must-fix 或 optional：${value}`);
}
