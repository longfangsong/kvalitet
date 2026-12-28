# 设计

需求见 [PRD 0001](prd/0001-codebase-quality-findings.md)，词的含义见 [CONTEXT.md](../CONTEXT.md)，关键取舍见 [adr/](adr/)。

## 形态

- TypeScript，Node ≥24，用 `tsc` 编译后发布到 npm；库和 CLI 在同一个包里。
- **库**：宿主传入代码目录、Layer map、Exemption、上次的结果、临时目录、模型名和并发数（默认 4）；库返回结果，不自行决定任何持久化位置，只规定数据格式并提供读写函数。
- **CLI** 是第一个宿主。Layer map 和 Exemption 放在被评估仓库的 `.kvalitet/`，报告和历史放在仓库外。报告以 JSON 为准，同时生成 Markdown。
- 宿主负责装好被评估项目的依赖，并且只评估信任的仓库。

| 命令 | 作用 |
|---|---|
| `init` | 起草 Layer map |
| `inventory` | 全库盘点；每周触发由外部定时任务负责 |
| `review [基准]` | 评估变更，基准默认是与主分支的分叉点，含未提交的改动 |
| `label` | 逐条标注报告 |

Exemption 直接编辑文件。

## 流程

1. **索引**：生成 SCIP 索引，得到符号、引用和层间依赖；用 jscpd 找相近代码。
2. **机械检查**：依据 Layer map 直接产出 Finding，不经投票。
3. **提名**：每个审阅单位、每个类别 6 次，取并集，再加上上次 Inventory 的 Finding。目录、文件、符号各级都会被审阅，所以要求每个问题只挂在它所在的最小位置。评估目录的深度和名字时，也可以指向其中的文件和符号，这样从不同单位看到的同一问题会得到同一个标识并合并；文件里只有一个符号时，两者的 Depth 问题合并到符号上。依赖方向已由机械检查负责，提名时不再提。
4. **投票**：每条 5 票，至少 4 票赞成。投票同时检查修复方向是否会引入另一类 Finding。
5. **核实**：推荐新依赖时，到 crates.io 或 npm 确认它存在且仍有发布；只发送包名，核实不了就不报。
6. **合并**：规则和目标相同的机械合并；再由 LLM 分一次组，只能分组，不能删除或改写。
7. **对照与报告**：去掉被豁免的，标明新出现、仍存在、已消失，并列出没查的范围和原因。

LLM 通过 `pi` 子进程调用，只给只读工具，并关闭个人的上下文文件、skills 和扩展。每个审阅单位完成后写入临时目录，中断后可以续跑。

| 类别 | 审阅单位 |
|---|---|
| 层的位置、命名 | 文件（逐个判断其中的函数、方法、类型、类、接口；不查字段、参数、局部变量） |
| 层内组织、概念数、目录名 | 目录 |
| Depth | 一个 Module 的接口、实现及其调用者 |
| 造轮子 | 单个函数或类型，附依赖清单、相近代码和全库签名清单 |

## 规则目录

LLM 只能从中选择编号。级别由规则决定。

| 规则 | 含义 | 判定 | 级别 |
|---|---|---|---|
| `layer/forbidden-dependency` | 依赖方向违规 | 机械 | Must-fix |
| `layer/misplaced` | 整个文件、类型或函数放错层 | LLM | Must-fix |
| `layer/mixed-roles` | 一个函数兼做规则、机制、编排；编排里的业务规则只有一行也算，纯流程判断不算 | LLM | Must-fix |
| `layout/mixed-kinds` | 同目录混放不同类的东西 | LLM | Must-fix |
| `layout/caller-beside-callee` | 调用者与被调用者并列 | LLM，附引用数据 | Optional |
| `naming/misleading` | 名不副实 | LLM | Must-fix |
| `naming/vague` | 含糊，或重复路径 | LLM | Optional |
| `naming/avoided-term` | 用了术语表要避免的词 | LLM，附机械匹配 | Must-fix |
| `naming/synonym` | 给已有概念另起名字 | LLM | Must-fix |
| `naming/missing-term` | 新概念缺词条 | LLM | Optional |
| `reinvention/internal` | 仓库内重复实现 | LLM，附重复检测 | Must-fix |
| `reinvention/available` | 标准库或已有依赖已提供 | LLM | Must-fix |
| `reinvention/new-dependency` | 有成熟开源库 | LLM，附包仓库核实 | Optional |
| `depth/shallow` | 接口几乎和实现一样复杂 | LLM | Optional |
| `depth/pass-through` | 纯转发 | LLM，附引用数据 | Optional |
| `depth/speculative-interface` | 抽象接口只有一个实现 | LLM，附引用数据 | Optional |
| `concepts/too-many` | 概念过多 | LLM | Optional |
| `docs/mismatch` | 文档与代码大面积不符 | 机械 | Must-fix |

`docs/mismatch`：同一条依赖规则在某一层被至少 5 个文件、且至少 30% 的文件违反时，合并成这一条。

## 身份与变化

- **同一条 Finding** = 规则编号 + 符号路径，例如 `depth/pass-through` + `infra/sleep.ts#sleep`。改名或移动后视为新的一条。
- **已消失** 分两种：代码已改，或代码未变、仅判断改变。
- **Exemption 失效**：相关符号的代码去掉空白和注释后，指纹改变；目录类的 Finding 看直接子项名单是否改变。
- **Change review**：只审阅改动的文件及其所在目录。机械规则只报落在改动行上的；投票时对照新旧两版，旧版已有且未加重的不通过。

## 测试

- 规则用普通值做单元测试。
- SCIP 解析用小型 Rust 和 TypeScript 样例项目。
- LLM 流程用返回预设答案的假 `pi` 可执行文件。
- 真实模型的准确率与稳定性评测单独手动运行。

## 目前状态

设计中的五步都已实现。写坏的样本在 `evals/samples/`，还没有做的是用真实仓库标注，以确认 PRD 要求的准确率与稳定性；在那之前，后三类规则（造轮子、Depth、Concept count）的结果应当谨慎看待，不可靠的可用 `--disable` 停用。

实现时定下的细节：

- 造轮子只看 5 行以上的函数和类型，测试用例除外。
- 目录有 7 个以上的非入口子项，或文件有 15 个以上的非测试符号，才审视 Concept count。
- 两票反对后结果已定，不再继续投票。
- 推荐的包最近两年内要有发布。
- 模型连续失败 8 次就停止调用，其余列为没查；已完成的审阅保留，再次运行会接着查。
- Layer map 起草时 `reviewed` 为 `false`，改为 `true` 之前不生效。

## 规模

| | 审阅单位 | 提名次数 |
|---|---|---|
| fabrik（55 个文件） | 285 | 1710 |
| roddare（70 个文件） | 951 | 5706 |

投票另计，每条 Candidate 最多 5 次。roddare 的审阅单位有四分之三来自造轮子（逐个函数）。耗时取决于模型服务的吞吐量。
