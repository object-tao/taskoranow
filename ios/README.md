# 序事 · iPhone

原生 SwiftUI 客户端，支持 iOS 17 及以上版本。使用 taskoranow.com 的现有账号，默认打开今日。安装包中不包含账号、密码或生产数据。

## 在 Mac 上安装到自己的 iPhone

1. 如果使用打包的 Xcode 工程，解压后保留整个文件夹，双击其中的 TaskoraNow.xcodeproj。无需安装 Node、Homebrew 或 XcodeGen。直接从 Git 仓库开发时，先看下方的生成说明。
2. 打开 Xcode 的 Settings → Accounts 或 Apple Accounts，添加自己的 Apple 账号。使用支持手机当前 iOS 版本的 Xcode。
3. 用数据线连接并解锁 iPhone，按提示信任电脑。如系统要求，在 iPhone 的「设置 → 隐私与安全性 → 开发者模式」开启开发者模式，重启后确认。
4. 在 Xcode 左栏点蓝色工程图标，选择 TARGETS 下的 TaskoraNow，打开 Signing & Capabilities。勾选 Automatically manage signing，Team 选择自己的团队或 Personal Team。若 Bundle Identifier 提示已被占用，改成自己唯一的标识，例如 com.yourname.taskoranow。后续更新保持标识和 Team 不变。
5. 顶部选 TaskoraNow 和连接的 iPhone，按 ⌘R。首次运行如提示开发者不受信任，按 iPhone 提示到「设置 → 通用 → VPN 与设备管理」信任自己的开发者证书。
6. 打开「序事」，使用网页账号登录。第一次同步需联网。新建一条测试事项，待显示「已同步」后在电脑网页查看。

免费 Personal Team 的描述文件有效期为 7 天，到期后重新连接并用相同工程、团队和标识按 ⌘R。请先确认本机修改已同步，不要直接卸载有待同步任务的应用。详见 [Apple 个人设备测试说明](https://developer.apple.com/help/account/basics/about-your-developer-account) 和 [Xcode 真机运行说明](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)。

## 日常使用

- 底部可切换今日、收件箱、预测、项目、透视。右下角加号快速录入，今日和预测自动使用当前选择的计划日。收件箱默认不指定日期。
- 点圆圈完成，点标题编辑。向右滑动标记，向左滑动安排到今天或明天。长按添加子任务。计划日期与截止日期互相独立。
- 项目按文件夹展开，右侧为剩余任务数。左滑编辑或删除项目和文件夹。删除项目时保留任务，删除文件夹时直属内容移到上级。
- 自定义透视在网页端定义，手机读取规则。手机支持标签筛选、重复任务、预计用时、任务搜索和备注。
- 下拉刷新或点头像手动同步。登录后本机保存该账号的离线副本。联网回到前台、修改后以及停留前台时定期同步。会话到期需联网重新登录。不在后台持续运行。退出登录会清除本机凭据，本机副本留给同一账号下次登录。
- 删除任务会连同子任务一起删除，云端同步后附件无法恢复。首次使用建议在网页端导出一次 JSON 备份，附件需单独保存。
- 本版尚不包含 Apple Watch、推送、附件管理、网页端的透视规则编辑或完整回顾功能。

## 从仓库生成工程

在 Mac 上安装 Xcode、Node.js 24 和 XcodeGen，在仓库根目录运行以下命令。

```sh
bash ios/generate.sh
open ios/TaskoraNow.xcodeproj
```

网页版与手机共用 public/model.js 和 public/merge.js。每次修改共享逻辑或 ios/mobile.js 后重新生成工程。构建时打包本地脚本，JavaScriptCore 不加载远端代码。通过 npm test 执行共享和手机任务规则测试，在 Xcode 中用 ⌘U 运行原生测试。

GitHub Actions 的 iPhone 工作流会编译设备目标，执行 iPhone 模拟器测试并生成预览。调试模拟器可用 --preview 启动内置样例，真机及 Release 构建不包含此入口。CI 产生的未签名 IPA 不能直接安装到手机。
