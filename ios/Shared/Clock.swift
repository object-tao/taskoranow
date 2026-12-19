import Foundation

struct Failure: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

enum Dates {
    static func formatter(_ pattern: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier:"zh_CN")
        f.calendar = Calendar(identifier:.gregorian)
        f.dateFormat = pattern
        return f
    }
    static func key(_ date: Date = Date()) -> String { formatter("yyyy-MM-dd").string(from:date) }
    static func shift(_ date: Date, _ days: Int) -> Date {
        Calendar.current.date(byAdding:.day,value:days,to:date) ?? date
    }
    static func overdue(_ due:String, at date:Date = Date()) -> Bool {
        guard !due.isEmpty else { return false }
        return due.count == 10 ? due < key(date) : due <= formatter("yyyy-MM-dd'T'HH:mm").string(from:date)
    }
    static func short(_ value: String) -> String {
        guard value.count >= 10 else { return value }
        let d = String(value.prefix(10))
        let day = d == key() ? "今天" : d == key(shift(Date(),1)) ? "明天" : String(d.suffix(5)).replacingOccurrences(of:"-",with:"/")
        return day + (value.count > 10 ? " " + String(value.suffix(5)) : "")
    }
}
