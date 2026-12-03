# MacBook / macOS 使用说明

当前提供 Apple 芯片 Mac 的 arm64 版本，最低 macOS 13.5。Intel Mac 尚无对应构建。

1. 下载 [Quota-Prism-1.5.2-mac-arm64.dmg](https://github.com/Caui5/Quota-Prism/releases/download/v1.5.2/Quota-Prism-1.5.2-mac-arm64.dmg)。
2. 打开 DMG，把 Quota Prism 拖入 Applications。
3. 打开应用，并确认本机 Codex / Antigravity CLI 已登录。
4. 在菜单栏查看额度，或打开主窗口添加自动继续任务。

菜单栏显示各服务首个分组的短时剩余额度。单击展开原生额度面板，右键打开菜单。关闭主窗口后继续监控；可在偏好设置选择仅显示 Codex、仅显示 Antigravity 或两项同时显示。

本版使用 AppKit、系统 WebKit 与内置 Node.js，用户无需另装 Node.js。1.5.2 更新了深色界面中的额度面板、任务状态和表单样式。

应用为本地 ad-hoc 签名，没有 Apple Developer ID 签名或公证。首次打开如被系统阻止，请先核对来源与校验值，再按照 [Apple 官方说明](https://support.apple.com/zh-cn/102445) 在系统设置中允许打开。

继续保留旧数据目录 `~/Library/Application Support/Quota Glass/state.json`。登录启动使用系统登录项；升级后可在偏好设置确认。


## 界面截图

以下为 Mac 版界面，全部使用演示数据。

![Mac 额度总览](images/macos-overview.png)

### 仅使用一个 AI 服务

在“偏好设置 → 显示的 AI 服务”选择仅 Codex、仅 Antigravity 或两项同时显示。选择同步到首页、额度详情和菜单栏。

![Mac 偏好设置与服务选择](images/macos-settings.png)

![Mac 仅显示 Codex 的单卡片布局](images/macos-codex-only.png)

### 单击菜单栏查看额度

展开面板展示所选服务的各模型分组、短时与周额度、重置时间和任务数量；可以刷新或打开主窗口。

<img src="images/macos-menubar-panel.png" width="370" alt="Mac 原生菜单栏额度展开面板">

### 自动继续任务

![Mac 自动继续任务](images/macos-jobs.png)

![Mac 新建自动继续任务](images/macos-new-task.png)

## 源码构建

需要 Xcode Command Line Tools、Python 3 和首次下载运行时所需的网络：

```sh
python3 native/build.py
```

构建脚本固定 Node.js 24.23.0 与 SHA-256，输出 `dist/Quota Prism.app` 和 arm64 DMG。缓存位于 `.native-tools/`。

只生成应用：

```sh
python3 native/build.py --app-only
open 'dist/Quota Prism.app'
```

单元测试使用本机 Node.js：

```sh
node --test tests/*.test.cjs
```

原生宿主检查：`python3 native/qa.py`。该检查需要已有本机登录状态，使用隔离配置和 QA 应用身份，不向真实会话发送消息。

## 重新生成文档截图

安装与仓库版本一致的 Mac 应用，并准备 Xcode Command Line Tools 和 Python 3：

```sh
python3 scripts/capture-macos-docs.py --app '/Applications/Quota Prism.app'
```

脚本在临时目录复制 Mac 应用，用独立的文档应用标识和固定演示数据生成 7 张截图，输出到 `docs/images/macos-*.png`。截图使用真实的 WebKit 页面和原生 AppKit 展开面板，不会查询本机账号、读取个人配置、运行 CLI 或创建真实会话。正式应用与安装包不会被修改。

若本机已安装可选的 Pillow，脚本还会移除图片中未使用的透明通道并无损优化 PNG；未安装时仍可正常生成截图。
