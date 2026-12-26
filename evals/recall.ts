import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { readLayerMap, takeInventory, writeReport } from "../src/index.ts";
import { copySample, discard, SAMPLES } from "./sample.ts";

/** Runs the real model over the samples, or the one named, and tells which planted problems it missed. */

const model = process.env["KVALITET_MODEL"];
if (model === undefined) throw new Error("set KVALITET_MODEL");

type Planted = { rules: string[]; location: string };

const only = process.argv[2];

for (const name of SAMPLES.filter((sample) => only === undefined || sample === only)) {
  const root = copySample(name);
  const workDir = mkdtempSync(path.join(tmpdir(), "kvalitet-work-"));
  const report = await takeInventory({
    root,
    workDir,
    model,
    layerMap: readLayerMap(path.join(root, ".kvalitet", "layer-map.json")),
    thinking: process.env["KVALITET_THINKING"],
    concurrency: Number(process.env["KVALITET_CONCURRENCY"] ?? 4),
    onProgress: ({ stage, done, total }) => {
      if (done === total) console.error(`${name}: ${stage} ${total} done`);
    },
  });
  const output = path.join(tmpdir(), `kvalitet-recall-${name}.json`);
  writeReport(output, report);

  const planted = JSON.parse(readFileSync(path.join(import.meta.dirname, "samples", name, "planted.json"), "utf8")) as Planted[];
  const isFound = ({ rules, location }: Planted): boolean =>
    report.findings.some((finding) => rules.includes(finding.rule) && finding.location === location);
  const found = planted.filter(isFound);
  const others = report.findings.filter(
    (finding) => !planted.some(({ rules, location }) => rules.includes(finding.rule) && finding.location === location),
  );

  console.log(`\n${name}: found ${found.length} of ${planted.length} planted problems; ${report.gaps.length} gaps; ${output}`);
  for (const problem of planted) console.log(`  ${isFound(problem) ? "found " : "MISSED"} ${problem.rules.join(" or ")} ${problem.location}`);
  console.log(`  ${others.length} other findings, to be judged by a person:`);
  for (const { rule, location, problem } of others) console.log(`    ${rule} ${location}: ${problem}`);
  discard(root);
  discard(workDir);
}
