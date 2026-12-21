# Agent Fabric 开发路线图

> 版本：v0.1 · 2026-12-18  
> 关联：[产品设计](product.md) · [架构设计](architecture.md) · [架构原则](architecture-principles.md) · [任务拆解](tasks.md)

## 1. 总体策略

采用“契约先行、纵向切片、逐步集群化”的路线：

```text
P0 契约与解析器 -> P1 本地端到端 MVP -> P2 Harness Cluster -> P3 多 Harness 与治理 -> P4 云端规模化与论文实验
```

每个阶段必须有可运行交付物、自动化测试和明确退出条件；保持前一阶段契约向后兼容；不提前引入下一阶段复杂度。

## 2. 阶段总览

| 阶段 | 主题 | 周期（单人全职） | 版本 | 核心退出条件 |
| --- | --- | --- | --- | --- |
| P0 | 基础工程与工作空间解析 | 1–2 周 | v0.1 | Resolver 确定性测试通过；API 可调用；CI 通过 |
| P1 | 本地端到端 MVP | 4–6 周 | v0.2 | 单机完成一次 Run；`/out` 进入 Artifact Store |
| P2 | Harness Cluster | 4–6 周 | v0.3 | 租约调度、事件流、暖池、一个真实 Adapter |
| P3 | 多 Harness 与治理 | 4–6 周 | v0.4 | 第二 Adapter、MCP/Skill、策略、审计、恢复 |
| P4 | 云端规模化与论文 | 6–10 周 | v1.0 | Helm/K8s、隔离测试、基准数据、论文初稿 |

粗略总计 19–30 人周（不含论文反复修改与社区运营）。

### 2.1 贯穿所有阶段的质量门槛

每一阶段都必须满足，不因功能进度而豁免：

- **低耦合**：依赖图无环；领域包不依赖基础设施；跨模块只通过公开契约、端口或事件。
- **高内聚**：一个包只承担一个清晰职责；同一需求尽量在一个模块内闭环。
- **易于对接**：对外接口有契约、示例和测试；新增 Adapter 不修改控制面。
- **泛用性**：Harness、存储、沙箱、策略、消息、部署均可通过适配层替换。
- **自动化防腐**：`pnpm boundaries`、`pnpm lint`、`pnpm build`、`pnpm test` 全部进入 CI。
- **安全默认**：工作流最小权限、Action SHA 固定、CodeQL、Dependabot、Dependency Review、Secret scanning push protection 与智能体贡献检测默认开启。

完整规则：[架构原则与工程边界](architecture-principles.md)。

## 3. P0：基础工程与工作空间解析（已完成）

### 目标

先做对最核心的抽象：协议契约、确定性 Workspace Resolver、可解释性 API 和工程基础设施。

### 交付物

- Monorepo：pnpm workspace + TypeScript + Vitest + Biome。
- `@agent-fabric/protocol`：WorkspaceTemplate、WorkspacePlan、RunSpec、Lease、ArtifactManifest、Event 契约。
- `@agent-fabric/workspace-resolver`：条件求值、变量插值、冲突检测、确定性 digest、`explainPath`。
- `@agent-fabric/digest`：Node 端 canonical JSON SHA-256 摘要。
- `@agent-fabric/adapter-sdk`：Harness Adapter 接口、能力声明与辅助函数。
- `scripts/check-boundaries.mjs`：依赖方向、禁止深导入、无环检查。
- `apps/api`：Fastify 服务，健康检查、解析与解释 API。
- 单元测试、集成测试、CI、治理文档。

### 退出条件

- [x] 相同输入生成完全相同的 `WorkspacePlan.digest`。
- [x] `overlay`/`replace`/`set`/`json_merge`/`append` 正确生成挂载链。
- [x] 同优先级、策略不一致、未解析来源、变量缺失可稳定检测。
- [x] `explainPath` 回答“来自哪些层、哪一层生效”。
- [x] API 解析、查询与解释接口可用。
- [x] `pnpm check` 在 CI 中通过。
- [x] 依赖边界检查（`pnpm boundaries`）零违规。
- [x] Adapter SDK 可独立接入一个最小 Fake Adapter。

## 4. P1：本地端到端 MVP（当前阶段）

### 目标

单机闭环：创建员工/项目/空间 → 会话 → Run → `/out` → Artifact → 产出物列表。

### 当前进展

后端纵向闭环已经落地：Employee/Project/Space/Revision/Template/Session/Run/Artifact 的 PGlite + Drizzle 持久化、本地 Workspace Materializer、Fake Harness Executor、Artifact Collector、内容寻址本地 Artifact Store，以及对应的 Fastify API 和 E2E 测试。细节见 [P1 本地端到端 MVP](local-mvp.md)。

尚未完成：SSE 事件流、CLI、最小 Web 控制台、进程沙箱与取消/超时、Pi/ACP Adapter PoC、开发态鉴权、Compose 与 OpenAPI/SDK。

### 主要工作

- PostgreSQL + Drizzle 数据层与迁移。
- Employee / Project / Space / SpaceRevision / WorkspaceTemplate / Session / Run CRUD。
- 本地 Workspace Materializer。
- 本地 Runner 与一个 Harness Adapter（Fake Adapter 先行，再做 Pi/ACP PoC）。
- Run 状态机、取消、超时、事件日志、SSE 重连。
- Artifact Collector：扫描 `/out`，生成 Manifest，存储到本地文件或 S3。
- CLI 与最小 Web 控制台。
- Docker Compose 与 Quickstart。

### 退出条件

- 新用户按 README 30 分钟内跑通。
- 一次 Run 产生事件、Manifest 与可下载产出物。
- 无项目时产出进入员工草稿库。
- 单元、集成与 E2E 测试通过。

## 5. P2：Harness Cluster

### 目标

执行面独立为可扩展集群服务，控制面只提交 `RunSpec`。

### 主要工作

- `runnerd` 与本地/容器沙箱。
- Pool Manager、Lease 状态机、心跳、TTL、Orphan Reaper。
- 能力匹配与资源调度。
- NATS JetStream 事件路由与持久化。
- 一个真实 Harness Adapter（Pi/ACP 优先）。
- 暖实例池、检查点接口、资源限制、指标。

### 退出条件

- 同一员工并发两个 Run，实例互不污染。
- 控制面不访问 Harness 进程内部状态。
- 暖池命中时启动延迟达标。
- 实例崩溃可回收并重试，断线事件可补齐。

## 6. P3：多 Harness 与治理

### 主要工作

- 第二个 Harness Adapter 与 Adapter SDK 兼容测试套件。
- Skill 注册表、MCP 注册与绑定。
- Tool Gateway、Secret Broker、短时工作负载身份。
- OPA/Rego 策略引擎、RBAC、配额、审计、HITL 审批。
- 检查点恢复与工具幂等键。
- 项目/员工/组织产出物提升与版本治理。

### 退出条件

- 第二个 Adapter 接入不改控制面。
- 工具调用 100% 经过 Gateway 并可审计。
- Workspace 中无长期密钥，跨租户隔离测试通过。
- 策略决定可解释。

## 7. P4：云端规模化与论文实验

### 主要工作

- Kubernetes + Helm + gVisor/Kata 沙箱。
- 节点池、快照缓存、懒加载、成本统计。
- OpenTelemetry、Prometheus、Grafana、Loki、Tempo。
- 故障注入、恢复与隔离测试。
- 基线实现、实验矩阵、数据集、重复实验、论文初稿。

### 退出条件

- Helm 一键部署可用。
- 至少 3 个基线完成对比，RQ1–RQ4 有数据支撑。
- 论文初稿完成，v1.0 发布。

## 8. 阶段依赖

```text
P0 ──> P1 ──> P2 ──> P3 ──> P4
         │      │
         │      └─ 数据模型、事件日志、状态机
         └─ 协议契约、Resolver
```

## 9. 里程碑验收矩阵

| 能力 | P0 | P1 | P2 | P3 | P4 |
| --- | --- | --- | --- | --- | --- |
| Resolver 确定性 | ✅ | ✅ | ✅ | ✅ | ✅ |
| 端到端 Run |  | ✅ | ✅ | ✅ | ✅ |
| 真实 Harness |  | 可选 | ✅ | ✅ | ✅ |
| 多 Harness |  |  |  | ✅ | ✅ |
| 租约调度 |  |  | ✅ | ✅ | ✅ |
| Artifact Store |  | ✅ | ✅ | ✅ | ✅ |
| Secret Broker |  |  |  | ✅ | ✅ |
| K8s/Helm |  |  |  |  | ✅ |
| 论文实验 |  |  |  |  | ✅ |

## 10. 变更管理

- 影响 `RunSpec`、`WorkspacePlan`、`ArtifactManifest` 的改动必须写 ADR。
- 每个阶段结束打 tag 并写 release note。
- 路线图调整记录在本文档的变更历史中。
