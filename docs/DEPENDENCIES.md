# uwork4 源码包的外部依赖

本包按文件清单发布 uwork4 源码和测试。自有代码的 MIT 许可见 [LICENSE](LICENSE)。包内没有 node_modules、第三方运行时、预编译程序、容器、外部字体、知识库或工具仓库。没有 npm 安装步骤。

| 使用场景 | 外部组件 | 来源与范围 |
| --- | --- | --- |
| 启动工作台、运行测试 | Bun，验证版本 1.4.5 | [该版许可及第三方清单](https://raw.githubusercontent.com/oven-sh/bun/bun-v1.4.5/LICENSE.md)。Bun 本体为 MIT，二进制还包含 JavaScriptCore 等不同许可的组件。启动器可按固定版本下载并校验，或复用已有安装 |
| 本地数据 | Bun 内置 SQLite | [SQLite 公有领域声明](https://sqlite.org/copyright.html)。无需数据库服务 |
| 可选站点存储 | MySQL、Python 3、PyMySQL | 仅 MySQL 后端需要。用户独立安装，验证使用 MySQL 8.4、PyMySQL 1.1.2（MIT）。包内只含适配源码，不含数据库、驱动或 Python 运行时 |
| 浏览页面、查看 Markdown 原文 | 用户的浏览器 | 页面使用标准 DOM、SVG 和 Web API。文件由本机读取，无渲染库、CDN 或远程同步依赖 |
| 命令行核对工具版本、PR/MR 源提交和运行示例 | Git | [Git 许可](https://raw.githubusercontent.com/git/git/master/COPYING)，GPL v2。用户独立安装。托管端通过 Git 协议访问，不带平台 SDK |
| 可选的 PR 审阅与构建核对 | OneDev | 用户提供独立站点。通过 REST API 访问，不分发平台源码、SDK 或凭据 |
| 可选远程编排 | [LoopForge](https://raw.githubusercontent.com/Tencent/LoopForge/main/LICENSE) | 通过 HTTP 调用独立服务，使用 Bun 的 fetch。未引入 SDK、服务端代码、镜像或模型 |
| 可选外部工具 | 编辑器、Obsidian、自选执行器、Skill 和 MCP | 各自独立安装并适用各自条款。Obsidian 使用[应用链接](https://help.obsidian.md/uri)。架构图仅交换 .drawio 或 SVG 文件 |

Docker 可用时 Compose 使用固定摘要的 oven/bun 镜像，镜像由用户设备按需拉取。原生启动器使用系统 curl、OpenSSL 和 tar。

发行检查覆盖清单中的源码、静态导入与服务端构建依赖。人工复核新增的复制代码、脚本、图标、字体和素材来源。若另行分发带运行时的可执行文件、容器或预装工具，按实际产物重新核对版本、许可证、通知和源码提供要求。

### 1.3.0 自托管镜像

与上面的纯源码包分开：工作台镜像以固定摘要 [oven/bun](https://hub.docker.com/r/oven/bun) 为基础，包含 Debian 发行的 Python 3、PyMySQL、Git、OpenSSH 客户端、OpenSSL 和 CA 证书及其系统依赖。各自许可与版权文件位于镜像 /usr/share/doc/*/copyright；源码获取及再分发义务须在正式发布前随具体镜像核对。工作台源码的 MIT 许可不替代这些许可。Compose 独立引用 [MySQL](https://hub.docker.com/_/mysql) 和 [Gitea rootless](https://docs.gitea.com/installation/install-with-docker-rootless/) 的上游镜像，不将它们打包进工作台。直连模型使用标准 HTTP 接口，不分发模型、凭据或第三方 SDK。
