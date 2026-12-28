import { readFileSync } from "node:fs";
import { fromBinary } from "@bufbuild/protobuf";
import {
  IndexSchema,
  SymbolInformation_Kind as Kind,
  SymbolRole,
  type Occurrence,
  type SymbolInformation,
} from "@scip-code/scip";
import type { CodeSymbol, Reference, SymbolKind } from "../../domain/codebase.ts";
import { parseSymbolName, type Descriptor } from "./symbol-name.ts";

/** The facts of one index. Paths are relative to the root of the codebase. */
export type IndexFacts = {
  files: Set<string>;
  symbols: Omit<CodeSymbol, "test" | "exported">[];
  /** Inline test modules. */
  testRanges: { file: string; startLine: number; endLine: number }[];
  references: Omit<Reference, "test">[];
  /** Uses of anything the index does not define, by the package it is from. */
  packageUses: { file: string; line: number; package: string }[];
  ownPackages: Set<string>;
};

const KINDS = new Map<Kind, SymbolKind>([
  [Kind.Function, "function"],
  [Kind.Macro, "function"],
  [Kind.Method, "method"],
  [Kind.StaticMethod, "method"],
  [Kind.TraitMethod, "method"],
  [Kind.Getter, "method"],
  [Kind.Struct, "type"],
  [Kind.Enum, "type"],
  [Kind.Union, "type"],
  [Kind.TypeAlias, "type"],
  [Kind.Class, "class"],
  [Kind.Interface, "interface"],
  [Kind.Trait, "interface"],
  [Kind.Constant, "constant"],
  [Kind.Variable, "constant"],
  [Kind.StaticVariable, "constant"],
]);

/** `prefix` is where the indexed project sits below the root: empty, or ending in a slash. */
export function readIndex(indexFile: string, prefix: string): IndexFacts {
  const index = fromBinary(IndexSchema, readFileSync(indexFile));
  const facts: IndexFacts = {
    files: new Set(),
    symbols: [],
    testRanges: [],
    references: [],
    packageUses: [],
    ownPackages: new Set(),
  };
  const information = new Map(index.documents.flatMap((document) => document.symbols.map((info) => [info.symbol, info])));
  const locations = new Map<string, string>();

  for (const document of index.documents) {
    const file = prefix + document.relativePath;
    facts.files.add(file);
    for (const occurrence of document.occurrences) {
      if (!isDefinition(occurrence)) continue;
      const name = parseSymbolName(occurrence.symbol);
      const info = information.get(occurrence.symbol);
      if (name === undefined || info === undefined) continue;
      facts.ownPackages.add(name.package);

      const { startLine, endLine } = extentOf(occurrence);
      if (info.kind === Kind.File || info.kind === Kind.Module) {
        const isInline = info.kind === Kind.Module && startLine > 1;
        if (!isInline) locations.set(occurrence.symbol, file);
        else if (/^tests?$/.test(name.descriptors.at(-1)?.name ?? "")) facts.testRanges.push({ file, startLine, endLine });
        continue;
      }
      const kind = kindOf(info);
      const path = pathInFile(name.descriptors);
      if (kind === undefined || path === undefined) continue;
      const location = `${file}#${path}`;
      locations.set(occurrence.symbol, location);
      const symbolName = name.descriptors.at(-1)?.name.replace(/^<(get|set)>/, "") ?? path;
      facts.symbols.push({ location, name: symbolName, kind, file, startLine, endLine, signature: signatureOf(info) });
    }
  }

  for (const document of index.documents) {
    const file = prefix + document.relativePath;
    for (const occurrence of document.occurrences) {
      if (isDefinition(occurrence) || occurrence.symbol.startsWith("local ")) continue;
      const line = nameRange(occurrence).startLine;
      const target = locations.get(occurrence.symbol);
      if (target !== undefined) {
        facts.references.push({ file, line, target });
        continue;
      }
      const used = parseSymbolName(occurrence.symbol)?.package;
      if (used !== undefined && !facts.ownPackages.has(used)) facts.packageUses.push({ file, line, package: used });
    }
  }
  return facts;
}

function isDefinition(occurrence: Occurrence): boolean {
  return (occurrence.symbolRoles & SymbolRole.Definition) !== 0;
}

function kindOf(info: SymbolInformation): SymbolKind | undefined {
  const kind = KINDS.get(info.kind);
  return kind === "constant" && /=>/.test(signatureOf(info)) ? "function" : kind;
}

/**
 * The name inside its file: `Work.start`, or `Work<Display>.fmt` for a method from a trait.
 * Undefined for the parts of a symbol, such as parameters and the fields of a type literal.
 */
function pathInFile(descriptors: readonly Descriptor[]): string | undefined {
  const own = descriptors.filter(({ kind }) => kind !== "namespace");
  if (own.length === 0 || own.some(({ kind, name }) => kind === "parameter" || name.startsWith("typeLiteral"))) return undefined;
  if (own[0]?.name === "impl" && own[0].kind === "type") {
    const [type, trait] = own.filter(({ kind }) => kind === "type-parameter");
    const member = own.at(-1);
    if (type === undefined || member === undefined || member.kind === "type-parameter") return undefined;
    return `${type.name}${trait === undefined ? "" : `<${trait.name}>`}.${member.name}`;
  }
  if (own.at(-1)?.kind === "type-parameter") return undefined;
  return own.map(({ name }) => name).join(".");
}

function signatureOf(info: SymbolInformation): string {
  if (info.signatureDocumentation !== undefined) return info.signatureDocumentation.text;
  return /```\w*\n([^]*?)\n```/.exec(info.documentation[0] ?? "")?.[1] ?? info.displayName;
}

type Extent = { startLine: number; endLine: number };

function nameRange({ range, typedRange }: Occurrence): Extent {
  if (typedRange.case === "singleLineRange") return single(typedRange.value.line);
  if (typedRange.case === "multiLineRange") return { startLine: typedRange.value.startLine + 1, endLine: typedRange.value.endLine + 1 };
  return fromNumbers(range);
}

/** The whole definition when the indexer says so, else the line of its name. */
function extentOf(occurrence: Occurrence): Extent {
  const { enclosingRange, typedEnclosingRange: typed } = occurrence;
  if (typed.case === "singleLineEnclosingRange") return single(typed.value.line);
  if (typed.case === "multiLineEnclosingRange") return { startLine: typed.value.startLine + 1, endLine: typed.value.endLine + 1 };
  return enclosingRange.length > 0 ? fromNumbers(enclosingRange) : nameRange(occurrence);
}

function single(line: number): Extent {
  return { startLine: line + 1, endLine: line + 1 };
}

/** `[line, start, end]` or `[startLine, start, endLine, end]`, counted from 0. */
function fromNumbers(range: readonly number[]): Extent {
  const start = range[0] ?? 0;
  return { startLine: start + 1, endLine: (range.length === 4 ? (range[2] ?? start) : start) + 1 };
}
