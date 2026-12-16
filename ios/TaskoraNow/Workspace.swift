import SwiftUI

struct Conflict: Identifiable {
    let id = UUID()
    let revision: Int
    let local: String
    let names: [String]
}

@MainActor final class Workspace: ObservableObject {
    @Published private(set) var board = Board()
    @Published private(set) var ticket: Ticket?
    @Published private(set) var status = "尚未登录"
    @Published private(set) var busy = false
    @Published private(set) var pending = false
    @Published private(set) var previous: String?
    @Published var message: String?
    @Published var conflict: Conflict?
    @Published var editor: EditorRoute?
    private let engine = Engine()
    private var snapshot = Snapshot()
    private var debounce: Task<Void,Never>?
    private var preview = false
    private var generation = UUID()

    init() {
        #if DEBUG && targetEnvironment(simulator)
        if CommandLine.arguments.contains("--preview") {
            preview = true
            ticket = Ticket(owner:"sample",email:"preview@example.test",cookie:"",expiry:.distantFuture)
            let sample = """
            {"schemaVersion":3,"folders":[{"id":"f","name":"工作"}],
            "projects":[{"id":"p","name":"春季新品","folder":"f"},{"id":"q","name":"生活计划"}],
            "tasks":[{"id":"a","project":"p","title":"核对首批样品清单","planned":"\(Dates.key())","flagged":true,"tags":["办公室"],"estimate":15},
            {"id":"b","project":"p","title":"和设计师确认包装细节","due":"\(Dates.key())T14:00","note":"确认印刷样稿和纸张。"},
            {"id":"c","project":"q","title":"预约周末的羽毛球场","planned":"\(Dates.key())","tags":["电话"]},
            {"id":"d","title":"整理本周读书笔记","planned":"\(Dates.key())","estimate":25},
            {"id":"e","title":"给绿植浇水","planned":"\(Dates.key())","done":true,"completed":"\(Dates.key())"}]}
            """
            do { try apply(Snapshot(base:sample,local:sample)) } catch { message=error.localizedDescription }
            status = "模拟器预览"
            return
        }
        #endif
        if let saved = Vault.load(), saved.expiry > Date() {
            do { try open(saved) } catch { message = "无法打开本机副本，已保留原文件" }
        }
    }
    private func open(_ account: Ticket) throws {
        let saved = try Snapshot.read(account.owner)
        let projection = try engine.view(saved.local)
        generation = UUID()
        snapshot = saved
        pending = saved.pending
        board = projection
        ticket = account
        status = "等待同步"
    }
    func login(_ email: String, _ password: String) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let account = try await API.login(email.trimmingCharacters(in:.whitespacesAndNewlines),password)
            try Vault.save(account)
            try open(account)
        } catch { message = error.localizedDescription }
    }
    func lock() {
        generation = UUID()
        debounce?.cancel()
        let old = ticket
        if !preview { Vault.clear() }
        ticket = nil
        snapshot = Snapshot()
        board = Board()
        pending = false
        busy = false
        conflict = nil
        editor = nil
        previous = nil
        status = "尚未登录"
        if let old, !preview {
            Task { _ = try? await API.request("auth/sign-out",old,"POST",[:]) }
        }
        preview = false
    }
    private func apply(_ next: Snapshot) throws {
        guard let ticket else { throw RemoteError.expired }
        let projection = try engine.view(next.local)
        if !preview { try next.save(ticket.owner) }
        snapshot = next
        pending = next.pending
        board = projection
    }
    private func save(_ local: String) throws {
        var next = snapshot
        next.pending = true
        next.local = local
        try apply(next)
        status = "已存本机 · 等待同步"
        debounce?.cancel()
        debounce = Task {
            try? await Task.sleep(for:.milliseconds(700))
            guard !Task.isCancelled else { return }
            await sync()
        }
    }
    @discardableResult func change(_ payload: [String:Any]) -> Bool {
        do {
            var args = payload
            let old = snapshot.local
            args["local"] = old
            let updated: String = try engine.call(args)
            try save(updated)
            previous = old
            return true
        } catch { message = error.localizedDescription; return false }
    }
    func perform(_ op: String, _ task: ActionItem, date: String = "") {
        change(["op":op,"type":"task","id":task.id,"date":date,"raw":task.raw])
    }
    func undo() {
        guard let previous else { return }
        do { try save(previous); self.previous = nil } catch { message = error.localizedDescription }
    }
    func sync(choice: Conflict? = nil, prefer: String = "") async {
        guard let ticket, !busy, !preview, conflict == nil else { return }
        if ticket.expiry <= Date() { lock(); message = "请重新登录"; return }
        let epoch = generation
        busy = true
        status = "正在同步"
        defer { if generation == epoch { busy = false } }
        do {
            for _ in 0..<4 {
                let remote = try await API.read(ticket)
                guard generation == epoch else { return }
                let local = snapshot.local
                let resolve = choice?.revision == remote.revision && choice?.local == local ? prefer : ""
                let merge: Merge = try engine.call(["op":"merge","local":local,"base":snapshot.base,
                    "remote":remote.data,"prefer":resolve])
                if !merge.conflicts.isEmpty && resolve.isEmpty {
                    status = "同步冲突"
                    conflict = Conflict(revision:remote.revision,local:local,names:merge.conflicts)
                    return
                }
                if merge.upload {
                    do { try await API.put(merge.local,at:remote.revision,ticket) }
                    catch RemoteError.stale { continue }
                }
                guard generation == epoch else { return }
                // A second edit during the upload is based on the old local version.
                // Rebase it before persisting the server acknowledgement.
                if local != snapshot.local {
                    let late: Merge = try engine.call(["op":"merge","local":snapshot.local,"base":local,"remote":merge.local])
                    if !late.conflicts.isEmpty { continue }
                    try apply(Snapshot(base:merge.local,local:late.local,pending:true))
                    previous = nil
                    continue
                }
                if merge.local != local {
                    let equivalent:Bool = try engine.call(["op":"same","local":local,"other":merge.local])
                    if !equivalent { previous = nil }
                }
                if snapshot.pending || snapshot.base != merge.local {
                    try apply(Snapshot(base:merge.local,local:merge.local))
                } else { board = try engine.view(local) }
                status = "已同步 " + Dates.formatter("HH:mm").string(from:Date())
                return
            }
            status = "云端正更新 · 等待重试"
        } catch RemoteError.expired {
            guard generation == epoch else { return }
            lock()
            message = "会话已失效，请重新登录。未同步修改已保留在本机。"
        } catch {
            guard generation == epoch else { return }
            status = error is URLError ? (pending ? "离线 · 修改已存本机" : "离线 · 本机副本") : error.localizedDescription
        }
    }
}
