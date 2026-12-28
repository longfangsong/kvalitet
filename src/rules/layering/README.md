# 分层与层内组织

这一类的 Rule 判断代码该属于哪一层、是否同时承担多种角色，以及同一目录里的东西是否属于同一类、调用者与被调用者是否并列。

本类规则：

- `layer/misplaced`：整个文件、类型或函数放错层。
- `layer/mixed-roles`：一个函数同时做了规则、机制、编排中的几样。
- `layout/mixed-kinds`：同一目录的直接子项不是同一类东西。
- `layout/caller-beside-callee`：调用者与被调用者并列。
- `docs/mismatch`：某一层大面积违反同一条依赖规则，文档与代码不一致。
