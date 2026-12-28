# 造轮子

这一类的 Rule 判断实现是否重复了标准库、已有依赖、仓库内其他位置或成熟开源库已经提供的东西，且没有写明理由。

本类规则：

- `reinvention/internal`：仓库内其他位置已经实现了同一件事。
- `reinvention/available`：标准库或已有依赖已经提供了同样的功能。
- `reinvention/new-dependency`：有成熟的开源库可以代替。
