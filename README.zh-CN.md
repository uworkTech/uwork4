<p align="center"><img src="assets/mark.svg" width="64" alt="uwork4"></p>

# uwork4

[English](README.md) · **简体中文**　|　[快速开始](#快速开始) · [使用指南](GUIDE.zh-CN.md) · [版本记录](CHANGELOG.md)

面向软件项目的本地工作台。把需求和设计版本关联起来，交给编程助手执行，再按事先写下的标准验收。

[![MIT 许可证](https://img.shields.io/badge/license-MIT-204bdf)](LICENSE)
![支持平台](https://img.shields.io/badge/macOS%20%7C%20Linux-x64%20%7C%20ARM64-344054)
[![正式版](https://img.shields.io/badge/release-1.0.0-087961)](CHANGELOG.md)

[官网](https://uwork.tech/) · [Agent 接入](https://uwork.tech/agent) · [下载](https://uwork.tech/#start)

![Atlas 示例项目的里程碑、负责人和不同阶段的工单](assets/workbench-zh-CN.png)

## 快速开始

解压源码包。macOS 双击 **start.command**；Linux 在解压目录运行：

```sh
./start.command
```

打开 [127.0.0.1:18175](http://127.0.0.1:18175/)。界面跟随浏览器语言，也可以在右上角手动切换。首次体验无需模型密钥、Git 账号或数据库服务。

启动器优先使用已运行的本机 Docker 和 Compose，否则使用 Bun。如缺少 Bun，启动器会通过 curl、tar 和 OpenSSL 下载并校验 Bun 1.4.5。首次下载需要联网。

## 试跑一张工单

1. 选择**新建项目**，填写编号 `atlas`、名称 `Atlas`、仓库路径 `demo/atlas` 和目标版本 `v1.2`，点击**创建项目**。仓库路径只作登记，不会拉取代码。
2. 选中 Atlas 后，点击**提需求**。填写标题「离线路线」和内容「离线查看收藏的路线」，点击**提交需求**。
3. 把**阶段**改成**已排期**，在进展说明里填写「打开飞行模式后，仍能查看收藏的路线」，点击**保存进展**。展开工单即可**导出任务 JSON**。
4. 交付后先保存为**待验收**。实际检查路线，写下结果，再保存为**已验收**。此时里程碑进度随之更新。

## 项目里能管理什么

- **设计与图纸**：工单关联具体的设计版本。当前架构、目标架构和部署图共用组件数据，可导出 draw.io 源文件或附上 SVG 快照。
- **知识与助手**：只读浏览 Markdown 目录，跳转到 Obsidian。固定某版提示词，以及 Skill 和 MCP 工具所在的 Git 提交。
- **交付与成本**：手动导入回执，或从命令行派发，核对 GitHub、GitLab 或 OneDev 的评审提交。按项目或助手版本比较已报告的用量、耗时和工具调用。未上报不计为零。

## 源码运行与安全

已安装 Bun 1.4.5 时，直接在源码目录运行，无需安装依赖包或编译。

```sh
bun run test
bun start
```

本地模式**没有登录验证**，仅限可信的单用户设备。按 Ctrl+C 停止本机进程，容器模式在原目录运行 `docker compose down`。升级前请停服备份整个 `~/.uwork4` 目录。自定义路径、可选工作流和独立私有接口的配置见[使用指南](GUIDE.zh-CN.md)。

[安全说明](SECURITY.md) · [参与贡献](CONTRIBUTING.md) · [依赖声明](DEPENDENCIES.md) · [MIT 许可证](LICENSE)
