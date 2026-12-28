/** The fixed set of categories a Rule can belong to. */

export type Severity = "must-fix" | "optional";

export type Category = "layering" | "naming" | "reinvention" | "depth" | "concepts";

/** A stable identifier for one Rule, such as `naming/public-contract`. */
export type RuleId = string;

/** The metadata a Rule carries, read from its `rule.md`. */
export type RuleMeta = {
  id: RuleId;
  category: Category;
  severity: Severity;
  /** What the Rule requires, shown to whoever judges it. */
  meaning: string;
};
