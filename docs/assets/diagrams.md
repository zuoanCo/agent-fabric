# Agent Fabric 设计图（v0.2）

本目录包含三张图：

| 图 | 作用 | 文件 |
| --- | --- | --- |
| 泳道图 | 一次任务从用户到 Harness、工具、产出物库的执行流程 | `swimlane.png` |
| 用例图 | 组织管理员、员工使用者、项目成员、Harness 开发者、审计员的能力边界 | `usecase.png` |
| 结构图 | 控制面、工作空间面、Harness 集群、工具面、产出物面、数据面的结构关系 | `structure.png` |

所有图使用 Mermaid 编写，可直接在支持 Mermaid 的 Markdown 查看器中编辑和重新渲染。

---

## 1. 泳道图：一次 Run 的执行流程

```mermaid
flowchart TB
  subgraph U["用户 / Web / CLI"]
    direction LR
    U1["选择员工、项目、自定义空间"]
    U2["发送任务"]
    U3["查看事件 / 审批 / 产出物"]
    U1 --> U2
  end

  subgraph CP["Control Plane 控制面"]
    direction LR
    C1["鉴权 + 策略检查"]
    C2["解析 Space 与 MountRule"]
    C3["生成 WorkspacePlan"]
    C4["合并配置 / Skill / MCP / 指令"]
    C5["生成不可变 RunSpec"]
    C6["消费事件 + 更新会话"]
    C7["产出物路由 + 权限"]
    C1 --> C2 --> C3 --> C4 --> C5
    C6 --> C7
  end

  subgraph WS["Workspace Plane 工作空间面"]
    direction LR
    W1["按 Plan 拉取 Space Revision"]
    W2["overlay / FUSE 物化"]
    W3["挂载 /workspace /home /out"]
    W1 --> W2 --> W3
  end

  subgraph HC["Harness Cluster 执行集群"]
    direction LR
    H1["Lease API 接收 RunSpec"]
    H2{"有匹配的暖实例?"}
    H3["排队 / 扩容"]
    H4["租约 Lease + 沙箱"]
    H5["注入配置 + 启动 Adapter"]
    H6["运行 Agent Loop"]
    H7["检查点 / 事件 / /out"]
    H8["释放 Lease + 销毁实例"]
    H1 --> H2
    H2 -- 否 --> H3 --> H2
    H2 -- 是 --> H4 --> H5 --> H6 --> H7 --> H8
  end

  subgraph TP["Tool Plane 工具面"]
    direction LR
    T1["Tool Gateway"]
    T2["MCP / HTTP / Shell"]
    T3["Model Gateway"]
    T1 --> T2
    T1 --> T3
  end

  subgraph AP["Artifact Plane 产出物面"]
    direction LR
    A1["扫描 /out + Overlay Diff"]
    A2["Artifact Manifest"]
    A3["S3 / MinIO 去重存储"]
    A4["项目 / 员工 / 组织库"]
    A1 --> A2 --> A3 --> A4
  end

  U2 --> C1
  C2 --> W1
  C5 --> H1
  W3 --> H5
  H6 <--> T1
  H7 --> C6
  H7 --> A1
  C7 --> A4
  A4 --> U3
```

要点：

- 控制面只在最前面解析一次，Harness 不参与 Space 合并。
- Harness Cluster 只接收 `RunSpec`，然后租一个实例。
- 工具调用统一经过 Tool Gateway。
- `/out` 由 Artifact Collector 接管，不直接写回项目库。
- 实例释放后，Run 的持久状态在事件日志、检查点和 Artifact 中。

---

## 2. 用例图：角色与能力

```mermaid
flowchart LR
  Admin["👤 组织管理员"]
  User["👤 员工使用者"]
  Member["👤 项目成员"]
  Dev["👤 Harness 开发者"]
  Auditor["👤 审计员"]
  Ext["⚙ MCP / Harness"]

  subgraph SYS["Agent Fabric 系统边界"]
    direction TB

    subgraph EMP["员工与配置"]
      UC1(["配置组织策略"])
      UC2(["管理共享 Skill / MCP"])
      UC3(["创建 / 配置员工"])
      UC4(["安装个人 Skill / MCP"])
    end

    subgraph PRJ["项目与空间"]
      UC5(["创建项目与项目空间"])
      UC6(["选择项目并开始会话"])
      UC7(["挂载自定义空间"])
      UC8(["查看 WorkspacePlan / 解释"])
    end

    subgraph RUN["运行与工具"]
      UC9(["启动 / 取消 / 恢复 Run"])
      UC10(["审批工具调用"])
      UC11(["租用 Harness 实例"])
    end

    subgraph ART["产出与治理"]
      UC12(["查看 / 提升产出物"])
      UC13(["审计 Run 与产出物"])
      UC14(["管理配额与密钥"])
    end

    subgraph EXT["扩展"]
      UC15(["编写 Harness Adapter"])
      UC16(["接入 MCP Server"])
    end
  end

  Admin --- UC1
  Admin --- UC2
  Admin --- UC14
  User --- UC3
  User --- UC4
  User --- UC6
  User --- UC9
  User --- UC10
  User --- UC12
  Member --- UC5
  Member --- UC7
  Member --- UC8
  Dev --- UC15
  Ext --- UC16
  Auditor --- UC13

  UC6 -. includes .-> UC8
  UC9 -. includes .-> UC11
  UC12 -. extends .-> UC9
```

要点：

- “员工使用者”与“项目成员”可以重叠，但权限来源不同。
- `选择项目并开始会话` 包含 `查看 WorkspacePlan / 解释`，因为合并结果必须可解释。
- `租用 Harness 实例` 是系统内部用例，不暴露给普通用户。
- `接入 MCP Server` 是外部系统参与者的用例。

---

## 3. 结构图：服务与边界

```mermaid
flowchart TB
  subgraph ACCESS["接入层"]
    direction LR
    Web["Web Console"]
    CLI["CLI"]
    SDK["SDK / API"]
    GW["API Gateway<br/>REST / SSE / WS"]
    Web --> GW
    CLI --> GW
    SDK --> GW
  end

  subgraph CORE["核心服务层"]
    direction LR

    subgraph CP["Control Plane 控制面"]
      direction TB
      EMP["Employee Service"]
      PRJ["Project Service"]
      SES["Session Service"]
      POL["Policy Service"]
      RES["Workspace Resolver"]
      ORC["Run Orchestrator"]
      CAT["Artifact Catalog"]
    end

    subgraph HP["Harness Cluster 执行集群"]
      direction TB
      LEASE["Lease API"]
      POOL["Pool Manager"]
      SCHED["Scheduler"]
      RT["Adapter Runtime"]
      SBX["Sandbox<br/>Pi / DSH / Codex"]
      EVT["Event Router"]
    end

    subgraph WP["Workspace Plane 工作空间面"]
      direction TB
      REG["Space Registry"]
      MAT["Materializer"]
      CACHE["Snapshot / Cache"]
    end

    subgraph TP["Tool Plane 工具面"]
      direction TB
      TG["Tool Gateway"]
      MCP["MCP Servers"]
      MODEL["Model Gateway"]
      EGRESS["Egress Proxy"]
    end

    subgraph AP["Artifact Plane 产出物面"]
      direction TB
      COL["Artifact Collector"]
      MAN["Manifest / Dedupe"]
      STORE["Artifact Store"]
      ROUTER["Artifact Router"]
    end
  end

  subgraph DATA["数据面"]
    direction LR
    PG[("PostgreSQL")]
    S3[("S3 / MinIO")]
    NATS[("NATS JetStream")]
    BAO[("OpenBao")]
    OTEL[("OTel / Prometheus")]
  end

  GW --> CP
  CP -->|"RunSpec"| HP
  CP --> WP
  HP --> TP
  HP --> AP
  CP --> DATA
  HP --> DATA
  WP --> DATA
  AP --> DATA
  TP --> DATA

```

要点：

- `Control Plane` 拥有员工、项目、会话、策略和 Workspace Resolver。
- `Harness Cluster` 拥有实例池、租约、调度、Adapter 和沙箱，但不拥有业务语义。
- `Workspace Plane` 负责 Space 物化与缓存。
- `Artifact Plane` 负责 `/out` 的收集、去重、存储和路由。
- `Tool Plane` 是唯一允许接触密钥与外部工具的地方。
- `Data Plane` 是可替换的基础设施。

---

## 4. 图之间的关系

```text
用例图：谁能做什么
   |
   v
泳道图：一次操作如何流动
   |
   v
结构图：这些能力由哪些服务和边界承载
```

三张图共用同一个核心约束：

> **Control Plane 解析，Harness Cluster 执行；Workspace 是视图，Artifact 是产出。**
