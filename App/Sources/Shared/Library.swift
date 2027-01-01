// BLONDA SEQ.4 – läser BLONDA SOUNDS-biblioteket (bara läsning; SOUNDS äger mappen):
//   <mapp>/<Typ>/<namn>.wav             ljuden
//   <mapp>/_Library/sounds/<id>.json    {id, name, type, file, tags, key, bpm, dur, u}
//   <mapp>/_Library/kits/<id>.json      {id, name, pads:[{s:<id>, vol, pit, pan, mode, choke} | null × 16]}
// Standardmappen är ~/Music/BLONDA SOUNDS (samma som SOUNDS på Mac). En annan mapp (t.ex. i iCloud Drive) väljs en gång och
// sparas som bokmärke. Ljud som bara ligger i molnet hämtas när de behövs.
import AVFoundation
import Foundation

final class Library {
    static let shared = Library()
    private let fm = FileManager.default
    private static let key = "library.bookmark"
    private(set) var root: URL
    private var scoped = false
    let selfTest = ProcessInfo.processInfo.arguments.contains("-selftest")

    #if os(macOS)
    private static let bookmarkOptions: URL.BookmarkCreationOptions = [.withSecurityScope], resolveOptions: URL.BookmarkResolutionOptions = [.withSecurityScope]
    #else
    private static let bookmarkOptions: URL.BookmarkCreationOptions = [], resolveOptions: URL.BookmarkResolutionOptions = []
    #endif
    init() {
        #if os(macOS)
        root = fm.urls(for: .musicDirectory, in: .userDomainMask)[0].resolvingSymlinksInPath().appendingPathComponent("BLONDA SOUNDS", isDirectory: true)
        #else
        // iPad/iPhone: ingen standardmapp går att nå (SOUNDS egen mapp är låst för andra appar); man väljer sin mapp i iCloud Drive en gång
        root = fm.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("BLONDA SOUNDS", isDirectory: true)
        #endif
        // Victorys riktiga bibliotek ligger i iCloud Drive/BLONDA SOUNDS (SOUNDS föreslår det för synk med iPad); Music/BLONDA SOUNDS kan vara ett tomt
        // bibliotek som SOUNDS skapade första gången. Går iCloud-mappen att läsa (utanför sandlådan gör den det) används den när Music-mappen är tom.
        #if os(macOS)
        if !selfTest, UserDefaults.standard.data(forKey: Library.key) == nil, Library.count(root) == 0, Library.count(Library.iCloudFolder) > 0 { root = Library.iCloudFolder }
        #endif
        if selfTest { root = fm.temporaryDirectory.appendingPathComponent("seq4 selftest library", isDirectory: true); try? fm.removeItem(at: root); SelfTestLibrary.make(in: root) }
        else if let d = UserDefaults.standard.data(forKey: Library.key) {
            var stale = false
            if let u = try? URL(resolvingBookmarkData: d, options: Library.resolveOptions, relativeTo: nil, bookmarkDataIsStale: &stale) { root = u; scoped = u.startAccessingSecurityScopedResource(); if stale { remember(u) } }
        }
    }
    private func remember(_ u: URL) { if let d = try? u.bookmarkData(options: Library.bookmarkOptions, includingResourceValuesForKeys: nil, relativeTo: nil) { UserDefaults.standard.set(d, forKey: Library.key) } }
    var exists: Bool { fm.fileExists(atPath: root.appendingPathComponent("_Library/sounds").path) }
    /// iCloud Drive/BLONDA SOUNDS – där SOUNDS lägger biblioteket när man väljer iCloud för synk mellan Mac och iPad
    static var iCloudFolder: URL {
        #if os(macOS)
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Mobile Documents/com~apple~CloudDocs/BLONDA SOUNDS", isDirectory: true)
        #else
        return URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("BLONDA SOUNDS", isDirectory: true)   // iOS: ingen nåbar iCloud-sökväg; man väljer mappen själv
        #endif
    }
    static func count(_ u: URL) -> Int { ((try? FileManager.default.contentsOfDirectory(atPath: u.appendingPathComponent("_Library/sounds").path)) ?? []).filter { $0.hasSuffix(".json") }.count }
    var isEmpty: Bool { Library.count(root) == 0 }

    /// byter mapp (den valda, eller "BLONDA SOUNDS" i den om biblioteket ligger där)
    func use(folder picked: URL) -> Bool {
        var target = picked
        if !fm.fileExists(atPath: picked.appendingPathComponent("_Library").path), fm.fileExists(atPath: picked.appendingPathComponent("BLONDA SOUNDS/_Library").path) { target = picked.appendingPathComponent("BLONDA SOUNDS", isDirectory: true) }
        guard fm.fileExists(atPath: target.appendingPathComponent("_Library").path) else { return false }
        let ok = picked.startAccessingSecurityScopedResource()
        if scoped { root.stopAccessingSecurityScopedResource() }
        root = target; scoped = ok; remember(picked); return true
    }

    // MARK: läsa in
    private func scan(_ sub: String) -> [[String: Any]] {
        let d = root.appendingPathComponent("_Library/" + sub, isDirectory: true)
        var out: [String: [String: Any]] = [:]
        for u in (try? fm.contentsOfDirectory(at: d, includingPropertiesForKeys: nil)) ?? [] {
            let n = u.lastPathComponent
            if n.hasPrefix(".") && n.hasSuffix(".icloud") { try? fm.startDownloadingUbiquitousItem(at: d.appendingPathComponent(String(n.dropFirst().dropLast(7)))); continue }
            guard u.pathExtension == "json", let raw = try? Data(contentsOf: u), let o = (try? JSONSerialization.jsonObject(with: raw)) as? [String: Any], let id = o["id"] as? String else { continue }
            if let have = out[id], ((have["u"] as? NSNumber)?.doubleValue ?? 0) >= ((o["u"] as? NSNumber)?.doubleValue ?? 0) { continue }
            out[id] = o
        }
        return Array(out.values)
    }
    func list() -> [String: Any] {
        let sounds = scan("sounds").map { m -> [String: Any] in
            var o: [String: Any] = [:]
            for k in ["id", "name", "type", "file", "key", "bpm", "dur", "tags", "u"] { if let v = m[k] { o[k] = v } }
            if let f = m["file"] as? String { o["local"] = fm.fileExists(atPath: root.appendingPathComponent(f).path) }
            return o
        }.sorted { (($0["name"] as? String) ?? "").localizedCaseInsensitiveCompare(($1["name"] as? String) ?? "") == .orderedAscending }
        let kits = scan("kits").map { k -> [String: Any] in ["id": k["id"] ?? "", "name": k["name"] ?? "Kit", "pads": k["pads"] ?? []] }
            .sorted { (($0["name"] as? String) ?? "").localizedCaseInsensitiveCompare(($1["name"] as? String) ?? "") == .orderedAscending }
        let egna = Sampler.shared.list().sorted { (($0["name"] as? String) ?? "").localizedCaseInsensitiveCompare(($1["name"] as? String) ?? "") == .orderedAscending }
        var types = Set<String>(); for s in sounds { if let t = s["type"] as? String, !t.isEmpty { types.insert(t) } }; if !egna.isEmpty { types.insert("SEQ.4") }
        return ["root": root.path, "exists": exists || !egna.isEmpty, "empty": sounds.isEmpty, "icloud": Library.count(Library.iCloudFolder) > 0 && root.standardizedFileURL != Library.iCloudFolder.standardizedFileURL, "sounds": egna + sounds, "kits": kits, "types": types.sorted(), "own": Sampler.shared.folder.path]
    }

    /// avkodar ett ljud (wav, aiff, flac, mp3, m4a – allt AVAudioFile läser) till flyttal, i filens egen samplingsfrekvens
    struct Decoded { let L: [Float], R: [Float]?, rate: Double }
    func decode(id: String) -> Decoded? {
        guard let u = url(id: id) else { return nil }
        if !fm.fileExists(atPath: u.path) { try? fm.startDownloadingUbiquitousItem(at: u); return nil }
        guard let f = try? AVAudioFile(forReading: u, commonFormat: .pcmFormatFloat32, interleaved: false) else { return nil }
        let n = AVAudioFrameCount(min(f.length, 48000 * 60 * 10))   // högst tio minuter
        guard n > 0, let buf = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: n), (try? f.read(into: buf, frameCount: n)) != nil, let ch = buf.floatChannelData else { return nil }
        let len = Int(buf.frameLength); let L = Array(UnsafeBufferPointer(start: ch[0], count: len))
        let R = f.processingFormat.channelCount > 1 ? Array(UnsafeBufferPointer(start: ch[1], count: len)) : nil
        return Decoded(L: L, R: R, rate: f.processingFormat.sampleRate)
    }
    func url(id: String) -> URL? {
        if id.hasPrefix("local:") { return Sampler.shared.url(id: id) }
        guard let m = scan("sounds").first(where: { ($0["id"] as? String) == id }), let rel = m["file"] as? String else { return nil }; return root.appendingPathComponent(rel)
    }
}

/// Självtestets bibliotek: några syntetiska ljud och ett kit, i SOUNDS-format, så att testet går utan Victorys riktiga mapp.
enum SelfTestLibrary {
    static func make(in root: URL) {
        let fm = FileManager.default
        for d in ["Drums", "_Library/sounds", "_Library/kits"] { try? fm.createDirectory(at: root.appendingPathComponent(d), withIntermediateDirectories: true) }
        let sr = 48000.0
        func wav(_ name: String, _ gen: (Int) -> Float, _ frames: Int) {
            var d = Data(); func u32(_ v: UInt32) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 4)) }; func u16(_ v: UInt16) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 2)) }
            d.append("RIFF".data(using: .ascii)!); u32(UInt32(36 + frames * 2)); d.append("WAVEfmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(UInt32(sr)); u32(UInt32(sr) * 2); u16(2); u16(16); d.append("data".data(using: .ascii)!); u32(UInt32(frames * 2))
            for i in 0..<frames { var x = Int16(max(-1, min(1, gen(i))) * 32767).littleEndian; d.append(Data(bytes: &x, count: 2)) }
            try? d.write(to: root.appendingPathComponent("Drums/\(name).wav"))
        }
        var rng: UInt32 = 12345; func noise() -> Float { rng = rng &* 1664525 &+ 1013904223; return Float(Int32(bitPattern: rng)) / Float(Int32.max) }
        wav("Kick", { i in Float(sin(2 * .pi * (55 + 200 * exp(-Double(i) / 1500)) * Double(i) / sr)) * Float(exp(-Double(i) / 9000)) }, 24000)
        wav("Snare", { i in (noise() * 0.6 + Float(sin(2 * .pi * 190 * Double(i) / sr)) * 0.4) * Float(exp(-Double(i) / 4000)) }, 14400)
        wav("Hat", { i in noise() * 0.5 * Float(exp(-Double(i) / 1200)) }, 4800)
        wav("Clap", { i in noise() * 0.7 * Float(exp(-Double(i) / 3000)) }, 9600)
        let ids = ["kick", "snare", "hat", "clap"], names = ["Kick", "Snare", "Hat", "Clap"]
        for (i, id) in ids.enumerated() {
            let o: [String: Any] = ["id": id, "name": names[i], "type": "Drums", "file": "Drums/\(names[i]).wav", "u": 1, "tags": ["test"]]
            try? JSONSerialization.data(withJSONObject: o).write(to: root.appendingPathComponent("_Library/sounds/\(id).json"))
        }
        var pads: [Any] = ids.map { ["s": $0, "vol": 0, "pit": 0, "pan": 0, "mode": "shot", "choke": 0] }
        while pads.count < 16 { pads.append(NSNull()) }
        let kit: [String: Any] = ["id": "testkit", "name": "Test Kit", "pads": pads, "u": 1]
        try? JSONSerialization.data(withJSONObject: kit).write(to: root.appendingPathComponent("_Library/kits/testkit.json"))
    }
}
