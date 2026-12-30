// BLONDA SEQ.4 – Mac-appen: ett fönster med sidan (Web/) i en WKWebView, som BLONDA SOUNDS och MASTER.
import AppKit
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate {
    var window: NSWindow!
    let page = Page()
    private let midi = MidiIn()

    func applicationDidFinishLaunching(_ n: Notification) {
        menu()
        page.host.onReport = { s in print("SELFTEST-BEGIN\n\(s)\nSELFTEST-END"); fflush(stdout) }
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 860), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "BLONDA SEQ.4"; window.minSize = NSSize(width: 960, height: 620); window.contentViewController = page; window.setContentSize(NSSize(width: 1360, height: 860)); window.delegate = self
        window.titlebarAppearsTransparent = true; window.titleVisibility = .hidden; window.isReleasedWhenClosed = false
        window.backgroundColor = NSColor(srgbRed: 18/255, green: 18/255, blue: 18/255, alpha: 1)
        window.center(); window.setFrameAutosaveName("main"); window.makeKeyAndOrderFront(nil); window.makeFirstResponder(page.web)
        NSApp.activate(ignoringOtherApps: true)
        midi.start { [weak self] st, a, b in self?.page.host.js("window.seq4Midi&&seq4Midi(\(st),\(a),\(b))") }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ s: NSApplication) -> NSApplication.TerminateReply {
        // sidan får spara projektet själv innan vi stänger
        // ljudet stoppas inte här: AVAudioEngine.stop kan vänta på ljudtråden och hänga avslutet – processen tar med sig ljudet ändå
        page.host.js("window.seq4Quit&&seq4Quit()"); return .terminateNow
    }
    func application(_ a: NSApplication, open urls: [URL]) { for u in urls where u.pathExtension == "seq4" { page.host.open(file: u) } }

    private func menu() {
        let bar = NSMenu()
        func add(_ t: String, _ items: [NSMenuItem]) { let i = NSMenuItem(), m = NSMenu(title: t); items.forEach(m.addItem); i.submenu = m; bar.addItem(i) }
        func it(_ t: String, _ a: Selector?, _ k: String, _ mod: NSEvent.ModifierFlags = .command) -> NSMenuItem { let i = NSMenuItem(title: t, action: a, keyEquivalent: k); i.keyEquivalentModifierMask = mod; i.target = a == nil ? nil : self; return i }
        add("BLONDA SEQ.4", [it("About BLONDA SEQ.4", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), .separator(), it("Hide BLONDA SEQ.4", #selector(NSApplication.hide(_:)), "h"), .separator(), it("Quit BLONDA SEQ.4", #selector(NSApplication.terminate(_:)), "q")])
        add("File", [it("New Project", #selector(newProject), "n"), it("Open…", #selector(openProject), "o"), it("Save", #selector(saveProject), "s"), it("Save As…", #selector(saveProjectAs), "S"), .separator(), it("Export Audio…", #selector(exportAudio), "e"), .separator(), it("Choose SOUNDS Library Folder…", #selector(chooseLibrary), "")])
        add("Edit", [it("Undo", #selector(undo), "z"), it("Redo", #selector(redo), "Z"), .separator(), it("Cut", #selector(NSText.cut(_:)), "x"), it("Copy", #selector(NSText.copy(_:)), "c"), it("Paste", #selector(NSText.paste(_:)), "v"), it("Select All", #selector(NSText.selectAll(_:)), "a")])
        add("Window", [it("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), it("Close", #selector(NSWindow.performClose(_:)), "w"), it("Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        NSApp.mainMenu = bar
    }
    // menyn trycker på sidans egna knappar: ett ställe som äger projektet
    @objc func newProject() { page.host.js("seq4Menu('new')") }
    @objc func openProject() { page.host.js("seq4Menu('open')") }
    @objc func saveProject() { page.host.js("seq4Menu('save')") }
    @objc func saveProjectAs() { page.host.js("seq4Menu('saveas')") }
    @objc func exportAudio() { page.host.js("seq4Menu('export')") }
    @objc func chooseLibrary() { page.host.js("seq4Menu('library')") }
    @objc func undo() { page.host.js("seq4Menu('undo')") }
    @objc func redo() { page.host.js("seq4Menu('redo')") }
}

let app = NSApplication.shared, delegate = AppDelegate()
app.setActivationPolicy(.regular); app.delegate = delegate; app.run()
