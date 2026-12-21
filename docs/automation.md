# 自动化与维护手册

> 文档编号：AF-AUTOMATION-001  
> 版本：v0.1  
> 日期：2026-12-18  
> 关联文档：[贡献指南](../CONTRIBUTING.md) · [安全手册](security-manual.md) · [智能体贡献政策](agent-contributions.md)

---

## 1. 自动化目标

仓库自动化遵循三个原则：

1. **所见即所得**：每条规则都能在仓库文件中找到，不依赖不可见的人工约定。
2. **最小权限**：每个工作流只申请完成自身职责所需的权限。
3. **不可信输入不执行**：PR 代码、PR 描述、提交消息都视为不可信输入；特权工作流不执行 PR 代码。

---

## 2. 自动化清单

| 自动化 | 文件 | 触发 | 权限 | 产物/行为 |
| --- | --- | --- | --- | --- |
| CI | `.github/workflows/ci.yml` | push main、PR | `contents: read` | `pnpm check`：边界、lint、build、Vitest、脚本测试 |
| CodeQL | `.github/workflows/codeql.yml` | push main、PR、每周、手工 | `contents: read`、`actions: read`、`security-events: write` | JavaScript/TypeScript 代码扫描与 SARIF 上传 |
| Dependency Review | `.github/workflows/dependency-review.yml` | PR | `contents: read`、`pull-requests: write` | 拦截中等及以上风险依赖变更，失败时在 PR 评论摘要 |
| Dependabot | `.github/dependabot.yml` | 每周一 | GitHub 托管 | npm 与 GitHub Actions 依赖更新 PR |
| PR Labeler | `.github/workflows/labeler.yml` | PR 打开/同步/重开/编辑 | `contents: read`、`pull-requests: write` | 按修改路径打 `area:*`、`dependencies`、`security` 标签 |
| Agent Check | `.github/workflows/agent-contribution-check.yml` | PR 打开/同步/重开/编辑 | `contents: read`、`issues: write`、`pull-requests: write` | 识别智能体/自动化贡献，打 `agent-authored` 或 `automation` 标签并提示人工复核 |

---

## 3. 工作流安全规则

### 3.1 必须遵守

- 所有第三方 Actions 使用完整 commit SHA 固定，并保留版本注释。
- 每个 workflow 显式声明 `permissions`，默认最小化。
- 设置 `timeout-minutes`，防止异常流程长期占用 runner。
- 同一 PR 的工作流使用 `concurrency`，避免重复运行。
- `actions/checkout` 设置 `persist-credentials: false`，除非确有需要。
- 使用 `pull_request_target` 的工作流：
  - 只读 PR 元数据与提交列表；
  - 只 checkout base 分支/base SHA；
  - **禁止** checkout PR head；
  - **禁止**执行 PR 中的脚本、构建命令或测试命令；
  - 禁止把 PR 标题、正文、分支名直接插入 `run:` shell 脚本，必须通过 JSON 文件或 `github-script` 参数传递。
- 不把长期密钥放进仓库、PR 描述、构建日志或测试夹具。

### 3.2 仓库 Actions policy 边界

由于 GitHub 默认在公开仓库阻止 `pull_request_target`，本仓库使用 Actions policy 做了**路径级最小授权**：

- 仅 `.github/workflows/labeler.yml` 和 `.github/workflows/agent-contribution-check.yml` 允许 `pull_request_target`；
- 这两个 workflow 仅允许 `pull_request_target` 事件；
- 两个 workflow 均不检出 PR head，不执行 PR 代码，不读取仓库 Secrets；
- `labeler.yml` 只使用官方 `actions/labeler` 读取 base 配置与 PR 文件列表；
- `agent-contribution-check.yml` 只读取 PR 元数据与提交列表，在 base SHA 上运行检测脚本。

如果未来新增需要 `pull_request_target` 的 workflow，必须更新 policy 的 `workflow_path` 白名单，并在 PR 中完成安全评审，禁止直接放开全局事件。

### 3.3 当前 Agent Check 的安全边界

`agent-contribution-check.yml` 使用 `pull_request_target` 以在 fork PR 上获得写入标签和评论的权限，但执行路径被限制为：

```text
checkout base SHA
  -> actions/github-script 读取 PR 元数据与提交列表
  -> 写入 RUNNER_TEMP/agent-input.json
  -> 运行 base 分支中的 scripts/detect-agent.mjs
  -> 写入 RUNNER_TEMP/agent-result.json
  -> actions/github-script 添加标签/评论
```

PR 代码不会被检出，也不会被构建或运行。检测脚本只做字符串/元数据判断，不访问网络，不执行输入内容。

---

## 4. 智能体贡献检测流程

### 4.1 流程图

```text
PR opened / edited / synchronize
  -> 收集 actor、PR 正文、分支名、提交消息
  -> scripts/detect-agent.mjs
       ├─ 检测显式披露：checkbox、Agent/tool 字段、AI-Assisted、Generated-by
       ├─ 检测提交 trailer：Co-authored-by/Generated-by/Assisted-by
       ├─ 检测分支前缀：codex/、claude/、copilot/、cursor/、devin/ 等
       └─ 检测机器人账号
  -> 分类
       ├─ agent      -> 标签 agent-authored + 一次性复核评论
       ├─ automation -> 标签 automation（例如 Dependabot）
       └─ human      -> 不额外操作
```

### 4.2 本地运行

```powershell
node scripts/detect-agent.mjs --input examples/agent-contribution-input.json
pnpm test:scripts
```

或：

```powershell
pnpm test
```

`pnpm test` 会同时运行 Vitest 与 `node --test scripts/detect-agent.test.mjs`。

### 4.3 标签

| 标签 | 含义 | 处理 |
| --- | --- | --- |
| `agent-authored` | 检测到 AI/智能体参与 | 必须有可负责的人类维护者复核；不得自动合并 |
| `automation` | 已知自动化账号（Dependabot/Renovate 等） | 仍需正常 CI 与维护者审批 |
| `area:*` | 受影响模块 | 辅助 review 路由 |
| `security` | 涉及安全策略、密钥、工作流或隔离边界 | 需要额外安全审查 |

检测是**辅助信号**，不是身份认证。误报与漏报都可能存在，最终责任始终在人类维护者。完整政策见 [智能体贡献政策](agent-contributions.md)。

---

## 5. 依赖自动化

`Dependabot` 管理：

- npm 依赖：每周一更新，minor/patch 合并为一个分组 PR；
- GitHub Actions：每周一更新，按 SHA 固定并自动更新版本注释。

处理 Dependabot PR：

1. 查看 `Dependency Review` 结果。
2. 检查 lockfile 变更是否只包含预期依赖。
3. 检查新增/变更依赖是否有 install script。
4. 等待 `check`、`CodeQL`、`Dependency Review` 全绿。
5. 由维护者合并；不启用自动合并。

---

## 6. 新增自动化流程清单

- [ ] 在 `.github/workflows/` 新建文件并写清 `name`、`on`、`permissions`、`concurrency`、`timeout-minutes`。
- [ ] 所有 Action 使用完整 SHA，并附 `# vX` 注释。
- [ ] 使用 `pull_request_target` 时填写安全说明，确认不执行 PR 代码。
- [ ] 在 `docs/automation.md` 的清单中登记。
- [ ] 补充故障排查方法。
- [ ] 在 PR 中说明权限、失败影响和回滚方式。

---

## 7. 故障排查

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| PR Labeler 未打标签 | 标签不存在或 `labeler.yml` 路径不匹配 | 创建标签；检查 `.github/labeler.yml` glob |
| Agent Check 没评论 | PR 被识别为 human，或评论 marker 已存在 | 查看 job 日志中的 `classification`；确认 PR 模板披露字段 |`n| `pull_request_target` 启动即 `startup_failure`、0 jobs | 公开仓库默认阻止该事件，或 Actions policy 未包含对应 workflow 路径 | 检查 `repo/actions/policies` 白名单；不要为临时修复放开全局 policy |
| CodeQL 没有结果 | 语言配置或 `build-mode` 不匹配 | 检查 `codeql.yml` 的 `language` 与 `build-mode: none` |
| Dependency Review 失败 | 新依赖有 moderate+ 漏洞 | 升级、替换依赖，或在有依据时由维护者评审 |
| Dependabot PR 卡住 | 依赖更新需要人工解决冲突 | 本地 `pnpm install` 更新 lockfile 后提交到分支 |
