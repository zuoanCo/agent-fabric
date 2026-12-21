# Agent Fabric 任务拆解

> 版本：v0.1 · 2026-12-18  
> 状态：`TODO` 未开始 · `DOING` 进行中 · `DONE` 已完成  
> 关联：[产品设计](product.md) · [路线图](roadmap.md) · [架构原则](architecture-principles.md)

## 1. P0 任务（已完成）

### 1.1 工程基础

| ID | 任务 | 产出 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- | --- |
| FND-001 | 初始化 Monorepo | pnpm workspace、TypeScript、Vitest、Biome | 无 | 0.5d | DONE |
| FND-002 | 项目治理文件 | LICENSE、README、CONTRIBUTING、SECURITY | 无 | 0.5d | DONE |
| FND-003 | CI 流水线 | GitHub Actions：install/lint/test/build | FND-001 | 0.5d | DONE |
| FND-004 | 文档基线 | product、architecture、roadmap、tasks、assets | 无 | 1d | DONE |

### 1.2 协议契约

| ID | 任务 | 产出 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- | --- |
| PRO-001 | Workspace 契约 | WorkspaceTemplate/MountRule/Condition Zod schema | FND-001 | 1d | DONE |
| PRO-002 | 计划契约 | WorkspacePlan/ResolvedMount/Conflict schema | PRO-001 | 1d | DONE |
| PRO-003 | 执行契约 | RunSpec/Lease/Capabilities schema | PRO-001 | 1d | DONE |
| PRO-004 | 产出与事件契约 | ArtifactManifest/EventEnvelope schema | PRO-002 | 1d | DONE |
| PRO-005 | 规范化摘要 | protocol 纯 canonical JSON + digest 包 SHA-256 + planId 生成 | FND-001 | 0.5d | DONE |

### 1.3 Workspace Resolver

| ID | 任务 | 产出 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- | --- |
| RES-001 | 条件求值 | `when` 谓词 all/any、字段读取 | PRO-001 | 1d | DONE |
| RES-002 | 变量插值 | `${employee.id}` 等安全插值 | PRO-001 | 1d | DONE |
| RES-003 | 目标路径校验 | 绝对路径、`..` 拒绝、重复规范化 | PRO-001 | 0.5d | DONE |
| RES-004 | 挂载分组与排序 | 按 target 分组、优先级排序、确定性 tie-break | PRO-002 | 1d | DONE |
| RES-005 | 合并策略语义 | replace/overlay/set/json_merge/append/isolate/error | RES-004 | 2d | DONE |
| RES-006 | 冲突检测 | 不可比优先级、策略不一致、来源缺失、变量缺失 | RES-004 | 1d | DONE |
| RES-007 | Plan digest 与 planId | 固定输入生成稳定摘要 | PRO-005 | 0.5d | DONE |
| RES-008 | 路径解释 explainPath | 最长前缀匹配、来源链、生效规则 | RES-005 | 1d | DONE |
| RES-009 | 单元测试 | 确定性、策略、冲突、解释 | RES-001~008 | 1.5d | DONE |

### 1.4 API 服务

| ID | 任务 | 产出 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- | --- |
| API-001 | Fastify 应用骨架 | healthz/readyz、错误处理、OpenAPI 基础 | FND-001 | 0.5d | DONE |
| API-002 | 解析接口 | POST `/v1/workspace-plans:resolve` | RES-007 | 1d | DONE |
| API-003 | 计划查询与解释 | GET plan、GET explain | RES-008 | 1d | DONE |
| API-004 | API 集成测试 | fastify.inject 测试 | API-002/003 | 1d | DONE |

### 1.5 P0 文档

| ID | 任务 | 产出 | 状态 |
| --- | --- | --- | --- |
| DOC-001 | 产品设计文档 | docs/product.md | DONE |
| DOC-002 | 开发路线图 | docs/roadmap.md | DONE |
| DOC-003 | 任务拆解 | docs/tasks.md | DONE |
| DOC-004 | 架构图与泳道图 | docs/assets/*.png | DONE |

### 1.6 架构与对接基础

| ID | 任务 | 产出 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- | --- |
| ARC-001 | 架构原则与边界规范 | docs/architecture-principles.md、依赖规则、反模式 | FND-004 | 1d | DONE |
| ARC-002 | 自动化边界检查 | scripts/check-boundaries.mjs、CI 门禁 | FND-003 | 1d | DONE |
| ARC-003 | 协议/摘要解耦 | protocol 无 Node 依赖，digest 独立包 | PRO-005 | 0.5d | DONE |
| SDK-001 | Harness Adapter SDK | 接口、能力声明、辅助函数与单测 | PRO-003 | 1d | DONE |

### 1.7 自动化、安全贡献与智能体检测

| ID | 任务 | 产出 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AUTO-001 | CI 工作流加固 | 权限最小化、Action SHA 固定、concurrency、timeout | FND-003 | 0.5d | DONE |
| AUTO-002 | 安全扫描与依赖自动化 | CodeQL、Dependency Review、Dependabot | FND-003 | 0.5d | DONE |
| AUTO-003 | PR/Issue 自动化模板 | PR 模板、Issue 模板、PR Labeler、CODEOWNERS | FND-002 | 0.5d | DONE |
| SEC-001 | 安全贡献设置与手册 | SECURITY.md、docs/security-manual.md、仓库安全设置 | FND-002 | 1d | DONE |
| AGT-001 | 智能体贡献检测 | scripts/detect-agent.mjs、单测、工作流、政策手册 | AUTO-003 | 1d | DONE |
| AGT-002 | 智能体披露与人工复核流程 | PR 披露字段、agent-authored 标签、复核评论 | AGT-001 | 0.5d | DONE |

## 2. P1 任务（本地端到端 MVP，当前阶段）

> 当前后端纵向闭环已完成：PGlite/Drizzle 迁移与仓储、本地物化器、Fake Harness、Artifact Collector + 内容寻址本地存储、Employee/Project/Space/Session/Run/Artifact API 与端到端测试。详细说明见 [P1 本地端到端 MVP](local-mvp.md)。剩余重点为 SSE、CLI/Web、进程沙箱与取消/超时、真实 Adapter 和鉴权。

### 2.1 数据与领域服务

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| DATA-001 | Drizzle 集成与数据库配置 | FND-001 | 1d | DONE |
| DATA-002 | Tenant/User/Employee 表与仓储 | DATA-001 | 1.5d | DOING |
| DATA-003 | Project/ProjectMember 表与仓储 | DATA-001 | 1.5d | DOING |
| DATA-004 | Space/SpaceRevision/Template 表与仓储 | DATA-001 | 2d | DONE |
| DATA-005 | Session/Run/WorkspacePlan 持久化 | DATA-001 | 2d | DONE |
| DATA-006 | Artifact/ArtifactLink 持久化 | DATA-001 | 1d | DONE |
| DATA-007 | 迁移脚本与测试夹具 | DATA-002~006 | 1d | DONE |

### 2.2 控制面 API

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| API-101 | Employee CRUD | DATA-002 | 1d | DONE |
| API-102 | Project CRUD 与成员 | DATA-003 | 1d | DOING |
| API-103 | Space/Revision/Template CRUD | DATA-004 | 1.5d | DOING |
| API-104 | Session/Run CRUD | DATA-005 | 1.5d | DONE |
| API-105 | SSE 事件流与断线重连 | DATA-005 | 2d | TODO |
| API-106 | 统一鉴权中间件（开发态 Token） | DATA-002 | 1d | TODO |

### 2.3 工作空间与运行

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| RUN-101 | 本地 Workspace Materializer | RES-009 | 2d | DONE |
| RUN-102 | 本地 Runner 抽象与进程沙箱 | API-104 | 2d | DOING |
| RUN-103 | Fake Harness Adapter | RUN-102 | 1d | DONE |
| RUN-104 | Run 状态机与取消/超时 | RUN-102 | 1.5d | DOING |
| RUN-105 | 事件标准化与事件日志 | RUN-102 | 1.5d | TODO |
| RUN-106 | Pi/ACP Adapter 调研与 PoC | RUN-102 | 2d | TODO |

### 2.4 产出物与 CLI

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| ART-101 | `/out` 扫描与 Manifest 生成 | RUN-104 | 1.5d | DONE |
| ART-102 | 本地文件 Artifact Store | ART-101 | 1d | DONE |
| ART-103 | 草稿库与项目库提升流程 | ART-102 | 1.5d | TODO |
| CLI-101 | CLI 框架与配置 | API-104 | 1d | TODO |
| CLI-102 | workspace resolve/explain 命令 | API-002/003 | 1d | TODO |
| CLI-103 | run/artifact 命令 | API-104、ART-102 | 1.5d | TODO |

### 2.5 前端与交付

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| WEB-101 | React + Vite 控制台骨架 | API-104 | 1d | TODO |
| WEB-102 | 运行事件流页面 | API-105 | 1.5d | TODO |
| WEB-103 | WorkspacePlan 解释页面 | API-003 | 1d | TODO |
| OPS-101 | Docker Compose 开发环境 | DATA-001 | 1d | TODO |
| OPS-102 | Quickstart 与截图 | 多个 | 1d | TODO |

### 2.6 对接体验

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| SDK-101 | OpenAPI 文档与类型 SDK | API-104 | 2d | TODO |
| SDK-102 | 最小接入示例与集成指南 | SDK-101 | 1d | TODO |
| ADP-101 | Adapter 一致性测试套件 | RUN-102、SDK-001 | 2d | TODO |
| DX-001 | 错误码与幂等约定测试 | API-106 | 1d | DOING |

## 3. P2 任务（Harness Cluster）

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| HC-201 | `runnerd` 服务骨架 | P1 | 1d | TODO |
| HC-202 | Pool Manager 与实例注册 | HC-201 | 2d | TODO |
| HC-203 | Lease 状态机与心跳 | PRO-003 | 2d | TODO |
| HC-204 | 能力/资源匹配调度器 | HC-202/203 | 2.5d | TODO |
| HC-205 | 暖实例池与回收 | HC-202 | 2d | TODO |
| HC-206 | NATS JetStream 事件路由 | RUN-105 | 2d | TODO |
| HC-207 | 真实 Harness Adapter（Pi/ACP） | RUN-106 | 3d | TODO |
| HC-208 | 检查点接口与恢复 | HC-203 | 2d | TODO |
| HC-209 | Orphan Reaper 与故障注入测试 | HC-203 | 1.5d | TODO |
| HC-210 | 集群指标与基准测试 | HC-204 | 2d | TODO |

## 4. P3 任务（多 Harness 与治理）

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| GOV-301 | 第二个 Harness Adapter | HC-207 | 3d | TODO |
| GOV-302 | Adapter SDK 与兼容测试套件 | GOV-301 | 2d | TODO |
| GOV-303 | Skill 注册表与 OCI 分发 | P2 | 2.5d | TODO |
| GOV-304 | MCP 注册与绑定 | P2 | 2d | TODO |
| GOV-305 | Tool Gateway + 审计 | P2 | 3d | TODO |
| GOV-306 | Secret Broker 与工作负载身份 | GOV-305 | 2.5d | TODO |
| GOV-307 | Policy Engine + 解释 | GOV-305 | 2.5d | TODO |
| GOV-308 | RBAC 与配额 | GOV-307 | 2d | TODO |
| GOV-309 | HITL 审批流 | GOV-305 | 2d | TODO |
| GOV-310 | 产出物提升与版本治理 | ART-103 | 2d | TODO |

## 5. P4 任务（云端规模化与论文）

| ID | 任务 | 依赖 | 估算 | 状态 |
| --- | --- | --- | --- | --- |
| CLD-401 | Helm Chart | P2/P3 | 2d | TODO |
| CLD-402 | Kubernetes 沙箱与 gVisor | CLD-401 | 3d | TODO |
| CLD-403 | 快照缓存与懒加载 | CLD-402 | 3d | TODO |
| CLD-404 | OTel/Prometheus/Grafana | P2 | 2d | TODO |
| CLD-405 | 故障注入与恢复测试 | CLD-402 | 2d | TODO |
| RES-401 | 基线实现（每会话进程/每 Run 容器） | P2 | 3d | TODO |
| RES-402 | 实验矩阵与脚本 | RES-401 | 3d | TODO |
| RES-403 | 数据集与重复实验 | RES-402 | 3d | TODO |
| RES-404 | 论文初稿与图表 | RES-403 | 5d | TODO |
| REL-401 | v1.0 发布与文档站 | 多个 | 2d | TODO |

## 6. 任务状态约定

- 每个任务在 GitHub Issue 中对应一个条目，标题前缀为任务 ID（例如 `[RES-004] 挂载分组与排序`）。
- PR 标题包含任务 ID，并在描述中写 `Closes #<issue>`。
- 任务完成必须满足：代码 + 测试 + 文档 + CI 通过。
- 不在任务表里的新需求，先写 ADR 或 RFC，再进入路线图。
- 任何新增 workspace 包都必须先在 `scripts/check-boundaries.mjs` 注册并说明职责。
- 涉及公开契约、依赖方向或部署边界的变更必须有 ADR。
