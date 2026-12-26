import type { Document } from "./codebase.ts";

export type Term = { name: string; avoid: string[] };

/** Reads `**Term**:` entries and their `_Avoid_:` line; remarks in parentheses are not words to avoid. */
export function termsOf(glossaries: readonly Document[]): Term[] {
  return glossaries.flatMap(({ text }) =>
    text
      .split(/^(?=\*\*[^*]+\*\*[:：])/m)
      .filter((entry) => entry.startsWith("**"))
      .map((entry) => ({
        name: /^\*\*([^*]+)\*\*/.exec(entry)?.[1] ?? "",
        avoid: (/^_Avoid_[:：](.*)$/m.exec(entry)?.[1] ?? "")
          .replace(/[（(][^）)]*[）)]/g, "")
          .split(/[,，、;；]/)
          .map((word) => word.trim())
          .filter((word) => word !== ""),
      })),
  );
}

/** Terms whose avoided words occur in a name, as whole words. A hint only: the word may mean something else here. */
export function avoidedWordsIn(name: string, terms: readonly Term[]): { word: string; term: string }[] {
  const words = ` ${wordsOf(name)} `;
  return terms.flatMap((term) =>
    term.avoid.filter((word) => words.includes(` ${wordsOf(word)} `)).map((word) => ({ word, term: term.name })),
  );
}

function wordsOf(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();
}
