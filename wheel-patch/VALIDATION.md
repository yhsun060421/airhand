# 验证记录

验证日期：2026-11-27。补丁工具版本：1.0.0。

## 源码与产物

| 项目 | 结果 |
| --- | --- |
| 已构建的上游版本 | v0.4.0 |
| 上游提交 | `d9868a631f8b94d0142a00cb0e22fe41b9973cc3` |
| 另行验证补丁应用的 main 提交 | `3261ba6f74398f3f28eec0284260bb5968f7a986` |
| APK | `dist/Airhand-Wheel-d9868a63.apk` |
| 应用名称 / 包名 | Airhand Wheel / `app.airhand.android.wheelpatch` |
| versionName / versionCode | `0.4.0-wheelpatch.1` / `40099` |
| minSdk / targetSdk | 24 / 35 |
| ABI | arm64-v8a、armeabi-v7a、x86_64 |
| APK 字节数 | 17,358,956 |
| APK SHA-256 | `54a70c5960a033b8ace0b9bdfe1b9ac11fa3c89044831e820247b584cc370f6c` |
| 签名证书 SHA-256 | `1af9d0ba8f3150e99840c7252312c2d3602afe64612443c98014398b3d0969b9` |

APK 通过 apksigner 验证，使用 v2 签名、RSA 3072 位密钥。后续覆盖安装必须继续使用当前 `.signing/wheelpatch.jks`。该密钥不包含在公开源码归档内，需要单独备份。

## 已完成检查

- 补丁工具的 5 项 Node 测试通过：v0.4.0 和 main 上的检查、应用、重复执行、精确恢复；未知接口停止；补丁内容更新检测；撤销保护用户后续修改。
- release 单元测试共 19 个测试套件、152 项测试，0 失败、0 错误；其中包含新增的 7 项滚轮解码测试。
- Android 34、x86_64 模拟器上的 instrumentation 通过。构造真实 MotionEvent，经 RemoteView 检查发出的协议 JSON，覆盖特殊滚轮、原生滚轮、反转方向、鼠标按钮、真实手指、兼容关闭、编辑状态和只读会话。
- `testReleaseUnitTest`、`lintRelease`、`assembleRelease` 成功。Lint 为 0 errors、27 warnings；警告来自依赖更新建议及上游资源、图标等检查，未报告新增补丁文件警告。
- 签名后的 release APK 在模拟器安装成功，并进入首页和设置界面，设置列表中可见 Huawei tablet wheel compatibility。
- 最终 `apply.mjs --check` 确认已应用补丁的 13 个文件校验值一致。

模拟器继续滚动检查设置时出现过 **System UI isn't responding**，因此没有把完整设置交互列为已通过。该现象来自模拟器的 System UI，不是证明平板会出现相同行为的依据。

本机单元测试报告位于 `../airhand/android/app/build/test-results/testReleaseUnitTest`，Lint 报告位于 `../airhand/android/app/build/reports/lint-results-release.txt`。这些构建中间文件不包含在工具源码归档中。

## 原生库来源

本次仅对精确 v0.4.0 提交使用已校验的官方 `Airhand_0.4.0_android.apk` 原生库；Java/Kotlin 客户端从带补丁的源码重新编译。官方 APK SHA-256 为：

`4eb308e636b3c7e0edc2d153a11eebf9bd59e5af67c029801fec36f71df0e999`

逐项核对本次 APK 中 `libairhand_android.so`，与该官方 APK 中对应文件的 SHA-256 一致：

| ABI | SHA-256 |
| --- | --- |
| arm64-v8a | `5a43ded4195c2f91af1ffab53a31ab0109728327ada4a42c6d27398ac2addf91` |
| armeabi-v7a | `2175343e6fe2299a23ee1352fa09698babf7f7df92d9310560dfb42f01665902` |
| x86_64 | `daa29bc3badf6356caa2f224879a370e39fdbeab4e79cceef3eae3d7f9373d56` |

未来版本应重新构建对应 Rust 核心。脚本拒绝将此快捷方式用于其他提交，也拒绝原生源码已修改的情况。本机尚未执行未来版本的完整 Rust 构建。

## 实机与兼容边界

**交付后的用户反馈：** Huawei MatePad 11.5S 用户随后表示“问题解决的很好”，并要求将修复开源给上游参考。此反馈独立于模拟器验证；维护者尚未自行连接该平板、实际蓝牙鼠标或真实电脑复测，亦未采集该平板的原始事件日志。模拟器测试验证已构造的事件和协议路径，不能证明所有同型号平板发出相同事件。

当前兼容规则只处理触摸屏来源、UNKNOWN 工具类型、单指、无按钮的事件序列。若平板将鼠标滚轮标记为 FINGER，需先用 README 中的输入诊断采样，再适配识别规则。48 dp 每格是可调初值，未经该平板标定。

main 的验证仅为补丁应用和撤销测试，未完成 main 的编译或运行验证。上游未来的 Android 输入、菜单、构建或协议变化可能要求维护；兼容检查通过也不能替代编译与实机验收。

源码 ZIP 只包含补丁工具、测试和文档，不包含上游源码、签名密钥、Android SDK 或构建缓存。按 README 安装构建环境后使用 `build.ps1 -Ref latest`；保留密钥，才能持续覆盖升级同一个客户端。
