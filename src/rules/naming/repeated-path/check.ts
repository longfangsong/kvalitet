import { isEntryFile, parentOf, type Codebase } from "../../../domain/codebase.ts";
import { wordsOf } from "../../../domain/words.ts";
import { defineRule } from "../../define.ts";
import { allFiles, fileInputsFor } from "../../targets.ts";
import type { InputRef, ProgramCheck, Target } from "../../types.ts";

const TYPES = new Set(["type", "class", "interface"]);

const check: ProgramCheck = {
  kind: "program",
  targets: (codebase: Codebase): Target[] => allFiles(codebase),
  inputs: (target: Target): InputRef[] => fileInputsFor([target.location]),
  program: ({ location: file }, { codebase }) => {
    const module = moduleNameOf(file);
    const repeated = wordsOf(module).map(singular);
    if (repeated.length === 0) return [];
    return codebase.symbols
      .filter((symbol) => symbol.file === file && symbol.exported && !symbol.test && TYPES.has(symbol.kind))
      .filter(({ name }) => {
        const words = wordsOf(name).map(singular);
        return words.length > repeated.length && repeated.every((word, index) => words[index] === word);
      })
      .map(({ location, name, startLine }) => ({
        location,
        lines: [startLine],
        problem: `\`${name}\` 重复了模块名 \`${module}\``,
        cost: "同一个词读两遍，名字里真正有区分作用的部分被推到后面。",
        fix: `去掉开头的 \`${module}\`；调用方需要区分时在导入处改名。`,
      }));
  },
};

/** The module as callers name it: the file, or the directory an entry file speaks for. */
function moduleNameOf(file: string): string {
  const named = isEntryFile(file) ? parentOf(file) : file;
  const last = named.replace(/\/$/, "").split("/").at(-1) ?? "";
  // The source root names no module.
  return last === "." || last === "src" ? "" : last.replace(/\.(rs|tsx?)$/, "");
}

function singular(word: string): string {
  return word.replace(/([^s])s$/, "$1");
}

export default defineRule("naming", check, import.meta.url);
