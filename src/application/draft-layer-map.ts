import path from "node:path";
import { directoriesOf, type SourceFile } from "../domain/codebase.ts";
import { digest } from "../domain/fingerprint.ts";
import { layerMapProblems, type LayerMap } from "../domain/layer-map.ts";
import { Checkpoints } from "../infra/files/checkpoints.ts";
import { LayerMapFile, toLayerMap } from "../infra/files/formats.ts";
import { isThirdParty, languageOf, readFiles } from "../infra/files/source-tree.ts";
import { listFiles } from "../infra/git.ts";
import { Reviewer } from "./review/reviewer.ts";
import type { EvaluationInput } from "./evaluate.ts";

/**
 * Drafts a Layer map from what the repository documents, or plainly shows. It takes effect only
 * after a person has reviewed it. Undefined when the codebase has no layers.
 */
export async function draftLayerMap(
  input: Pick<EvaluationInput, "root" | "workDir" | "thinking" | "timeoutMs"> & { model: string },
): Promise<LayerMap | undefined> {
  const { root, workDir, model, thinking = "high", timeoutMs = 10 * 60_000 } = input;
  const paths = (await listFiles(root)).filter((file) => !isThirdParty(file));
  const conventions = readFiles(root, paths.filter((file) => /(^|\/)contributing\.md$/i.test(file)));
  const files = paths.flatMap((file): SourceFile[] => {
    const language = languageOf(file);
    return language === undefined ? [] : [{ path: file, language, text: "", test: false }];
  });
  const directories = directoriesOf(files);

  const reviewer = new Reviewer(
    { root, model, thinking, timeoutMs, concurrency: 1, language: "简体中文" },
    new Checkpoints(path.join(workDir, "answers")),
  );
  const answer = await reviewer.ask(questionAbout(conventions, [...directories.keys()]), "layer map", LayerMapFile);
  const map = toLayerMap(answer);
  if (Object.keys(map.layers).length === 0) return undefined;

  const exists = (place: string): boolean => {
    const bare = place.replace(/\/$/, "");
    return directories.has(`${bare}/`) || files.some((file) => file.path === bare);
  };
  const missing = [...Object.values(map.layers).flatMap((layer) => layer.paths), ...map.exceptions.map(({ from }) => from)]
    .filter((place) => !exists(place))
    .map((place) => `${place} does not exist`);
  const problems = [...layerMapProblems(map), ...missing];
  if (problems.length > 0) throw new Error(`the drafted Layer map makes no sense: ${problems.join("; ")}`);

  return {
    ...map,
    reviewed: false,
    documents: Object.fromEntries(conventions.map((document) => [document.path, digest(document.text)])),
  };
}

function questionAbout(conventions: readonly { path: string; text: string }[], directories: readonly string[]): string {
  return [
    "从下面的文档和目录结构中，提炼出这个代码库的分层规则。",
    ...conventions.map(({ path: file, text }) => `<document path="${file}">\n${text}\n</document>`),
    `目录：\n${directories.join("\n")}`,
    [
      "要求：",
      "- 只写文档说明了的，或目录结构明确体现的（例如同时有 domain、application、infra）。两者都没有，就给出空的 layers。不要替它发明分层。",
      "- 目录名碰巧叫 domain 但指别的东西（例如互联网域名）的，不是层。拿不准就去看代码。",
      "- 文档说某层只能用另一层的类型，就写 only: types。文档点名的例外写进 exceptions，附上理由。",
      "- externalPackages 表示这一层能否引用第三方包或做 I/O 的运行时模块；文档没有禁止、或代码显示它在正常使用（例如 serde），就写 true。",
      "- mayUse 不必包含自己。路径相对于仓库根目录。",
      '输出：{"layers":{"层名":{"path":"目录，或目录的数组","mayUse":["层名",{"layer":"层名","only":"types"}],"externalPackages":true}},"exceptions":[{"from":"文件或目录","to":"层名，或 external","reason":"理由"}]}',
    ].join("\n"),
  ].join("\n\n");
}
