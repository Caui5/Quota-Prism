# Windows 使用说明

适用于 Windows 10 / 11 x64。将便携版放入长期保留的文件夹后双击运行。无需安装 Node.js。[下载 Quota Prism 1.5.2 Windows 便携版](https://github.com/Caui5/Quota-Prism/releases/download/v1.5.2/Quota-Prism-1.5.2-windows-x64.exe)

1. 确认本机 Codex / Antigravity CLI 已登录。
2. 打开 Quota Prism，等待首轮额度同步。
3. 在“自动继续”中选择服务、额度分组与项目会话。
4. 设置继续消息后启用；软件先等到额度耗尽，再等待真实恢复。

关闭窗口会收起到系统托盘。单击或右键托盘查看额度、刷新和退出；双击打开主窗口。完全退出请选择“退出并停止监控”。

升级前请先从托盘退出旧版。1.5.2 包含 1.5.1 的后台刷新修复，Antigravity 定时查询额度时使用受限的隐藏进程，避免 CLI 更新器或插件拉起额外的终端窗口。

“偏好设置”支持显示服务、同步间隔、重置缓冲、登录启动、保持唤醒和减少透明效果。开启登录启动前，请先固定 EXE 的位置；移动后需重新关闭、开启此设置。

找不到本机 CLI 时，在同一 PowerShell 会话中指定原生 EXE：

```powershell
$env:QUOTA_CODEX_PATH = 'C:\Tools\codex.exe'
$env:QUOTA_AGY_PATH = 'C:\Tools\agy.exe'
& '.\Quota-Prism-1.5.2-windows-x64.exe'
```

数据存放于 `%APPDATA%\Quota Prism\state.json`。重装或升级前可备份该文件；不要公开上传。

开发检查：`npm run test:win`。使用打包程序检查时，先把 `QUOTA_GLASS_EXE` 设为 `dist/win-unpacked/Quota Prism.exe` 的绝对路径。QA 使用独立数据目录，仅操作不存在的测试目标。

本版尚未进行发布者数字签名。发布文件的校验值在同一 Release 的 `SHA256SUMS.txt`。
