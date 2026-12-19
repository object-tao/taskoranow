import Foundation
import SwiftUI
import CryptoKit
import WidgetKit

@MainActor final class WatchStore: ObservableObject {
    @Published private(set) var ticket: Ticket?
    @Published private(set) var cache=WatchCache()
    @Published private(set) var busy=false
    @Published private(set) var status="等待同步"
    @Published private(set) var undoToken: UUID?
    @Published var message: String?
    private var generation=UUID()
    private var delay: Task<Void,Never>?
    private var preview=false

    init() {
        #if DEBUG && targetEnvironment(simulator)
        if CommandLine.arguments.contains("--preview") {
            preview=true
            ticket=Ticket(owner:"test",email:"test@example.test",cookie:"",expiry:.distantFuture)
            let today=Dates.key(),past=Dates.key(Dates.shift(Date(),-1))
            cache.synced=[
                WatchItem(id:"1",title:"回复客户邮件",project:"春季新品",flagged:true,plan:today,due:today+"T16:30"),
                WatchItem(id:"2",title:"准备会议资料",project:"工作",plan:today),
                WatchItem(id:"3",title:"预约羽毛球场",due:past),
                WatchItem(id:"4",title:"整理读书笔记",plan:past)]
            cache.lastSync=Date()
            cache.doneByDay=[today:1]
            status="示例"
            return
        }
        #endif
        if let saved=Vault.load(),saved.expiry>Date() {
            do { try open(saved) } catch { message="本地副本无法打开，已保留原文件" }
        } else { clearCount() }
    }
    private func file(_ owner:String) throws -> URL {
        let dir=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
        let id=SHA256.hash(data:Data(owner.utf8)).map{String(format:"%02x",$0)}.joined()
        return dir.appendingPathComponent(id+".json")
    }
    private func open(_ t:Ticket) throws {
        let url=try file(t.owner)
        let saved=FileManager.default.fileExists(atPath:url.path)
            ? try JSONDecoder().decode(WatchCache.self,from:Data(contentsOf:url)) : WatchCache()
        generation=UUID()
        ticket=t
        cache=saved
        updateCount()
    }
    private func clearCount() {
        CountStore.save([:])
        WidgetCenter.shared.reloadAllTimelines()
    }
    private func updateCount() {
        guard !preview else { return }
        let counts=cache.lastSync == nil && cache.queue.isEmpty ? [:] : cache.counts(from:Date())
        if counts != CountStore.read() {
            CountStore.save(counts)
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
    private func persist(_ next:WatchCache) throws {
        guard let ticket else { throw RemoteError.expired }
        if !preview {
            var url=try file(ticket.owner)
            try JSONEncoder().encode(next).write(to:url,options:[.atomic,.completeFileProtection])
            var flags=URLResourceValues()
            flags.isExcludedFromBackup=true
            try? url.setResourceValues(flags)
        }
        cache=next
        updateCount()
    }
    func login(_ email:String,_ password:String) async {
        guard !busy else { return }
        busy=true
        do {
            let t=try await API.login(email.trimmingCharacters(in:.whitespacesAndNewlines),password)
            try Vault.save(t)
            try open(t)
        } catch { message=error.localizedDescription }
        busy=false
        await sync()
    }
    func logout() {
        let old=ticket
        generation=UUID()
        delay?.cancel()
        ticket=nil
        cache=WatchCache()
        busy=false
        undoToken=nil
        status="等待同步"
        guard !preview else { return }
        Vault.clear()
        clearCount()
        if let old { Task { _ = try? await API.request("auth/sign-out",old,"POST",[:]) } }
    }
    @discardableResult func enqueue(_ command:WatchCommand) -> Bool {
        guard ticket != nil else { return false }
        var next=cache
        next.queue.append(command)
        do { try persist(next) } catch { message="无法保存本机修改"; return false }
        status="已存本机"
        delay?.cancel()
        undoToken=command.op=="complete" ? command.token : nil
        delay=Task {
            if undoToken != nil { try? await Task.sleep(for:.seconds(6)) }
            guard !Task.isCancelled else { return }
            undoToken=nil
            await sync()
        }
        return true
    }
    func undo() {
        guard let undoToken,cache.queue.last?.token==undoToken else { return }
        var next=cache
        next.queue.removeLast()
        do { try persist(next) } catch { message="无法撤销"; return }
        delay?.cancel()
        self.undoToken=nil
        Task { await sync() }
    }
    func sync() async {
        guard let ticket,!busy,!preview else { return }
        if ticket.expiry<=Date() { logout(); message="请重新登录，待同步修改已保留"; return }
        let epoch=generation
        busy=true
        defer { if generation==epoch { busy=false } }
        do {
            repeat {
                let command=cache.queue.first
                if let command,command.token==undoToken { return }
                status="同步中"
                let (json,_)=try await API.request("watch",ticket,command==nil ? "GET":"POST",command?.payload)
                guard generation==epoch else { return }
                let reply=try JSONDecoder().decode(WatchReply.self,from:JSONSerialization.data(withJSONObject:json))
                guard reply.owner==ticket.owner else { throw RemoteError.expired }
                var next=cache
                next.synced=reply.rows
                next.doneByDay=reply.doneByDay
                next.lastSync=Date()
                if let command,next.queue.first?.token==command.token {
                    next.queue.removeFirst()
                    if reply.conflict { message="「\(command.title)」已更改或移除，未覆盖云端，请核对。" }
                }
                try persist(next)
                status="已同步 "+Dates.formatter("HH:mm").string(from:Date())
            } while !cache.queue.isEmpty && !Task.isCancelled
        } catch RemoteError.expired {
            guard generation==epoch else { return }
            logout()
            message="请重新登录，未同步修改仍保留"
        } catch {
            guard generation==epoch else { return }
            status=error is URLError ? "离线 · 本机副本" : "同步失败 · 点此重试"
        }
    }
}
