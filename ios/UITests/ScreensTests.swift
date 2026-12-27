import XCTest

/// Проходить застосунок пальцем і знімає екрани в обох положеннях.
final class ScreensTests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        continueAfterFailure = true
        XCUIDevice.shared.orientation = .portrait
        app.launch()
    }

    private func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    private func button(_ part: String) -> XCUIElement {
        app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS[c] %@", part)).firstMatch
    }

    private func openDemo() {
        let demo = button("Приклад")
        XCTAssertTrue(demo.waitForExistence(timeout: 40), "нема головної")
        sleep(1)
        shot("1-головна")
        demo.tap()
        XCTAssertTrue(button("Налаштування").waitForExistence(timeout: 20))
    }

    func testMainScreensInBothOrientations() {
        openDemo()
        sleep(4)
        shot("2-пісня")
        XCUIDevice.shared.orientation = .landscapeLeft
        sleep(2)
        shot("3-пісня-боком")
        app.webViews.firstMatch.tap()
        let settings = button("Налаштування")
        if settings.waitForExistence(timeout: 5) { settings.tap() }
        sleep(1)
        shot("4-налаштування-боком")
        XCUIDevice.shared.orientation = .portrait
        sleep(6)
        shot("5-налаштування")
    }

    func testSignInOpensSystemSheet() {
        let spotify = button("Spotify")
        XCTAssertTrue(spotify.waitForExistence(timeout: 40))
        spotify.tap()
        let field = app.webViews.textFields["Client ID"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        shot("6-spotify")
        // Вигаданий ідентифікатор: перевіряємо лише, що відкрилося системне вікно входу.
        field.tap()
        field.typeText("0123456789abcdef0123456789abcdef")
        shot("7-клавіатура")
        let go = button("Увійти у Spotify")
        go.tap()
        let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = board.alerts.buttons.element(boundBy: 1)
        let asked = allow.waitForExistence(timeout: 15)
        shot("8-вхід")
        XCTAssertTrue(asked, "система не запитала про вхід через spotify.com")
        board.alerts.buttons.element(boundBy: 0).tap()
        sleep(2)
        shot("9-після-скасування")
    }

    func testReturnsFromBackground() {
        openDemo()
        sleep(2)
        XCUIDevice.shared.press(.home)
        sleep(4)
        app.activate()
        XCTAssertTrue(button("Налаштування").waitForExistence(timeout: 15) || app.webViews.firstMatch.exists)
        sleep(1)
        shot("10-після-згортання")
    }

    /// Довга робота: процеси тим часом міряє ios/scripts/soak.sh.
    func testSoak() throws {
        guard let minutes = ProcessInfo.processInfo.environment["SOAK_MINUTES"].flatMap(Double.init) else { throw XCTSkip("лише з SOAK_MINUTES") }
        openDemo()
        let end = Date().addingTimeInterval(minutes * 60)
        let play = app.webViews.buttons["Грати"]
        while Date() < end {
            sleep(8)
            // Приклад триває трохи більше хвилини: щойно скінчився, вмикаємо знову.
            if play.exists { play.tap() }
        }
        shot("11-після-довгої-роботи")
        XCTAssertEqual(app.state, .runningForeground)
    }
}
