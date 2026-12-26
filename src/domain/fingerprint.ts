import { createHash } from "node:crypto";
import { directoriesOf, fileOf, isDirectory, linesOf, type Codebase, type Location } from "./codebase.ts";

/**
 * What the code at a location amounts to, ignoring whitespace and comments. It changes exactly when
 * the code changes in substance: a directory changes in substance when its direct children do.
 * Undefined when nothing is there.
 */
export function fingerprintOf(codebase: Codebase, location: Location): string | undefined {
  if (isDirectory(location)) {
    const children = directoriesOf(codebase.files).get(location);
    return children && digest(children.join("\n"));
  }
  const file = codebase.files.find((candidate) => candidate.path === fileOf(location));
  if (file === undefined) return undefined;
  if (!location.includes("#")) return digest(withoutComments(file.text, file.language));

  const symbols = codebase.symbols.filter((candidate) => candidate.location === location);
  if (symbols.length === 0) return undefined;
  const code = symbols.map((symbol) => linesOf(file.text, symbol.startLine, symbol.endLine));
  return digest(withoutComments(code.join("\n"), file.language));
}

/** A short digest of a text exactly as it is. */
export function digest(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/** Drops comments and whitespace. `//` inside a string is not a comment; a Rust lifetime does not open a string. */
export function withoutComments(code: string, language: "rust" | "typescript"): string {
  const string = language === "rust" ? /"(?:\\[^]|[^"\\])*"/ : /"(?:\\[^]|[^"\\])*"|'(?:\\.|[^'\\\n])*'|`(?:\\[^]|[^`\\])*`/;
  const charLiteral = language === "rust" ? "|'(?:\\\\.|[^'\\\\])'" : "";
  const token = new RegExp(`(${string.source}${charLiteral})|//[^\\n]*|/\\*[^]*?\\*/|\\s+`, "g");
  return code.replace(token, (_match, literal: string | undefined) => literal ?? "");
}
