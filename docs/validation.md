# 验证范围 · v1.5.2

本页列出 1.5.2 的验证项目和复现方式。[查看 v1.5.0 的验证记录](https://github.com/Caui5/Quota-Prism/blob/v1.5.0/docs/validation.md)

## Windows

- `npm test` 覆盖额度阻塞、恢复与缓冲、任务去重、异常退出、服务显示选择、托盘文本及 Windows CLI 路径。
- `node scripts/qa-win-quota-reader.cjs` 检查 Windows 后台额度查询组件的子进程限制、参数和输入输出。
- `npm run test:win` 检查总览、额度详情、任务、记录和设置页面，以及紧凑窗口、透明圆角、窗口收起和设置持久化。测试使用独立数据目录及不存在的会话 ID。
- 设置 `QUOTA_EXPECT_CONNECTED=1` 和 `QUOTA_EXPECT_SCHEDULED_REFRESH=1` 后运行 Windows 检查，可在已登录 CLI 的机器上验证 Codex、Antigravity 的真实额度读取及定时刷新。
- `node scripts/qa-portable.cjs` 检查最终单文件便携 EXE 的启动和额度显示。

## macOS

- 在 Apple 芯片运行器执行共享单元测试，构建原生 AppKit / WebKit 应用，并核对 ARM64 架构、版本号、签名结构和磁盘映像。
- 用隔离的演示数据检查原生窗口、额度总览及详情、服务选择、自动继续页面、偏好设置和菜单栏面板。复现步骤见 [Mac 截图说明](macos.md#重新生成文档截图)。
- 若要在已登录 CLI 的 Mac 上验证真实额度读取，可运行 `python3 native/qa.py`。该检查使用隔离数据和测试会话。

## 尚未覆盖

- 真实账号耗尽 → 恢复 → 向真实会话发送消息的完整周期。
- 实际注销 / 登录周期、强制系统睡眠、长期后台稳定性。
- Windows ARM64 原生包与 Intel Mac 构建。

自动继续的调度边界由模拟测试覆盖。GitHub Actions 和文档截图使用演示数据。
