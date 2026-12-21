# Agent Fabric 系统设计

> 文档编号：AF-DESIGN-001  
> 版本：v1.0  
> 日期：2026-12-18  
> 状态：设计基线  
> 关联文档：[立项档案](charter.md) · [产品设计](product.md) · [架构原则](architecture-principles.md) · [设计图](assets/diagrams.md)

---

## 0. 设计摘要

Agent Fabric 把云端 Agent 执行拆成三个可独立演进的平面：

```text
上下文/工作空间面   Context & Workspace Plane
Harness 运行时面     Harness Runtime Plane
产出物/证据面        Artifact & Evidence Plane
```

三条不变量贯穿整个设计：

1. **员工是身份，不是进程。**  
   Employee 与 HarnessProfile 逻辑 1:1，但 Run 是 1:N。每次 Run 使用独立实例。

2. **工作空间是解析视图，不是存储本身。**  
   Space 存内容，MountRule 描述挂载，WorkspacePlan 是解析结果，WorkspaceInstance 是运行时物化。

3. **产出物是持久记录，工作空间是可丢弃的。**  
   `/workspace` 是执行视图，`/out` 是交付边界，Artifact Store 才是归宿。

一句话：

> **Control Plane 解析，Harness Cluster 执行；Workspace 是视图，Artifact 是产出。**

---

## 1. 设计目标与原则

### 1.1 目标

- 支持员工、项目、自定义空间的可组合工作空间。
- 支持 Pi、DSH、Codex、Claude ACP 等异构 Harness。
- 将 Harness Runtime 以多租户集群服务的方式提供。
- 提供产出物的版本、血缘、路由、审计和保留。
- 支持从单机 Docker Compose 到 Kubernetes 的渐进部署。
- 保持核心契约稳定，使 Harness、存储、策略、运行时都能替换。
- 形成可复现的实验平台和开源参考实现。

### 1.2 非目标

- 不训练基础模型。
- 不实现 Agent 编排 DSL。
- 不强制所有 Harness 支持同一组能力。
- 不把工作空间做成网盘。
- 不在首期做 Marketplace、计费和完整企业 SSO。
- 不承诺首期达到生产级 SLA。

### 1.3 设计原则

| 原则 | 含义 |
| --- | --- |
| 关注点分离 | 控制面、执行面、工作空间面、产出物面各自拥有清晰边界。 |
| 契约优先 | 以 `RunSpec`、`WorkspacePlan`、`ArtifactManifest` 为稳定接口。 |
| 能力协商 | Harness 差异通过 capabilities 表达，不假设所有 Harness 一样。 |
| 默认安全 | 默认拒绝网络、默认独占实例、默认最小权限。 |
| 可解释 | 每个挂载、策略、产出物都能追溯来源。 |
| 可复现 | 固定 revision、固定 digest、事件日志可重放。 |
| 渐进演进 | 单机可跑，集群可扩，不为未来过度设计。 |
| 开源友好 | Apache-2.0、文档完整、Quickstart 可跑。 |

---

## 2. 术语与概念模型

| 概念 | 含义 | 关键点 |
| --- | --- | --- |
| Tenant | 组织/租户 | 所有数据按 tenant 隔离。 |
| User | 人类用户 | 可以拥有多个员工。 |
| Employee | Agent 员工 | 身份、角色、Harness Profile、个人配置、记忆、配额。 |
| HarnessProfile | Harness 配置 | Adapter、模型、运行时、能力开关。 |
| HarnessPool | 实例池 | 按 Adapter、版本、能力、租户等级、区域、资源形状分组。 |
| HarnessInstance | 执行实例 | 沙箱 + Harness 进程 + 工作空间挂载 + 工具 sidecar。 |
| Lease | 实例租约 | 一次 Run Attempt 的独占占用，带 TTL 与心跳。 |
| Space | 版本化内容集合 | 文件树、知识、Skill 包、数据集等。 |
| SpaceRevision | 不可变快照 | 运行必须固定 revision/digest。 |
| MountRule | 挂载规则 | 源、目标路径、读写、合并策略、优先级、条件。 |
| WorkspaceTemplate | 模板 | 一组 MountRule + 配置合并规则。 |
| WorkspacePlan | 解析结果 | 纯数据，可审查、可解释、可固定。 |
| WorkspaceInstance | 运行时物化 | 一次 Run 的 overlay/mount 视图。 |
| Project | 项目 | 空间、成员、策略、模板、产出物库、集成。 |
| Session | 对话 | 绑定员工、项目、空间选择，包含多个 Run。 |
| Run | 一次执行 | Harness 实例、沙箱、事件、检查点、产出物。 |
| Artifact | 产出物 | 不可变内容 + Manifest + 血缘 + 权限。 |
| Skill | 技能包 | 通常是 OCI/Git 包，包含 SKILL.md 与资源。 |
| MCPServer | MCP 服务 | 端点、认证引用、工具策略。 |
| Memory | 记忆 | 有作用域的记录，不是任意文件写入。 |

### 2.1 实体关系

```text
Tenant
  ├─ User
  │    └─ Employee (1) ── (1) HarnessProfile
  │                        └─ Run (N)
  └─ Project (N)
       ├─ ProjectSpace
       ├─ ProjectPolicy
       ├─ ArtifactLibrary
       └─ Session (N)
            ├─ EmployeeRef
            ├─ ProjectRef?
            ├─ SpaceSelection
            └─ Run (N)
                 ├─ WorkspaceInstance (1)
                 ├─ Lease (1)
                 ├─ EventStream
                 └─ ArtifactManifest
```

---

## 3. 总体架构

### 3.1 三个平面 + 一个独立执行集群

```text
Client / SDK / CLI
  -> API Gateway
  -> Control Plane
       Employee · Project · Session · Policy
       Workspace Resolver · Run Orchestrator
  -> Harness Cluster Service
       Lease API · Pool Manager · Scheduler
       Adapter Runtime · Sandbox · Event Router
  -> Workspace Plane
       Space Registry · Materializer · Snapshot / Cache
  -> Tool Plane
       Tool Gateway · MCP · Model Gateway · Egress Proxy
  -> Artifact Plane
       Collector · Manifest / Dedupe · Store · Router
  -> Data Plane
       PostgreSQL · S3/MinIO · NATS · OpenBao · OTel
```

### 3.2 限界上下文

| 上下文 | 拥有的职责 | 不拥有的职责 |
| --- | --- | --- |
| Control Plane | Employee、Project、Session、Space 选择、策略、WorkspacePlan、指令拼接、记忆检索 | 不启动 Harness，不管理沙箱，不收集产出物 |
| Workspace Plane | Space Backend、物化、快照、缓存、挂载 | 不决定项目/员工语义，不运行 Agent |
| Harness Cluster | 实例池、租约、沙箱、Adapter 生命周期、事件、检查点、资源限制 | 不知道 Employee/Project 业务含义，不合并 Space，不写产出物库 |
| Tool Plane | MCP/工具接入、密钥注入、策略执行、审计 | 不拥有会话状态 |
| Artifact Plane | Manifest、上传、去重、路由、提升、保留 | 不运行 Harness，不决定工具策略 |
| Data Plane | 数据库、对象存储、事件流、密钥、可观测性 | 不承载业务语义 |

### 3.3 关键边界

> **Harness Cluster 不能直接访问 Employee / Project / Space 的业务数据库。**  
> 它只能拿到一个经过签名、不可变、带引用地址的 `RunSpec`。

这条边界保证：

- Harness 可以独立升级、扩缩容、替换。
- 控制面可以独立演进。
- 多租户隔离更容易验证。
- 第三方 Harness 可以只实现运行契约接入。

---

## 4. 工作空间模型

### 4.1 五个对象

```text
Space              内容是什么
SpaceRevision      哪一版
MountRule          挂到哪里、怎么合并
WorkspacePlan      解析后的完整挂载表
WorkspaceInstance  运行时真正物化出来的视图
```

这个拆分让“空间”与“挂载方式”解耦：

- 同一个 Space 可以只读挂到项目 A，也可以读写挂到项目 B。
- 同一个项目可以有多个模板：编码、评审、数据分析。
- 不同 Harness 可以有不同的物化方式，但共享同一个 Plan。

### 4.2 默认分层

| 层 | 作用 | 权限 | 典型内容 |
| --- | --- | --- | --- |
| L0 Runtime Base | 运行时、系统库、Harness 二进制 | 只读 | Node/Python、CLI、系统工具 |
| L1 Org Policy | 组织策略 | 只读、不可覆盖 | 允许的 MCP、网络、模型、数据边界 |
| L2 Org Shared | 组织共享配置 | 只读 | 公共 Skill、知识库、提示词、MCP 定义 |
| L3 Employee Profile | 员工个人配置 | 通过提案写 | 个人 Skill、MCP 绑定、偏好、记忆 |
| L4 Project Profile | 项目配置 | 项目成员写 | 项目仓库、项目知识、项目 MCP、模板 |
| L5 Session/Custom | 本次会话额外挂载 | 按 ACL | 参考资料、数据集、临时目录 |
| L6 Run Overlay | 本次运行可写层 | 临时 | Agent 的所有修改、缓存、临时文件 |
| L7 Output Staging | 交付物暂存 | 运行期可写 | `/out` 下的交付文件 |

**默认内容优先级**（从高到低）：

```text
显式 Session Mount > Project > Employee > Org Shared > Runtime Base
```

这是默认值，不是硬编码。每个 MountRule 可以声明 `priority`。

**策略优先级不同**：

```text
EffectivePermission = Intersection(
  TenantPolicy,
  ProjectPolicy,
  EmployeePolicy,
  SessionPolicy
)
```

更具体的层不能扩大权限。

### 4.3 合并策略

| 策略 | 适用 | 行为 |
| --- | --- | --- |
| `replace` | 单文件配置 | 高优先级整体替换。 |
| `overlay` | 目录/仓库 | 上层遮蔽下层，保留 whiteout 语义。 |
| `union` | 目录集合 | 合并目录，同名同 digest 去重，不同 digest 报冲突。 |
| `set` | Skill/MCP/插件 | 按 key 合并，例如 `skill.name`、`mcp.name`。 |
| `json_merge` | JSON/YAML 配置 | 按 schema 做结构化合并。 |
| `append` | 指令/提示词 | 带来源标签追加。 |
| `error` | 默认安全策略 | 冲突即失败，要求显式选择。 |
| `isolate` | 高冲突内容 | 挂到独立路径，不参与合并。 |

默认建议：

- Skill：`set`，key 为 `name`，版本冲突必须显式选择。
- MCP：`set`，key 为 `name`，策略先过滤再合并。
- 指令文件：`append`，并带来源标签。
- 项目仓库：`overlay`。
- 密钥：永不挂载，使用 Secret Broker。

### 4.4 条件与选择器

MountRule 使用受限表达式（推荐 CEL），上下文只包含稳定字段：

```text
tenant.id
user.id
employee.id
employee.role
project.id
project.labels
session.id
run.id
task.kind
requested.capabilities
```

示例：

```yaml
- id: selected-project
  when: project != null && project.id != ""
  source: project:${project.id}
  target: /workspace/project
  mode: rw
  strategy: overlay
  priority: 100
```

约束：

- 表达式不能执行任意代码。
- 表达式不能读取运行时可变状态来改变已固定的 Plan。
- 每轮对话可以重新解析，但一次 Run 内固定。
- 解析结果必须记录所有输入和版本。

### 4.5 冲突处理与解释

解析器必须输出：

```json
{
  "planId": "wsp_...",
  "mounts": [
    {
      "target": "/home/agent/mcp.json",
      "strategy": "set",
      "sources": [
        {"layer": "org", "revision": "sha256:...", "priority": 200},
        {"layer": "employee", "revision": "sha256:...", "priority": 300}
      ],
      "result": "sha256:..."
    }
  ],
  "conflicts": [],
  "warnings": []
}
```

必须支持：

```text
fabric workspace resolve --employee emp_1 --project prj_1 --explain
fabric workspace explain /home/agent/mcp.json
```

解释结果要能回答：

- 这个文件来自哪一层？
- 哪一版覆盖了哪一版？
- 为什么这个 MCP 被禁用？
- 这个 Skill 是谁安装的？
- 本次 Run 与上次 Run 的 Plan 差异是什么？

### 4.6 完整示例

```yaml
apiVersion: fabric/v1
kind: WorkspaceTemplate
metadata:
  name: default-coding
spec:
  mounts:
    - id: project
      when: project != null
      source: project:${project.id}
      target: /workspace/project
      mode: rw
      strategy: overlay
      priority: 100

    - id: org-knowledge
      source: space:org-knowledge
      target: /workspace/reference
      mode: ro
      strategy: overlay
      priority: 50

    - id: employee-skills
      source: employee:${employee.id}/skills
      target: /home/agent/skills
      mode: ro
      strategy: set
      key: skill.name
      priority: 300

    - id: shared-mcp
      source: space:org-mcp
      target: /home/agent/mcp.json
      mode: ro
      strategy: json_merge
      priority: 200

    - id: personal-mcp
      source: employee:${employee.id}/mcp.json
      target: /home/agent/mcp.json
      mode: ro
      strategy: json_merge
      priority: 300

    - id: output
      source: run:${run.id}/out
      target: /out
      mode: rw
      strategy: replace
      priority: 1000
```

解析后的运行时视图：

```text
/workspace
  project/          <- 项目仓库，读写 overlay
  reference/        <- 组织知识，只读
/out                <- 交付物暂存，持久化
/scratch            <- 临时目录，tmpfs
/home/agent
  skills/           <- 多层合并
  mcp.json          <- 结构化合并
```

---

## 5. 配置、Skill、MCP 与 Secret

### 5.1 配置作用域

| 配置 | 作用域 | 合并方式 | 权限规则 |
| --- | --- | --- | --- |
| 模型白名单 | Org/Project | 交集 | 项目只能收窄。 |
| 默认模型 | Employee | 覆盖 | Session 只能在白名单内选择。 |
| Skill | Org/Employee/Project | 按 name 的集合 | 项目策略可禁用。 |
| MCP Server | Org/Employee/Project | 按 name 的集合 | 工具级 allow/deny。 |
| 指令/提示词 | Org/Employee/Project | append | 带来源标签。 |
| 网络策略 | Org/Project | 交集 | 不能扩大。 |
| Secret | User/Employee/Project | 引用 | 永不进入 Workspace。 |
| 记忆 | Employee/Project/Org | 检索注入 | 按当前用户权限过滤。 |

### 5.2 Skill

Skill 是带元数据的包，建议使用 OCI Artifact 或 Git tag 分发：

```text
skill-name/
  SKILL.md
  scripts/
  templates/
  assets/
  fabric.yaml
```

要求：

- 内容寻址：`sha256:...`
- 签名与来源：作者、版本、SBOM。
- 能力声明：需要文件、网络、Shell、MCP 等权限。
- Harness 兼容性：有的 Harness 原生支持 Skill，有的需要 Adapter 物化。

### 5.3 MCP

MCP 不是简单复制 JSON，而是带策略的绑定：

```text
MCPServerDefinition   端点、传输方式、工具清单
MCPBinding            员工/项目/组织绑定
MCPCredentialRef      密钥引用
MCPToolPolicy         allow / deny / require approval
```

运行时：

1. 解析所有绑定。
2. 按策略过滤工具。
3. 通过 Secret Broker 换取短期凭证。
4. 启动/连接 MCP。
5. 工具名加命名空间，避免冲突。
6. 所有调用经过 Tool Gateway 审计。

### 5.4 Secret

- Workspace 中只允许出现引用，例如 `${secret:github/pat}`。
- 由 Broker 在工具调用瞬间注入，不写入文件、不进入模型上下文。
- 每个 Run 使用短期 token。
- 日志必须做 secret redaction。

---

## 6. Harness 抽象

### 6.1 为什么不绑定 Pi 或 DSH

Pi、DSH、Codex、Claude ACP 的差异会长期存在：

- 事件格式不同。
- 工具模型不同。
- 是否支持 MCP、Skill、Subagent、Resume 不同。
- 配置目录与认证方式不同。

如果把业务逻辑写进某一个 Harness，就会失去“员工 + 项目 + 空间”的通用性。

### 6.2 Adapter 接口

建议以 TypeScript 接口定义，Adapter 可以是同进程模块、子进程或远程 gRPC 服务。

```ts
export interface HarnessAdapter {
  readonly id: string;
  readonly version: string;

  probe(): Promise<HarnessInfo>;
  capabilities(): HarnessCapabilities;

  prepare(ctx: PrepareContext): Promise<PreparedRun>;
  start(input: RunInput): Promise<RunHandle>;

  send?(handle: RunHandle, input: UserInput): Promise<void>;
  events(handle: RunHandle): AsyncIterable<NormalizedEvent>;

  cancel(handle: RunHandle): Promise<void>;
  checkpoint?(handle: RunHandle): Promise<CheckpointRef>;
  restore?(ref: CheckpointRef): Promise<RunHandle>;

  collect(handle: RunHandle): Promise<ArtifactManifest>;
  dispose(handle: RunHandle): Promise<void>;
}
```

`PrepareContext` 至少包含：

```text
workspacePlan
harnessProfile
modelConfig
mcpBindings
skillBindings
secretRefs
policyDecisions
```

`PreparedRun` 至少包含：

```text
command / endpoint
env (不含真实密钥)
mounts
configFiles
capabilities
cleanup
```

### 6.3 能力协商

```ts
export interface HarnessCapabilities {
  streaming: boolean;
  resume: boolean;
  checkpoint: boolean;
  mcp: boolean;
  skills: boolean;
  subagents: boolean;
  approvals: boolean;
  fileEvents: boolean;
  usage: boolean;
  artifactEvents: boolean;
}
```

UI 和编排器根据能力开关决定功能，不假设所有 Harness 都一样。

### 6.4 统一事件

建议统一为少量稳定事件：

```text
run.started
run.status
message.delta
reasoning.delta
tool.started
tool.updated
tool.result
file.changed
approval.requested
approval.resolved
usage.updated
artifact.declared
checkpoint.created
run.completed
run.failed
run.cancelled
```

原始 Harness 事件保留在 Evidence Store，标准化事件用于 UI 和业务逻辑。

### 6.5 运行生命周期

```text
PENDING
  -> PREPARING
  -> RUNNING
  -> WAITING_APPROVAL
  -> RUNNING
  -> CHECKPOINTING
  -> COLLECTING
  -> COMPLETED
  -> DISPOSED
```

失败分支：

```text
RUNNING -> FAILED -> COLLECTING -> DISPOSED
RUNNING -> CANCELLED -> COLLECTING -> DISPOSED
```

每个状态转换必须幂等，并写入事件日志。

---

## 7. Harness Cluster Service

### 7.1 定位

Harness Cluster 是独立的有界上下文和可部署服务。

> **Control Plane 负责解析，Harness Cluster 负责执行。**

它不访问 Employee / Project / Space 的业务数据库，只接收签名、不可变、带引用地址的 `RunSpec`。

### 7.2 RunSpec：唯一执行契约

```json
{
  "apiVersion": "fabric.run/v1",
  "runId": "run_01...",
  "attempt": 1,
  "tenantId": "ten_01...",
  "lease": {
    "pool": "pi-1.6-linux-amd64",
    "exclusive": true,
    "ttlSeconds": 3600,
    "affinity": {
      "sessionId": "ses_01..."
    }
  },
  "harness": {
    "adapter": "pi",
    "version": "1.6.x",
    "model": {
      "provider": "model-gateway",
      "name": "configured-model"
    },
    "capabilities": ["streaming", "tools", "mcp"]
  },
  "workspace": {
    "planDigest": "sha256:...",
    "materialization": "overlay",
    "root": "/workspace",
    "home": "/home/agent",
    "output": "/out"
  },
  "config": {
    "bundleDigest": "sha256:...",
    "instructionDigests": ["sha256:..."],
    "mcpConfigDigest": "sha256:...",
    "skillDigests": ["sha256:..."],
    "secretRefs": ["secret:github/pat"]
  },
  "tools": {
    "gatewayUrl": "https://tool-gateway.internal",
    "policyContextDigest": "sha256:..."
  },
  "io": {
    "eventSink": "nats:run.events",
    "checkpointStore": "s3://checkpoints/ten_01/run_01",
    "artifactSink": "s3://artifacts/ten_01/run_01"
  },
  "limits": {
    "cpu": "2",
    "memory": "4Gi",
    "timeoutSeconds": 1800
  },
  "identity": {
    "token": "<short-lived workload token>",
    "audience": "harness-runtime"
  }
}
```

设计要点：

- `RunSpec` 不可变；重试使用新的 `attempt`。
- 所有大对象用 digest 引用，不把工作空间打进 JSON。
- `secretRefs` 只是引用，真实密钥由 Tool Gateway 在调用时注入。
- `identity.token` 是短时工作负载身份，不是用户长期 Token。
- Harness Cluster 只校验契约，不解释业务字段。

### 7.3 实例、池与租约

- **Harness Pool**：同一类能力的实例池。例如 `pi-1.6-linux-amd64`。
- **Harness Instance**：一个沙箱 + 一个 Harness 进程 + 工作空间挂载 + 工具 sidecar。
- **Lease**：对某个实例的独占租约。一个 Lease 承载一个 Run Attempt。

实例状态：

```text
WARMING -> READY -> LEASED -> RUNNING -> DRAINING -> TERMINATED
                              |            |
                              +-> CHECKPOINTING
                              +-> FAILED
```

复用策略：

| 模式 | 行为 | 默认 |
| --- | --- | --- |
| `exclusive` | 一次 Run 后销毁 | 是 |
| `session-affinity` | 活跃会话期间固定实例，TTL 后释放 | 可选 |
| `checkpoint-resume` | 旧实例销毁，新实例从检查点恢复 | 恢复时 |
| `stateless-reuse` | 严格清理后复用，仅限可信场景 | 否 |

> **不要长期保留员工实例。** 员工是身份，实例是消耗品。需要恢复时恢复检查点，而不是依赖某个进程还活着。

### 7.4 调度与选择

`LeaseRequirements` 至少包含：

```text
adapter + version range
capabilities
tenant / tenant class
region / data residency
model provider / route
cpu / memory / gpu
workspace size / cache locality
network policy
priority / deadline
session or project affinity
```

调度顺序：

1. **硬过滤**：租户、能力、区域、策略、镜像版本。
2. **暖池匹配**：是否已有 ready 实例。
3. **缓存局部性**：镜像层、工作空间快照、模型网关位置。
4. **负载**：队列深度、节点压力。
5. **成本与亲和性**：优先级、会话亲和、项目亲和。

MVP 不需要自研调度器：

- Postgres/NATS 做租约队列。
- Worker 上报 label 与容量。
- 一个简单的 Pool Manager 负责预热与回收。

规模化后再接 Kubernetes Scheduler、节点池和自定义 Pool Manager。

### 7.5 Harness Cluster API

内部使用 gRPC：

```proto
service HarnessRuntime {
  rpc Lease(LeaseRequest) returns (Lease);
  rpc Start(StartRequest) returns (StartResponse);
  rpc Events(EventsRequest) returns (stream Event);
  rpc Cancel(CancelRequest) returns (CancelResponse);
  rpc Checkpoint(CheckpointRequest) returns (Checkpoint);
  rpc Collect(CollectRequest) returns (ArtifactManifest);
  rpc Release(ReleaseRequest) returns (ReleaseResponse);
}
```

管理 API：

```text
GET  /v1/pools
GET  /v1/instances
POST /v1/leases
GET  /v1/leases/{id}
POST /v1/leases/{id}/cancel
DELETE /v1/leases/{id}
```

### 7.6 故障与恢复

- Lease 心跳；超时由 Orphan Reaper 回收。
- `runId + attempt` 幂等。
- 事件日志是运行状态的事实来源。
- 实例崩溃后，从检查点恢复到新实例。
- 工具副作用使用幂等键。
- 事件出口不可用时，本地 spool 有界持久化，并对 Agent 施加背压。
- 最终状态必须写入事件日志，不能只存在于进程内存。

### 7.7 部署拓扑

```text
┌─────────────────────────────────────────────────────────┐
│ Control Plane                                           │
│ Employee · Project · Session · Space · Policy           │
│ Workspace Resolver · Artifact Catalog                   │
└───────────────────────┬─────────────────────────────────┘
                        │ RunSpec
┌───────────────────────▼─────────────────────────────────┐
│ Harness Cluster Service                                 │
│ Lease API · Pool Manager · Scheduler · Event Router      │
│                                                         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ Pi Pool      │  │ DSH Pool     │  │ Codex Pool   │   │
│  │ warm/leased  │  │ warm/leased  │  │ warm/leased  │   │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘   │
│         └─────────────────┼─────────────────┘           │
│                           ▼                             │
│              Sandbox + Workspace Mount + Adapter        │
│              Tool Gateway · Event Spool · Collector      │
└───────────────────────┬─────────────────────────────────┘
                        │ events / artifacts
┌───────────────────────▼─────────────────────────────────┐
│ Data Plane                                              │
│ Postgres · S3/MinIO · NATS · OpenBao · OTel              │
└─────────────────────────────────────────────────────────┘
```

---

## 8. 工作空间的交付与物化

### 8.1 传引用，不传副本

```text
Control Plane
  -> Workspace Resolver
  -> WorkspacePlan (digest)
  -> Harness Cluster
  -> Workspace Materializer
  -> overlayfs / FUSE 挂载
  -> Harness 看到 /workspace
```

### 8.2 物化策略

MVP：

- Harness 节点上运行 `workspace-materializer`。
- 从对象存储按需拉取 Space revision。
- 本地 NVMe 缓存。
- overlayfs 组合只读 lowerdir + run upperdir。

规模化：

- CSI ephemeral volume。
- FUSE 懒加载。
- 节点本地快照缓存。
- 大仓库按需 fetch。

Harness Adapter 不需要知道 Space 是怎么来的，只需要知道 `/workspace`、`/home/agent`、`/out` 已经就绪。

### 8.3 配置注入

配置文件是内容寻址的 `ConfigBundle`，由 Control Plane 生成并签名。

Adapter 通过声明式 manifest 描述映射：

```yaml
# adapters/pi/adapter.yaml
config:
  - source: skills/
    target: ${HOME}/.pi/skills
    mode: ro
  - source: mcp.json
    target: ${HOME}/.pi/mcp.json
    mode: ro
  - source: instructions/
    target: ${HOME}/.pi/instructions
    mode: ro
env:
  allow:
    - PI_MODEL
    - PI_LOG_LEVEL
```

这样新增 Harness 只需要写 Adapter manifest 和少量转换代码，不需要改核心。

---

## 9. 产出物模型

### 9.1 先回答：产出文件在哪？

**产出文件不留在容器里，也不直接写回共享空间。**

正确模型：

```text
Run Workspace（临时）
  -> /out（交付边界）
  -> Artifact Manifest（清单）
  -> Artifact Store（持久、不可变、内容寻址）
  -> Project / Employee / Org Library（引用与权限）
```

也就是说：

- 容器里的 `/workspace` 是执行视图。
- `/out` 是 Agent 明确交付的暂存区。
- 真正持久的是 Artifact 对象。
- 项目库、员工库、组织库保存的是 Artifact 的引用和版本。
- 需要进入项目仓库的内容，以 Patch / Branch / Pull Request 的形式进入。

### 9.2 四类持久化数据

| 类型 | 例子 | 生命周期 | 存储 |
| --- | --- | --- | --- |
| Workspace Working Set | 缓存、临时修改、编译产物 | Run 结束或 TTL 后删除 | 本地盘 / 对象存储快照 |
| Artifact | 报告、代码补丁、数据集、图片、构建包 | 长期，按策略保留 | S3/MinIO + Manifest |
| Knowledge/Memory | 记忆、索引、知识条目 | 长期，可更新 | Postgres + 向量索引 + 对象存储 |
| Evidence | 事件日志、工具调用、审批、Trace | 30–90 天 | 事件存储 + OTel |

### 9.3 路径约定

| 路径 | 语义 | 是否持久 |
| --- | --- | --- |
| `/workspace` | 合并后的输入视图 + 可写 overlay | 否，快照可保留 |
| `/workspace/project` | 项目仓库视图 | 通过分支/补丁持久 |
| `/out` | 交付物暂存 | 是，进入 Artifact |
| `/scratch` | 临时文件 | 否 |
| `/home/agent` | Harness 配置与 HOME | 仅显式提升的配置 |
| `/home/agent/skills` | Skill 视图 | 来自注册表 |
| `/home/agent/mcp.json` | 合并后的 MCP 配置 | 来自注册表 |

### 9.4 Artifact Manifest

```json
{
  "runId": "run_01...",
  "sessionId": "ses_01...",
  "employeeId": "emp_01...",
  "projectId": "prj_01...",
  "artifacts": [
    {
      "path": "/out/report.pdf",
      "digest": "sha256:...",
      "size": 182344,
      "mediaType": "application/pdf",
      "kind": "deliverable",
      "route": {
        "scope": "project",
        "projectId": "prj_01..."
      },
      "provenance": {
        "sourceRevisions": {
          "project": "sha256:...",
          "employee": "sha256:..."
        }
      }
    }
  ],
  "external": [
    {
      "type": "pull_request",
      "url": "https://example.com/org/repo/pull/42"
    }
  ]
}
```

### 9.5 路由与提升

默认路由：

| 匹配 | 目标 | 模式 |
| --- | --- | --- |
| `/out/**` | 当前项目产出物库；无项目则员工草稿库 | 不可变版本 |
| `/workspace/project/**` 修改 | 项目 Git 分支 / Patch | 提案，不自动合并 |
| `/home/agent/skills/**` | 员工 Skill 草稿 | 需要审批 |
| `/home/agent/mcp.json` | 员工 MCP 绑定提案 | 需要审批 |
| 记忆候选 | Memory Candidate Queue | 需要提取与审核 |
| 日志/Trace | Evidence Store | 自动 |

提升流程：

```text
draft -> reviewed -> approved -> published
```

- 项目产出物默认不可变；更新是新增版本。
- 删除是 tombstone，不做物理删除（除非保留策略到期）。
- 组织级产出物需要管理员审批。
- 外部副作用（PR、Issue、部署）记录为 External Artifact Reference。

### 9.6 没有项目时

产出路由优先级：

1. Session 明确指定的目标。
2. 当前项目库。
3. 员工个人草稿库。
4. 临时 Artifact，带 TTL。
5. 询问用户。

绝不能默默写到一个全局共享目录。

### 9.7 去重与保留

- 内容寻址：相同 digest 只存一份。
- Manifest 去重，但每个 Run 保留血缘。
- 保留策略按租户/项目配置。
- 大文件走对象存储分片上传。
- 产出物可签名，支持 SLSA / in-toto 风格的 provenance。

---

## 10. 员工、项目、会话与运行

### 10.1 关系

- Employee 1:1 HarnessProfile，1:N Run。
- Project 1:N Session。
- Session 1:N Run。
- Run 1:1 WorkspaceInstance，1:1 Lease。
- 子 Agent Run 是父 Run 的子运行。

### 10.2 生命周期

```text
Employee:  draft -> active -> suspended -> archived
Project:   draft -> active -> archived
Session:   active -> idle -> closed
Run:       pending -> running -> completed/failed/cancelled -> disposed
Lease:     reserved -> active -> draining -> released/expired
```

### 10.3 子 Agent

- 子 Run 有独立 Lease 与 WorkspaceInstance。
- 默认继承父级策略的子集，不能扩大权限。
- 工作空间可以继承、隔离或只读共享。
- 产出物必须带父级血缘。
- 子 Run 的事件归入父 Run 的事件树。

---

## 11. 安全与多租户

### 11.1 威胁

- 恶意 Skill 或 MCP 窃取密钥。
- Prompt Injection 诱导 Agent 读取其他空间。
- 跨租户路径逃逸。
- Agent 通过 Shell 访问宿主机。
- 产出物中夹带 Secret。
- 失控 Agent 消耗资源或发起网络攻击。

### 11.2 控制

- 每租户独立 namespace / 前缀 / KMS key。
- Postgres Row Level Security。
- 沙箱：容器 + gVisor（MVP），生产可选 Kata/Firecracker。
- 网络：默认拒绝，Egress Proxy + allowlist。
- 密钥：Secret Broker，短时 token，不落盘。
- 工具：Tool Gateway 统一策略与审计。
- Skill：签名、SBOM、权限声明、版本固定。
- MCP：工具级 allow/deny，服务端身份绑定。
- 配额：CPU、内存、磁盘、Token、并发 Run。
- 审计：不可变事件日志，记录挂载、策略决定、工具调用、产出物提升。

### 11.3 策略模型

```text
EffectivePermission = Intersection(
  TenantPolicy,
  ProjectPolicy,
  EmployeePolicy,
  SessionPolicy
)
```

任何一层都不能扩大上层权限。

策略决定必须可解释：

```text
allow / deny / reason / matchedRule
```

### 11.4 Secret Broker

- Workspace 只出现引用。
- Tool Gateway 调用时注入。
- 每个 Run 使用短期凭证。
- 日志脱敏。
- 禁止把 Secret 写入 prompt、文件、事件。

### 11.5 供应链

- Skill 与 Adapter 镜像签名。
- SBOM。
- 版本固定与 digest 校验。
- 第三方 MCP 需要显式授权。
- 发布流程可追溯。

---

## 12. 数据模型

| 表 | 关键字段 |
| --- | --- |
| `tenants` | id, name, plan, kms_key_ref |
| `users` | id, tenant_id, email, status |
| `memberships` | user_id, tenant_id, role |
| `employees` | id, tenant_id, owner_id, name, role, harness_profile_id, status |
| `harness_profiles` | id, tenant_id, adapter_id, model_policy, runtime_profile |
| `spaces` | id, tenant_id, kind, name, owner_id, visibility, backend |
| `space_revisions` | id, space_id, digest, manifest_uri, created_at |
| `workspace_templates` | id, tenant_id, name, spec_json, version |
| `projects` | id, tenant_id, name, slug, policy_id, default_template_id |
| `project_members` | project_id, user_id, role |
| `sessions` | id, tenant_id, employee_id, project_id, title, status |
| `runs` | id, tenant_id, session_id, employee_id, project_id, plan_id, status |
| `workspace_plans` | id, tenant_id, context_json, plan_json, digest |
| `run_events` | id, run_id, seq, type, payload_json, created_at |
| `artifacts` | id, tenant_id, digest, media_type, size, storage_uri, created_by |
| `artifact_links` | artifact_id, scope_type, scope_id, role, created_at |
| `skills` | id, tenant_id, name, version, digest, oci_ref, status |
| `mcp_servers` | id, tenant_id, name, transport, endpoint, tool_policy_json |
| `mcp_bindings` | id, scope_type, scope_id, mcp_server_id, credential_ref |
| `memories` | id, tenant_id, scope_type, scope_id, content, embedding_ref |
| `policies` | id, tenant_id, scope_type, scope_id, engine, document |
| `audit_log` | id, tenant_id, actor, action, resource, decision, metadata |

所有业务表带 `tenant_id`，所有外部资源带 ACL。

---

## 13. API 与协议

### 13.1 外部 REST API

```text
POST   /v1/employees
GET    /v1/employees
POST   /v1/projects
POST   /v1/spaces
POST   /v1/spaces/{id}/revisions
POST   /v1/workspace-plans:resolve
POST   /v1/sessions
POST   /v1/sessions/{id}/runs
GET    /v1/runs/{id}
GET    /v1/runs/{id}/events        # SSE
POST   /v1/runs/{id}/cancel
POST   /v1/runs/{id}/artifacts:promote
GET    /v1/artifacts/{id}
```

### 13.2 解析 Workspace

请求：

```json
{
  "employeeId": "emp_01...",
  "projectId": "prj_01...",
  "sessionId": "ses_01...",
  "templateId": "wst_01...",
  "extraMounts": [
    {
      "spaceId": "spc_01...",
      "target": "/workspace/reference",
      "mode": "ro"
    }
  ]
}
```

响应：

```json
{
  "planId": "wsp_01...",
  "digest": "sha256:...",
  "mounts": [],
  "conflicts": [],
  "warnings": [],
  "policyDecisions": []
}
```

### 13.3 CLI

```text
fabric employee create
fabric project create
fabric space add
fabric workspace resolve --employee emp_1 --project prj_1 --explain
fabric workspace explain /home/agent/mcp.json
fabric run start --session ses_1
fabric run watch run_1
fabric artifact ls --project prj_1
fabric artifact promote art_1 --to project:prj_1
```

### 13.4 内部协议

- Adapter：JSON-RPC over stdio（MVP）或 gRPC（远程）。
- Harness 交互：优先 ACP；否则 Adapter 转换。
- Harness Cluster：gRPC `HarnessRuntime`。
- 事件：NATS subjects，例如 `run.${runId}.event`。
- 工作空间物化：runnerd / materializer 内部接口。

---

## 14. 技术栈

| 层 | 选择 | 理由 |
| --- | --- | --- |
| 主语言（MVP） | TypeScript / Node 22 | Harness 生态大多是 TS，迭代快，与现有经验一致。 |
| API | Fastify + Zod + OpenAPI | 轻量、类型友好、SSE 方便。 |
| 数据库 | PostgreSQL + Drizzle | 事务、RLS、JSONB、可迁移。 |
| 事件/队列 | NATS JetStream | 轻量、持久、易部署。 |
| 对象存储 | S3 / MinIO | Artifact、快照、日志归档。 |
| Git 服务 | Forgejo（可选） | 项目仓库和 PR 流程。 |
| 沙箱（开发） | Docker / process mode | Windows 开发可用。 |
| 沙箱（生产） | Kubernetes + gVisor，后续 Kata/Firecracker | 渐进式安全。 |
| Workspace | overlayfs / fuse-overlayfs | 分层挂载，成熟。 |
| 策略 | OPA/Rego + CEL 选择器 | 策略与挂载条件分离。 |
| 密钥 | OpenBao | 自托管、API 友好。 |
| 可观测性 | OpenTelemetry + Prometheus + Grafana + Loki + Tempo | 标准栈。 |
| Web | React + Vite | 简单 SPA，避免不必要的 SSR。 |
| 测试 | Vitest + Playwright + Testcontainers | 单元、端到端、依赖集成。 |
| 包管理 | pnpm + Turborepo | Monorepo。 |
| 部署 | Docker Compose + Helm | 从单机到 K8s。 |
| 许可证 | Apache-2.0 | 开源基础设施友好，带专利授权。 |

### 14.1 刻意不在 MVP 引入

- Kafka：NATS 足够。
- Temporal：先用 Postgres 状态机 + Outbox；复杂长流程出现后，通过 `Orchestrator` 接口替换。
- Kubernetes Operator：Helm 先够用。
- 自研向量数据库：先用 pgvector 或现有索引。

---

## 15. 部署拓扑

### 15.1 开发（Windows / macOS）

```text
Docker Compose
  postgres
  minio
  nats
  api
  runnerd (process mode)
  web
```

Windows 只使用 `process` 或 Docker 沙箱，不依赖 Linux namespace。

### 15.2 团队单机

```text
Linux host
  api + runnerd + postgres + minio + nats
  bubblewrap / gVisor
  overlayfs workspace
```

### 15.3 生产

```text
Kubernetes
  Control Plane: api, resolver, orchestrator, artifactd, web
  Harness Cluster: runner node pool (gVisor/Kata)
  Storage: PostgreSQL HA, S3, NATS cluster, OpenBao
  Observability: OTel Collector, Prometheus, Tempo, Loki
```

---

## 16. 设计决策记录

### ADR-001：员工是身份，不是进程

- 决定：Employee 1:1 HarnessProfile，1:N Run。
- 原因：长期存活的 Harness 进程会带来并发、状态污染、崩溃恢复和升级困难。
- 结果：Run 是实例，恢复靠检查点。

### ADR-002：Workspace 是解析出来的视图

- 决定：Space 存内容，MountRule 描述挂载，Resolver 生成 Plan，Runtime 物化 Instance。
- 原因：直接复制目录无法解释来源、处理冲突、固定版本或懒加载。

### ADR-003：产出物是一等公民

- 决定：运行产出进入 Artifact Manifest，不直接写回共享空间。
- 原因：工作空间可丢弃；产出物需要版本、血缘、权限、保留和审计。

### ADR-004：Harness 通过 Adapter 协议接入

- 决定：优先 ACP；其他 Harness 用 Adapter 包装；核心依赖标准事件与能力描述。

### ADR-005：策略取交集，内容按优先级覆盖

- 决定：权限策略必须全部允许；内容合并按显式优先级。
- 原因：避免更具体的层意外扩大权限。

### ADR-006：Git 只是 Space Backend 之一

- 决定：支持 Blob/CAS、Git、OCI、外部 S3、只读 URL。
- 原因：项目常用 Git，但空间模型不应绑定 Git。

### ADR-007：Harness Cluster 是独立执行服务

- 决定：Harness Cluster 独立部署，只接收 `RunSpec`，不访问业务库。
- 原因：解耦、可扩展、可替换、可多租户、可测试。

---

## 17. 验收与开放问题

### 17.1 设计验收

- [ ] 相同上下文 + 固定 revision => 相同 WorkspacePlan digest。
- [ ] 任意挂载文件可追溯到来源层与 revision。
- [ ] Harness Cluster 只依赖 RunSpec 启动。
- [ ] 同一员工可并发多个 Run，互不污染。
- [ ] 替换 Adapter 不改控制面。
- [ ] Harness 不持有长期密钥。
- [ ] `/out` 产出物带完整血缘进入 Artifact Store。
- [ ] 实例崩溃可从检查点恢复。
- [ ] 事件日志可重放。
- [ ] 新开发者 30 分钟内跑通 Quickstart。

### 17.2 开放问题

1. 员工是否允许拥有多个 Harness Profile？当前建议默认 1 个，允许 Session 覆盖。
2. 项目空间是否必须 Git 化，还是允许纯 Blob 项目？
3. 员工个人配置的写入是否需要项目管理员审批？
4. 多员工是否可以共享同一个项目 Session？
5. 产出物是否需要对外发布链接和 CDN？
6. 是否需要支持离线/私有化模型网关？
7. 子 Agent 的工作空间默认继承、只读共享还是隔离？
8. 是否把 Memory 作为 Space 的一种，还是独立服务？当前建议独立服务。

---

## 18. 图示

### 18.1 泳道图

![泳道图](./assets/swimlane.png)

### 18.2 用例图

![用例图](./assets/usecase.png)

### 18.3 结构图

![结构图](./assets/structure.png)

---

## 19. 结论

Agent Fabric 的设计核心不是“再做一个 Agent 产品”，而是定义一层稳定的执行基础设施：

> **员工提供身份与配置，项目提供协作与内容，Space 提供可组合上下文，Harness 提供执行内核，Artifact 提供持久产出。**

只要以下三条不变量守住，底层换 Pi、DSH、Codex 或其他 Harness，都不会动摇上层模型：

1. 员工是身份，不是进程。
2. 工作空间是视图，不是存储。
3. 产出物是记录，不留在容器里。

---

## 20. 工程质量约束与设计决策补充

完整规则见 [架构原则与工程边界](architecture-principles.md)。

### ADR-008：模块化单体 + 端口适配器

**决定**：先以模块化单体组织领域逻辑，只在真实部署、伸缩或隔离边界拆服务；所有外部系统通过端口/适配器接入。

**原因**：

- 过早拆微服务会把领域规则分散到网络两端，增加一致性和调试成本。
- 工作空间、Lease、Artifact 等领域模型仍需快速迭代，先以包边界和契约保证低耦合。
- 包边界稳定后，可以低成本迁移到独立服务而不改调用方。

**结果**：

- `packages/*` 放纯领域与公开契约，`apps/*` 是组合根，`adapters/*` 接入 Harness，`infra/*` 实现存储/消息/密钥端口。
- 自动化检查依赖方向、禁止跨包深导入、禁止领域包引入基础设施依赖、禁止循环依赖。

### ADR-009：对接面优先与版本化契约

**决定**：外部集成以版本化 `protocol` + OpenAPI + 类型 SDK + Adapter SDK 为主，不允许集成方复制或依赖内部模型。

**原因**：

- 易于对接要求外部用户无需阅读内部源码。
- 易于维护要求契约只有一处定义，变更可追踪、可测试、可迁移。

**结果**：

- 同一 major 内契约只增不改；breaking change 必须升级 `apiVersion`、写 ADR 并提供迁移说明。
- Adapter 接入不得修改控制面领域模型；控制面变化不得要求应用方改内部类型。
