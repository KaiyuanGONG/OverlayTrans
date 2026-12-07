# Windows 打包指南

本文说明如何从干净仓库生成 OverlayTrans 的 Windows MSI 与 NSIS（`.exe`）安装包。

## 1. 准备环境

需要：

- Node.js 20.19+（或 22.13+ / 24+）与 npm；
- Rust stable MSVC toolchain（sidecar 脚本也用 `rustc` 编译 AVX2 探测程序）；
- Visual Studio 2022 Build Tools（Desktop development with C++，含 MSVC x64 工具集与 CMake；脚本通过 `vswhere` 定位，并使用 `Visual Studio 17 2022` 生成器）；
- 可访问 GitHub 的网络。Tauri 会自动准备 WiX/NSIS，sidecar 脚本会下载锁定的 llama.cpp 源码。
- 精确版本 `cargo-about 0.8.4` 与 `cargo-deny 0.20.2`，用于许可证发布门禁。
- 本地模式要求 AVX2 兼容 CPU，并同时支持 FMA、F16C 与 BMI2；在线速度/质量模式不受此限制。

在仓库根目录安装前端依赖：

```powershell
npm.cmd ci
```

安装并验证固定许可证工具版本：

```powershell
cargo install --locked --version 0.8.4 cargo-about
cargo install --locked --version 0.20.2 cargo-deny
cargo about --version
cargo deny --version
```

版本输出必须分别为 `cargo-about 0.8.4` 和 `cargo-deny 0.20.2`。

## 2. 准备固定版本 sidecar

必须在仓库根目录运行：

```powershell
node scripts/prepare-sidecar.mjs
```

脚本会：

1. 用 `rustc` 编译并运行探测程序，确认构建主机支持 AVX2；再用 `vswhere` 找到 Visual Studio 2022 自带的 CMake 与 `dumpbin`；
2. 下载并校验 llama.cpp `b10068` 固定 revision 的源码 zip；
3. 用 Windows 自带的 `tar.exe` 解压，并校验源码中的原始 LICENSE；
4. 用 Visual Studio 2022 x64 Release、静态 MSVC CRT、`GGML_OPENMP=OFF`、`GGML_BMI2=ON` 构建 `llama-server`；
5. 运行 `--version` 并用 `dumpbin /dependents` 校验固定 PE 依赖白名单；
6. 把可执行文件按 Tauri external binary 规则命名为 `llama-server-x86_64-pc-windows-msvc.exe`；
7. 仅在全部检查通过后事务性替换 `src-tauri/binaries/`，其中只保留静态 EXE 与 `llama-server-LICENSE.txt`。激活失败会恢复先前可用目录。

验证 runtime：

```powershell
& .\src-tauri\binaries\llama-server-x86_64-pc-windows-msvc.exe --version
```

预期版本为 `10068 (571d0d540...)`，且 PE 依赖中不得出现 `libomp`。`src-tauri/binaries/` 是构建产物，已被 Git 忽略，不应提交。

## 3. 先跑代码门禁

Rust：

```powershell
Set-Location src-tauri
cargo fmt --all -- --check
cargo build --locked
cargo test --locked
cargo clippy --all-targets --locked -- -D warnings
Set-Location ..
```

前端与 diff：

```powershell
npm.cmd run test
npm.cmd run build
npm.cmd run licenses:check
git diff --check
```

`licenses:check` 会把 Rust 与前端许可证报告重新生成到临时目录，再与仓库中的正文逐字节比较，不会覆盖仓库文件。更新依赖后需要主动刷新报告：

```powershell
npm.cmd run licenses:generate
```

在干净的发布工作树运行完整许可证门禁：

```powershell
npm.cmd run licenses:gate
```

该命令最后执行 `git status --porcelain=v1 --untracked-files=all`。任何 staged、unstaged 或 untracked 文件都会使门禁失败。

不要并行运行 Vitest 与 Vite build；共享 Vite/Rollup 状态时可能产生无意义的入口冲突。

### 复核服务商预设

`src-tauri/src/models/config.rs` 中的默认模型与端点有时效性（上次核对：2026-07-18）。发布候选前按官方页面逐一核对，避免把已停服或即将停服的模型当作默认值；修改预设后同步更新 `README.md`（中文）和 `README.en.md`（英文）的服务商表格：

- DeepSeek：<https://api-docs.deepseek.com/quick_start/pricing>、<https://api-docs.deepseek.com/news/news260424/>、<https://api-docs.deepseek.com/guides/thinking_mode/>
- Qwen：<https://help.aliyun.com/zh/model-studio/model-depreciation>、<https://help.aliyun.com/zh/model-studio/vision-model>、<https://help.aliyun.com/zh/model-studio/deep-thinking>
- 智谱：<https://docs.bigmodel.cn/cn/guide/start/model-overview>（确认 `glm-4-flash-250414`、`glm-4.7-flash`、`glm-4.6v-flash` 仍列为免费模型）
- Gemini：<https://ai.google.dev/gemini-api/docs/openai>、<https://ai.google.dev/gemini-api/docs/deprecations>
- Groq：<https://console.groq.com/docs/deprecations>
- OpenAI：<https://developers.openai.com/api/docs/models>（核对 `gpt-6-luna`、`gpt-5.4-mini` 仍在售）

## 4. 生成安装包

在仓库根目录执行：

```powershell
npm.cmd run tauri build
```

完整构建依次执行：

1. `beforeBuildCommand`：TypeScript + Vite；
2. Rust release build；
3. 将 external binary 的 target triple 输入名转换为安装目录中的 `llama-server.exe`；
4. 将 llama.cpp 原始许可证、`THIRD_PARTY_NOTICES.md` 以及 Rust/前端完整许可证报告作为 resources 打包；
5. WiX 生成 MSI；
6. NSIS 生成 `.exe` 安装器。

首次 release build 可能需要 5–10 分钟。输出位置：

```text
src-tauri/target/release/bundle/msi/OverlayTrans_<version>_x64_en-US.msi
src-tauri/target/release/bundle/nsis/OverlayTrans_<version>_x64-setup.exe
```

发布 Release 时附上 `checksums.txt`，写明这两个安装包的 SHA-256（可以用 `Get-FileHash` 计算）。安装包目前没有代码签名，README 的常见问题会让用户拿这个文件核对下载的安装包。

如果 release EXE 已经是当前源码构建的，只想重新生成安装器，可以使用：

```powershell
npx.cmd tauri bundle --bundles msi,nsis
```

这不能代替发布前最后一次完整 `tauri build`。

### 免费试用（可选）

只有构建时设置了 `OVERLAYTRANS_TRIAL_URL`，安装包才启用免费试用。公开安装包默认关闭试用，界面不显示申请和兑换入口，安装包也不包含网关地址。运行时环境变量和已保存的 `api.trial_url` 无法启用关闭试用的构建。已启用试用的构建仍可使用有效的 `api.trial_url` 覆盖网关。

```powershell
$env:OVERLAYTRANS_TRIAL_URL = "https://trial.example.com"
npm.cmd run tauri build
```

- 地址必须是 https，不带结尾的 `/`；本机测试可以用 `http://127.0.0.1:端口` 或 `http://localhost:端口`。其他写法会让构建直接失败。
- 地址编进安装包后可以被找出来，它不是秘密；防滥用靠兑换码和网关的限额。
- 确认 `src/lib/trialTerms.ts` 中英文《免费试用服务协议》与《隐私说明》不含任何未填写占位符，联系方式与运营方署名（`trial@meetgloss.com`）准确无误。
- 对着一个运行中的网关检查客户端：按网关 README 在本机启动网关和模拟 DeepSeek，生成一个普通兑换码和一个 `--daily-limit 1` 的兑换码，然后运行

  ```powershell
  $env:OVERLAYTRANS_TRIAL_URL = "http://127.0.0.1:8787"
  $env:OVERLAYTRANS_TRIAL_E2E_CODES = "<兑换码>,<每天 1 条的兑换码>"
  cargo test --manifest-path src-tauri/Cargo.toml gateway_end_to_end -- --ignored
  ```

## 5. 安装包 smoke

优先用 NSIS 安装器做普通用户路径测试：

1. 安装并启动应用，确认新 Chameleon 图标出现在 EXE、任务栏和托盘；
2. 连续启动两次 OverlayTrans，确认只有一个进程，第二次启动只唤醒已有窗口：

```powershell
(Get-Process overlay-trans -ErrorAction SilentlyContinue).Count
```

3. 启动本地 runtime，确认 `llama-server` 没有可见控制台窗口：

```powershell
Get-Process llama-server -ErrorAction SilentlyContinue |
  Select-Object ProcessName, Id, MainWindowHandle
```

`MainWindowHandle` 应为 `0`。

4. 测试托盘显示/隐藏、设置窗口、F8 翻译和退出后 sidecar 清理；
5. 再执行一次真实 Local 翻译，确认安装目录中的 LICENSE 与静态 sidecar 可用，并确认没有 `libomp140.x86_64.dll`。

### 本地模式端到端 smoke

需要下载约 2.5 GB 模型，每个发布版本至少完整跑一次：

1. 设置 → 翻译引擎：选“本地模式”、后端“内置 llama.cpp”、模型 Qwen3-4B；点“下载模型”，进度到 1–3% 时点“取消下载”，确认回到“未下载”，且 `%APPDATA%\OverlayTrans\models\gguf\` 中没有 `Qwen3-4B-Q4_K_M.tmp` 或 `.gguf`；
2. 重新下载到“已下载”，确认 `Qwen3-4B-Q4_K_M.gguf` 大小为 `2497280256` 字节；
3. 点“启动运行时”，状态从“启动中…”变为“运行中”，端点为 `http://127.0.0.1:<端口>/v1`；“测试运行时”成功；
4. 在记事本输入一句英文，采集框覆盖后按 F8，译文流式出现，翻译面板显示本地链路；
5. 断开网络后再翻译一句，仍然成功且没有切到任何远端服务商；恢复网络；
6. 把模式切到“速度模式”，数秒后 `Get-Process llama-server -ErrorAction SilentlyContinue` 无输出；切回本地并启动运行时，再从托盘退出，同样无残留进程；
7. 重新打开应用，模型直接显示“已下载”，不会重复下载或长时间校验；
8. 点“删除模型”，确认 `Qwen3-4B-Q4_K_M.gguf` 与 `Qwen3-4B-Q4_K_M.gguf.verified.json` 都已删除，且没有 `llama-server` 进程。

可选：不安装 MSI，只行政解包检查内容：

```powershell
$msi = Get-ChildItem .\src-tauri\target\release\bundle\msi\OverlayTrans_*.msi |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if (-not $msi) { throw "未找到 MSI，请先执行 npm.cmd run tauri build" }
$dest = Join-Path (Resolve-Path .\src-tauri\target) package-audit
New-Item -ItemType Directory -Force $dest | Out-Null
Start-Process msiexec.exe -ArgumentList @('/a', "`"$($msi.FullName)`"", '/qn', "TARGETDIR=`"$dest`"") -Wait
```

## 6. 常见问题

- `prepare-sidecar.mjs` 找不到：你在 `src-tauri` 目录；先 `Set-Location ..`。
- WiX 报 Windows Installer service 不可访问：检查 `Get-Service msiserver`，必要时在普通本机终端重新执行，不要在受限沙箱运行 ICE。
- 安装器文件被占用：退出已安装应用并关闭资源管理器预览，再重新打包。
- `identifier` 以 `.app` 结尾的提示是 macOS 命名建议；Windows 包仍可生成。发布后不要随意更改 identifier，否则会影响升级身份。
- 正式发布前同步更新版本号：`package.json` 与 `package-lock.json`、`src-tauri/Cargo.toml` 与 `Cargo.lock` 中本包的版本、`src-tauri/tauri.conf.json` 的 `version` 以及 `bundle.resources` 里的 `OverlayTrans-<version>.ico`、设置页“关于”中的版本号（`src/windows/SettingsPanel.tsx`）和 `src/lib/installerConfig.test.ts` 的版本断言。另外应配置代码签名；未签名安装器可能触发 SmartScreen。
- 重新生成图标必须走项目的完整 no-hex 流程；不要直接运行 `tauri icon`，否则会绕过小尺寸 compact 图标、ICO 多帧和鼻尾完整性门禁：

```powershell
node scripts/generate-icons.mjs
node scripts/generate-installer-assets.mjs
node scripts/validate-brand-assets.mjs
```
