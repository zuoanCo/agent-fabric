# P1 本地端到端 MVP（后端闭环）

> 状态：进行中，后端纵向闭环已实现  
> 关联：[路线图](roadmap.md) · [任务拆解](tasks.md) · [架构原则](architecture-principles.md) · [ADR-0001](adr/0001-local-persistence-and-artifact-store.md)

## 1. 已交付范围

当前实现把一条最小但真实的工作流串了起来：

```text
Employee + Project + Space/Revision + WorkspaceTemplate
  -> Session
  -> Run + deterministic WorkspacePlan
  -> Local Workspace Materializer
  -> Fake Harness Executor
  -> /out scan + ArtifactManifest
  -> content-addressed local Artifact Store
  -> Artifact metadata / file download API
```

重点不是“做一个假接口”，而是每一层都可以替换：

- `@agent-fabric/control-plane` 持有领域模型、用例和端口，不依赖 Fastify、Drizzle、PGlite 或文件系统。
- `@agent-fabric/storage-postgres` 是 `ControlPlaneRepository` 的 Drizzle + PGlite 适配器。
- `@agent-fabric/local-runtime` 是 `WorkspaceMaterializerPort`、`HarnessExecutorPort`、`ArtifactCollectorPort` 的本地实现，并通过 `ArtifactStoragePort` 持久化产物字节。
- `apps/api` 只作为组合根，把端口和适配器接起来。

## 2. 核心运行流程

1. 创建 Employee、Project、Space；每个 Space 发布一个 `SpaceRevision`，其中包含内容版本摘要和 `sourceKey`。
2. 创建 WorkspaceTemplate。模板通过 `sourceKey` 引用组织、项目、员工等空间，并声明目标路径、合并策略、优先级和条件。
3. 创建 Session，绑定 Employee，可选绑定 Project。
4. 创建 Run 时，控制面读取租户当前 Space 快照，解析模板，生成不可变 `WorkspacePlan`。
   - 若模板包含 `run:${run.id}/out`，控制面自动生成临时运行输出快照，不需要调用方预先知道 Run ID。
   - 无法解析的来源或冲突会返回 `422 WORKSPACE_CONFLICT`，响应中带完整的解释性 `plan`。
5. 执行 Run：
   - Materializer 把 `WorkspacePlan` 展开到本地运行目录；
   - Executor 执行 Fake Harness，把结果写入 `/out`；
   - Collector 扫描 `/out`，生成经协议校验的 `ArtifactManifest`；
   - 每个文件的字节按 SHA-256 写入内容寻址存储，`ArtifactRecord.files` 保存 `storageKey`；
   - 最后更新 Run 状态并清理临时工作空间（可通过 `retainWorkspace` 保留用于调试）。

## 3. 数据与持久化

### 3.1 当前实现

- ORM：Drizzle ORM。
- 本地默认数据库：PGlite（嵌入式 PostgreSQL WASM 兼容实现）。
- 测试数据库：`DATA_DIR=memory://`，无需 Docker 或外部 PostgreSQL。
- 文件数据库：默认位于 `.agent-fabric/pgdata`，已验证关闭后重新打开仍可读取数据。
- 迁移文件：`packages/storage-postgres/drizzle/`。

```powershell
pnpm db:generate   # 根据 schema 生成下一份 SQL migration
pnpm check
```

迁移由 `initializeFabricDatabase()` 在 API 启动时执行。`ControlPlaneRepository` 把领域层与数据库驱动隔离；后续接入生产 PostgreSQL 时只需要新增/替换 adapter，不需要改领域服务或 API 路由。

### 3.2 表

当前 migration 包含：

- `employees`
- `projects`
- `spaces`
- `space_revisions`
- `workspace_templates`
- `sessions`
- `runs`
- `artifacts`

时间戳在仓储边界统一规范化为 ISO-8601 字符串，避免把数据库原生格式泄露给领域层。

## 4. 产物在哪里

产物不依赖临时工作空间“碰巧还在”。执行结束后，文件字节已经进入本地 Artifact Store：

```text
.agent-fabric/artifacts/sha256/<前两位>/<完整 SHA-256>
```

流程为：

```text
/out/result.md
  -> ArtifactManifest: path, digest, size, mediaType, kind, route, provenance
  -> ArtifactRecord.files: { path, digest, storageKey, size, mediaType }
  -> GET /v1/artifacts/:artifactId/files?path=/out/result.md
```

- 有 Project 的 Run，`route.scope = project`，并带有 `projectId`。
- 无 Project 的 Run，`route.scope = employee`，并带有 `employeeId`。
- `provenance.sourceRevisions` 保留工作空间计划摘要和各挂载点顶层 revision，便于追溯“输出来自哪些输入版本”。

## 5. API 一览

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| `POST` | `/v1/employees` | 创建 Employee |
| `GET` | `/v1/employees` | 按 `tenantId` 列出 Employee |
| `GET` | `/v1/employees/:employeeId` | 读取 Employee |
| `PATCH` | `/v1/employees/:employeeId` | 更新 Employee |
| `POST` | `/v1/projects` | 创建 Project |
| `GET` | `/v1/projects` | 按 `tenantId` 列出 Project |
| `GET` | `/v1/projects/:projectId` | 读取 Project |
| `PATCH` | `/v1/projects/:projectId` | 更新 Project（含默认模板） |
| `POST` | `/v1/spaces` | 创建 Space |
| `GET` | `/v1/spaces` | 按 `tenantId` 列出 Space |
| `GET` | `/v1/spaces/:spaceId` | 读取 Space |
| `POST` | `/v1/spaces/:spaceId/revisions` | 发布 Space revision 并设为当前版本 |
| `GET` | `/v1/spaces/:spaceId/revisions` | 查看 revision 历史 |
| `POST` | `/v1/workspace-templates` | 创建并校验 WorkspaceTemplate |
| `GET` | `/v1/workspace-templates` | 按 `tenantId` 列出模板 |
| `GET` | `/v1/workspace-templates/:templateId` | 读取模板 |
| `POST` | `/v1/sessions` | 创建 Session |
| `GET` | `/v1/sessions` | 按 `tenantId` 列出 Session |
| `GET` | `/v1/sessions/:sessionId` | 读取 Session |
| `PATCH` | `/v1/sessions/:sessionId` | 更新标题或关闭 Session |
| `POST` | `/v1/runs` | 解析 WorkspacePlan 并创建待执行 Run |
| `GET` | `/v1/runs/:runId` | 读取 Run 与状态 |
| `GET` | `/v1/sessions/:sessionId/runs` | 列出 Session 的 Run |
| `POST` | `/v1/runs/:runId/execute` | 物化、执行、收集产物并结束 Run |
| `GET` | `/v1/runs/:runId/artifacts` | 列出 Run 的 ArtifactRecord |
| `GET` | `/v1/artifacts/:artifactId` | 读取 Artifact metadata/Manifest |
| `GET` | `/v1/artifacts/:artifactId/files?path=...` | 下载持久化产物内容 |
| `POST` | `/v1/workspace-plans:resolve` | 直接解析 WorkspacePlan（兼容 P0） |
| `GET` | `/v1/workspace-plans/:planId` | 读取已解析计划 |
| `GET` | `/v1/workspace-plans/:planId/explain` | 解释某个挂载路径 |

错误统一为：

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request body",
    "details": []
  }
}
```

`WORKSPACE_CONFLICT` 额外返回 `plan`，便于调用方定位未知来源、策略冲突或变量缺失。

## 6. 本地配置

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | API 监听地址 |
| `PORT` | `4310` | API 端口 |
| `AGENT_FABRIC_HOME` | `.agent-fabric` | 本地运行根目录 |
| `DATA_DIR` | `.agent-fabric/pgdata` | PGlite 数据库目录；`memory://` 为内存模式 |
| `RUNTIME_DIR` | `.agent-fabric/runs` | 临时运行空间根目录 |
| `ARTIFACT_DIR` | `.agent-fabric/artifacts` | 内容寻址 Artifact Store 根目录 |

启动：

```powershell
pnpm install
pnpm build
pnpm dev:api
```

## 7. 自动化验证

```powershell
pnpm boundaries
pnpm build
pnpm exec vitest run
pnpm check
```

重点测试：

- `packages/storage-postgres/test/repository.test.ts`：真实迁移、CRUD 与文件数据库重开。
- `packages/local-runtime/test/runtime.test.ts`：overlay/json_merge/append、路径安全、清理、Manifest 与内容持久化。
- `apps/api/test/e2e.test.ts`：通过 Fastify HTTP 注入完成员工/项目/空间/模板/会话/Run/执行/产物下载全链路。

## 8. 当前明确边界

本轮只完成 P1 的后端纵向闭环，以下仍在路线图中：

- SSE 事件流与断线重连（API-105）。
- CLI 与最小 Web 控制台（CLI-101、WEB-101）。
- 真正的进程沙箱、取消、超时和 harness 事件协议（RUN-102、RUN-104、RUN-105）。
- Pi/ACP Adapter PoC（RUN-106）。
- Employee 草稿库提升到 Project 库（ART-103）。
- 开发态 Token 鉴权与租户级强制隔离（API-106）。
- Docker Compose、OpenAPI/SDK 和 Adapter 一致性套件。
