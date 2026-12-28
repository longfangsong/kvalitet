# Depth

这一类的 Rule 判断一个 Module 的接口是否几乎和实现一样复杂、是否只是转发、是否只有一个实现却设了抽象接口。

本类规则：

- `depth/shallow`：接口几乎和实现一样复杂。
- `depth/pass-through`：Module 只是把调用转给另一个 Module。
- `depth/speculative-interface`：抽象接口只有一个实现。
