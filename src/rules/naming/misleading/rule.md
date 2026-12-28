---
id: naming/misleading
severity: must-fix
---

名字与实际内容或行为不符，读者只看名字会得出错误结论。例如名为 `get` 却会写入，或文件名叫 `order` 却主要处理库存。

什么不算：

- 导出/公有的函数、方法、类型、类、接口和 trait 的名字（由 `naming/public-contract` 负责）。
- 字段、参数、局部变量。
- 仓库文档明确写明了命名理由的。
