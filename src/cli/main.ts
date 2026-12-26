#!/usr/bin/env node
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  draftLayerMap,
  isUnfinished,
  readExemptions,
  readLabels,
  readLayerMap,
  readReport,
  renderReport,
  reviewChange,
  RULES,
  takeInventory,
  writeLabels,
  writeLayerMap,
  writeReport,
  type EvaluationInput,
  type Report,
  type Topic,
} from "../index.ts";
import { label } from "./label.ts";
import { placesFor, type Places } from "./places.ts";

const USAGE = `用法：kvalitet <命令> [选项]

  init                 从仓库文档起草 .kvalitet/layer-map.json，审查后把 reviewed 改为 true 才生效
  inventory            盘点整个代码库，并与上一次对照
  review [基准]        评估自基准以来的变更，含未提交的改动；默认基准是与主分支的分叉点
  label                逐条标注最近一次 inventory 的 Finding

选项：
  -C, --root <目录>        被评估的代码库，默认为当前目录
  -m, --model <模型>       pi 认识的模型名，也可用环境变量 KVALITET_MODEL
      --thinking <级别>    默认 high
  -j, --concurrency <数>   同时进行的审阅数，默认 4
      --no-llm             只做程序能判定的检查
      --disable <主题>     不查某个主题，可重复：layer layout naming reinvention depth concepts
      --state-dir <目录>   报告与历史的存放处，默认 ~/.local/state/kvalitet
      --json               把报告以 JSON 输出到标准输出，而不是 Markdown
      --force              init 时覆盖已有的 Layer map
      --fresh              丢弃上次中断留下的进度

评估会执行 Rust 项目的构建脚本，只用于信任的代码库。`;

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  allowNegative: true,
  options: {
    root: { type: "string", short: "C", default: "." },
    model: { type: "string", short: "m" },
    thinking: { type: "string", default: "high" },
    concurrency: { type: "string", short: "j", default: "4" },
    llm: { type: "boolean", default: true },
    disable: { type: "string", multiple: true, default: [] },
    "state-dir": { type: "string" },
    json: { type: "boolean", default: false },
    force: { type: "boolean", default: false },
    fresh: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

async function main(): Promise<void> {
  const [command, base] = positionals;
  if (options.help || command === undefined) return console.log(USAGE);
  const root = path.resolve(options.root);
  const places = placesFor(root, options["state-dir"]);

  switch (command) {
    case "init":
      return init(root, places);
    case "inventory":
      return evaluate(places, "inventory", (input) => takeInventory(input), root);
    case "review":
      return evaluate(places, "change-review", (input) => reviewChange({ ...input, base }), root);
    case "label": {
      const report = readReport(places.latestReport("inventory"));
      if (report === undefined) throw new Error("还没有 inventory 报告，先运行 kvalitet inventory");
      return label(report, readLabels(places.labels), (labels) => writeLabels(places.labels, labels));
    }
    default:
      throw new Error(`没有 ${command} 这个命令\n\n${USAGE}`);
  }
}

async function init(root: string, places: Places): Promise<void> {
  if (existsSync(places.layerMap) && !options.force) {
    throw new Error(`${places.layerMap} 已经存在；要重新起草，加上 --force`);
  }
  const model = modelToUse();
  if (model === undefined) throw new Error("起草 Layer map 需要模型");
  const workDir = places.workDir("init");
  rmSync(workDir, { recursive: true, force: true });
  const map = await draftLayerMap({ root, workDir, model, thinking: options.thinking });
  if (map === undefined) return console.log("文档和目录结构都没有体现分层，没有写 Layer map；分层检查会跳过。");
  writeLayerMap(places.layerMap, map);
  console.log(`已写入 ${places.layerMap}。请审查，然后把 reviewed 改为 true。`);
}

async function evaluate(
  places: Places,
  kind: Report["kind"],
  run: (input: EvaluationInput) => Promise<Report>,
  root: string,
): Promise<void> {
  const model = modelToUse();
  // A quick check must not disturb the progress of an interrupted full one.
  const workDir = places.workDir(model === undefined ? `${kind}-by-program` : kind);
  if (options.fresh) rmSync(workDir, { recursive: true, force: true });

  const report = await run({
    root,
    workDir,
    layerMap: readLayerMap(places.layerMap),
    exemptions: readExemptions(places.exemptions),
    previous: readReport(places.latestReport(kind)),
    model,
    thinking: options.thinking,
    concurrency: positiveInteger(options.concurrency),
    disabledTopics: options.disable.map(toTopic),
    onProgress: ({ stage, done, total }) => {
      if (done % 10 === 0 || done === total) console.error(`${stage === "nominating" ? "提名" : "投票"} ${done}/${total}`);
    },
  });

  const archived = places.archivedReport(kind, report.finishedAt);
  writeReport(archived, report);
  writeReport(places.latestReport(kind), report);
  mkdirSync(path.dirname(archived), { recursive: true });
  const markdown = renderReport(report);
  writeFileSync(archived.replace(/\.json$/, ".md"), markdown);
  if (isUnfinished(report)) console.error("有些审阅因服务失败没有完成；再次运行会从这里接着查，--fresh 则从头开始。");
  // Kept answers would make the next run repeat this one's judgements.
  else rmSync(workDir, { recursive: true, force: true });

  console.log(options.json ? JSON.stringify(report, null, 2) : markdown);
  console.error(`报告：${archived.replace(/\.json$/, ".{json,md}")}`);
}

function modelToUse(): string | undefined {
  if (!options.llm) return undefined;
  const model = options.model ?? process.env["KVALITET_MODEL"];
  if (model === undefined) throw new Error("用 --model 或 KVALITET_MODEL 指定模型；只做程序检查则加上 --no-llm");
  return model;
}

function toTopic(name: string): Topic {
  const topic = RULES.find((rule) => rule.topic === name)?.topic;
  if (topic === undefined) throw new Error(`没有 ${name} 这个主题`);
  return topic;
}

function positiveInteger(text: string): number {
  const number = Number(text);
  if (!Number.isInteger(number) || number < 1) throw new Error(`${text} 不是正整数`);
  return number;
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
