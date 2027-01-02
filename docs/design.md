# 设计

需求见 [PRD 0001](prd/0001-codebase-quality-findings.md)，词的含义见 [CONTEXT.md](../CONTEXT.md)，关键取舍见 [adr/](adr/)。

## 形态

- TypeScript，Node ≥24，用 `tsc` 编译后发布到 npm；库和 CLI 在同一个包里。
- **库**：宿主传入代码目录、配置、Exemption、上次结果、工作目录、模型名和并发数（默认 4）；库返回结果，不自行决定任何持久化位置，只规定数据格式并提供读写函数。
- **CLI** 是第一个宿主：仓库内的配置和 Exemption 放在 `.kvalitet/`，报告、历史、缓存和断点放在仓库外（默认 `~/.local/state/kvalitet/<repo-id>/`）。
- 宿主负责装好被评估项目的依赖，并且只评估信任的仓库。

| 命令 | 作用 |
|---|---|
| `check` | 运行 lint；默认全量，`--since <rev>` 只查变更范围 |
| `label` | 逐条标注报告，统计各类别的认同率 |
| `rules` | 列出已注册的 Rule 及启停状态 |

`--fresh` 忽略缓存与断点从头跑；`--no-llm` 只运行程序判定的 Rule；`--model` 覆盖模型。

## 目录

```
src/
  domain/        规则与 Finding 的身份、豁免、对照、报告类型、确认结果
  application/   运行流程：加载规则、算范围、缓存、确认、对照、报告
  infra/         git、SCIP、jscpd、pi、包仓库、文件读写、缓存存储
  rules/         规则本身，按类别组织
    naming/
      README.md
      misleading/
        rule.md
        check.ts
        check.test.ts
    layering/
      README.md
      ...
    registry.ts  静态注册所有 Check
  cli/
  index.ts       库的公开接口
```

`domain` 不做 I/O、不读时钟；`application` 编排流程；`infra` 提供外部能力；`rules` 是规则实现；`cli` 决定数据放在哪。

## Rule 与 Check

- 一条 Rule 对应一个目录：`src/rules/<category>/<rule>/`，其中 `rule.md` 是需求，`check.ts` 是实现。
- `rule.md` 是唯一权威来源，用简单 frontmatter 带元数据：

```md
---
id: naming/misleading
severity: must-fix
---

导出/公有的函数、方法、类型、类、接口和 trait，名字必须与实现或契约相符……

什么不算：……
```

- 类别由所在目录决定；Rule 的稳定标识由 frontmatter 的 `id` 决定。
- 五类的类别说明放在 `src/rules/<category>/README.md`；规则目录是生成的索引，不重复需求正文。
- `src/rules/registry.ts` 静态导入所有 Check；新增规则加一个目录并在 registry 加一行。

### Check 接口

Check 是判别联合类型：

```ts
export type Target = {
  location: Location;      // 文件、符号或目录
  lines?: number[];
  symbols?: Location[];    // 合并提问时，这个文件里要判断的符号
};

export type CheckContext = {
  codebase: Codebase;
  documents: Document[];   // 仓库文档（CONTRIBUTING、ADR、术语表、manifest）
  options: unknown;        // 经 Check 的 options schema 校验后的配置
};

export type Check<Options = unknown> =
  | {
      kind: "program";
      options?: ZodType<Options>;
      targets(codebase: Codebase): Target[];
      inputs(target: Target, codebase: Codebase): InputRef[];
      program(target: Target, ctx: CheckContext): Candidate[] | Promise<Candidate[]>;
      overview?(findings: Finding[], ctx: CheckContext): { rootCauses: RootCause[]; gaps: Gap[] };
    }
  | {
      kind: "llm";
      options?: ZodType<Options>;
      targets(codebase: Codebase): Target[];
      inputs(target: Target, codebase: Codebase): InputRef[];
      prompt(target: Target, ctx: CheckContext): string;
      subject?: "other-place" | "concept";
      confirmation?: ConfirmationSpec;
    };
```

- 程序判定不经过确认，直接产出 Finding。
- `overview` 在该 Rule 的全部 Finding 出来之后调用一次，用来汇总单条看不出的根因，以及列出没能判定的范围。
- `subject` 表示仅凭位置不足以确定 Finding 的身份：`other-place` 是与另一处成对，一对只算一条；`concept` 是全库范围内的一个概念。
- LLM 判定由 `prompt` 给出问题，由 `confirmation` 决定候选是否成立；默认策略是“多次提名 + 投票”。
- `targets` 和 `inputs` 由 Check 自己声明，中央调度不认识任何具体 Rule。
- 目标带 `symbols` 时，这些符号在一次提名里一起问，Finding 仍定位到单个符号；投票时每条候选只看它自己的符号。`layer/mixed-roles`、`naming/misleading` 和三条 `reinvention/*` 这样做，提问次数约为逐个符号提问的三分之一。
- 变更模式下，engine 只保留被改动触及的目标（合并提问的只保留触及的符号）：文件看改动行是否在文件内，符号看是否与改动行重叠，目录看是否有改动文件在其下，全库目标看是否有任何改动。程序判定的结果再按行过滤，只留下落在改动行上的；被移动的文件整个算作改动。
- Check 产出的位置必须落在 `targets` 声明的范围内；否则丢弃并记为 Gap。

### 类别文档

每个 `src/rules/<category>/README.md` 写：

- 这一类 Rule 判断什么
- 该类 Rule 的列表（可由 registry 生成或人工维护）
- 该类统计口径

## 运行流程

1. **索引**：读取仓库文件、文档和 manifest；生成 SCIP 索引得到符号、引用和包使用；用 jscpd 找相近代码。
2. **准备**：读取配置、Exemption 和上次报告；加载启用的 Rule。
3. **计算目标**：每条 Rule 调 `targets(codebase)`；变更模式下过滤出被改动触及的目标。
4. **执行**：按文件分组，各组并行；一个文件的第一个问题先问完，其余的再并行。所有模型合计的同时调用数不超过并发数；结果按计划顺序汇总。对每个 (Rule, 目标)：
   - 计算缓存键；命中则复用结果；
   - 未命中则运行程序判定，或按配置的确认方式运行 LLM 判定；
   - 失败、输入缺失或模型不可用记为 Gap。
5. **合并**：按 Finding 身份合并，应用 Exemption。
6. **对照**：与上次报告对照，标明新出现、仍存在、已消失，以及代码已改还是仅判断改变。
7. **根因分组**：有模型时把同一根因的 Finding 分组展示，只分组，不删除不改写。
8. **报告**：JSON 为准，同时生成 Markdown。

### 提问的顺序

同一个文件会被十几条 Rule 各问几次。提问从共同的部分写到特有的部分：仓库文档、全库签名（只有 `reinvention/internal` 用）、文件、其他材料，最后才是规则和任务。这样模型服务能复用已经读过的开头；实测未命中缓存的输入约减少一半。

- 新的材料若只有部分 Rule 需要，放在文件之后，不要插进共同的开头。
- 不把几条 Rule 合并成一次提问，也不降低 thinking：实测两者都会明显漏报。

## 缓存

- 缓存单位是 (Rule, 目标) 的结果。
- 缓存键由以下部分组成：
  - Rule 标识
  - `rule.md` 的内容指纹
  - Check 实现文件的内容指纹，以及拼出提问的公共代码的内容指纹
  - 生效的配置（含 options、确认方式）
  - 模型与 thinking 设置
  - 合并提问时的符号清单
  - Check 通过 `inputs` 声明的输入指纹
- `inputs` 可以指向文件、符号、文档、manifest、全库签名等；由 Check 声明，engine 负责计算指纹。
- `registry.test.ts` 逐条核对：改动任何一种事实，只要提示词变了，缓存键就必须变。
- 缓存命中时结果必须与重新计算一致；Check 漏声明输入造成的错误结果由测试兜底。
- 缓存存储在状态目录；`--fresh` 忽略缓存与断点，但默认不删除旧报告。

## 确认方式

- 确认方式是每条 Rule 的配置；Check 提供默认值。
- 内置策略：
  - `program`：程序判定，无投票，仅用于 `kind: "program"` 的 Check。
  - `single`：单次 LLM 审阅。
  - `nominate-vote`：默认；多次独立提名取并集，再对每条 Candidate 独立投票，达到门槛才成为 Finding。
- 配置只允许选择该 Check 支持的策略；`program` Check 只能配置 `program`。
- 每次 LLM 审阅都从全新上下文开始；默认提名 4 次、3 票中至少 2 票赞成，按标注结果调整；剩下的票改变不了结论时就不再投。
- `naming/*`、`reinvention/*` 和 `layout/mixed-kinds` 默认只投 1 票，依据见 [ADR 0004](adr/0004-nominate-then-vote-default.md)。
- 问题成立但提名的修法有害时，投票者要给出可行的修法：给得出就算赞成，Finding 采用这个修法；给不出就算反对。
- 查证只要求投票者做，不要求提名者做：同样 12 个提名问题，要求先查证时输出多 59%、单次慢约 45%，候选没有变多。
- `layer/mixed-roles` 和三条 `reinvention/*` 默认只提名 2 次：在埋入的缺陷上单次提名就全部找到。`naming/misleading` 的隐蔽缺陷单次只能找到约三分之二，保持 4 次。
- 变更模式下，基准提交的代码会导出到只读目录，LLM 审阅者默认可以用工具查看旧实现。
- 模型连续失败 8 次后停止调用，其余范围记为 Gap；已完成的审阅保留。
- 推荐新依赖时，到 crates.io 或 npm 确认包存在且最近两年内有发布；核实不了就记为 Gap 或丢弃该候选。

## 配置与数据位置

仓库内：

- `.kvalitet/config.json`：

```json
{
  "model": "provider/model",
  "thinking": "high",
  "rules": {
    "naming/misleading": {
      "enabled": true,
      "model": "provider/model",
      "confirmation": { "kind": "nominate-vote", "nominations": 4, "votes": 3, "needed": 2 },
      "options": {}
    }
  }
}
```

- `.kvalitet/exemptions.json`：Exemption 数组，每条附理由和指纹。

仓库外状态目录（默认 `~/.local/state/kvalitet/<repo-id>/`）：

- `reports/`：JSON 与 Markdown 报告及历史
- `work/`：库的工作目录，`--fresh` 会清空它
  - `cache/`：每个 (Rule, 目标) 的缓存结果
  - `checkpoints/`：LLM 审阅断点，用于中断后续跑
  - `base/`：变更模式下导出的基准代码
  - 索引与相近代码的中间文件
- `labels.json`：标注结果

级别属于 `rule.md`，不能在配置中修改。

### 声明层间依赖

`layer/forbidden-dependency` 默认采用领域驱动设计的分层：`domain` 只用自己，`infra` 可用 `domain`，`application` 可用两者。只有仓库里存在与 `application/` 或 `infra/` 并列的 `domain/` 时才套用，否则记为 Gap，不要求未分层的项目改用它。

约定不同的仓库在 `options` 里声明各层，声明后完全取代默认值：

```json
{
  "layers": [
    { "name": "domain", "paths": ["src/domain/"] },
    { "name": "infra", "paths": ["src/infra/"], "mayUse": ["domain"] },
    { "name": "application", "paths": ["src/application/"], "mayUse": ["domain", "infra"] }
  ]
}
```

路径可以是目录或文件，匹配最长的生效；`mayUse` 不传递。

`layer/misplaced` 和 `layer/mixed-roles` 在找到默认分层时，只查 `domain/` 所在的那个目录之内的代码；旁边没有分层的 crate 或包不查。

## Finding、身份与对照

- **Finding 身份** = Rule ID + 位置；位置只到文件、符号或目录，不含行号。
- 位置挂在哪一级由 Check 声明；`lines` 只用于展示。
- **Exemption 失效**：相关符号的代码去掉空白和注释后指纹改变；文件类看文件内容指纹；目录类看直接子项名单。
- **对照上次结果**：代码已改或代码未变仅判断改变要注明。
- **Gap**：范围 + Rule + 原因，标明是否可重试；报告中必须列出。

## 测试

- Rule 用普通值做单元测试，测试文件放在被测文件旁边。
- 每条由 LLM 判断的 Rule 在 `evals/samples/` 里至少有一处故意写坏的代码，并登记在 `planted.json`。
- SCIP 解析用小型 Rust 和 TypeScript 样例项目。
- LLM 流程用返回预设答案的假 `pi` 可执行文件，日常测试不调用真实模型。
- 真实模型的准确率与稳定性评测单独手动运行。

## 目前状态与暂缓

- 引擎、配置、缓存、确认、报告和 CLI 已实现。
- 15 条 Rule 已写入 `src/rules/`，其中 `layer/forbidden-dependency` 和 `naming/repeated-path` 由程序判定。
- 每条由 LLM 判断的 Rule 在 `evals/samples/` 里的写坏样本与 `planted.json` 尚未补齐。
- 已用小型样例仓库做过真实模型冒烟测试。
