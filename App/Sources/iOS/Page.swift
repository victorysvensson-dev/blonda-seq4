// BLONDA SEQ.4 – sidan på iPad och iPhone, med det som är enhetens: Filer-väljare, dela ut filer.
import UIKit
import WebKit
import UniformTypeIdentifiers

final class PageController: UIViewController, WKUIDelegate, UIDocumentPickerDelegate, Platform {
    let host = Host()
    private var web: WKWebView!, picked: ((URL?) -> Void)?
    var name: String { UIDevice.current.userInterfaceIdiom == .pad ? "ipad" : "iphone" }

    override func loadView() {
        host.page = self
        web = WKWebView(frame: .zero, configuration: host.configuration()); web.uiDelegate = self
        let bg = UIColor(red: 18/255, green: 18/255, blue: 18/255, alpha: 1)
        web.isOpaque = false; web.backgroundColor = bg; web.scrollView.backgroundColor = bg
        web.scrollView.contentInsetAdjustmentBehavior = .never; web.scrollView.bounces = false; web.scrollView.isScrollEnabled = false
        web.allowsLinkPreview = false
        view = web
        host.onReport = { s in
            try? s.write(to: FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("selftest.json"), atomically: true, encoding: .utf8)
            print("SELFTEST-BEGIN\n\(s)\nSELFTEST-END")
        }
    }
    override func viewDidLoad() { super.viewDidLoad(); host.start(web) }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var prefersStatusBarHidden: Bool { UIDevice.current.userInterfaceIdiom == .phone }

    func pickFolder(message: String, start: URL?, done: @escaping (URL?) -> Void) {
        picked?(nil); picked = done
        let p = UIDocumentPickerViewController(forOpeningContentTypes: [.folder]); p.delegate = self; present(p, animated: true)
    }
    func openFile(types: [String], done: @escaping (URL?) -> Void) {
        picked?(nil); picked = { u in   // en kopia in i appens egen mapp, så att filen går att läsa även när tillgången släpps
            guard let u else { return done(nil) }
            let ok = u.startAccessingSecurityScopedResource(); defer { if ok { u.stopAccessingSecurityScopedResource() } }
            let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0], to = d.appendingPathComponent(u.lastPathComponent)
            if to.standardizedFileURL != u.standardizedFileURL { try? FileManager.default.removeItem(at: to); try? FileManager.default.copyItem(at: u, to: to) }
            done(to)
        }
        let p = UIDocumentPickerViewController(forOpeningContentTypes: types.compactMap { UTType(filenameExtension: $0) } + [.json]); p.delegate = self; present(p, animated: true)
    }
    /// sparar i appens Documents (syns i Filer under BLONDA SEQ.4); den som vill ha filen någon annanstans delar den därifrån
    func saveFile(name: String, types: [String], done: @escaping (URL?) -> Void) {
        let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        done(d.appendingPathComponent(name))
    }
    func reveal(_ u: URL) {
        let s = UIActivityViewController(activityItems: [u], applicationActivities: nil)
        s.popoverPresentationController?.sourceView = view; s.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1); s.popoverPresentationController?.permittedArrowDirections = []
        present(s, animated: true)
    }
    func documentPicker(_ c: UIDocumentPickerViewController, didPickDocumentsAt u: [URL]) { picked?(u.first); picked = nil }
    func documentPickerWasCancelled(_ c: UIDocumentPickerViewController) { picked?(nil); picked = nil }

    // confirm() och prompt() från sidan
    func webView(_ v: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: m, preferredStyle: .alert); a.addAction(UIAlertAction(title: "OK", style: .default) { _ in done() }); present(a, animated: true)
    }
    func webView(_ v: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: m, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(false) }); a.addAction(UIAlertAction(title: "OK", style: .default) { _ in done(true) }); present(a, animated: true)
    }
    func webView(_ v: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText d: String?, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping (String?) -> Void) {
        let a = UIAlertController(title: nil, message: p, preferredStyle: .alert); a.addTextField { $0.text = d }
        a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(nil) }); a.addAction(UIAlertAction(title: "OK", style: .default) { _ in done(a.textFields?.first?.text) }); present(a, animated: true)
    }
}
