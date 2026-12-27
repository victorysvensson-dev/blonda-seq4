// BLONDA SEQ.4 – egna ljud: spela in från ljudingången (mikrofon/ljudkort) eller ta in en ljudfil, och lägg på en pad.
// Ljuden sparas i appens egen mapp (Mac: ~/Music/BLONDA SEQ.4/Samples, iPad: Documents/Samples) med id "local:<uuid>" och ett
// register samples.json; SOUNDS-biblioteket rörs aldrig. Biblioteket listar dem under typen "SEQ.4".
import AVFoundation
import Foundation

final class Sampler {
    static let shared = Sampler()
    private let fm = FileManager.default
    let folder: URL
    private(set) var index: [String: [String: Any]] = [:]
    private var engine: AVAudioEngine?
    private var buffers: [[Float]] = [], rate: Double = 48000, channels = 1
    private(set) var recording = false
    var level: Float = 0   // senaste toppnivå (0..1), för mätaren i sidan

    init() {
        #if os(macOS)
        folder = fm.urls(for: .musicDirectory, in: .userDomainMask)[0].resolvingSymlinksInPath().appendingPathComponent("BLONDA SEQ.4/Samples", isDirectory: true)
        #else
        folder = fm.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Samples", isDirectory: true)
        #endif
        try? fm.createDirectory(at: folder, withIntermediateDirectories: true)
        if let d = try? Data(contentsOf: folder.appendingPathComponent("samples.json")), let o = (try? JSONSerialization.jsonObject(with: d)) as? [String: [String: Any]] { index = o }
    }
    private func save() { if let d = try? JSONSerialization.data(withJSONObject: index, options: [.sortedKeys]) { try? d.write(to: folder.appendingPathComponent("samples.json"), options: .atomic) } }
    func url(id: String) -> URL? { guard let f = index[id]?["file"] as? String else { return nil }; return folder.appendingPathComponent(f) }
    /// de egna ljuden i samma form som bibliotekets
    func list() -> [[String: Any]] { index.values.map { var o = $0; o["type"] = "SEQ.4"; o["local"] = true; return o } }

    // MARK: ta in en fil
    func importFile(_ u: URL, name: String? = nil) -> [String: Any]? {
        let ok = u.startAccessingSecurityScopedResource(); defer { if ok { u.stopAccessingSecurityScopedResource() } }
        guard let f = try? AVAudioFile(forReading: u) else { return nil }
        let id = "local:" + UUID().uuidString.lowercased(), file = id.dropFirst(6) + "." + (["wav", "aif", "aiff", "flac", "mp3", "m4a", "caf"].contains(u.pathExtension.lowercased()) ? u.pathExtension.lowercased() : "wav")
        let to = folder.appendingPathComponent(String(file))
        do { try fm.copyItem(at: u, to: to) } catch { return nil }
        let dur = Double(f.length) / f.fileFormat.sampleRate
        let o: [String: Any] = ["id": id, "name": name ?? u.deletingPathExtension().lastPathComponent, "file": String(file), "dur": dur, "u": Date().timeIntervalSince1970 * 1000, "tags": ["import"]]
        index[id] = o; save(); return o
    }
    func importData(_ d: Data, name: String) -> [String: Any]? {
        let tmp = fm.temporaryDirectory.appendingPathComponent("import-" + UUID().uuidString + "." + ((name as NSString).pathExtension.isEmpty ? "wav" : (name as NSString).pathExtension))
        do { try d.write(to: tmp) } catch { return nil }
        defer { try? fm.removeItem(at: tmp) }
        return importFile(tmp, name: (name as NSString).deletingPathExtension)
    }
    func remove(id: String) { if let u = url(id: id) { try? fm.removeItem(at: u) }; index[id] = nil; save() }
    func rename(id: String, name: String) { if index[id] != nil { index[id]!["name"] = name; index[id]!["u"] = Date().timeIntervalSince1970 * 1000; save() } }

    // MARK: spela in från ingången
    func start() -> String? {
        if recording { return nil }
        let e = AVAudioEngine(); let input = e.inputNode; let fmt = input.outputFormat(forBus: 0)
        guard fmt.sampleRate > 1000, fmt.channelCount > 0 else { return "no audio input" }
        rate = fmt.sampleRate; channels = Int(min(2, fmt.channelCount)); buffers = Array(repeating: [], count: channels); level = 0
        input.installTap(onBus: 0, bufferSize: 2048, format: fmt) { [weak self] buf, _ in
            guard let self, let ch = buf.floatChannelData else { return }
            let n = Int(buf.frameLength); var pk: Float = 0
            for c in 0..<self.channels { let p = ch[c]; for i in 0..<n { pk = max(pk, abs(p[i])) }; self.buffers[c].append(contentsOf: UnsafeBufferPointer(start: p, count: n)) }
            self.level = pk
            if self.buffers[0].count > Int(self.rate) * 60 { DispatchQueue.main.async { _ = self.stop(name: "Recording") } }   // högst en minut
        }
        do { e.prepare(); try e.start() } catch { input.removeTap(onBus: 0); return error.localizedDescription }
        engine = e; recording = true; return nil
    }
    /// stoppar, tar bort tystnaden i början (under −50 dB) och 0,2 s i slutet, sparar som 24-bitars WAV. nil = inget ljud.
    func stop(name: String) -> [String: Any]? {
        guard recording, let e = engine else { return nil }
        e.inputNode.removeTap(onBus: 0); e.stop(); engine = nil; recording = false
        guard var L = buffers.first, !L.isEmpty else { return nil }
        var R = channels > 1 ? buffers[1] : nil
        let thr: Float = 0.00316   // −50 dB
        var a = 0; while a < L.count && abs(L[a]) < thr && (R == nil || abs(R![a]) < thr) { a += 1 }
        var b = L.count; while b > a && abs(L[b - 1]) < thr && (R == nil || abs(R![b - 1]) < thr) { b -= 1 }
        guard b - a > Int(rate * 0.01) else { return nil }
        a = max(0, a - Int(rate * 0.005)); b = min(L.count, b + Int(rate * 0.2))
        L = Array(L[a..<b]); if R != nil { R = Array(R![a..<b]) }
        let id = "local:" + UUID().uuidString.lowercased(), file = String(id.dropFirst(6)) + ".wav", to = folder.appendingPathComponent(file)
        guard let fmt = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: rate, channels: AVAudioChannelCount(channels), interleaved: false),
              let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: AVAudioFrameCount(L.count)), let ch = buf.floatChannelData else { return nil }
        buf.frameLength = AVAudioFrameCount(L.count)
        L.withUnsafeBufferPointer { ch[0].update(from: $0.baseAddress!, count: L.count) }
        if let R { R.withUnsafeBufferPointer { ch[1].update(from: $0.baseAddress!, count: R.count) } }
        do {
            let f = try AVAudioFile(forWriting: to, settings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate, AVNumberOfChannelsKey: channels, AVLinearPCMBitDepthKey: 24, AVLinearPCMIsFloatKey: false, AVLinearPCMIsNonInterleaved: false], commonFormat: .pcmFormatFloat32, interleaved: false)
            try f.write(from: buf)
        } catch { return nil }
        let o: [String: Any] = ["id": id, "name": name, "file": file, "dur": Double(L.count) / rate, "u": Date().timeIntervalSince1970 * 1000, "tags": ["recording"]]
        index[id] = o; save(); return o
    }
}
