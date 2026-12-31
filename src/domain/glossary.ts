import type { Document } from "./codebase.ts";
import { wordsOf } from "./words.ts";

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
  const words = ` ${wordsOf(name).join(" ")} `;
  return terms.flatMap((term) =>
    term.avoid.filter((word) => words.includes(` ${wordsOf(word).join(" ")} `)).map((word) => ({ word, term: term.name })),
  );
}
