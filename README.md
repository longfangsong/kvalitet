# kvalitet

带 LLM 的 lint：对照一套标准，标记出 Rust 与 TypeScript 代码库中设计上很可能有问题的部分，例如放错层、名不副实、重复造轮子、模块过浅。它只标记，不修改代码，也不打分；结果是嫌疑，不是定论。

本文说明怎样手动运行它。

## 需要什么

| 需要 | 什么时候需要 | 说明 |
|---|---|---|
| Node.js ≥ 24 和 npm | 总是 | |
| git | 总是 | 被评估的项目必须是至少有一次提交的 git 仓库 |
| [pi](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) 和一个可用的模型 | 运行由 LLM 判断的规则 | 15 条规则中有 13 条 |
| Rust 工具链和 `rust-analyzer` | 被评估的项目含 Rust | |
| `tar` | 用 `--since` 且运行 LLM 规则 | macOS 和 Linux 通常自带 |
| 网络 | 运行 LLM 规则 | 除了访问模型，还会向 npm 或 crates.io 查询推荐的包是否存在，只发送包名 |

被评估的项目还要满足：

- **依赖已经装好**，例如运行过 `npm install`，否则引用关系查不准。
- **TypeScript 项目有 `tsconfig.json`，Rust 项目有 `Cargo.toml`。** 没被它们覆盖的文件不会检查，报告里会列出。
- **代码可信。** 分析 Rust 会执行项目的构建脚本和过程宏。

> 运行 LLM 规则时，代码和仓库文档会发给你选的模型服务商。

## 安装

kvalitet 还没有发布到 npm，需要从源码构建：

```sh
git clone https://github.com/longfangsong/kvalitet.git
cd kvalitet
npm install
npm run build
```

要运行 LLM 规则，再安装 pi、登录，并查看可用的模型：

```sh
npm install -g @earendil-works/pi-coding-agent
pi auth login <provider>
pi --list-models
```

要评估 Rust 项目：

```sh
rustup component add rust-analyzer rust-src
```

## 运行

在**被评估项目的根目录**运行，路径换成你克隆 kvalitet 的位置：

```sh
cd /path/to/your-project
alias kvalitet='node /path/to/kvalitet/dist/cli/main.js'
```

先不用模型试一次，确认环境没有问题。这一步很便宜，只运行两条由程序判定的规则：

```sh
kvalitet check --no-llm
```

看报告末尾“没查的部分”：LLM 规则显示“本次不使用模型”是正常的；出现“索引失败”则要先解决。

然后带上模型运行：

```sh
kvalitet check --model <provider/model> --since main   # 只查相对 main 的改动，含未提交的
kvalitet check --model <provider/model>                # 查整个代码库
```

**建议从 `--since` 开始。** 全量运行的调用很多：每个目标默认审阅 4 次（部分规则 2 次），每条疑似问题再投 1 票或最多 3 票，因规则而异。以本仓库为例，73 个文件约有 530 个目标，仅第一步就要 1700 多次调用。中断后重新运行同一命令会接着跑，没变的代码会复用结果。

### 命令与选项

| 命令 | 作用 |
|---|---|
| `kvalitet check` | 运行检查，并把报告打印出来 |
| `kvalitet label` | 逐条标注最近一份报告是否值得改，统计认同率 |
| `kvalitet rules` | 列出全部规则、级别和启停状态 |

| `check` 的选项 | 作用 |
|---|---|
| `--since <rev>` | 只查与 `<rev>` 的共同祖先之后的改动 |
| `--model <provider/model>` | 指定模型，优先于配置里的全局模型 |
| `--no-llm` | 完全不调用模型，只运行由程序判定的规则 |
| `--fresh` | 丢弃缓存和断点，从头运行 |

## 配置（可选）

不写配置也能运行。需要时在被评估的项目里创建 `.kvalitet/config.json`：

```json
{
  "model": "provider/model",
  "thinking": "high",
  "concurrency": 4,
  "rules": {
    "naming/vague": { "enabled": false },
    "reinvention/internal": {
      "confirmation": { "kind": "nominate-vote", "nominations": 2, "votes": 3, "needed": 2 }
    }
  }
}
```

想省调用，可以停用一些规则、减少 `nominations`，或把 `confirmation` 设为 `{ "kind": "single" }`，只审阅一次。

**分层。** `layer/forbidden-dependency` 默认采用 `domain`、`application`、`infra` 三层；约定不同的项目可以自己声明，写法见[设计文档](docs/design.md#声明层间依赖)。

**项目文档。** 工具会读取 `CONTRIBUTING.md`、`docs/adr/*.md` 和术语表 `CONTEXT.md`，其中写明的约定优先于自带的标准。`misplaced` 和 `mixed-roles` 需要前两种之一，术语类规则需要术语表，没有时不会运行。

**豁免。** 不认同某条结果时，把报告里该条附带的 JSON 补上理由，放进 `.kvalitet/exemptions.json` 的数组里。相关代码有实质改动后，豁免会失效。

## 结果在哪里

报告和缓存不会写进被评估的项目，而是放在 `~/.local/state/kvalitet/<项目标识>/`：

- `reports/latest.md`、`reports/latest.json`：最近一次的报告，同目录下保留历史
- `work/`：索引、缓存和断点
- `labels.json`：标注结果

报告会与最近一次对照，标明新出现、仍存在和已消失。只有范围相同的两次才能对照：都是全量，或都是相对同一个提交的改动。

## 常见问题

| 现象 | 处理 |
|---|---|
| `没有指定模型` | 加 `--model`，或在配置里写 `model` |
| `spawn pi ENOENT` | 没有安装 pi，或它不在 `PATH` 里 |
| `模型连续失败，已停止调用` | 用 `pi auth check --provider <provider>` 检查登录，再重新运行 |
| `Rust 索引失败` | 确认 `rust-analyzer --version` 能运行，且项目能通过 `cargo check` |
| `TypeScript 索引失败` | 确认依赖已安装，`tsconfig.json` 有效 |
| `没有被任何索引覆盖` | 这些文件不在任何 `tsconfig.json` 或 Cargo 项目里 |

## 开发

```sh
npm run check   # 类型检查
npm test        # 测试，不调用真实模型
```

词汇见 [CONTEXT.md](CONTEXT.md)，需求见 [PRD](docs/prd/0001-codebase-quality-findings.md)，设计见 [design.md](docs/design.md)，规则在 [src/rules/](src/rules)。
