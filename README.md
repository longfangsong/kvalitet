# kvalitet

标记 Rust 与 TypeScript 代码库中很可能有问题的部分，交给下游 coding agent 修复。它只标记，不修改代码，也不打分。

需求见 [docs/prd/](docs/prd/)，设计见 [docs/design.md](docs/design.md)，词的含义见 [CONTEXT.md](CONTEXT.md)，代码如何组织见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 运行要求

- Node ≥24、git
- 评估 Rust：`rustup component add rust-analyzer`
- 需要判断的规则：[pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) 及它认识的模型
- 被评估的项目已装好依赖

**只评估信任的代码库**：索引 Rust 项目会执行它的构建脚本和过程宏。

## 使用

```sh
npm ci && npm run build && npm link

export KVALITET_MODEL=<provider/model>
cd <被评估的代码库>

kvalitet init                 # 起草 .kvalitet/layer-map.json；审查后把 reviewed 改为 true
kvalitet inventory            # 盘点整个代码库，并与上一次对照
kvalitet review [基准]        # 只看这次变更引入或加重的问题，含未提交的改动
kvalitet label                # 逐条标注，得到各类别的认同率
kvalitet inventory --no-llm   # 只做程序能判定的检查，几秒完成
```

中断，或模型中途不可用时，再次运行同一命令会接着跑；`--fresh` 从头开始。其余选项见 `kvalitet --help`。

### 数据放在哪里

- 随被评估的仓库提交：`.kvalitet/layer-map.json`、`.kvalitet/exemptions.json`
- 仓库之外，默认 `~/.local/state/kvalitet/`：报告（JSON 与 Markdown）、历史、标注、中断时的进度

不认同某条 Finding 时，把报告中它附带的那行 JSON 补上理由，加入 `exemptions.json` 的数组。相关代码有实质改动后，豁免自动失效。

### 作为库使用

```ts
import { readLayerMap, renderReport, takeInventory } from "kvalitet";

const report = await takeInventory({
  root: "/path/to/repo",
  workDir: "/path/to/scratch", // 库只往这里写
  layerMap: readLayerMap("/path/to/layer-map.json"),
  model: "provider/model",
});
console.log(renderReport(report));
```

`report.gaps` 列出没有查到的部分，不要把它当成没有问题。

## 开发

```sh
npm run check && npm test

KVALITET_MODEL=<provider/model> npm run eval:broken          # 故意写坏的样本能查出多少
npm run eval:stability -- <报告一.json> <报告二.json>        # 同一提交两次独立评估的重合率
```

`eval:*` 使用真实模型，不属于日常测试。
