# MacBook / macOS 使用说明

当前提供 Apple 芯片 Mac 的 arm64 版本，最低 macOS 13.5。Intel Mac 尚无对应构建。

1. 下载 `Quota-Prism-1.5.0-mac-arm64.dmg`。
2. 打开 DMG，把 Quota Prism 拖入 Applications。
3. 打开应用，并确认本机 Codex / Antigravity CLI 已登录。
4. 在菜单栏查看额度，或打开主窗口添加自动继续任务。

菜单栏显示各服务首个分组的短时剩余额度。单击展开原生额度面板，右键打开菜单。关闭主窗口后继续监控；可在偏好设置选择仅显示 Codex、仅显示 Antigravity 或两项同时显示。

本版使用 AppKit、系统 WebKit 与内置 Node.js，用户无需另装 Node.js。下载沿用项目现有的 1.5.0 arm64 构建；本次 Windows 环境未重新编译或实机验证 macOS。

应用为本地 ad-hoc 签名，没有 Apple Developer ID 签名或公证。首次打开如被系统阻止，请先核对来源与校验值，再按照 [Apple 官方说明](https://support.apple.com/zh-cn/102445) 在系统设置中允许打开。

继续保留旧数据目录 `~/Library/Application Support/Quota Glass/state.json`。登录启动使用系统登录项；升级后可在偏好设置确认。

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
