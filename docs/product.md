# Agent Fabric 产品设计文档

> 文档编号：AF-PRODUCT-001  
> 版本：v0.1  
> 日期：2026-12-18  
> 状态：产品基线  
> 关联文档：[架构设计](architecture.md) · [架构原则](architecture-principles.md) · [开发路线图](roadmap.md) · [任务拆解](tasks.md)

---

## 1. 产品定义

### 1.1 一句话

> **Agent Fabric 是一个开源的云端 Agent Harness 执行框架：调用方只需准备配置与上下文，Harness 集群按能力租用实例完成执行，并把产出物持久化为可追溯的 Artifact。**

### 1.2 产品定位

Agent Fabric 不是另一个 Agent 产品，也不是模型或聊天应用，而是位于 **Agent 应用** 与 **Harness 执行内核** 之间的执行基础设施。

```text
Agent 应用 / 业务系统 / CLI / SDK
              │
              ▼
         Agent Fabric
   ┌──────────┴──────────┐
   │  Control Plane      │  解析员工、项目、空间、策略
   │  Harness Cluster    │  按能力租用实例执行
   │  Artifact Plane     │  收集、存储、追溯产出物
   └──────────┬──────────┘
              ▼
 Pi / DSH / Codex / Claude ACP / 其他 Harness
```

### 1.3 核心价值

| 对象 | 今天的痛点 | Agent Fabric 提供什么 |
| --- | --- | --- |
| Agent 应用开发者 | 每个应用都要自建 Harness、沙箱、事件流、配置系统 | 直接提交上下文与配置，调用 Harness 集群 |
| 企业平台团队 | 多员工、多项目、多租户难以统一治理 | 员工、项目、空间、策略、审计的统一模型 |
| 员工使用者 | 不知道如何选型、安装、配置 Agent 底层 | 选择员工与项目即可执行 |
| 项目成员 | Agent 产出散落在容器或本机目录 | `/out` 自动进入 Artifact Store 并可追溯 |
| Harness 维护者 | 接入平台需要改业务代码 | 实现 Adapter 契约即可进入集群 |
| 研究者 | 缺少可复现的 Agent 运行时实验平台 | 可插拔调度、隔离、基准与数据集 |

### 1.4 不做什么

- 不做基础模型训练与推理服务。
- 不定义 Agent 之间的编排 DSL。
- 不强制统一所有 Harness 的能力与事件格式。
- 不把工作空间做成网盘。
- 首期不做 Marketplace、计费系统、完整企业 SSO。
- 首期不承诺生产级 SLA。

---

## 2. 用户与角色

| 角色 | 目标 | 核心诉求 | 首期优先级 |
| --- | --- | --- | --- |
| Agent 应用开发者 | 快速集成可执行 Agent | 稳定 API、SSE、SDK、可替换 Harness | P0 |
| 员工使用者 | 让 Agent 完成工作 | 选员工/项目/空间、看事件、取产出 | P0 |
| 组织管理员 | 统一治理 | 共享 Skill/MCP、策略、配额、审计 | P1 |
| 项目成员 | 项目协作 | 项目空间、项目知识、项目产出物库 | P1 |
| Harness 开发者 | 接入自己的 Harness | Adapter SDK、能力声明、测试套件 | P1 |
| 审计员 | 追溯与合规 | 挂载来源、工具调用、审批、产出物血缘 | P2 |
| 研究者 | 实验与论文 | 可复现、可观测、可对比基线 | P1 |

---

## 3. 产品原则与不变量

### 3.1 五条产品原则

1. **控制面解析，执行面执行。**  
   员工、项目、空间、策略只在控制面解析；Harness 集群只拿 `RunSpec` 执行。
2. **员工是身份，不是进程。**  
   员工拥有配置与记忆，每次 Run 使用独立实例，支持并发与恢复。
3. **工作空间是视图，不是存储。**  
   工作空间由多层 Space 合并解析而来，可复现、可解释、可丢弃。
4. **产出物是持久记录。**  
   `/out` 是交付边界，Artifact Store 才是归属，必须带血缘与权限。
5. **能力协商，不假设一致。**  
   Harness 通过能力声明参与调度，平台按能力降级，不绑死某一家。

### 3.2 三条必须守住的不变量

- **确定性**：相同上下文 + 固定 revision ⇒ 相同 `WorkspacePlan` digest。
- **隔离性**：一次 Run 一个 Lease；租户间不共享文件系统、进程与长期密钥。
- **可追溯**：任意挂载文件、工具调用、产出物都能追溯到来源与 Run。

### 3.3 六个工程与产品级质量要求

这些要求与功能需求同级，不因进度紧张而取消：

| 要求 | 产品级含义 | 用户/维护者能感受到什么 |
| --- | --- | --- |
| 易于维护 | 领域逻辑纯函数化、接口稳定、依赖单向、测试分层 | 改一个能力不必全仓库回归；问题容易定位 |
| 易于对接 | OpenAPI、SDK、CLI、SSE、Adapter SDK、稳定错误格式 | 应用方与 Harness 方不读内部代码即可接入 |
| 泛用性强 | Harness、存储、沙箱、策略、消息、部署均可替换 | 不被某一家 Harness 或云厂商锁死 |
| 低耦合 | 控制面、执行面、工作空间面、产出物面通过契约交互 | 换 Harness/存储只改适配层；模块可独立演进 |
| 高内聚 | 同一职责的规则、类型、测试与文档放在一起 | 一个需求通常在少数相关模块内完成 |
| 可验证 | 每条约束有自动化边界检查、契约测试与 CI | 架构不会随着迭代慢慢腐化 |

执行细则、依赖方向、包职责和反模式清单见 [架构原则与工程边界](architecture-principles.md)。仓库通过 `pnpm boundaries` 强制执行依赖边界，并纳入 `pnpm check` 与 CI。

---

## 4. 核心概念

| 概念 | 产品含义 | 用户可见性 |
| --- | --- | --- |
| Tenant | 组织/租户隔离边界 | 管理员可见 |
| User | 人类用户 | 可见 |
| Employee | Agent 员工：身份、角色、Harness Profile、个人配置、记忆、配额 | 核心可见 |
| Project | 项目：成员、项目空间、模板、策略、产出物库 | 核心可见 |
| Space | 版本化内容集合：仓库、知识、Skill、数据集 | 核心可见 |
| WorkspaceTemplate | 一组挂载与合并规则 | 高级可见 |
| WorkspacePlan | 解析后的挂载表与解释 | 可查询、可解释 |
| Session | 一段对话，绑定员工、项目与空间选择 | 核心可见 |
| Run | 一次执行尝试，对应一个 Lease 与实例 | 核心可见 |
| Artifact | 持久化产出物及 Manifest、血缘、权限 | 核心可见 |
| HarnessProfile | 员工使用的 Harness、模型、运行时配置 | 高级可见 |
| HarnessPool | 集群中的实例池 | 管理员可见 |
| Lease | 实例独占租约 | 内部/审计可见 |
| Skill | 可安装能力包 | 可见 |
| MCPServer | 工具服务与策略绑定 | 可见 |

---

## 5. 产品形态与界面

### 5.1 四种产品面

| 产品面 | 面向用户 | 首期形态 | 说明 |
| --- | --- | --- | --- |
| REST / SSE API | 应用开发者 | Fastify + OpenAPI | 主要集成入口，支持断线重连 |
| CLI | 开发者与运维 | `fabric` 命令 | 本地调试、解析、运行、产出物操作 |
| Web Console | 员工使用者/管理员 | React SPA | 员工、项目、会话、运行、产出物 |
| Adapter SDK | Harness 开发者 | TypeScript SDK | 接入新 Harness 的标准方式 |

### 5.2 产品主线流程

```text
组织管理员配置共享 Skill / MCP / 策略
        ↓
创建员工并绑定 HarnessProfile
        ↓
创建项目与项目空间（可选）
        ↓
用户选择员工、项目、自定义空间，开始会话
        ↓
控制面解析 WorkspacePlan → 生成 RunSpec
        ↓
Harness Cluster 租用实例执行
        ↓
事件流展示 → 工具调用/审批 → /out 产出
        ↓
Artifact Collector 生成 Manifest → 项目/员工库
```

### 5.3 关键用户旅程

#### J1 首次运行

1. 创建员工，选择 Harness 类型（如 Pi）。
2. 可选：选择项目。
3. 发起任务。
4. 系统展示解析后的挂载计划（只读视图）。
5. 运行完成，`/out` 文件出现在产出物列表。

**成功标准**：新用户 10 分钟内完成首次 Run。

#### J2 项目切换

1. 同一员工在会话 A 选择项目 P1，在会话 B 选择项目 P2。
2. 项目空间按 `WorkspaceTemplate` 条件自动合并。
3. 项目知识、项目产出物互不污染。

**成功标准**：切换项目无需重新配置 Harness。

#### J3 无项目产出

1. 用户直接使用员工，不选择项目。
2. `/out` 产出进入员工草稿库，并保留 Run 血缘。
3. 用户后续可提升到某个项目。

**成功标准**：没有项目时产出不会丢失，也不会写到全局共享目录。

#### J4 替换 Harness

1. 同一个员工或同一类任务改绑另一个 HarnessProfile。
2. 控制逻辑、项目、产出物不变。
3. 不支持的能力在 UI 中明确降级。

**成功标准**：新增第二个 Adapter 不需要改控制面代码。

#### J5 崩溃恢复

1. Run 运行期间实例异常。
2. Lease 超时，Orphan Reaper 回收实例。
3. 新实例从 checkpoint 恢复，事件流连续。

**成功标准**：恢复后不重复产生外部副作用，事件序号连续。

#### J6 产出物提升

1. Run 产出 `/out/report.pdf`。
2. Artifact 先进入草稿，用户/管理员提升到项目或组织库。
3. 新版本不覆盖旧版本，删除为 tombstone。

**成功标准**：任意产出可追溯到 Run、员工、项目、输入 revision。

---

## 6. 功能需求

### 6.1 员工与配置

| ID | 需求 | 优先级 |
| --- | --- | --- |
| FR-EMP-01 | 创建、查看、停用员工 | P0 |
| FR-EMP-02 | 绑定 HarnessProfile 与模型策略 | P0 |
| FR-EMP-03 | 安装个人 Skill、绑定个人 MCP | P1 |
| FR-EMP-04 | 员工配额与并发限制 | P1 |
| FR-EMP-05 | 员工记忆检索与写入候选 | P2 |

### 6.2 项目与空间

| ID | 需求 | 优先级 |
| --- | --- | --- |
| FR-PRJ-01 | 创建项目、成员与角色 | P1 |
| FR-PRJ-02 | 项目空间与默认模板 | P0 |
| FR-PRJ-03 | Space 与不可变 SpaceRevision | P0 |
| FR-PRJ-04 | MountRule 解析、冲突检测与 explain | P0 |
| FR-PRJ-05 | 自定义空间临时挂载 | P1 |
| FR-PRJ-06 | Git / Blob / OCI Space Backend | P1 |

### 6.3 会话与运行

| ID | 需求 | 优先级 |
| --- | --- | --- |
| FR-RUN-01 | 创建会话并选择员工、项目、空间 | P0 |
| FR-RUN-02 | 创建 Run 并生成不可变 RunSpec | P0 |
| FR-RUN-03 | SSE 事件流、断线重连、事件序号 | P0 |
| FR-RUN-04 | 取消 Run 与超时控制 | P0 |
| FR-RUN-05 | 工具调用审批（HITL） | P1 |
| FR-RUN-06 | 检查点、恢复与重试 | P1 |
| FR-RUN-07 | 子 Agent Run 与血缘 | P2 |

### 6.4 Harness Cluster

| ID | 需求 | 优先级 |
| --- | --- | --- |
| FR-HC-01 | 基于能力与资源的实例选择 | P0 |
| FR-HC-02 | Lease 生命周期与心跳 | P0 |
| FR-HC-03 | 实例池与暖实例 | P1 |
| FR-HC-04 | 至少一个真实 Harness Adapter | P1 |
| FR-HC-05 | 第二个 Adapter 验证解耦 | P1 |
| FR-HC-06 | 沙箱隔离与资源限制 | P1 |
| FR-HC-07 | 实例故障回收与 Orphan Reaper | P1 |

### 6.5 工具与治理

| ID | 需求 | 优先级 |
| --- | --- | --- |
| FR-GOV-01 | Tool Gateway 统一代理 MCP/HTTP | P1 |
| FR-GOV-02 | 工具级 allow/deny 与人工审批 | P1 |
| FR-GOV-03 | Secret 引用与短时凭证 | P1 |
| FR-GOV-04 | RBAC 与策略交集 | P1 |
| FR-GOV-05 | 审计日志与查询 | P1 |
| FR-GOV-06 | 配额与速率限制 | P2 |

### 6.6 产出物

| ID | 需求 | 优先级 |
| --- | --- | --- |
| FR-ART-01 | 收集 `/out` 与 overlay diff | P0 |
| FR-ART-02 | 生成 Artifact Manifest 与血缘 | P0 |
| FR-ART-03 | 内容寻址去重与对象存储 | P1 |
| FR-ART-04 | 项目/员工/组织产出物库 | P1 |
| FR-ART-05 | 提升、版本与 tombstone | P1 |
| FR-ART-06 | 签名与供应链 provenance | P2 |

### 6.7 可观测与运维

| ID | 需求 | 优先级 |
| --- | --- | --- |
| FR-OPS-01 | 健康检查 `/healthz` `/readyz` | P0 |
| FR-OPS-02 | 结构化日志与 trace | P1 |
| FR-OPS-03 | Prometheus 指标 | P1 |
| FR-OPS-04 | Docker Compose 一键启动 | P1 |
| FR-OPS-05 | Helm Chart 部署 | P2 |

---

## 7. 非功能需求

| 类别 | 要求 | 验证 |
| --- | --- | --- |
| 性能 | 暖池实例启动 p95 < 3s（目标） | 基准测试 |
| 确定性 | 相同上下文与 revision 得到相同 Plan digest | 属性测试 |
| 可用性 | 控制面无状态 API 可水平扩展 | 集成测试 |
| 恢复 | 实例崩溃后可重试/恢复 | 故障注入 |
| 隔离 | 租户间文件、进程、密钥隔离 | 安全测试 |
| 安全 | 真实密钥不进入工作空间和模型上下文 | 审查与测试 |
| 可观测 | 每次 Run 有完整事件、指标、trace | 演示验证 |
| 可移植 | Compose 开发，K8s 生产 | 双环境测试 |
| 可维护 | 新 Adapter 不改控制面 | 第二 Adapter 验收 |
| 开源 | 30 分钟内跑通 Quickstart | 新手测试 |

---

## 8. API 与数据契约

### 8.1 契约稳定性

对外与对内使用三组稳定契约：

| 契约 | 方向 | 版本字段 |
| --- | --- | --- |
| `WorkspaceTemplate` | 用户 → 控制面 | `apiVersion: fabric/v1` |
| `WorkspacePlan` | 控制面内部/可查询 | `apiVersion: fabric.workspace/v1` |
| `RunSpec` | 控制面 → Harness Cluster | `apiVersion: fabric.run/v1` |
| `ArtifactManifest` | 集群 → Artifact Service | `apiVersion: fabric.artifact/v1` |
| `EventEnvelope` | 集群 → 事件流 | `apiVersion: fabric.event/v1` |

### 8.2 核心公开 API（规划）

```text
POST   /v1/employees
GET    /v1/employees
POST   /v1/projects
POST   /v1/spaces
POST   /v1/spaces/{id}/revisions
POST   /v1/workspace-plans:resolve
GET    /v1/workspace-plans/{id}
GET    /v1/workspace-plans/{id}/explain?path=/home/agent/mcp.json
POST   /v1/sessions
POST   /v1/sessions/{id}/runs
GET    /v1/runs/{id}
GET    /v1/runs/{id}/events
POST   /v1/runs/{id}/cancel
GET    /v1/artifacts/{id}
POST   /v1/artifacts/{id}:promote
```

### 8.3 WorkspaceTemplate 示例

```yaml
apiVersion: fabric/v1
kind: WorkspaceTemplate
metadata:
  name: default-coding
spec:
  mounts:
    - id: project
      when:
        - field: project.id
          op: exists
      source: project:${project.id}
      target: /workspace/project
      mode: rw
      strategy: overlay
      priority: 100

    - id: org-skills
      source: space:org-skills
      target: /home/agent/skills
      mode: ro
      strategy: set
      key: skill.name
      priority: 200

    - id: employee-skills
      when:
        - field: employee.id
          op: exists
      source: employee:${employee.id}/skills
      target: /home/agent/skills
      mode: ro
      strategy: set
      key: skill.name
      priority: 300

    - id: output
      source: run:${run.id}/out
      target: /out
      mode: rw
      strategy: replace
      priority: 1000
```

> P0 使用受限的结构化 `when` 谓词，避免表达式注入；P3 引入 CEL 兼容编译层，模板格式保持演进空间。

---

## 9. 安全与权限模型

### 9.1 角色

| 角色 | 范围 | 主要权限 |
| --- | --- | --- |
| Tenant Owner | 租户 | 所有管理员权限 |
| Org Admin | 租户 | 组织策略、共享 Skill/MCP、配额 |
| Project Admin | 项目 | 项目成员、模板、项目产出物 |
| Member | 项目 | 读项目、运行、提升草稿产出 |
| Employee User | 员工 | 使用员工、安装个人配置（受策略约束） |
| Auditor | 租户 | 只读审计与证据 |

### 9.2 策略规则

```text
EffectivePermission = Intersection(
  TenantPolicy,
  ProjectPolicy,
  EmployeePolicy,
  SessionPolicy
)
```

- 更具体的层只能收窄，不能扩大权限。
- 工具调用必须经过 Tool Gateway。
- Secret 只以引用出现，运行期由 Broker 换短期凭证。
- 默认拒绝公网出口，按 allowlist 放行。
- 日志和事件必须脱敏。

---

## 10. 产品版本与交付形态

### 10.1 版本

| 版本 | 目标 | 主要能力 |
| --- | --- | --- |
| v0.1 | 设计验证 | 文档、契约、Workspace Resolver、API |
| v0.2 | 本地 MVP | 单机 Run、一个 Harness Adapter、`/out` |
| v0.3 | Harness 集群 | Lease、Pool、NATS、事件流、暖池 |
| v0.4 | 多 Harness 与治理 | 第二 Adapter、MCP/Skill、策略、审计 |
| v1.0 | 可部署稳定版 | Helm、恢复、隔离、可观测、论文实验包 |

### 10.2 交付形态

- **Docker Compose**：本地开发与单机演示。
- **Helm**：Kubernetes 部署。
- **npm 包**：`@agent-fabric/protocol`、resolver、SDK。
- **单二进制/容器**：`api`、`runnerd`、`materializer`、`artifactd`。
- **文档站**：Quickstart、架构、Adapter 指南、部署、安全。

---

## 11. 成功指标

### 11.1 产品指标

| 指标 | 目标 |
| --- | --- |
| 首次运行时间 | 新用户 ≤ 10 分钟 |
| 暖池启动延迟 p95 | ≤ 3 秒 |
| 解析确定性 | 100% 相同输入相同 digest |
| 产出物可追溯率 | 100% `/out` 有 Manifest |
| Adapter 接入成本 | 新增 Adapter 不改控制面 |
| 崩溃恢复成功率 | 目标 ≥ 95%（带 checkpoint 场景） |

### 11.2 研究指标

- G1：异构 Harness 在统一 RunSpec 下可执行。
- G2：工作空间解析可复现、可解释优于手工目录合并。
- G3：集群租约/暖池相较每会话进程降低启动延迟与成本。
- G4：Artifact 中心模型提升审计与恢复能力。
- G5：新增 Adapter 的成本可量化。

---

## 12. 里程碑与发布节奏

详见 [路线图](roadmap.md) 与 [任务拆解](tasks.md)。

```text
P0 基础工程（当前）
  -> P1 本地 MVP
  -> P2 Harness Cluster
  -> P3 多 Harness 与治理
  -> P4 云端规模化与论文实验
```

---

## 13. 风险与待确认

| 风险 | 缓解 |
| --- | --- |
| 范围过大 | 每阶段有明确退出条件，不做超出 MVP 的功能 |
| Harness 差异 | 能力协商 + Adapter 降级 |
| Overlay 性能 | 懒加载、快照、NVMe 缓存 |
| 安全隔离 | 默认拒绝、沙箱、隔离测试 |
| 研究贡献不足 | 强化契约、形式化与对比实验 |
| 单人维护 | 小步提交、自动 CI、清晰文档 |

待确认产品问题：

1. 员工是否允许多个 HarnessProfile？当前默认 1 个，Session 可覆盖。
2. 项目空间是否必须 Git 化？当前支持多 Backend，Git 是推荐之一。
3. 个人配置写入是否需要管理员审批？默认需要提案。
4. 多员工是否共享同一个项目会话？首期不支持。
5. 产出物是否需要公网分享链接？首期不提供，保留扩展点。
6. 是否支持离线模型网关？首期通过 Model Gateway 配置预留。
