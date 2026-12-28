import { linesOf, type Codebase, type Document, type Location } from "../domain/codebase.ts";

/** Numbered lines, so that the model can point to line numbers. */
export function numbered(text: string, first: number): string {
  return text
    .split("\n")
    .map((line, index) => `${first + index}\t${line}`)
    .join("\n");
}

/** Repository documents shown to the model as context for one Rule. */
export function documentsBlock(documents: readonly Document[]): string {
  if (documents.length === 0) return "## 仓库文档\n（没有）";
  return ["## 仓库文档", ...documents.map(({ path, text }) => `<document path="${path}">\n${text}\n</document>`)].join("\n\n");
}

/** The full code of one symbol, or a file, with line numbers. */
export function codeOf(codebase: Codebase, location: Location): string {
  const file = codebase.files.find((candidate) => candidate.path === (location.includes("#") ? location.slice(0, location.indexOf("#")) : location));
  if (file === undefined) return "（代码不存在）";
  if (!location.includes("#")) return `## 文件 ${file.path}\n${numbered(file.text, 1)}`;
  const symbols = codebase.symbols.filter((symbol) => symbol.location === location);
  if (symbols.length === 0) return `## ${location}\n（符号不存在）`;
  return [
    `## ${location}`,
    ...symbols.map(({ startLine, endLine, signature }) => {
      const header = `签名：${signature.replace(/\s+/g, " ").trim()}`;
      return `${header}\n${numbered(linesOf(file.text, startLine, endLine), startLine)}`;
    }),
  ].join("\n\n");
}

/** Lines elsewhere that use a symbol, enough to see how callers rely on it. */
export function usesOf(codebase: Codebase, location: Location, limit = 40): string {
  const uses = codebase.references.filter(({ target, test }) => target === location && !test);
  const lines = [...new Set(uses.map(({ file, line }) => `${file}:${line}`))];
  const shown = lines.slice(0, limit).map((place) => {
    const [file = "", line = "1"] = place.split(":");
    const text = codebase.files.find(({ path }) => path === file)?.text ?? "";
    return `${place}  ${linesOf(text, Number(line), Number(line)).trim()}`;
  });
  return `## 外部的使用处（共 ${lines.length} 行${lines.length > shown.length ? `，只列出 ${shown.length} 行` : ""}）\n${shown.join("\n") || "（没有）"}`;
}
