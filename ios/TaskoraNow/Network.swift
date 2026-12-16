import Foundation
import Security
import CryptoKit

struct Ticket: Codable {
    let owner, email, cookie: String
    let expiry: Date
}

enum Vault {
    static var query: [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:"com.taskoranow.ios",
         kSecAttrAccount as String:"session"]
    }
    static func load() -> Ticket? {
        var q = query
        q[kSecReturnData as String] = true
        var value: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&value) == errSecSuccess,
              let data = value as? Data else { return nil }
        return try? JSONDecoder().decode(Ticket.self,from:data)
    }
    static func clear() { SecItemDelete(query as CFDictionary) }
    static func save(_ ticket: Ticket) throws {
        var q = query
        q[kSecValueData as String] = try JSONEncoder().encode(ticket)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        clear()
        guard SecItemAdd(q as CFDictionary,nil) == errSecSuccess else { throw Failure("无法保存登录会话") }
    }
}

struct Snapshot: Codable {
    var base: String = Engine.empty
    var local: String = Engine.empty
    var pending = false
    static func file(_ owner: String) throws -> URL {
        let dir = try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
        let name = SHA256.hash(data:Data(owner.utf8)).map { String(format:"%02x",$0) }.joined()
        return dir.appendingPathComponent(name + ".json")
    }
    static func read(_ owner: String) throws -> Snapshot {
        let url = try file(owner)
        guard FileManager.default.fileExists(atPath:url.path) else { return Snapshot() }
        return try JSONDecoder().decode(Self.self,from:Data(contentsOf:url))
    }
    func save(_ owner: String) throws {
        var url = try Self.file(owner)
        try JSONEncoder().encode(self).write(to:url,options:[.atomic,.completeFileProtection])
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try? url.setResourceValues(flags)
    }
}

enum RemoteError: Error { case expired, stale }
struct Remote {
    let revision: Int
    let data: String
}
private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession,task: URLSessionTask,willPerformHTTPRedirection response: HTTPURLResponse,newRequest request: URLRequest,completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

enum API {
    static let origin = "https://taskoranow.com"
    static let client: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.timeoutIntervalForRequest = 20
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration:config,delegate:NoRedirect(),delegateQueue:nil)
    }()
    static func request(_ path: String, _ ticket: Ticket? = nil, _ method: String = "GET", _ body: [String:Any]? = nil) async throws -> ([String:Any], HTTPURLResponse) {
        var req = URLRequest(url:URL(string:origin+"/api/"+path)!)
        req.httpMethod = method
        req.setValue(origin,forHTTPHeaderField:"Origin")
        if let ticket {
            req.setValue(ticket.cookie,forHTTPHeaderField:"Cookie")
            req.setValue(ticket.owner,forHTTPHeaderField:"x-workspace-owner")
        }
        if let body {
            req.setValue("application/json",forHTTPHeaderField:"Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject:body)
        }
        let (data, response) = try await client.data(for:req)
        guard let http = response as? HTTPURLResponse else { throw Failure("连接失败") }
        switch http.statusCode {
        case 200..<300: break
        case 401,403:
            if ticket != nil { throw RemoteError.expired }
            throw Failure("邮箱或密码不正确")
        case 409: throw RemoteError.stale
        case 413: throw Failure("任务数据量已超过云端限制，请先在网页端整理")
        case 429: throw Failure("操作频繁，请稍后重试")
        default: throw Failure(ticket == nil ? "登录失败，请检查邮箱和密码" : "同步服务暂不可用")
        }
        let json = try JSONSerialization.jsonObject(with:data,options:[.fragmentsAllowed])
        return (json as? [String:Any] ?? [:],http)
    }
    static func login(_ email: String, _ password: String) async throws -> Ticket {
        let (data,http) = try await request("auth/sign-in/email",nil,"POST",["email":email,"password":password,"rememberMe":true])
        guard let user = data["user"] as? [String:Any], let id = user["id"] as? String,
              let header = http.value(forHTTPHeaderField:"Set-Cookie"),
              let cookie = HTTPCookie.cookies(withResponseHeaderFields:["Set-Cookie":header],for:URL(string:origin)!).first(where: { $0.name.hasSuffix("session_token") })
        else { throw Failure("无法建立登录会话") }
        let ticket = Ticket(owner:id,email:email,cookie:cookie.name+"="+cookie.value,expiry:cookie.expiresDate ?? Date().addingTimeInterval(86400))
        let (session,_) = try await request("auth/get-session",ticket)
        guard (session["user"] as? [String:Any])?["id"] as? String == id else { throw Failure("登录验证失败") }
        return ticket
    }
    static func read(_ ticket: Ticket) async throws -> Remote {
        let (body,_) = try await request("state",ticket)
        guard body["owner"] as? String == ticket.owner else { throw RemoteError.expired }
        guard let revision = body["revision"] as? Int, let data = body["data"] as? [String:Any] else { throw Failure("云端数据格式异常") }
        return Remote(revision:revision,data:String(decoding:try JSONSerialization.data(withJSONObject:data,options:.sortedKeys),as:UTF8.self))
    }
    static func put(_ raw: String, at revision: Int, _ ticket: Ticket) async throws {
        let data = try JSONSerialization.jsonObject(with:Data(raw.utf8))
        _ = try await request("state",ticket,"PUT",["data":data,"revision":revision,"owner":ticket.owner])
    }
}
