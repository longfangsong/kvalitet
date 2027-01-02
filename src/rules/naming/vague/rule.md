---
id: naming/vague
severity: optional
---

名字没有说清它是什么或达成什么，例如 `Manager`、`Helper`、`Util`、`data`、`handle`。

什么不算：

- 在所在模块的语境里已经清楚的短名字，包括几行之内就能看清用途的局部变量和闭包参数。
- 名字说错了内容或行为的，属于 naming/misleading。
- 重复了路径里的词的，属于 naming/repeated-path。
- 仓库文档明确写明了命名理由的。
