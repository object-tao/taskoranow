import Foundation
import Security

// The extension can read counts only. Credentials stay in the app's private keychain group.
enum CountStore {
    private static var query: [String:Any]? {
        guard let group=Bundle.main.object(forInfoDictionaryKey:"CountAccessGroup") as? String,
              !group.isEmpty else { return nil }
        return [kSecClass as String:kSecClassGenericPassword,
                kSecAttrService as String:"com.taskoranow.today-count",
                kSecAttrAccount as String:"next-week",
                kSecAttrAccessGroup as String:group]
    }
    static func read() -> [String:Int] {
        guard var q=query else { return [:] }
        q[kSecReturnData as String]=true
        var data: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary,&data)==errSecSuccess,
              let bytes=data as? Data else { return [:] }
        return (try? JSONDecoder().decode([String:Int].self,from:bytes)) ?? [:]
    }
    static func save(_ values:[String:Int]) {
        guard let q=query else { return }
        if values.isEmpty { SecItemDelete(q as CFDictionary); return }
        guard let data=try? JSONEncoder().encode(values) else { return }
        let changes: [String:Any]=[kSecValueData as String:data,
            kSecAttrAccessible as String:kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        if SecItemUpdate(q as CFDictionary,changes as CFDictionary)==errSecItemNotFound {
            SecItemAdd(q.merging(changes){ _,v in v } as CFDictionary,nil)
        }
    }
}
