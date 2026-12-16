import XCTest
@testable import TaskoraNow

final class TaskoraNowTests: XCTestCase {
    func testCaptureRepeatAndMerge() throws {
        let engine=Engine()
        let today=Dates.key()
        var draft=EditorRoute.newTask(planned:today)
        draft.name="复盘"
        draft.unit="day"
        let raw:String=try engine.call(draft.payload.merging(["local":Engine.empty]){$1})
        let task=try XCTUnwrap(try engine.view(raw).tasks.first)
        XCTAssertEqual(task.title,"复盘")
        XCTAssertTrue(task.today)
        let finished:String=try engine.call(["local":raw,"type":"task","op":"toggle","id":task.id])
        let rows=try engine.view(finished).tasks
        XCTAssertEqual(rows.count,2)
        XCTAssertTrue(rows[0].done)
        XCTAssertEqual(rows[1].plan,Dates.key(Dates.shift(Date(),1)))
        let merged:Merge=try engine.call(["op":"merge","local":finished,"base":raw,"remote":raw])
        XCTAssertTrue(merged.upload)
        XCTAssertTrue(merged.conflicts.isEmpty)
    }

    func testOfflineFile() throws {
        let owner=UUID().uuidString
        let other=UUID().uuidString
        defer { if let url=try? Snapshot.file(owner) {try? FileManager.default.removeItem(at:url)} }
        var snapshot=Snapshot()
        snapshot.pending=true
        try snapshot.save(owner)
        XCTAssertTrue(try Snapshot.read(owner).pending)
        XCTAssertFalse(try Snapshot.read(other).pending)
    }

    func testLoginCookie() throws {
        let raw="__Secure-better-auth.session_token=abc%3D; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax"
        let cookies=HTTPCookie.cookies(withResponseHeaderFields:["Set-Cookie":raw],for:URL(string:API.origin)!)
        XCTAssertEqual(cookies.first?.value,"abc%3D")
    }
}
