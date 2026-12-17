import SwiftUI

struct EditorRoute: Identifiable {
    var id = UUID()
    var type = "task"
    var itemID = "", raw = "", name = "", parent = "", project = "", mode = "parallel"
    var note = "", tags = "", planned = "", due = "", start = "", unit = "", from = "schedule"
    var interval = 1, estimate = 0
    var marked = false
    static func newTask(project:String="",parent:String="",planned:String="") -> Self {
        Self(parent:parent,project:project,planned:planned)
    }
    static func newGroup(_ type:String,parent:String) -> Self { Self(type:type,parent:parent) }
    static func group(_ item:GroupItem) -> Self {
        Self(type:item.type,itemID:item.id,raw:item.raw,name:item.name,parent:item.parent,mode:item.mode)
    }
    static func task(_ item:ActionItem) -> Self {
        Self(itemID:item.id,raw:item.raw,name:item.title,parent:item.parent,project:item.project,
             note:item.note,tags:item.tags.joined(separator:"，"),planned:item.planned,due:item.due,
             start:item.start,unit:item.unit,from:item.from,interval:item.interval,estimate:item.estimate,marked:item.marked)
    }
    var payload: [String:Any] {
        let names = tags.components(separatedBy:CharacterSet(charactersIn:",，")).map{$0.trimmingCharacters(in:.whitespaces)}.filter{!$0.isEmpty}
        return ["type":type,"id":itemID,"raw":raw,"op":"save","name":name,"title":name,"project":project,
                "parent":parent,"note":note,"tags":names,"marked":marked,"mode":mode,"planned":planned,
                "due":due,"start":start,"estimate":estimate,"unit":unit,"interval":interval,"from":from]
    }
}
struct Editor: View {
    @EnvironmentObject var store: Workspace
    @Environment(\.dismiss) private var dismiss
    @FocusState private var focus:Bool
    @State private var draft:EditorRoute
    @State private var confirm=false
    init(route:EditorRoute) { _draft=State(initialValue:route) }
    private var isTask:Bool { draft.type=="task" }
    private var isNew:Bool { draft.itemID.isEmpty }
    private var noun:String { isTask ? "事项" : draft.type=="project" ? "项目" : "文件夹" }
    var body: some View {
        Form {
            Section {
                TextField(noun+"名称",text:$draft.name,axis:.vertical).focused($focus).font(.headline)
                if isTask {
                    Toggle(isOn:$draft.marked) { Label("标记",systemImage:"flag").foregroundStyle(Color.signal) }
                }
            }
            if isTask { taskFields } else { groupFields }
            if !isNew {
                Section {
                    Button("删除"+noun,role:.destructive) { confirm=true }
                        .confirmationDialog("删除「"+draft.name+"」？",isPresented:$confirm,titleVisibility:.visible) {
                            Button("确认删除",role:.destructive) {
                                if store.change(["type":draft.type,"id":draft.itemID,"op":"delete","raw":draft.raw]) { dismiss() }
                            }
                        } message: {
                            Text(isTask ? "子任务也会删除，同步后附件无法恢复。" :
                                  draft.type=="folder" ? "子文件夹和项目移到上一级，任务将保留。" : "任务和子任务移回收件箱。")
                        }
                }
            }
        }
        .workbookBackground()
        .navigationTitle((isNew ? "新建" : "编辑")+noun).navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement:.cancellationAction) { Button("取消"){dismiss()} }
            ToolbarItem(placement:.confirmationAction) {
                Button("保存"){ if store.change(draft.payload) { dismiss() } }
                    .disabled(draft.name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
            }
        }
        .onAppear { focus = isNew }
        .interactiveDismissDisabled()
    }
    @ViewBuilder private var taskFields: some View {
        let blocked = store.board.descendants(draft.itemID,in:store.board.tasks.map{($0.id,$0.parent)})
        Section {
            Picker("项目",selection:Binding(get:{draft.project},set:{ draft.project=$0;draft.parent="" })) {
                Text("收件箱").tag("")
                ForEach(store.board.projects) { Text($0.path).tag($0.id) }
            }
            Picker("父任务",selection:$draft.parent) {
                Text("无").tag("")
                ForEach(store.board.tasks.filter{$0.project==draft.project && (isNew || !blocked.contains($0.id))}) {
                    Text($0.title).tag($0.id)
                }
            }
            TextField("标签，用逗号分隔",text:$draft.tags)
        }
        Section("日期") {
            DateField(label:"计划",value:$draft.planned)
            DateField(label:"推迟至",value:$draft.start)
            DateField(label:"截止",value:$draft.due)
        }
        Section {
            Picker("重复",selection:$draft.unit) {
                Text("不重复").tag("")
                Text("每天").tag("day")
                Text("工作日").tag("weekday")
                Text("每周").tag("week")
                Text("每月").tag("month")
            }
            if !draft.unit.isEmpty {
                Stepper("间隔 \(draft.interval) 个周期",value:$draft.interval,in:1...3660)
                Picker("重复依据",selection:$draft.from) {
                    Text("原计划").tag("schedule")
                    Text("完成日期").tag("completion")
                }
            }
            Stepper("预计 \(draft.estimate) 分钟",value:$draft.estimate,in:0...10080,step:5)
        }
        Section("备注") { TextField("添加备注",text:$draft.note,axis:.vertical).lineLimit(3...10) }
    }
    @ViewBuilder private var groupFields: some View {
        let blocked = store.board.descendants(draft.itemID,in:store.board.folders.map{($0.id,$0.parent)})
        Section {
            Picker("上级文件夹",selection:$draft.parent) {
                Text("顶层").tag("")
                ForEach(store.board.folders.filter{isNew || draft.type=="project" || !blocked.contains($0.id)}) {
                    Text($0.path).tag($0.id)
                }
            }
            if draft.type=="project" {
                Picker("执行方式",selection:$draft.mode) {
                    Text("并行").tag("parallel")
                    Text("顺序").tag("sequential")
                    Text("单动作清单").tag("single")
                }
            }
        }
    }
}

struct DateField: View {
    let label:String
    @Binding var value:String
    private var timed:Bool { value.contains("T") }
    private var format:DateFormatter { Dates.formatter(timed ? "yyyy-MM-dd'T'HH:mm" : "yyyy-MM-dd") }
    var body: some View {
        Toggle(label,isOn:Binding(get:{!value.isEmpty},set:{value=$0 ? Dates.key() : ""}))
        if !value.isEmpty {
            DatePicker(label,selection:Binding(get:{format.date(from:value) ?? Date()},set:{value=format.string(from:$0)}),
                       displayedComponents:timed ? [.date,.hourAndMinute] : [.date])
                .labelsHidden()
            Toggle("指定时间",isOn:Binding(get:{timed},set:{value=String(value.prefix(10))+($0 ? "T09:00" : "")}))
                .font(.subheadline).foregroundStyle(Color.muted)
        }
    }
}
