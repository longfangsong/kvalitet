import ts from "typescript";

export type ImportStatement = {
  startLine: number;
  endLine: number;
  specifier: string;
  /** Whether nothing but types comes in. */
  typeOnly: boolean;
  /** Names marked `type` one by one, as the other module calls them. */
  typeNames: Set<string>;
};

/** Every `import` and `export … from` in a file. SCIP does not record whether they are type-only. */
export function importStatements(fileName: string, text: string): ImportStatement[] {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const lineAt = (position: number): number => source.getLineAndCharacterOfPosition(position).line + 1;
  const found: ImportStatement[] = [];

  const visit = (node: ts.Node): void => {
    const specifier = specifierOf(node);
    if (specifier !== undefined) {
      const { typeOnly, typeNames } = typesOf(node);
      found.push({ startLine: lineAt(node.getStart()), endLine: lineAt(node.end), specifier, typeOnly, typeNames });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function specifierOf(node: ts.Node): string | undefined {
  const isDynamic =
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require"));
  const module = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier : isDynamic ? node.arguments[0] : undefined;
  return module !== undefined && ts.isStringLiteralLike(module) ? module.text : undefined;
}

function typesOf(node: ts.Node): { typeOnly: boolean; typeNames: Set<string> } {
  const clause = ts.isImportDeclaration(node) ? node.importClause : undefined;
  const bindings = clause?.namedBindings;
  const elements = ts.isExportDeclaration(node)
    ? node.exportClause !== undefined && ts.isNamedExports(node.exportClause)
      ? [...node.exportClause.elements]
      : []
    : bindings !== undefined && ts.isNamedImports(bindings)
      ? [...bindings.elements]
      : [];
  const typeElements = elements.filter((element) => element.isTypeOnly);
  const isMarked = ts.isExportDeclaration(node) ? node.isTypeOnly : clause?.phaseModifier === ts.SyntaxKind.TypeKeyword;
  const allMarked = elements.length > 0 && typeElements.length === elements.length && clause?.name === undefined;
  return {
    typeOnly: isMarked || allMarked,
    typeNames: new Set(typeElements.map((element) => (element.propertyName ?? element.name).text)),
  };
}
