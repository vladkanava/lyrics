import WebKit
import XCTest
@testable import Spivnyk

/// Перевіряє оболонку зсередини: сторінку справжнього застосунку, місток і другий екран.
@MainActor
final class ShellTests: XCTestCase {
    private var phone: WebController { Stage.shared.phone! }

    @discardableResult
    private func js(_ code: String, _ web: WebController? = nil) async throws -> Any? {
        try await (web ?? phone).web.callAsyncJavaScript(code, arguments: [:], in: nil, contentWorld: .page)
    }

    private func until(_ what: String, _ seconds: Double = 25, _ test: () async throws -> Bool) async throws {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if (try? await test()) == true { return }
            try await Task.sleep(nanoseconds: 100_000_000)
        }
        XCTFail("Не дочекалися: \(what)")
    }

    override func setUp() async throws {
        try await until("сторінка iPhone", 120) {
            guard Stage.shared.phone != nil else { return false }
            return (try await self.js("return !!document.querySelector('.poster, .player')")) as? Bool == true
        }
        try await js("localStorage.clear(); location.reload()")
        try await Task.sleep(nanoseconds: 800_000_000)
        try await until("головна") { (try await self.js("return !!document.querySelector('.poster')")) as? Bool == true }
    }

    private func openDemo() async throws {
        try await js("[...document.querySelectorAll('.poster button')].find(b => b.textContent.includes('Приклад')).click()")
        try await until("рядок на iPhone") { (try await self.js("return document.querySelectorAll('.row').length > 3")) as? Bool == true }
    }

    func testEverythingThePageNeedsWorksInsideTheShell() async throws {
        let got = try await js("""
        const key = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('x')).then(b => b.byteLength).catch(e => String(e));
        const box = await caches.open('t').then(async c => { await c.put('https://spivnyk.invalid/t', new Response('ok')); return (await (await c.match('https://spivnyk.invalid/t')).text()); }).catch(e => String(e));
        const gl = !!document.createElement('canvas').getContext('webgl');
        return { secure: isSecureContext, key, box, gl, base: indexedDB instanceof IDBFactory, origin: location.origin, locks: !!navigator.locks };
        """) as? [String: Any]
        print("СЕРЕДОВИЩЕ", got ?? [:])
        XCTAssertEqual(got?["secure"] as? Bool, true)
        XCTAssertEqual(got?["key"] as? Int, 32)
        XCTAssertEqual(got?["box"] as? String, "ok")
        XCTAssertEqual(got?["gl"] as? Bool, true)
        XCTAssertEqual(got?["base"] as? Bool, true)
    }

    /// Справжні сервери: сторінка з адресою spivnyk:// має читати їхні відповіді.
    func testServersAnswerThePage() async throws {
        let got = try await js("""
        const go = (u, o) => fetch(u, o).then(async r => ({ status: r.status, text: (await r.text()).slice(0, 80) })).catch(e => ({ status: 0, text: String(e) }));
        const bridge = window.webkit.messageHandlers.spivnyk;
        return {
          lrclib: await go('https://lrclib.net/api/search?track_name=silence'),
          spotify: await go('https://api.spotify.com/v1/me/player', { headers: { Authorization: 'Bearer wrong' } }),
          token: await bridge.postMessage({ name: 'token', args: { body: 'grant_type=refresh_token&refresh_token=x&client_id=00000000000000000000000000000000' } }),
        };
        """) as? [String: [String: Any]]
        print("СЕРВЕРИ", got ?? [:])
        XCTAssertEqual(got?["lrclib"]?["status"] as? Int, 200)
        XCTAssertEqual(got?["spotify"]?["status"] as? Int, 401)
        XCTAssertEqual(got?["token"]?["status"] as? Int, 400)
    }

    func testBridgeRefusesForeignSignInAddress() async throws {
        let got = try await js("return await window.webkit.messageHandlers.spivnyk.postMessage({ name: 'auth', args: { url: 'https://example.com/' } }).catch(e => 'ні')") as? String
        XCTAssertEqual(got, "ні")
    }

    func testSettingsSurviveAndBackupRestoresThem() async throws {
        try await js("localStorage.setItem('spivnyk.settings', JSON.stringify({ size: 1.4, pivotX: 0 })); location.reload()")
        try await Task.sleep(nanoseconds: 800_000_000)
        try await until("головна") { (try await self.js("return !!document.querySelector('.poster')")) as? Bool == true }
        let kept = try await js("return JSON.parse(localStorage.getItem('spivnyk.settings')).size") as? Double
        XCTAssertEqual(kept, 1.4)

        let copy = #"{"version":1,"local":{"spivnyk.settings":"{\"size\":1.7}","spivnyk.spotify.tokens":"зайве"},"own":[],"offsets":[]}"#
        try Data(copy.utf8).write(to: Bridge.backupFile())
        try await js("localStorage.clear(); location.reload()")
        try await until("копію повернуто") { (try await self.js("return JSON.parse(localStorage.getItem('spivnyk.settings') || '{}').size")) as? Double == 1.7 }
        let token = try await js("return localStorage.getItem('spivnyk.spotify.tokens')") as? String
        XCTAssertNil(token)
        try? FileManager.default.removeItem(at: Bridge.backupFile())
    }

    /// Другий екран: та сама лірика, без кнопок, у ногу з iPhone; відключення й нове підключення нічого не ламають.
    func testTelevisionFollowsThePhone() async throws {
        try await openDemo()
        let scene = try XCTUnwrap(phone.view.window?.windowScene)
        func plug() -> UIWindow {
            let window = UIWindow(windowScene: scene)
            window.frame = CGRect(x: 0, y: 0, width: 640, height: 360)
            window.windowLevel = .alert
            window.rootViewController = TVController()
            window.isHidden = false
            Stage.shared.setDisplay(true)
            return window
        }
        for turn in 1...2 {
            var window: UIWindow? = plug()
            let tv = try XCTUnwrap(Stage.shared.tv)
            try await until("рядок на телевізорі \(turn)") { (try await self.js("return !!document.querySelector('.tv .row.on')", tv)) as? Bool == true }
            let buttons = try await js("return document.querySelectorAll('button, input, .tools').length", tv) as? Int
            XCTAssertEqual(buttons, 0)
            var same = 0
            for _ in 0..<30 {
                let read = "return document.querySelector('.row.on')?.dataset.i ?? 'пауза'"
                async let a = js(read) as? String
                async let b = js(read, tv) as? String
                if try await a == b { same += 1 }
                try await Task.sleep(nanoseconds: 200_000_000)
            }
            print("ЗБІГ РЯДКІВ", turn, same, "із 30")
            XCTAssertGreaterThanOrEqual(same, 27)
            window?.isHidden = true
            window?.rootViewController = nil
            window = nil
            Stage.shared.setDisplay(false)
            try await Task.sleep(nanoseconds: 600_000_000)
            let alive = try await js("return !!document.querySelector('.row') && !document.querySelector('.player').hidden") as? Bool
            XCTAssertEqual(alive, true)
        }
    }
}
