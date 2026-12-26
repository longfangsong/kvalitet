import type { Change } from "../../domain/change.ts";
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
  type LineRange,
  type Location,
  type Reference,
} from "../../domain/codebase.ts";
import { avoidedWordsIn, termsOf, type Term } from "../../domain/glossary.ts";
import { layerOf, type LayerMap } from "../../domain/layer-map.ts";
import type { Topic } from "../../domain/rule.ts";

/** Writes down what a reviewer needs to see to judge a place: the code, who uses it, and what the documents say. */
export class Evidence {
  readonly #codebase: Codebase;
  readonly #map: LayerMap | undefined;
  readonly #change: Change | undefined;
  readonly #symbolsIn: Map<string, CodeSymbol[]>;
  readonly #usesOf: Map<Location, Reference[]>;
  readonly #directories: Map<Location, Location[]>;
  readonly #terms: Term[];

  constructor(codebase: Codebase, map: LayerMap | undefined, change: Change | undefined) {
    this.#codebase = codebase;
    this.#map = map;
    this.#change = change;
    this.#symbolsIn = Map.groupBy(codebase.symbols, (symbol) => symbol.file);
    this.#usesOf = Map.groupBy(codebase.references, (reference) => reference.target);
    this.#directories = directoriesOf(codebase.files);
    this.#terms = termsOf(codebase.glossaries);
  }

  /** What holds for the whole codebase. It is the same for every place, so that the model can cache it. */
  background(topic: Topic): string {
    const { conventions, glossaries, decisions, manifests } = this.#codebase;
    const documents = [
      ...conventions,
      ...(topic === "naming" || topic === "concepts" ? glossaries : []),
      ...(topic === "reinvention" ? manifests : []),
    ];
    return [
      "## 仓库文档",
      "仓库自己的文档可以细化或推翻通用规则，冲突时以文档为准；文档写明的例外和理由不算问题。",
      ...documents.map(({ path, text }) => `<document path="${path}">\n${text}\n</document>`),
      ...(topic === "naming" && glossaries.length === 0 ? ["（没有术语表：与术语表有关的规则不适用。）"] : []),
      ...(decisions.length > 0
        ? [`设计决策记录，相关时请自行查看：\n${decisions.map(({ path, text }) => `- ${path}：${titleOf(text)}`).join("\n")}`]
        : []),
      ...(topic === "layer" && this.#map !== undefined ? [`## 分层\n${describe(this.#map)}`] : []),
      ...(topic === "reinvention" ? [`## 全库函数签名\n${this.#signatures()}`] : []),
    ].join("\n\n");
  }

  about(topic: Topic, location: Location): string {
    const place = isDirectory(location)
      ? this.#directory(location)
      : topic === "reinvention" && location.includes("#")
        ? this.#symbol(location)
        : this.#file(fileOf(location), topic);
    return `${place}${this.#before(location)}`;
  }

  /** The tree of directories, for judging their names against each other. */
  tree(): string {
    return [...this.#directories]
      .map(([directory, children]) => `${directory}\n${children.map((child) => `  ${child}`).join("\n")}`)
      .join("\n");
  }

  #file(path: string, topic: Topic): string {
    const text = this.#codebase.files.find((file) => file.path === path)?.text ?? "";
    const layer = this.#map && layerOf(this.#map, path);
    const symbols = (this.#symbolsIn.get(path) ?? []).filter(({ kind }) => kind !== "constant");
    return [
      `## 文件 ${path}${topic === "layer" && layer !== undefined ? `（${layer} 层）` : ""}`,
      numbered(text, 1),
      "## 其中的符号",
      symbols.map((symbol) => this.#entry(symbol, topic)).join("\n") || "（没有）",
      ...(topic === "depth" ? [this.#usesByOthers([path, ...symbols.map(({ location }) => location)])] : []),
    ].join("\n\n");
  }

  #entry(symbol: CodeSymbol, topic: Topic): string {
    const line = `- ${symbol.location}（${symbol.kind}，第 ${symbol.startLine} 行${symbol.test ? "，测试" : ""}）`;
    if (topic === "naming") {
      const words = avoidedWordsIn(symbol.name, this.#terms);
      const hints = words.map(({ word, term }) => `含有“${word}”，术语表在“${term}”下要避免它`);
      return hints.length > 0 ? `${line} 线索：${hints.join("；")}` : line;
    }
    return topic === "depth" ? `${line} 使用者：${this.#users(symbol.location)}` : line;
  }

  #symbol(location: Location): string {
    const symbols = this.#codebase.symbols.filter((symbol) => symbol.location === location);
    const file = this.#codebase.files.find(({ path }) => path === fileOf(location));
    const clones = this.#codebase.clones.flatMap(({ first, second }) => {
      if (symbols.some((symbol) => overlaps(symbol, first))) return [second];
      return symbols.some((symbol) => overlaps(symbol, second)) ? [first] : [];
    });
    return [
      `## ${location}`,
      `文件开头：\n${numbered(linesOf(file?.text ?? "", 1, 30), 1)}`,
      ...symbols.map(({ startLine, endLine }) => numbered(linesOf(file?.text ?? "", startLine, endLine), startLine)),
      `使用者：${this.#users(location)}`,
      "## 仓库内相近的代码",
      clones.map((clone) => this.#excerpt(clone)).join("\n\n") || "（工具没有找到；写法不同但功能相同的，请对照全库签名）",
    ].join("\n\n");
  }

  #directory(directory: Location): string {
    const children = this.#directories.get(directory) ?? [];
    const entry = children.find(isEntryFile);
    return [
      `## 目录 ${directory}`,
      ...children.map((child) => this.#child(child)),
      `## 直接子项之间的引用\n${this.#usesAmong(children)}`,
      ...(entry === undefined
        ? []
        : [`## 入口文件 ${entry}\n${numbered(this.#codebase.files.find(({ path }) => path === entry)?.text ?? "", 1)}`]),
      this.#usesByOthers([...this.#usesOf.keys()].filter((target) => target.startsWith(directory))),
    ].join("\n\n");
  }

  #child(child: Location): string {
    const files = isDirectory(child)
      ? this.#codebase.files.filter(({ path, test }) => !test && path.startsWith(child))
      : this.#codebase.files.filter(({ path }) => path === child);
    const contents = files.map((file) => {
      const symbols = (this.#symbolsIn.get(file.path) ?? []).filter(({ test, kind }) => !test && kind !== "method");
      const head = linesOf(file.text, 1, 8);
      return `${isDirectory(child) ? `${file.path}\n` : ""}${head}\n…\n${symbols.map(({ signature }) => `  ${oneLine(signature)}`).join("\n")}`;
    });
    return `### ${child}\n${contents.join("\n")}`;
  }

  #usesAmong(children: readonly Location[]): string {
    const ownerOf = (location: Location): Location | undefined =>
      children.find((child) => (isDirectory(child) ? location.startsWith(child) : fileOf(location) === child));
    const pairs = new Map<string, number>();
    for (const { file, target, test } of this.#codebase.references) {
      const [from, to] = [ownerOf(file), ownerOf(target)];
      if (test || from === undefined || to === undefined || from === to) continue;
      const pair = `- ${from} 使用 ${to}`;
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
    }
    return [...pairs].map(([pair, count]) => `${pair}（${count} 处）`).join("\n") || "（没有）";
  }

  /** Lines elsewhere that use any of these places: enough of them to see what callers have to know. */
  #usesByOthers(places: readonly Location[]): string {
    const inside = new Set(places.map(fileOf));
    const uses = places
      .flatMap((place) => this.#usesOf.get(place) ?? [])
      .filter(({ file, test }) => !test && !inside.has(file));
    const lines = new Set(uses.map(({ file, line }) => `${file}:${line}`));
    const shown = [...lines].slice(0, 40).map((place) => {
      const [file = "", line = "1"] = place.split(":");
      const text = this.#codebase.files.find(({ path }) => path === file)?.text ?? "";
      return `${place}  ${linesOf(text, Number(line), Number(line)).trim()}`;
    });
    return `## 外部的使用处（共 ${lines.size} 行${lines.size > shown.length ? `，只列出 ${shown.length} 行` : ""}）\n${shown.join("\n") || "（没有）"}`;
  }

  #users(location: Location): string {
    const uses = (this.#usesOf.get(location) ?? []).filter(({ test }) => !test);
    const inTests = (this.#usesOf.get(location) ?? []).length - uses.length;
    const files = Map.groupBy(uses, ({ file }) => file);
    const listed = [...files].map(([file, group]) => `${file}（${group.length} 处）`).join("、") || "无";
    return inTests > 0 ? `${listed}；另有测试 ${inTests} 处` : listed;
  }

  #signatures(): string {
    return this.#codebase.symbols
      .filter(({ kind, test }) => !test && (kind === "function" || kind === "method"))
      .map(({ location, signature }) => `${location}  ${oneLine(signature)}`)
      .join("\n");
  }

  #excerpt({ file, startLine, endLine }: LineRange): string {
    const text = this.#codebase.files.find(({ path }) => path === file)?.text ?? "";
    return `${file}\n${numbered(linesOf(text, startLine, endLine), startLine)}`;
  }

  /** The state before the change, so that what was already there is not blamed on it. */
  #before(location: Location): string {
    if (this.#change === undefined) return "";
    if (isDirectory(location)) {
      const isChild = (path: string): boolean => parentOf(path) === location || path.startsWith(location) || location === "./";
      const added = this.#change.added.filter(isChild);
      const removed = this.#change.removed.filter(isChild);
      return `\n\n## 本次变更\n新增：${added.join("、") || "无"}\n删除：${removed.join("、") || "无"}`;
    }
    const file = fileOf(location);
    const earlier = this.#change.before.get(file);
    const changed = [...(this.#change.lines.get(file) ?? [])];
    return [
      `\n\n## 本次变更\n改动的行：${changed.join(", ") || "只有删除"}`,
      earlier === undefined ? "这是新文件。" : `变更前的 ${file}：\n${numbered(earlier, 1)}`,
    ].join("\n");
  }
}

function describe(map: LayerMap): string {
  const layers = Object.entries(map.layers).map(([name, { paths, mayUse, externalPackages }]) => {
    const used = mayUse.map(({ layer, only }) => (only === undefined ? layer : `${layer}（仅类型）`));
    return `- ${name}：${paths.join("、")}；可用 ${used.join("、") || "（只有自己）"}；${externalPackages ? "可用" : "不可用"}外部包`;
  });
  const exceptions = map.exceptions.map(({ from, to, reason }) => `- 例外：${from} 可用 ${to}，因为${reason}`);
  return [...layers, ...exceptions].join("\n");
}

function numbered(text: string, first: number): string {
  return text
    .split("\n")
    .map((line, index) => `${first + index}\t${line}`)
    .join("\n");
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").slice(0, 240);
}

function titleOf(markdown: string): string {
  return /^#\s+(.+)$/m.exec(markdown)?.[1] ?? "";
}
