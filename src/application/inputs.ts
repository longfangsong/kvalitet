import { linesOf, type Codebase, type Location } from "../domain/codebase.ts";
import { digest } from "../domain/fingerprint.ts";
import type { InputRef } from "../rules/types.ts";

/** One digest over everything a Check declared its result depends on. */
export function inputDigest(refs: readonly InputRef[], codebase: Codebase): string {
  return digest(refs.map((ref) => describe(ref, codebase)).join("\n"));
}

function describe(ref: InputRef, codebase: Codebase): string {
  switch (ref.kind) {
    case "file": {
      const file = codebase.files.find((candidate) => candidate.path === ref.path);
      return `file ${ref.path} ${file === undefined ? "missing" : digest(file.text)}`;
    }
    case "document": {
      const document = allDocuments(codebase).find((candidate) => candidate.path === ref.path);
      return `document ${ref.path} ${document === undefined ? "missing" : digest(document.text)}`;
    }
    case "symbol": {
      const symbol = codebase.symbols.find((candidate) => candidate.location === ref.location);
      if (symbol === undefined) return `symbol ${ref.location} missing`;
      const file = codebase.files.find((candidate) => candidate.path === symbol.file);
      const text = file === undefined ? "" : linesOf(file.text, symbol.startLine, symbol.endLine);
      return `symbol ${ref.location} ${digest(text)}`;
    }
    case "references": {
      const uses = codebase.references
        .filter(({ target }) => target === ref.location)
        .map(({ file, line, target }) => `${file}:${line}:${target}`)
        .sort();
      return `references ${ref.location} ${digest(uses.join("\n"))}`;
    }
    case "signatures": {
      const signatures = codebase.symbols
        .filter(({ test }) => !test)
        .map(({ location, signature }) => `${location} ${signature}`)
        .sort();
      return `signatures ${digest(signatures.join("\n"))}`;
    }
    case "clones":
      return `clones ${digest(codebase.clones.map(cloneText).join("\n"))}`;
    case "package-imports":
      return `package-imports ${digest(codebase.packageImports.map(({ file, line, package: name }) => `${file}:${line}:${name}`).join("\n"))}`;
    case "glossaries":
      return `glossaries ${digest(codebase.glossaries.map(({ path, text }) => `${path}\n${text}`).join("\n"))}`;
    case "manifests":
      return `manifests ${digest(codebase.manifests.map(({ path, text }) => `${path}\n${text}`).join("\n"))}`;
  }
}

function allDocuments(codebase: Codebase): Codebase["conventions"] {
  return [...codebase.conventions, ...codebase.glossaries, ...codebase.decisions, ...codebase.manifests];
}

function cloneText({ first, second }: Codebase["clones"][number]): string {
  return `${range(first)}|${range(second)}`;
}

function range({ file, startLine, endLine }: { file: string; startLine: number; endLine: number }): string {
  return `${file}:${startLine}-${endLine}`;
}

export function locationInputs(location: Location): InputRef[] {
  return location.includes("#") ? [{ kind: "symbol", location }] : [{ kind: "file", path: location }];
}
