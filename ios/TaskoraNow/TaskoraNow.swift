import SwiftUI

extension Color {
    static let pine = Color(red:0.18,green:0.43,blue:0.34)
    static let sage = Color(red:0.43,green:0.63,blue:0.49)
    static let paper = Color(uiColor: .systemGroupedBackground)
}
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
    var body: some Scene {
        WindowGroup {
            Group {
                if let ticket = store.ticket {
                    Home().id(ticket.owner)
                } else { Login() }
            }
            .environmentObject(store)
            .environment(\.locale,Locale(identifier:"zh_CN"))
            .tint(.pine)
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
    var body: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:22) {
                Image(systemName:"checklist").font(.largeTitle).foregroundStyle(.white)
                    .frame(width:64,height:64).background(Color.pine,in:RoundedRectangle(cornerRadius:18))
                Text("序事").font(.system(size:40,weight:.bold,design:.serif))
                Text("把事情想清楚").font(.title3).foregroundStyle(.secondary)
                VStack(spacing:0) {
                    TextField("邮箱",text:$email).keyboardType(.emailAddress).textContentType(.username)
                        .textInputAutocapitalization(.never).autocorrectionDisabled().padding()
                    Divider().padding(.horizontal)
                    SecureField("密码",text:$password).textContentType(.password).padding()
                }.background(.background,in:RoundedRectangle(cornerRadius:16))
                Button {
                    Task { await store.login(email,password); password = "" }
                } label: {
                    Text(store.busy ? "正在登录…" : "登录").bold().frame(maxWidth:.infinity).padding(.vertical,8)
                }.buttonStyle(.borderedProminent).disabled(store.busy || email.isEmpty || password.isEmpty)
                Text("使用 taskoranow.com 的邮箱和密码，登录后自动同步你的任务。")
                    .font(.footnote).foregroundStyle(.secondary)
            }.padding(28).padding(.top,60)
        }.background(Color.paper)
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
            .navigationTitle("账户与同步")
            .toolbar { Button("完成"){ dismiss() } }
            .confirmationDialog("退出登录？",isPresented:$confirming,titleVisibility:.visible) {
                Button("退出登录",role:.destructive) { store.lock() }
            } message: { Text(store.pending ? "仍有修改未同步，重新登录同一账户后将继续同步。" : "下次使用需要重新登录。") }
        }
    }
}
