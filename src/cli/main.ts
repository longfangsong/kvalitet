#!/usr/bin/env node
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { readChange } from "../application/change.ts";
import { lint } from "../application/lint.ts";
import { renderReport } from "../application/render-report.ts";
import { digest } from "../domain/fingerprint.ts";
import { readConfig, type Config } from "../infra/files/config.ts";
import { readExemptions, readReport, writeReport } from "../infra/files/formats.ts";
import { RULES } from "../rules/registry.ts";

/** The command-line host. It decides where data lives; the library does not. */

const args = process.argv.slice(2);
const command = args[0] ?? "help";

switch (command) {
  case "check":
    await check(args.slice(1));
    break;
  case "rules":
    rules();
    break;
  case "label":
    console.error("label 尚未实现");
    process.exitCode = 1;
    break;
  case "help":
  case "--help":
  case "-h":
    console.log("用法：kvalitet <check|label|rules>");
    break;
  default:
    console.error(`未知命令：${command}`);
    process.exitCode = 1;
}

async function check(argv: readonly string[]): Promise<void> {
  const options = parseCheckArgs(argv);
  const root = process.cwd();
  const config = readConfig(path.join(root, ".kvalitet", "config.json"));
  const exemptions = readExemptions(path.join(root, ".kvalitet", "exemptions.json"));
  const stateDir = path.join(homedir(), ".local", "state", "kvalitet", digest(path.resolve(root)));
  const workDir = path.join(stateDir, "work");
  if (options.fresh) rmSync(workDir, { recursive: true, force: true });
  mkdirSync(workDir, { recursive: true });

  const previous = readReport(path.join(stateDir, "reports", "latest.json"));
  const change = options.since === undefined ? undefined : await readChange(root, options.since);
  const model = options.noLlm ? "" : (options.model ?? config?.model);

  const report = await lint({
    root,
    workDir,
    config,
    exemptions,
    previous,
    ...(model === undefined ? {} : { model }),
    ...(change === undefined ? {} : { change }),
    onProgress: ({ done, total }) => {
      if (total > 0 && (done === total || done % 10 === 0)) console.error(`检查 ${done}/${total}`);
    },
  });

  const reportsDir = path.join(stateDir, "reports");
  const stamp = report.finishedAt.replace(/[:.]/g, "-");
  const baseName = `${stamp}-${report.kind}`;
  writeReport(path.join(reportsDir, `${baseName}.json`), report);
  writeReport(path.join(reportsDir, "latest.json"), report);
  writeFileSync(path.join(reportsDir, `${baseName}.md`), renderReport(report));
  writeFileSync(path.join(reportsDir, "latest.md"), renderReport(report));
  console.log(renderReport(report));
}

function parseCheckArgs(argv: readonly string[]): {
  since?: string | undefined;
  fresh: boolean;
  noLlm: boolean;
  model?: string | undefined;
} {
  const result: { since?: string | undefined; fresh: boolean; noLlm: boolean; model?: string | undefined } = {
    fresh: false,
    noLlm: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--since") {
      result.since = argv[index + 1];
      index += 1;
    } else if (arg === "--fresh") {
      result.fresh = true;
    } else if (arg === "--no-llm") {
      result.noLlm = true;
    } else if (arg === "--model") {
      result.model = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`未知选项：${arg}`);
    }
  }
  return result;
}

function rules(): void {
  const config: Config | undefined = readConfig(path.join(process.cwd(), ".kvalitet", "config.json"));
  for (const { meta } of RULES) {
    const enabled = config?.rules[meta.id]?.enabled ?? true;
    console.log(`${meta.id}\t${meta.category}\t${meta.severity}\t${enabled ? "启用" : "停用"}`);
  }
}
