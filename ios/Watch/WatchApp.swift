import SwiftUI

@main struct WatchApp: App {
    @StateObject private var store=WatchStore()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            Group {
                if let account=store.ticket {
                    NavigationStack { WatchHome() }.id(account.owner)
                } else { WatchLogin() }
            }
            .environmentObject(store)
            .environment(\.locale,Locale(identifier:"zh_CN"))
            .alert("序事",isPresented:Binding(get:{store.message != nil},set:{if !$0 {store.message=nil}})) {
                Button("好") { store.message=nil }
            } message: { Text(store.message ?? "") }
            .task(id:phase) {
                while phase == .active && !Task.isCancelled {
                    await store.sync()
                    try? await Task.sleep(for:.seconds(45))
                }
            }
        }
    }
}

struct WatchLogin:View {
    @EnvironmentObject var store:WatchStore
    @State private var email=""
    @State private var password=""
    var body:some View {
        ScrollView {
            VStack(alignment:.leading,spacing:9) {
                Label("序事",systemImage:"checklist").font(.title3.bold()).foregroundStyle(.cyan)
                TextField("邮箱",text:$email)
                SecureField("密码",text:$password)
                Button(store.busy ? "登录中":"登录") {
                    Task { await store.login(email,password); password="" }
                }.disabled(store.busy || email.isEmpty || password.isEmpty).tint(.blue)
                Text("使用网页端账号").font(.caption2).foregroundStyle(.secondary)
            }
        }
    }
}

private struct WatchHome: View {
    @EnvironmentObject var store:WatchStore
    @State private var capture=false
    @State private var signingOut=false
    var body:some View {
        let rows=store.cache.rows, key=Dates.key()
        let today=rows.filter{$0.today(key)}, past=rows.filter{$0.past(key)}
        List {
            Section {
                if store.cache.lastSync==nil && today.isEmpty {
                    Button(store.status) { Task { await store.sync() } }
                } else if today.isEmpty { Label("今日已清空",systemImage:"checkmark.circle").foregroundStyle(.mint) }
                WatchRows(rows:today)
            } header: {
                let done=store.cache.completed(key)
                VStack(alignment:.leading,spacing:3) {
                    Text("今日 · 剩余 \(today.count)").foregroundStyle(.cyan)
                    if done+today.count>0 {
                        ProgressView(value:Double(done),total:Double(done+today.count)).tint(.cyan)
                            .accessibilityLabel("今日完成 \(done) 项")
                    }
                }
            }
            Section {
                if past.isEmpty { Text("没有遗留事项").foregroundStyle(.secondary) }
                WatchRows(rows:past)
            } header: { Text("过去 · \(past.count)").foregroundStyle(.orange) }
            Section {
                Button { capture=true } label: { Label("快速记录",systemImage:"plus.circle") }.tint(.cyan)
                NavigationLink { WatchList(title:"收件箱",filter:{ $0.project.isEmpty }) }
                    label: { Label("收件箱",systemImage:"tray") }
                NavigationLink { WatchList(title:"已标记",filter:{ $0.flagged }) }
                    label: { Label("已标记",systemImage:"flag") }
                NavigationLink { WatchForecast() } label: { Label("未来七天",systemImage:"calendar") }
                Button { Task { await store.sync() } } label: {
                    VStack(alignment:.leading) {
                        Label(store.status,systemImage:"arrow.triangle.2.circlepath")
                        if !store.cache.queue.isEmpty { Text("待同步 \(store.cache.queue.count) 项").font(.caption2) }
                    }
                }.disabled(store.busy)
                Button("退出登录",role:.destructive) { signingOut=true }
            }
        }
        .navigationTitle("序事")
        .toolbar {
            ToolbarItem(placement:.topBarTrailing) {
                Button { capture=true } label: { Image(systemName:"plus") }.accessibilityLabel("快速记录")
            }
        }
        .sheet(isPresented:$capture) { QuickCapture() }
        .confirmationDialog("退出登录？未同步操作会保留在本机。",isPresented:$signingOut) {
            Button("退出登录",role:.destructive) { store.logout() }
        }
        .undoBar()
    }
}

private struct WatchForecast: View {
    @EnvironmentObject var store:WatchStore
    var body: some View {
        List(0..<7,id:\.self) { offset in
            let date=Dates.shift(Date(),offset), key=Dates.key(date)
            let title=offset==0 ? "今天" : Dates.formatter("M/d E").string(from:date)
            NavigationLink { WatchList(title:title,filter:{ $0.scheduled(key) }) } label: {
                HStack {
                    Text(title)
                    Spacer()
                    Text("\(store.cache.rows.filter{$0.scheduled(key)}.count)").foregroundStyle(.cyan)
                }
            }
        }.navigationTitle("未来七天")
    }
}

private struct WatchList:View {
    @EnvironmentObject var store:WatchStore
    let title:String
    let filter:(WatchItem)->Bool
    var body:some View {
        let rows=store.cache.rows.filter(filter)
        List {
            if rows.isEmpty { Text("暂无事项").foregroundStyle(.secondary) }
            WatchRows(rows:rows)
        }.navigationTitle(title).undoBar()
    }
}

private struct WatchRows:View {
    @EnvironmentObject var store:WatchStore
    let rows:[WatchItem]
    var body:some View {
        ForEach(rows) { row in
            let late=Dates.overdue(row.due)
            let missed = !row.plan.isEmpty && String(row.plan.prefix(10))<Dates.key()
            HStack(spacing:4) {
                Button {
                    store.enqueue(WatchCommand("complete",row,date:Dates.key()))
                } label: {
                    Image(systemName:"circle").font(.title3).foregroundStyle(late ? Color.red : Color.cyan)
                        .frame(width:34,height:44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityLabel("完成 "+row.title)
                NavigationLink { WatchDetail(id:row.id) } label: {
                    VStack(alignment:.leading,spacing:3) {
                        Text(row.title).font(.body.weight(.medium)).lineLimit(2)
                        if late { Text("已逾期 · "+Dates.short(row.due)).foregroundStyle(Color.pink).font(.caption2) }
                        else if missed { Text("计划已过 · "+Dates.short(row.plan)).foregroundStyle(.orange).font(.caption2) }
                        else { Text(row.due.isEmpty ? row.group : "截止 "+Dates.short(row.due)).foregroundStyle(.secondary).font(.caption2) }
                    }
                }
            }.listRowBackground(RoundedRectangle(cornerRadius:16).fill(late ? Color(red:0.22,green:0.07,blue:0.09) : Color(white:0.13)))
        }
    }
}

private struct WatchDetail: View {
    @EnvironmentObject var store:WatchStore
    @Environment(\.dismiss) private var dismiss
    let id:String
    private func apply(_ op:String,_ row:WatchItem,_ days:Int=0) {
        if store.enqueue(WatchCommand(op,row,date:Dates.key(Dates.shift(Date(),days)))) { dismiss() }
    }
    var body:some View {
        ScrollView {
            if let row=store.cache.rows.first(where:{$0.id==id}) {
                VStack(alignment:.leading,spacing:7) {
                    Text(row.title).font(.headline)
                    Text(row.group).foregroundStyle(.cyan)
                    if !row.plan.isEmpty { Text("计划 "+Dates.short(row.plan)) }
                    if !row.start.isEmpty { Text("推迟至 "+Dates.short(row.start)) }
                    if !row.due.isEmpty { Text("截止 "+Dates.short(row.due)).foregroundStyle(Dates.overdue(row.due) ? Color.pink : Color.primary) }
                    if row.estimate>0 { Text(row.estimate.formatted()+" 分钟") }
                    if !row.note.isEmpty { Text(row.note).foregroundStyle(.secondary) }
                    Button("完成事项") { apply("complete",row) }.tint(.green)
                    Button("计划今天") { apply("plan",row) }
                    Button("计划明天") { apply("plan",row,1) }
                }.font(.footnote)
            } else { Text("事项已更新") }
        }
    }
}

private struct QuickCapture:View {
    @EnvironmentObject var store:WatchStore
    @Environment(\.dismiss) private var dismiss
    @State private var text=""
    var body:some View {
        let title=text.trimmingCharacters(in:.whitespacesAndNewlines)
        ScrollView {
            Text("记录到收件箱").font(.headline)
            TextField("输入或听写",text:$text)
            Button("保存") {
                let row=WatchItem(id:UUID().uuidString.lowercased(),title:title)
                if store.enqueue(WatchCommand("add",row)) { dismiss() }
            }.disabled(title.isEmpty || title.count>500).tint(.blue)
        }
    }
}

private struct UndoBar:ViewModifier {
    @EnvironmentObject var store:WatchStore
    func body(content:Content)->some View {
        content.safeAreaInset(edge:.bottom) {
            if store.undoToken != nil {
                Button("撤销完成") { store.undo() }.tint(.blue).background(.black,in:Capsule())
            }
        }
    }
}
private extension View {
    func undoBar()->some View { modifier(UndoBar()) }
}
