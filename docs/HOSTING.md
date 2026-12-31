# uwork4 1.3.0 · Docker

[中文](#中文) · [English](#english)

## 中文

**本机单管理员工作台**，不是多租户服务。需要 Linux 容器和 Docker Compose v2。默认只绑定回环，不要直接发布至公网。无需预装 Bun、MySQL、Gitea、模型或 LoopForge。以下命令在源码根目录执行；已有 SQLite 工作区继续使用 `./start.command`，不会自动导入、覆盖或共用数据。

### 启动

源码包一键启动：在根目录运行 `sh ops/start.sh`。升级前先备份，使用同一命令重新构建启动。也可手动构建，后续操作保持同一环境变量：

```sh
export UWORK_IMAGE=uwork4:1.3.0-local
docker build -t "$UWORK_IMAGE" .
```

**免构建**：在空目录下载 [1.3.0 的 compose.yaml](https://github.com/uworkTech/uwork4/releases/download/v1.3.0/compose.yaml)。已发布的 1.3.0 文件默认使用 GHCR，当前 main 默认使用 [Docker Hub](https://hub.docker.com/r/uworktech/uwork4)。两处提供相同的 Linux AMD64、ARM64 镜像，MySQL 和 Gitea 仍使用各自的上游镜像。可在同目录的 `.env` 添加以下一行来固定来源（二选一）；若之前导出了 `UWORK_IMAGE`，先执行 `unset UWORK_IMAGE`。升级时同步更新版本号。

- Docker Hub：`UWORK_IMAGE=docker.io/uworktech/uwork4:1.3.0`
- GHCR：`UWORK_IMAGE=ghcr.io/uworktech/uwork4:1.3.0`

在 Compose 文件所在目录执行：

```sh
docker compose up -d --wait
docker compose ps
docker compose exec workbench cat /data/admin-password
docker compose exec gitea cat /var/lib/gitea/initial-password
```

- 工作台：http://127.0.0.1:18175 。第一条口令用于登录。在“服务设置”退出登录。登录态保留 8 小时，重启后失效。
- Gitea：http://localhost:13000 ，账号 `uwork`，第二条为初始口令。登录后修改密码，初始口令文件不会自动更新。禁止公开注册，默认不开 Actions、SSH。创建私有库后刷新工作台“项目接入”查看。用“项目与需求 → 新建项目”登记同一 `owner/repo`。自动绑定的只读目录不授予开发工具写权限。
- 本机端口冲突时，在 .env 指定 `PORT=19175` 和 `GITEA_PORT=14000`，并使用对应端口。服务使用不同主机名以隔离会话。远端服务器使用 SSH 本地转发，主机端口保持一致。不要转发数据库。
- setup 任务成功退出属正常。长期运行 workbench、mysql、gitea。MySQL 8.4 通过 TLS 保存项目、Agent、工单、派发日志；Gitea 使用独立 SQLite 和 Git 数据卷。仅支持单个工作台实例。镜像不包含模型、LoopForge、沙箱、CI、Obsidian 或第三方开发工具。

### 可选模型和执行

**直连模型**：服务设置 → 模型直连。填写兼容 Chat Completions 的 Base URL（包含所需前缀，例如 `https://api.example.org/v1`，不含 `/chat/completions`）、模型名和 Key。保存不调用模型；发送草稿会把输入文字发给指定服务，可能收费，结果不会自动登记、执行或验收。更换地址须重填 Key。此处不改 Agent 版本或 LoopForge 模型。

**LoopForge**：配置服务根地址、登录名、密码、项目 ID、工作流 ID 和沙箱配置 ID。验证只检查工作流归属。执行模型、凭据、代码库写入权限、开发工具和沙箱由已有 LoopForge 提供；不需要再填直连 Key。服务端凭据在 workspace 卷以 0600 文件保存，不是加密保险箱。保护 Docker 主机和备份。优先 HTTPS；仅显式声明的受信私网 HTTP 根地址（`UWORK_LOOPFORGE_ORIGIN`、`UWORK_MODEL_ORIGIN`）及容器回环地址例外。

容器里的 127.0.0.1 不是宿主机。已有 LoopForge 在同一台 Docker 服务器时，可使用专用共享网络，在 compose.override.yaml 中增加：

```yaml
services:
  workbench:
    networks: [default, automation]
    environment:
      UWORK_LOOPFORGE_ORIGIN: http://platform:8080
networks:
  automation:
    external: true
    name: your-loopforge-network
```

替换实际网络名及服务名后重新执行启动命令。在网页填相同地址。不要把 Docker socket 挂进工作台。

网页不能执行命令。主机管理员核对 [项目绑定示例](../examples/dispatch.hosted.json) 后，将 `trial`、仓库名改为登记值。文件不存放账号口令。命令中替换工单 ID 和版本；不要直接覆盖已有绑定：

```sh
docker compose cp examples/dispatch.hosted.json workbench:/data/dispatch.json
docker compose exec workbench bun dispatch.ts plan fb_example 1
docker compose exec workbench bun dispatch.ts run fb_example 1
docker compose exec workbench bun dispatch.ts resume fb_example 1
```

先 plan，再由操作员决定是否 run。仅在等待结果时 resume。工作流必须按 [指南](GUIDE.zh-CN.md) 输出 delivery；回读当前 PR 提交并核对后才进入待验收。若工单指定 Agent，按执行器别名配置 executors。未配置执行器时可手动交接。

### 外部服务、升级与备份

已有外部 MySQL 和 Gitea 时，用新项目和 [外部覆盖配置](../ops/external.yaml)（需要 Compose 2.24.4+）。提前准备 UID 1000 可读的目录：mysql.json（参见指南，ca 为 /data/ca.crt）、ca.crt 和 workbench.json（参见 Gitea 目录配置）。外部数据库须为专用空库，首次允许建表。绝不能指向私有站点库。外部仓库按已配置的列表展现，用普通 gitea 绑定，不用 bundled-gitea。外部服务由运营者独立备份。

```sh
export UWORK_EXTERNAL_DIR=/absolute/private/config
docker compose -p hosted-external -f compose.yaml -f ops/external.yaml up -d --wait
```

内置服务：固定项目名，禁止 `down -v`。离线备份脚本仅用于默认六卷布局，使用前从同版本源码取 ops 目录。脚本停服并保持停止，输出含密钥和仓库，必须限制权限并另行加密。恢复仅使用校验过的可信归档及对应版本镜像。升级时先备份，再下载新版本 compose.yaml、pull 和 up；本地构建则先更新 UWORK_IMAGE 并重新 build。不支持将旧 SQLite 数据目录直接挂入。

```sh
umask 077
sh ops/volumes.sh backup > /secure/uwork4.tar.gz
docker compose up -d --wait
# 新主机，或停止原项目并另选项目名与空卷：
export COMPOSE_PROJECT_NAME=uwrestore
sh ops/volumes.sh restore < /secure/uwork4.tar.gz
docker compose up -d --wait
```

## English

Use a recent Docker Compose with Linux containers. Run `sh ops/start.sh` from the checkout to build and start in one step. Alternatively export `UWORK_IMAGE=uwork4:1.3.0-local`, then run `docker build -t "$UWORK_IMAGE" .`. Keep that variable set. For prebuilt images, download [compose.yaml](https://github.com/uworkTech/uwork4/releases/download/v1.3.0/compose.yaml) into an empty directory. The 1.3.0 asset defaults to GHCR; main defaults to [Docker Hub](https://hub.docker.com/r/uworktech/uwork4). Both host the same Linux AMD64 and ARM64 images. Unset any shell override and set either `UWORK_IMAGE=docker.io/uworktech/uwork4:1.3.0` or `UWORK_IMAGE=ghcr.io/uworktech/uwork4:1.3.0` in the adjacent `.env`. Update the pin when upgrading. Run `docker compose up -d --wait`. The one-shot setup exits after creating private credentials and database TLS material.

Sign in to http://127.0.0.1:18175 with the password from `docker compose exec workbench cat /data/admin-password`. Gitea is at http://localhost:13000, username uwork; retrieve its initial password with `docker compose exec gitea cat /var/lib/gitea/initial-password` and change it. Set PORT and GITEA_PORT to avoid conflicts. This is a loopback-only single-admin installation. Use SSH tunnels for remote access, not public ports. The old SQLite launcher remains separate. MySQL stores workspace records, while Gitea uses its own SQLite database.

In Connections, optionally configure a Chat Completions base URL (including the API prefix), model and API key. Only the draft button sends your text, potentially incurring charges. The separate LoopForge form verifies a pre-provisioned workflow, project and sandbox. LoopForge manages its own model access, agents and execution environment. Use HTTPS or explicitly opt into a trusted private HTTP origin. Container loopback is not the host. See the shared-network example and CLI commands above. Copy only reviewed dispatch bindings. Plan before running, resume pending runs, and verify delivery as described in the [guide](GUIDE.md). The web UI cannot execute commands.

For external services, use the overlay above with a dedicated empty MySQL database, its CA and an external Gitea directory. Credentials are private files, not a vault. Back up all six bundled volumes offline with `sh ops/volumes.sh backup` redirected into a protected archive. This stops services. Restore trusted archives only into a new Compose project using the same version. Never use down -v. Before upgrading, make a backup, replace the versioned Compose file, pull and start with --wait.
