---
id: layer/forbidden-dependency
severity: must-fix
---

一层的代码使用了它不允许依赖的层。各层的路径和允许依赖的层可以由仓库在这条 Rule 的 `options.layers` 里声明；没有声明、但有与 `application/` 或 `infra/` 并列的 `domain/` 时，采用默认的领域驱动设计分层。由程序判定。

| 默认的层 | 目录 | 可以使用 |
|---|---|---|
| domain | `domain/` | 只有自己 |
| infra | `infra/`、`infrastructure/` | domain |
| application | `application/` | domain、infra |

与这些目录并列的入口文件（`main.rs`、`index.ts` 等）在各层之上，可以使用任何一层。

- 同一层之内可以互相使用；其他层只有列在 `mayUse` 里才能使用，不会传递。
- 只导入类型也算依赖。
- 每个文件对每个被用到的文件报一条。
- 一层中至少 3 个、且至少一半的文件违反同一条依赖规则时，在报告的“同一根因”里汇总：很可能是声明与代码不一致，要由人决定改哪边。

什么不算：

- 测试代码里的使用。
- 对外部包的使用。

既没有声明、也没有上述目录时，这条 Rule 不查，记为 Gap；其余不属于任何一层的文件也记为 Gap。有意为之的例外写成 Exemption。
