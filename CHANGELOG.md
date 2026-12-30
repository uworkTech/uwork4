# Release notes

## 1.3.0 · Self-hosting (unreleased)

- Run the authenticated workbench, MySQL and rootless Gitea with one Compose file.
- Configure a direct Chat Completions endpoint for drafting or verify an existing LoopForge workflow independently.
- Verify bundled Gitea PRs during CLI dispatch and persist the journal and usage in MySQL.
- Keep the existing SQLite launcher separate. See [hosting](docs/HOSTING.md) for credentials and offline restores.

## 1.2.0 · Gitea — 2026-12-30

- Browse configured Gitea repositories in Setup and inspect remote HEAD or pull requests from the CLI.
- Support HTTPS subpaths and custom SSH ports. Verify the exact pull request commit before recording delivery.
- Keep existing GitHub, GitLab and OneDev bindings. Gitea is optional and uses your existing Git credentials.

- 在接入页浏览已配置的 Gitea 仓库，命令行可回读默认分支和 PR。
- 支持 HTTPS 子路径与自定义 SSH 端口，登记交付前核对 PR 的完整提交号。
- 保留 GitHub、GitLab、OneDev 适配，未配置 Gitea 时无需改动。

## 1.1.0 · Bootstrap — 2026-12-29

- Inspect Git snapshots, create a reviewable project and graph, export the first order and diagnose configuration locally.
- Infer cross-module JS/TS imports from committed files. Repeated setup preserves previous work and manual edits.
- Register projects once, review drafts in the bilingual Setup tab and download Markdown.
- Install a user-local command, check upgrades in isolation, back up offline data and switch back to the previous build.

See the [Bootstrap guide](docs/setup.md). For 1.0 workspaces, stop and back up the original before starting 1.1 in a new directory. No model or automatic dispatch is enabled by installation.

## 1.0.0

First stable release of the MIT-licensed local workbench for macOS and Linux.

- Start via `./start.command` and work in English or Simplified Chinese.
- Link orders to versioned designs, architecture diagrams, Markdown notes and Agent definitions.
- Export a task, import a receipt and check the delivery against acceptance criteria. Reported usage is available by project and Agent version.
- See the [Agent guide](https://uwork.tech/api/v1/agent?lang=en) for sample JSON and a reusable Skill.

The application code is unchanged from 0.1.0-rc.4. Local mode is for one trusted user, with no login. Stop the service and back up the entire workspace before upgrading. External integrations are optional; the LoopForge adapter remains experimental.

## 0.1.0-rc.4

- Keep the sample site configuration in fresh Git checkouts. Private site settings remain ignored. Release builds now fail if Git would omit a packaged file.

## 0.1.0-rc.3

- English and Simplified Chinese workbench, matching guides and screenshots.
- Shared startup for the local workbench and an optional authenticated site API.
- Optional OneDev checks and LoopForge dispatch recovery. MySQL site connections verify the server identity.

## 0.1.0-rc.2

- One launcher for the same workbench, health checks, automatic runtime setup and a persistent workspace.

## 0.1.0-rc.1

- Local project and design revisions, work orders, conversations, attachments and architecture diagrams.
- Optional read-only Markdown directory and Obsidian links.
- Immutable Agent definitions with Git-pinned Skill and MCP references.
- Manual handover, local execution and an experimental LoopForge adapter. Git review-head verification for GitHub, GitLab and OneDev.
- Delivery observations by project and Agent revision with a filtered JSON export.

The workbench is a single-user application. It has no automatic merge, publishing or model training. Before upgrading a preview workspace, stop the server and back up the data directory. Keep the prior software and data together for recovery.
