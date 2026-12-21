# Agent Fabric 立项档案

> 文档编号：AF-CHARTER-001  
> 版本：v1.0  
> 日期：2026-12-18  
> 状态：立项审议稿  
> 项目类型：开源基础设施 + 系统研究  
> 许可证：Apache-2.0  
> 关联文档：[产品设计](product.md) · [系统设计](architecture.md) · [开发路线图](roadmap.md) · [设计图](assets/diagrams.md)

---

## 1. 立项摘要

### 1.1 一句话定义

> **Agent Fabric 是面向云端 Agent 的可组合 Harness 运行时：控制面解析员工、项目与空间上下文，Harness 集群按能力租用实例执行，产出物进入独立 Artifact Store。**

### 1.2 项目背景

当前 Agent Harness（Codex、Claude Code、Pi、DSH 等）大多以“单机工具 + 单会话进程”的方式运行。团队要使用 Agent，通常需要自己完成：

- Harness 选型、安装、升级。
- 沙箱、进程、HOME、工作目录隔离。
- Skill、MCP、模型、密钥配置。
- 会话恢复、事件流、审批、产出物归档。
- 多员工、多项目、多租户的权限与配额。
- 运行环境的监控、审计和故障恢复。

这些工作与业务目标关系不大，却重复发生在每一个 Agent 应用里。

### 1.3 核心研究命题

> **Harness Runtime 可以作为一种多租户云服务提供：通过稳定的执行契约、确定性的工作空间组合和产出物中心的持久化模型，使异构 Harness 在共享集群上执行，而不要求每个应用自建 Agent 底层。**

### 1.4 立项建议

**建议立项，但分两阶段推进：**

1. **阶段 A：开源 MVP**  
   完成可运行的控制面、Harness 集群、工作空间解析、产出物模型和一个 Harness Adapter。
2. **阶段 B：系统论文**  
   在 MVP 基础上补齐第二个 Adapter、对比实验、隔离测试和可复现实验包，形成系统论文。

不建议一开始同时做 Marketplace、计费、企业 SSO 和完整多租户商业化；这些会稀释研究与 MVP 的主线。

---

## 2. 背景与问题

### 2.1 现状

Agent 应用的典型部署方式：

```text
应用后端
  -> 启动一个 Harness 进程
  -> 指定工作目录
  -> 注入环境变量和模型密钥
  -> 通过 stdio / WebSocket 通信
  -> 自己解析事件、保存会话、收集文件
```

这种方式在单用户、单项目时可行，但在以下场景会迅速失效：

- 同一员工需要并发多个任务。
- 多个项目共享同一个员工。
- 组织需要统一 Skill、MCP、策略与审计。
- 需要把 Agent 产出物归档、审批、版本化。
- 需要在不同 Harness 之间切换。
- 需要多租户隔离和成本核算。

### 2.2 核心问题

| 问题 | 现状 | 需要的能力 |
| --- | --- | --- |
| 执行底层重复建设 | 每个应用自己装 Harness、沙箱、工具 | Harness 作为集群服务 |
| 配置边界混乱 | 环境变量、HOME、项目目录、提示词混在一起 | 分层 Space 与显式合并规则 |
| 产出物不可追溯 | 文件留在容器或用户目录 | Artifact Manifest 与血缘 |
| 无法并发 | 一个员工一个进程 | 员工身份与 Run 实例分离 |
| 难以替换 Harness | 业务代码绑定某一个 Harness | 能力协商 + Adapter 协议 |
| 多租户不安全 | 共享进程、共享目录、共享密钥 | 沙箱、策略、Secret Broker |
| 难以复现 | 运行时状态不可重建 | 固定 revision、事件日志、检查点 |

### 2.3 为什么现在

- Agent Harness 生态开始分化，Pi、DSH、Codex、Claude ACP 等实现并存。
- MCP、Skill、ACP 等接口逐渐形成事实标准。
- 沙箱、OverlayFS、内容寻址存储、事件流等基础设施已经成熟。
- 企业开始需要“Agent 员工”而不是单个聊天工具。
- 学术界仍缺少对 Agent 执行运行时的系统抽象与评估。

---

## 3. 项目定位与愿景

### 3.1 定位

Agent Fabric 是 **Agent 执行基础设施**，不是：

- 不是模型训练项目。
- 不是 Agent 编排框架（不定义 Agent 之间如何对话）。
- 不是单一 Harness 的替代品。
- 不是网盘或文件同步工具。
- 不是只会话 UI。

### 3.2 愿景

让开发者只需要描述：

```text
我要一个具备某些能力的员工
在某个项目上下文中
挂载这些空间
执行这个任务
产出回到这些位置
```

而不需要关心：

```text
底层用哪个 Harness
进程怎么起
沙箱怎么隔离
HOME 怎么配
Skill 怎么合并
MCP 怎么接
实例怎么调度
产出物怎么归档
```

### 3.3 产品原则

1. **控制面解析，执行面执行。**
2. **员工是身份，Run 是实例。**
3. **工作空间是视图，Artifact 是产出。**
4. **策略取交集，内容按显式优先级。**
5. **默认独占，恢复靠检查点。**
6. **先单机可跑，再集群扩展。**
7. **先开源可用，再论文可证。**

---

## 4. 研究命题与创新点

### 4.1 论文暂定题目

- **AgentFabric: A Composable Harness Runtime for Multi-Tenant Cloud Agents**
- 中文：《AgentFabric：面向云端智能体的可组合 Harness 运行时》
- 备选：**Harness-as-a-Service: Decoupling Agent Execution from Agent Configuration**

### 4.2 论文类型

优先定位为 **系统论文（Systems Paper）**，兼具：

- 系统架构与契约设计。
- 形式化的工作空间组合模型。
- 原型实现与实验评估。
- 安全隔离与多租户分析。

### 4.3 创新点

| 编号 | 创新点 | 说明 |
| --- | --- | --- |
| C1 | **RunSpec 执行契约与能力模型** | 控制面与 Harness 集群之间只通过不可变契约交互；Harness 能力显式声明。 |
| C2 | **可解释的工作空间组合模型** | Space / MountRule / WorkspacePlan / WorkspaceInstance 分层；确定性解析、冲突检测、来源追踪。 |
| C3 | **产出物中心的执行模型** | Workspace 可丢弃；`/out` 是边界；Artifact Manifest 记录血缘、去重、路由与提升。 |
| C4 | **弹性 Harness 集群与租约调度** | 池化、暖实例、能力匹配、独占租约、检查点恢复、隔离与配额。 |
| C5 | **开源参考实现与评估基准** | 提供可复现的实现、Adapter SDK、实验脚本和数据集。 |

建议最终论文控制在 C1–C5 中的 3–4 个主贡献，避免贡献过多导致每个都不够深。

### 4.4 与现有工作的边界

| 方向 | 代表工作 | 本项目区别 |
| --- | --- | --- |
| Agent 编排 | LangGraph、AutoGen、CrewAI | 本项目不定义 Agent 协作逻辑，而定义执行运行时。 |
| 沙箱服务 | E2B、Modal、Daytona | 本项目抽象 Harness Runtime，而不只是代码沙箱。 |
| CI Runner | GitHub Actions、Buildkite | Agent 有长会话、工具调用、审批、检查点，不是一次性 Job。 |
| 工作流引擎 | Temporal、Argo Workflows | 本项目提供 Agent 特有的工作空间、能力匹配和产出物语义。 |
| 单机 Harness | Codex、Claude Code、Pi、DSH | 本项目把 Harness 变成可替换的执行后端。 |
| 模型服务 | vLLM、TGI | 本项目服务 Agent 执行，不是单次推理。 |

### 4.5 研究问题

- **RQ1**：异构 Harness 能否在统一执行契约下运行而不丢失能力？
- **RQ2**：分层工作空间解析能否提升可复现性与可解释性？
- **RQ3**：Harness 集群化与租约调度能否降低冷启动、提高利用率并保持隔离？
- **RQ4**：Artifact 中心的产出模型能否改善审计、恢复与协作？
- **RQ5**：新增一个 Harness Adapter 的成本有多高？

### 4.6 评估矩阵

| 维度 | 指标 | 基线 |
| --- | --- | --- |
| 启动性能 | 冷启动、暖池命中、租约延迟、p95 启动时间 | 每会话进程、每 Run 容器 |
| 资源效率 | CPU/内存利用率、每成功任务成本、并发密度 | 单进程 Agent Server |
| 可复现性 | Plan digest 一致率、环境重建成功率 | 手工配置目录 |
| 可解释性 | 文件来源可追溯率、冲突检测准确率 | 直接合并目录 |
| 可靠性 | 崩溃恢复时间、Run 成功率、事件丢失率 | 无检查点进程 |
| 隔离性 | 跨租户逃逸、路径逃逸、Secret 泄漏测试 | 共享进程/共享 HOME |
| 可扩展性 | 新增 Adapter 的 LOC、时间、能力覆盖 |
| 任务效果 | 任务成功率、p95 完成时间、人工干预率 | 单 Harness 部署 |

### 4.7 目标发表方向

- 系统/云计算：USENIX ATC、SoCC、Middleware、IC2E、IEEE CLOUD。
- 软件工程：ICSE、FSE、ASE（强调开发者体验与配置模型时）。
- 安全：CCS、USENIX Security（强调多租户与工具权限时）。
- HCI：CHI、UIST（强调“只准备配置和上下文”的交互模型时）。
- 中文：计算机学报、软件学报、计算机研究与发展。
- 预印本：arXiv 先行。

### 4.8 发表策略

```text
MVP + 两组实验
  -> arXiv 预印本
  -> Workshop / 短文
  -> 完整系统论文
```

论文必须包含：

- 明确的研究问题。
- 与现有工作的差异。
- 可运行原型。
- 至少两个 Harness Adapter。
- 基线对比。
- 可复现实验包。

---

## 5. 用户与场景

### 5.1 用户角色

| 角色 | 需求 |
| --- | --- |
| Agent 应用开发者 | 不想自建 Harness、沙箱和工具链。 |
| 企业平台团队 | 多员工、多项目、多租户、统一策略与审计。 |
| 个人开发者 | 本地可跑，云端可扩展。 |
| 项目成员 | 在项目中共享上下文、产出物和权限。 |
| 员工使用者 | 选择员工、项目、空间并执行任务。 |
| Harness 维护者 | 通过 Adapter 接入自己的 Harness。 |
| 研究者 | 复现实验、对比不同运行时策略。 |
| 审计员 | 查看运行、工具调用、产出物与权限决定。 |

### 5.2 典型场景

1. **单人开发**：一个员工，一个项目，本地 Docker。
2. **团队协作**：多个员工共享组织 Skill，各自有 MCP 绑定。
3. **多项目切换**：同一员工根据对话选择不同项目空间。
4. **多 Harness**：编码用 Pi，评审用 DSH，后台任务用 Codex。
5. **长任务**：运行中崩溃，从检查点恢复。
6. **产出物审计**：某份报告追溯到 Run、员工、项目、输入 revision。
7. **研究实验**：对比集群租约与每会话进程的启动、利用率和成本。

---

## 6. 范围

### 6.1 本期范围（In Scope）

- Employee、Project、Space、Session、Run 的核心数据模型。
- Workspace Resolver 与 `--explain`。
- 独立 Harness Cluster Service 与 Lease 状态机。
- `RunSpec` 契约与事件模型。
- `/out` → Artifact Manifest → Artifact Store → 项目/员工库。
- Tool Gateway 基础能力。
- 一个主 Adapter（Pi 或 DSH）。
- Docker/process 沙箱。
- CLI + 最小 Web 控制台。
- RBAC、基础策略、审计。
- 设计文档、ADR、部署文档、测试。

### 6.2 后续范围（Later）

- 第二个 Adapter。
- MCP/Skill 注册表与签名。
- 多租户配额与计费。
- Kubernetes + gVisor/Kata。
- 检查点与恢复的完整实现。
- 多 Agent / 子 Agent 空间继承。
- Marketplace。
- 企业 SSO。
- 高级数据驻留与合规。

### 6.3 明确不做（Out of Scope）

- 训练基础模型。
- 自研向量数据库。
- 完整 Agent 编排 DSL。
- 首发即商业化 SaaS。
- 首发即支持所有 Harness。
- 首发即达到生产级 SLA。

---

## 7. 技术路线

### 7.1 总体架构（v0.2）

```text
Client / SDK / CLI
  -> API Gateway
  -> Control Plane
       Employee / Project / Session / Policy
       Workspace Resolver / Run Orchestrator
  -> Harness Cluster Service
       Lease / Pool / Scheduler / Adapter Runtime
  -> Workspace Plane
       Space Registry / Materializer / Cache
  -> Tool Plane
       Tool Gateway / MCP / Model Gateway / Egress Proxy
  -> Artifact Plane
       Collector / Manifest / Store / Router
  -> Data Plane
       Postgres / S3 / NATS / OpenBao / OTel
```

### 7.2 核心契约

| 契约 | 作用 | 不变性 |
| --- | --- | --- |
| `WorkspacePlan` | 解析后的挂载表 | 固定 revision 后确定性 |
| `RunSpec` | 执行请求 | 不可变；重试递增 attempt |
| `Lease` | 实例占用 | 独占、TTL、心跳、可回收 |
| `EventEnvelope` | 标准事件 | runId + attempt + seq |
| `ArtifactManifest` | 产出清单 | 内容寻址、血缘完整 |

### 7.3 Harness 集群

- Pool：按 Adapter、版本、能力、租户等级、区域、资源形状分组。
- Instance：沙箱 + Harness 进程 + 工作空间挂载 + 工具 sidecar。
- Lease：每个 Run Attempt 一个独占租约。
- 默认 `exclusive`；恢复靠 checkpoint，不靠长期进程。
- 活跃会话可短期 `session-affinity`。

### 7.4 技术栈

| 层 | 选择 |
| --- | --- |
| 语言（MVP） | TypeScript / Node 22 |
| API | Fastify + Zod + OpenAPI |
| 数据库 | PostgreSQL + Drizzle |
| 事件/队列 | NATS JetStream |
| 对象存储 | S3 / MinIO |
| 工作空间 | overlayfs / fuse-overlayfs |
| 策略 | OPA/Rego + CEL |
| 密钥 | OpenBao |
| 沙箱 | Docker / process（开发）；K8s + gVisor（生产） |
| 可观测性 | OpenTelemetry + Prometheus + Grafana + Loki + Tempo |
| Web | React + Vite |
| 测试 | Vitest + Playwright + Testcontainers |
| 部署 | Docker Compose + Helm |
| 许可证 | Apache-2.0 |

---

## 8. 核心能力清单

| 编号 | 能力 | 优先级 | 验收方式 |
| --- | --- | --- | --- |
| F-01 | 员工 CRUD 与 Harness Profile | P0 | API + 单元测试 |
| F-02 | 项目 CRUD 与项目空间 | P0 | API + 集成测试 |
| F-03 | Space / Revision / MountRule | P0 | Resolver 测试 |
| F-04 | WorkspacePlan 解析与 explain | P0 | 快照测试 |
| F-05 | RunSpec 生成与校验 | P0 | 契约测试 |
| F-06 | Harness Lease + 实例池 | P0 | 集成测试 |
| F-07 | 一个 Harness Adapter | P0 | 端到端 Run |
| F-08 | 事件流 + SSE 重连 | P0 | 端到端测试 |
| F-09 | `/out` + Artifact Manifest | P0 | 产出物血缘测试 |
| F-10 | 项目/员工产出物库 | P0 | 路由测试 |
| F-11 | Tool Gateway 基础代理 | P1 | 工具调用测试 |
| F-12 | Skill / MCP 绑定 | P1 | 合并与策略测试 |
| F-13 | 策略、密钥、审计 | P1 | 安全测试 |
| F-14 | 检查点与恢复 | P1 | 故障注入 |
| F-15 | 第二个 Adapter | P1 | 兼容性测试 |
| F-16 | 多租户与配额 | P2 | 隔离测试 |
| F-17 | Web 控制台 | P2 | Playwright |

---

## 9. 非功能要求

| 维度 | 要求 | 验证 |
| --- | --- | --- |
| 确定性 | 相同上下文 + 固定 revision => 相同 Plan digest | 属性测试 |
| 隔离 | Run 之间、租户之间不共享文件系统和密钥 | 逃逸与泄漏测试 |
| 可恢复 | 实例崩溃后可恢复 Run | 故障注入 |
| 可审计 | 挂载、策略、工具、产出物均有记录 | 审计查询 |
| 可扩展 | 新增 Adapter 不改控制面 | 第二 Adapter |
| 可移植 | Docker Compose 与 Helm | 部署测试 |
| 性能 | 暖池启动 p95 < 3s | 基准测试 |
| 安全 | 默认拒绝网络；密钥不落盘 | 安全审查 |
| 开源可用 | 新开发者 30 分钟内跑起来 | Quickstart 测试 |

---

## 10. 论文计划

### 10.1 论文主线

> Agent 执行可以从“应用内长出的 Harness 进程”重构为“声明式执行契约 + 多租户 Harness 集群 + 可解释工作空间 + 产出物中心”。

### 10.2 论文贡献草稿

1. 提出 Harness Runtime as a Service 的执行抽象与 `RunSpec` 能力契约。
2. 提出可解释、确定性的分层工作空间组合模型。
3. 提出以 Artifact 为中心的持久化与血缘模型。
4. 实现并评估弹性 Harness 集群的租约调度与隔离机制。
5. 开源参考实现与可复现实验包。

### 10.3 论文实验

- **微基准**：解析、物化、租约、冷启动、事件吞吐、产出物收集。
- **系统对比**：每会话进程 vs 每 Run 容器 vs Harness 集群。
- **多租户隔离**：路径逃逸、跨租户挂载、Secret 泄漏、工具越权。
- **可复现性**：相同上下文重复解析与重建。
- **Adapter 成本**：新增 DSH/Pi 的代码量与能力覆盖。
- **任务级评估**：代码、文档、工具型任务各一组。

### 10.4 论文产出物

- 论文草稿。
- 开源代码。
- 实验脚本与配置。
- 基准数据集（脱敏）。
- 可复现实验说明。
- 架构与安全附录。

---

## 11. 开源计划

### 11.1 仓库

建议 Monorepo：

```text
agent-fabric/
  apps/api
  apps/web
  services/orchestrator
  services/runnerd
  services/workspace-materializer
  services/artifactd
  packages/protocol
  packages/workspace-resolver
  packages/sdk-ts
  packages/ui
  adapters/pi
  adapters/dsh
  deploy/compose
  deploy/helm
  docs/
  examples/
  tests/
```

### 11.2 许可证与治理

- 许可证：Apache-2.0。
- 贡献者协议：DCO（Developer Certificate of Origin）。
- 治理：Maintainer Group + RFC 流程。
- 决策记录：ADR。
- 版本：SemVer。
- 安全：SECURITY.md + 私密漏洞报告。
- 社区：README、Quickstart、Good First Issue、Discussions。

### 11.3 发布节奏

```text
v0.1  设计验证 + Resolver
v0.2  Harness Cluster + 一个 Adapter
v0.3  Artifact + Tool Gateway
v0.4  第二个 Adapter + 检查点
v1.0  稳定契约 + Helm 部署
```

---

## 12. 里程碑

> T0 = 立项通过日。工作量为单人全职的粗略估计；兼职开发按 2 倍时间估算。

| 阶段 | 目标周期 | 主要交付物 | 退出条件 | 预估工作量 |
| --- | --- | --- | --- | --- |
| M0 设计验证 | T0 + 2–3 周 | Resolver 原型、RunSpec 草案、ADR-001~007 | 三层空间解析稳定、可解释 | 2–3 人周 |
| M1 可用 MVP | T0 + 6–8 周 | Employee/Project/Session/Run、一个 Adapter、`/out`、SSE、CLI | 端到端 Run 成功、产出物可追溯 | 6–8 人周 |
| M2 多 Harness 与治理 | T0 + 12–16 周 | 第二个 Adapter、MCP/Skill、策略、密钥、审计、检查点 | 换 Adapter 不改控制面 | 8–12 人周 |
| M3 论文实验 | T0 + 16–22 周 | 基线、实验矩阵、数据集、论文初稿 | RQ1–RQ5 有数据 | 6–8 人周 |
| M4 开源发布 | T0 + 22–26 周 | v0.4/v1.0、文档、Helm、arXiv | 外部用户可复现 | 2–3 人周 |

**总计**：约 24–34 人周（不含论文写作的反复修改）。单人全职预计 6–9 个月；兼职需更长。

---

## 13. 交付物清单

### 13.1 工程交付物

- 可运行的 Control Plane。
- Harness Cluster Service。
- Workspace Resolver。
- Artifact Service。
- Tool Gateway。
- Pi 或 DSH Adapter。
- CLI。
- 最小 Web 控制台。
- Docker Compose 与 Helm。
- 单元、集成、端到端测试。
- 安全与部署文档。

### 13.2 文档交付物

- 立项档案（本文）。
- 系统设计（`architecture.md`）。
- 泳道图、用例图、结构图。
- `RunSpec` / `WorkspacePlan` / `ArtifactManifest` 规范。
- Adapter SDK 文档。
- 安全模型与威胁分析。
- 运维手册。
- 论文草稿与实验报告。

### 13.3 研究交付物

- 研究问题与假设。
- 基线实现。
- 实验数据集与脚本。
- 可复现实验包。
- 论文与附录。

---

## 14. 资源与预算

### 14.1 角色

| 角色 | 职责 | 最小配置 |
| --- | --- | --- |
| 项目负责人 / 架构 | 方向、契约、论文 | 1 |
| 后端工程师 | 控制面、集群、存储 | 1–2 |
| 前端工程师 | Web 控制台 | 0.5 |
| 研究/评估 | 实验、基线、写作 | 0.5–1 |
| DevOps / 安全评审 | 部署、隔离、审计 | 0.25–0.5 |

可以由一人兼任，但需要明确时间分配。

### 14.2 开发与实验资源

| 资源 | 用途 | 规格建议 |
| --- | --- | --- |
| Linux 开发机 | 沙箱、overlay、集群 | 16C / 64GB / 1TB NVMe |
| 对象存储 | Artifact、快照 | 1–5TB |
| Kubernetes 实验集群 | 多节点调度 | 4–16 节点，8C/32GB |
| 模型 API | Agent 任务 | 预算受控，缓存结果 |
| CI | 测试与构建 | GitHub Actions |
| 域名/证书 | 演示 | 可选 |

### 14.3 预算口径

以下为规划估算，不是报价：

| 档次 | 场景 | 估算 |
| --- | --- | --- |
| 低 | 单机自托管 + 小规模实验 | 0–2,000 元/月 |
| 中 | 云主机 + 对象存储 + 8 节点短时实验 | 5,000–20,000 元/一次性实验期 |
| 高 | 多租户压测 + 长时 Agent 任务 + 多次重复实验 | 20,000–50,000 元或以上 |

模型调用费用单独核算。建议先做小规模 pilot，再决定是否扩大实验。

---

## 15. 质量与验收

### 15.1 工程验收

- [ ] Harness Cluster 只依赖 `RunSpec` 即可启动 Run。
- [ ] 同一员工可并发多个 Run，互不污染。
- [ ] WorkspacePlan 可解释、可复现。
- [ ] `/out` 产出物带完整血缘进入 Artifact Store。
- [ ] Harness 不持有真实长期密钥。
- [ ] 替换 Adapter 不需要改控制面。
- [ ] 租户隔离测试通过。
- [ ] 新开发者 30 分钟内可跑通 Quickstart。

### 15.2 论文验收

- [ ] RQ1–RQ5 至少回答 4 个。
- [ ] 至少 3 个基线。
- [ ] 至少 2 个 Harness Adapter。
- [ ] 实验可复现。
- [ ] 与现有工作边界清晰。
- [ ] 论文初稿完成并内部评审。

---

## 16. 风险管理

| 风险 | 概率 | 影响 | 触发信号 | 缓解措施 |
| --- | --- | --- | --- | --- |
| 范围过大 | 高 | 高 | 同时做 Marketplace、计费、SSO | 锁定 MVP 范围，分阶段立项 |
| 论文创新不足 | 中 | 高 | 只有工程架构，没有研究问题 | 强化 C1–C4，补形式化与评估 |
| Harness 差异过大 | 高 | 中 | 第二个 Adapter 无法复用契约 | 能力协商、降级策略、Adapter SDK |
| Overlay 性能差 | 中 | 中 | 大仓库启动慢 | 懒加载、快照、NVMe 缓存 |
| 多租户隔离缺陷 | 低 | 高 | 路径逃逸、Secret 泄漏 | 安全评审、隔离测试、默认拒绝 |
| 单人维护压力 | 高 | 中 | Issue/PR 积压 | 限定范围、自动发布、Good First Issue |
| 模型成本与波动 | 高 | 中 | 实验不可重复 | 固定模型版本、缓存、多次重复 |
| 实验资源不足 | 中 | 中 | 无法跑多节点 | 先做单机对比，再申请云资源 |
| 命名/商标冲突 | 低 | 低 | Agent Fabric 已被使用 | 发布前检索，保留备选名 |
| 论文先发竞争 | 中 | 中 | 出现类似工作 | 尽快 arXiv，突出差异化评估 |

---

## 17. 依赖与假设

### 17.1 依赖

- 可用的 Harness（Pi、DSH 或其他）及其协议。
- MCP/Skill 生态的稳定性。
- Linux 沙箱与 OverlayFS。
- 模型 API 或本地模型网关。
- 开源社区与许可证合规。

### 17.2 假设

- Agent 任务会持续增长，且需要多租户执行。
- Harness 之间会长期保持异构。
- 企业愿意使用自托管或私有云。
- 用户接受“声明配置 + 集群执行”的模式。
- 产出物中心模型比工作空间中心模型更适合协作。

---

## 18. 决策记录

| 编号 | 决策 | 状态 |
| --- | --- | --- |
| D-001 | 员工与 Harness 逻辑 1:1、物理 1:N | 已定 |
| D-002 | Workspace 是解析视图，不是存储 | 已定 |
| D-003 | Artifact 是一等持久对象 | 已定 |
| D-004 | Harness 通过 Adapter 接入，优先 ACP | 已定 |
| D-005 | Harness Cluster 独立部署，只接收 RunSpec | 已定 |
| D-006 | 策略取交集，内容按优先级 | 已定 |
| D-007 | MVP 使用 TypeScript + Postgres + NATS + S3 | 待审议 |
| D-008 | 论文定位为系统论文 | 待审议 |
| D-009 | 首发 Apache-2.0 | 待审议 |

---

## 19. 立项结论与审批

### 19.1 立项结论

**建议：有条件通过。**

条件：

1. 先完成 M0：Resolver 原型与 `RunSpec` 草案。
2. MVP 只支持一个 Harness Adapter。
3. 论文范围先锁定 RQ1、RQ2、RQ3。
4. 不以 Marketplace、计费、企业 SSO 作为首期目标。
5. 在 M2 前完成一次安全与隔离评审。

### 19.2 审批栏

| 角色 | 姓名 | 意见 | 日期 |
| --- | --- | --- | --- |
| 项目负责人 |  |  |  |
| 技术评审 |  |  |  |
| 安全评审 |  |  |  |
| 研究评审 |  |  |  |

---

## 20. 附录：术语表

| 术语 | 定义 |
| --- | --- |
| Harness | Agent 执行内核：模型循环、工具调用、上下文与事件。 |
| Harness Cluster | 多租户 Harness 执行集群服务。 |
| RunSpec | 控制面提交给 Harness Cluster 的不可变执行契约。 |
| Lease | 对 Harness 实例的独占租约。 |
| Space | 可版本化的内容层。 |
| WorkspacePlan | 解析后的挂载与合并表。 |
| WorkspaceInstance | 一次 Run 物化出的运行时视图。 |
| Artifact | 持久化产出物及其 Manifest。 |
| Tool Gateway | 统一工具、密钥、策略与审计的入口。 |
| ACP | Agent Client Protocol，Harness 交互协议之一。 |
| MCP | Model Context Protocol，工具与上下文接入协议。 |
