# 智能体贡献政策与检测流程

> 文档编号：AF-AGENT-001  
> 版本：v0.1  
> 日期：2026-12-18  
> 状态：生效  
> 关联文档：[自动化手册](automation.md) · [安全手册](security-manual.md) · [贡献指南](../CONTRIBUTING.md)

---

## 1. 基本立场

Agent Fabric 欢迎使用 AI/智能体辅助开发，包括 Codex、Claude、GitHub Copilot、Cursor、Devin、Aider、OpenHands 等工具。

但：

> **智能体可以参与编写，不能成为责任主体。每一个被合并的改动，都必须有一位理解全部内容并愿意负责的人类维护者。**

---

## 2. 必须披露

在 PR 描述中使用仓库 PR 模板的 “Agent disclosure” 区域：

```markdown
<!-- agent-disclosure:start -->
- [ ] This PR is human-authored only
- [x] This PR includes AI/agent assistance

Agent/tool: Codex
Human accountable maintainer: @maintainer
<!-- agent-disclosure:end -->
```

需要披露的情况包括：

- 使用 AI/智能体生成或修改代码、测试、文档、配置；
- 使用智能体生成提交信息、PR 描述或审查意见；
- 使用自动修复机器人、代码迁移代理或自主编码任务；
- 使用 AI Agent 在 CI 之外自动提交分支。

不需要披露的情况：

- 仅使用拼写检查、普通代码格式化、普通 IDE 补全；
- 仅在讨论中提及 AI/智能体，但未用于产出改动。

---

## 3. 人类责任

对标记为智能体参与的 PR，人类维护者必须：

- [ ] 能解释这次改动的动机、边界、关键实现与回滚方式；
- [ ] 逐行审查 diff，而不是只看摘要或测试结果；
- [ ] 确认没有引入真实密钥、私有提示词、内部 URL 或不可信工具输出；
- [ ] 运行 `pnpm check`，并在必要时增加手工验证；
- [ ] 确认测试不是只验证智能体自己的实现假设；
- [ ] 确认没有绕过架构边界、权限策略或安全控制；
- [ ] 在 PR 描述中保留可追责的人类维护者；
- [ ] 对合并后的行为负责。

禁止：

- 仅因“测试通过”或“模型说已完成”就合并；
- 让智能体自动合并、自动批准或绕过人工复核；
- 在特权工作流中执行 PR 中的未审查脚本；
- 把密钥、令牌、私有数据或内部提示词作为智能体输入提交到仓库；
- 用智能体批量生成低质量 Issue/PR 干扰维护者。

---

## 4. 检测流程

检测实现：

- 脚本：`scripts/detect-agent.mjs`
- 测试：`scripts/detect-agent.test.mjs`
- 工作流：`.github/workflows/agent-contribution-check.yml`
- 示例输入：`examples/agent-contribution-input.json`

### 4.1 检测信号

| 信号 | 示例 | 分类 |
| --- | --- | --- |
| PR 披露选项 | `- [x] This PR includes AI/agent assistance` | agent |
| Agent 字段 | `Agent/tool: Codex` | agent |
| AI-Assisted 字段 | `AI-Assisted: yes` | agent |
| Generated-by 字段 | `Generated-by: internal coding agent` | agent |
| 生成描述 | `Generated with Claude Code` | agent |
| 提交 trailer | `Co-authored-by: GitHub Copilot`、`Generated-by:` | agent |
| 提交作者名 | `Claude`、`Codex`、`Copilot` 等已知名称 | agent |
| 分支前缀 | `codex/`、`claude/`、`copilot/`、`cursor/`、`devin/`、`aider/`、`openhands/`、`swe-agent/` | agent |
| 已知自动化账号 | `dependabot[bot]`、`renovate[bot]`、`github-actions[bot]` | automation |
| 其他 bot 账号 | `something[bot]` 且无 agent 信号 | automation |

### 4.2 工作流行为

```text
1. 读取 PR 元数据、正文、分支名、提交列表（不检出 PR 代码）
2. 在 base 分支上运行 scripts/detect-agent.mjs
3. 输出 classification: agent / automation / human
4. agent:
     - 添加 agent-authored 标签
     - 评论一次复核清单（带 marker，避免重复评论）
     - 显示披露状态（declared / not declared）
5. automation:
     - 添加 automation 标签
6. human:
     - 不额外操作
```

### 4.3 限制

- 这是**启发式检测**，不能证明或否定智能体参与。
- 检测只读取元数据，不分析代码语义。
- 维护者仍可按实际情况手动添加或移除标签。
- 如果分支名或提交作者误命中，维护者可以移除标签并在 PR 中说明。
- 如果智能体隐藏了参与痕迹，人类 review 仍是最后一道防线。

---

## 5. 本地运行与调试

```powershell
node scripts/detect-agent.mjs --input examples/agent-contribution-input.json
pnpm test:scripts
```

输出 JSON 示例：

```json
{
  "classification": "agent",
  "isAgent": true,
  "requiresHumanReview": true,
  "disclosed": true,
  "reasons": [
    {
      "code": "DISCLOSURE_CHECKBOX",
      "source": "pull_request_body",
      "detail": "AI/agent assistance disclosure checkbox is checked"
    }
  ],
  "summary": "Agent involvement detected (DISCLOSURE_CHECKBOX, AGENT_FIELD, AGENT_COMMIT_FOOTER)"
}
```

---

## 6. 对智能体开发者的操作要求

- 开始前阅读 `docs/architecture-principles.md`、`docs/product.md`、`docs/tasks.md`。
- 一次只处理一个明确任务或 Issue，避免无关重构。
- 不修改与任务无关的文件，不覆盖用户未提交的改动。
- 不自行扩大权限、不绕过策略、不在领域包引入基础设施依赖。
- 提交前必须运行 `pnpm check` 并报告失败项。
- 在 PR 中诚实填写 Agent disclosure。
- 如果改动涉及安全边界、公开契约、依赖方向或部署，先写 ADR/Issue 说明。
