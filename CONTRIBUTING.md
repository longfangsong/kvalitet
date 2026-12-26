# 参与 kvalitet 开发

词的含义见 [CONTEXT.md](CONTEXT.md)，为什么这样设计见 [docs/design.md](docs/design.md) 和 [docs/adr/](docs/adr/)，如何运行见 [README](README.md)。

## 分层

| 层 | 放什么 | 可以用 | 不可以 |
|---|---|---|---|
| `src/domain/` | 规则目录、Finding 的身份、投票门槛、依赖检查、对照、豁免 | 只有自己，以及 Node 的哈希函数 | 做 I/O、读时钟 |
| `src/application/` | 评估的先后顺序、给模型看什么、问什么 | `domain`、`infra` | 自己决定门槛或身份这类规则 |
| `src/infra/` | git、SCIP、jscpd、pi、包仓库、文件格式 | `domain` 的类型，以及 `RULE_IDS` | 调用其他规则，认识 `application` |

`src/index.ts` 是库的公开接口。`src/cli/` 是它的第一个宿主：只有它决定数据放在哪里。

## 规则

- 新规则先加进 `src/domain/rule.ts`。`meaning` 会原样给模型看，要写清什么**不算**。
- 每条由模型判断的规则，在 `evals/samples/` 里至少有一处故意写坏的代码，并登记在 `planted.json`。样本代码里不要写提示性的注释。
- 查不了的部分必须成为 Gap，不能悄悄略过。
- 用 `CONTEXT.md` 里的词；新概念先在那里加一条。

## 测试

- 规则用普通值测试，测试文件放在被测文件旁边。
- 索引用 `evals/samples/` 的样例项目；模型用 `src/testing/fake-pi.ts`，日常测试不调用真实模型。
- 提交前运行 `npm run check` 和 `npm test`。
