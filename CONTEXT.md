# kvalitet

一个个人定制的代码库质量评估工具：对照一套标准，标记出 Rust 与 TypeScript 代码库中很可能有问题的部分，交给下游 coding agent 修复。它只标记，不修复，也不打分。

## Language

**Finding**:
一处很可能违反 **Standard** 的代码，带有位置、所违反的规则、代价和修复方向；是嫌疑，不是定论。
_Avoid_: 错误、violation、issue（那是 GitHub 上的东西）

**Candidate**:
被提名、但尚未经投票确认的疑似问题；赞成票达到门槛后才成为 **Finding**。
_Avoid_: 潜在问题、suspect

**Nomination**:
从全新的上下文出发，在一段代码中找出 **Candidate** 的一次审阅。
_Avoid_: 扫描、检测

**Vote**:
从全新的上下文出发，先尽力反驳、再判断一条 **Candidate** 是否成立的一次审阅；不知道它由谁提名。
_Avoid_: 复核、打分

**Review unit**:
一次 **Nomination** 所看的一段代码，只对照一类规则。
_Avoid_: 批次、chunk

**Gap**:
没有查到的范围或类别，以及原因；不代表那里没有问题。
_Avoid_: 错误、跳过

**Standard**:
评估一个代码库所依据的全部规则：**Personal standard** 经该仓库自己的文档细化或推翻之后的结果。
_Avoid_: 指标、metric、配置

**Layer map**:
一个代码库有哪些层、各在哪里、谁可以用谁以及有哪些例外的声明；从仓库文档提炼而来，经人审查后生效。
_Avoid_: 结构化规则、分层配置

**Personal standard**:
工具自带的、对所有代码库都适用的个人通用规则。
_Avoid_: 默认配置、baseline

**Change review**:
对一次变更的评估，参照整个代码库，但只报告该变更引入或加重的 **Finding**。
_Avoid_: 增量扫描、diff 检查

**Inventory**:
对整个代码库现存 **Finding** 的一次盘点，并与上一次对照，标明每条是新出现、仍存在还是已消失。
_Avoid_: 全量扫描、审计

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

**Exemption**:
对一条 **Finding** 作出的"不必改"的决定，附理由，随被评估的仓库保存；相关代码有实质改动后失效。
_Avoid_: ignore、suppress、白名单

**Must-fix**:
不修就会让后续代码继续长歪的 **Finding**，如放错层、与术语表冲突、重复实现。
_Avoid_: error、critical、高优先级

**Optional**:
只影响局部可读性的 **Finding**。
_Avoid_: warning、minor、低优先级

## Relationships

- 一个代码库的 **Standard** 由 **Personal standard** 与该仓库的文档合成，冲突时以仓库文档为准
- 一条 **Finding** 违反 **Standard** 中的一条规则
- **Depth** 看使用者一侧的负担，**Concept count** 看维护者一侧的负担；一个 **Module** 可以很深而 **Concept count** 仍然过多
- 一条 **Finding** 要么是 **Must-fix**，要么是 **Optional**；按不修的代价区分，与把握大小无关
- 一条 **Exemption** 只针对一条 **Finding**；被豁免的 **Finding** 不再报告
- 一条 **Candidate** 来自一次或多次 **Nomination**，或来自上一次 **Inventory** 的 **Finding**；它要经过多次 **Vote**
- **Layer map** 只是仓库文档的机器可读版本；两者不一致时以文档为准
