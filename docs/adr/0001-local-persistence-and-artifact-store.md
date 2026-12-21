# ADR-0001：本地持久化采用 PGlite + Drizzle，产物采用内容寻址存储

- 状态：Accepted
- 日期：2026-12-21
- 范围：P1 本地端到端 MVP

## 背景

P1 需要在没有 Docker、外部 PostgreSQL 和对象存储的开发机上，也能反复验证：

- 控制面实体与 Run 状态的持久化；
- SQL migration 的可重复生成和应用；
- `/out` 到 Artifact Manifest、持久化内容、下载接口的完整链路。

同时，领域层不能被某个数据库驱动、ORM 或存储后端绑死。

## 决策

1. **领域层只依赖仓储端口。** `@agent-fabric/control-plane` 定义 `ControlPlaneRepository`、`ArtifactCollectorPort` 等端口，不导入 Drizzle、PGlite、Fastify 或文件系统。
2. **P1 默认使用 PGlite + Drizzle。** `@agent-fabric/storage-postgres` 作为 `ControlPlaneRepository` 适配器，负责 schema、migration、时间戳规范化和行到领域对象的映射。测试使用 `memory://`，本地服务可使用文件目录。
3. **迁移是唯一 schema 来源。** `packages/storage-postgres/drizzle/` 中的 SQL migration 随代码提交，`pnpm db:generate` 可重复生成。
4. **Artifact Store 使用内容寻址。** Collector 计算 SHA-256，`LocalArtifactStore` 将字节写入 `sha256/<prefix>/<digest>`；`ArtifactRecord.files` 只保存不透明 `storageKey` 和元数据。
5. **展示层通过端口读取内容。** API 只调用 `ArtifactStoragePort.read(storageKey)`，不拼装或理解底层目录。

## 后果

### 正面

- 本地零外部依赖即可跑通 migration、仓储和 E2E 测试。
- 未来切换真实 PostgreSQL 时，只需在适配器层替换 driver/连接配置，领域用例和 HTTP 路由保持不变。
- 未来切换 S3/对象存储时，只需实现 `ArtifactStoragePort`；Run 和 Artifact 的领域模型不需要改动。
- 临时工作空间清理后，产物字节仍可下载，符合“Artifact Store 是事实来源”的不变量。

### 代价与约束

- PGlite 不是生产数据库集群；P1 仅用于本地和 CI。
- 当前 Artifact Store 是单机文件系统实现，不提供跨节点共享、对象生命周期或服务端加密。
- `storageKey` 仍是本地格式，但该格式只由存储适配器解释；切换到对象存储时可以改变 key 生成策略。
