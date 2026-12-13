---
title: "把 AI 编程纳入工程门禁：pstack (/poteto-mode) 架构拆解与主流工作流对比"
date: 2026-12-13
updated: 2026-12-13
category: "技术"
tags:
  - "AI"
  - "pstack"
  - "Cursor"
  - "Claude Code"
  - "软件工程"
description: "结合本地 pstack v0.15.51 源码，拆解 /poteto-mode 按需路由、watch-pr 与 TLA+/Lean 4 形式化验证机制，并横向对比 Matt Pocock skills (/grill-me)、gstack 与 Superpowers 的适用边界。"
---

很多团队把 AI 编程接入日常开发后，最初都会经历一段代码产出变快的蜜月期，但几周之后往往被审查债务压垮。没有复现门禁、没有独立验收、没有类型与测试兜底的并发修改，会把原本的人工写码时间全部转移成人工排查烂摊子的时间。

为了把单次对话式的试错变成可验证、可并行的研发流程，我基于 `pstack`（`v0.15.51`）源码整理了一套覆盖中、英、日等多语种的 [pstack 工程实战手册](https://pstack.qiwihui.com/)（英文版见 [pstack English Engineering Handbook](https://pstack.qiwihui.com/en/)），并专门编写了源码级别的 [pstack 深度解析](https://pstack.qiwihui.com/guides/pstack-deep-dive.html)。这篇文章提炼了其中最值得放进团队工程实践的三套内部机制，以及它与社区主流工作流的真实差异。

## 从提示词集合到工程门禁

`pstack` 表面上是一组供 Cursor、Claude Code 与 Antigravity 调用的技能包，但翻开 `v0.15.51` 源码可以看到，它由 Markdown 规范与可执行程序共同组成。它把自然语言限制在路由与判断边界内，把真正决定质量下限的环节交给隔离机制和可执行程序。

1. **按需路由与上下文隔离**。插件全部 `60` 个技能目录中，有 `59` 个声明了 `disable-model-invocation: true`，平时问答几乎零上下文开销。显式触发 `/poteto-mode` 后，仅加载 `112` 行的主路由器 `skills/poteto-mode/SKILL.md`、平均约 `14.5` 行的单份 Playbook，以及由 `11` 行 `worker.md` 约束的独立子代理；全部 `24` 条原则只以内联单行索引呈现，命中具体条件时才读取合计 `339` 行的叶文件。具体每个命令的触发条件与跨宿主映射可查阅 [pstack Skills 与 /poteto-mode 全量速查](https://pstack.qiwihui.com/reference/02-skills-reference.html)。
2. **确定性工具替代模型口算**。看护 GitHub PR 合入状态的逻辑没有写成“请模型读取 JSON 后自行判断”，而是实现在 `skills/poteto-mode/scripts/watch-pr/` 下的 TypeScript 引擎中（仅 `policy.ts` 就有 `842` 行并配有编译期类型检查）。针对并发竞态与状态机证明，`skills/statechart/scripts/` 内置了 TLA+ 与 Lean 4（`v4.34.1`）多趟编译器。它在图变换后三次运行 `checkAxioms`，强行禁止 `--view` 视图隐藏 `sorry`、失败步骤或自定义公理，一旦越界直接返回退出码 `2`。中文实战用法见 [形式化验证与状态图实战](https://pstack.qiwihui.com/how-to/08-formal-verification-and-statecharts.html)，日文版参考 [pstack 形式検証ガイド（TLA+・Lean 4・/statechart）](https://pstack.qiwihui.com/ja/how-to/08-formal-verification-and-statecharts.html)。
3. **编写者与验证者彻底拆分，且持续削减文档**。`/interrogate` 要求多个模型在隔离工作树中寻找缺陷，只有附带真实运行命令与报错输出的发现才会保留，且由主代理逐条重跑复现；`shipping` 清单拒绝把绿色 CI 当成验收许可，在栈式 PR 发生 rebase 后还会用 `git patch-id` 核对旧裁决是否依然覆盖当前代码。此外，`/correct` 按“架构消除、类型与 Lint 拦截、行为测试、规则文档”四级阶梯把踩坑固化到仓库代码里，再用 `/no-prose` 定期做三组盲测消融删掉跑不赢极简基线的冗余文字。

## pstack 对比 Matt Pocock skills、gstack 与 Superpowers

社区里同样反对无约束写码的工作流还有 `mattpocock/skills`（代表命令 `/grill-me`）、`garrytan/gstack` 与 `obra/superpowers`。它们切入的瓶颈不同，在项目里往往可以按阶段混搭，而不是非此即彼。

| 方案 | 核心入口 | 最强环节 | 经验沉淀方式 | 更适合的场景 |
| --- | --- | --- | --- | --- |
| `pstack` | `/poteto-mode` 按需路由 | 运行时实证、存量排障、`/interrogate` 实证审查、TLA+/Lean 4 | `/correct` 四级硬拦截，代码与测试优先于文字 | 存量复杂代码库、性能调优、并发状态机与过夜无人值守 |
| `mattpocock/skills` | `/grill-me` -> `/to-spec` | 写代码前按决策树逐轮反问并附推荐答案 | `/grill-with-docs` 产出 ADR 与术语表 | 需求模糊、边界未定的前期产品与接口对齐 |
| `garrytan/gstack` | `/office-hours` -> `/browse` -> `/ship` | 产品视角评审与常驻 Chromium 真实点按 QA | 角色化技能与带验收证据的发布流 | 重前端交互与快速迭代的 Web / SaaS 产品 |
| `obra/superpowers` | `brainstorming` -> 子代理驱动开发 | 强制 2 至 5 分钟原子任务与严格红绿 TDD | 两阶段审查（规范一致与代码质量） | 单测基础完善、需要强纪律防止代理跳过测试的仓库 |

如果要在真实团队里混搭，前期需求模糊时可以先用 `/grill-me` 把接口边界聊透，再把收敛后的规格交给 `/poteto-mode` 完成原型比较、编码实现、真环境验证与跨模型审查。完整对照分析与选型建议见中文版 [pstack 对比 Matt Pocock skills (/grill-me)、gstack 与 Superpowers 选型指南](https://pstack.qiwihui.com/explanation/03-comparing-ai-engineering-workflows.html) 以及英文版 [pstack vs Matt Pocock Skills, gstack & Superpowers](https://pstack.qiwihui.com/en/explanation/03-comparing-ai-engineering-workflows.html)。

## 跨宿主使用与适用边界

虽然 `pstack` 以 Cursor 为原生起点，但核心规范本身就是标准 `SKILL.md`。Claude Code 用户可以通过官方插件市场安装并使用 `/pstack:poteto-mode`；Antigravity 用户可以直接加载内置适配文档 `docs/harness/antigravity.md`。为了让团队在不同编码工具间保持一致体验，我也维护了开源多端安装工具 [pstack-all](https://github.com/qiwihui/pstack-all)（`npx pstack-all`），一键同步适配至 Antigravity、Codex、GitHub Copilot 与共享 `~/.agents/skills/` 目录。

用下来也需要坦诚指出它的边界。

- **简单改动别套重流程**。改一行配置或修一个文案错别字时开启 `/poteto-mode`，路由器、Playbook 与验证收尾带来的 Token 和延迟开销并不划算。
- **先把验证基建补齐再谈高并发**。如果项目还没有可脚本化驱动的真实运行检查，盲目开启多代理只会更快生产返工。首次接入建议先按 [快速上手指南](https://pstack.qiwihui.com/tutorials/01-first-verified-task.html) 跑通第一个带真实验证的任务，也可以直接在 [在线 Skills 浏览器](https://pstack.qiwihui.com/tools/skills-explorer.html) 按场景查找对应技能命令。
