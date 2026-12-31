# uwork4 Bootstrap · 1.3

Source: [uwork4 1.3.0](https://github.com/uworkTech/uwork4/releases/tag/v1.3.0). If not installed, verify the release archive against its SHA-256 file and extract it to a **new** directory outside the target project. Review the launcher before installation. Never replace an existing checkout.

**给编程助手的一句话：** 请按 uwork4 的 docs/setup.md 将当前 Git 项目接入本机工作台。先预览，登记后回读第一张工单。不要上传代码、启动模型或代我验收。

**Agent prompt:** Follow the uwork4 setup guide to register this checkout locally, preview its draft and verify the first exported order. Do not execute a model or accept the order.

For Docker hosting / Docker 自托管，请改用 [Hosting](https://github.com/uworkTech/uwork4/blob/v1.3.0/docs/HOSTING.md). The following commands are for the local SQLite workspace only.

## 1. Install / 安装

Use a trusted checkout of uworkTech/uwork4 (1.1 or later). From its root run
`./start.command install --json`. A fresh machine needs Git, macOS or Linux, and either Bun or curl, tar and OpenSSL for the pinned Bun download. Use the returned absolute command path if ~/.local/bin is not on PATH. The installer does not change shell profiles or enable a login service.

使用可信的 1.1 或更新版本源码，在根目录执行 `./start.command install --json`。无需管理员权限。若找不到命令，请使用输出中的绝对路径。安装不修改 shell 配置，也不设置开机自启。

## 2. Preview / 预览

Run `uwork4 inspect --path . --markdown` in the target Git checkout. Only committed files at HEAD are considered. The report lists detected modules, languages, manifest names, selected dependencies and build script names. It is not a dependency audit. No application scripts run. Do not infer actual hostnames, permissions or production routes from a Compose file.

进入目标 Git 仓库，运行 `uwork4 inspect --path . --markdown`。仅分析有提交的仓库，不读未提交内容。核对项目标识和仓库路径；缺少远端时用 `--repo team/app`。图和功能描述为草稿，不是生产配置。

The graph shows inferred local JS/TS imports, not runtime calls. It samples up to 24 modules, 256 files, 128 KiB per file and 4 MiB total. Paths must resolve to committed files. Missing edges do not prove independence.

架构连线来自 JS/TS 文件的相对导入，不等同于运行时调用。预览显示扫描覆盖数。缺失引用、别名、未识别语言和超过限制的文件可能不显示，重复接入不会覆盖已保存的图。

## 3. Register / 登记

- `uwork4 setup` prepares an empty local workspace. `uwork4 init --path . --json` (or `uwork4 setup --path . --json`) also registers the project, graph, note and first order. Repeat the same options to resume. A changed HEAD does not overwrite your edits. To review another snapshot use inspect; update the project manually.
- Override the ID with `--key my-app`. Optional: `--agent reviewer --model my-model` pins a project-specific definition. Add `--tools <full-git-commit> --skill review --mcp search` only for approved tool references. This does not install tools, grant permission or configure execution.
- 手动交接不用模型账号。使用 `uwork4 init --json`，相同参数重复运行不会重复建单；不同路径、仓库或绑定发生冲突时停止。切勿擅自替换已有项目。可选参数见 `uwork4 --help`。不要在聊天中索取密钥。

## 4. Verify / 验证

Run `uwork4 doctor --json`. A todo for an executor allows manual handoff; detected commands are not proof of login. For automatic execution, follow the [guide](GUIDE.md#cli-dispatch) and run `uwork4 dispatch plan <ticket> <version>`. Never run or publish automatically. Check the init response for the ticket ID, exported=true and ref. A later repeat can return an already delivered order; check its stage instead of creating another.

Run `uwork4 start` in the foreground. Open http://127.0.0.1:18175/#setup and review the first order and diagrams. Stop with Ctrl+C. Keep the single-user workspace local.

执行 `uwork4 doctor --json`。首单应有编号、导出成功标识和 ref；已交付的旧单应核对阶段。启动 `uwork4 start`，在项目接入页核对工单和架构，按需下载 Markdown。缺少执行器可以手动交接，自动派发见[中文指南](GUIDE.zh-CN.md#命令行派发)。检查通过不意味着已经执行或验收。

## 5. Maintain / 升级与回退

Stop the service and wait for dispatch to finish. Use the same UWORK_DATA (default ~/.uwork4). `uwork4 upgrade` checks the latest stable GitHub release. `uwork4 upgrade --from /trusted/checkout` installs a trusted local build, including unreleased changes. Both run code from the candidate: verify the source first. A failed health probe keeps the previous build. Backups and builds live in ~/.local/share/uwork4; protect them like the original data. `uwork4 rollback` switches code, never restores old data over newer work. Restart and run doctor. Restore a backup only to a separate directory while stopped.

停服并等派发结束，使用相同的工作区运行升级。只使用可信来源。回退只切换程序，不覆盖新增数据。升级和回退均返回备份位置；备份可能含敏感信息，恢复时先在独立目录验证。运行中的旧版或容器必须手动停止。
