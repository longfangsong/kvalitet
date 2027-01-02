---
id: reinvention/available
severity: must-fix
---

标准库或仓库已有的依赖已经提供了同样的功能。必须指出具体的 API，并说明行为差异。API 要在所用的版本里确实存在，到标准库文档或依赖的源码里核对过名字、参数和默认行为。

什么不算：

- 本仓库自己的函数已经提供的，属于 reinvention/internal。
- 只是间接引入、没有在依赖清单里直接声明的包，属于 reinvention/new-dependency。
- 已写明自行实现理由的。
- 在库之上做了有意义的适配的。
- 测试代码里为测试专门写的实现。
