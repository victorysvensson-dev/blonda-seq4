// BLONDA SEQ.4 – motorn: grupper × pads, mönster, scener, mixer och master. Ren C++17, inga Apple-beroenden.
//
// Hur den hänger ihop
//   * Sidan (Web/) äger projektet. Den skickar hela projektet som JSON (load) och därefter små kommandon
//     (steg av/på, rattar, mönsterbyte, scen, transport). Motorn speglar projektet och spelar det.
//   * Ljudtråden allokerar aldrig: projekt, fx-rack och sampel byggs på UI-tråden och lämnas över med
//     atomära pekare; det gamla läggs i en pensionskö som UI-tråden tömmer (Engine::collect()).
//   * Ljudet per grupp: pads → gruppens fx-rack (SEQ.3:s bfx) → nivå/pan → mute/solo → master.
//     Mastern: fx-rack → MASTER:s TAK (sann topp-limiter) → ut. Mätare: topp per grupp, topp + LUFS på mastern.
//   * Tiden: en global 16-delsklocka (fas i steg, så att tempot kan ändras medan det spelar). Varje grupp loopar
//     sitt eget mönster (1–8 takter), som i Maschine. Mönster- och scenbyten sker vid nästa taktslag ett, aldrig mitt i.
#pragma once
#include "blonda/bfx.hpp"
#include "blonda/json.hpp"
#include <atomic>
#include <cstdint>
#include <functional>
#include <memory>
#include <string>
#include <vector>

namespace blonda { namespace seq4 {

constexpr int kGroups = 8, kPads = 16, kPatterns = 16, kMaxBars = 8, kStepsPerBar = 16, kMaxSteps = kMaxBars * kStepsPerBar;
constexpr int kVoices = 64, kBlock = 128, kRack = 8;
// mätarna: [0..7] gruppernas topp, [8] master topp L, [9] master topp R, [10] master sann topp (max sedan läsning),
// [11] LUFS kort, [12] LUFS momentan, [13] spelar (0/1), [14] fasen i steg (16-delar sedan start), [15] tempot som spelas
constexpr int kMeters = 22;   // 19 TAK-sänkning dB, 20 GLUE-sänkning dB, 21 korrelation −1..1   // 0..10 toppar, 11–12 LUFS, 13 spelar, 14 fas, 15 bpm, 16 låtens del (−1 = ingen), 17 scen som spelar (−1 = ingen)

struct SampleData { std::vector<float> L, R; int frames = 0; double rate = 48000; std::string id; };

struct Step { uint8_t on = 0, vel = 100; int8_t nudge = 0, note = 0; uint8_t prob = 100, roll = 1, len = 0; };   // nudge: −50..50 % av en 16-del, note: −24..24 halvtoner, prob: chans 0..100 %, roll: 1..4 slag i steget, len: längd i steg (0 = gruppens gate / ljudets längd)
// modulation per steg (Maschines step modulation): upp till kModLanes fält per pad och mönster, varje fält en padparameter (PadKey)
// och ett värde 0..254 per steg (normaliserat 0..1 över parameterns intervall), 255 = inget värde. Gäller slaget som startar på steget.
constexpr int kModLanes = 3;
struct Mod { uint8_t key = 0; uint8_t v[kMaxSteps]; Mod() { for (auto& x : v) x = 255; } };
// rowLen: radens egen längd i steg per pad (0 = mönstrets längd): kortare rad börjar om tidigare (polymeter, som SEQ.3)
struct Pattern { int bars = 1; Step st[kPads][kMaxSteps]; Mod mod[kPads][kModLanes]; uint8_t rowLen[kPads] = {}; int length() const { return bars * kStepsPerBar; } int rowLength(int p) const { return rowLen[p] > 0 ? std::min<int>(rowLen[p], length()) : length(); } };
// SAMPLER (TAL Sampler som förebild): en pad kan ha zoner – velocity-lager och multisample. Tom lista = padens eget ljud `s`.
// Zonen väljs av anslaget (lo..hi, 1..127) och tangenten (keyLo..keyHi, KEYS-läget; 60 = padens grundton); `root` är tangenten där ljudet
// låter som det är. Padens start/end, tune och nivå gäller ovanpå zonens tune/level.
struct Zone {
    std::string sid; const SampleData* s = nullptr;
    int lo = 1, hi = 127, root = 60, keyLo = 0, keyHi = 127;
    float level = 1, tune = 0;
};
struct Pad {
    const SampleData* s = nullptr;   // ägs av projektets `keep` eller motorns sampelförråd; ljudtråden läser bara pekaren
    std::string name, sid;           // sid = ljudets id i SOUNDS-biblioteket
    float level = 1, pan = 0, tune = 0, decay = 1, attack = 0, tone = 0;   // level 0..2, pan −1..1, tune halvtoner ±24, decay 0..1 (1 = hela ljudet), attack s 0..1, tone −1..1 (LP/HP)
    float start = 0, end = 1;   // utsnittet av ljudet (0..1 av längden); end <= start = hela
    int mode = 0;      // 0 one shot, 1 hold (släpps med paden), 2 loop
    int choke = 0;     // 0 = ingen, 1–4 = chokegrupp inom gruppen
    bool cut = true;   // nytt slag på samma pad tystar det förra
    bool mute = false;
    std::vector<Zone> zones;
    // sampler-modulation (standardvärdena ger exakt samma ljud som utan sampler, så gamla projekt låter likadant)
    bool ampOn = false; float ampA = 0, ampD = .2f, ampS = 1, ampR = .1f;             // amp-kuvert ADSR: sekunder (0..10) och sustain 0..1
    int fType = 0; float fCut = 1, fRes = 0, fEnv = 0, fA = 0, fD = .2f, fS = 0, fR = .1f;   // filter 0 off/1 LP/2 HP/3 BP; cut 0..1 = 20 Hz..20 kHz; res 0..1; env −1..1; ADSR
    int lfoShape = 0; float lfoRate = 2, lfoPitch = 0, lfoFilt = 0, lfoAmp = 0;        // LFO 0 sin/1 tri/2 saw/3 square/4 S&H; Hz 0.05..20; halvtoner 0..12; −1..1; 0..1
    float velAmp = .85f, velFilt = 0;                                                  // hur mycket anslaget styr nivå (0..1) och filter (0..1)
};
struct Group {
    std::string name;
    Pad pads[kPads];
    Pattern pat[kPatterns];
    int cur = 0;                 // mönstret som spelas
    std::string synth;           // "" = sampel på padsen; "bris" = BLONDA BRIS: padsen är toner (root + pad), stegen spelar dem
    int preset = 1, root = 48; float gate = .5f;   // synthens fabriksljud, grundton (MIDI) för pad 1, tonlängd i steg (0..4)
    float level = 1, pan = 0;
    bool mute = false, solo = false;
    std::vector<FxEntry> rack;
    // sidechain (duckning): scSrc −2 = följer projektets scMaster (standard), −1 = av, −3 = tempo (varje taktslag), −4 = MIDI/extern trigg (Cmd::ScTrig), 0..7 = grupp
    int scSrc = -2; float scAmt = 0, scAtt = .01f, scRel = .25f;   // mängd 0..1, hålltid s, släpptid s
};
struct Scene { std::string name; int pat[kGroups] = {0, 0, 0, 0, 0, 0, 0, 0}; };
constexpr int kSongMax = 64;
struct SongEntry { int scene = 0, bars = 4; };   // song-läget: scener i följd, var och en ett antal takter
struct Project {
    std::string name = "Untitled";
    double bpm = 120; float swing = 0;   // swing 0..1 (= MPC 50..75 %)
    Group g[kGroups];
    std::vector<Scene> scenes;
    std::vector<FxEntry> master;
    SongEntry song[kSongMax]; int songLen = 0; bool songOn = false;
    // LIVE FX: glitch-sekvensen (en takt som loopar): block {steg 0..15, effekt 1..7, längd i steg, skiva i steg} och om den är på
    struct GlitchBlock { int s = 0, fx = 0; float len = 1, slice = .25f; };
    GlitchBlock gseq[32]; int gseqLen = 0; bool gseqOn = false;
    // MASTER:s kedja efter fx-racket, före limitern: TONE (EQ), GLUE (kompressor), WIDTH. Rattarna i pluggens egna enheter (se bs4_master_defs).
    struct MChain { bool on = false; double p[16] = {}; } mchain[3];   // songOn: scenerna spelas i följd (och börjar om), annars loopar de valda mönstren
    float masterLevel = 1;
    bool limiter = true; float ceiling = -1, limIn = 0;   // dBTP, dB
    int scMaster = -1;   // sidechain-master: gruppen vars slag alla grupper med scSrc −2 följer (−1 = ingen)
    std::vector<std::shared_ptr<const SampleData>> keep;   // sampel som padsen pekar på (hålls vid liv så länge projektet lever)
    Project();
};

/// kommandon från UI-tråden till ljudtråden (små, utan ägande pekare)
struct Cmd {
    enum Type : uint8_t { Play, Stop, Bpm, Swing, Hit, Release, StepOn, StepVel, StepNudge, PadParam, GroupParam, Pattern, PatternBars, Scene, Master, Panic, PadSample, ClearPattern,
                          Repeat, RepeatOff, Record, SongSet, SongLen, SongOn, StepNote, StepProb, StepRoll, StepLen, ModKey, ModSet, RowLen, ScTrig, GxHold, GxFilter } t = Play;   // GxHold: g = källa 0..5 (0 = släpp), p = mods (64 crush, 128 gate), i = crush-bitar, v = skiva i steg, at = parameter×1000 · GxFilter: v = −1..1 (LP..HP)   // ScTrig: extern sidechain-trigg (MIDI), v = styrka   // RowLen: i = mönster, p = pad, v = längd i steg (0 = hela)   // ModKey: i = mönster, k = fält, v = PadKey · ModSet: i = mönster, k = fält*128 + steg, v = 0..1 eller −1 = inget
    int16_t g = 0, p = 0, i = 0, k = 0;   // grupp, pad, index (mönster/steg/scen; Hit: halvtoner upp/ned), nyckel (Repeat: 16-delar per slag × 4, dvs 1 = 1/64 … 4 = 1/16, 8 = 1/8, 16 = 1/4; 0 = 1/16T)
    float v = 0;
    double at = 0;                   // Hit: motorns tid i frames då slaget ska ske (0 = nu)
    const void* ptr = nullptr;       // PadSample: SampleData* (UI-tråden håller det vid liv, se Engine::keepSample)
};
enum PadKey { PkLevel, PkPan, PkTune, PkDecay, PkAttack, PkTone, PkMode, PkChoke, PkCut, PkMute, PkStart, PkEnd,
              PkAmpOn, PkAmpA, PkAmpD, PkAmpS, PkAmpR, PkFType, PkFCut, PkFRes, PkFEnv, PkFA, PkFD, PkFS, PkFR, PkLfoRate, PkLfoShape, PkLfoPitch, PkLfoFilt, PkLfoAmp, PkVelAmp, PkVelFilt };
enum GroupKey { GkLevel, GkPan, GkMute, GkSolo, GkPreset, GkRoot, GkGate, GkScSrc, GkScAmt, GkScAtt, GkScRel };
enum MasterKey { MkLevel, MkLimiter, MkCeiling, MkIn, MkChainOn, MkChainParam, MkScMaster };   // MkChainOn: i = plugg (0 tone, 1 glue, 2 width), v; MkChainParam: i = plugg, k = ratt, v

/// händelser från ljudtråden till sidan (inspelade steg)
struct Event { enum Type : uint8_t { Step } t = Step; int16_t g = 0, p = 0, pat = 0, step = 0; float v = 0; int16_t note = 0; };

/// SEQ.3:s fx-namn (samma ordning som bfx:s FxType) – för JSON
const char* fxTypeName(int type);
const char* kFxKeyName(int key);
json::Value rackToJson(const std::vector<FxEntry>& r);
std::vector<FxEntry> rackFromJson(const json::Value& v);

/// Projektet som JSON (sidans format) ↔ Project. Sampel slås upp med `sample(sid)` (får ge null).
json::Value toJson(const Project& p);
bool fromJson(const json::Value& v, Project& p, const std::function<std::shared_ptr<const SampleData>(const std::string&)>& sample);

class Engine {
public:
    Engine();
    ~Engine();
    // ---- UI-tråden
    void prepare(double sampleRate);
    /// nytt projekt: motorn tar över det vid nästa block (och bygger inte om racken här: anropa setRack för varje grupp och mastern)
    void load(std::unique_ptr<Project> p);
    /// bygger fx-racket för grupp g (−1 = master). Samma effekter i samma ordning som förut: bara rattarna uppdateras (inga nya objekt).
    void setRack(int group, const std::vector<FxEntry>& rack);
    /// gruppens synth: "" (sampel) eller "bris"; bygger motorn här (allokerar) och lämnar över den
    void setSynth(int group, const std::string& synth, int preset);
    /// fabriksljuden för en synth, som JSON-lista med namn
    static std::vector<std::string> synthPresets(const std::string& synth);
    bool send(const Cmd& c);
    /// ett sampel UI-tråden byter in med Cmd::PadSample: hålls vid liv här tills collect() ser att det inte längre används
    void keepSample(std::shared_ptr<const SampleData> s);
    /// frigör det ljudtråden lämnat ifrån sig; anropa då och då (t.ex. var 100 ms)
    void collect();
    /// mätarna (toppar sedan förra läsningen) + läge; padHits: per grupp en bitmask över pads som slagit sedan förra läsningen
    void meters(float out[kMeters], uint32_t padHits[kGroups] = nullptr);
    /// spektrum (96 staplar dB, 20 Hz–20 kHz log) och goniometer (256 L/R-par) ur masterns mätare. Räknas här (FFT) på anroparens tråd;
    /// ringen skrivs av ljudtråden utan lås – en enstaka sampel kan vara halvgammal, vilket bilden tål. Aldrig i tester under TSan.
    static constexpr int kSpec = 96, kGon = 256;
    void scope(float spec[kSpec], float gon[2 * kGon]);
    /// hämtar händelser (inspelade steg); ger antalet
    int events(Event* out, int max);
    double time() const { return (double)frames_.load(std::memory_order_relaxed); }   // motorns klocka i frames
    double sampleRate() const { return sr_; }
    /// limiterns fördröjning i frames (ljudet kommer så här många frames efter sin tid; gäller även med limitern av)
    int latency() const;
    /// (tester och export) projektet som ljudtråden spelar just nu – läs bara när ljudtråden står still (annars kapplöpning)
    const Project* current() const { return cur_.load(std::memory_order_acquire); }

    // ---- ljudtråden
    void process(float* L, float* R, int n);

    struct Impl;
private:
    double sr_ = 48000, bpmUi_ = 120;
    std::atomic<long long> frames_{0};
    std::atomic<const Project*> cur_{nullptr};
    Impl* m_;
};

}} // namespace blonda::seq4
