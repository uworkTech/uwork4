# uwork4 · 使用指南

[返回首页](../README.zh-CN.md) · [English](GUIDE.md)

## 一键启动

解压后，Mac 双击 **start.command**，Linux 在目录里运行 `./start.command`。打开 http://127.0.0.1:18175/ 。首次启动不需要填写配置、选择组件或连接模型。工作区默认保存在 `~/.uwork4`，升级时先停止原服务，再从新目录启动。备份时停服复制整个工作区。

启动器检测本机正在运行的 Docker Compose 并自动启动一个工作台容器。否则使用本机 Bun。缺少 Bun 时会下载并校验 1.4.5 到用户缓存，支持 macOS、常规 Linux 的 x64 和 ARM64，需要 curl、tar 和 openssl。首次下载需要网络。原生进程保留终端，按 Ctrl+C 停止。容器在后台运行，在原目录使用 `docker compose --project-directory . -f src/bootstrap/compose.local.yaml down` 停止。

端口可用 PORT 设置，工作区可用 UWORK_DATA 指向绝对路径。仅限可信单用户设备。容器使用只读程序目录和可写 /data。知识库可以放在工作区 notes 子目录并在容器内配置 /data/notes。宿主机目录需要另行只读挂载。外部执行器和 Git 命令可从宿主机运行，共用同一工作区。需要手动调试时可用 `bun local.ts`。

1. 选择“新建项目”，输入编号、名称、仓库路径和版本。仓库路径只用作元数据。
2. 选择项目，提交需求，填写验收标准并保存为“已排期”。更新项目设计时已有需求保留原设计版本。
3. 在完整对话中追加说明和图片。圈选只记录页面、滚动位置和矩形，附图由用户主动选择。
4. 交付后手动保存为“待验收”，再填写验收依据并保存为“已验收”。前置工单尚未验收时，后续工单不能直接验收。
5. 在架构页维护组件、关系与主图分区，保存版本。部署图和架构图共用项目数据。

默认手工交接，可选命令行派发。网页不会执行命令，交付后由你手动验收。下文的命令均在安装目录运行。项目源码按 MIT 许可证发布，Bun 和 Git 单独安装。

## 知识库与站点设置

工作台默认只使用本地数据库。可在工作区（默认 `~/.uwork4`）创建 `workbench.json`，所有字段均可省略。修改后重启工作台。

```json
{
  "knowledgeDir": "/absolute/path/to/project-notes",
  "vaultName": "MyProject",
  "dispatchFile": "/absolute/path/to/dispatch.json"
}
```

- knowledgeDir 指向可信的项目笔记目录。启用后，本机可访问工作台的程序能列出并读取该目录的 Markdown。建议仅授权项目专用目录。目录名、笔记正文和执行器配置均不会自动写入任务。任务设计会带上项目登记的相对路径。
- 在“知识库”中按路径筛选文件，点击查看原文。项目设计填写相对路径（例如 `design/overview.md`）后，可直接从项目跳转。隐藏目录、隐藏文件、符号链接不展示。列表最多 2500 篇，扫描 12 层、10000 个条目，单篇预览上限 1 MiB。笔记保留原始 Markdown 文本，编辑与同步由外部工具负责。
- vaultName 是可选的 Obsidian 仓库名，配置后在预览中显示应用跳转。dispatchFile 只指定命令行读取的配置路径，未指定时沿用工作区的 dispatch.json。路径均填绝对路径。

外部组件和许可见 [DEPENDENCIES.md](DEPENDENCIES.md)。

## Agent 管理

1. 在 Agent 管理创建定义。填写编号、角色职责、系统提示词和执行器别名，可指定模型。定义随任务导出，请勿填写凭据。保存后生成 v1。后续修改追加版本，点击历史版本可比较差异，并将旧定义恢复为新版本。
2. Skill 与 MCP 代码保存在独立 Git 仓库。填写目录名和 40 位提交号。例如填入 Skill `review` 和 MCP `search`，对应提交需要包含普通文件 `skills/review/SKILL.md` 和目录 `mcp/search`。项目设计也指定工具提交时，两者须一致。
3. 在需求中选择 Agent 版本，保存进展后再导出或派发。已有工单保持原绑定，交付后锁定。未绑定的工单沿用原协议。
4. 命令行只从该项目的 `executors` 中查找同名配置。下列字段放在 dispatch.json 的项目内，与 provider 和 repo 同级。别名缺失时停止派发。`executor` 仅用于未指定 Agent 的工单。指定工具提交时需要设置 toolsDir，plan 和 run 从 Git 对象核对引用，无需切换工作树。

```json
{
  "toolsDir": "/absolute/path/to/tools",
  "executors": {
    "review": {
      "command": "/absolute/path/to/bun",
      "args": ["/absolute/path/to/uwork4/examples/review-head.mjs", "42"],
      "cwd": "/absolute/path/to/app"
    }
  }
}
```

绑定后任务新增 `agent` 对象，包含完整定义、版本和内容指纹。手工回执和命令行结果均需增加 `agentDigest` 字段，值取任务的 `agent.digest`。仍需返回任务 ref 和执行器自报的 agent、agentVersion。工作台分别记录工单指定的版本和执行器回报。指纹用于核对交接内容，实际使用的模型、提示词和工具由执行器负责加载并提供运行证据。示例程序只关联已有提交。

## 外部工具交接

保存“已排期”或“开发中”及验收说明后，展开工单可导出 JSON。文件含需求正文、验收标准和项目设计，发送给外部工具前请检查内容。交付后导入下列格式的 JSON。将 ref 替换成导出文件中的完整值。测试链接、Agent 和用量字段均为示例。

```json
{
  "schema": "uwork4.receipt.v1",
  "ref": "<ref>",
  "agent": "example",
  "agentVersion": "v1",
  "summary": "完成第一版，测试已通过",
  "delivery": "https://example.org/team/demo/pull/42",
  "tokens": 450,
  "wallMs": 6000,
  "toolCalls": 3,
  "session": "local-session-id"
}
```

导入后进入待验收，需人工核验。允许没有账号、查询参数或片段的 HTTPS 交付链接。用量与会话为可选字段，未报告按未知处理。会话只留摘要指纹。回执不触发网络访问、合并或部署。

## 命令行派发

默认使用手动交接。未指定 dispatchFile 时配置文件位于本机工作区 `~/.uwork4/dispatch.json`。设置过 UWORK_DATA 时，请让服务和命令行使用同一个目录。网页只显示操作说明，无法写入执行器配置。

### 用已有 PR 试跑

准备一个名为 team/app 的示例项目，项目编号为 demo。将本地 Git 仓库切到对应请求的源提交。在工作区创建下面的配置，换成你的仓库、站点、绝对路径和请求编号。示例用 Bun 运行发行包里的 examples/review-head.mjs，读取工作目录的 HEAD。它不会改动代码，也不会调用模型。

```json
{
  "demo": {
    "repo": "team/app",
    "provider": "github",
    "origin": "https://github.com",
    "executor": {
      "command": "/absolute/path/to/bun",
      "args": ["/absolute/path/to/uwork4/examples/review-head.mjs", "42"],
      "cwd": "/absolute/path/to/app",
      "timeoutMs": 300000
    }
  }
}
```

| provider | 网页根地址示例 | 核对的 Git 引用 |
| --- | --- | --- |
| github | https://github.com | refs/pull/42/head |
| gitea | https://code.example.org/git | refs/pull/42/head |
| gitlab | https://gitlab.com | refs/merge-requests/42/head |
| onedev | https://code.example.org | refs/pulls/42/head |

origin 使用站点根地址，末尾省略斜杠。Git 默认用同站点 HTTPS，也可在项目配置加入 `"remote": "ssh://git@code.example.org:6611/team/app"`。只有 OneDev 可显式使用 HTTP 网页地址，此时请配置 SSH 或 HTTPS 的 remote。Git 由本机管理身份，不要把密钥放进配置文件。

保存需求排期及验收标准，展开工单的“命令行派发”，复制带工单编号及版本的命令。在工作台安装目录执行。以下命令使用示例编号。

```sh
bun dispatch.ts plan fb_123 1
bun dispatch.ts run fb_123 1
```

plan 输出项目、版本和任务指纹。run 启动一次已绑定程序并核对远端提交。刷新工作台查看结果。只有编号所指的远端提交与执行器返回的完整提交号一致，且工单版本和前置条件仍有效，才会登记到待验收。回读时间只代表本次核对。合并前请再确认最新提交、目标分支、CI 和审阅结果。

### Gitea 开发扩展

在工作区的 workbench.json 中添加 `"gitea": {"origin":"https://code.example.org/git","sshPort":2222,"repositories":["team/app"]}`。网页部署在域名根目录时去掉 /git，使用 HTTPS 克隆时省略 sshPort。仓库列表在「项目接入」页提供克隆地址和 PR 入口，不自动创建项目或分配执行器。

运行 `uwork4 gitea --repo team/app` 读取 HEAD。加 `--pr 42` 读取 PR 源提交，加 `--head <完整提交号>` 校验预期值。不传参数可查看目录。使用 Git 凭据管理或已验证的 SSH 主机密钥，不在配置中存放令牌。

实际派发需在 dispatch.json 中设置 `"provider":"gitea"`、相同的 origin 和 repo；使用独立 SSH 端口时同时配置 `"remote":"ssh://git@code.example.org:2222/team/app.git"`。网页子路径不属于 SSH 仓库路径。只核对 PR 当前提交，不推断审批、CI 或合并状态。

### 可选的 OneDev 审阅与构建核对

默认只通过 Git 核对源提交。需要额外检查时，在 dispatch.json 的项目项中设置 `"provider": "onedev"`，并在与 repo 同级的位置添加：

```json
"oneDevCheck": {
  "projectId": 101,
  "branch": "main",
  "ci": "verify",
  "credentialsFile": "/secure/location/reviewer.json"
}
```

使用 HTTPS 根地址（本机试验可用 HTTP 的 127.0.0.1）。凭据文件放在工作区外，限制为仅当前用户可读，内容为包含 name 和 password 的 JSON 对象，使用只读账号。工作台不会代替审阅人批准。此核对只发 GET，不创建或合并 PR。

只接受指定仓库内目标分支一致的 PR。审阅未完成、提交变化或 CI 未通过时不登记交付，处理后可用 resume 重新核对。开放 PR 需要对应预合并提交的成功构建，已合并 PR 需要最终合并提交的主线构建。请使用 OneDev 的预合并构建与分支构建触发器。回执记录当时的请求状态、构建号、构建提交和批准人数。批准人数为零不代表有人审批。历史列表核对最多检查最近 2000 条，超限停止。

### 自定义执行器与恢复

选择可信程序，并自行配置隔离工作目录和必要的访问权限。程序以本机当前用户运行，工作目录不构成沙箱。输入为一行 UTF-8 的 uwork4.task.v1 JSON，与手动导出的任务相同。标准输出为一个 JSON 对象，最多 32 KiB，日志请写到标准错误。执行器需返回原任务 ref、Agent 名称和版本、摘要、请求编号及 40 位小写源提交号。tokens、wallMs、toolCalls、session 为可选字段。任务及回执摘要可能含私有数据，请按需脱敏。

```json
{
  "schema": "uwork4.result.v1",
  "ref": "<任务 ref>",
  "agent": "example",
  "agentVersion": "v1",
  "summary": "已提交评审",
  "number": 42,
  "head": "<源分支完整提交号>"
}
```

远端暂时不可用时，执行 `bun dispatch.ts resume fb_123 1`。该命令读取已保存的回执，仅重试核对与入账。每个任务版本在调用程序前登记一次，程序超时或退出结果未知时，先确认外部运行，再选择手动交接或更新工单版本。更改配置后旧回执不能直接恢复。

## 可选 LoopForge 编排（实验性）

有现成工作流时，可以把 dispatch.json 中项目的 executor 或 executors 中的一个别名配置为下列对象。默认的命令行程序模式仍可使用。远程站点要求 HTTPS，开发环境允许 127.0.0.1 的 HTTP 地址。credentialsFile 指向工作区外仅当前用户可读的 JSON 文件，内容为服务的登录请求体。

```json
{
  "type": "loopforge",
  "origin": "https://workflow.example.org",
  "credentialsFile": "/absolute/path/to/credentials.json",
  "projectId": "demo",
  "workflowId": "project-review",
  "sandboxProfileId": "isolated",
  "nodeId": "verify"
}
```

- 先在独立环境验证。适配器使用 /api/auth/password、/api/workflows、/api/runs 和运行产物接口。工作流需接受字符串化的任务 JSON，并在指定成功节点最后一轮输出唯一、有效的 delivery 产物，内容为上述 uwork4.result.v1 JSON。大小上限 32 KiB。不会创建工作流或批准操作。
- plan 只检查本地设置。run 登录服务、核对项目和沙箱，提交任务并保存运行编号。返回 pending 时，用原版本执行 resume 查询进度。网络失败后先核实远端任务。尚未保存编号的派发不会自动重试。
- 如果提交时响应丢失，先在 LoopForge 核对原任务。仅在本地提示“派发结果未知”时使用 `bun dispatch.ts resume fb_123 1 run-123` 指定原运行。只查询，不重新派发。工作流、项目、沙箱、完整输入或配置不匹配均拒绝关联。已登记的运行不能替换。
- 交付产物必须有 LoopForge 记录的字节数和 SHA-256。只读取成功节点最后一轮的唯一有效回执。工作流的 Token、用时、工具调用、会话指纹、角色明细、返工和已报告费用取自运行记录。核对来源、任务、产物和 Git 提交后进入待验收。默认测试使用本机模拟服务。

## 运行观测

选择项目或 Agent 版本，对比已收到的交付次数、当前已验收次数、会话指纹数和已报告用量。未提供的用量显示为未知，累计值同时展示覆盖次数。筛选后可导出 uwork4.observations.v1 JSON。导出省略工单正文、交付摘要、原始会话 ID 和提示词。仍包含项目、Agent、交付编号等信息，请按内部数据处理。没有回执的任务不参与统计，因此这些数字不能用于计算全部派发的成功率。

## 可选站点 API

个人使用不需要设置以下选项。运维人员可用同一份源码和相同启动命令运行私有工单 API。预先安装 Bun，配置环境后运行 `./start.command` 或 `bun local.ts`。此时不会打开浏览器、自动下载运行时或启动本机 Compose。登录页面、用户会话、执行器和发布代理由站点提供，不包含在源码包里。

- 显式设置 UWORK_MODE=site、STATE_DIRECTORY（独立绝对路径）、INBOX_BIND（服务监听 IPv4）、PORT（默认 18174）、INBOX_STORE（sqlite 或 mysql）、UWORK_SITE_FILE（受保护的绝对路径，格式见 [示例](../examples/site.json)）。使用服务管理器注入 INBOX_TOKEN（32 字节随机值编码为 64 位小写十六进制）。
- 同时校验 Bearer 令牌和实际对端地址。worker 与 publisher 应为不同的受信任来源；前者执行任务，后者转发通过用户认证的请求和发布操作。不要信任浏览器发来的转发地址。部署在受保护的网络，限制来源并配置加密传输，不对公网开放。不要在浏览器保存该令牌。
- sqlite 使用 projects.sqlite，mysql 需要独立的已初始化数据库。两者都在站点目录保存 agents.sqlite，单独备份。不要复用个人工作区。MySQL 不可用时不会降级写入 SQLite。
- 使用 mysql 时，在系统 Python 3 安装 PyMySQL 1.1.2，设置 CREDENTIALS_DIRECTORY 指向受保护的绝对目录。其 mysql.json 包含 host、port（默认 3306）、user、password、database 和 ca（CA 证书路径）。要求数据库启用 TLS 并校验服务器名称。将 `{"mode":"check"}` 传给 `python3 -I src/storage/mysql_store.py` 的标准输入可检查已初始化库。
- 新建 MySQL 站点时，先用站点 sqlite 初始化，在停止服务、备份后，将 `{"mode":"migrate","folder":"<含 projects.sqlite 的绝对路径>"}` 传给同一工具。目标必须是专用空库。校验后在新的站点目录恢复 agents.sqlite，保留原目录用于回退。迁移模式需要建表权限，日常服务账号不需要。

## 运行测试

运行 `bun run test` 验证持久化、附件、项目版本和访问控制。
