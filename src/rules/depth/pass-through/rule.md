---
id: depth/pass-through
severity: optional
---

Module 只是把调用转给另一个 Module，删掉它，复杂度不会在调用者那里重新出现。

什么不算：

- 补上了默认值、不变量、权限或词汇翻译的。
- 入口装配代码。
- 仓库文档明确写明了理由的。
