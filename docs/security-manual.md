# 安全手册

> 文档编号：AF-SECURITY-MANUAL-001  
> 版本：v0.1  
> 日期：2026-12-18  
> 关联文档：[安全政策](../SECURITY.md) · [自动化手册](automation.md) · [智能体贡献政策](agent-contributions.md)

---

## 1. 安全目标

Agent Fabric 的安全目标是保护：

1. 租户数据、员工配置、项目空间与 Artifact 的机密性、完整性和可用性；
2. Harness 进程、沙箱、宿主节点和工具链的隔离边界；
3. 模型密钥、MCP 凭据、Git 凭据等 Secret；
4. 控制器、事件流、产出物和工作流供应链的可审计性；
5. 开源贡献流程不被恶意 PR、脚本注入或供应链攻击利用。

---

## 2. 威胁模型摘要

| 威胁 | 例子 | 主要控制 |
| --- | --- | --- |
| 路径逃逸 | `../`、符号链接、挂载目标穿越 | 目标路径校验、规范化、真实路径检查、沙箱 |
| 跨租户访问 | 读取其他租户的 Space/Artifact | tenant_id、RLS、namespace、对象存储前缀隔离 |
| Secret 泄漏 | Token 被写入文件、日志或事件 | Secret 引用、Broker 短时凭证、日志脱敏、push protection |
| 工具越权 | 未授权 MCP/HTTP/Shell 调用 | Tool Gateway、allow/deny、人工审批、默认拒绝 |
| Prompt Injection | 恶意文件诱导 Agent 读取密钥或调用危险工具 | 工具策略不依赖模型自觉、最小权限、上下文隔离 |
| 特权工作流注入 | PR 标题/正文/分支名进入 `run:` shell | 不直接插值、通过 JSON 文件传递、PR 代码不在特权上下文执行 |
| 供应链攻击 | 恶意依赖、Action 标签漂移、install script | lockfile、Dependabot、Dependency Review、Action SHA 固定 |
| 失控资源消耗 | 死循环、并发 Run、超大文件 | Lease TTL、CPU/内存/磁盘/Token 配额、超时与回收 |
| 产出物篡改 | Artifact 被替换或伪造血缘 | 内容寻址、Manifest 校验、签名/provenance（后续阶段） |

---

## 3. GitHub 仓库安全设置清单

以下设置在 2026-12-18 核对并应持续保持：

| 设置 | 目标值 | 说明 |
| --- | --- | --- |
| 仓库可见性 | Public | 开源协作 |
| Secret scanning | Enabled | 检测常见供应商密钥 |
| Secret scanning push protection | Enabled | 阻止推送密钥 |
| Secret scanning non-provider patterns | 平台支持时开启（当前公共仓库 API 返回 disabled） | 需 GitHub UI/套餐支持 |
| Secret scanning validity checks | 平台支持时开启（当前公共仓库 API 返回 disabled） | 需 GitHub UI/套餐支持 |
| Dependabot alerts | Enabled | 漏洞依赖提醒 |
| Dependabot security updates | Enabled | 自动安全更新 PR |
| Actions default workflow permissions | Read repository contents | 工作流必须显式申请写权限 |
| Allow GitHub Actions to create/approve PRs | Disabled | 防止工作流自行审批 |
| Dependency Review | PR 必跑 | moderate+ 风险默认失败 |
| CodeQL | push/PR/weekly | JavaScript/TypeScript 扫描 |
| Branch protection | 已配置：main 需要 `check`，禁止强推/删除，要求解决对话，管理员可应急绕过 | 防止绕过基础门禁 |`n| Actions policy | 已配置：仅 `labeler.yml` 与 `agent-contribution-check.yml` 可使用 `pull_request_target`，且仅允许该事件 | 避免全局放开高风险事件；两份 workflow 不执行 PR 代码 |
| Required human review | 智能体贡献必须人工复核 | 写入贡献政策和 PR 模板 |

> 设置变更应记录在 PR 或维护日志中。不要为了短期方便关闭 secret scanning push protection 或 Dependency Review。

---

## 4. 贡献者安全工作流

### 4.1 开始前

- 阅读 `SECURITY.md`、`docs/architecture-principles.md` 和本手册。
- 确认任务是否涉及：租户隔离、沙箱、工具权限、Secret、事件流、产出物、工作流或依赖。
- 安全相关改动先开 Issue 讨论边界；漏洞不要开公开 Issue，使用私有 advisory。

### 4.2 开发中

- 不在源码、测试夹具、文档、提交消息、PR 描述中写入真实密钥。
- 测试只用明显的假值，例如 `test-token-not-a-secret`。
- 不信任 PR 中的代码、路径、分支名、提交消息和 Markdown。
- 新增依赖时说明用途、维护情况、许可证和 install script。
- 新增工作流时使用最小权限、完整 SHA 固定的 Action、显式超时与并发组。
- 不在领域包引入基础设施 SDK；不绕过 `pnpm boundaries`。

### 4.3 提交前

```powershell
pnpm boundaries
pnpm lint
pnpm build
pnpm test
pnpm check
```

确认：

- [ ] `pnpm check` 全部通过。
- [ ] 没有真实 Secret、私有链接或内部提示词。
- [ ] 没有提交构建产物或本地环境文件。
- [ ] 公开契约变更附 ADR 与测试。
- [ ] 新增依赖已检查漏洞、许可证和 install script。
- [ ] 智能体参与已披露，并指定人类责任维护者。

---

## 5. Secret 处理规范

- Secret 只允许以引用形式出现在配置中（例如 `${secret:github/pat}`）。
- 真实值通过环境变量、GitHub Secrets 或 Secret Broker 注入。
- 工具调用使用短时凭证，不把长期密钥交给 Harness 实例。
- 日志、事件、产出物、错误信息必须做脱敏。
- 一旦发现密钥泄漏：
  1. 立即在供应商侧撤销/轮换；
  2. 不要在公开 Issue 中粘贴密钥；
  3. 通过私有安全 advisory 通知维护者；
  4. 清理 Git 历史并评估是否需要审计。

---

## 6. 依赖与 Action 安全

- lockfile 必须提交并由 CI 使用 `pnpm install --frozen-lockfile` 验证。
- 新增/升级依赖必须有明确理由，避免为一个小功能引入大型依赖树。
- 关注 install script；非必要不运行第三方安装脚本。
- 第三方 GitHub Actions 必须固定到完整 commit SHA。
- Dependabot 更新 SHA 时仍需人工确认发布来源与变更内容。
- 依赖漏洞由 Dependabot、Dependency Review、CodeQL 和人工审查共同覆盖。

---

## 7. 工作流安全规范

1. 所有 workflow 显式声明 `permissions`，默认只读。
2. 所有 Action 使用完整 commit SHA。
3. 所有 workspace 使用 `persist-credentials: false`，除非有明确需求。
4. 对不可信 PR 使用 `pull_request` 时，不申请写权限。
5. 如必须使用 `pull_request_target`：
   - 只 checkout base 分支或 base SHA；
   - 不执行 PR 代码；
   - 不把 PR 内容直接拼入 shell；
   - 通过 `github-script` 的 API 对象访问元数据。
6. Action Check 的检测脚本只读本地 JSON 输入，不执行输入字符串。
7. CI 中的检测失败必须阻断合并或至少让维护者可见；不得静默忽略。

---

## 8. 漏洞报告与响应

### 8.1 报告渠道

使用 GitHub 私有漏洞报告：

https://github.com/zuoanCo/agent-fabric/security/advisories/new

不要在公开 Issue、Discussion、PR 评论或社交媒体中披露未修复漏洞。

### 8.2 响应目标

| 阶段 | 目标 |
| --- | --- |
| 确认收到 | 3 个工作日内 |
| 初步分诊 | 7 个工作日内 |
| 修复/缓解计划 | 根据严重程度与可利用性确定 |
| 公开披露 | 修复发布后协调披露，尊重报告者意愿 |

这是开源项目的最佳努力目标，不构成商业 SLA。

### 8.3 报告内容

- 受影响组件与版本/commit；
- 复现步骤或 PoC（不要在公开渠道发）；
- 影响范围与攻击前提；
- 建议修复/缓解方式；
- 是否已通知其他相关方。

### 8.4 安全港

我们欢迎善意研究。只要不访问他人数据、不破坏生产服务、不进行勒索/勒索式披露，并给维护者合理修复时间，我们将把研究视为善意安全研究，不主动追究。

---

## 9. 事件响应流程

```text
发现/报告
  -> 私有 advisory 或维护者私密渠道
  -> 分诊与严重度评估
  -> 隔离（禁用受影响工作流/端点/密钥）
  -> 轮换 Secret、修复、补测试
  -> 发布安全更新/advisory
  -> 复盘与更新手册/自动化规则
```

事件记录至少包含：时间线、影响、根因、修复、验证、后续行动项。

---

## 10. 安全 review 清单

审查者看到以下变更时必须提高审查级别：

- `.github/workflows/**`、`scripts/**`、`SECURITY.md`；
- `packages/protocol` 的权限/身份/租户字段；
- Harness Adapter 的进程启动、环境变量、网络、文件访问；
- Tool Gateway、Secret Broker、Policy Engine；
- 任一 `pull_request_target` 或 `workflow_run` 工作流；
- lockfile 中大范围新增/替换依赖；
- 任何读取环境变量、写文件、执行命令的脚本。

审查问题：

1. 这个改动扩大了谁的权限？
2. 输入是否可信？不可信输入能否进入 shell、模板、表达式或文件路径？
3. 是否能在不接触真实 Secret 的情况下测试？
4. 失败时是否默认拒绝（fail closed）？
5. 是否有可审计记录？
6. 是否遵循依赖方向，没有把基础设施逻辑放进领域包？
