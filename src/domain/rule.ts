/** The fixed catalogue of rules. A reviewer picks from it and never adds to it; severity belongs to the rule. */

export type Severity = "must-fix" | "optional";

/** What one review looks at; a reviewer is never asked about two topics at once. */
export type Topic = "layer" | "layout" | "naming" | "reinvention" | "depth" | "concepts" | "docs";

/** The five kinds of problem the Owner tracks accuracy for. */
export type Category = "layering" | "naming" | "reinvention" | "depth" | "concepts";

export type Rule = {
  readonly id: string;
  readonly topic: Topic;
  readonly severity: Severity;
  /** A program's answer is final; a reviewer's is put to a vote. */
  readonly judgedBy: "program" | "reviewer";
  readonly meaning: string;
};

export const RULES = [
  {
    id: "layer/forbidden-dependency",
    topic: "layer",
    severity: "must-fix",
    judgedBy: "program",
    meaning: "一层使用了 Layer map 不允许它使用的层或外部包。",
  },
  {
    id: "layer/misplaced",
    topic: "layer",
    severity: "must-fix",
    judgedBy: "reviewer",
    meaning:
      "整个文件、类型或函数放错了层，应当整体搬走；只有其中一部分该搬走的，属于 layer/mixed-roles，不要用这条。用三问判定：所有外部调用都成功时它仍可能是错的，是规则，属于 domain；它执行命令、碰文件、读时钟或翻译外部格式，是机制，属于 infra；它给前两者排先后或在步骤间持有状态，是编排，属于 application。",
  },
  {
    id: "layer/mixed-roles",
    topic: "layer",
    severity: "must-fix",
    judgedBy: "reviewer",
    meaning:
      "一个函数同时做了规则、机制、编排中的几样，应当拆开。编排函数里写着业务规则就算，哪怕只有一行，例如“订单必须含某种商品才能卖”；纯流程判断不算，例如结果为空就返回、出错就停止。机制要有一段可以单独命名、单独测试的才算。只是调用写在别处的规则或机制不算。",
  },
  {
    id: "layout/mixed-kinds",
    topic: "layout",
    severity: "must-fix",
    judgedBy: "reviewer",
    meaning:
      "同一目录的直接子项不是同一类东西，说明缺了一个层次。例如几个文件是某个过程的步骤，另一些是这个过程处理的对象。名词与动词的文件名并列只是线索，本身不算；都围绕同一个主题、平铺即可读懂的目录不算；入口文件不算。",
  },
  {
    id: "layout/caller-beside-callee",
    topic: "layout",
    severity: "optional",
    judgedBy: "reviewer",
    meaning:
      "调用者与它的步骤并列在同一目录，而调用者应当在上一级或成为目录的入口文件。被多个兄弟共用的模块不算步骤，不算。",
  },
  {
    id: "naming/misleading",
    topic: "naming",
    severity: "must-fix",
    judgedBy: "reviewer",
    meaning: "名字与实际内容或行为不符，读者只看名字会得出错误结论。例如名为 get 却会写入。",
  },
  {
    id: "naming/vague",
    topic: "naming",
    severity: "optional",
    judgedBy: "reviewer",
    meaning:
      "名字没有说清它是什么或达成什么，例如 Manager、Helper、Util、data、handle；或者重复了路径里已有的词，例如 keeper::KeeperConfig。在所在模块的语境里已经清楚的短名字不算。",
  },
  {
    id: "naming/avoided-term",
    topic: "naming",
    severity: "must-fix",
    judgedBy: "reviewer",
    meaning:
      "名字用了术语表 _Avoid_ 列出的词来指代该词条的概念。同一个词用于别的、普通的含义时不算；指代外部系统自己的概念时不算。",
  },
  {
    id: "naming/synonym",
    topic: "naming",
    severity: "must-fix",
    judgedBy: "reviewer",
    meaning: "术语表已有这个概念，代码却给它另起了名字。必须指出对应的词条。",
  },
  {
    id: "naming/missing-term",
    topic: "naming",
    severity: "optional",
    judgedBy: "reviewer",
    meaning:
      "一个真正的新领域概念没有词条。通用编程概念和实现细节不算。没有术语表的仓库不适用。修复方向里要附上词条定义草稿。",
  },
  {
    id: "reinvention/internal",
    topic: "reinvention",
    severity: "must-fix",
    judgedBy: "reviewer",
    meaning:
      "本仓库其他位置已经实现了同一件事。必须指出另一处的位置。只是形状相似、变化原因不同的代码不算；已写明重复理由的不算。",
  },
  {
    id: "reinvention/available",
    topic: "reinvention",
    severity: "must-fix",
    judgedBy: "reviewer",
    meaning:
      "标准库或仓库已有的依赖已经提供了同样的功能。必须指出具体的 API，并说明行为差异。已写明自行实现理由的不算；在库之上做了有意义的适配的不算。",
  },
  {
    id: "reinvention/new-dependency",
    topic: "reinvention",
    severity: "optional",
    judgedBy: "reviewer",
    meaning:
      "有成熟的开源库可以代替这段实现，而且能删掉的代码值得多一个依赖。必须给出包名、能删掉什么、行为差异。几行就写完的代码不算；已写明自行实现理由的不算。",
  },
  {
    id: "depth/shallow",
    topic: "depth",
    severity: "optional",
    judgedBy: "reviewer",
    meaning:
      "Module 的接口几乎和它的实现一样复杂，使用者没有因为它少知道什么；或者常见用法被迫了解少见的选项。值对象、入口装配代码、外部格式的翻译层不算。",
  },
  {
    id: "depth/pass-through",
    topic: "depth",
    severity: "optional",
    judgedBy: "reviewer",
    meaning:
      "Module 只是把调用转给另一个 Module，删掉它，复杂度不会在调用者那里重新出现。补上了默认值、不变量、权限或词汇翻译的不算。",
  },
  {
    id: "depth/speculative-interface",
    topic: "depth",
    severity: "optional",
    judgedBy: "reviewer",
    meaning: "抽象接口只有一个实现，也没有第二个实现的具体计划。测试替身确实在用的不算；描述数据形状的类型不算。",
  },
  {
    id: "concepts/too-many",
    topic: "concepts",
    severity: "optional",
    judgedBy: "reviewer",
    meaning:
      "读懂这一层目录或这个文件要同时记住的概念过多。数量多只是线索：必须给出一种自然的分组，说明分组后这一层还剩哪几个概念，而且读者会明显少记东西，才算。为拆而拆、会产生浅 Module 的不算。",
  },
  {
    id: "docs/mismatch",
    topic: "docs",
    severity: "must-fix",
    judgedBy: "program",
    meaning: "某一层大面积违反同一条依赖规则，说明文档与代码不一致，要由人决定改哪边。",
  },
] as const satisfies readonly Rule[];

export type RuleId = (typeof RULES)[number]["id"];

export const RULE_IDS: readonly RuleId[] = RULES.map((rule) => rule.id);

const BY_ID = new Map<string, Rule>(RULES.map((rule) => [rule.id, rule]));

export function ruleOf(id: RuleId): Rule {
  const rule = BY_ID.get(id);
  if (rule === undefined) throw new Error(`no such rule: ${id}`);
  return rule;
}

/** The rules a reviewer may choose from when looking at one topic. */
export function reviewedRules(topic: Topic): (Rule & { id: RuleId })[] {
  return RULES.filter((rule) => rule.topic === topic && rule.judgedBy === "reviewer");
}

export function categoryOf(topic: Topic): Category {
  return topic === "layer" || topic === "layout" || topic === "docs" ? "layering" : topic;
}
