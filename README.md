<p align="center"><img src="docs/assets/mark.svg" width="64" alt="uwork4"></p>

# uwork4

**English** · [简体中文](README.zh-CN.md)　|　[Quick start](#quick-start) · [Guide](docs/GUIDE.md) · [Release notes](CHANGELOG.md)

A local workbench for software projects. Turn a request into a versioned design, hand it to a coding agent, and check the result against the criteria you wrote.

[![MIT license](https://img.shields.io/badge/license-MIT-204bdf)](LICENSE)
![Platforms](https://img.shields.io/badge/macOS%20%7C%20Linux-x64%20%7C%20ARM64-344054)
[![Release](https://img.shields.io/badge/release-1.3.0-087961)](https://github.com/uworkTech/uwork4/releases/tag/v1.3.0)
[![Docker Hub](https://img.shields.io/badge/Docker_Hub-uworktech%2Fuwork4-086dd7)](https://hub.docker.com/r/uworktech/uwork4)
[![declauded](https://raw.githubusercontent.com/delip/declauded/main/declauded.svg)](https://github.com/delip/declauded)

**Switch agents. Keep your project.** [Move on from Claude Code](#declaude) without rewriting your brief, design or acceptance criteria.

[Website](https://uwork.tech/) · [Agent guide](https://uwork.tech/api/v1/agent?lang=en) · [Download](https://uwork.tech/#start)

![Atlas sample project with milestones, owners and work orders at different stages](docs/assets/workbench-en.png)

## Quick start

**Docker self-hosting**: download [compose.yaml](https://github.com/uworkTech/uwork4/releases/download/v1.3.0/compose.yaml) into an empty directory. Start the workbench from [Docker Hub](https://hub.docker.com/r/uworktech/uwork4) with MySQL and Gitea:

```sh
UWORK_IMAGE=docker.io/uworktech/uwork4:1.3.0 docker compose up -d --wait
docker compose exec workbench cat /data/admin-password
```

Use the password from the second command to sign in at [127.0.0.1:18175](http://127.0.0.1:18175/). Both AMD64 and ARM64 images are also available on GHCR. Models and LoopForge are optional. See [Docker installation and recovery](docs/HOSTING.md).

**Connect an existing Git project:** Extract the [1.3.0 archive](https://github.com/uworkTech/uwork4/releases/tag/v1.3.0) and run `./start.command install` once in the extracted folder. In your project's Git checkout, preview with `uwork4 inspect --markdown`, then run `uwork4 init`, `uwork4 doctor` and `uwork4 start`. Review the first order in [Setup](http://127.0.0.1:18175/#setup). See the [Agent setup guide](docs/setup.md) for options.

**Upgrading from 1.0?** Stop the previous service, back up your workspace and extract 1.3.0 into a new folder. Keep the same data directory. The 1.0 launcher does not have an upgrade command.

**Just exploring?** Skip CLI installation. On macOS, double-click **start.command**. On Linux, run this from the extracted directory:

```sh
./start.command
```

Open [127.0.0.1:18175](http://127.0.0.1:18175/). The workbench follows your browser language. Use the top-right menu to switch languages. You can try it without a model key, Git account or database server.

The launcher uses a running local Docker engine with Compose, otherwise Bun. If needed, it downloads and verifies Bun 1.4.5 using curl, tar and OpenSSL. The first download needs internet access.

## Try a work order

1. Choose **New project**. Enter ID `atlas`, name `Atlas`, repository `demo/atlas` and target `v1.2`. Choose **Create project**. The repository is a label; nothing is cloned.
2. With Atlas selected, choose **New request**. Enter “Offline trails” and “Keep saved trails available offline”, then **Submit request**.
3. Set **Stage** to **Scheduled**. Enter “A saved trail opens in airplane mode” in the progress field and choose **Save progress**. Expand the order to **Export task JSON**.
4. After delivery, save as **Ready for acceptance**. Check the trail, record the result and save as **Accepted**. The milestone count updates.

## DeClaude

The badge means you can switch tools. You don't need a Claude account, and you're free to keep using Claude. The project remains [MIT-licensed](LICENSE).

1. If your brief lives in a Claude Code chat, copy the decisions and acceptance checks into a new uwork4 order. Leave out secrets. This transfers the task, not the chat history.
2. Set the order to **Scheduled** and save. If you pin an agent, select the replacement version before exporting. Use **Export task JSON**, review the contents, then give the file to another coding agent alongside the same code revision.
3. Ask the agent to report evidence for each check. For a [manual receipt](docs/GUIDE.md#manual-handoff), use the new export's `ref` and, if present, copy `agent.digest` to `agentDigest`. Verify the result before accepting it.

## What stays connected

- **Designs and diagrams.** Each order references a specific design revision. Current and target architecture share component data with the deployment view. Export to draw.io or attach an SVG snapshot.
- **Knowledge and agents.** Browse a read-only Markdown directory, link to Obsidian, and pin a version of a prompt with Git references for Skills and MCP tools.
- **Delivery and cost.** Import a receipt manually or dispatch from the CLI. Check review commits on GitHub, GitLab, Gitea or OneDev. Compare reported tokens, time and tool calls by project or agent. Missing metrics are not zero.

## Development and safety

Start with the [code map](CONTRIBUTING.md#code-map). The server and CLI share the work order model, but only the CLI runs executors.

With Bun 1.4.5 installed, run directly from source. No package installation or build step is required.

```sh
bun run test
bun start
```

Local mode has **no login**. Use it on a trusted single-user machine. Stop with Ctrl+C or `docker compose --project-directory . -f src/bootstrap/compose.local.yaml down` from the original directory. Back up the entire `~/.uwork4` directory while stopped before upgrading. The [guide](docs/GUIDE.md) covers custom paths, optional workflow integrations and the separate private API configuration.

[Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Dependencies](docs/DEPENDENCIES.md) · [MIT license](LICENSE)
