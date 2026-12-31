import {
  directoriesOf,
  fileOf,
  isDirectory,
  isEntryFile,
  linesOf,
  overlaps,
  parentOf,
  type Codebase,
  type CodeSymbol,
  type Document,
  type LineRange,
  type Location,
} from "../domain/codebase.ts";
import { avoidedWordsIn, termsOf } from "../domain/glossary.ts";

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
  return ["## 仓库文档", ...documents.map(({ path, text }) => `<document path="${path}">\n${text}\n</document>`),].join("\n\n");
}

/** Conventions, glossaries and decisions, leaving out dependency manifests. */
export function backgroundDocuments(codebase: Codebase, options: { glossary?: boolean } = {}): string {
  const documents = [
    ...codebase.conventions,
    ...(options.glossary === false ? [] : codebase.glossaries),
    ...codebase.decisions,
  ];
  return documentsBlock(documents);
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
export function usesOf(codebase: Codebase, location: Location, options: { test?: boolean } = {}, limit = 40): string {
  const uses = codebase.references.filter(({ target, test }) => target === location && (options.test === true || !test));
  const lines = [...new Set(uses.map(({ file, line }) => `${file}:${line}`))];
  const shown = lines.slice(0, limit).map((place) => {
    const [file = "", line = "1"] = place.split(":");
    const text = codebase.files.find(({ path }) => path === file)?.text ?? "";
    return `${place}  ${linesOf(text, Number(line), Number(line)).trim()}`;
  });
  return `## 外部的使用处（共 ${lines.length} 行${lines.length > shown.length ? `，只列出 ${shown.length} 行` : ""}）\n${shown.join("\n") || "（没有）"}`;
}

/** What a file contains: numbered text, symbols, and optionally who uses them. */
export function fileEvidence(
  codebase: Codebase,
  path: string,
  options: { uses?: boolean; avoidedTerms?: boolean } = {},
): string {
  const file = codebase.files.find((candidate) => candidate.path === path);
  const symbols = codebase.symbols.filter((symbol) => symbol.file === path && symbol.kind !== "constant");
  const terms = options.avoidedTerms === true ? termsOf(codebase.glossaries) : [];
  const entries = symbols.map((symbol) => {
    const line = `- ${symbol.location}（${symbol.kind}，第 ${symbol.startLine} 行${symbol.test ? "，测试" : ""}${symbol.exported ? "，导出" : ""}）`;
    if (terms.length === 0) return line;
    const words = avoidedWordsIn(symbol.name, terms);
    const hints = words.map(({ word, term }) => `含有“${word}”，术语表在“${term}”下要避免它`);
    return hints.length > 0 ? `${line} 线索：${hints.join("；")}` : line;
  });
  return [
    `## 文件 ${path}`,
    numbered(file?.text ?? "", 1),
    "## 其中的符号",
    entries.join("\n") || "（没有）",
    ...(options.uses === true ? [usesByOthers(codebase, [path, ...symbols.map(({ location }) => location)])] : []),
  ].join("\n\n");
}

const NO_CLONES = "（工具没有找到；写法不同但功能相同的，请对照全库签名）";

/** Everything around one symbol: file head, full body, callers, clones and optionally all signatures. */
export function symbolEvidence(
  codebase: Codebase,
  location: Location,
  options: { clones?: boolean; signatures?: boolean } = {},
): string {
  const symbols = codebase.symbols.filter((symbol) => symbol.location === location);
  const file = codebase.files.find(({ path }) => path === fileOf(location));
  const clones = codebase.clones.flatMap(({ first, second }) => {
    if (symbols.some((symbol) => overlaps(symbol, first))) return [second];
    return symbols.some((symbol) => overlaps(symbol, second)) ? [first] : [];
  });
  return [
    `## ${location}`,
    `文件开头：\n${numbered(linesOf(file?.text ?? "", 1, 30), 1)}`,
    ...symbols.map(({ startLine, endLine }) => numbered(linesOf(file?.text ?? "", startLine, endLine), startLine)),
    `使用者：${users(codebase, location)}`,
    ...(options.clones === true
      ? [
          "## 仓库内相近的代码",
          clones.map((clone) => excerpt(codebase, clone)).join("\n\n") || NO_CLONES,
        ]
      : []),
    ...(options.signatures === true ? [allSignatures(codebase)] : []),
  ].join("\n\n");
}

/** Code elsewhere that looks like code in this file, both sides shown so that each pair can be told to a symbol. */
export function fileClones(codebase: Codebase, path: string): string {
  const pairs = codebase.clones
    .filter(({ first, second }) => first.file === path || second.file === path)
    .map(({ first, second }) => `${excerpt(codebase, first)}\n与\n${excerpt(codebase, second)}`);
  return `## 仓库内相近的代码\n${pairs.join("\n\n") || NO_CLONES}`;
}

/** A directory: direct children, references between them, entry file and external users. */
export function directoryEvidence(codebase: Codebase, directory: Location): string {
  const directories = directoriesOf(codebase.files);
  const children = directories.get(directory) ?? [];
  const entry = children.find(isEntryFile);
  return [
    `## 目录 ${directory}`,
    ...children.map((child) => childEvidence(codebase, child)),
    `## 直接子项之间的引用\n${usesAmong(codebase, children)}`,
    ...(entry === undefined
      ? []
      : [`## 入口文件 ${entry}\n${numbered(codebase.files.find(({ path }) => path === entry)?.text ?? "", 1)}`]),
    usesByOthers(
      codebase,
      [...new Set(codebase.references.map(({ target }) => target))].filter((target) => target.startsWith(directory)),
    ),
  ].join("\n\n");
}

/** The tree of directories, for judging names or layers against each other. */
export function directoryTree(codebase: Codebase): string {
  return [...directoriesOf(codebase.files)]
    .map(([directory, children]) => `${directory}\n${children.map((child) => `  ${child}`).join("\n")}`)
    .join("\n");
}

/** The repository's files and symbols, grouped by directory. */
export function repositoryOverview(codebase: Codebase): string {
  const directories = directoriesOf(codebase.files);
  const symbolsIn = Map.groupBy(codebase.symbols.filter(({ test }) => !test), (symbol) => symbol.file);
  const parts = [...directories].map(([directory, children]) => {
    const files = children.filter((child) => !isDirectory(child));
    const listed = files.map((path) => {
      const symbols = (symbolsIn.get(path) ?? []).map(({ name, kind }) => `${kind} ${name}`).join("、");
      return `- ${path}${symbols === "" ? "" : `：${symbols}`}`;
    });
    return `### ${directory}\n${listed.join("\n") || "（没有直接文件）"}`;
  });
  return ["## 目录与文件", ...parts].join("\n\n");
}

function childEvidence(codebase: Codebase, child: Location): string {
  const files = isDirectory(child)
    ? codebase.files.filter(({ path, test }) => !test && path.startsWith(child))
    : codebase.files.filter(({ path }) => path === child);
  const contents = files.map((file) => {
    const symbols = codebase.symbols.filter(({ file: path, test, kind }) => path === file.path && !test && kind !== "method");
    const head = linesOf(file.text, 1, 8);
    return `${isDirectory(child) ? `${file.path}\n` : ""}${head}\n…\n${symbols.map(({ signature }) => `  ${oneLine(signature)}`).join("\n")}`;
  });
  return `### ${child}\n${contents.join("\n")}`;
}

function usesAmong(codebase: Codebase, children: readonly Location[]): string {
  const ownerOf = (location: Location): Location | undefined =>
    children.find((child) => (isDirectory(child) ? location.startsWith(child) : fileOf(location) === child));
  const pairs = new Map<string, number>();
  for (const { file, target, test } of codebase.references) {
    const [from, to] = [ownerOf(file), ownerOf(target)];
    if (test || from === undefined || to === undefined || from === to) continue;
    const pair = `- ${from} 使用 ${to}`;
    pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
  }
  return [...pairs].map(([pair, count]) => `${pair}（${count} 处）`).join("\n") || "（没有）";
}

/** Lines elsewhere that use any of these places. */
export function usesByOthers(codebase: Codebase, places: readonly Location[], limit = 40): string {
  const inside = new Set(places.map(fileOf));
  const uses = codebase.references.filter(
    ({ file, target, test }) => !test && !inside.has(file) && places.some((place) => target === place || target.startsWith(`${place}#`)),
  );
  const lines = new Set(uses.map(({ file, line }) => `${file}:${line}`));
  const shown = [...lines].slice(0, limit).map((place) => {
    const [file = "", line = "1"] = place.split(":");
    const text = codebase.files.find(({ path }) => path === file)?.text ?? "";
    return `${place}  ${linesOf(text, Number(line), Number(line)).trim()}`;
  });
  return `## 外部的使用处（共 ${lines.size} 行${lines.size > shown.length ? `，只列出 ${shown.length} 行` : ""}）\n${shown.join("\n") || "（没有）"}`;
}

function users(codebase: Codebase, location: Location): string {
  const uses = codebase.references.filter(({ target, test }) => target === location && !test);
  const inTests = codebase.references.filter(({ target, test }) => target === location && test).length;
  const files = Map.groupBy(uses, ({ file }) => file);
  const listed = [...files].map(([file, group]) => `${file}（${group.length} 处）`).join("、") || "无";
  return inTests > 0 ? `${listed}；另有测试 ${inTests} 处` : listed;
}

/** Every production function, for finding one that does the same in another way. */
export function allSignatures(codebase: Codebase): string {
  const signatures = codebase.symbols
    .filter(({ kind, test }) => !test && (kind === "function" || kind === "method"))
    .map(({ location, signature }) => `${location}  ${oneLine(signature)}`);
  return `## 全库函数签名\n${signatures.join("\n")}`;
}

function excerpt(codebase: Codebase, { file, startLine, endLine }: LineRange): string {
  const text = codebase.files.find(({ path }) => path === file)?.text ?? "";
  return `${file}\n${numbered(linesOf(text, startLine, endLine), startLine)}`;
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").slice(0, 240);
}

/** Symbols inside one file, excluding constants. */
export function symbolsInFile(codebase: Codebase, path: string): CodeSymbol[] {
  return codebase.symbols.filter((symbol) => symbol.file === path && symbol.kind !== "constant");
}

export { isDirectory, parentOf };
