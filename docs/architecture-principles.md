# Agent Fabric 架构原则与工程边界

> 文档编号：AF-PRINCIPLES-001  
> 版本：v0.1  
> 日期：2026-12-18  
> 状态：强制约束  
> 关联文档：[产品设计](product.md) · [架构设计](architecture.md) · [路线图](roadmap.md)

---

## 1. 为什么需要这份文档

Agent Fabric 的长期风险不在于功能少，而在于随着 Harness、存储、策略、部署不断接入，代码逐渐变成：

- 一个包含所有逻辑的 `core` / `common` / `utils` 包；
- 控制面直接依赖 Pi、DSH、Codex 的进程细节；
- Harness Adapter 访问业务数据库；
- API 路由里写业务规则；
- 每个新 Harness 都要改一次控制面；
- 每个新存储后端都要改一次领域模型。

因此，以下原则不是建议，而是合并门槛：

> **易于维护、易于对接、泛用性强；低耦合、高内聚。**

---

## 2. 六个质量属性

| 质量属性 | 本项目的具体含义 | 验收方式 |
| --- | --- | --- |
| 易于维护 | 模块小、职责单一、纯领域逻辑可单测、变更影响面可预测 | `pnpm check`；ADR；边界检查；90% 逻辑不需要启动真实 Harness |
| 易于对接 | 外部通过稳定契约、OpenAPI、SDK、CLI、事件流接入 | 新接入方不阅读内部源码即可完成调用 |
| 泛用性强 | Harness、存储、沙箱、策略、事件总线、部署方式可替换 | 新增 Adapter/Backend 只增加适配层 |
| 低耦合 | 依赖方向单向；跨边界只通过公开契约、端口或事件 | 依赖图无环；领域包不依赖基础设施 |
| 高内聚 | 同一职责的规则、类型、测试、文档放在一起 | 一个需求通常只改一个包/模块 |
| 可验证 | 每个边界都有自动化测试和契约校验 | CI 必须通过边界、类型、测试和构建 |

---

## 3. 架构风格：模块化单体优先

### 3.1 决策

**先做模块化单体（Modular Monolith）+ 端口适配器（Ports & Adapters），只在真实部署边界拆服务。**

```text
apps/                         组合根（Composition Root）
  api/                        Fastify、鉴权、HTTP/SSE 映射
  runnerd/                    Harness 进程/沙箱适配（后续）
  artifactd/                  Artifact 收集与存储（后续）

packages/                     纯领域与公开契约
  protocol/                   共享契约、Schema、版本
  digest/                     Node 端规范化摘要
  workspace-resolver/         工作空间解析领域逻辑
  adapter-sdk/                Harness Adapter 接口与能力工具
  control-plane/              Employee/Project/Session/Run 用例与端口（后续）
  harness-cluster/            Lease/Pool/Scheduler 领域逻辑（后续）
  artifact-core/              Manifest/路由/血缘领域逻辑（后续）

adapters/                     Harness 与外部系统适配器（后续）
  pi/
  dsh/

infra/                        外部基础设施实现（后续）
  postgres/
  s3/
  nats/
  bao/
```

### 3.2 为什么不一开始拆微服务

- 过早拆服务会把领域逻辑分散到网络边界两端，增加调试、事务和一致性成本。
- 我们的核心抽象还没有稳定到值得按进程切分。
- 先用包边界和端口强制隔离，未来可以低成本地把一个包移动到独立服务。
- **拆服务的依据是部署/伸缩/隔离边界，不是代码行数。**

---

## 4. 依赖规则

### 4.1 单向依赖

```text
apps/*  ──────────────>  packages/*  ──────────────>  @agent-fabric/protocol
  │                           │
  │                           └────────────────────>  @agent-fabric/digest
  └──────────────────────────────────────────────────> 外部 SDK / 框架

adapters/*  ──────────>  packages/adapter-sdk + packages/protocol
infra/*     ──────────>  实现 packages/* 定义的端口
packages/*  ──────────X  不得依赖 apps/*、adapters/*、infra/*
packages/*  ──────────X  不得依赖 Fastify、PostgreSQL、S3、NATS 等基础设施
```

### 4.2 强制规则

1. `@agent-fabric/protocol` 不依赖任何 workspace 包；不允许 Node 内置模块、数据库、HTTP 框架。
2. `@agent-fabric/digest` 只允许依赖 `protocol` 与 `node:crypto`。
3. `@agent-fabric/workspace-resolver` 只允许依赖 `protocol` 与 `digest`，必须是纯函数型领域逻辑。
4. `@agent-fabric/adapter-sdk` 只依赖 `protocol`。
5. `apps/*` 是组合根，可以依赖框架与 packages，但不能被 packages 反向依赖。
6. 禁止跨包深路径导入，例如 `@agent-fabric/protocol/src/...`；只能使用包公开入口。
7. 禁止出现 `common`、`shared`、`utils` 万能包；通用契约放在 `protocol`，通用算法放在明确命名的包。
8. 禁止循环依赖。
9. Harness Adapter 不得导入控制面数据库模型、员工/项目表或业务服务。
10. 控制面业务逻辑不得直接依赖具体 Harness SDK、具体数据库驱动或具体对象存储 SDK。

### 4.3 自动化防腐

仓库根目录 `scripts/check-boundaries.mjs` 会在每次 `pnpm check` 和 CI 中检查：

- workspace 包是否已在边界策略中注册；
- package.json 中的 `@agent-fabric/*` 依赖是否被允许；
- 是否使用 `workspace:*`；
- 是否存在跨包深路径导入；
- packages 是否引入了 Node 内置或基础设施依赖；
- 是否存在依赖环。

违反任何一条，CI 直接失败。

---

## 5. 高内聚的模块划分

### 5.1 当前包职责

| 包 | 单一职责 | 不负责 |
| --- | --- | --- |
| `@agent-fabric/protocol` | 共享数据契约、Zod Schema、类型、版本字段、纯 JSON 规范化 | 加密摘要、业务规则、I/O、框架 |
| `@agent-fabric/digest` | Node 环境下的 canonical JSON SHA-256 与 digest | Schema 定义、业务逻辑 |
| `@agent-fabric/workspace-resolver` | 条件求值、变量插值、挂载分组、冲突检测、explain | 存储、HTTP、策略引擎、沙箱 |
| `@agent-fabric/adapter-sdk` | Harness Adapter 接口、准备/启动/事件/检查点/收集契约 | 具体 Harness 实现、进程管理、调度 |
| `apps/api` | HTTP 路由、校验、错误映射、组合依赖 | 领域规则、适配器实现、数据库细节 |

### 5.2 未来职责边界

| 模块 | 拥有的规则 | 明确不拥有 |
| --- | --- | --- |
| `control-plane` | Employee/Project/Session/Run 用例编排、端口定义 | Fastify、SQL、具体 Harness |
| `harness-cluster` | Lease 状态机、调度评分、池策略、实例生命周期 | 员工/项目业务语义、Artifact 路由 |
| `artifact-core` | Manifest、路由规则、血缘、提升状态机 | 对象存储 SDK、Harness 进程 |
| `policy-core` | 策略交集、决策解释、匹配规则 | OPA 进程、密钥读取 |
| `workspace-materializer` | Plan 到目录/挂载视图的物化 | 解析规则、项目数据库 |
| `adapters/*` | 某个 Harness 的进程、配置映射、事件标准化 | 业务数据库、其他 Harness 细节 |
| `infra/*` | PostgreSQL、S3、NATS、OpenBao 等端口实现 | 领域决策 |

### 5.3 判断一个改动应该放哪里

- 只改变**数据形状/兼容性**：`protocol`
- 只改变**工作空间合并语义**：`workspace-resolver`
- 只改变**某个 Harness 如何启动/转换事件**：`adapters/<name>`
- 只改变**存储/消息/密钥供应商**：`infra/<name>`
- 只改变**业务流程编排**：`control-plane` / `harness-cluster` / `artifact-core`
- 只改变**HTTP/SSE/CLI 入口**：`apps/*`
- 如果一次需求同时改 3 个以上层，先检查是不是边界放错了。

---

## 6. 低耦合的接口设计

### 6.1 三组稳定契约

| 契约 | 使用方 | 稳定性要求 |
| --- | --- | --- |
| `WorkspaceTemplate` / `WorkspacePlan` | 用户、控制面、解析器 | 同 major 只增不改；breaking 升 `fabric/v2` |
| `RunSpec` / `Lease` | 控制面、Harness Cluster | 不可变；执行层不读取业务数据库 |
| `ArtifactManifest` / `EventEnvelope` | 执行面、Artifact Plane、UI | 稳定事件类型；Harness 原始数据放 `rawRef` |

### 6.2 端口接口

未来所有可变基础设施都必须通过端口接入，而不是在领域代码里直接 `new` 客户端：

```ts
interface WorkspaceMaterializerPort {
  materialize(plan: WorkspacePlan, target: MaterializeTarget): Promise<WorkspaceInstance>;
  dispose(instanceId: string): Promise<void>;
}

interface ArtifactStorePort {
  put(artifact: ArtifactEntry, bytes: Uint8Array): Promise<StoredArtifact>;
  get(digest: string): Promise<Uint8Array>;
}

interface EventBusPort {
  append(event: EventEnvelope): Promise<void>;
  replay(runId: string, afterSeq: number): AsyncIterable<EventEnvelope>;
}

interface SecretProviderPort {
  resolve(ref: string, scope: SecretScope): Promise<ShortLivedCredential>;
}

interface PolicyEnginePort {
  evaluate(input: PolicyInput): Promise<PolicyDecision>;
}
```

约束：

- 端口由**使用方**定义，适配器实现端口；
- 端口尽量小，按用例拆分，不做“大而全”的接口；
- 领域层只依赖端口接口，不依赖具体实现；
- 适配器可以是同进程模块、子进程或远程 gRPC，不改变上层调用方式。

### 6.3 事件解耦

- 跨模块/跨服务副作用使用事件，不直接调用对方内部服务。
- 事件带 `runId + attempt + seq`，支持幂等与重放。
- Harness 特有事件写入 Evidence Store，不污染标准化事件。
- 消费者失败重试不影响生产者主流程，必要时使用 Outbox。

---

## 7. 易于对接的设计

### 7.1 对 Agent 应用开发者

- REST + SSE/WebSocket 稳定 API；
- OpenAPI 文档与自动生成类型 SDK；
- 统一错误格式 `{ error: { code, message, details? } }`；
- 幂等键与 `runId + attempt`；
- CLI 与 SDK 共用同一套公开客户端，不复制内部类型；
- 示例请求和可复制 Quickstart。

### 7.2 对 Harness 开发者

接入一个新 Harness 只需实现 `HarnessAdapter`：

```ts
export interface HarnessAdapter {
  readonly descriptor: AdapterDescriptor;
  prepare(context: AdapterPrepareContext): Promise<PreparedRun>;
  start(runSpec: RunSpec, prepared: PreparedRun): Promise<RunHandle>;
  events(handle: RunHandle): AsyncIterable<AdapterEvent>;
  cancel(handle: RunHandle): Promise<void>;
  collect(handle: RunHandle): Promise<ArtifactManifest>;
  dispose(handle: RunHandle): Promise<void>;
  checkpoint?(handle: RunHandle): Promise<CheckpointRef>;
  restore?(ref: CheckpointRef, runSpec: RunSpec): Promise<RunHandle>;
}
```

要求：

- 能力由 `HarnessCapabilities` 显式声明，缺失能力必须可见；
- Adapter 只做本 Harness 的配置映射、进程/协议适配和事件归一化；
- Adapter 不解析 Employee/Project/Space 业务语义；
- 提供统一 conformance test suite；
- 新增 Adapter 不应修改 `control-plane`、`protocol` 或 `workspace-resolver`。

### 7.3 对基础设施提供者

- 存储、消息、密钥、沙箱通过端口与工厂注册接入；
- 本地开发实现（memory/file/process）与生产实现（Postgres/S3/NATS/gVisor）并存；
- 不把任何单一供应商概念写进领域模型；
- 配置通过环境变量和结构化配置注入，不通过全局单例。

### 7.4 对外集成契约的版本策略

- 所有契约带 `apiVersion`。
- 同 major 内只做向后兼容的增量和可选字段。
- 删除字段、改变语义、改变必填性 = breaking，必须升版并保留旧版一个过渡周期。
- 任何 breaking change 必须有 ADR、迁移说明和契约测试。
- CLI、SDK、Web、Adapter SDK 禁止绕过 `protocol` 自行复制内部类型。

---

## 8. 易于维护的工程规则

### 8.1 代码

- 领域逻辑优先纯函数，副作用集中在应用层与适配层。
- 一个模块只导出一个明确入口 `src/index.ts`，内部文件不作为公共 API。
- 校验在边界执行：API 输入、外部事件、配置、存储读回数据都必须校验。
- 不捕获后静默吞掉错误；错误必须包含稳定 code 与上下文。
- 不把框架对象（Fastify Request、数据库 Row）传入领域层。
- 不写“以防万一”的抽象；抽象必须有至少两个真实实现或明确演进需求。

### 8.2 测试

- 领域逻辑用单元测试覆盖边界条件。
- API 用 `fastify.inject` 做集成测试，不启动真实端口。
- 跨服务契约使用 Schema 测试与示例回放。
- Harness Adapter 用统一 conformance suite。
- 任何 bug 修复先加回归测试。

### 8.3 文档和决策

- 影响公开契约、依赖方向、部署边界的改动必须写 ADR。
- 架构原则、包职责、任务状态变更与代码同一 PR 更新。
- PR 描述必须写清楚改了什么、为什么、如何验证、影响哪个边界。
- 任务 ID 与 GitHub Issue 对应。

### 8.4 变更粒度

- 一个小 PR 只解决一个内聚问题。
- 大功能拆成 contracts → domain → adapter → app 的小步提交。
- 不提交生成产物、真实密钥、个人环境路径。

---

## 9. 质量门槛（CI 必须全绿）

```text
pnpm boundaries   # 依赖方向、禁止深导入、无环、领域层无基础设施
pnpm lint         # Biome 格式与静态检查
pnpm build        # 所有包 TypeScript 严格构建
pnpm test         # 单元与集成测试
```

每个阶段的额外门槛：

| 阶段 | 额外门槛 |
| --- | --- |
| P0 | Resolver 确定性、Plan digest、explain 测试 |
| P1 | 端到端 Fake Adapter Run、Artifact Manifest 校验、API 集成测试 |
| P2 | Lease 状态机测试、调度匹配测试、事件重放测试 |
| P3 | 第二 Adapter conformance suite、策略交集测试、密钥不落盘测试 |
| P4 | 隔离/故障注入测试、基准脚本可复现、Helm 渲染测试 |

量化目标：

- 依赖环：0
- 领域包导入基础设施：0
- 跨包深路径导入：0
- 未注册 workspace 包：0
- 契约字段无校验入口：0
- 每个公开 API 有示例和契约测试

---

## 10. 常见反模式（评审直接拒绝）

1. 把业务代码塞进 `protocol`，让它变成“第二个 common”。
2. 在 `workspace-resolver` 里读数据库、调 HTTP、写文件。
3. 在 `apps/api` 路由里直接写 Lease 或 Artifact 规则。
4. Adapter 直接查询 Employee/Project 表。
5. 为了复用把 Fastify/数据库模型泄露到领域包。
6. 新增 Harness 时修改核心调度器或工作空间模型。
7. 复制 `RunSpec` / `WorkspacePlan` 定义到某个包内部。
8. 通过 `any` / `as` 逃避边界校验。
9. 一个“大而全”的 `AgentService` 同时负责员工、会话、运行、工具、文件。
10. 没有测试、没有 ADR 的公开契约改动。

---

## 11. 当前仓库合规状态（P0 + P1 后端闭环）

| 检查项 | 状态 |
| --- | --- |
| `@agent-fabric/protocol` 无 Node 运行时依赖 | ✅ |
| 摘要算法拆为 `@agent-fabric/digest` | ✅ |
| `workspace-resolver` 仅依赖 protocol + digest | ✅ |
| Adapter SDK 独立发布入口 | ✅ |
| `apps/api` 作为组合根 | ✅ |
| 边界检查脚本与 CI | ✅ |
| 依赖图无环 | ✅ |
| `control-plane` 领域包不依赖基础设施 | ✅ |
| `storage-postgres` 通过仓储端口接入 | ✅ |
| `local-runtime` 通过物化/执行/Collector/存储端口接入 | ✅ |
| 产物字节持久化到内容寻址存储并可下载 | ✅ |
| 自动化测试全部通过 | ✅ |

---

## 12. 如何新增一个 Harness Adapter（未来流程）

1. 在 `adapters/<name>` 创建包，只依赖 `@agent-fabric/adapter-sdk` 与 `@agent-fabric/protocol`。
2. 实现 `HarnessAdapter`，声明 `AdapterDescriptor` 与 `HarnessCapabilities`。
3. 将 Harness 原始事件映射为 `AdapterEvent`，原始数据放到 `rawRef`。
4. 用 conformance suite 测试 prepare/start/events/cancel/collect/dispose。
5. 在 `apps/runnerd` 或注册表中注册 Adapter 工厂。
6. 运行 `pnpm check`，确认没有修改控制面领域模型。

如果第 6 步需要修改 `control-plane` 或 `workspace-resolver`，说明 Adapter SDK 缺少一个通用能力，应先补充并评审 SDK 契约，而不是在 Adapter 里绕过边界。
