import Foundation

struct WatchItem: Codable, Identifiable {
    let id: String
    var title: String
    var parent = ""
    var project = ""
    var note = ""
    var estimate = 0.0
    var flagged = false
    var plan = ""
    var due = ""
    var start = ""
    var detached = false
    var ownPlan = ""

    func today(_ day: String) -> Bool {
        plan.prefix(10) == day || due.prefix(10) == day
    }
    func past(_ day: String) -> Bool {
        !today(day) && [plan,due].contains { !$0.isEmpty && String($0.prefix(10)) < day }
    }
    func scheduled(_ day: String) -> Bool { today(day) || start.prefix(10) == day }
    var group: String { project.isEmpty ? "收件箱" : project }
}

struct WatchCommand: Codable, Identifiable {
    let id: String
    let title: String
    let op: String
    let date: String
    let previous: String
    let token: UUID
    init(_ op:String, _ row:WatchItem, date:String = "") {
        self.op=op
        self.date=date
        id=row.id
        title=row.title
        previous=row.ownPlan
        token=UUID()
    }
    var payload: [String:String] {
        ["op":op,"id":id,"title":title,"date":date,"previous":previous]
    }
    func apply(to rows: inout [WatchItem]) {
        switch op {
        case "add":
            if !rows.contains(where:{$0.id==id}) { rows.append(WatchItem(id:id,title:title)) }
        case "plan":
            if let index=rows.firstIndex(where:{$0.id==id}) {
                rows[index].plan=date
                rows[index].ownPlan=date
                rows[index].detached=false
                var changed: Set<String> = [id]
                while true {
                    let n=changed.count
                    for i in rows.indices where !rows[i].detached && rows[i].ownPlan.isEmpty && changed.contains(rows[i].parent) {
                        rows[i].plan=date
                        changed.insert(rows[i].id)
                    }
                    if n==changed.count { break }
                }
            }
        case "complete":
            var ids: Set<String> = [id]
            while true {
                let n=ids.count
                for item in rows where ids.contains(item.parent) { ids.insert(item.id) }
                if n==ids.count { break }
            }
            rows.removeAll { ids.contains($0.id) }
        default: break
        }
    }
}

struct WatchCache: Codable {
    var synced: [WatchItem] = []
    var queue: [WatchCommand] = []
    var lastSync: Date?
    var doneByDay: [String:Int] = [:]
    func completed(_ day:String) -> Int {
        var result=doneByDay[day,default:0]
        if !queue.isEmpty {
            var list=synced
            for command in queue {
                let before=list.filter{$0.today(day)}.count
                command.apply(to:&list)
                if command.op=="complete" { result += before-list.filter{$0.today(day)}.count }
            }
        }
        return result
    }
    var rows: [WatchItem] {
        var list=synced
        for command in queue { command.apply(to:&list) }
        return list
    }
    func counts(from date:Date) -> [String:Int] {
        let actions=rows
        var counts: [String:Int]=[:]
        for offset in 0...7 {
            let day=Dates.key(Dates.shift(date,offset))
            counts[day]=actions.filter { $0.today(day) }.count
        }
        return counts
    }
}

struct WatchReply: Decodable {
    let owner: String
    let rows: [WatchItem]
    let conflict: Bool
    let doneByDay: [String:Int]
}
