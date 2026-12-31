---
id: naming/repeated-path
severity: optional
---

导出/公有的类型、类、接口和 trait，名字以它所在模块的名字开头，例如 `keeper::KeeperConfig` 或 `keeper.ts` 里的 `KeeperConfig`。路径已经说明了这个词，应当去掉。由程序判定。

在按名字导入的语言里，调用方需要区分时自己改名：`import { Config as KeeperConfig } from "./keeper.ts"`。

模块名取文件名；入口文件（`mod.rs`、`index.ts` 等）取所在目录名。比较时按单词，不分大小写和单复数。

什么不算：

- 名字与模块名完全相同，例如 `finding.ts` 里的 `Finding`。
- 函数和方法。
- 路径上更高层目录的词。
- 测试代码。

有意为之的例外写成 Exemption。
