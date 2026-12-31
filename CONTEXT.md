# kvalitet

一个个人定制的代码库质量评估工具：对照一套标准，标记出 Rust 与 TypeScript 代码库中很可能有问题的部分，交给下游 coding agent 修复。它只标记，不修复，也不打分。

## Language

**Finding**:
一处很可能违反 **Rule** 的代码，带有位置、所违反的规则、代价和修复方向；是嫌疑，不是定论。
_Avoid_: 错误、violation、issue（那是 GitHub 上的东西）

**Rule**:
**Standard** 中的一条判断，有稳定的标识和级别；一条 **Rule** 恰好对应一个 **Check**。
_Avoid_: 检查项、规则条目

**Check**:
实现一条 **Rule** 的代码单元，声明自己的检查范围、依赖输入和确认方式。
_Avoid_: 扫描器、检测器

**Category**:
**Rule** 的固定分组，对应一份类别文档。
_Avoid_: 主题、topic

**Standard**:
评估一个代码库所依据的全部规则：**Personal standard** 经该仓库自己的文档细化或推翻之后的结果。
_Avoid_: 指标、metric、配置

**Personal standard**:
工具自带的、对所有代码库都适用的通用规则。
_Avoid_: 默认配置、baseline

**Confirmation**:
一条 **Rule** 判定一个 **Candidate** 是否成立的方式，由该 **Rule** 配置，可以是程序判定、单次 LLM、多次提名加投票等。
_Avoid_: 复核、打分

**Scope**:
一个 **Check** 检查的代码范围。
_Avoid_: 批次、chunk

**Candidate**:
尚未经过确认的疑似 **Finding**。
_Avoid_: 潜在问题、suspect

**Nomination**:
默认确认方式中，从全新的上下文出发，在一段代码中找出 **Candidate** 的一次审阅。
_Avoid_: 扫描、检测

**Vote**:
默认确认方式中，从全新的上下文出发，先尽力反驳、再判断一条 **Candidate** 是否成立的一次审阅。
_Avoid_: 复核、打分

**Gap**:
没有查到的范围或 **Rule**，以及原因；不代表那里没有问题。
_Avoid_: 错误、跳过

**Exemption**:
对一条 **Finding** 作出的“不必改”的决定，附理由，随被评估的仓库保存；相关代码有实质改动后失效。
_Avoid_: ignore、suppress、白名单

**Must-fix**:
不修就会让后续代码继续长歪的 **Finding**，如放错层、与术语表冲突、重复实现。
_Avoid_: error、critical、高优先级

**Optional**:
只影响局部可读性的 **Finding**。
_Avoid_: warning、minor、低优先级

**Module**:
任何有接口和实现的代码单位：函数、类型、文件、目录、crate 或包。
_Avoid_: 组件、component、单元

**Depth**:
一个 **Module** 藏在接口之后的功能，相对于使用者必须了解的接口的多少。
_Avoid_: 嵌套深度、复杂度

**Concept count**:
读懂一层目录或一个文件时，维护者要同时记住的概念数；藏进子 **Module** 的不计入上层。
_Avoid_: 复杂度、文件数

**Reinvention**:
自己实现了标准库、已有依赖、本仓库其他位置或成熟开源库已经提供的东西，且没有写明理由。
_Avoid_: 重复代码（那只是其中一种）

## Relationships

- 一个代码库的 **Standard** 由 **Personal standard** 与该仓库的文档合成，冲突时以仓库文档为准
- 一条 **Rule** 属于且只属于一个 **Category**，并恰好对应一个 **Check**
- 一个 **Check** 声明自己的 **Scope** 和 **Confirmation**
- 一条 **Finding** 违反 **Standard** 中的一条 **Rule**，要么是 **Must-fix**，要么是 **Optional**；按不修的代价区分，与把握大小无关
- 一条 **Finding** 的身份由 **Rule** 与位置决定，位置不含行号
- 一条 **Exemption** 只针对一条 **Finding**；被豁免的 **Finding** 不再报告
- 一个 **Candidate** 经过 **Confirmation** 成立后成为 **Finding**

## Flagged ambiguities

- “规则”与“lint”日常可以混用，但领域里只说 **Rule**（需求与定义）和 **Check**（实现）；**Lint** 只是对产品形态的口语称呼。
- 一次运行只有一种操作，全量或变更范围只是范围参数；不再有 Inventory 与 Change review 两个领域概念。与上一次结果对照是报告层的能力。
- 不再使用 Review unit 这个词，改为 **Check** 声明的 **Scope**。
- 不使用 Layer map 这个词；各层的路径与允许的依赖是 `layer/forbidden-dependency` 的配置。
