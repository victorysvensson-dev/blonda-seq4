// BLONDA SEQ.4 – MIDI in (CoreMIDI): alla källor, råa meddelanden till sidan, som i BLONDA SOUNDS.
import CoreMIDI
import Foundation

final class MidiIn {
    private var client = MIDIClientRef(), port = MIDIPortRef()
    func start(_ on: @escaping (Int, Int, Int) -> Void) {
        MIDIClientCreateWithBlock("BLONDA SEQ.4" as CFString, &client) { [weak self] n in if n.pointee.messageID == .msgSetupChanged { self?.connectAll() } }
        MIDIInputPortCreateWithProtocol(client, "In" as CFString, ._1_0, &port) { list, _ in
            let p = list.unsafeSequence()
            for packet in p {
                let words = MIDIEventPacket.WordCollection(packet)
                for w in words {
                    let type = (w >> 28) & 0xF
                    guard type == 2 else { continue }   // MIDI 1.0 channel voice
                    let st = Int((w >> 16) & 0xFF), a = Int((w >> 8) & 0x7F), b = Int(w & 0x7F)
                    DispatchQueue.main.async { on(st, a, b) }
                }
            }
        }
        connectAll()
    }
    private func connectAll() { for i in 0..<MIDIGetNumberOfSources() { MIDIPortConnectSource(port, MIDIGetSource(i), nil) } }
}
