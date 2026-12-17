import SwiftUI

extension View {
    @MainActor func workspaceAlerts(_ store: Workspace) -> some View {
        alert("序事",isPresented:Binding(get:{ store.message != nil },set:{ if !$0 { store.message=nil } })) {
            Button("好") { store.message=nil }
        } message: { Text(store.message ?? "") }
    }
}

@main struct TaskoraNowApp: App {
    @StateObject private var store = Workspace()
    @Environment(\.scenePhase) private var phase
    init() {
        let nav = UINavigationBar.appearance()
        nav.largeTitleTextAttributes = [.foregroundColor:UIColor(Color.ink),
            .font:UIFont(name:"SongtiSC-Bold",size:34) ?? UIFont.boldSystemFont(ofSize:34)]
        nav.titleTextAttributes = [.foregroundColor:UIColor(Color.ink)]
    }
    var body: some Scene {
        WindowGroup {
            Group {
                if let ticket = store.ticket {
                    Home().id(ticket.owner)
                } else { Login() }
            }
            .environmentObject(store)
            .environment(\.locale,Locale(identifier:"zh_CN"))
            .tint(Color.brand)
            .workspaceAlerts(store)
            .task(id:phase) {
                while phase == .active && !Task.isCancelled {
                    if store.editor == nil { await store.sync() }
                    try? await Task.sleep(for:.seconds(30))
                }
            }
            .task(id:store.ticket?.owner) {
                if store.ticket != nil { await store.sync() }
            }
        }
    }
}

struct Login: View {
    @EnvironmentObject var store: Workspace
    @State private var email = ""
    @State private var password = ""
    @FocusState private var focus: Field?
    enum Field { case email, password }
    private func submit() {
        guard !store.busy else { return }
        guard !email.isEmpty, !password.isEmpty else { store.message = "请输入邮箱和密码"; return }
        focus = nil
        Task { await store.login(email,password); password = "" }
    }
    var body: some View {
        GeometryReader { proxy in
            ScrollView {
                VStack(spacing:28) {
                    BrandLockup()
                    VStack(alignment:.leading,spacing:20) {
                        VStack(alignment:.leading,spacing:8) {
                            Text("WELCOME BACK").font(.caption.bold()).tracking(2).foregroundStyle(Color.accentInk)
                            Text("欢迎回来").font(.system(.title,design:.serif,weight:.semibold))
                            Text("登录后继续梳理今天真正重要的事情。").font(.subheadline).foregroundStyle(Color.muted)
                        }
                        VStack(alignment:.leading,spacing:8) {
                            Text("邮箱").font(.subheadline.weight(.medium)).foregroundStyle(Color.muted)
                            TextField("name@example.com",text:$email)
                                .textContentType(.username).keyboardType(.emailAddress)
                                .textInputAutocapitalization(.never).autocorrectionDisabled()
                                .focused($focus,equals:.email).submitLabel(.next)
                                .onSubmit { focus = .password }.entryField()
                        }
                        VStack(alignment:.leading,spacing:8) {
                            Text("密码").font(.subheadline.weight(.medium)).foregroundStyle(Color.muted)
                            SecureField("输入密码",text:$password).textContentType(.password)
                                .focused($focus,equals:.password).submitLabel(.go)
                                .onSubmit { submit() }.entryField()
                        }
                        Button(action:submit) {
                            Text(store.busy ? "正在登录…" : "进入工作台").font(.headline)
                                .frame(maxWidth:.infinity,minHeight:50).foregroundStyle(.white)
                                .background(Color.solidBrand,in:RoundedRectangle(cornerRadius:12))
                                .shadow(color:Color.solidBrand.opacity(0.18),radius:10,y:6)
                        }.disabled(store.busy)
                        Link("在 taskoranow.com 创建账户",destination:URL(string:"https://taskoranow.com/#register")!)
                            .font(.footnote).frame(maxWidth:.infinity).foregroundStyle(Color.slateBlue)
                    }
                    .padding(26).frame(maxWidth:420)
                    .background(Color.sheetPaper,in:RoundedRectangle(cornerRadius:28))
                    .overlay(RoundedRectangle(cornerRadius:28).stroke(Color.rule))
                    .shadow(color:Color.solidBrand.opacity(0.12),radius:25,y:12)
                }
                .padding(20).frame(maxWidth:.infinity,minHeight:proxy.size.height)
            }.scrollDismissesKeyboard(.interactively)
        }.foregroundStyle(Color.ink).background(EntryBackdrop())
    }
}

enum Screen: String, CaseIterable, Identifiable {
    case today="今日", inbox="收件箱", forecast="预测", projects="项目", more="透视"
    var id:String { rawValue }
    var icon:String {
        switch self {
        case .today: "sun.max"
        case .inbox: "tray"
        case .forecast: "calendar"
        case .projects: "folder"
        case .more: "square.grid.2x2"
        }
    }
}

struct Home: View {
    @EnvironmentObject var store: Workspace
    @State private var screen = Screen.today
    @State private var settings = false
    @State private var searching = false
    var body: some View {
        TabView(selection:$screen) {
            ForEach(Screen.allCases) { tab in
                NavigationStack {
                    Group {
                        switch tab {
                        case .today: ActionList(scope:.today)
                        case .inbox: ActionList(scope:.inbox)
                        case .forecast: ActionList(scope:.forecast)
                        case .projects: Library(folder:"")
                        case .more: Perspectives()
                        }
                    }
                    .navigationTitle(tab.rawValue)
                    .toolbar {
                        ToolbarItem(placement:.topBarLeading) {
                            Button { settings = true } label: {
                                Image(systemName:store.pending ? "icloud.and.arrow.up" : "person.crop.circle")
                            }.accessibilityLabel("账户与同步")
                        }
                        ToolbarItemGroup(placement:.topBarTrailing) {
                            if store.previous != nil {
                                Button("撤销",systemImage:"arrow.uturn.backward"){ store.undo() }
                            }
                            Button("搜索",systemImage:"magnifyingglass"){ searching = true }
                        }
                    }
                }
                .tabItem { Label(tab.rawValue,systemImage:tab.icon) }.tag(tab)
            }
        }
        .sheet(item:$store.editor) { route in
            NavigationStack { Editor(route:route) }.workspaceAlerts(store)
        }
        .sheet(isPresented:$settings) { Account() }
        .sheet(isPresented:$searching) { Search() }
        .alert("两端修改了同一内容",isPresented:Binding(get:{store.conflict != nil && store.editor == nil && !settings && !searching},set:{_ in})) {
            Button("冲突处保留手机") { resolve("local") }
            Button("冲突处采用云端") { resolve("remote") }
            Button("稍后处理",role:.cancel) { store.conflict=nil }
        } message: {
            Text((store.conflict?.names.prefix(4).joined(separator:"\n") ?? "") + "\n其余修改将自动合并。")
        }
    }
    private func resolve(_ preference:String) {
        let choice=store.conflict
        store.conflict=nil
        Task { await store.sync(choice:choice,prefer:preference) }
    }
}

struct Account: View {
    @EnvironmentObject var store: Workspace
    @Environment(\.dismiss) var dismiss
    @State private var confirming = false
    var body: some View {
        NavigationStack {
            Form {
                Section("当前账户") { Text(store.ticket?.email ?? "") }
                Section {
                    Label(store.status,systemImage:"icloud")
                    Button("立即同步"){ Task { await store.sync(); if store.conflict != nil { dismiss() } } }
                        .disabled(store.busy)
                } footer: { Text("离线修改保存在本机，联网后打开应用会继续同步。") }
                Button("退出登录",role:.destructive) { confirming=true }
            }
            .workbookBackground()
            .navigationTitle("账户与同步")
            .toolbar { Button("完成"){ dismiss() } }
            .confirmationDialog("退出登录？",isPresented:$confirming,titleVisibility:.visible) {
                Button("退出登录",role:.destructive) { store.lock() }
            } message: { Text(store.pending ? "仍有修改未同步，重新登录同一账户后将继续同步。" : "下次使用需要重新登录。") }
        }
    }
}
