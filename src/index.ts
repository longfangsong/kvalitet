/**
 * kvalitet as a library. The host says where things are and keeps what comes back; nothing here
 * writes anywhere but in the `workDir` it is given.
 */
export { takeInventory, reviewChange, type EvaluationInput } from "./application/evaluate.ts";
export { draftLayerMap } from "./application/draft-layer-map.ts";
export { renderReport } from "./application/render-report.ts";
export type { Progress } from "./application/review/index.ts";

export {
  readExemptions,
  readLabels,
  readLayerMap,
  readReport,
  writeLabels,
  writeLayerMap,
  writeReport,
} from "./infra/files/formats.ts";

export { accuracyByCategory, stabilityOf, type Accuracy, type Label } from "./domain/evaluation.ts";
export type { Exemption } from "./domain/exemption.ts";
export { identityOf, type Finding, type Votes } from "./domain/finding.ts";
export type { LayerMap } from "./domain/layer-map.ts";
export { isUnfinished, type Gap, type Report, type Reported, type RootCause } from "./domain/report.ts";
export { RULES, type Category, type Rule, type RuleId, type Severity, type Topic } from "./domain/rule.ts";
