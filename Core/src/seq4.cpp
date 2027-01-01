// BLONDA SEQ.4 – motorn. Se seq4.hpp för hur den hänger ihop.
#include "blonda/seq4.hpp"
#include "pluggar.h"   // BLONDA MASTER: TAK (limiter) och mätarna
#include "bris/bris.h"   // BLONDA motor: BRIS (synthpads) och systrarna med samma röstfördelning
#include "blonda/dsp.hpp"
#include "blonda/glitch.hpp"   // SEQ.3:s BLONDA GLITCH på mastern (stutter, roll, reverse, stop, half, crush, gate)
#include "one/one.h"
#include "orgel/orgel.h"
#include "stav/stav.h"
#include "kor/kor.h"
#include "sloja/sloja.h"

// synthgrupper: id → motor ur blonda-motor. Nya läggs till i slutet (id:t sparas i projektfilen).
static bool kandSynth(const std::string& id) { return id == "bris" || id == "one" || id == "orgel" || id == "stav" || id == "kor" || id == "sloja"; }
static blonda::Motor* nyMotor(const std::string& id) {
    if (id == "bris") return new blonda::bris::Bris(); if (id == "one") return new blonda::one::One(); if (id == "orgel") return new blonda::orgel::Orgel();
    if (id == "stav") return new blonda::stav::Stav(); if (id == "kor") return new blonda::kor::Kor(); if (id == "sloja") return new blonda::sloja::Sloja();
    return nullptr;
}
#include <algorithm>
#include <cmath>
#include <cstring>

namespace blonda { namespace seq4 {

// ------------------------------------------------------------------------------------------------ hjälp
namespace {
constexpr double kPiD = 3.14159265358979323846;
inline float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }
inline float dbToGain(float db) { return std::pow(10.f, db / 20.f); }

// 4-punkts Hermite (samma som SEQ.3:s sampler)
inline float hermiteAt(const float* x, int n, double pos) {
    const int i = (int)pos; const float t = (float)(pos - i);
    auto at = [&](int k) { return (k >= 0 && k < n) ? x[k] : 0.f; };
    const float y0 = at(i - 1), y1 = at(i), y2 = at(i + 1), y3 = at(i + 2);
    const float c1 = .5f * (y2 - y0), c2 = y0 - 2.5f * y1 + 2.f * y2 - .5f * y3, c3 = .5f * (y3 - y0) + 1.5f * (y1 - y2);
    return ((c3 * t + c2) * t + c1) * t + y1;
}

/// enkel-producent/enkel-konsument-ring (UI → ljud, ljud → UI)
template <typename T, int N>
struct Ring {
    static_assert((N & (N - 1)) == 0, "power of two");
    T buf[N]; std::atomic<unsigned> w{0}, r{0};
    bool push(const T& v) { const unsigned wi = w.load(std::memory_order_relaxed); if (wi - r.load(std::memory_order_acquire) >= N) return false; buf[wi & (N - 1)] = v; w.store(wi + 1, std::memory_order_release); return true; }
    bool pop(T& v) { const unsigned ri = r.load(std::memory_order_relaxed); if (ri == w.load(std::memory_order_acquire)) return false; v = buf[ri & (N - 1)]; r.store(ri + 1, std::memory_order_release); return true; }
};

const char* kFxNames[FxTypes] = {"chorus", "flanger", "phaser", "tremolo", "autopan", "vibrato", "rotary", "plate", "hall", "room", "spring", "shimmer",
                                 "pingpong", "tapeecho", "overdrive", "distortion", "fuzz", "autowah", "autofilter", "ringmod",
                                 "calm", "dyneq", "deess", "clipper", "tape", "crush", "lofi", "punch", "drumbus", "grain", "butter", "eq", "djeq", "hpf", "lpf",
                                 "split", "unison", "harmony", "formant", "ott", "fold", "repeat", "tapestop", "stretch", "scratch"};
const char* kFxKeys[FkKeys] = {"rate", "depth", "delay", "voices", "width", "mix", "manual", "feedback", "stereo", "center", "stages", "sync", "shape", "speed",
                               "drive", "decay", "predelay", "size", "damp", "tone", "mod", "lowcut", "early", "tension", "drip", "shimmer", "time", "wow",
                               "level", "sens", "freq", "range", "reso", "mode", "type", "drift",
                               "sharp", "delta", "thresh", "f1", "f2", "f3", "g1", "g2", "g3", "ceiling", "soft", "bits",
                               "flutter", "hiss", "wobble", "noise", "punch", "sustain", "sub", "clip", "boom", "crunch", "air", "glue", "density", "spread", "pitch", "freeze", "age", "bump", "amount", "shack",
                               "lf", "lg", "lmf", "lmg", "hmf", "hmg", "q", "hf", "hg", "out", "low", "mid", "high", "slope",
                               "l0", "l1", "l2", "detune", "up", "i1", "i2", "i3", "vowel", "shift", "bias", "down", "hold", "div", "gate"};
}  // namespace

const char* fxTypeName(int t) { return t >= 0 && t < FxTypes ? kFxNames[t] : ""; }
const char* kFxKeyName(int k) { return k >= 0 && k < FkKeys ? kFxKeys[k] : ""; }

json::Value rackToJson(const std::vector<FxEntry>& r) {
    json::Value a = json::Value::array();
    for (const auto& e : r) {
        json::Value o = json::Value::object();
        o.at("id") = json::Value::string_(e.id); o.at("type") = json::Value::string_(fxTypeName(e.type)); o.at("on").type = json::Value::Bool; o.at("on").b = e.on;
        json::Value p = json::Value::object();
        for (int k = 0; k < FkKeys; ++k) if (e.has[k]) p.at(kFxKeys[k]) = json::Value::number(e.p[k]);
        o.at("p") = p; a.arr.push_back(o);
    }
    return a;
}
std::vector<FxEntry> rackFromJson(const json::Value& v) {
    std::vector<FxEntry> r;
    for (size_t i = 0; i < v.size() && r.size() < (size_t)kRack; ++i) {
        const json::Value& o = v[i]; FxEntry e; e.type = fxTypeOf(o["type"].strOr("")); if (e.type < 0) continue;
        e.id = o["id"].strOr(""); e.on = o["on"].type == json::Value::Bool ? o["on"].b : true;
        for (int k = 0; k < FkKeys; ++k) { e.p[k] = fxDefault(e.type, k); e.has[k] = fxHasKey(e.type, k); }
        for (const auto& kv : o["p"].obj) { const int k = fxKeyOf(kv.first); if (k >= 0 && fxHasKey(e.type, k)) { e.p[k] = (float)kv.second.numOr(e.p[k]); e.has[k] = true; } }
        r.push_back(e);
    }
    return r;
}

Project::Project() {
    static const char* names[kGroups] = {"A", "B", "C", "D", "E", "F", "G", "H"};
    for (int i = 0; i < kGroups; ++i) g[i].name = names[i];
    scenes.push_back(Scene{"Scene 1", {}});
    for (int i = 0; i < 3; ++i) { const auto& d = master::pluggDef(i + 1); for (int k = 0; k < d.antal; ++k) mchain[i].p[k] = d.p[k].std; }
}

// ------------------------------------------------------------------------------------------------ JSON
json::Value toJson(const Project& p) {
    using json::Value;
    Value o = Value::object();
    o.at("v") = Value::number(1); o.at("name") = Value::string_(p.name); o.at("bpm") = Value::number(p.bpm); o.at("swing") = Value::number(p.swing);
    Value gs = Value::array();
    for (int gi = 0; gi < kGroups; ++gi) {
        const Group& g = p.g[gi]; Value go = Value::object();
        go.at("name") = Value::string_(g.name); go.at("level") = Value::number(g.level); go.at("pan") = Value::number(g.pan);
        go.at("mute").type = Value::Bool; go.at("mute").b = g.mute; go.at("solo").type = Value::Bool; go.at("solo").b = g.solo; go.at("cur") = Value::number(g.cur);
        if (g.scSrc != -2 || g.scAmt > 0) { Value sc = Value::object(); sc.at("src") = Value::number(g.scSrc); sc.at("amt") = Value::number(g.scAmt); sc.at("att") = Value::number(g.scAtt); sc.at("rel") = Value::number(g.scRel); go.at("sc") = sc; }
        go.at("synth") = Value::string_(g.synth); go.at("preset") = Value::number(g.preset); go.at("root") = Value::number(g.root); go.at("gate") = Value::number(g.gate);
        go.at("rack") = rackToJson(g.rack);
        Value pads = Value::array();
        for (int pi = 0; pi < kPads; ++pi) {
            const Pad& d = g.pads[pi]; Value po = Value::object();
            po.at("sid") = Value::string_(d.sid); po.at("name") = Value::string_(d.name);
            po.at("level") = Value::number(d.level); po.at("pan") = Value::number(d.pan); po.at("tune") = Value::number(d.tune); po.at("decay") = Value::number(d.decay);
            po.at("attack") = Value::number(d.attack); po.at("tone") = Value::number(d.tone); po.at("mode") = Value::number(d.mode); po.at("choke") = Value::number(d.choke);
            po.at("cut").type = Value::Bool; po.at("cut").b = d.cut; po.at("mute").type = Value::Bool; po.at("mute").b = d.mute; po.at("start") = Value::number(d.start); po.at("end") = Value::number(d.end);
            if (!d.zones.empty()) { Value zs; zs.type = Value::Array; for (const Zone& z : d.zones) { Value zo; zo.type = Value::Object; zo.at("sid") = Value::string_(z.sid); zo.at("lo") = Value::number(z.lo); zo.at("hi") = Value::number(z.hi); zo.at("root") = Value::number(z.root); zo.at("keyLo") = Value::number(z.keyLo); zo.at("keyHi") = Value::number(z.keyHi); zo.at("level") = Value::number(z.level); zo.at("tune") = Value::number(z.tune); zs.arr.push_back(zo); } po.at("zones") = zs; }
            { Value sm; sm.type = Value::Object; sm.at("ampOn").type = Value::Bool; sm.at("ampOn").b = d.ampOn; sm.at("ampA") = Value::number(d.ampA); sm.at("ampD") = Value::number(d.ampD); sm.at("ampS") = Value::number(d.ampS); sm.at("ampR") = Value::number(d.ampR);
              sm.at("fType") = Value::number(d.fType); sm.at("fCut") = Value::number(d.fCut); sm.at("fRes") = Value::number(d.fRes); sm.at("fEnv") = Value::number(d.fEnv); sm.at("fA") = Value::number(d.fA); sm.at("fD") = Value::number(d.fD); sm.at("fS") = Value::number(d.fS); sm.at("fR") = Value::number(d.fR);
              sm.at("lfoShape") = Value::number(d.lfoShape); sm.at("lfoRate") = Value::number(d.lfoRate); sm.at("lfoPitch") = Value::number(d.lfoPitch); sm.at("lfoFilt") = Value::number(d.lfoFilt); sm.at("lfoAmp") = Value::number(d.lfoAmp); sm.at("velAmp") = Value::number(d.velAmp); sm.at("velFilt") = Value::number(d.velFilt); po.at("samp") = sm; }
            pads.arr.push_back(po);
        }
        go.at("pads") = pads;
        Value pats = Value::array();
        for (int k = 0; k < kPatterns; ++k) {
            const Pattern& pt = g.pat[k]; Value pv = Value::object(); pv.at("bars") = Value::number(pt.bars);
            Value st = Value::object();
            for (int pi = 0; pi < kPads; ++pi) {
                Value rows = Value::array();
                for (int s = 0; s < pt.length(); ++s) if (pt.st[pi][s].on) { Value t = Value::array(); t.arr.push_back(Value::number(s)); t.arr.push_back(Value::number(pt.st[pi][s].vel)); t.arr.push_back(Value::number(pt.st[pi][s].nudge)); const Step& st = pt.st[pi][s]; const bool l = st.len != 0, r = l || st.roll != 1, pr = r || st.prob != 100, nt = pr || st.note; if (nt) t.arr.push_back(Value::number(st.note)); if (pr) t.arr.push_back(Value::number(st.prob)); if (r) t.arr.push_back(Value::number(st.roll)); if (l) t.arr.push_back(Value::number(st.len)); rows.arr.push_back(t); }
                if (!rows.arr.empty()) st.at(std::to_string(pi)) = rows;
            }
            pv.at("steps") = st;
            Value mo = Value::object();
            for (int pi = 0; pi < kPads; ++pi) { Value lanes = Value::array(); for (int l = 0; l < kModLanes; ++l) { const Mod& m = pt.mod[pi][l]; Value vs = Value::array(); for (int s = 0; s < pt.length(); ++s) if (m.v[s] != 255) { Value t = Value::array(); t.arr.push_back(Value::number(s)); t.arr.push_back(Value::number(m.v[s])); vs.arr.push_back(t); } if (!vs.arr.empty()) { Value lv = Value::object(); lv.at("k") = Value::number(m.key); lv.at("l") = Value::number(l); lv.at("v") = vs; lanes.arr.push_back(lv); } } if (!lanes.arr.empty()) mo.at(std::to_string(pi)) = lanes; }
            if (!mo.obj.empty()) pv.at("mod") = mo;
            { Value rl = Value::array(); bool nagon = false; for (int pi = 0; pi < kPads; ++pi) { rl.arr.push_back(Value::number(pt.rowLen[pi])); if (pt.rowLen[pi]) nagon = true; } if (nagon) pv.at("rowLen") = rl; }
            pats.arr.push_back(pv);
        }
        go.at("patterns") = pats; gs.arr.push_back(go);
    }
    o.at("groups") = gs;
    Value sc = Value::array();
    for (const auto& s : p.scenes) { Value so = Value::object(); so.at("name") = Value::string_(s.name); Value pa = Value::array(); for (int i = 0; i < kGroups; ++i) pa.arr.push_back(Value::number(s.pat[i])); so.at("pat") = pa; sc.arr.push_back(so); }
    o.at("scenes") = sc;
    Value song = Value::array(); for (int i = 0; i < p.songLen; ++i) { Value e = Value::object(); e.at("scene") = Value::number(p.song[i].scene); e.at("bars") = Value::number(p.song[i].bars); song.arr.push_back(e); }
    o.at("song") = song; o.at("songOn").type = Value::Bool; o.at("songOn").b = p.songOn;
    { Value gs = Value::object(); gs.at("on").type = Value::Bool; gs.at("on").b = p.gseqOn; Value bl = Value::array(); for (int i = 0; i < p.gseqLen; ++i) { Value b = Value::object(); b.at("s") = Value::number(p.gseq[i].s); b.at("fx") = Value::number(p.gseq[i].fx); b.at("len") = Value::number(p.gseq[i].len); b.at("slice") = Value::number(p.gseq[i].slice); bl.arr.push_back(b); } gs.at("blocks") = bl; o.at("glitch") = gs; }
    Value mc = Value::array(); static const char* mcId[3] = {"ton", "tryck", "bredd"};
    for (int i = 0; i < 3; ++i) { Value c = Value::object(); c.at("id") = Value::string_(mcId[i]); c.at("on").type = Value::Bool; c.at("on").b = p.mchain[i].on; Value pa = Value::array(); const auto& d = master::pluggDef(i + 1); for (int k = 0; k < d.antal; ++k) pa.arr.push_back(Value::number(p.mchain[i].p[k])); c.at("p") = pa; mc.arr.push_back(c); }
    o.at("mchain") = mc;
    Value m = Value::object(); m.at("rack") = rackToJson(p.master); m.at("level") = Value::number(p.masterLevel);
    m.at("limiter").type = Value::Bool; m.at("limiter").b = p.limiter; m.at("ceiling") = Value::number(p.ceiling); m.at("in") = Value::number(p.limIn); m.at("scMaster") = Value::number(p.scMaster);
    o.at("master") = m;
    return o;
}

bool fromJson(const json::Value& v, Project& p, const std::function<std::shared_ptr<const SampleData>(const std::string&)>& sample) {
    if (v.type != json::Value::Object) return false;
    p.name = v["name"].strOr("Untitled"); p.bpm = std::min(300.0, std::max(20.0, v["bpm"].numOr(120))); p.swing = clampf((float)v["swing"].numOr(0), 0, 1);
    const json::Value& gs = v["groups"];
    for (int gi = 0; gi < kGroups && gi < (int)gs.size(); ++gi) {
        const json::Value& go = gs[gi]; Group& g = p.g[gi];
        g.name = go["name"].strOr(g.name); g.level = clampf((float)go["level"].numOr(1), 0, 2); g.pan = clampf((float)go["pan"].numOr(0), -1, 1);
        g.mute = go["mute"].numOr(0) > 0; g.solo = go["solo"].numOr(0) > 0; g.cur = std::min(kPatterns - 1, std::max(0, (int)go["cur"].numOr(0)));
        if (go["sc"].type == json::Value::Object) { const json::Value& sc = go["sc"]; g.scSrc = std::max(-4, std::min(kGroups - 1, (int)sc["src"].numOr(-2))); g.scAmt = clampf((float)sc["amt"].numOr(0), 0, 1); g.scAtt = clampf((float)sc["att"].numOr(.01), 0, 1); g.scRel = clampf((float)sc["rel"].numOr(.25), .01f, 4); }
        g.rack = rackFromJson(go["rack"]);
        g.synth = go["synth"].strOr(""); if (!kandSynth(g.synth)) g.synth = ""; g.preset = std::max(0, (int)go["preset"].numOr(1)); g.root = std::min(112, std::max(0, (int)go["root"].numOr(48))); g.gate = clampf((float)go["gate"].numOr(.5), .05f, 4);
        const json::Value& pads = go["pads"];
        for (int pi = 0; pi < kPads && pi < (int)pads.size(); ++pi) {
            const json::Value& po = pads[pi]; Pad& d = g.pads[pi]; if (po.type != json::Value::Object) continue;
            d.sid = po["sid"].strOr(""); d.name = po["name"].strOr("");
            d.level = clampf((float)po["level"].numOr(1), 0, 2); d.pan = clampf((float)po["pan"].numOr(0), -1, 1); d.tune = clampf((float)po["tune"].numOr(0), -24, 24);
            d.decay = clampf((float)po["decay"].numOr(1), 0, 1); d.attack = clampf((float)po["attack"].numOr(0), 0, 1); d.tone = clampf((float)po["tone"].numOr(0), -1, 1);
            d.mode = std::min(2, std::max(0, (int)po["mode"].numOr(0))); d.choke = std::min(4, std::max(0, (int)po["choke"].numOr(0)));
            d.cut = po["cut"].type == json::Value::Bool ? po["cut"].b : true; d.mute = po["mute"].numOr(0) > 0;
            d.start = clampf((float)po["start"].numOr(0), 0, 1); d.end = clampf((float)po["end"].numOr(1), 0, 1);
            d.zones.clear(); const json::Value& zs = po["zones"]; if (zs.type == json::Value::Array) for (const json::Value& zo : zs.arr) { if (zo.type != json::Value::Object || d.zones.size() >= 32) continue; Zone z; z.sid = zo["sid"].strOr(""); z.lo = std::min(127, std::max(1, (int)zo["lo"].numOr(1))); z.hi = std::min(127, std::max(1, (int)zo["hi"].numOr(127))); z.root = std::min(127, std::max(0, (int)zo["root"].numOr(60))); z.keyLo = std::min(127, std::max(0, (int)zo["keyLo"].numOr(0))); z.keyHi = std::min(127, std::max(0, (int)zo["keyHi"].numOr(127))); z.level = clampf((float)zo["level"].numOr(1), 0, 2); z.tune = clampf((float)zo["tune"].numOr(0), -24, 24);
                if (!z.sid.empty() && sample) { auto sp = sample(z.sid); if (sp) { z.s = sp.get(); p.keep.push_back(sp); } } d.zones.push_back(z); }
            const json::Value& sm = po["samp"]; if (sm.type == json::Value::Object) { d.ampOn = sm["ampOn"].type == json::Value::Bool ? sm["ampOn"].b : sm["ampOn"].numOr(0) > 0; d.ampA = clampf((float)sm["ampA"].numOr(0), 0, 10); d.ampD = clampf((float)sm["ampD"].numOr(.2), 0, 10); d.ampS = clampf((float)sm["ampS"].numOr(1), 0, 1); d.ampR = clampf((float)sm["ampR"].numOr(.1), 0, 10);
                d.fType = std::min(3, std::max(0, (int)sm["fType"].numOr(0))); d.fCut = clampf((float)sm["fCut"].numOr(1), 0, 1); d.fRes = clampf((float)sm["fRes"].numOr(0), 0, 1); d.fEnv = clampf((float)sm["fEnv"].numOr(0), -1, 1); d.fA = clampf((float)sm["fA"].numOr(0), 0, 10); d.fD = clampf((float)sm["fD"].numOr(.2), 0, 10); d.fS = clampf((float)sm["fS"].numOr(0), 0, 1); d.fR = clampf((float)sm["fR"].numOr(.1), 0, 10);
                d.lfoShape = std::min(4, std::max(0, (int)sm["lfoShape"].numOr(0))); d.lfoRate = clampf((float)sm["lfoRate"].numOr(2), .05f, 20); d.lfoPitch = clampf((float)sm["lfoPitch"].numOr(0), 0, 12); d.lfoFilt = clampf((float)sm["lfoFilt"].numOr(0), -1, 1); d.lfoAmp = clampf((float)sm["lfoAmp"].numOr(0), 0, 1); d.velAmp = clampf((float)sm["velAmp"].numOr(.85), 0, 1); d.velFilt = clampf((float)sm["velFilt"].numOr(0), 0, 1); }
            d.s = nullptr;
            if (!d.sid.empty() && sample) { auto sp = sample(d.sid); if (sp) { d.s = sp.get(); p.keep.push_back(sp); } }
        }
        const json::Value& pats = go["patterns"];
        for (int k = 0; k < kPatterns && k < (int)pats.size(); ++k) {
            const json::Value& pv = pats[k]; Pattern& pt = g.pat[k];
            pt.bars = std::min(kMaxBars, std::max(1, (int)pv["bars"].numOr(1)));
            for (size_t pi = 0; pi < pv["rowLen"].size() && pi < (size_t)kPads; ++pi) pt.rowLen[pi] = (uint8_t)std::min(128.0, std::max(0.0, pv["rowLen"][pi].numOr(0)));
            for (const auto& kv : pv["mod"].obj) {
                const int pi = std::atoi(kv.first.c_str()); if (pi < 0 || pi >= kPads) continue;
                for (size_t r = 0; r < kv.second.size(); ++r) { const json::Value& lv = kv.second[r]; const int l = (int)lv["l"].numOr(r); if (l < 0 || l >= kModLanes) continue; Mod& m = pt.mod[pi][l]; m.key = (uint8_t)std::min(11.0, std::max(0.0, lv["k"].numOr(0))); for (size_t q = 0; q < lv["v"].size(); ++q) { const int s = (int)lv["v"][q][0].numOr(-1); if (s >= 0 && s < kMaxSteps) m.v[s] = (uint8_t)std::min(254.0, std::max(0.0, lv["v"][q][1].numOr(255))); } }
            }
            for (const auto& kv : pv["steps"].obj) {
                const int pi = std::atoi(kv.first.c_str()); if (pi < 0 || pi >= kPads) continue;
                for (size_t r = 0; r < kv.second.size(); ++r) {
                    const json::Value& t = kv.second[r]; const int s = (int)t[0].numOr(-1); if (s < 0 || s >= kMaxSteps) continue;
                    pt.st[pi][s].on = 1; pt.st[pi][s].vel = (uint8_t)std::min(127.0, std::max(1.0, t[1].numOr(100))); pt.st[pi][s].nudge = (int8_t)std::min(50.0, std::max(-50.0, t[2].numOr(0))); pt.st[pi][s].note = (int8_t)std::min(24.0, std::max(-24.0, t[3].numOr(0))); pt.st[pi][s].prob = (uint8_t)std::min(100.0, std::max(0.0, t[4].numOr(100))); pt.st[pi][s].roll = (uint8_t)std::min(4.0, std::max(1.0, t[5].numOr(1))); pt.st[pi][s].len = (uint8_t)std::min(128.0, std::max(0.0, t[6].numOr(0)));
                }
            }
        }
    }
    p.scenes.clear();
    const json::Value& sc = v["scenes"];
    for (size_t i = 0; i < sc.size() && i < 64; ++i) { Scene s; s.name = sc[i]["name"].strOr("Scene " + std::to_string(i + 1)); for (int k = 0; k < kGroups; ++k) s.pat[k] = std::min(kPatterns - 1, std::max(0, (int)sc[i]["pat"][k].numOr(0))); p.scenes.push_back(s); }
    if (p.scenes.empty()) p.scenes.push_back(Scene{"Scene 1", {}});
    p.songLen = 0; for (size_t i = 0; i < v["song"].size() && i < (size_t)kSongMax; ++i) { p.song[p.songLen].scene = std::max(0, (int)v["song"][i]["scene"].numOr(0)); p.song[p.songLen].bars = std::max(1, std::min(64, (int)v["song"][i]["bars"].numOr(4))); ++p.songLen; }
    p.songOn = v["songOn"].type == json::Value::Bool ? v["songOn"].b : false;
    { const json::Value& gs = v["glitch"]; p.gseqOn = gs["on"].type == json::Value::Bool ? gs["on"].b : false; p.gseqLen = 0; for (size_t i = 0; i < gs["blocks"].size() && p.gseqLen < 32; ++i) { const json::Value& b = gs["blocks"][i]; Project::GlitchBlock g; g.s = std::max(0, std::min(15, (int)b["s"].numOr(0))); g.fx = std::max(1, std::min(7, (int)b["fx"].numOr(1))); g.len = clampf((float)b["len"].numOr(1), .25f, 16); g.slice = clampf((float)b["slice"].numOr(.25), .0625f, 4); p.gseq[p.gseqLen++] = g; } }
    for (int i = 0; i < 3 && i < (int)v["mchain"].size(); ++i) { const json::Value& c = v["mchain"][i]; p.mchain[i].on = c["on"].type == json::Value::Bool ? c["on"].b : false; const auto& d = master::pluggDef(i + 1); for (int k = 0; k < d.antal && k < (int)c["p"].size(); ++k) p.mchain[i].p[k] = std::min(d.p[k].max, std::max(d.p[k].min, c["p"][k].numOr(d.p[k].std))); }
    const json::Value& m = v["master"];
    p.master = rackFromJson(m["rack"]); p.masterLevel = clampf((float)m["level"].numOr(1), 0, 2);
    p.limiter = m["limiter"].type == json::Value::Bool ? m["limiter"].b : true; p.ceiling = clampf((float)m["ceiling"].numOr(-1), -3, 0); p.limIn = clampf((float)m["in"].numOr(0), 0, 18); p.scMaster = std::max(-1, std::min(kGroups - 1, (int)m["scMaster"].numOr(-1)));
    return true;
}

// ------------------------------------------------------------------------------------------------ motorn
// Tillståndsvariabelt filter (Cytomic/Zavalishin som SvfLP i dsp.hpp) med LP, HP och BP ur samma kärna.
struct Svf3 {
    float ic1 = 0, ic2 = 0, g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0;
    inline void set(float fc, float q, float sr) { fc = clampf(fc, 10.f, sr * .45f); g = std::tan(kPi * fc / sr); k = 1.f / q; a1 = 1.f / (1.f + g * (g + k)); a2 = g * a1; a3 = g * a2; }
    inline float process(float v0, int type) {
        const float v3 = v0 - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2.f * v1 - ic1; ic2 = 2.f * v2 - ic2;
        return type == 1 ? v2 : type == 2 ? v0 - k * v1 - v2 : v1;
    }
};
struct Voice {
    bool on = false;
    const SampleData* s = nullptr;
    int g = 0, p = 0, choke = 0, mode = 0;
    double pos = 0, rate = 1;
    float lv = 1, vel = 1, gl = .7f, gr = .7f;     // nivå (padens nivå × anslag), anslagets faktor, pan-vinster
    double attFrames = 0, endPos = 0;     // attack i utframes; var (i sampelframes) nedtoningen börjar (0 = ingen)
    double regStart = 0, regEnd = 0;      // utsnittet i sampelframes (regEnd = där ljudet slutar)
    float env = 1, rel = 1, relCoef = 1;  // nedtoningens faktor per frame (1 = ingen)
    bool releasing = false, killing = false; float killCoef = 1;
    long long age = 0;
    float tone = 0, lpc = 0, hpc = 0, zl[2] = {0, 0}, zh[2] = {0, 0};   // tonfilter: enpoliga LP/HP, koefficienter
    long long frame = 0;                  // frames spelade (för attacken)
    long long offIn = -1;                 // frames tills HOLD/LOOP-rösten släpps (notlängd per steg), −1 = aldrig
    int delay = 0;                        // frames kvar tills ljudet börjar (slaget ligger senare i blocket)
    // sampler: amp-kuvert, filter med kuvert, LFO (räknas var 16:e frame utom amp-kuvertet)
    bool samp = false, ampOn = false;
    float aEnv = 0, aA = 0, aD = 0, aS = 1, aR = 0; int aStage = 0;      // koefficienter (andel per frame mot målet), 0 attack 1 decay 2 sustain 3 release
    float fEnvV = 0, fA = 0, fD = 0, fS = 0, fR = 0; int fStage = 0, fType = 0; float fCut = 1, fRes = 0, fEnvAmt = 0, fVel = 0;
    Svf3 flt[2];
    int lfoShape = 0; double lfoPh = 0, lfoInc = 0; float lfoPitch = 0, lfoFilt = 0, lfoAmp = 0, shV = 0, lfoV = 0; uint32_t shSeed = 1;
    double rate0 = 1; float pitchMod = 1, ampMod = 1; int modCnt = 0;
};

struct ScheduledHit { bool on = false; int g = 0, p = 0; float vel = 1; long long at = 0; };

struct Retired { Project* proj = nullptr; FxRack* rack = nullptr; std::vector<FxEntry>* entries = nullptr; blonda::Motor* motor = nullptr; long long after = 0; };

struct Engine::Impl {
    Engine* self;
    // UI → ljud
    Ring<Cmd, 2048> cmds;
    std::atomic<Project*> pendingProj{nullptr};
    std::atomic<FxRack*> pendingRack[kGroups + 1] = {};
    std::atomic<std::vector<FxEntry>*> pendingEntries[kGroups + 1] = {};
    std::atomic<blonda::Motor*> pendingSynth[kGroups] = {}; std::atomic<bool> pendingSynthClear[kGroups] = {};
    // ljud → UI
    Ring<Retired, 256> retire;
    std::vector<Retired> waiting;   // på UI-tråden: väntar på sin tid
    std::vector<std::shared_ptr<const SampleData>> kept;   // sampel som bytts in med PadSample
    unsigned loadGen = 0, keptGen = 0;
    std::vector<std::string> rackSig[kGroups + 1];        // UI-tråden: vilka effekter som ligger i racken nu
    // ljudtrådens läge
    Project* proj = nullptr;
    FxRack* racks[kGroups + 1] = {};
    blonda::Motor* synth[kGroups] = {};
    struct NoteOff { bool on = false; int note = 0; long long at = 0; } noteOffs[kGroups][32];
    float sb[2][kBlock];   // synthens buffert
    Voice voices[kVoices];
    ScheduledHit sched[64];
    struct Rep { bool on = false; float vel = 1; int div = 4; long long next = 0; } rep[kGroups][kPads];   // note repeat: div = 16-delar × 4 per slag (0 = triol: 1/16T)
    bool recording = false;
    int songIx = -1; int songBars = 0; int curScene = -1;   // curScene: senast tillämpade scenen (−1 när ett mönster valts för hand)   // song-läget: aktuell post och takter kvar i den
    Ring<Event, 256> events;
    bool playing = false;
    double phaseBase = 0; long long songFrame = 0; double stepFramesNow = 0; uint32_t playSeed = 0, playCount = 0;   // playSeed: nytt frö per Play för stegens chans (renderingen får frö 0 → samma varje gång)   // fasen = phaseBase + songFrame / stepFrames; vid tempobyte flyttas det spelade in i phaseBase
    int pendPat[kGroups]; int pendScene = -1;
    long long age = 0;
    float gLevel[kGroups], gPanL[kGroups], gPanR[kGroups];   // utjämnade
    // sidechain: senaste trigg-frame per källa (0..7 grupper, 8 = tempo, 9 = extern/MIDI) och duck-kuvert per grupp
    long long scTrig[kGroups + 2] = {-1, -1, -1, -1, -1, -1, -1, -1, -1, -1}; float scEnv[kGroups] = {};
    float mLevel = 1;
    // buffertar
    float gb[kGroups][2][kBlock], mb[2][kBlock]; double dl[kBlock], dr[kBlock];
    master::Tak tak; master::Matare mat; double takP[3] = {0, -1, 100};
    // LIVE FX på mastern: glitch (SEQ.3:s), och ett filter (−1..1: lågpass sveper ner … högpass sveper upp) före MASTER-kedjan
    blonda::Glitch glitch; blonda::SvfLP flt[2]; float fltPos = 0, fltNu = 0; std::atomic<int> gxMask{0};
    master::Ton ton; master::Tryck tryck; master::Bredd bredd;
    // mätare
    std::atomic<float> peak[kGroups + 3];   // grupper, master L, R, sann topp
    std::atomic<uint32_t> hits[kGroups];
    std::atomic<float> lufsS{-70}, lufsM{-70}, takGr{0}, glueGr{0}, korrOut{0};
    std::atomic<float> phaseOut{0}, bpmOut{120}; std::atomic<int> songOut{-1}, sceneOut{-1};
    std::atomic<bool> playOut{false};

    explicit Impl(Engine* e) : self(e) { for (int i = 0; i < kGroups; ++i) { pendPat[i] = -1; gLevel[i] = 1; gPanL[i] = gPanR[i] = .7071f; peak[i] = 0; hits[i] = 0; } for (int i = kGroups; i < kGroups + 3; ++i) peak[i] = 0; }

    void prepare(double sr) {
        tak.forbered(sr); mat.forbered(sr); ton.forbered(sr); tryck.forbered(sr); bredd.forbered(sr); glitch.prepare(sr); flt[0].reset(); flt[1].reset();
        for (auto& v : voices) v.on = false;
    }

    // ---------------------------------------------------------------- röster
    void kill(Voice& v, double sec) { if (!v.on || v.killing) return; v.killing = true; v.killCoef = (float)std::exp(-1.0 / (self->sampleRate() * sec / 5.0)); }
    void toneCoefs(Voice& v) {
        const double sr = self->sampleRate();
        if (v.tone < 0) { const double f = 300.0 * std::pow(20000.0 / 300.0, 1.0 + v.tone); v.lpc = (float)(1.0 - std::exp(-2.0 * kPiD * f / sr)); v.hpc = 0; }
        else if (v.tone > 0) { const double f = 20.0 * std::pow(3000.0 / 20.0, v.tone); v.hpc = (float)(1.0 - std::exp(-2.0 * kPiD * f / sr)); v.lpc = 0; }
        else v.lpc = v.hpc = 0;
    }
    // en ton på en synthgrupp: noteOn nu (offset inom blocket försummas: BRIS räknar per block) och noteOff efter `len` frames (−1 = tills release)
    void synthNote(int g, int p, float vel, long long now, long long len, int semis = 0) {
        blonda::Motor* m = synth[g]; if (!m) return;
        const int note = std::max(0, std::min(127, proj->g[g].root + p + semis));
        m->noteOn(note, std::max(1, std::min(127, (int)std::lround(vel * 127))));
        for (auto& o : noteOffs[g]) if (o.on && o.note == note) o.on = false;
        if (len >= 0) for (auto& o : noteOffs[g]) if (!o.on) { o = NoteOff{true, note, now + std::max(1LL, len)}; break; }
        hits[g].fetch_or(1u << p, std::memory_order_relaxed);
    }
    void synthRelease(int g, int p) { blonda::Motor* m = synth[g]; if (!m) return; const int note = std::max(0, std::min(127, proj->g[g].root + p)); m->noteOff(note); for (auto& o : noteOffs[g]) if (o.on && o.note == note) o.on = false; }
    // lenFrames: notens längd i frames (0 = gruppens gate för synthar, ljudets längd för sampel; HOLD/LOOP-sampel släpps efter längden)
    void trigger(int g, int p, float vel, int offset, int semis = 0, long long lenFrames = 0, const Pattern* mpt = nullptr, int mstep = -1) {
        if (!proj) return;
        if (synth[g]) { scTrig[g] = self->frames_.load(std::memory_order_relaxed) + offset; const double stepFrames = self->sampleRate() * 60.0 / proj->bpm / 4.0; synthNote(g, p, vel, self->frames_.load(std::memory_order_relaxed) + offset, lenFrames > 0 ? lenFrames : (long long)(proj->g[g].gate * stepFrames), semis); return; }
        scTrig[g] = self->frames_.load(std::memory_order_relaxed) + offset;
        const Pad& d = proj->g[g].pads[p];
        if (d.mute) return;
        // zon: anslag 1..127 och tangent (60 + semis); utan passande zon används padens eget ljud
        const SampleData* smp = d.s; float zLevel = 1, zTune = 0; int zRoot = 60;
        if (!d.zones.empty()) {
            const int v127 = (int)std::lround(vel * 126) + 1, key = 60 + semis; const Zone* z = nullptr;
            for (const Zone& c : d.zones) if (c.s && c.s->frames >= 2 && v127 >= c.lo && v127 <= c.hi && key >= c.keyLo && key <= c.keyHi) { z = &c; break; }
            if (!z && !smp) for (const Zone& c : d.zones) if (c.s && c.s->frames >= 2 && key >= c.keyLo && key <= c.keyHi) { z = &c; break; }
            if (!z && !smp) for (const Zone& c : d.zones) if (c.s && c.s->frames >= 2) { z = &c; break; }
            if (z) { smp = z->s; zLevel = z->level; zTune = z->tune; zRoot = z->root; }
        }
        if (!smp || smp->frames < 2) return;
        // modulation per steg: fältens värden ersätter padens parametrar för just det här slaget
        float level = d.level, pan = d.pan, tune = d.tune, decay = d.decay, attack = d.attack, tone = d.tone, start = d.start, end = d.end, fCut = d.fCut, fRes = d.fRes;
        if (mpt && mstep >= 0) for (int l = 0; l < kModLanes; ++l) { const Mod& m = mpt->mod[p][l]; if (m.v[mstep] == 255) continue; const float u = m.v[mstep] / 254.f;
            switch (m.key) { case PkLevel: level = u * 2; break; case PkPan: pan = u * 2 - 1; break; case PkTune: tune = u * 48 - 24; break; case PkDecay: decay = u; break; case PkAttack: attack = u; break; case PkTone: tone = u * 2 - 1; break; case PkFCut: fCut = u; break; case PkFRes: fRes = u; break; case PkStart: start = u; break; case PkEnd: end = u; break; default: break; } }
        // choke och cut
        for (auto& v : voices) if (v.on && v.g == g && !v.killing) {
            if ((d.cut && v.p == p) || (d.choke && v.choke == d.choke && v.p != p)) kill(v, .008);
        }
        Voice* v = nullptr; long long oldest = -1;
        for (auto& c : voices) if (!c.on) { v = &c; break; }
        if (!v) for (auto& c : voices) if (oldest < 0 || c.age < oldest) { oldest = c.age; v = &c; }
        const double sr = self->sampleRate();
        Voice& x = *v; x = Voice();
        x.on = true; x.s = smp; x.g = g; x.p = p; x.choke = d.choke; x.mode = d.mode; x.age = age++;
        x.rate = std::pow(2.0, (tune + zTune + semis + 60 - zRoot) / 12.0) * smp->rate / sr; x.rate0 = x.rate;
        const bool hela = end <= start + 1e-4f;
        x.regStart = hela ? 0 : (double)start * smp->frames; x.regEnd = hela ? smp->frames : std::min<double>(smp->frames, (double)end * smp->frames);
        x.pos = x.regStart; x.delay = offset;   // slaget ligger `offset` frames in i blocket
        x.offIn = (x.mode != 0 && lenFrames > 0) ? lenFrames + offset : -1;
        x.vel = 1.f - d.velAmp * (1.f - vel * vel);   // anslagskurva: 1 = fullt; velAmp 0.85 (standard) = SEQ.4:s gamla kurva
        x.lv = level * x.vel * zLevel;
        // sampler
        x.ampOn = d.ampOn; x.fType = d.fType; x.samp = d.ampOn || d.fType || d.lfoPitch > 0 || d.lfoFilt != 0 || d.lfoAmp > 0;
        if (x.ampOn) { x.aA = coefFor(d.ampA, sr, 1.8); x.aD = coefFor(d.ampD, sr); x.aS = d.ampS; x.aR = coefFor(d.ampR, sr); x.aStage = d.ampA <= 0 ? 1 : 0; x.aEnv = d.ampA <= 0 ? 1.f : 0.f; }
        if (x.fType) { x.fA = coefFor(d.fA, sr, 1.8); x.fD = coefFor(d.fD, sr); x.fS = d.fS; x.fR = coefFor(d.fR, sr); x.fStage = d.fA <= 0 ? 1 : 0; x.fEnvV = d.fA <= 0 ? 1.f : 0.f; x.fCut = fCut; x.fRes = fRes; x.fEnvAmt = d.fEnv; x.fVel = d.velFilt * (vel - 1.f); }
        x.lfoShape = d.lfoShape; x.lfoInc = (d.lfoPitch > 0 || d.lfoFilt != 0 || d.lfoAmp > 0) ? d.lfoRate / sr : 0; x.lfoPitch = d.lfoPitch; x.lfoFilt = d.lfoFilt; x.lfoAmp = d.lfoAmp; x.shSeed = 0x9E3779B9u ^ (uint32_t)x.age;
        if (x.samp) sampMod(x);
        const float a = (pan + 1) * .25f * (float)kPiD; x.gl = std::cos(a) * 1.4142f; x.gr = std::sin(a) * 1.4142f;   // mitten = 1, kanten +3 dB
        x.attFrames = attack * attack * 2.0 * sr;
        x.tone = tone; toneCoefs(x);
        if (d.mode == 0 && decay < .999f) {
            const double len = std::max(sr * .01 * x.rate, decay * decay * (x.regEnd - x.regStart));   // i sampelframes, inom utsnittet
            const double tail = std::max(sr * .005 * x.rate, len * .3);
            x.endPos = x.regStart + len - tail; x.relCoef = (float)std::exp(-5.0 * x.rate / tail);
        }
        hits[g].fetch_or(1u << p, std::memory_order_relaxed);
    }
    void release(int g, int p) { if (synth[g]) { synthRelease(g, p); return; } for (auto& v : voices) if (v.on && v.g == g && v.p == p && v.mode != 0 && !v.releasing) { if (v.ampOn) { if (v.aStage != 3) { v.aStage = 3; v.fStage = 3; } } else { v.releasing = true; v.relCoef = (float)std::exp(-5.0 / (self->sampleRate() * .03)); } } }
    // sampler-modulation var 16:e frame: LFO (tonhöjd, filter, nivå), filterkoefficienter ur cut + kuvert + anslag + LFO
    // attack: når 1 (mot 1.2) efter `sec`; decay/release: −35 dB efter `sec` (tidskonstant sec/4)
    static float coefFor(float sec, double sr, double div = 4.0) { return sec <= 0 ? 1.f : (float)(1.0 - std::exp(-div / (sec * sr))); }
    void sampMod(Voice& v) {
        const double sr = self->sampleRate();
        if (v.lfoInc > 0) {
            v.lfoPh += v.lfoInc * 16; if (v.lfoPh >= 1) { v.lfoPh -= std::floor(v.lfoPh); v.shSeed = v.shSeed * 1664525u + 1013904223u; v.shV = (float)((v.shSeed >> 8) & 0xffff) / 32768.f - 1.f; }
            const double ph = v.lfoPh; float o;
            switch (v.lfoShape) { case 1: o = (float)(ph < .5 ? ph * 4 - 1 : 3 - ph * 4); break; case 2: o = (float)(1 - ph * 2); break; case 3: o = ph < .5 ? 1.f : -1.f; break; case 4: o = v.shV; break; default: o = (float)std::sin(ph * 2 * kPiD); }
            v.lfoV = o;
            v.pitchMod = v.lfoPitch > 0 ? (float)std::pow(2.0, v.lfoPitch * o / 12.0) : 1.f;
            v.rate = v.rate0 * v.pitchMod;
            v.ampMod = 1.f - v.lfoAmp * (1.f - o) * .5f;
        }
        if (v.fType) {
            const float c = clampf(v.fCut + v.fEnvAmt * v.fEnvV + v.fVel + v.lfoFilt * v.lfoV * .5f, 0.f, 1.f);
            const float fc = 20.f * std::pow(1000.f, c), q = .707f + v.fRes * v.fRes * 12.f;
            v.flt[0].set(fc, q, (float)sr); v.flt[1].set(fc, q, (float)sr);
        }
    }
    void renderVoice(Voice& v, int n) {
        float* L = gb[v.g][0]; float* R = gb[v.g][1];
        const SampleData* s = v.s; const int fr = s->frames; const float* sl = s->L.data(); const float* srr = s->R.empty() ? sl : s->R.data();
        const double re = v.regEnd > 0 ? v.regEnd : fr;
        for (int i = 0; i < n; ++i) {
            if (v.delay > 0) { --v.delay; if (v.offIn > 0) --v.offIn; continue; }
            if (v.offIn > 0 && --v.offIn == 0 && !v.releasing && !v.killing) { if (v.ampOn) { v.aStage = 3; v.fStage = 3; } else { v.releasing = true; v.relCoef = (float)std::exp(-5.0 / (self->sampleRate() * .03)); } }
            if (v.samp && (v.modCnt++ & 15) == 0) sampMod(v);
            if (v.pos >= re) { if (v.mode == 2 && !v.releasing && !v.killing) v.pos -= (re - v.regStart); else { v.on = false; return; } }
            float l = hermiteAt(sl, fr, v.pos), r = hermiteAt(srr, fr, v.pos);
            // envelope
            float e = v.env;
            if (v.ampOn) {
                switch (v.aStage) {
                case 0: v.aEnv += (1.2f - v.aEnv) * v.aA; if (v.aEnv >= 1.f) { v.aEnv = 1.f; v.aStage = 1; } break;
                case 1: v.aEnv += (v.aS - v.aEnv) * v.aD; if (std::fabs(v.aEnv - v.aS) < 1e-3f) v.aStage = 2; break;
                case 2: v.aEnv = v.aS; break;
                default: v.aEnv += (0.f - v.aEnv) * v.aR; if (v.aEnv < 1e-4f) { v.on = false; return; } break;
                }
                e *= v.aEnv;
            }
            if (v.fType) {
                switch (v.fStage) {
                case 0: v.fEnvV += (1.2f - v.fEnvV) * v.fA; if (v.fEnvV >= 1.f) { v.fEnvV = 1.f; v.fStage = 1; } break;
                case 1: v.fEnvV += (v.fS - v.fEnvV) * v.fD; if (std::fabs(v.fEnvV - v.fS) < 1e-3f) v.fStage = 2; break;
                case 2: break;
                default: v.fEnvV += (0.f - v.fEnvV) * v.fR; break;
                }
                l = v.flt[0].process(l, v.fType); r = v.flt[1].process(r, v.fType);
            }
            e *= v.ampMod;
            if (v.frame < v.attFrames) e *= (float)(v.frame / v.attFrames);
            if (v.endPos > 0 && v.pos >= v.endPos) v.env *= v.relCoef;
            if (v.releasing) v.env *= v.relCoef;
            if (v.killing) v.env *= v.killCoef;
            // tonfilter
            if (v.lpc > 0) { v.zl[0] += v.lpc * (l - v.zl[0]); v.zl[1] += v.lpc * (r - v.zl[1]); l = v.zl[0]; r = v.zl[1]; }
            else if (v.hpc > 0) { v.zh[0] += v.hpc * (l - v.zh[0]); v.zh[1] += v.hpc * (r - v.zh[1]); l -= v.zh[0]; r -= v.zh[1]; }
            const float g = e * v.lv;
            L[i] += l * g * v.gl; R[i] += r * g * v.gr;
            v.pos += v.rate; ++v.frame;
            if (v.env < 1e-4f) { v.on = false; return; }
            if (v.ampOn && v.aStage == 3 && v.aEnv < 1e-4f) { v.on = false; return; }
            // slutet på ett ljud utan nedtoning: de sista 64 framen tonas så att det inte knäpper
            if (v.mode != 2 && v.pos > re - 64 * v.rate && v.endPos <= 0 && !v.releasing && !v.killing) { v.releasing = true; v.relCoef = (float)std::exp(-5.0 / 64.0); }
        }
    }

    // ---------------------------------------------------------------- kommandon
    void adopt(long long now) {
        if (Project* np = pendingProj.exchange(nullptr, std::memory_order_acq_rel)) {
            for (auto& v : voices) kill(v, .005);
            if (proj) retire.push(Retired{proj, nullptr, nullptr, nullptr, now + (long long)(self->sampleRate() * .5)});
            proj = np; self->cur_.store(np, std::memory_order_release);
            for (int i = 0; i < kGroups; ++i) pendPat[i] = -1; pendScene = -1;
            takP[1] = proj->ceiling; takP[0] = proj->limIn; mLevel = proj->masterLevel;
        }
        for (int i = 0; i < kGroups; ++i) {
            if (pendingSynthClear[i].exchange(false, std::memory_order_acq_rel)) { if (synth[i]) { retire.push(Retired{nullptr, nullptr, nullptr, synth[i], now}); synth[i] = nullptr; } }
            if (blonda::Motor* ns = pendingSynth[i].exchange(nullptr, std::memory_order_acq_rel)) { if (synth[i]) retire.push(Retired{nullptr, nullptr, nullptr, synth[i], now}); synth[i] = ns; for (auto& o : noteOffs[i]) o.on = false; }
        }
        for (int i = 0; i <= kGroups; ++i) {
            if (FxRack* nr = pendingRack[i].exchange(nullptr, std::memory_order_acq_rel)) { if (racks[i]) retire.push(Retired{nullptr, racks[i], nullptr, nullptr, now}); racks[i] = nr; }
            if (auto* ne = pendingEntries[i].exchange(nullptr, std::memory_order_acq_rel)) {
                if (racks[i] && proj) { const int n = std::min<int>(racks[i]->n, (int)ne->size()); for (int k = 0; k < n; ++k) if (racks[i]->fx[k]->type() == (*ne)[k].type) racks[i]->fx[k]->set((*ne)[k], proj->bpm); }
                retire.push(Retired{nullptr, nullptr, ne, nullptr, now});
            }
        }
    }
    void command(const Cmd& c, long long now) {
        if (!proj) return;
        auto G = [&](int g) -> Group* { return g >= 0 && g < kGroups ? &proj->g[g] : nullptr; };
        switch (c.t) {
        case Cmd::Play: if (!playing) { playing = true; phaseBase = 0; playSeed = ++playCount * 0x9E3779B9u; songFrame = -tak.latens(); stepFramesNow = 0; /* steg 0 hörs masterns fördröjning efter play, som allt annat */ for (int i = 0; i < kGroups; ++i) if (pendPat[i] >= 0) { proj->g[i].cur = pendPat[i]; pendPat[i] = -1; } applyScene(); songIx = -1; if (proj->songOn) songStart(); } break;
        case Cmd::Stop: playing = false; songIx = -1; for (auto& v : voices) if (v.on && v.mode == 2) kill(v, .02); for (int i = 0; i < kGroups; ++i) if (synth[i]) { synth[i]->allNotesOff(); for (auto& o : noteOffs[i]) o.on = false; } break;
        case Cmd::Panic: for (auto& v : voices) kill(v, .005); for (int i = 0; i < kGroups; ++i) if (synth[i]) { synth[i]->allNotesOff(); for (auto& o : noteOffs[i]) o.on = false; } break;
        case Cmd::Bpm: if (stepFramesNow > 0) { phaseBase += (songFrame + tak.latens()) / stepFramesNow; songFrame = -tak.latens(); } proj->bpm = std::min(300.0, std::max(20.0, (double)c.v)); stepFramesNow = self->sampleRate() * 60.0 / proj->bpm / 4.0; break;   // tempo-synkade effekter: sidan skickar racken igen (setRack) efter ett tempobyte
        case Cmd::Swing: proj->swing = clampf(c.v, 0, 1); break;
        case Cmd::Hit: {
            const long long at = (long long)c.at - tak.latens();   // schemalagda slag hörs på sin tid trots masterns fördröjning
            if (at <= now) { if (c.g >= 0 && c.g < kGroups && synth[c.g]) synthNote(c.g, c.p, clampf(c.v, 0, 1), now, -1, c.i); else trigger(c.g, c.p, clampf(c.v, 0, 1), 0, c.i); }
            else { for (auto& s : sched) if (!s.on) { s = ScheduledHit{true, c.g, c.p, clampf(c.v, 0, 1), at}; break; } }
            if (recording && playing && c.g >= 0 && c.g < kGroups && c.p >= 0 && c.p < kPads) record(c.g, c.p, clampf(c.v, 0, 1), now, (int)c.i);
            break; }
        case Cmd::Repeat: if (c.g >= 0 && c.g < kGroups && c.p >= 0 && c.p < kPads) { Rep& r = rep[c.g][c.p]; r.on = true; r.vel = clampf(c.v, 0, 1); r.div = std::max(0, std::min(64, (int)c.k)); r.next = -1; } break;
        case Cmd::RepeatOff: if (c.g >= 0 && c.g < kGroups && c.p >= 0 && c.p < kPads) rep[c.g][c.p].on = false; else if (c.g < 0) for (auto& row : rep) for (auto& r : row) r.on = false; break;
        case Cmd::Record: recording = c.v > 0; break;
        case Cmd::SongSet: if (c.i >= 0 && c.i < kSongMax) { proj->song[c.i].scene = std::max(0, (int)c.k); proj->song[c.i].bars = std::max(1, std::min(64, (int)c.v)); } break;
        case Cmd::SongLen: proj->songLen = std::max(0, std::min(kSongMax, (int)c.v)); if (songIx >= proj->songLen) songIx = -1; break;
        case Cmd::SongOn: proj->songOn = c.v > 0; if (proj->songOn && playing && songIx < 0) songStart(); if (!proj->songOn) songIx = -1; break;
        case Cmd::Release: release(c.g, c.p); break;
        case Cmd::StepOn: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.k >= 0 && c.k < kMaxSteps && c.p >= 0 && c.p < kPads) { Step& s = g->pat[c.i].st[c.p][c.k]; s.on = c.v > 0; if (s.on && s.vel == 0) s.vel = 100; } break;
        case Cmd::StepVel: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.k >= 0 && c.k < kMaxSteps && c.p >= 0 && c.p < kPads) g->pat[c.i].st[c.p][c.k].vel = (uint8_t)clampf(c.v, 1, 127); break;
        case Cmd::StepNote: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.k >= 0 && c.k < kMaxSteps && c.p >= 0 && c.p < kPads) g->pat[c.i].st[c.p][c.k].note = (int8_t)clampf(c.v, -24, 24); break;
        case Cmd::StepProb: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.k >= 0 && c.k < kMaxSteps && c.p >= 0 && c.p < kPads) g->pat[c.i].st[c.p][c.k].prob = (uint8_t)clampf(c.v, 0, 100); break;
        case Cmd::StepRoll: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.k >= 0 && c.k < kMaxSteps && c.p >= 0 && c.p < kPads) g->pat[c.i].st[c.p][c.k].roll = (uint8_t)clampf(c.v, 1, 4); break;
        case Cmd::StepLen: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.k >= 0 && c.k < kMaxSteps && c.p >= 0 && c.p < kPads) g->pat[c.i].st[c.p][c.k].len = (uint8_t)clampf(c.v, 0, 128); break;
        case Cmd::ModKey: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.k >= 0 && c.k < kModLanes && c.p >= 0 && c.p < kPads) { Mod& m = g->pat[c.i].mod[c.p][c.k]; m.key = (uint8_t)clampf(c.v, 0, 11); for (auto& x : m.v) x = 255; } break;
        case Cmd::ModSet: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.p >= 0 && c.p < kPads) { const int l = c.k / kMaxSteps, s = c.k % kMaxSteps; if (l >= 0 && l < kModLanes && s >= 0) g->pat[c.i].mod[c.p][l].v[s] = c.v < 0 ? 255 : (uint8_t)std::lround(clampf(c.v, 0, 1) * 254); } break;
        case Cmd::RowLen: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.p >= 0 && c.p < kPads) g->pat[c.i].rowLen[c.p] = (uint8_t)clampf(c.v, 0, 128); break;
        case Cmd::ScTrig: scTrig[kGroups + 1] = now; break;
        case Cmd::GxHold: { const double stepFrames = proj ? self->sampleRate() * 60.0 / proj->bpm / 4.0 : 6000; const int slice = (int)std::max(32.0, c.v * stepFrames); glitch.holdSet(c.g, c.p, now, slice, (float)(c.at / 1000.0), slice, c.i); break; }
        case Cmd::GxFilter: fltPos = clampf(c.v, -1, 1); break;
        case Cmd::StepNudge: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns && c.k >= 0 && c.k < kMaxSteps && c.p >= 0 && c.p < kPads) g->pat[c.i].st[c.p][c.k].nudge = (int8_t)clampf(c.v, -50, 50); break;
        case Cmd::ClearPattern: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns) { for (int p = 0; p < kPads; ++p) for (int s = 0; s < kMaxSteps; ++s) g->pat[c.i].st[p][s] = Step(); } break;
        case Cmd::PatternBars: if (Group* g = G(c.g)) if (c.i >= 0 && c.i < kPatterns) g->pat[c.i].bars = std::min(kMaxBars, std::max(1, (int)c.v)); break;
        case Cmd::Pattern: if (G(c.g) && c.i >= 0 && c.i < kPatterns) { if (playing) pendPat[c.g] = c.i; else proj->g[c.g].cur = c.i; curScene = -1; } break;
        case Cmd::Scene: if (c.i >= 0 && c.i < (int)proj->scenes.size()) { if (playing) pendScene = c.i; else { pendScene = c.i; applyScene(); } } break;
        case Cmd::PadParam: if (Group* g = G(c.g)) if (c.p >= 0 && c.p < kPads) {
            Pad& d = g->pads[c.p];
            switch (c.k) {
            case PkLevel: d.level = clampf(c.v, 0, 2); break; case PkPan: d.pan = clampf(c.v, -1, 1); break; case PkTune: d.tune = clampf(c.v, -24, 24); break;
            case PkDecay: d.decay = clampf(c.v, 0, 1); break; case PkAttack: d.attack = clampf(c.v, 0, 1); break; case PkTone: d.tone = clampf(c.v, -1, 1); break;
            case PkMode: d.mode = (int)clampf(c.v, 0, 2); break; case PkChoke: d.choke = (int)clampf(c.v, 0, 4); break; case PkCut: d.cut = c.v > 0; break; case PkMute: d.mute = c.v > 0; break;
            case PkStart: d.start = clampf(c.v, 0, 1); break; case PkEnd: d.end = clampf(c.v, 0, 1); break;
            case PkAmpOn: d.ampOn = c.v > 0; break; case PkAmpA: d.ampA = clampf(c.v, 0, 10); break; case PkAmpD: d.ampD = clampf(c.v, 0, 10); break; case PkAmpS: d.ampS = clampf(c.v, 0, 1); break; case PkAmpR: d.ampR = clampf(c.v, 0, 10); break;
            case PkFType: d.fType = (int)clampf(c.v, 0, 3); break; case PkFCut: d.fCut = clampf(c.v, 0, 1); break; case PkFRes: d.fRes = clampf(c.v, 0, 1); break; case PkFEnv: d.fEnv = clampf(c.v, -1, 1); break;
            case PkFA: d.fA = clampf(c.v, 0, 10); break; case PkFD: d.fD = clampf(c.v, 0, 10); break; case PkFS: d.fS = clampf(c.v, 0, 1); break; case PkFR: d.fR = clampf(c.v, 0, 10); break;
            case PkLfoRate: d.lfoRate = clampf(c.v, .05f, 20); break; case PkLfoShape: d.lfoShape = (int)clampf(c.v, 0, 4); break; case PkLfoPitch: d.lfoPitch = clampf(c.v, 0, 12); break; case PkLfoFilt: d.lfoFilt = clampf(c.v, -1, 1); break; case PkLfoAmp: d.lfoAmp = clampf(c.v, 0, 1); break;
            case PkVelAmp: d.velAmp = clampf(c.v, 0, 1); break; case PkVelFilt: d.velFilt = clampf(c.v, 0, 1); break;
            }
            // levande röster följer med (nivå, pan, ton), som i SEQ.3: en ratt ska höras på det som redan låter
            for (auto& v : voices) if (v.on && v.g == c.g && v.p == c.p) {
                if (c.k == PkLevel) v.lv = d.level * v.vel;
                if (c.k == PkPan) { const float a = (d.pan + 1) * .25f * (float)kPiD; v.gl = std::cos(a) * 1.4142f; v.gr = std::sin(a) * 1.4142f; }
                if (c.k == PkTone) { v.tone = d.tone; toneCoefs(v); }
            }
            break; }
        case Cmd::PadSample: if (Group* g = G(c.g)) if (c.p >= 0 && c.p < kPads) {
            const SampleData* old = g->pads[c.p].s; g->pads[c.p].s = (const SampleData*)c.ptr;
            if (old && old != g->pads[c.p].s) for (auto& v : voices) if (v.on && v.s == old) kill(v, .005);
            retire.push(Retired{nullptr, nullptr, nullptr, nullptr, now + (long long)(self->sampleRate() * .5)});   // håller collect() från att släppa det gamla samplet medan det tonar ut
            break; }
        case Cmd::GroupParam: if (Group* g = G(c.g)) {
            switch (c.k) { case GkLevel: g->level = clampf(c.v, 0, 2); break; case GkPan: g->pan = clampf(c.v, -1, 1); break; case GkMute: g->mute = c.v > 0; break; case GkSolo: g->solo = c.v > 0; break;
                case GkPreset: g->preset = (int)c.v; if (synth[c.g]) { synth[c.g]->allNotesOff(); synth[c.g]->loadPreset(g->preset); } break; case GkRoot: g->root = (int)clampf(c.v, 0, 112); break; case GkGate: g->gate = clampf(c.v, .05f, 4); break;
                case GkScSrc: g->scSrc = (int)clampf(c.v, -4, kGroups - 1); break; case GkScAmt: g->scAmt = clampf(c.v, 0, 1); break; case GkScAtt: g->scAtt = clampf(c.v, 0, 1); break; case GkScRel: g->scRel = clampf(c.v, .01f, 4); break; }
            break; }
        case Cmd::Master:
            switch (c.k) { case MkLevel: proj->masterLevel = mLevel = clampf(c.v, 0, 2); break; case MkLimiter: proj->limiter = c.v > 0; break; case MkCeiling: proj->ceiling = clampf(c.v, -3, 0); takP[1] = proj->ceiling; break; case MkIn: proj->limIn = clampf(c.v, 0, 18); takP[0] = proj->limIn; break;
                case MkChainOn: if (c.i >= 0 && c.i < 3) proj->mchain[c.i].on = c.v > 0; break;
                case MkScMaster: proj->scMaster = (int)clampf(c.v, -1, kGroups - 1); break; case MkChainParam: if (c.i >= 0 && c.i < 3) { const auto& d = master::pluggDef(c.i + 1); if (c.p >= 0 && c.p < d.antal) proj->mchain[c.i].p[c.p] = std::min(d.p[c.p].max, std::max(d.p[c.p].min, (double)c.v)); } break; }
            break;
        }
    }
    void songStart() { if (!proj || proj->songLen <= 0) { songIx = -1; return; } songIx = 0; songBars = proj->song[0].bars; pendScene = proj->song[0].scene; applyScene(); }
    void songBar() {   // ett taktslag ett har passerat i song-läget
        if (!proj || !proj->songOn || songIx < 0 || proj->songLen <= 0) return;
        if (--songBars > 0) return;
        songIx = (songIx + 1) % proj->songLen; songBars = proj->song[songIx].bars; pendScene = proj->song[songIx].scene; applyScene();
    }
    // inspelning: ett live-slag läggs på närmaste 16-del i gruppens spelande mönster
    void record(int g, int p, float vel, long long now, int semis = 0) {
        if (stepFramesNow <= 0) return;
        const double pos = phaseBase + (songFrame + tak.latens()) / stepFramesNow;   // där sequencern är (hörs = där slaget hamnar)
        Group& gr = proj->g[g]; Pattern& pt = gr.pat[gr.cur]; const int len = pt.length();
        const long long k = (long long)std::floor(pos + 0.5); if (k < 0) return;
        const int si = (int)(k % len); Step& st = pt.st[p][si]; st.on = 1; st.vel = (uint8_t)std::max(1, std::min(127, (int)std::lround(vel * 127))); st.nudge = 0; st.note = (int8_t)std::max(-24, std::min(24, semis));
        events.push(Event{Event::Step, (int16_t)g, (int16_t)p, (int16_t)gr.cur, (int16_t)si, (float)st.vel, (int16_t)st.note});
        (void)now;
    }
    void applyScene() {
        if (pendScene < 0 || !proj || pendScene >= (int)proj->scenes.size()) { pendScene = -1; return; }
        for (int i = 0; i < kGroups; ++i) { proj->g[i].cur = proj->scenes[pendScene].pat[i]; pendPat[i] = -1; }
        curScene = pendScene; pendScene = -1;
    }

    // ---------------------------------------------------------------- sequencern: stegen i blocket
    void sequence(int n, long long now) {
        const double sr = self->sampleRate();
        const double stepFrames = sr * 60.0 / proj->bpm / 4.0; stepFramesNow = stepFrames;
        // sequencern ligger masterns fördröjning före ljudet ut, så att slagen hörs exakt på sin tid
        const long long sf = songFrame + tak.latens();
        const double p0 = phaseBase + sf / stepFrames, p1 = phaseBase + (sf + n) / stepFrames;
        // taktslag ett: byten
        if (proj->gseqOn) for (long long k = (long long)std::ceil(p0); k < (long long)std::ceil(p1); ++k) for (int b = 0; b < proj->gseqLen; ++b) if (proj->gseq[b].s == (int)(k % 16)) { const long long f = now + (long long)std::llround((k - phaseBase) * stepFrames) - sf; glitch.queue(proj->gseq[b].fx, f, (long long)std::llround(proj->gseq[b].len * stepFrames), (int)std::max(32.0, proj->gseq[b].slice * stepFrames)); }
        for (long long k = (long long)std::ceil(p0); k < (long long)std::ceil(p1); ++k) if (k % 4 == 0) scTrig[kGroups] = now + (long long)std::llround((k - phaseBase) * stepFrames) - sf;   // tempo-källan: varje taktslag
        for (long long k = (long long)std::ceil(p0); k < (long long)std::ceil(p1); ++k) if (k % kStepsPerBar == 0) {
            if (k > 0) songBar();
            if (pendScene >= 0) applyScene();
            for (int i = 0; i < kGroups; ++i) if (pendPat[i] >= 0) { proj->g[i].cur = pendPat[i]; pendPat[i] = -1; }
        }
        const double sw = proj->swing * .5;   // udda 16-delar senare, upp till en halv 16-del (MPC 75 %)
        for (long long k = (long long)std::floor(p0) - 1; k <= (long long)std::floor(p1) + 1; ++k) {
            if (k < 0) continue;
            const double base = (double)k + ((k & 1) ? sw : 0.0);
            for (int gi = 0; gi < kGroups; ++gi) {
                Group& g = proj->g[gi]; const Pattern& pt = g.pat[g.cur];
                for (int pi = 0; pi < kPads; ++pi) {
                    const int si = (int)(k % pt.rowLength(pi));   // radens egen längd: kortare rader börjar om tidigare
                    const Step& s = pt.st[pi][si]; if (!s.on) continue;
                    const double e = base + s.nudge / 100.0;
                    // chans: avgörs en gång per steg och genomspelning (hash av stegräknaren k, grupp, pad och spelningens frö), så att
                    // alla slag i en roll får samma beslut oavsett blockgränser och renderingen blir densamma som live med samma frö
                    if (s.prob < 100) { uint32_t h = (uint32_t)k * 2654435761u ^ (uint32_t)(gi * 97 + pi * 7919) ^ playSeed; h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; if ((h % 100u) >= s.prob) continue; }
                    // händelsens frame räknas från fasens bas, så att den hamnar på exakt samma frame oavsett blockstorlek
                    for (int r = 0; r < s.roll; ++r) {
                        const long long f = (long long)std::llround((e + (double)r / s.roll - phaseBase) * stepFrames);
                        if (f >= sf && f < sf + n) trigger(gi, pi, s.vel / 127.f, (int)(f - sf), s.note, s.len > 0 ? (long long)std::llround(s.len * stepFrames / s.roll) : 0, &pt, si);
                    }
                }
            }
        }
        songFrame += n;
        (void)now; (void)p1;
    }

    // note repeat: hålls en pad slår den på rutnätet (spelar det) eller fritt från tryckögonblicket (stoppat)
    void repeats(int n, long long t0) {
        const double sr = self->sampleRate(), stepFrames = sr * 60.0 / proj->bpm / 4.0;
        for (int g = 0; g < kGroups; ++g) for (int p = 0; p < kPads; ++p) {
            Rep& r = rep[g][p]; if (!r.on) continue;
            const double stepsPer = r.div == 0 ? 2.0 / 3.0 : r.div == 1 ? 4.0 / 3.0 : r.div / 4.0, per = stepsPer * stepFrames;   // 0 = 1/16T, 1 = 1/8T, annars div/4 steg
            if (playing) {
                const long long sf = songFrame + tak.latens();   // samma klocka som sequencern, så slagen ligger på rutnätet
                for (long long k = (long long)std::floor((sf - phaseBase * stepFrames) / per) ; ; ++k) {
                    const long long f = (long long)std::llround(phaseBase * stepFrames + k * per); if (f >= sf + n) break;
                    if (f >= sf && (r.next < 0 || f >= r.next)) { trigger(g, p, r.vel, (int)(f - sf)); r.next = f + 1; if (recording) record(g, p, r.vel, t0); }
                }
            } else {
                if (r.next < 0) r.next = t0;
                while (r.next < t0 + n) { trigger(g, p, r.vel, (int)std::max(0LL, r.next - t0)); r.next += (long long)std::llround(per); }
            }
        }
    }

    // ---------------------------------------------------------------- ett block
    void process(float* L, float* R, int n) {
        const long long now = self->frames_.load(std::memory_order_relaxed);
        adopt(now);
        Cmd c; while (cmds.pop(c)) command(c, now);
        int done = 0;
        while (done < n) {
            const int m = std::min(kBlock, n - done);
            const long long t0 = now + done;
            for (int gi = 0; gi < kGroups; ++gi) { std::memset(gb[gi][0], 0, sizeof(float) * m); std::memset(gb[gi][1], 0, sizeof(float) * m); }
            if (proj) {
                repeats(m, t0);
                if (playing) sequence(m, t0);
                for (auto& s : sched) if (s.on && s.at < t0 + m) { trigger(s.g, s.p, s.vel, (int)std::max(0LL, s.at - t0)); s.on = false; }
                for (auto& v : voices) if (v.on) renderVoice(v, m);
                for (int gi = 0; gi < kGroups; ++gi) if (synth[gi]) {
                    for (auto& o : noteOffs[gi]) if (o.on && o.at < t0 + m) { synth[gi]->noteOff(o.note); o.on = false; }
                    synth[gi]->process(sb[0], sb[1], m);
                    for (int i = 0; i < m; ++i) { gb[gi][0][i] += sb[0][i]; gb[gi][1][i] += sb[1][i]; }
                }
            }
            std::memset(mb[0], 0, sizeof(float) * m); std::memset(mb[1], 0, sizeof(float) * m);
            bool anySolo = false;
            if (proj) for (int gi = 0; gi < kGroups; ++gi) anySolo |= proj->g[gi].solo;
            for (int gi = 0; gi < kGroups; ++gi) {
                float* l = gb[gi][0]; float* r = gb[gi][1];
                if (racks[gi] && racks[gi]->n) racks[gi]->process(l, r, m);
                const Group* g = proj ? &proj->g[gi] : nullptr;
                const bool open = g && !g->mute && (!anySolo || g->solo);
                const float tl = open ? g->level : 0.f; const float a = g ? (g->pan + 1) * .25f * (float)kPiD : .25f * (float)kPiD;
                const float tpl = std::cos(a), tpr = std::sin(a);
                // sidechain: källan (grupp/tempo/extern, eller projektets master när scSrc är −2) startar duck-kuvertet, som hålls scAtt s och släpper över scRel s
                int src = g ? g->scSrc : -1; if (src == -2) src = proj ? proj->scMaster : -1; if (src == gi) src = -1;
                const int si = src >= 0 ? src : src == -3 ? kGroups : src == -4 ? kGroups + 1 : -1;
                const float amt = (g && si >= 0) ? g->scAmt : 0.f; const long long trig = si >= 0 ? scTrig[si] : -1;
                const double sr = self->sampleRate(); const float relCoef = g ? (float)std::exp(-1.0 / (std::max(.01f, g->scRel) * sr)) : 1.f; const long long hall = g ? (long long)(g->scAtt * sr) : 0;
                float pk = 0;
                for (int i = 0; i < m; ++i) {
                    gLevel[gi] += (tl - gLevel[gi]) * .005f; gPanL[gi] += (tpl - gPanL[gi]) * .005f; gPanR[gi] += (tpr - gPanR[gi]) * .005f;
                    if (amt > 0) { const long long f = t0 + i; if (trig >= 0 && f >= trig && f < trig + std::max<long long>(1, hall)) scEnv[gi] = 1.f; else scEnv[gi] *= relCoef; } else scEnv[gi] = 0.f;
                    const float duck = 1.f - amt * scEnv[gi];
                    const float ol = l[i] * gLevel[gi] * gPanL[gi] * 1.4142f * duck, orr = r[i] * gLevel[gi] * gPanR[gi] * 1.4142f * duck;
                    mb[0][i] += ol; mb[1][i] += orr;
                    pk = std::max(pk, std::max(std::fabs(ol), std::fabs(orr)));
                }
                float cur = peak[gi].load(std::memory_order_relaxed); if (pk > cur) peak[gi].store(pk, std::memory_order_relaxed);
            }
            if (racks[kGroups] && racks[kGroups]->n) racks[kGroups]->process(mb[0], mb[1], m);
            glitch.process(mb[0], mb[1], m, t0); gxMask.store(glitch.activeMask(), std::memory_order_relaxed);
            // live-filtret: position −1..0 = lågpass från 20 kHz ner till 200 Hz, 0..1 = högpass från 20 Hz upp till 2 kHz (som SEQ.3:s xy)
            if (fltPos != 0 || fltNu != 0) { for (int i = 0; i < m; ++i) { fltNu += (fltPos - fltNu) * .0015f; const float f = fltNu; if (f < -.005f) { const float fc = 200.f * std::pow(100.f, 1.f + f); flt[0].set(fc, .9f, (float)self->sampleRate()); flt[1].set(fc, .9f, (float)self->sampleRate()); mb[0][i] = flt[0].process(mb[0][i]); mb[1][i] = flt[1].process(mb[1][i]); }
                else if (f > .005f) { const float fc = 20.f * std::pow(100.f, f * 1.15f); flt[0].set(fc, .9f, (float)self->sampleRate()); flt[1].set(fc, .9f, (float)self->sampleRate()); mb[0][i] -= flt[0].process(mb[0][i]); mb[1][i] -= flt[1].process(mb[1][i]); } else { flt[0].reset(); flt[1].reset(); } } }
            for (int i = 0; i < m; ++i) { dl[i] = mb[0][i] * mLevel; dr[i] = mb[1][i] * mLevel; }
            if (proj) { if (proj->mchain[0].on) ton.kor(dl, dr, m, proj->mchain[0].p); if (proj->mchain[1].on) tryck.kor(dl, dr, m, proj->mchain[1].p); if (proj->mchain[2].on) bredd.kor(dl, dr, m, proj->mchain[2].p); }
            tak.kor(dl, dr, m, takP, proj ? proj->limiter : true);
            float pl = 0, pr = 0;
            for (int i = 0; i < m; ++i) {
                const float l = (float)dl[i], r = (float)dr[i];
                L[done + i] = l; R[done + i] = r; mat.tick(dl[i], dr[i]);
                pl = std::max(pl, std::fabs(l)); pr = std::max(pr, std::fabs(r));
            }
            if (pl > peak[kGroups].load(std::memory_order_relaxed)) peak[kGroups].store(pl, std::memory_order_relaxed);
            if (pr > peak[kGroups + 1].load(std::memory_order_relaxed)) peak[kGroups + 1].store(pr, std::memory_order_relaxed);
            done += m;
        }
        const float tp = (float)mat.tpMax; mat.nollaMax(); if (tp > peak[kGroups + 2].load(std::memory_order_relaxed)) peak[kGroups + 2].store(tp, std::memory_order_relaxed);
        lufsS.store((float)mat.ls.kortvarig(), std::memory_order_relaxed); lufsM.store((float)mat.ls.momentan(), std::memory_order_relaxed);
        { const float tg = (float)tak.tagGr(), gg = proj && proj->mchain[1].on ? (float)tryck.tagGr() : 0.f;   // djupaste sänkningen sedan sidan läste
          if (tg < takGr.load(std::memory_order_relaxed)) takGr.store(tg, std::memory_order_relaxed); if (gg < glueGr.load(std::memory_order_relaxed)) glueGr.store(gg, std::memory_order_relaxed);
          korrOut.store((float)mat.korrelation(), std::memory_order_relaxed); }
        phaseOut.store((float)std::max(0.0, phaseBase + (stepFramesNow > 0 ? songFrame / stepFramesNow : 0.0)), std::memory_order_relaxed); playOut.store(playing, std::memory_order_relaxed); songOut.store(playing ? songIx : -1, std::memory_order_relaxed); sceneOut.store(curScene, std::memory_order_relaxed); bpmOut.store(proj ? (float)proj->bpm : 120.f, std::memory_order_relaxed);
        self->frames_.store(now + n, std::memory_order_relaxed);
    }
};

Engine::Engine() : m_(new Impl(this)) {}
Engine::~Engine() {
    collect();
    for (auto& w : m_->waiting) { delete w.proj; delete w.rack; delete w.entries; delete w.motor; }
    delete m_->proj; for (auto* r : m_->racks) delete r; for (auto* sy : m_->synth) delete sy; for (auto& a : m_->pendingSynth) delete a.load();
    if (Project* p = m_->pendingProj.load()) delete p;
    for (auto& a : m_->pendingRack) delete a.load();
    for (auto& a : m_->pendingEntries) delete a.load();
    delete m_;
}
void Engine::prepare(double sr) { sr_ = sr; m_->prepare(sr); }
void Engine::load(std::unique_ptr<Project> p) {
    bpmUi_ = p->bpm; ++m_->loadGen; Project* np = p.release();
    if (Project* old = m_->pendingProj.exchange(np, std::memory_order_acq_rel)) delete old;   // ljudtråden hann inte ta det förra: det var aldrig i bruk
}
void Engine::setRack(int group, const std::vector<FxEntry>& rack) {
    const int i = group < 0 ? kGroups : group; if (i > kGroups) return;
    std::vector<std::string> sig; for (const auto& e : rack) sig.push_back(fxTypeName(e.type));
    if (sig == m_->rackSig[i] && !sig.empty()) {
        auto* ne = new std::vector<FxEntry>(rack);
        if (auto* old = m_->pendingEntries[i].exchange(ne, std::memory_order_acq_rel)) delete old;
        return;
    }
    const double bpm = bpmUi_;
    FxRack* r = new FxRack();
    for (const auto& e : rack) { if (r->n >= kRack) break; r->fx[r->n++] = new Fx(e.type, sr_, e, bpm); }
    if (auto* old = m_->pendingRack[i].exchange(r, std::memory_order_acq_rel)) delete old;
    m_->rackSig[i] = sig;
}
void Engine::setSynth(int group, const std::string& synth, int preset) {
    if (group < 0 || group >= kGroups) return;
    blonda::Motor* b = nyMotor(synth);
    if (!b) { m_->pendingSynthClear[group].store(true, std::memory_order_release); if (auto* old = m_->pendingSynth[group].exchange(nullptr, std::memory_order_acq_rel)) delete old; return; }
    b->prepare(sr_); b->loadPreset(std::max(0, std::min(b->numPresets() - 1, preset)));
    if (auto* old = m_->pendingSynth[group].exchange(b, std::memory_order_acq_rel)) delete old;
}
std::vector<std::string> Engine::synthPresets(const std::string& synth) {
    std::vector<std::string> out; std::unique_ptr<blonda::Motor> b(nyMotor(synth)); if (!b) return out;
    for (int i = 0; i < b->numPresets(); ++i) out.push_back(b->presetName(i)); return out;
}
bool Engine::send(const Cmd& c) { if (c.t == Cmd::Bpm) bpmUi_ = std::min(300.0, std::max(20.0, (double)c.v)); return m_->cmds.push(c); }
void Engine::keepSample(std::shared_ptr<const SampleData> s) { if (s) { m_->kept.push_back(std::move(s)); m_->keptGen = m_->loadGen; } }
void Engine::collect() {
    Retired r; while (m_->retire.pop(r)) m_->waiting.push_back(r);
    const long long now = frames_.load(std::memory_order_relaxed);
    for (size_t i = 0; i < m_->waiting.size();) {
        if (m_->waiting[i].after <= now) { delete m_->waiting[i].proj; delete m_->waiting[i].rack; delete m_->waiting[i].entries; delete m_->waiting[i].motor; m_->waiting[i] = m_->waiting.back(); m_->waiting.pop_back(); }
        else ++i;
    }
    // sampel som bytts in med PadSample hålls tills nästa projekt är laddat och det gamla pensionerat (då pekar inget på dem längre)
    if (m_->keptGen != m_->loadGen && m_->waiting.empty() && !m_->pendingProj.load(std::memory_order_acquire)) { m_->kept.clear(); m_->keptGen = m_->loadGen; }
}
void Engine::meters(float out[kMeters], uint32_t padHits[kGroups]) {
    for (int i = 0; i < kGroups + 3; ++i) out[i] = m_->peak[i].exchange(0.f, std::memory_order_relaxed);
    out[11] = m_->lufsS.load(std::memory_order_relaxed); out[12] = m_->lufsM.load(std::memory_order_relaxed);
    out[16] = (float)m_->songOut.load(std::memory_order_relaxed); out[17] = (float)m_->sceneOut.load(std::memory_order_relaxed); out[18] = (float)m_->gxMask.load(std::memory_order_relaxed);
    out[13] = m_->playOut.load(std::memory_order_relaxed) ? 1.f : 0.f; out[14] = m_->phaseOut.load(std::memory_order_relaxed); out[15] = m_->bpmOut.load(std::memory_order_relaxed);
    out[19] = m_->takGr.exchange(0.f, std::memory_order_relaxed); out[20] = m_->glueGr.exchange(0.f, std::memory_order_relaxed); out[21] = m_->korrOut.load(std::memory_order_relaxed);
    if (padHits) for (int i = 0; i < kGroups; ++i) padHits[i] = m_->hits[i].exchange(0u, std::memory_order_relaxed);
}
void Engine::process(float* L, float* R, int n) { m_->process(L, R, n); }
void Engine::scope(float spec[kSpec], float gon[2 * kGon]) {
    static_assert(kSpec == master::Matare::kBand && kGon == master::Matare::kGon, "mätarens storlekar");
    m_->mat.spektrum(); for (int i = 0; i < kSpec; ++i) spec[i] = m_->mat.band[i];
    for (int i = 0; i < 2 * kGon; ++i) gon[i] = m_->mat.gon[i];
}
int Engine::events(Event* out, int max) { int n = 0; Event e; while (n < max && m_->events.pop(e)) out[n++] = e; return n; }
int Engine::latency() const { return m_->tak.latens(); }

}} // namespace blonda::seq4
