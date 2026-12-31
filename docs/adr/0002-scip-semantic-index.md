# 用 SCIP 语义索引作为静态事实的来源

依赖方向、调用者数量和纯转发都要求准确知道“谁引用了谁”。我们用 SCIP 索引获取这些事实：Rust 由 rust-analyzer 产出，TypeScript 由 scip-typescript 产出。两种语言格式相同，后续分析只写一套。

机械依赖方向检查（`layer/forbidden-dependency`）直接使用这些引用；Depth、造轮子等 Rule 也需要引用关系和符号事实。

## Rejected alternatives

- **语法匹配（tree-sitter、ast-grep）**：不要求项目能被解析，但引用只能靠猜，相关判断就不可信。

## Consequences

- 被评估的项目必须先装好依赖。条件不具备时，相关检查列为 Gap，不退回语法猜测。
- 分析 Rust 项目会执行它的构建脚本和过程宏，所以只能评估信任的仓库。
- SCIP 不区分 `import type` 与普通 `import`，TypeScript 需要另补一个语法检查。
- rust-analyzer 会为宏生成的定义报错。在 roddare 上抽查，未见影响。

**何时重新考虑**：某个索引器停止维护，或经常无法索引目标项目。
