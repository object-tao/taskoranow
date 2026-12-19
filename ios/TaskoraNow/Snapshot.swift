import Foundation
import CryptoKit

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
