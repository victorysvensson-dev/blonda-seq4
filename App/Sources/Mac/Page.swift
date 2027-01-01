// BLONDA SEQ.4 – sidan i fönstret, med det som är datorns: filväljare och mappval.
import AppKit
import WebKit

final class Page: NSViewController, WKUIDelegate, Platform {
    let name = "mac"
    let host = Host()
    private(set) var web: WKWebView!
    override func loadView() {
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1360, height: 860), configuration: host.configuration()); web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground"); view = web
        host.page = self
        host.start(web)
    }
    private func sheet(_ p: NSSavePanel, _ done: @escaping (NSApplication.ModalResponse) -> Void) { if let w = view.window { p.beginSheetModal(for: w, completionHandler: done) } else { p.begin(completionHandler: done) } }

    func pickFolder(message: String, start: URL?, done: @escaping (URL?) -> Void) {
        let o = NSOpenPanel(); o.canChooseDirectories = true; o.canChooseFiles = false; o.canCreateDirectories = false; o.message = message; o.prompt = "Use this folder"; if let start { o.directoryURL = start }   // panelen kör utanför sandlådan och kan visa iCloud Drive
        sheet(o) { done($0 == .OK ? o.url : nil) }
    }
    func openFile(types: [String], done: @escaping (URL?) -> Void) {
        let o = NSOpenPanel(); o.canChooseDirectories = false; o.canChooseFiles = true; o.allowsMultipleSelection = false; o.allowedContentTypes = types.compactMap { UTType(filenameExtension: $0) }
        sheet(o) { done($0 == .OK ? o.url : nil) }
    }
    func saveFile(name: String, types: [String], done: @escaping (URL?) -> Void) {
        let p = NSSavePanel(); p.nameFieldStringValue = name; p.allowedContentTypes = types.compactMap { UTType(filenameExtension: $0) }; p.canCreateDirectories = true
        sheet(p) { done($0 == .OK ? p.url : nil) }
    }
    func reveal(_ u: URL) { NSWorkspace.shared.activateFileViewerSelecting([u]) }

    // sidans confirm() och prompt() som riktiga Mac-dialoger
    func webView(_ v: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "OK"); if let w = view.window { a.beginSheetModal(for: w) { _ in done() } } else { a.runModal(); done() }
    }
    func webView(_ v: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        if let w = view.window { a.beginSheetModal(for: w) { done($0 == .alertFirstButtonReturn) } } else { done(a.runModal() == .alertFirstButtonReturn) }
    }
    func webView(_ v: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText d: String?, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (String?) -> Void) {
        let a = NSAlert(); a.messageText = p; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        let t = NSTextField(frame: NSRect(x: 0, y: 0, width: 260, height: 24)); t.stringValue = d ?? ""; a.accessoryView = t; a.window.initialFirstResponder = t
        if let w = view.window { a.beginSheetModal(for: w) { done($0 == .alertFirstButtonReturn ? t.stringValue : nil) } } else { done(a.runModal() == .alertFirstButtonReturn ? t.stringValue : nil) }
    }
}
import UniformTypeIdentifiers
