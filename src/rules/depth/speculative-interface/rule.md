---
id: depth/speculative-interface
severity: optional
---

抽象接口只有一个实现，也没有第二个实现的具体计划。

实现个数先由程序数出，测试替身也算一个实现；只有恰好一个实现的接口才会交来判断。没有写 `implements` 的 TypeScript 实现数不到。

什么不算：

- 测试替身确实在用的，包括由宏生成的。
- 描述数据形状的类型。
- 仓库文档明确写明了理由的。
