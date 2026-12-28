# 每个 Check 自己声明范围、依赖输入和确认方式

每个 Check 自己声明：

- `targets`：要检查哪些位置（文件、符号、目录、全库）
- `inputs`：缓存依赖哪些输入
- `confirmation`：LLM 判定时默认怎么确认

引擎只负责遍历、缓存、调用确认、收集 Gap 和生成报告，不认识任何具体 Rule。

## Rejected alternatives

- **中央按 topic × scope 生成审阅单位**：新增规则需要修改中央逻辑，规则自己的证据和范围需求难以表达。
- **缓存只按改动文件失效**：跨文件 Rule（全库签名、术语表、调用者）会读到过期结果。

## Consequences

- 新增一条 Rule 只需加一个目录并在 `src/rules/registry.ts` 加一行。
- 缓存正确性依赖 Check 如实声明 `inputs`；漏声明会读到旧结果，需要用测试兜底。
- 每条 Rule 的确认方式可以不同，统计和报告需要保存“如何确认”的信息，而不只是票数。
