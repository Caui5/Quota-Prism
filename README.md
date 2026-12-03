<p align="center"><img src="assets/icon.png" width="96" alt="Quota Prism 图标"></p>

# Quota Prism · 额度棱镜

**额度恢复，对话继续。**

面向 Codex 与 Antigravity 的本地额度监控工具。选择项目会话后，软件会在观察到额度耗尽、再确认额度恢复时，自动发送你设置的继续消息。

Windows / macOS · 双环额度面板 · 系统托盘 / 菜单栏常驻 · 本机 CLI 登录 · 当前版本 **1.5.2**

[下载最新版](https://github.com/Caui5/Quota-Prism/releases/latest) · [Windows 使用](docs/windows.md) · [MacBook 使用](docs/macos.md) · [Mac 界面](#macos-界面预览) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/Caui5/Quota-Prism/issues/new/choose)

![Windows 额度总览](docs/images/windows-overview.png)

> 截图使用演示数据，不包含真实账号、会话或额度记录。

## 核心亮点：额度恢复后自动继续对话

1. 选择 **Codex 或 Antigravity**、要监控的额度分组，以及具体项目会话。
2. 设置继续消息，例如“继续，按之前的上下文完成当前项目”。
3. 软件先观察到额度用完，再等待服务返回最新的可用额度。
4. 短时与周额度都满足阈值、经过缓冲时间后，自动继续指定对话。

默认只执行一次；开启“每次耗尽后都继续”可持续守候。只要当前有额度就启动软件，不会立即向对话发送消息。

```mermaid
flowchart LR
    A[选择会话并启用] --> B[监控额度]
    B --> C[观察到额度耗尽]
    C --> D[等待服务确认恢复]
    D --> E{短时与周额度均可用?}
    E -- 否 --> D
    E -- 是 --> F[等待缓冲并复查]
    F --> G[发送继续消息]
```

![自动继续任务](docs/images/windows-jobs.png)

## 能做什么

- **同时查看两项服务**：Codex 与 Antigravity 的剩余额度、模型分组、重置时间和同步状态。
- **双环仪表**：外环显示短时窗口，内环显示周窗口；未知数据保留为破折号。
- **自动继续**：指定会话、额度分组、最低剩余额度、缓冲时间和一次性 / 循环模式。
- **显示服务选择**：仅 Codex、仅 Antigravity，或同时显示两项；隐藏服务不会暂停其已有任务。
- **后台守候**：关闭窗口后保留托盘 / 菜单栏监控，支持登录启动和任务监控时保持唤醒。
- **清晰的状态**：读取失败时标明旧数据，运行异常时要求人工核对，保留本地活动记录。

## 下载与安装

在 [Release](https://github.com/Caui5/Quota-Prism/releases/latest) 的 Assets 中选择自己的系统。两个平台的包均内置运行时，普通使用无需安装 Node.js。

| 平台 | 下载文件 | 使用方式 |
| --- | --- | --- |
| Windows 10 / 11 · x64 | [Quota-Prism-1.5.2-windows-x64.exe](https://github.com/Caui5/Quota-Prism/releases/download/v1.5.2/Quota-Prism-1.5.2-windows-x64.exe) | 放到固定文件夹，双击运行 |
| MacBook / Mac · Apple 芯片 · macOS 13.5+ | [Quota-Prism-1.5.2-mac-arm64.dmg](https://github.com/Caui5/Quota-Prism/releases/download/v1.5.2/Quota-Prism-1.5.2-mac-arm64.dmg) | 打开 DMG，将应用拖到 Applications |

Mac 版目前为 **Apple Silicon / arm64**，未提供 Intel Mac 构建。Windows 版为 **x64**。

Windows 尚未进行发布者数字签名；Mac 为本地 ad-hoc 签名，未进行 Apple Developer ID 签名或公证。若系统阻止打开，请先确认下载来源并核对 [SHA256SUMS.txt](https://github.com/Caui5/Quota-Prism/releases/download/v1.5.2/SHA256SUMS.txt)。Mac 首次打开方式见 [Apple 官方说明](https://support.apple.com/zh-cn/102445)。

### 使用前准备

在本机安装相应的 Codex / Antigravity CLI，并使用自己的账号完成登录。应用会自动寻找原生可执行文件；找不到时，可用 `QUOTA_CODEX_PATH` 与 `QUOTA_AGY_PATH` 指定路径，具体见平台说明。

查看额度使用本机 CLI 的额度接口，不会为了查询额度创建聊天。真正的“继续”会启动所选会话的新一轮执行，遵循原服务的额度、权限和计费规则。

## 双平台功能与实现

| 能力 | Windows 1.5.2 | macOS 1.5.2 |
| --- | --- | --- |
| Codex / Antigravity 额度与模型分组 | 支持 | 支持 |
| 额度恢复后自动继续指定对话 | 支持 | 支持 |
| 暂停、移除、去重与异常恢复保护 | 支持 | 支持 |
| 服务显示选择与设置持久化 | 支持 | 支持 |
| 后台额度速览 | Windows 原生托盘菜单 | 菜单栏数字、原生展开面板与菜单 |
| 登录启动与保持唤醒 | Electron / Windows API | AppKit / 系统 API |
| 界面 | 淡天蓝、独立圆角面板、双环仪表 | 原生 AppKit + WebKit 深色玻璃界面 |
| 内置运行环境 | Electron / Chromium / Node.js | Node.js，网页由系统 WebKit 渲染 |

1.5.2 更新了双平台的额度面板、任务状态和表单样式。Windows 便携版也包含 1.5.1 的后台刷新修复，避免 Antigravity 的后台查询拉起额外的终端窗口。

## macOS 界面预览

macOS 1.5.2 使用深色玻璃界面，提供蓝紫双色额度环、独立的服务显示设置和原生菜单栏展开面板。以下图片均使用演示数据。

![macOS 额度总览：Codex 与 Antigravity 双环仪表](docs/images/macos-overview.png)

<table>
  <tr><th>仅显示 Codex</th><th>原生菜单栏额度速览</th></tr>
  <tr>
    <td valign="top"><img src="docs/images/macos-codex-only.png" alt="macOS 仅显示 Codex：单卡片布局与自动继续任务" width="640"></td>
    <td valign="top"><img src="docs/images/macos-menubar-panel.png" alt="macOS 菜单栏展开面板：剩余额度、重置时间和刷新入口" width="300"></td>
  </tr>
</table>

<details>
<summary>更多 Mac 界面：额度详情、自动继续、偏好设置和新建任务</summary>

### 额度详情

![macOS 额度详情：各模型分组的短时额度与周额度](docs/images/macos-limits.png)

### 自动继续

![macOS 自动继续：示例项目的等待与循环任务](docs/images/macos-jobs.png)

### 偏好设置

![macOS 偏好设置：选择显示的 AI 服务、同步间隔及运行选项](docs/images/macos-settings.png)

### 新建任务

![macOS 新建自动继续任务：服务、模型分组、会话和继续消息](docs/images/macos-new-task.png)

</details>

截图由 Mac 应用的 WebKit 界面和原生 AppKit 面板渲染生成。复现步骤见 [Mac 截图说明](docs/macos.md#重新生成文档截图)。

## 自动继续的边界

- 必须先实际观察到耗尽，再从服务实时确认恢复；倒计时结束本身不算额度已恢复。
- 周额度仍耗尽时，短时窗口恢复不会触发发送。
- 同一会话只允许一个启用的任务；发送前持久化状态，避免重启后盲目重复发送。
- 会话忙碌、需要交互批准或发送结果不明确时，任务转为“需要处理”。
- 不代替用户批准原应用要求的权限；暂停运行中的任务会尝试中断该轮次。
- 电脑关机、强制睡眠、断网或软件未运行时，无法继续执行；恢复后需重新读取额度。

真实账号耗尽、恢复并发送的完整周期尚未进行端到端实测。调度与异常边界已通过模拟测试；详见 [验证范围](docs/validation.md)。

## 数据与隐私

额度通过本机 Codex App Server 与 Antigravity CLI 获取；登录由原 CLI 管理。软件不要求输入密码，不保存 CLI 登录令牌，不修改原应用安装包。

任务状态包含你选择的会话 ID、标题、工作目录和继续消息，以及本地活动记录。请将这些数据留在本机；反馈问题时不要上传个人状态文件。

| 平台 | 默认数据位置 |
| --- | --- |
| Windows | `%APPDATA%\Quota Prism\state.json` |
| macOS | `~/Library/Application Support/Quota Glass/state.json`，保留旧目录以延续设置 |

开发与测试可用 `QUOTA_GLASS_DATA` 指定隔离目录。本仓库及 Release 不包含个人状态目录、账号令牌或真实聊天记录。

## 从源码运行与构建

### Windows

需要 Node.js 22.13+：

```powershell
npm ci
npm test
npm start
npm run dist:win
```

产物位于 `dist/`。安装依赖与首次构建需要网络，程序运行不需要另行下载运行时。

### macOS 原生版

需要 Xcode Command Line Tools 与 Python 3，无需 `npm install`：

```sh
python3 native/build.py
```

脚本下载固定版本的官方 Node.js 并核对 SHA-256，然后编译 AppKit / WebKit 宿主并生成 DMG。详见 [macOS 构建说明](docs/macos.md)。

### 测试与目录

```sh
node --test tests/*.test.cjs
```

单元测试不需要登录账号，也不会向真实项目发送消息。GitHub Actions 在 Windows、macOS 上运行这组检查。

```text
src/        共享额度读取、调度引擎与 Windows Electron 宿主
src/ui/     双环仪表、任务管理与平台主题
native/     macOS AppKit / WebKit 宿主及构建脚本
tests/      额度判断、恢复调度、菜单、偏好与命令发现测试
docs/       安装说明、演示截图与验证范围
```


这是独立的本地工具。Codex、Antigravity 及相关商标属于各自所有者。
