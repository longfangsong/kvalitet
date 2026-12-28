# 规则需求与 Check 实现放在一起

每条 Rule 的需求（`rule.md`）和它的实现（`check.ts`）放在同一个目录 `src/rules/<category>/<rule>/`。类别说明放在 `src/rules/<category>/README.md`。

需求文档不放在 `docs/` 下，是因为规则会不断增加，文档和实现分开放容易脱节；放在一起后，新增规则就是新增一个目录，改规则时需求与代码一起改。`rule.md` 是 Rule 含义的唯一权威来源，LLM 提示词直接引用它，避免两处抄写同一段规则文字。

## Rejected alternatives

- **Personal standard 放在 `docs/` 下**：需求与实现分离，扩展规则要改两处，且容易出现文档描述了但没实现、或实现了但文档没写的偏差。
- **规则文字写在代码里**：需求被藏在实现细节中，非代码读者不容易看到完整规则。

## Consequences

- 构建发布时必须把 `rule.md` 一并带入 `dist`（或从源码目录读取），否则运行时找不到规则需求。
- 类别由目录决定，Rule 的稳定标识由 `rule.md` 的 frontmatter 决定。
- 规则目录是生成的索引，不重复需求正文。
