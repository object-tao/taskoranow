import SwiftUI

enum Scope: Equatable {
    case today, past, inbox, forecast, flagged, available, done, project(String), tag(String), custom(String)
    func rows(_ board:Board, date:String) -> [ActionItem] {
        switch self {
        case .tag(let id),.custom(let id):
            let group: [Perspective]
            if case .tag = self { group=board.tags } else { group=board.perspectives }
            let tasks=Dictionary(uniqueKeysWithValues:board.tasks.map { ($0.id,$0) })
            return group.first(where:{$0.id==id})?.ids.compactMap { tasks[$0] } ?? []
        case .done: return board.tasks.filter(\.done).sorted { $0.completed > $1.completed }
        default: break
        }
        return board.tasks.filter { row in
            guard row.remaining else { return false }
            switch self {
            case .today: return row.today
            case .past: return [row.plan,row.deadline].contains { !$0.isEmpty && String($0.prefix(10)) < Dates.key() }
            case .inbox: return row.project.isEmpty
            case .forecast: return row.dates.contains(date)
            case .flagged: return row.flagged
            case .available: return row.available
            case .project(let id): return row.project==id
            default: return false
            }
        }
    }
}

struct ActionList: View {
    @EnvironmentObject var store: Workspace
    @Environment(\.dismiss) private var dismiss
    let scope: Scope
    @State private var day = Date()
    @State private var calendar = false
    @State private var availableOnly = false
    private var key: String { Dates.key(day) }
    private var project: GroupItem? {
        guard case .project(let id) = scope else { return nil }
        return store.board.projects.first { $0.id==id }
    }
    private var planned: String {
        if scope == .forecast { return key }
        return scope == .today ? Dates.key() : ""
    }
    var body: some View {
        let all = scope.rows(store.board,date:key)
        let rows = availableOnly ? all.filter(\.available) : all
        let late = scope == .today ? rows.filter { $0.isLate } : []
        let lateIDs = Set(late.map(\.id))
        let other = rows.filter { !lateIDs.contains($0.id) }
        List {
            if scope == .forecast { dateStrip }
            if scope != .done {
                VStack(spacing:10) {
                    if scope == .today { TodayCard(count:all.count) }
                    FilterBar(availableOnly:$availableOnly)
                }
                .listRowInsets(EdgeInsets(top:12,leading:14,bottom:12,trailing:14))
                .listRowBackground(Color.clear)
            }
            if !late.isEmpty {
                Section { ForEach(late) { TaskRow(item:$0) } } header: { Text("已逾期 · \(late.count)").foregroundStyle(Color.signal) }
            }
            if !other.isEmpty {
                Section {
                    ForEach(other) { TaskRow(item:$0,showDepth:project != nil) }
                } header: {
                    Text((scope == .forecast ? Dates.formatter("M月d日 EEEE").string(from:day) : scope == .today ? "今日安排" : "事项") + " · \(other.count)")
                }
            }
            if rows.isEmpty {
                ContentUnavailableView(scope == .today ? "今天的清单已清空" : "暂无事项",systemImage:"checkmark.circle",
                    description:Text(availableOnly ? "切回全部待办查看其他事项。" : "下拉同步，或点右下角添加事项。"))
                    .listRowBackground(Color.clear)
            }
            if scope != .today { SyncFootnote().listRowBackground(Color.clear) }
        }
        .listSectionSpacing(14)
        .scrollContentBackground(.hidden).background(Color.sheetPaper)
        .refreshable { await store.sync() }
        .safeAreaInset(edge:.bottom) { Color.clear.frame(height:56).allowsHitTesting(false) }
        .overlay(alignment:.bottomTrailing) {
            if scope != .done && scope != .past {
                AddButton { store.editor = .newTask(project:project?.id ?? "",planned:planned) }
            }
        }
        .toolbar {
            if let project {
                ToolbarItem(placement:.topBarTrailing) {
                    Button("编辑项目",systemImage:"ellipsis.circle") { store.editor = .group(project) }
                }
            }
        }
        .onChange(of:project?.id) { old,new in if old != nil && new == nil { dismiss() } }
        .sheet(isPresented:$calendar) {
            NavigationStack {
                DatePicker("预测日期",selection:$day,displayedComponents:.date).datePickerStyle(.graphical).padding()
                    .toolbar { Button("完成"){calendar=false} }
            }.presentationDetents([.medium,.large])
        }
    }

    private var dateStrip: some View {
        VStack(spacing:14) {
            HStack {
                Button { day=Dates.shift(day,-7) } label: { Image(systemName:"chevron.left") }
                Spacer()
                Button(Dates.formatter("yyyy年 M月").string(from:day)) { calendar=true }.bold()
                Spacer()
                Button("今天"){day=Date()}
                Button {day=Dates.shift(day,7)} label: {Image(systemName:"chevron.right").padding(.leading,8)}
            }
            HStack(spacing:2) {
                ForEach(-3...3,id:\.self) { offset in
                    let date=Dates.shift(day,offset)
                    let dateKey=Dates.key(date)
                    let count=store.board.tasks.filter{$0.remaining && $0.dates.contains(dateKey)}.count
                    Button { day=date } label: {
                        VStack(spacing:6) {
                            Text(Dates.formatter("EEEEE").string(from:date)).font(.caption)
                            Text(Dates.formatter("d").string(from:date)).font(.headline)
                            Text(count>0 ? "\(count)" : "·").font(.caption2)
                        }.frame(maxWidth:.infinity).padding(.vertical,9)
                        .foregroundStyle(offset==0 ? Color.white : Color.primary)
                        .background(offset==0 ? Color.solidBrand : Color.clear,in:Capsule())
                    }
                }
            }
        }.buttonStyle(.plain).padding(.vertical,4)
    }
}

struct AddButton: View {
    let add: () -> Void
    var body: some View {
        Button(action:add) {
            Image(systemName:"plus").font(.title2.weight(.semibold)).foregroundStyle(.white)
                .frame(width:54,height:54).background(Color.solidBrand,in:RoundedRectangle(cornerRadius:16))
                .shadow(color:Color.solidBrand.opacity(0.25),radius:9,y:4)
        }.padding(.trailing,22).padding(.bottom,14).accessibilityLabel("添加事项")
    }
}

struct SyncFootnote: View {
    @EnvironmentObject var store: Workspace
    var body: some View {
        Label(store.status,systemImage:store.pending ? "icloud.and.arrow.up" : "arrow.triangle.2.circlepath")
            .font(.caption).foregroundStyle(Color.muted)
    }
}

struct TodayCard: View {
    @EnvironmentObject var store: Workspace
    let count:Int
    var body: some View {
        let done=store.board.tasks.filter{$0.done && $0.completed==Dates.key()}.count
        let total=count+done
        let rate=total == 0 ? 0.0 : Double(done)/Double(total)
        VStack(alignment:.leading,spacing:16) {
            HStack {
                Text(Dates.formatter("M月d日  EEEE").string(from:Date())).fontWeight(.medium)
                Spacer()
                Text(store.status).lineLimit(2)
            }.foregroundStyle(Color.muted).font(.subheadline)
            HStack(spacing:14) {
                HStack(alignment:.firstTextBaseline,spacing:5) {
                    Text("\(count)").font(.system(.title2,design:.serif,weight:.semibold)).foregroundStyle(Color.ink)
                    Text("个行动待完成")
                }
                GeometryReader { bounds in
                    ZStack(alignment:.leading) {
                        Capsule().fill(Color.selected)
                        Capsule().fill(Color.slateBlue).frame(width:bounds.size.width*CGFloat(rate))
                    }
                }.frame(height:5)
                Text("\(Int((rate*100).rounded()))%").monospacedDigit()
            }
            .font(.footnote).foregroundStyle(Color.muted).padding(.horizontal,16).padding(.vertical,12)
            .background(Color.canvas,in:RoundedRectangle(cornerRadius:12))
            .overlay(RoundedRectangle(cornerRadius:12).stroke(Color.rule))
            .accessibilityElement(children:.combine).accessibilityValue("今日完成 \(done) 项")
        }
    }
}

struct FilterBar: View {
    @Binding var availableOnly:Bool
    var body: some View {
        HStack(spacing:22) {
            ForEach([false,true],id:\.self) { available in
                let selected=availableOnly==available
                Button { availableOnly=available } label: {
                    Text(available ? "可执行" : "全部待办")
                        .font(.subheadline.weight(selected ? .semibold : .regular))
                        .foregroundStyle(selected ? Color.ink : Color.muted)
                        .frame(minHeight:44)
                        .overlay(alignment:.bottom) {
                            if selected { Rectangle().fill(Color.brand).frame(height:2) }
                        }
                }.buttonStyle(.plain).accessibilityAddTraits(selected ? .isSelected : [])
            }
            Spacer()
        }.background(alignment:.bottom) { Rectangle().fill(Color.rule).frame(height:1) }
    }
}

extension ActionItem {
    var isLate: Bool { remaining && Dates.overdue(deadline) }
    var missedPlan: Bool { remaining && !isLate && !plan.isEmpty && String(plan.prefix(10)) < Dates.key() }
}

struct TaskRow: View {
    @EnvironmentObject var store: Workspace
    let item: ActionItem
    var showDepth=false
    private var subtitle:String {
        var parts = [store.board.project(item.project)]
        if item.estimate>0 { parts.append(String(item.estimate) + " 分钟") }
        return parts.joined(separator:"  ·  ")
    }
    private var checkColor:Color {
        if item.done { return .brand }
        if item.isLate { return .signal }
        return .slateBlue
    }
    var body: some View {
        HStack(alignment:.top,spacing:10) {
            Button {
                store.perform("toggle",item)
            } label: {
                Image(systemName:item.done ? "checkmark.circle.fill" : "circle")
                    .font(.title2).foregroundStyle(checkColor)
                    .frame(width:36,height:44)
            }.accessibilityLabel(item.done ? "重新打开" : "完成").disabled(item.dropped)
            Button { store.editor = .task(item) } label: {
                VStack(alignment:.leading,spacing:6) {
                    HStack(alignment:.firstTextBaseline) {
                        Text(item.title).font(.body.weight(.medium)).foregroundStyle(Color.ink).strikethrough(item.done).multilineTextAlignment(.leading)
                        Spacer(minLength:0)
                        if !item.unit.isEmpty { Image(systemName:"repeat").font(.caption).foregroundStyle(Color.muted) }
                        if item.flagged { Image(systemName:"flag.fill").foregroundStyle(Color.signal).font(.caption) }
                    }
                    HStack(spacing:7) {
                        Text(subtitle).lineLimit(2).layoutPriority(1)
                        if let first=item.labels.first {
                            Text(first + (item.labels.count>1 ? " +"+String(item.labels.count-1) : ""))
                                .lineLimit(1).padding(.horizontal,8).padding(.vertical,3)
                                .background(Color.soft,in:Capsule())
                                .accessibilityLabel(item.labels.joined(separator:"，"))
                        }
                    }.font(.caption).foregroundStyle(Color.muted)
                    if item.missedPlan {
                        Text("计划已过 · " + Dates.short(item.plan)).font(.caption.bold()).foregroundStyle(.orange)
                    }
                    if !item.deadline.isEmpty {
                        Text((item.isLate ? "已逾期 · " : "截止 ") + Dates.short(item.deadline)).font(.caption)
                            .foregroundStyle(item.isLate ? Color.signal : Color.muted)
                    } else if !item.plan.isEmpty && !item.missedPlan {
                        Text("计划 " + Dates.short(item.plan)).font(.caption).foregroundStyle(Color.muted)
                    }
                }.padding(.vertical,7).contentShape(Rectangle())
            }
        }.listRowBackground(item.isLate ? Color.blush : Color.sheetPaper).listRowSeparatorTint(Color.rule)
        .buttonStyle(.plain).padding(.leading,showDepth ? CGFloat(min(item.depth,4)*12) : 0)
        .swipeActions(edge:.leading) {
            Button(item.marked ? "取消标记" : "标记",systemImage:"flag"){store.perform("flag",item)}.tint(Color.signal)
        }
        .swipeActions(edge:.trailing,allowsFullSwipe:false) {
            Button("明天",systemImage:"sunrise"){store.perform("plan",item,date:Dates.key(Dates.shift(Date(),1)))}.tint(Color.slateBlue)
            Button("今天",systemImage:"sun.max"){store.perform("plan",item,date:Dates.key())}.tint(Color.solidBrand)
        }
        .contextMenu {
            Button("添加子任务",systemImage:"plus"){store.editor = .newTask(project:item.project,parent:item.id)}
            Button("编辑",systemImage:"pencil"){store.editor = .task(item)}
        }
    }
}
