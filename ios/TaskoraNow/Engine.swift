import Foundation
import JavaScriptCore

struct ActionItem: Decodable, Identifiable {
    let id, raw: String
    var title, note, project, parent, planned, due, start: String
    var tags: [String]
    var marked: Bool
    var estimate, interval: Int
    var unit, from: String
    let labels: [String]
    let deadline, plan, earliest, completed: String
    let depth: Int
    let flagged, done, dropped, today, available: Bool
    var remaining: Bool { !done && !dropped }
    var dates: [String] { [plan,deadline,earliest].filter { !$0.isEmpty }.map { String($0.prefix(10)) } }
}

struct GroupItem: Decodable, Identifiable {
    let id, type, path, raw, status: String
    let count: Int
    var name, parent, mode: String
}
struct Perspective: Decodable, Identifiable {
    let id, name: String
    let ids: [String]
}
struct Board: Decodable {
    var tasks: [ActionItem] = []
    var projects: [GroupItem] = []
    var folders: [GroupItem] = []
    var tags: [Perspective] = []
    var perspectives: [Perspective] = []
    func project(_ id: String) -> String { projects.first { $0.id == id }?.name ?? "收件箱" }
    func descendants(_ id: String, in pairs: [(String,String)]) -> Set<String> {
        var ids: Set<String> = [id]
        var size = 0
        while size != ids.count {
            size = ids.count
            for (item, parent) in pairs where ids.contains(parent) { ids.insert(item) }
        }
        return ids
    }
}
struct Merge: Decodable {
    let local: String
    let upload: Bool
    let conflicts: [String]
}

private struct Reply<T: Decodable>: Decodable {
    let result: T?
    let error: String?
}

final class Engine {
    static let empty = #"{"schemaVersion":3,"tasks":[],"projects":[],"folders":[],"tags":[],"perspectives":[]}"#
    private let context = JSContext()!
    init() {
        let uuid: @convention(block) () -> String = { UUID().uuidString.lowercased() }
        context.setObject(uuid, forKeyedSubscript: "nativeUUID" as NSString)
        if let url = Bundle.main.url(forResource:"Engine",withExtension:"js"),
           let source = try? String(contentsOf:url, encoding:.utf8) {
            context.evaluateScript(source)
        }
    }
    func call<T: Decodable>(_ payload: [String:Any]) throws -> T {
        let input = try JSONSerialization.data(withJSONObject:payload)
        guard let fn = context.objectForKeyedSubscript("runJSON"), !fn.isUndefined,
              let answer = fn.call(withArguments:[String(decoding:input,as:UTF8.self)])?.toString()
        else { throw Failure("任务引擎不可用") }
        let decoded = try JSONDecoder().decode(Reply<T>.self,from:Data(answer.utf8))
        guard let result = decoded.result else { throw Failure(decoded.error ?? "无法处理任务") }
        return result
    }
    func view(_ raw: String) throws -> Board { try call(["op":"view","local":raw]) }
}
