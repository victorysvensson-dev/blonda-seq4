// BLONDA SEQ.4 – bryggan mellan sidan (Web/, serverad som seq4://app/) och datorn: motorn, biblioteket, filer.
// Sidan äger projektet; motorn speglar det (se Core/include/blonda/seq4.hpp).
import Foundation
import WebKit
import AVFoundation
import UniformTypeIdentifiers
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Det som skiljer Mac och iPad/iPhone åt, bakom samma sida.
protocol Platform: AnyObject {
    var name: String { get }
    func pickFolder(message: String, start: URL?, done: @escaping (URL?) -> Void)
    func openFile(types: [String], done: @escaping (URL?) -> Void)
    func saveFile(name: String, types: [String], done: @escaping (URL?) -> Void)   // Mac: var; iPad: en kopia delas ut efteråt
    func reveal(_ u: URL)
}

final class Host: NSObject, WKURLSchemeHandler, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    static let scheme = "seq4"
    weak var page: Platform?
    weak var web: WKWebView?
    let audio = BLONDAAudio()
    let lib = Library.shared
    var onReport: ((String) -> Void)?
    private let pages = Bundle.main.resourceURL!.appendingPathComponent("Web", isDirectory: true).standardizedFileURL
    private var live = Set<ObjectIdentifier>()
    private let work = DispatchQueue(label: "se.blonda.seq4.work", qos: .userInitiated)
    private var loaded = Set<String>()   // ljud som ligger i motorn (id + version)
    private var currentFile: URL?
    private var collector: Timer?
    private var pendingOpen: URL?

    func configuration() -> WKWebViewConfiguration {
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(self, forURLScheme: Host.scheme)
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "seq4")
        return c
    }
    func start(_ w: WKWebView) {
        web = w; w.navigationDelegate = self; w.isInspectable = true
        collector = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in if let e = self?.audio.engine { bs4_collect(e) } }
        w.load(URLRequest(url: URL(string: "seq4://app/index.html")!))
    }
    func js(_ s: String) { web?.evaluateJavaScript(s, completionHandler: nil) }
    func open(file u: URL) { if web == nil { pendingOpen = u } else { js("window.seq4Open&&seq4Open(\(Host.jsString(u.path)))") } }
    static func jsString(_ s: String) -> String { let d = try! JSONSerialization.data(withJSONObject: [s]); return String(decoding: d, as: UTF8.self).dropFirst().dropLast().description }

    func webView(_ webView: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let s = a.request.url?.scheme; decisionHandler(s == Host.scheme || s == "about" ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { if let u = pendingOpen { pendingOpen = nil; open(file: u) } }

    // MARK: sidans filer
    func webView(_ webView: WKWebView, start t: any WKURLSchemeTask) {
        guard let url = t.request.url else { return t.didFailWithError(URLError(.badURL)) }
        let id = ObjectIdentifier(t); live.insert(id)
        let f = pages.appendingPathComponent(String(url.path.dropFirst())).standardizedFileURL
        let d = f.path.hasPrefix(pages.path) ? try? Data(contentsOf: f) : nil
        let ext = f.pathExtension.lowercased()
        let type = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "woff2": "font/woff2", "json": "application/json", "svg": "image/svg+xml"][ext] ?? "application/octet-stream"
        guard live.remove(id) != nil else { return }
        t.didReceive(HTTPURLResponse(url: url, statusCode: d == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type, "Content-Length": String(d?.count ?? 0), "Cache-Control": "no-store"])!)
        t.didReceive(d ?? Data()); t.didFinish()
    }
    func webView(_ webView: WKWebView, stop t: any WKURLSchemeTask) { live.remove(ObjectIdentifier(t)) }

    // MARK: meddelanden från sidan: {cmd, ...} → svar
    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard let o = m.body as? [String: Any], let cmd = o["cmd"] as? String else { return reply(nil, "bad message") }
        let e = audio.engine
        func num(_ k: String, _ d: Double = 0) -> Double { (o[k] as? NSNumber)?.doubleValue ?? d }
        func str(_ k: String) -> String { o[k] as? String ?? "" }
        switch cmd {
        case "info":
            let v = (try? String(contentsOf: Bundle.main.resourceURL!.appendingPathComponent("VERSION"))) ?? "0.0.0"
            reply(["version": v.trimmingCharacters(in: .whitespacesAndNewlines), "selftest": lib.selfTest, "latency": Int(bs4_latency(e)), "rate": audio.sampleRate, "platform": page?.name ?? "mac"], nil)
        case "audio.start":
            let err = audio.start(); reply(["ok": err == nil, "error": err ?? "", "rate": audio.sampleRate], nil)
        case "fx.defaults": if let c = bs4_fx_defaults() { reply(["json": String(cString: c)], nil); bs4_free(c) } else { reply(nil, "no defaults") }
        case "lib.list": reply(lib.list(), nil)
        case "lib.pick":
            page?.pickFolder(message: "Choose your BLONDA SOUNDS folder (the same one as in the SOUNDS app \u{2013} usually iCloud Drive \u{203a} BLONDA SOUNDS).", start: Library.iCloudFolder) { [weak self] u in
                guard let self else { return reply(nil, "gone") }
                if let u { reply(["ok": self.lib.use(folder: u), "root": self.lib.root.path], nil) } else { reply(["ok": false], nil) }
            }
        case "lib.reveal": page?.reveal(lib.root); reply(nil, nil)
        // förlyssning (som SOUNDS: klick i listan spelar ljudet) – går utanför motorn, direkt till utgången
        // sample-editorn: en operation på ljudet (hela eller utsnittet start..end 0..1) → nytt eget ljud i SEQ.4-mappen (SOUNDS-biblioteket rörs aldrig)
        case "sample.process":
            let id = str("id"), op = str("op"), a = max(0.0, min(1.0, num("start", 0))), b0 = num("end", 1), namn = str("name")
            work.async { [weak self] in
                guard let self, let d = self.lib.decode(id: id) else { return DispatchQueue.main.async { reply(["ok": false, "error": "could not read the sound"], nil) } }
                var L = d.L, R = d.R; let n = L.count; let b = b0 <= a + 1e-4 ? 1.0 : min(1.0, b0)
                let i0 = max(0, min(n - 1, Int(Double(n) * a))), i1 = max(i0 + 1, min(n, Int(Double(n) * b)))
                func each(_ f: (inout [Float]) -> Void) { f(&L); if R != nil { f(&R!) } }
                switch op {
                case "truncate": each { $0 = Array($0[i0..<i1]) }
                case "normalize": var pk: Float = 0; for v in L { pk = max(pk, abs(v)) }; if let r = R { for v in r { pk = max(pk, abs(v)) } }; if pk > 0 { let k = 0.966 / pk; each { for i in 0..<$0.count { $0[i] *= k } } }
                case "reverse": each { $0.reverse() }
                case "fadein": each { for i in i0..<i1 { $0[i] *= Float(i - i0) / Float(max(1, i1 - i0)) } }
                case "fadeout": each { for i in i0..<i1 { $0[i] *= 1 - Float(i - i0) / Float(max(1, i1 - i0)) } }
                case "silence": each { for i in i0..<i1 { $0[i] = 0 } }
                default: break
                }
                // 32-bitars flyttals-WAV
                let ch = R == nil ? 1 : 2, frames = L.count, dataBytes = frames * ch * 4
                var w = Data(); func u32(_ v: UInt32) { var x = v.littleEndian; w.append(Data(bytes: &x, count: 4)) }; func u16(_ v: UInt16) { var x = v.littleEndian; w.append(Data(bytes: &x, count: 2)) }
                w.append("RIFF".data(using: .ascii)!); u32(UInt32(36 + dataBytes)); w.append("WAVE".data(using: .ascii)!); w.append("fmt ".data(using: .ascii)!); u32(16); u16(3); u16(UInt16(ch)); u32(UInt32(d.rate)); u32(UInt32(d.rate) * UInt32(ch) * 4); u16(UInt16(ch * 4)); u16(32); w.append("data".data(using: .ascii)!); u32(UInt32(dataBytes))
                var inter = [Float](repeating: 0, count: frames * ch); for i in 0..<frames { inter[i * ch] = L[i]; if ch == 2 { inter[i * ch + 1] = R![i] } }
                inter.withUnsafeBufferPointer { w.append(Data(buffer: $0)) }
                DispatchQueue.main.async { if let o = Sampler.shared.importData(w, name: namn.isEmpty ? "Edit" : namn) { reply(["ok": true, "sound": o], nil) } else { reply(["ok": false, "error": "could not save"], nil) } }
            }
        case "sample.preview":
            preview?.stop(); preview = nil
            if let u = lib.url(id: str("id")), let p = try? AVAudioPlayer(contentsOf: u) { preview = p; p.volume = 0.8; p.play(); reply(["ok": true, "dur": p.duration], nil) } else { reply(["ok": false], nil) }
        case "sample.preview.stop": preview?.stop(); preview = nil; reply(["ok": true], nil)
        case "sample.load":
            let id = str("id"); let key = id + ":" + str("v")
            if loaded.contains(key) && bs4_sample_has(e, id) != 0 { return reply(["ok": true, "cached": true], nil) }
            work.async { [weak self] in
                guard let self else { return }
                let d = self.lib.decode(id: id)
                DispatchQueue.main.async {
                    guard let d else { return reply(["ok": false, "error": "could not read the sound (not downloaded yet?)"], nil) }
                    d.L.withUnsafeBufferPointer { l in
                        if let r = d.R { r.withUnsafeBufferPointer { rr in bs4_sample_set(e, id, l.baseAddress, rr.baseAddress, Int32(d.L.count), d.rate) } }
                        else { bs4_sample_set(e, id, l.baseAddress, nil, Int32(d.L.count), d.rate) }
                    }
                    self.loaded.insert(key)
                    reply(["ok": true, "frames": d.L.count, "rate": d.rate, "stereo": d.R != nil], nil)
                }
            }
        case "sample.wave":   // vågformen som toppar (n värden 0..1) för padens bild
            let id = str("id"), n = max(32, min(2000, Int(num("n", 400))))
            work.async { [weak self] in
                guard let self, let d = self.lib.decode(id: id) else { return DispatchQueue.main.async { reply(["ok": false], nil) } }
                var out = [Float](repeating: 0, count: n); let len = d.L.count
                if len > 0 { for i in 0..<n { let a = i * len / n, b = max(a + 1, (i + 1) * len / n); var pk: Float = 0; for j in a..<min(b, len) { pk = max(pk, abs(d.L[j])); if let r = d.R { pk = max(pk, abs(r[j])) } }; out[i] = pk } }
                DispatchQueue.main.async { reply(["ok": true, "peaks": out, "dur": Double(len) / d.rate], nil) }
            }
        case "sample.onsets":   // var slagen börjar i ett ljud (0..1), högst `max` stycken: energikuvert i 5 ms-fönster, en början där energin stiger brant över golvet
            let id = str("id"), mx = max(2, min(16, Int(num("max", 16))))
            work.async { [weak self] in
                guard let self, let d = self.lib.decode(id: id), d.L.count > 2048 else { return DispatchQueue.main.async { reply(["ok": false], nil) } }
                let win = max(64, Int(d.rate * 0.005)), n = d.L.count / win
                var env = [Float](repeating: 0, count: n)
                for i in 0..<n { var e: Float = 0; for j in (i * win)..<((i + 1) * win) { let v = d.L[j]; e += v * v }; env[i] = (e / Float(win)).squareRoot() }
                let peak = env.max() ?? 0; guard peak > 0.001 else { return DispatchQueue.main.async { reply(["ok": false], nil) } }
                // kandidater: energin stiger med minst 6 dB mot snittet av de 4 fönstren innan och ligger över −30 dB från toppen
                var cand: [(Int, Float)] = []
                for i in 4..<n { let before = (env[i - 4] + env[i - 3] + env[i - 2] + env[i - 1]) / 4; if env[i] > before * 2 && env[i] > peak * 0.0316 { cand.append((i, env[i] - before)) } }
                // de starkaste, minst 40 ms isär
                var picks: [Int] = []
                for c in cand.sorted(by: { $0.1 > $1.1 }) { if picks.allSatisfy({ abs($0 - c.0) * win > Int(d.rate * 0.04) }) { picks.append(c.0); if picks.count >= mx { break } } }
                picks.sort(); if picks.isEmpty || picks[0] * win > Int(d.rate * 0.02) { picks.insert(0, at: 0) }
                let pos = picks.prefix(mx).map { Double($0 * win) / Double(d.L.count) }
                DispatchQueue.main.async { reply(["ok": true, "onsets": pos], nil) }
            }
        case "sample.drop": bs4_sample_clear(e, str("id")); reply(nil, nil)
        // egna ljud: ta in en fil (väljare), släppt fil (bytes från sidan), spela in från ingången
        case "own.import":
            page?.openFile(types: ["wav", "aif", "aiff", "flac", "mp3", "m4a", "caf"]) { u in guard let u, let o = Sampler.shared.importFile(u) else { return reply(["ok": false], nil) }; reply(["ok": true, "sound": o], nil) }
        case "own.importdata":
            guard let d = Data(base64Encoded: str("b64")), let o = Sampler.shared.importData(d, name: str("name").isEmpty ? "Sound" : str("name")) else { return reply(["ok": false], nil) }
            reply(["ok": true, "sound": o], nil)
        case "own.record": if let err = Sampler.shared.start() { reply(["ok": false, "error": err], nil) } else { reply(["ok": true], nil) }
        case "own.stop": if let o = Sampler.shared.stop(name: str("name").isEmpty ? "Recording" : str("name")) { reply(["ok": true, "sound": o], nil) } else { reply(["ok": false, "error": "nothing recorded (silence)"], nil) }
        case "own.level": reply(["level": Sampler.shared.level, "recording": Sampler.shared.recording], nil)
        case "own.remove": Sampler.shared.remove(id: str("id")); bs4_sample_clear(e, str("id")); loaded = loaded.filter { !$0.hasPrefix(str("id") + ":") }; reply(nil, nil)
        case "own.rename": Sampler.shared.rename(id: str("id"), name: str("name")); reply(nil, nil)
        case "own.reveal": page?.reveal(Sampler.shared.folder); reply(nil, nil)
        case "engine.load": reply(["ok": bs4_load(e, str("json")) == 1], nil)
        case "engine.cmd": reply(["ok": bs4_cmd(e, Int32(num("t")), Int32(num("g")), Int32(num("p")), Int32(num("i")), Int32(num("k")), Float(num("v")), num("at")) == 1], nil)
        case "engine.pad": bs4_pad_sample(e, Int32(num("g")), Int32(num("p")), str("id")); reply(nil, nil)
        case "master.defs": if let c = bs4_master_defs() { reply(["json": String(cString: c)], nil); bs4_free(c) } else { reply(["json": "[]"], nil) }
        case "engine.synth": bs4_group_synth(e, Int32(num("g")), str("synth"), Int32(num("preset"))); reply(nil, nil)
        case "synth.presets": if let c = bs4_synth_presets(str("synth")) { reply(["json": String(cString: c)], nil); bs4_free(c) } else { reply(["json": "[]"], nil) }
        case "engine.rack": bs4_set_rack(e, Int32(num("g", -1)), str("json")); reply(nil, nil)
        case "engine.events":
            var ev = [Float](repeating: 0, count: 6 * 64); let n = bs4_events(e, &ev, 64); reply(["n": n, "ev": Array(ev.prefix(Int(n) * 6))], nil)
        case "engine.meters":
            var m = [Float](repeating: 0, count: 22), h = [UInt32](repeating: 0, count: 8)
            bs4_meters(e, &m, &h); reply(["m": m, "h": h, "t": bs4_time(e)], nil)
        case "master.curve":   // TONE-kurvan för bilden
            let pv = ((o["p"] as? [Any]) ?? []).map { Float(($0 as? NSNumber)?.doubleValue ?? 0) }; var pp = pv + [Float](repeating: 0, count: max(0, 15 - pv.count)); var cv = [Float](repeating: 0, count: 96)
            bs4_tone_curve(&pp, &cv, audio.sampleRate > 0 ? audio.sampleRate : 48000); reply(["k": cv], nil)
        case "engine.scope":   // spektrum och goniometer för MASTER-bilden (bara när den syns)
            var sp = [Float](repeating: 0, count: 96), gn = [Float](repeating: 0, count: 512)
            bs4_scope(e, &sp, &gn); reply(["spec": sp, "gon": gn], nil)
        case "project.open":
            page?.openFile(types: ["seq4", "json"]) { [weak self] u in
                guard let u, let d = try? Data(contentsOf: u), let s = String(data: d, encoding: .utf8) else { return reply(["ok": false], nil) }
                self?.currentFile = u; self?.recent(u); reply(["ok": true, "json": s, "path": u.path, "name": u.deletingPathExtension().lastPathComponent], nil)
            }
        case "project.read":
            let u = URL(fileURLWithPath: str("path"))
            guard let d = try? Data(contentsOf: u), let s = String(data: d, encoding: .utf8) else { return reply(["ok": false], nil) }
            currentFile = u; recent(u); reply(["ok": true, "json": s, "path": u.path, "name": u.deletingPathExtension().lastPathComponent], nil)
        case "project.save":
            let json = str("json"), asNew = (o["as"] as? Bool) ?? false
            let write: (URL) -> Void = { [weak self] u in
                do { try json.data(using: .utf8)!.write(to: u, options: .atomic); self?.currentFile = u; self?.recent(u); reply(["ok": true, "path": u.path, "name": u.deletingPathExtension().lastPathComponent], nil) }
                catch { reply(["ok": false, "error": error.localizedDescription], nil) }
            }
            if let u = currentFile, !asNew { write(u) }
            else { page?.saveFile(name: (str("name").isEmpty ? "Untitled" : str("name")) + ".seq4", types: ["seq4"]) { u in if let u { write(u) } else { reply(["ok": false], nil) } } }
        case "project.recent": reply(["path": UserDefaults.standard.string(forKey: "recent") ?? ""], nil)
        // Autospar: sidan skickar projektet efter varje ändring; det ligger i appens egen mapp (inte i projektfilen) och återställs vid nästa start
        // om appen stängdes med osparade ändringar (iOS dödar appar i bakgrunden). Sparas projektet riktigt tas autosparet bort.
        case "project.autosave":
            let u = autosaveURL(); let d: [String: Any] = ["json": str("json"), "path": str("path"), "name": str("name"), "time": Date().timeIntervalSince1970]
            if let b = try? JSONSerialization.data(withJSONObject: d) { try? b.write(to: u, options: .atomic) }; reply(["ok": true], nil)
        case "project.autosave.read":
            if let b = try? Data(contentsOf: autosaveURL()), let d = try? JSONSerialization.jsonObject(with: b) as? [String: Any] { reply(["ok": true, "json": d["json"] ?? "", "path": d["path"] ?? "", "name": d["name"] ?? ""], nil) } else { reply(["ok": false], nil) }
        case "project.autosave.clear": try? FileManager.default.removeItem(at: autosaveURL()); reply(["ok": true], nil)
        case "render":
            let json = str("json"), bars = Int32(num("bars", 4)), stems = (o["stems"] as? Bool) ?? false
            page?.saveFile(name: (str("name").isEmpty ? "Untitled" : str("name")) + ".wav", types: ["wav"]) { [weak self] u in
                guard let u else { return reply(["ok": false], nil) }
                self?.work.async {
                    let ok = bs4_render(e, json, u.path, bars, stems ? 1 : 0) == 1
                    DispatchQueue.main.async { if ok { self?.page?.reveal(u) }; reply(["ok": ok, "path": u.path], nil) }
                }
            }
        case "engine.json" where lib.selfTest:   // bara självtestet, när inget spelar: projektet som motorn har det
            if let c = bs4_project_json(e) { reply(["json": String(cString: c)], nil); bs4_free(c) } else { reply(["json": ""], nil) }
        case "sample.has" where lib.selfTest: reply(["has": bs4_sample_has(e, str("id")) != 0], nil)
        case "project.write" where lib.selfTest:   // bara självtestet: skriv utan dialog
            do { try str("json").data(using: .utf8)!.write(to: URL(fileURLWithPath: str("path")), options: .atomic); reply(["ok": true], nil) } catch { reply(["ok": false, "error": error.localizedDescription], nil) }
        case "render.to" where lib.selfTest:
            let json = str("json"), path = str("path"), bars = Int32(num("bars", 2)), stems = (o["stems"] as? Bool) ?? false
            work.async { let ok = bs4_render(e, json, path, bars, stems ? 1 : 0) == 1; let sz = (try? FileManager.default.attributesOfItem(atPath: path)[.size] as? Int) ?? 0; DispatchQueue.main.async { reply(["ok": ok, "size": sz], nil) } }
        case "snapshot" where lib.selfTest:   // bara självtestet: en bild av sidan som webbvyn själv ritar den (skärmbilder i CI visar bara ett svart fönster)
            let path = str("path")
            web?.takeSnapshot(with: nil) { img, err in
                #if os(macOS)
                let png = img.flatMap { $0.tiffRepresentation }.flatMap { NSBitmapImageRep(data: $0) }?.representation(using: .png, properties: [:])
                #else
                let png = img?.pngData()
                #endif
                guard let png else { return reply(["ok": false, "error": err?.localizedDescription ?? "no image"], nil) }
                do { try png.write(to: URL(fileURLWithPath: path)); print("SELFTEST-SNAPSHOT \(path)"); fflush(stdout); reply(["ok": true], nil) } catch { reply(["ok": false, "error": error.localizedDescription], nil) }
            }
        case "prefs.get": reply(["value": UserDefaults.standard.string(forKey: "p." + str("key")) ?? ""], nil)
        case "prefs.set": UserDefaults.standard.set(str("value"), forKey: "p." + str("key")); reply(nil, nil)
        case "app.quit":   // cmd-Q från sidan (WKWebView kan svälja tangentekvivalenten innan menyn ser den)
            reply(["ok": true], nil)
            #if os(macOS)
            DispatchQueue.main.async { NSApp.terminate(nil) }
            #endif
        case "report": onReport?(str("json")); reply(nil, nil)
        case "log": NSLog("SEQ4 page: %@", str("text")); reply(nil, nil)
        default: reply(nil, "unknown command " + cmd)
        }
    }
    private var preview: AVAudioPlayer?
    private func recent(_ u: URL) { UserDefaults.standard.set(u.path, forKey: "recent") }
    private func autosaveURL() -> URL {
        let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("BLONDA SEQ.4", isDirectory: true)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true); return d.appendingPathComponent("autosave.json")
    }
}
