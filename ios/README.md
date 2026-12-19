# 序事 · iPhone 与 Apple Watch

这个 Xcode 工程同时包含原生 iPhone 客户端、可独立联网的 Apple Watch 客户端和「今日剩余」表盘组件。最低部署版本为 iOS 17、watchOS 10。请使用支持你的实际系统版本的 Xcode，并使用自己已有的序事账号登录。安装包中不包含账号、密码或生产数据。

## 在自己的设备上安装

1. 在 Mac 上解压 TaskoraNow-Xcode.zip，保留整个目录，打开 TaskoraNow.xcodeproj。打包好的工程无需安装 Node 或 XcodeGen。
2. Xcode → Settings → Apple Accounts 添加自己的 Apple 账号。iPhone 和 Apple Watch 先完成配对，连接并解锁 iPhone，信任 Mac。根据 Xcode 的提示在两台设备的「设置 → 隐私与安全性 → 开发者模式」打开开发者模式并重启。保持手机和手表在附近。
3. 点击蓝色项目图标，在 TARGETS 依次选择 TaskoraNow、TaskoraWatch、TodayCount，Signing & Capabilities 勾选 Automatically manage signing，选同一个 Team。为避免标识冲突，在 PROJECT → TaskoraNow → Build Settings 搜索 TASKORA_ID，将值统一改为自己的唯一标识，例如 com.yourname.taskoranow。三项标识、配对关系与表盘共享组将一起更新。不要分别改写三个 Bundle Identifier。更新时保持标识和团队不变。
4. 顶部选 TaskoraNow 和 iPhone，按 ⌘R。再选 TaskoraWatch 和配对的手表，按 ⌘R。首次运行按设备提示信任开发者。若 Xcode 未显示手表，在 Window → Devices and Simulators 检查连接及系统支持文件。
5. 分别在两端使用与网页相同的账号登录，第一次同步需要联网。手表输入框可用系统听写。两端独立保存会话，在手表退出不会退出手机。
6. 长按支持复杂功能的表盘，轻点「编辑」，选择圆形、矩形或行内位置，添加「序事 → 今日剩余」。计数来自手表最近一次同步，刷新由系统调度。显示「–」时请打开手表应用检查同步和签名。
7. 在网页新建一条计划今天的测试任务，打开手表并同步，在手表点圆圈，等待撤销窗口结束且显示已同步，再在手机下拉刷新核对。真机验证完成前，先用测试任务试用。

免费 Personal Team 的描述文件有效期为 7 天，到期后重新连接并用相同工程、团队和标识按 ⌘R。请先确认本机修改已同步，不要直接卸载有待同步任务的应用。详见 [Apple 个人设备测试说明](https://developer.apple.com/help/account/basics/about-your-developer-account) 和 [Xcode 真机运行说明](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)。

## 手表使用

- 首页上方是今日进度和今日待办，下方是过去。昨天计划、今天截止的任务仅在今日出现一次。表盘仅统计今日待办数。
- 点圆圈完成，6 秒内可以撤销最近一次完成。点标题查看详情、改期。完成父任务会同时完成子任务。已逾期显示红色，计划已过显示琥珀色。没有推送或振动提醒。
- 点右上角加号输入或听写到收件箱，默认不安排日期。列表下方可进入收件箱、已标记和未来七天（含今天）。
- 首次同步后可以离线查看和操作。回到前台或点同步按钮上传。设备离线、休眠或登录过期时，其他设备可能暂时看不到新操作。请重新打开并等待同步成功。离线完成重复任务后，下一次任务在同步成功后生成。冲突会提示核对，不会自动覆盖其他端的改期。
- 未同步时不要卸载。测试数据仅可在 Debug 模拟器中用 --preview 参数展示。

## iPhone 使用

- 底部可切换今日、收件箱、预测、项目、透视。右下角加号快速录入，今日和预测自动使用当前选择的计划日。收件箱默认不指定日期。
- 点圆圈完成，点标题编辑。向右滑动标记，向左滑动安排到今天或明天。长按添加子任务。计划日期与截止日期互相独立。
- 项目按文件夹展开，右侧为剩余任务数。左滑编辑或删除项目和文件夹。删除项目时保留任务，删除文件夹时直属内容移到上级。
- 自定义透视在网页端定义，手机读取规则。手机支持标签筛选、重复任务、预计用时、任务搜索和备注。
- 下拉刷新或点头像手动同步。登录后本机保存该账号的离线副本。联网回到前台、修改后以及停留前台时定期同步。会话到期需联网重新登录。不在后台持续运行。退出登录会清除本机凭据，本机副本留给同一账号下次登录。
- 删除任务会连同子任务一起删除，云端同步后附件无法恢复。首次使用建议在网页端导出一次 JSON 备份，附件需单独保存。
- 本版尚不包含推送、附件管理、网页端的透视规则编辑或完整回顾功能。

## 从仓库生成工程

在 Mac 上安装 Xcode、Node.js 24 和 XcodeGen，在仓库根目录运行以下命令。

```sh
bash ios/generate.sh
open ios/TaskoraNow.xcodeproj
```

网页版与手机共用 public/model.js 和 public/merge.js。每次修改共享逻辑或 ios/mobile.js 后重新生成工程。构建时打包本地脚本，JavaScriptCore 不加载远端代码。通过 npm test 执行共享和手机任务规则测试，在 Xcode 中用 ⌘U 运行原生测试。

GitHub Actions 的 iPhone 工作流会编译 iPhone、手表和表盘组件，执行 iPhone 模拟器测试并生成预览。调试模拟器可用 --preview 启动内置样例，真机及 Release 构建不包含此入口。CI 产生的未签名 IPA 不能直接安装到手机。
