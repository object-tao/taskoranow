import SwiftUI

struct Library: View {
    @EnvironmentObject var store: Workspace
    @Environment(\.dismiss) private var dismiss
    let folder:String
    private var current:GroupItem? {store.board.folders.first{$0.id==folder}}
    var body: some View {
        let folders=store.board.folders.filter{$0.parent==folder}
        let projects=store.board.projects.filter{$0.parent==folder}
        List {
            if !folders.isEmpty {
                Section("文件夹") { ForEach(folders) { row in
                    NavigationLink { Library(folder:row.id).navigationTitle(row.name) } label: { GroupLabel(row:row) }
                        .swipeActions { edit(row) }
                } }
            }
            if !projects.isEmpty {
                Section("项目") { ForEach(projects) { row in
                    NavigationLink { ActionList(scope:.project(row.id)).navigationTitle(row.name) } label: { GroupLabel(row:row) }
                        .swipeActions { edit(row) }
                } }
            }
            if projects.isEmpty && folders.isEmpty {
                ContentUnavailableView("还没有项目",systemImage:"folder",description:Text("点击右上角的加号，新建项目或文件夹。")).listRowBackground(Color.clear)
            }
            SyncFootnote().listRowBackground(Color.clear)
        }
        .workbookBackground().refreshable { await store.sync() }
        .toolbar {
            ToolbarItem(placement:.topBarTrailing) {
                Menu {
                    Button("新建项目",systemImage:"list.bullet"){store.editor = .newGroup("project",parent:folder)}
                    Button("新建文件夹",systemImage:"folder.badge.plus"){store.editor = .newGroup("folder",parent:folder)}
                    if let current { edit(current) }
                } label: { Image(systemName:"plus.circle") }
            }
        }
        .onChange(of:current?.id) { old,new in if old != nil && new == nil { dismiss() } }
    }
    private func edit(_ row:GroupItem) -> some View {
        Button(row.type=="folder" ? "编辑文件夹" : "编辑项目",systemImage:"pencil"){ store.editor = .group(row) }.tint(Color.brand)
    }
}
struct GroupLabel: View {
    let row: GroupItem
    var body: some View {
        HStack {
            Image(systemName:row.type=="folder" ? "folder" : row.mode=="sequential" ? "arrow.right" : "list.bullet")
                .frame(width:26).foregroundStyle(Color.brand)
            Text(row.name).foregroundStyle(Color.ink)
            Spacer()
            if row.status != "active" {
                Text(["hold":"暂停","completed":"已完成","dropped":"已放弃"][row.status] ?? "").font(.caption).foregroundStyle(Color.muted)
            }
            Text("\(row.count)").monospacedDigit().foregroundStyle(Color.muted)
        }.padding(.vertical,5)
    }
}

struct Perspectives: View {
    @EnvironmentObject var store: Workspace
    var body: some View {
        List {
            Section {
                link("过去","clock.arrow.circlepath",.past,.slateBlue)
                link("已标记","flag.fill",.flagged,.signal)
                link("可执行","checklist",.available,.brand)
                link("已完成","checkmark.circle",.done,.secondary)
            }
            if !store.board.perspectives.isEmpty {
                Section("我的透视") {
                    ForEach(store.board.perspectives) { p in
                        link(p.name,"square.grid.2x2",.custom(p.id),.slateBlue)
                    }
                }
            }
            if !store.board.tags.isEmpty {
                Section("标签") {
                    ForEach(store.board.tags) { tag in
                        link(tag.name,"tag",.tag(tag.id),.slateBlue)
                    }
                }
            }
            SyncFootnote().listRowBackground(Color.clear)
        }.workbookBackground().refreshable { await store.sync() }
    }
    private func link(_ title:String,_ symbol:String,_ scope:Scope,_ color:Color) -> some View {
        NavigationLink {
            ActionList(scope:scope).navigationTitle(title)
        } label: {
            HStack {
                Image(systemName:symbol).foregroundStyle(color).frame(width:26)
                Text(title)
                Spacer()
                Text("\(scope.rows(store.board,date:Dates.key()).count)").foregroundStyle(Color.muted).monospacedDigit()
            }.padding(.vertical,4)
        }
    }
}

struct Search: View {
    @EnvironmentObject var store: Workspace
    @Environment(\.dismiss) private var dismiss
    @State private var query=""
    var body: some View {
        NavigationStack {
            List {
                ForEach(store.board.tasks.filter{ item in
                    !query.isEmpty && ([item.title,item.note,store.board.project(item.project)] + item.labels)
                        .joined(separator:" ").localizedCaseInsensitiveContains(query)
                }) { item in
                    Button {
                        dismiss()
                        Task { try? await Task.sleep(for:.milliseconds(400));store.editor = .task(item) }
                    } label: {
                        VStack(alignment:.leading) {
                            Text(item.title).strikethrough(item.done)
                            Text(store.board.project(item.project)).font(.caption).foregroundStyle(Color.muted)
                        }
                    }
                }
            }
            .workbookBackground().navigationTitle("搜索")
            .searchable(text:$query,placement:.navigationBarDrawer(displayMode:.always),prompt:"任务、备注、项目或标签")
            .toolbar { Button("关闭"){dismiss()} }
        }
    }
}
