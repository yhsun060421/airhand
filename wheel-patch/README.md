# Airhand 华为安卓平板滚轮补丁

这是独立维护的补丁工具，适用于在华为 MatePad 11.5S **安卓系统**上，通过外接蓝牙鼠标远控电脑的场景。补丁源码、更新脚本、签名和校准设置都放在本目录；Airhand 上游源码仅作为每次构建的输入。

它生成可安装的 **Airhand Wheel**，包名为 `app.airhand.android.wheelpatch`。这是包含修复的 Airhand 客户端，可与官方版并存。不是一个装好后就能改变其他 APP 输入行为的通用插件。普通安卓应用不能直接改写另一个应用的内部输入处理；因此采用“独立补丁工具 → 给新版源码打补丁 → 生成自己的客户端”的方案。

本公开分支只提供 MIT 许可的源码、脚本与验证记录，不包含任何人的签名私钥、预编译 APK、缓存或诊断日志。首次构建会在本机生成自己的签名密钥，请自行备份。供上游直接集成的精简实现位于本 fork 的 `fix/android-huawei-tablet-wheel` 分支，关联原项目 Issue #57。

## 在平板上使用

1. 安装 `dist` 中的 APK，打开 **Airhand Wheel**。
2. 在设置中填写你原先使用的 Airhand 中转服务器地址和证书指纹，重新连接电脑。独立包名的数据独立，首次安装不会自动读取官方版设置。本地编译的默认地址 `127.0.0.1:4433` 只是占位值，不能作为公共中转服务器使用。
3. 在设置或远控会话菜单中找到“华为平板滚轮兼容”，确认开启。Huawei/Honor 设备默认开启，也可手动关闭。
4. 先关闭上游的“反转滚轮”，使用传统滚轮方向。如果与你的习惯相反，再切换它。
5. 在电脑浏览器或资源管理器中滚动，确认页面滚动、远端指针不随滚轮上下移动。分别测试上滚、下滚、鼠标移动、左右键和真实手指触摸。
6. 如果滚动太快或太慢，调整“滚轮校准”：每格 dp 越小，滚动越快。起始值为 48 dp；它是可调初值，不是该平板的实测标定值。

当前修复针对一种已知事件形态：鼠标滚轮被系统转换为 `SOURCE_TOUCHSCREEN`、`TOOL_TYPE_UNKNOWN` 的单指按下/移动/抬起事件。补丁在进入 Airhand 单指手势逻辑前拦截这一序列，并转成上游现有的滚轮输入，保留速度、方向和协议处理。正常 `ACTION_SCROLL` 仍走上游路径。真实手指、触控笔、多点触摸和鼠标按钮不被当作该类滚轮。

**设备反馈与边界：** MatePad 11.5S 用户在收到独立客户端后反馈“问题解决的很好”。这是用户反馈；维护者尚未自行连接该平板，也没有采集其原始输入日志。如果某系统把滚轮标记成真正的 `TOOL_TYPE_FINGER`，现有识别规则不会强行拦截它，需要根据设备日志增加针对性识别，避免把手指滑动误判为滚轮。改变操作模式或滚轮方向本身不能修复事件类型被转换的问题。本补丁未复制 ToDesk 的闭源实现。

## 后续版本怎样跟随更新

保留整个 `wheel-patch` 目录。在 PowerShell 中执行：

```powershell
.\wheel-patch\build.ps1 -Ref latest
```

`latest` 在运行时读取上游标签，选取最大的正式三段版本号；也可以固定指定 `-Ref v0.4.0`。脚本会新建源码目录、检查接口、应用补丁、运行单元测试与 Android Lint、生成同包名同签名的 release APK。安装新 APK 时覆盖自己的 **Airhand Wheel**，通常可以保留其应用数据；不要先卸载。默认构建目录位于 `%LOCALAPPDATA%\AirhandWheel\work`，不会重置已有源码。

也可先检查新版能否应用补丁：

```powershell
.\wheel-patch\build.ps1 -Ref latest -CheckOnly
```

这仅检查已知源码接口，不代表编译、功能或实机测试已经通过。

后续更新的原则是：**补丁工具独立保存；正常版本重复构建；破坏兼容性的版本明确停止并适配。** 无法承诺任意未来版本都不需要维护。若上游重写 Android 输入、UI、构建或协议接口，工具将报错。此时应根据报错调整补丁和回归测试，再构建新版。直接更新官方 APK 不会把补丁自动装进去，平板上也没有后台自动更新服务。

每个成功产物附带 `.apk.json`，记录上游提交、补丁版本、APK 校验值、原生核心来源和构建检查。源码中的 `.wheel-patch-state/manifest.json` 保存补丁文件的原文和结果校验值，支持重复检查与安全撤销；不应在打过补丁的工作区直接拉取上游更新。

## 签名密钥是持续升级的关键

请额外备份隐藏目录中的 `.signing/wheelpatch.jks`，并在换电脑时放回同一位置。**这个文件丢失后，重新生成的签名不能覆盖升级现有安装。** 工具发现已有 APK 而密钥丢失时会停止。

本地个人构建的别名是 `wheelpatch`，密钥库和密钥口令都是 `airhand-wheel-local`。这是方便本机重复构建的固定口令，并不提供保密保障。维护工具源码归档不包含你的签名密钥；请单独保存密钥，避免公开上传。

## 构建环境

- Git、Node.js 20 及以上、PowerShell、JDK 17；确保 `git`、`node`、`java`、`keytool` 在 PATH 中。
- Android SDK 35、接受 SDK 许可，设置 `ANDROID_HOME` 或源码 `android/local.properties`。
- 按上游配置准备 NDK（当前上游为 `27.2.12479018`）、Rust、cargo-ndk，以及所编 ABI 对应的 Rust Android target。默认 ABI 为 arm64-v8a、armeabi-v7a、x86_64。后续版本以其源码和发布工作流要求为准。
- 使用项目自己的 Gradle wrapper。首次构建需要下载依赖。Windows 的源码路径尽量使用纯英文；本机已确认中文路径会使 JDK 17 的单元测试类加载失败。可用 `-WorkRoot D:\AirhandWheelBuild\work` 指定目录。

本次 v0.4.0 构建为了复用已安装的工具链，使用已校验的官方 APK 中的原生库，Android 界面和输入代码重新编译。此快捷方式只允许以下固定组合：

| 项目 | 值 |
| --- | --- |
| 上游提交 | `d9868a631f8b94d0142a00cb0e22fe41b9973cc3` |
| 官方 APK | `Airhand_0.4.0_android.apk` |
| SHA-256 | `4eb308e636b3c7e0edc2d153a11eebf9bd59e5af67c029801fec36f71df0e999` |

例如，在交付机器上可重建当前版本：

```powershell
.\wheel-patch\build.ps1 -Source D:\AirhandWheelBuild\source `
  -ReferenceApk .\upstream\Airhand_0.4.0_android.apk `
  -GradleInit .\wheel-patch\local-build.init.gradle
```

`D:\AirhandWheelBuild\source` 是本次建立的源码目录连接；`local-build.init.gradle` 仅使用这台电脑已安装的 NDK 27.1，不属于输入修复。移到其他电脑后应按实际环境调整。**未来版本默认重新编译 Rust 核心，不会挪用 v0.4.0 的网络库。** `-ReferenceApk` 的提交或校验值不匹配时会停止。

## 维护和验证命令

```powershell
# 针对已有源码检查、应用或撤销。撤销会先验证结果文件，避免覆盖后来修改。
node .\wheel-patch\apply.mjs D:\airhand-source --check
node .\wheel-patch\apply.mjs D:\airhand-source
node .\wheel-patch\apply.mjs D:\airhand-source --remove

# 补丁应用、重复执行、撤销、接口改变和用户修改保护的测试。
# 需要一个同时包含 v0.4.0 与 origin/main 的 Airhand Git 仓库。
node .\wheel-patch\test-patcher.mjs <包含v0.4.0和origin/main的Airhand仓库路径>
```

`apply.mjs` 将兼容层、设置和测试复制到源码，只通过少量明确的锚点接入上游。它会检查补丁内容指纹；维护工具内容更新后，请先撤销旧补丁或使用新的上游检出目录。

Android 设备回归用例也在工具中，随补丁写入 `src/androidTest`。它构造真实 Android MotionEvent，通过 RemoteView 观察输出协议 JSON，检查特殊滚轮、原生滚轮、方向、按钮、手指、禁用状态、编辑和只读模式。先在源码 `android` 目录构建 debug 主程序和测试 APK，再安装到**专用测试设备或模拟器**并运行：

```powershell
.\gradlew.bat :app:assembleDebug :app:assembleDebugAndroidTest
adb -s emulator-5554 install -r <debug主程序.apk>
adb -s emulator-5554 install -r <debug测试程序.apk>
adb -s emulator-5554 shell am instrument -w app.airhand.android.wheelpatch.debug.test/app.airhand.android.wheelpatch.WheelPatchInstrumentation
```

复用已提取原生库时，Gradle 需加 `-x :app:cargoBuild`；Windows 路径检查可能还需 `'-Pandroid.overridePathCheck=true'`。模拟器结果不能代替蓝牙鼠标和真实远控连接验收。

## 平板不生效时收集事件

在补丁设置里开启“输入诊断”，重新进入远控会话。通过 USB 调试连接平板，先运行下面的命令，再只移动/点击鼠标、向上与向下各滚几格，最后手指滑动一次：

```powershell
adb -s <平板序列号> logcat -v time -s AirhandWheelPatch:I
```

诊断仅写本地 Android 日志，每次会话最多记录前 120 个触摸事件，包含坐标、工具类型、来源和滚动轴；不会自动发送到外部。测试后关闭。日志可以确认本机到底属于哪种事件形态，再有依据地修正规则。

## 来源与许可

上游仓库：`https://github.com/sqlpxc/airhand`，MIT 许可，版权归 sqlpxc。行为研究参考了公开的 Huawei 外接鼠标事件讨论 `https://github.com/rustdesk/rustdesk/pull/17231`；补丁代码独立实现，未拷贝 RustDesk 或 ToDesk 代码。本目录以 MIT 许可提供，见 LICENSE。验证的具体版本和结果见 VALIDATION.md。
