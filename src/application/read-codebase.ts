import { mkdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { isTestPath, linesOf, overlaps, parentOf, type Codebase, type Reference, type SourceFile } from "../domain/codebase.ts";
import type { Gap } from "../domain/report.ts";
import { findClones } from "../infra/clones.ts";
import { isGenerated, isThirdParty, languageOf, readFiles } from "../infra/files/source-tree.ts";
import { listFiles } from "../infra/git.ts";
import { readIndex, type IndexFacts } from "../infra/scip/read-index.ts";
import { indexRust } from "../infra/scip/rust-indexer.ts";
import { indexTypescript } from "../infra/scip/typescript-indexer.ts";
import { importStatements, type ImportStatement } from "../infra/typescript-imports.ts";

export type ReadCodebase = { codebase: Codebase; gaps: Gap[]; notices: string[] };

type Indexing = { facts: IndexFacts[]; gaps: Gap[] };

/**
 * Gathers everything a program can know about the code. A file no indexer covers is left out
 * and reported as a gap: guessing at its references would make the rules that rely on them unreliable.
 */
export async function readCodebase(givenRoot: string, workDir: string): Promise<ReadCodebase> {
  // Indexers resolve links; paths relative to an unresolved root would point nowhere.
  const root = realpathSync(givenRoot);
  mkdirSync(workDir, { recursive: true });
  const listed = await listFiles(root);
  const own = listed.filter((file) => !isThirdParty(file));
  const sources = readFiles(root, own.filter((file) => languageOf(file) !== undefined));
  const written = sources.filter((source) => !isGenerated(source.text));

  const [rust, typescript, clones] = await Promise.all([
    indexRustProjects(root, workDir, own),
    indexTypescriptProjects(root, workDir, own),
    findClones(root, path.join(workDir, "clones")).then(
      (found) => ({ found, gaps: [] as Gap[] }),
      (error: Error) => ({ found: [], gaps: [{ scope: "./", reason: `找相近代码失败，仓库内的重复可能漏查：${error.message}` }] }),
    ),
  ]);

  const facts = [...rust.facts, ...typescript.facts];
  const indexed = new Set(facts.flatMap(({ files }) => [...files]));
  const files = written.flatMap((source): SourceFile[] => {
    const language = languageOf(source.path);
    if (language === undefined || !indexed.has(source.path)) return [];
    return [{ ...source, language, test: isTestPath(source.path) }];
  });
  const covered = new Set(files.map((file) => file.path));
  const left = written.filter((source) => !covered.has(source.path)).map((source) => source.path);

  return {
    codebase: {
      files,
      ...linksIn(files, facts),
      clones: clones.found.filter(({ first, second }) => covered.has(first.file) && covered.has(second.file)),
      conventions: readFiles(root, own.filter((file) => /(^|\/)contributing\.md$/i.test(file))),
      glossaries: readFiles(root, own.filter((file) => /(^|\/)context(-map)?\.md$/i.test(file))),
      decisions: readFiles(root, own.filter((file) => /(^|\/)docs\/adrs?\/[^/]+\.md$/i.test(file))),
      manifests: readFiles(root, own.filter((file) => /(^|\/)(cargo\.toml|package\.json)$/i.test(file))),
    },
    gaps: [
      ...rust.gaps,
      ...typescript.gaps,
      ...clones.gaps,
      ...(left.length > 0 ? [{ scope: left.join("、"), reason: "没有被任何索引覆盖" }] : []),
    ],
    notices: skipped(listed, sources.length - written.length),
  };
}

function skipped(listed: readonly string[], generated: number): string[] {
  const thirdParty = listed.filter((file) => isThirdParty(file) && languageOf(file) !== undefined).length;
  return [
    ...(generated > 0 ? [`跳过了 ${generated} 个生成的文件。`] : []),
    ...(thirdParty > 0 ? [`跳过了 ${thirdParty} 个第三方文件。`] : []),
  ];
}

/** Puts the facts of all indexes together; where two cover one file, the first is taken. */
function linksIn(
  files: readonly SourceFile[],
  indexes: readonly IndexFacts[],
): Pick<Codebase, "symbols" | "references" | "packageImports"> {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const claimed = new Set<string>();
  const links: Pick<Codebase, "symbols" | "references" | "packageImports"> = { symbols: [], references: [], packageImports: [] };

  for (const facts of indexes) {
    const mine = new Set([...facts.files].filter((file) => byPath.has(file) && !claimed.has(file)));
    for (const file of mine) claimed.add(file);

    const testRanges = Map.groupBy(facts.testRanges, ({ file }) => file);
    const isTest = (file: string, startLine: number, endLine = startLine): boolean =>
      byPath.get(file)?.test === true ||
      (testRanges.get(file) ?? []).some((range) => overlaps(range, { file, startLine, endLine }));

    links.symbols.push(
      ...facts.symbols.filter(({ file }) => mine.has(file)).map((symbol) => {
        const source = byPath.get(symbol.file);
        return {
          ...symbol,
          exported: source === undefined ? false : isExported(source, symbol),
          test: isTest(symbol.file, symbol.startLine, symbol.endLine),
        };
      }),
    );

    const imports = new Map<string, ImportStatement[]>();
    for (const file of mine) {
      const source = byPath.get(file);
      if (source?.language === "typescript") imports.set(file, importStatements(file, source.text));
    }
    for (const reference of facts.references) {
      if (!mine.has(reference.file)) continue;
      const imported = importedAs(reference, imports.get(reference.file) ?? []);
      const test = isTest(reference.file, reference.line);
      links.references.push({ ...reference, test, ...(imported === undefined ? {} : { imported }) });
    }

    for (const [file, statements] of imports) {
      for (const { specifier, startLine } of statements) {
        if (!specifier.startsWith(".")) links.packageImports.push({ file, line: startLine, package: specifier });
      }
    }
    for (const use of facts.packageUses) {
      const isRust = byPath.get(use.file)?.language === "rust";
      if (isRust && mine.has(use.file) && !STANDARD_CRATES.has(use.package) && !isTest(use.file, use.line)) {
        links.packageImports.push(use);
      }
    }
  }
  return links;
}

const STANDARD_CRATES = new Set(["std", "core", "alloc", "proc_macro", "test"]);

function isExported(source: SourceFile, symbol: IndexFacts["symbols"][number]): boolean {
  const line = linesOf(source.text, symbol.startLine, symbol.startLine);
  if (source.language === "rust") return /\bpub\b/.test(line) || /\bpub\b/.test(symbol.signature);
  if (/\bexport\b/.test(line) || /\bexport\b/.test(symbol.signature)) return true;
  if (symbol.kind === "method") return !/\b(private|protected)\b/.test(line) && /\bexport\b/.test(source.text);
  return false;
}

function importedAs({ line, target }: Omit<Reference, "test">, statements: readonly ImportStatement[]): Reference["imported"] {
  const statement = statements.find(({ startLine, endLine }) => startLine <= line && line <= endLine);
  if (statement === undefined) return undefined;
  const name = target.split("#")[1];
  return statement.typeOnly || (name !== undefined && statement.typeNames.has(name)) ? "type" : "value";
}

async function indexRustProjects(root: string, workDir: string, files: readonly string[]): Promise<Indexing> {
  const directories = files.filter((file) => /(^|\/)Cargo\.toml$/.test(file)).map(parentOf);
  // The outermost manifest speaks for the packages below it.
  const projects = directories.filter(
    (directory) => !directories.some((other) => other !== directory && (other === "./" || directory.startsWith(other))),
  );
  return joined(
    // One at a time: rust-analyzer already uses every core.
    await inTurn(projects, async (project, index) => {
      const output = path.join(workDir, `rust-${index}.scip`);
      return attempt(project, "Rust", async () => {
        await indexRust(path.join(root, project), output);
        return readIndex(output, project === "./" ? "" : project);
      });
    }),
  );
}

async function indexTypescriptProjects(root: string, workDir: string, files: readonly string[]): Promise<Indexing> {
  const projects = files.filter((file) => /(^|\/)tsconfig\.json$/.test(file)).map(parentOf);
  return joined(
    await inTurn(projects, async (project, index) => {
      const output = path.join(workDir, `typescript-${index}.scip`);
      return attempt(project, "TypeScript", async () => {
        await indexTypescript(root, [project], output);
        return readIndex(output, "");
      });
    }),
  );
}

async function attempt(project: string, language: string, index: () => Promise<IndexFacts>): Promise<Indexing> {
  try {
    return { facts: [await index()], gaps: [] };
  } catch (error) {
    return { facts: [], gaps: [{ scope: project, reason: `${language} 索引失败：${(error as Error).message}` }] };
  }
}

async function inTurn<T, R>(items: readonly T[], run: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (const [index, item] of items.entries()) results.push(await run(item, index));
  return results;
}

function joined(parts: readonly Indexing[]): Indexing {
  return { facts: parts.flatMap(({ facts }) => facts), gaps: parts.flatMap(({ gaps }) => gaps) };
}
