import Foundation

// Run only against the ephemeral copy of the service started by apple-sync.yml.
@main struct SyncCheck {
    static func main() async throws {
        guard API.origin == "http://127.0.0.1:4173" else { throw Failure("Local test only") }
        let email = UUID().uuidString.lowercased()+"@example.test"
        let password = UUID().uuidString
        _ = try await API.request("auth/sign-up/email",nil,"POST",["email":email,"password":password,"name":"Apple test"])
        let ticket = try await API.login(email,password)
        let empty = try await API.read(ticket)
        guard empty.revision == 0 else { throw Failure("Expected clean workspace") }
        let data = #"{"schemaVersion":3,"tasks":[{"id":"phone","title":"手机端录入"}],"projects":[]}"#
        try await API.put(data,at:empty.revision,ticket)
        let saved = try await API.read(ticket)
        guard saved.revision==1, saved.data.contains("手机端录入") else { throw Failure("Missing data") }
        do {
            try await API.put(data,at:empty.revision,ticket)
            throw Failure("Lost update")
        } catch RemoteError.stale { }
        let (json,_) = try await API.request("watch",ticket)
        let reply=try JSONDecoder().decode(WatchReply.self,from:JSONSerialization.data(withJSONObject:json))
        guard let row=reply.rows.first, row.id=="phone", reply.owner==ticket.owner else { throw Failure("Watch read") }
        let now=Date(), key=Dates.key(now)
        var cache=WatchCache(synced:reply.rows)
        let plan=WatchCommand("plan",row,date:key)
        cache.queue.append(plan)
        guard cache.counts(from:now)[key]==1 else { throw Failure("Watch count") }
        let done=WatchCommand("complete",row,date:key)
        cache.queue.append(done)
        let savedQueue=try JSONDecoder().decode(WatchCache.self,from:JSONEncoder().encode(cache))
        guard savedQueue.rows.isEmpty else { throw Failure("Offline completion") }
        for edit in savedQueue.queue {
            _ = try await API.request("watch",ticket,"POST",edit.payload)
        }
        let after=try await API.read(ticket)
        guard after.revision==3,after.data.contains(#""done":true"#) else { throw Failure("Watch sync") }
        _ = try await API.request("auth/sign-out",ticket,"POST",[:])
        do {
            _ = try await API.read(ticket)
            throw Failure("Session survived logout")
        } catch RemoteError.expired { }
        print("Apple URLSession sign-in, read, write, stale revision and logout verified")
    }
}
