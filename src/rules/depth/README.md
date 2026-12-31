# Depth

这一类的 Rule 判断一个 Module 的接口是否几乎和实现一样复杂、是否只是转发、是否只有一个实现却设了抽象接口。

本类规则：

- `depth/shallow`：Module 没有替使用者藏住什么，包括只做转发。
- `depth/speculative-interface`：抽象接口只有一个实现。
