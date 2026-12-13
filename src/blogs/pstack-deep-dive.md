---
title: "pstack 深度解析：架构、Playbook、原则与验证闭环（v0.15.51）"
date: 2026-12-13
updated: 2026-12-13
category: "技术"
tags:
  - "AI"
  - "pstack"
  - "Cursor"
  - "Claude Code"
  - "软件工程"
description: "基于本地 pstack v0.15.51 源码深度解析 /poteto-mode 路由、22 份 Playbook、24 条工程原则、watch-pr 与 TLA+/Lean 4 statechart 编译器、多模型验证与过夜运行边界。"
---

AI 编程代理能够一次吐出几百行代码，但真正的软件工程远不止生成代码行。你依然需要读懂现有系统，敲定接口与数据形状，验证修改在真实环境里跑通，严格审视每一行 diff，并在不破坏现有功能的前提下把代码合入主干。

`pstack` 正是为了解决这一整段交付链路而设计的工程化插件。它通过一套可组合的技能、工程原则、任务清单和配套程序，把单次对话式的试错改造成有门槛、可验证、能放心并行扩展的研发流程。

## pstack 是什么

`pstack` 最初是一个面向 Cursor 的插件，由曾在 Meta、Netflix 与 Cursor 参与大型代码库和 React Compiler 建设的开发者 Lauren Tan（X 账号 `@poteto`）编写。它的核心目标不是堆高代码产量，而是写出更少、更可靠且可验证的代码，只有在单个代理能够独立交付可信结果的前提下，才把工作交给多个并行代理。

翻开本地安装的 `pstack`（`plugin.json` 版本 `0.15.51`）源码可以看到，它并不是一包简单的提示词片段，而是一个混合了文档规范与可执行程序的完整工程系统。

| 目录或组件 | 文件数 | 行数或体积 | 承担的职责 |
| --- | --- | --- | --- |
| 全部 `.md` 文档 | 149 | 5,807 行 | 插件规则、技能、清单、指南与宿主适配文档全集 |
| `skills/*/SKILL.md` | 60 | 2,139 行 | `36` 个功能型技能（`1,800` 行）与 `24` 条 `principle-*` 原则（`339` 行） |
| `skills/poteto-mode/playbooks/*.md` | 22 | 320 行 | 任务执行清单，平均每份约 `14.5` 行 |
| `skills/poteto-mode/SKILL.md` | 1 | 112 行 | 单入口主路由器与 `24` 条原则的触发索引 |
| `skills/poteto-mode/worker.md` | 1 | 11 行 | 子代理递归契约，规定首行加载要求与 PR 上限 |
| `agents/*.md` | 2 | 46 行 | 内置子代理 `agents/poteto-agent.md`（`11` 行）与 `agents/comment-sicko.md`（`35` 行） |
| `docs/guide/*.md` | 11 | 1,188 行 | 官方上手指南与排坑说明 |
| `docs/harness/antigravity.md` | 1 | 91 行 | Cursor 到 Antigravity 的宿主接口适配表 |
| `skills/statechart/scripts/` | 496 | 34,528 行 | TLA+ 与 Lean 4（`v4.34.1`）状态图编译器与测试语料 |
| `skills/poteto-mode/scripts/watch-pr/` | 12 | 3,819 行 | TypeScript PR 看护引擎，其中 `policy.ts` 单文件 `842` 行 |

好在平时使用并不需要背下这些目录和命令。绝大多数场景下，你只需要先输入一个统一入口。

```text
/poteto-mode
```

说明你要达成的目标和验收标准后，`/poteto-mode` 会自动匹配清单、列出待办步骤、按节点加载所需技能、调度子代理，并在汇报完成前索要真实运行证据。

## 为什么会有 pstack

Lauren 在 Cursor 的日常开发经验中发现，单靠命令行手工调度多个代理，协调成本会迅速压垮开发者本人。即便工具支持在任务中途切换模型、为子代理分配不同推理档位、快速压缩上下文并调用内置浏览器或设计工具，多开窗口依然不是效率瓶颈的真正解法。

把 Coding Agent 当成新入职的工程师来管理，逻辑会清楚得多。新人必须先学会团队怎么查历史、怎么定边界、怎么写复现脚本、怎么证明修改没破坏别处，然后才谈得上独立接任务。`pstack` 的思路就是先让一个代理从头到尾跑稳闭环，再放大并行规模。每当代理在真实开发里反复踩进同一类坑，这个教训就会被沉淀成清晰的清单步骤或代码级硬拦截。

## pstack 能在 Cursor 以外运行吗

可以。虽然 `pstack` 原生面向 Cursor 构建，但它的主体是标准的 `SKILL.md` 文件，这与 Claude Code、Antigravity、Codex 和 GitHub Copilot 等主流编码代理读取的技能格式一致。

在 `v0.15.51` 与配套生态中，跨宿主支持已经不再只是手工复制文件。Claude Code 提供了官方插件市场安装方式，通过 `/pstack:poteto-mode` 和 `/pstack:setup-pstack`（将模型配置写入 `~/.claude/rules/pstack-models.md`）即可运行。Antigravity 则在插件内部直接附带了 `91` 行的 `docs/harness/antigravity.md` 适配文档，把 Cursor 工具名、精确模型标识和云端沙箱分别映射到 `invoke_subagent`、四档枚举（`inherit`、`pro`、`flash`、`flash_lite`）和 `Workspace: "branch"` 或 `"share"`，并在 `~/.gemini/config/rules/pstack-models.md` 中使用 `trigger: always_on` 声明生效。社区分发工具 `pstack-all`（`npx pstack-all`）还会把这套技能进一步打包适配到 Codex、GitHub Copilot 与共享目录 `~/.agents/skills/`。

离开 Cursor 后，部分原生集成特性需要降级或改用外部等价工具。

- `/add-plugin` 插件安装入口改由各宿主的插件市场命令或 `npx pstack-all` 承担。
- `~/.cursor/rules/pstack-models.mdc` 模型规则文件按宿主路径迁移，且并非所有宿主都支持按每个子代理精确指定不同厂商的细粒度模型名。
- Cursor 原生的 `/loop` 定时循环、Automations 与内置 Bugbot 无法在其他宿主直接触发，例如 `docs/harness/antigravity.md` 明确规定遇到纯 Cursor 专属步骤时打印一行 `Skipped in Antigravity: <step>. <reason>.` 后继续推进主流程，PR 操作则透明改用 `gh`。

因为核心的 Playbook、工程原则以及 `/how`、`/why`、`/interrogate` 都是结构化指令和通用脚本，它们在非 Cursor 环境下同样能跑通主要研发流程。

## pstack 怎么用

在 Cursor 安装插件并执行一次模型配置后，新开对话触发 `/poteto-mode`，用自然语言说明你想解决的现象、完成判据以及不可破坏的现有行为。后续由主路由器匹配清单并接管推进。

## 安装与模型配置

在 Cursor 对话框中可以直接通过内置命令安装插件。

```bash
/add-plugin pstack
```

如果使用 Claude Code，则从插件市场添加并安装。

```bash
/plugin marketplace add cursor/plugins
/plugin install pstack@cursor-plugins
```

如果团队同时使用 Codex、Antigravity、GitHub Copilot 或共享技能目录，也可以运行 `npx pstack-all` 一键同步适配版本。

装完插件后，紧接着运行配置技能设定不同职责的模型与推理预算。

```text
/setup-pstack
```

`/setup-pstack` 会检测当前会话可用的模型，并将你的选择幂等写入规则文件（Cursor 下为 `~/.cursor/rules/pstack-models.mdc`，Claude Code 下为 `~/.claude/rules/pstack-models.md`，Antigravity 下为 `~/.gemini/config/rules/pstack-models.md`）。这套配置以 `# defaults: 3` 为版本标识，把职责拆为 `9` 个角色并划分三组。

1. **核心研发与文字判断（5 个角色）**。`feature, refactoring`、`bug-fix`、`perf-issue`、`hillclimb` 与 `judgment and prose`，在默认 `large` 预算下全部使用最高档推理（Cursor 默认值为 `claude-opus-5-5-xhigh-fast`）。
2. **多模型对抗面板与裁判（3 个角色）**。`arena runners` 与 `interrogate reviewers` 默认拉起三个模型共同参与（`claude-fable-5-2-high`、`claude-opus-5-5-high-fast`、`gemini-4-neon-xhigh`），而 `arena cross-judge pool` 默认包含 `claude-opus-5-5-high-fast` 与 `gemini-4-neon-xhigh`，执行时会避开与父会话同一厂商的模型。
3. **机械分片与验证（1 个角色）**。`swarm workers` 默认降一档推理执行批量任务或独立验证（Cursor 默认值为 `claude-opus-5-5-high-fast`）。

预算提供 `large`（`xhigh`）、`medium`（`high`）和 `small`（`medium`）三档，沿 `xhigh > high > medium > low` 阶梯整体平移并封顶在 `xhigh`。若将某个角色设为 `auto` 或 `inherit-parent`，子代理就会继承父对话当前模型，且这类条目不会担任跨厂裁判。

完成设置后新开一个对话加载规则，就可以发出第一个带明确验收标准的指令。

```text
/poteto-mode 给这个命令加上 --json 参数。保持原有纯文本输出不变。分别对照示例项目验证两种格式。
```

## pstack 架构

### /poteto-mode 如何工作

`pstack` 极力避免开局就把 `60` 个技能和几千行规范一次性塞进对话上下文。在这些技能的 YAML Frontmatter 中，有 `59` 个明确设置了 `disable-model-invocation: true`，只有 `setup-pstack` 例外。安装后日常问答几乎不占上下文预算。

当用户显式调用 `/poteto-mode` 时，整个路由与子代理隔离机制按以下路径展开。

```text
用户请求 (/poteto-mode)
  |
  v
主路由器 skills/poteto-mode/SKILL.md (112 行)
  ├── 内联 24 条原则单行索引 ──(命中触发条件)──> principle-*/SKILL.md (平均 14 行)
  └── 匹配 1 份 Playbook (平均 14.5 行)
        ├── 按步骤加载对应功能 Skill
        └── 派生子代理 agents/poteto-agent.md
              └── 首行执行 Read skills/poteto-mode/worker.md (11 行) -> 重读主路由器
```

作为中枢的 `skills/poteto-mode/SKILL.md` 全文只有 `112` 行。它接到请求后做三件事。

1. **只读原则索引，命中再读全文**。路由器内联了 `24` 条原则的一句话触发条件，只有当前步骤真正遇到对应冲突（例如同一假设连改两次仍失败），才去读取 `skills/principle-*/SKILL.md`（总计 `339` 行）。最终回复被硬性约束为只能引用本轮实际读过全文的原则。
2. **整份抄录 Playbook 到待办清单**。匹配到对应的工作清单后，代理必须把清单步骤原样写入待办列表，防止模型跳读、漏掉复现或验证步骤。
3. **用两道契约锁住子代理不跑偏**。`skills/poteto-mode/SKILL.md` 规定启动任何子代理时，指令第一行必须是 `Read <path>/worker.md before anything else.`。这 `11` 行的 `skills/poteto-mode/worker.md` 明确子代理服务于最终人类操作者，严格继承派发词里的门槛但不私自加戏，并且锁定 PR 标题（`type(scope): subject`）和正文上限（最多 `40` 行且按固定六段组织）。同时，`agents/poteto-agent.md`（`11` 行）强制委派代理在动工前重读完整的 `poteto-mode` 规范，若随意替换成通用子代理 `generalPurpose`，就会漏掉整套规则。除需保留本地未提交修改或运行进程外，系统默认每次都起新子代理，保持上下文干净。

在 Cursor 里直接按回车发送 `/poteto-mode`，技能只附着在当前一轮消息中；从斜杠菜单选中后按 Option+Enter（Mac）或 Alt+Enter（Windows）将其开启为 Custom Mode，模式才会持续留在整个会话里。当你在同一会话切换到全新任务时，只需加上 `new task` 提示路由器重选清单。

```text
/poteto-mode new task. 查清为什么退出登录后缓存条目仍然保留。暂时不要修改任何代码。
```

## 22 份 Playbook 各自负责什么

`skills/poteto-mode/playbooks/` 下共有 `22` 份清单，合计只有 `320` 行（平均每份约 `14.5` 行）。它们覆盖了从查源码到合并栈的完整生命周期，按职责可以分成六组。

### 改动前先搞清现状

`investigation` 专门处理只读问题。它会先用 `/how` 梳理现状，追问历史意图时再调 `/why`。

```text
/poteto-mode 这套通知重试逻辑是怎么工作的？我们是不是为每条通知都单独查了一次订阅者列表？
```

这种问法不会改动任何文件，适合刚接手陌生模块时先建立心智模型，避免一上来就对着症状打补丁。

### 编写与修改代码

`pstack` 把日常编码拆成七份专用清单，各自强制不同的起步动作。

- **`bug-fix`**。强制先用最小步骤把缺陷复现出来，列出相互竞争的假说并用运行时证据排除，修完后必须回到同一接口重跑原始复现。
- **`feature`**。先读懂周边架构，对跨越函数边界的改动使用 `/architect` 或 `/arena` 锁定数据结构与模块形状，委派实现并在真实运行面验证。
- **`refactoring`**。先用特征测试、快照或等价脚本锁定当前行为，再分小步调整结构，确保每一步行为检查都保持通过。
- **`perf-issue`**。必须先采集性能轨迹并记录基准数据，对比改动前后数字，不接受“感觉变快了”。
- **`hillclimb`**。围绕单一目标指标做多轮科学调优，每轮提出假设、实测对比，仅提交带来真实提升的改动。
- **`prototype`**。花最低成本写出可抛弃的验证原型，用运行观测代替口头争论，快速拍板设计或交互分叉。
- **`visual-parity`**。围绕 UI 像素对齐展开，以双截图对比为依据，把任何非零像素偏差都当成失败。

### 只诊断不改码

`runtime-forensics` 与 `trace-forensics` 属于纯诊断清单。前者通过埋点抓活体进程的异常（如内存泄漏、空闲 CPU 空转或界面卡顿），后者直接分析已捕获的 CPU Profile、Trace、Spindump 或堆快照。两份清单查出根因后直接停止，不夹带任何代码修改，随后由人或新开 `bug-fix`/`perf-issue` 任务动手修复。

### 推进长程与多阶段任务

当工作超出单次短对话时，对应四份不同颗粒度的清单。

- **`autonomous-run`**。在单任务上持续运行直到可判定的完成条件通过。
- **`multi-phase-plan`**。处理需要分阶段推进或拆成多个栈式 PR 的大型改造。
- **`autopilot-full`**。面对一组相互独立的 PR 队列，为每个 PR 分配独立所有者代理从开发一路推到自动合入。它默认“虚拟机随时可能宕机（Assume the VM dies）”，要求早期开 PR 并立即推送与记录决策日志，强制使用绑定最后已知 SHA 的 `--force-with-lease`。根协调层靠每小时一次的 `/loop 1h` 巡检叶子代理的真实副作用（是否有提交或新日志行），而非轻信状态文本；放宽任何检查门槛必须有验证者证明加根节点复签，软失败或被禁用的检查会被直接删掉。
- **`autopilot-stack`**。逻辑与 `autopilot-full` 相似，但不执行最终合入，而是停在全员验证完毕的待审栈状态，等待人类批复后再由人落地。

### 安全交接与恢复上下文

`session-pickup` 负责接盘前一个代理中断的工作，它会读取旧代理的对话记录、所在分支与决策日志，理清已完成部分和未决问题后再续跑。`pause-safely` 则处理交接的另一端，在合适的阶段边界落盘状态、清理临时现场，确保后续代理能无缝接手。

### 维护交付流水线与技能质量

最后六份清单管住代码合入、环境清理和插件自身的迭代。

- **`opening-a-pr`**。被其他清单在收尾时调用，把小而有序的提交整理成符合 Conventional Commits 标题规范、正文精炼易读的待审 PR。
- **`babysit`**。专门看护 PR 或 PR 栈直到具备合入条件，严格按“冲突、评审线程、CI”顺序处理，不越权代人合并。它底层调用 `skills/poteto-mode/scripts/watch-pr/` 提供的 TypeScript 引擎监控状态。
- **`shipping`**。把“准备就绪”和“真正合入”拆开。绿色 CI 与机器人点赞均不构成合入许可，每个 PR 必须由非作者验证者跑通真实路径并给出 `PASS`、`PASS+NOTES` 或 `FAIL` 裁决。从栈底向上逐个合入且严格止步于第一个未验证 PR；针对底座合并导致的 rebase SHA 变化，利用 `git patch-id` 比对补丁指纹与构建等价性，确认旧裁决是否依然有效。
- **`worktree-cleanup`**。在安全检查门禁下回收磁盘空间，配合 `6,317` 字节的只读脚本 `skills/poteto-mode/scripts/worktree-audit.sh` 清理已合入或废弃的 Git worktree 与过期 iOS 模拟器。
- **`authoring-a-skill`**。用于编写或修改 `SKILL.md` 本身，确保技能格式与约束一致。
- **`eval`**。用严格的对照与盲测实验验证某次技能或提示词修改究竟是改进还是噪音。候选工作目录与提示词禁用 `eval`、`test`、`judge`、`rubric`、`score`、`arena` 等元词汇，评判时做 A/B 顺序对调抵消位置偏差并核查篇幅偏差，通过原始转录本审计文件实际打开情况，并按全量分配基数（intention-to-treat）统计最终通过率。

## 用 /how、/why、/teach 与 /recall 理解代码库

`pstack` 中实用度极高的一组技能完全不改代码，专门解决“代码怎么跑的”“当初为什么这么写”和“上次做到哪了”。

### /how 梳理当前实现

当你想弄清一个模块的运行时机制、数据流向或包归属边界时，直接调用 `/how`。

```text
/how 限流器是怎么工作的？
```

在 `skills/how/SKILL.md` 中，它会派发一个只读权限的探索子代理，通读相关源码并站在高级工程师的视角返还一份清晰的系统心智模型。如果目标范围有歧义，代理会直接说明自己的理解并先展开调查，方便你随时纠正方向。

### /why 从历史记录找依据

读当前代码能看出它今天在做什么，却看不出团队当初面对的约束。`skills/why/SKILL.md`（仅 `9` 行精炼规则）明确要求**从记录回答，而不是从当前代码猜**。它会去翻引入该模块和后续每次改动对应的 Git 提交与 PR 讨论，记录线索薄弱时再查外部关联记录，引用原作者的原话，显式标注哪些判断属于自己的推断，并如实说明现有记录回答不了的空白。

### /teach 把机制与历史揉成渐进讲解

当单纯罗列文件路径和原因列表仍然不够直观时，`/teach` 会同时并跑 `/how` 与 `/why`，把运行机制和历史动机编织成一篇通俗连贯的讲解。

```text
/teach 这个 PR 是怎么调整重试逻辑的？说明它修的是根因而不是症状。
```

`skills/teach/SKILL.md` 对讲解方式有一条硬性规定。遇到包含三个及以上活动部件的系统时，不许一口气画一张全量大图，而要分步骤连画几张 Mermaid 图（或空间示意草图），每张只比上一张多加一个新部件，让读者看着系统一步步拼装起来；同时必须保留 `/why` 带回来的不确定性边界，不把推测润色成确定结论。

### /recall 重建最近的工作上下文

几天后再回到同一个功能，或者需要汇总跨对话进展时，`/recall` 会并行扫描当前工作区近期对话转录本（默认最近 7 天，绝不跨项目越界读取）以及版本库、Issue、聊天与错误追踪等共享记录，再用实时的 `git` 和 `gh` 核验状态。

```text
/recall 帮我同步一下上周导出功能做到哪了
```

它按固定结构交回一份紧凑简报，依次包含 `Capsule`（不超过五条总结）、带精确状态标签（如 `[merged #N]`、`[open PR #N]`、`[in flight <branch>]`、`[reverted #N]`）的 `Threads` 列表、最多五条高频未决 `Problems`，以及唯一具体的 `Next move`。

## 用 /architect 与 /arena 先定设计再写码

面对复杂需求，代理最容易犯的错就是看到第一眼能编译的方案就直接开写。这两个技能负责把架构收敛提前到写业务代码之前。

### /architect 先画两种结构再选型

`skills/architect/SKILL.md`（仅 `13` 行）要求在写代码前先追踪改动触及的所有系统，从调用方视角出发，**草拟两种截然不同的结构方案**（包括核心类型、函数签名和模块边界），然后挑选满足“每份状态只有一个所有者、每项任务只有一种做法、调用方需要知道最少细节”的那个版本。如果改动较大或存在明显设计争议，它会直接转交给 `/arena`。一旦在后续实现阶段发现代码里不断冒出多余的类型强转或临时补丁，协议要求推翻草图重新设计，而不是硬往下叠补丁。

### /arena 并行竞选再手工融合

当单一模型尝试很容易锁定错误设计时，`/arena` 按六个阶段组织一场封闭竞赛，即 `Frame`、`Fan out`、`Cross-judge`、`Pick`、`Graft`、`Verify`。

协调者先在内部制定 3 到 6 条可打分的客观量规（rubric），但**对参赛代理完全保密**，只把相同的任务描述发给各个候选模型。每个候选模型在隔离的 worktree 或独立目录里生成方案，并提交设计理由。随后，协调者通读所有方案，并从 `arena cross-judge pool` 挑选**与父会话不同厂商**的模型担任盲审裁判（规则明确 Fable 与 Opus 同属 Claude 厂商，互不裁判）。挑出最易扩展的基础版本后，主代理并不机械拼接代码，而是按 `Redesign from First Principles` 原则手工把落败方案中的一两处闪光点（例如更干净的错误类型或更小的边界接口）融合进来，保持整体逻辑出自同一个心智模型，最后再运行真实验证。

## /swarm 与 /arena 的区别

两者都会同时拉起多个子代理，但解决的问题完全不同。

- **`/arena`** 是“多人同题打擂台”。多个模型解同一个问题，最后比较优劣并融合成一套最终方案。
- **`/swarm`** 是“分片并行或同台竞速”。把大任务切分成互不重叠的子片（或者明确声明竞速分支与选优规则 `first pass`、`rank all`、`best-of`），全部跑完后聚合成一张报告。

```text
/swarm 检查 packages/ 下每个子包的 check.sh。每个子包派一个 worker。汇总成一份报告。
```

`skills/swarm/SKILL.md` 规定每个并发写入工人都必须拿到独立工作区，汇报时只返回 `PASS`、`ISSUES` 或 `BLOCKED` 结论，且必须在报告里附上验证的精确 Commit SHA 与测量方法。漏掉 SHA 或方法的回报会被丢弃并重派一次，防止无依据的口头通过混进汇总表。

## 用 /interrogate 做多模型实证审查

代码写完或审他人分支时，如果让写代码的同一个上下文顺便自查，它很容易顺着原有思路给自己开脱。`/interrogate` 派出多个不同模型的对抗者，各自在复制了未提交改动的独立 `git worktree` 中全力找茬。

```text
/interrogate 审查整个分支。只报告能证明引发 bug 或回退的问题，不要提风格建议。
```

`skills/interrogate/SKILL.md` 设定了一道极其严格的过滤线。所有对抗者提交的每一条缺陷，**必须附带可执行的命令、实际打印的失败输出以及与预期行为的对比**。任何没有跑过的猜测、代码风格意见、命名偏好、结构感想，或者“以后别人改代码时才可能踩到的风险”，全部不允许上报。

随后，主代理在父环境按相同命令逐条复现。只有真正复现失败且确实违背原始意图的缺陷才能进入最终的 `Findings` 列表，其余一律丢弃并在 `Dropped` 项中统计丢弃数量与原因。如果没有任何一条问题能被运行证明，`no verified findings` 就是一个完全合法的结果。

## 24 条工程原则

除了功能型技能，`pstack` 还附带了 `24` 条微型工程原则（`skills/principle-*/SKILL.md`，合计 `339` 行），按职责分为 Core、Architecture、Verification、Delegation 和 Meta 五组。主路由器在启动时只加载它们的单行索引，具体使用到哪条才打开对应的叶文件。

| 组别 | 原则名称 | 核心约束动作 |
| --- | --- | --- |
| Core | `laziness-protocol`、`foundational-thinking`、`redesign-from-first-principles`、`attack-the-premise`、`subtract-before-you-add`、`minimize-reader-load`、`outcome-oriented-execution`、`experience-first`、`exhaust-the-design-space`、`build-the-lever` | 偏向删减代码与最小变更；先定数据结构与脚手架；连改两次同一前提仍失败时先检验前设；先删死代码再新增；降低阅读层数；非琐碎改动优先写可重跑脚本杠杆 |
| Architecture | `model-the-domain`、`boundary-discipline`、`type-system-discipline`、`make-operations-idempotent`、`migrate-callers-then-delete-legacy-apis`、`separate-before-serializing-shared-state` | 用状态机与类型代替散落分支；守卫放在系统边界；让非法状态不可表达；操作幂等收敛；迁完调用方后同波删除旧 API；并行前先隔离共享状态 |
| Verification | `prove-it-works`、`fix-root-causes`、`sequence-verifiable-units`、`test-behavior-not-implementation`、`explain-the-number` | 用真实产物证明工作正常；顺根因修复而非掩盖症状；拆成带验收门禁的小单元依次推进；测可观测行为而非内部实现；报性能数字前先找瓶颈并排除伪测量 |
| Delegation | `guard-the-context-window`、`never-block-on-the-human` | 大输出与长文件阅读分流给子代理；可撤销操作先做再汇报，不为确认小事阻塞推进 |
| Meta | `encode-lessons-in-structure` | 第二次重复同一句叮嘱时停止堆文字，把约束写进 Lint、类型或检查脚本 |

你不需要把这 `24` 条原则当成斜杠命令输入，只要在代理走偏时直接把名字点进对话里。

```text
应用 prove it works。跑一遍真实导入流程并检查实际写入的数据记录。
```

按照 `poteto-mode` 的硬规则，代理在回复里不能只敷衍回一句“已遵守”，必须点出具体哪条原则改变了它的哪项具体决定。

## 验证是工作流的一等公民

在 `pstack` 看来，“构建通过”和“单测全绿”从来不等于“功能真的能用”。真正的验证必须直接匹配本次改动触及的表面。改了 CLI 就实际执行命令，改了前端界面就实际走完交互流程，改了数据迁移就回放真实样本，改了性能就对比采样轨迹，改了存储就读取落盘后的实际值。

### 生成与维护项目级运行时验证

如果仓库还没有现成的端到端验证脚本，可以调用 `/create-verification-skill`。它会先从代码库自行盘点五个维度（用户真实接触的界面、本地启动与真正就绪标志、可编程驱动方式、可观测证据类型、多实例并发隔离能力），绝不把源码里能查到的配置反问用户。随后在仓库内生成 `.cursor/skills/verify-<app>/SKILL.md` 与面向用户视角的 `features/` 功能地图，固定涵盖 `Launch`、`Doctor`、`Drive`、`Evidence`、`Cleanup` 和 `Helpers` 六节。在交差之前，代理必须亲手按这份新技能跑通至少一条业务路径，并且核实 `Cleanup` 清理进程时没有误删保存下来的证据文件。功能演进后，再用 `/maintain-verification-skill` 同步更新地图与驱动脚本，同时严禁为了过检查而删改预期断言掩盖真 Bug。

### 用形式化方法与状态图兜底并发与证明

针对单测难以触及的异步竞态、重试幂等或关键状态机，`pstack` 在 `v0.15.51` 还配齐了形式化验证链条，包括 `/create-formal-verification-skill`、`/maintain-formal-verification-skill` 以及 `496` 个文件（`34,528` 行）的 `/statechart` 编译器。

- **TLA+ 路径**。调用 TLC 检测不变量，设定 `500` 个状态的整图绘制预算。发现破例后逐条剥离已破规则并重跑（重跑上限 `100,000` 个不同状态），输出最短故障轨迹与大白话 Mermaid 状态图。
- **Lean 4 路径（锁定 `v4.34.1`）**。通过 `58,389` 字节的 `skills/statechart/scripts/lean/Extract.lean` 提取证明依赖图和战术树，由 `pipeline.ts` 在图变换后三次调用 `checkAxioms` 并执行 `checkTree`。编译器内置可靠性边界，禁止 `--view` 视图隐藏 `sorry`、失败步骤、自定义公理或未受检的 `native_decide` 计算，一旦越界或版本不匹配直接以退出码 `2` 报错退出（完整证明返回 `0`，存在审计缺口返回 `1`，信号中断返回 `130` 或 `143`）。

## 无人值守与过夜运行

如果想让代理在无人值守的情况下工作几个小时甚至跑通宵，关键不是告诉它“工作四小时”，而是给出一个**机器能自己判定真假的完成谓词**。比如“直到代码中再无旧调用方且全部解析器用例通过”才是可检查的终点。

```text
/poteto-mode 我要去睡了。在一个新 worktree 里把所有调用方迁到新解析器。完成的定义是零残留旧调用方、全部解析器用例通过，并且删除旧 API。维护一份决策日志。提交前不需要问我。/loop 直到完成。遇到硬阻塞再停下汇报。
```

这里的 `/loop` 由 Cursor 宿主提供定时或事件唤醒，内部闭环则交由 `pstack` 的 `autonomous-run` 与 `show-me-your-work` 协作完成。`skills/show-me-your-work/scripts/log.sh`（`1,377` 字节）负责把每一步的时间、阶段、决策、理由、证据和结果以幂等方式追加到一份 TSV 日志里。大型改造中还可以把这份 TSV 随分支一起提交，方便人类第二天早上对照每一行记录审查全部改动。

当你重新回到电脑前，不必自己从头翻几百行聊天记录，直接运行 `/ketchup` 就能拿到按“改了什么”和“等我拍板什么”整理好的纯文本汇总；需要更直观的回顾时，`/ketchup-video` 会把这段进度压缩成带字幕的幻灯片短视频，并在下方附上待决策事项。

## pstack 自带的其他实用技能

除了前面展开的主干流程，`pstack` 还打包了其余一批按需触发的实用技能。

- **需求澄清与表达**。`/poteto-help` 帮你挑选当前最合适的技能并给出可直接发送的提示词；`/in-your-own-words` 让代理在动工前先复述一遍理解是否正确；`/sharpen` 把粗浅需求深化成包含专家起点、工具链和外部校验的提示词；`/reframe` 在你说不清自己要造什么时从相邻领域借用准确术语重写描述；`/bro` 把晦涩的技术回复翻成没有行话的人话。
- **代码质量与静态护栏**。`/tdd` 在存在低成本本地测试路径时先写失败测试再修复，不强行用脆弱 Mock 凑测试；`/typescript-best-practices` 在读写 TS/TSX 时把类型纪律落地成具体语法；`/blast-radius` 追踪看似很小的改动究竟影响多大范围，并跑真实代码证明安全边界；`/benchmark-checklist` 在汇报任何加速或延迟数字前核查限制因素、采样次数与误差。
- **文字洁癖与工程记录**。`/unslop` 剔除破折号、句中冒号和 AI 套话，并默认覆盖 `poteto-mode` 自己的回复；`/technical-writing` 混合 Diátaxis、Google 开发者文档风格、简化技术英语和全球英语四层规范约束文档与 PR 描述；`/no-comments` 召唤内置审计子代理 `agents/comment-sicko.md`（`35` 行）清理废话注释；`/figure-it-out` 在 `22` 份现成清单都不匹配时现场设计带实验回路的临时流程；`/make-bot-ui` 生成通过 Webhook 唤醒远程机器人的安全控制页。

## pstack 不包含什么

清楚工具链的边界，才不会在缺组件时困惑。`pstack` 插件本身**不包含**以下外部依赖。

- **外部套件 `cursor-team-kit` 的工具**。`/deslop`、`control-cli` 和 `control-ui` 来自另一套独立插件，用于合入前清扫和自动化驱动终端与界面。
- **宿主自带机制**。`/loop`、Cursor Automations 以及内置 PR 工具由宿主提供；在其他编码工具中需要依赖各自的任务循环或命令行工具补齐。
- **代码托管 CLI**。交付类清单默认使用 GitHub CLI（`gh`）或 `origin pr`，不依赖 Graphite（`gt`）。

与旧版教程或纯文本提示词库不同的是，本地 `pstack` `v0.15.51` 已经在自身目录内自带了复杂的确定性工程组件，例如 `skills/poteto-mode/scripts/watch-pr/`（`12` 个文件、`3,819` 行 TypeScript 代码与单元测试、编译期类型测试）和 `skills/statechart/scripts/`（`496` 个文件、`34,528` 行编译代码与测试集）。

## 把 pstack 改造成你自己的工作流

`poteto-mode` 固化的是 Lauren 的工程习惯，但 `pstack` 提供了整套自举和做减法的工具，用来沉淀你自己的团队标准。

- **定制专属模式 `/automate-me`**。它会挖掘当前工作区近期的对话转录本，识别你在委派、验证、编码、文档和 Git 流程上反复提出的偏好，经几轮多选确认后生成属于你的 `.cursor/skills/<handle>-mode/SKILL.md`。
- **会话复盘 `/reflect`**。一项复杂任务结束后，从当前对话提取半年后依然成立的经验并路由到具体技能的修改建议，经人审批后再写入本地或个人技能目录，严禁直接修改只读的 `plugins/cache/`。
- **四级结构化纠偏 `/correct`**。当同一类错误在提交历史或评审中重复出现两次以上时，按“架构消除、类型或 Lint 报错、行为测试、规则文档”的顺序自上而下修复。文档规则表每条都必须绑定对应检查器，一旦前三层已经能彻底拦死，就把文字规则删掉。
- **反文档膨胀 `/no-prose`**。定期审计仓库里的 `AGENTS.md`、`CLAUDE.md` 和各类规则 Markdown。把能改成代码和静态检查的条款编码后立即删除原文，剩下的判断性文字拉起三组三重复的盲测消融（完整文档、纯领域规则、零技能极简基线），跑不赢极简基线的文字直接砍掉。

同时，`agents/comment-sicko.md` 在日常收尾时会按五条严格白名单（协议头、外部平台硬限制、合理格式抑制、公共 API 契约、Issue/RFC 链接）清理代码注释，对内部权宜之计的长篇解释直接打上 `MUST KILL` 标记，倒逼团队通过重构和命名消除歧义，而不是靠写注释打圆场。

## 什么场景值得上 pstack

`pstack` 最适合投入在“看起来没问题但跑起来容易出暗病”的真实工程任务上。

以一个典型的支付回调（Webhook）为例。同一个支付单据在网络抖动时可能先后投递两次通知，如果只检查条件分支能不能编译通过，几乎发现不了任何问题。用 `/poteto-mode` 时，你可以把现场、复现动作、终点判据和回归边界一次性交清楚。

```text
/poteto-mode 支付回调可能会为同一笔订单发出两封欢迎邮件。先用两条重复回调载荷把问题稳定复现出来。追踪根因后修复，并验证最终只发出一封邮件。不要改变正常单次支付的履约逻辑。
```

这种任务非常契合 `pstack` 的工作流。但反过来，如果只是改一行配置、修一个文档错别字或调整几个样式间距，强行打开全套流程反而会带来四项明显代价。

1. **小改动的固定启动税高**。匹配清单、加载原则与跑完收尾验证会额外消耗数千 Token 与多轮工具调用，简单编辑不如直接对话修改。
2. **高度依赖本地验证底座**。如果项目没有本地快速启动路径和脚本化的端到端检验手段，再严格的流程也只能停在静态构建，短期内无法放心开启高并发。
3. **单厂商环境会削弱对抗面板**。`/arena` 与 `/interrogate` 依赖调度不同厂商的模型互相找茬与裁判；若宿主只接入单一模型家族或有限档位枚举，多模型视角就会退化成同一模型换不同提示词自言自语。
4. **盲测消融与形式化验证冷启动重**。`/no-prose` 和 `eval` 的三组九次隔离运行适合维护团队共享规范，日常功能开发很难承受；`/statechart` 的 TLA+ 路径首次需要联网下载 TLC 与 Java，Lean 4 路径也强制锁定 `v4.34.1` 工具链。

## 第一次上手的实用流程

不要试图一口气记住全部 `60` 个技能和 `22` 份清单。安装插件并跑完 `/setup-pstack` 后，找一个你平时最头疼的真实 Bug 或中等规模需求，按这个万能模板启动第一轮。

```text
/poteto-mode <你观察到的现象或想实现的目标>。完成的定义是 <一个代理能亲手运行或检查的真实结果>。保持 <绝对不能被改坏的现有行为> 不变。
```

启动后留意待办列表。你会看到代理先把对应的清单步骤原样复制进去，随后只在踩到节点时陆续唤起相应技能。跑通一次完整闭环后，日常再单独试着调用几个最顺手的直达指令。

```text
/how 这个子系统是怎么流转的？
/why 当初为什么设了这个上限？
/interrogate 审查这次 diff
```

当代理给出一段技术上完全正确、但满篇术语读起来很吃力的长解释时，补发一句直白转换。

```text
/bro
```

它会把上一条回复重写成工程师口语，让你三秒钟抓到核心结论。

## 常见踩坑清单

官方指南 `docs/guide/10-recipes-and-pitfalls.md` 总结了几条新手最容易踩的坑。

- **在提示词里手写技能调用顺序**。写出“先用 `/architect` 再 `/arena` 再 `/interrogate`”会打乱 Playbook 原本编排好的依赖节奏，你只需要说明目标、限制和需要覆盖的默认行为。
- **给长程任务写模糊的终止条件**。“把它优化得更好”会让 `/loop` 无从判断何时停止，必须给出明确的命令或产物判据。
- **开局先入为主给出猜测原因**。代理会顺着你指的方向去查，更稳妥的做法是先让它用 `/in-your-own-words` 复述一遍现象，再补充你的怀疑。
- **多个并行写入共用同一个工作区**。几个代理同时改同一份目录只会互相覆盖，必须开启独立云端工作区或显式要求“每次尝试使用独立 git worktree”。
- **还没跑稳单路验证就急着上循环并发**。一个不会自我验真的循环只会以更快的速度产出未验证代码，先建好 `/verify-<app>` 再放大规模。
- **把 `auto` 当成具体模型名称**。在模型配置里，`auto` 和 `inherit-parent` 的意思是留空模型字段，让子代理直接继承父对话正在使用的模型。
- **把编译通过或机器人点赞当成验收通过**。编译只证明语法和类型成立，务必在交付结果里检查真实运行命令、界面操作或采样追踪的输出。
- **自己手写自由发挥的 `SKILL.md`**。新增或修改团队技能应当走 `authoring-a-skill` 清单，保留格式校验与同行审查。

## 总结

`pstack` 做的事情本质上是把一个编码代理硬拆成一套分工明确的研发小队，里面有负责路由的协调者、只读查因的调查员、先画边界的架构师、彼此竞选的候选方案、只拿命令证据说话的挑刺审查员，以及把关最后合入的独立验收员。

这套流程的仪式感确实比普通对话更重，小改动并不值得套用。但它把高可靠性工程最核心的几条习惯变成了可以直接开箱执行的硬约束，即先复现再动手、从调用方接口倒推数据形状、用独立运行结果和跨模型盲审验证改动，以及优先用代码和类型消除重复错误，而不是靠不断加长的提示词祈祷 AI 长记性。

## 延伸阅读与配套资源

- [pstack 工程实战手册（中文完整版）](https://pstack.qiwihui.com/) 与 [pstack English Engineering Handbook](https://pstack.qiwihui.com/en/)
- [pstack 对比 Matt Pocock skills (/grill-me)、gstack 与 Superpowers 选型指南](https://pstack.qiwihui.com/explanation/03-comparing-ai-engineering-workflows.html)（[English comparison](https://pstack.qiwihui.com/en/explanation/03-comparing-ai-engineering-workflows.html)）
- [pstack Skills 与 /poteto-mode 全量速查](https://pstack.qiwihui.com/reference/02-skills-reference.html) 与 [在线 Skills 浏览器](https://pstack.qiwihui.com/tools/skills-explorer.html)
- [形式化验证与状态图实战](https://pstack.qiwihui.com/how-to/08-formal-verification-and-statecharts.html)（日文版 [pstack 形式検証ガイド](https://pstack.qiwihui.com/ja/how-to/08-formal-verification-and-statecharts.html)）
- [快速上手指南](https://pstack.qiwihui.com/tutorials/01-first-verified-task.html) 与多端安装工具 [pstack-all](https://github.com/qiwihui/pstack-all)
