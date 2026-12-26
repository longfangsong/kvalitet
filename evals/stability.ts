import { STABILITY_NEEDED } from "../src/domain/evaluation.ts";
import { readReport, stabilityOf } from "../src/index.ts";

/** Compares two independent inventories of the same commit: `npm run eval:stability -- a.json b.json`. */

const [first, second] = process.argv.slice(2, 4).map((file) => readReport(file));
if (first === undefined || second === undefined) throw new Error("give two report files");
if (first.commit !== second.commit) throw new Error(`the reports are of different commits: ${first.commit}, ${second.commit}`);

const stability = stabilityOf(first.findings, second.findings);
console.log(`${Math.round(stability * 100)}% of ${first.findings.length} and ${second.findings.length} findings are in both (needed: ${STABILITY_NEEDED * 100}%)`);
if (stability < STABILITY_NEEDED) process.exitCode = 1;
