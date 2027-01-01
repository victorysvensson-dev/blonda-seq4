// BLONDA SEQ.4 – motorns tester. Körs i CI på Linux (också under ASan/UBSan). Allt mäts på riktigt ljud:
// var slagen hamnar (sampelexakt), nivåer, choke, swing, mönsterlängd, scener, mute/solo, limitern, JSON fram och tillbaka,
// fx-rack, nedtoning och rendering till WAV.
#include "blonda/seq4.hpp"
#include "blonda/seq4_c.h"
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

using namespace blonda;
using namespace blonda::seq4;

static int fails = 0, oks = 0;
#define CHECK(cond, ...) do { if (cond) { ++oks; } else { ++fails; std::printf("FEL rad %d: ", __LINE__); std::printf(__VA_ARGS__); std::printf("\n"); } } while (0)

static const double SR = 48000;
static long long LAT = 0;   // masterns fördröjning: allt sequencern spelar hörs så här långt efter play

// ett "ljud": en klick (ett sampel på 1.0 följt av tystnad) så att slagets tidpunkt syns exakt, eller en ton
static void click(bs4_engine* e, const char* id, int frames = 4800, float amp = 1.f) { std::vector<float> L(frames, 0.f); L[0] = amp; bs4_sample_set(e, id, L.data(), nullptr, frames, SR); }
static void tone(bs4_engine* e, const char* id, double hz, double sec, float amp = .5f) { const int n = (int)(SR * sec); std::vector<float> L(n); for (int i = 0; i < n; ++i) L[i] = amp * (float)std::sin(2 * M_PI * hz * i / SR); bs4_sample_set(e, id, L.data(), nullptr, n, SR); }

static std::string padJson(const char* sid, const char* extra = "") { return std::string("{\"sid\":\"") + sid + "\"" + (extra[0] ? "," : "") + extra + "}"; }
// ett projekt med grupp A: pad 0 = klick "k" på steg 0, 4, 8, 12; pad 1 = klick "s" på steg 4 och 12; resten tomt
static std::string basic(const char* extraPads = "", const char* extraGroup = "", const char* extraTop = "") {
    std::string pads = "[" + padJson("k") + "," + padJson("s") + (extraPads[0] ? std::string(",") + extraPads : "");
    for (int i = (extraPads[0] ? 3 : 2); i < 16; ++i) pads += ",{}"; pads += "]";
    std::string g = "{\"name\":\"A\",\"pads\":" + pads + ",\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0],[4,127,0],[8,127,0],[12,127,0]],\"1\":[[4,100,0],[12,100,0]]}}]" + extraGroup + "}";
    return std::string("{\"name\":\"t\",\"bpm\":120,\"swing\":0,\"groups\":[") + g + "],\"scenes\":[{\"name\":\"s1\",\"pat\":[0,0,0,0,0,0,0,0]}],\"master\":{\"rack\":[],\"level\":1,\"limiter\":false}" + extraTop + "}";
}

// spelar `frames` frames. Sequencerns slag hörs på sin exakta tid (motorn ligger masterns fördröjning före); live-slag hörs `bs4_latency` sent.
static void play(bs4_engine* e, std::vector<float>& L, std::vector<float>& R, long long frames, int block = 128) {
    L.assign((size_t)frames, 0.f); R.assign((size_t)frames, 0.f); long long done = 0;
    while (done < frames) { const int n = (int)std::min<long long>(block, frames - done); bs4_process(e, L.data() + done, R.data() + done, n); done += n; }
}
static std::vector<long long> onsets(const std::vector<float>& L, float thr = .05f) {
    std::vector<long long> o; for (size_t i = 0; i < L.size(); ++i) if (std::fabs(L[i]) > thr && (o.empty() || (long long)i - o.back() > 200)) o.push_back((long long)i); return o;
}
static float peak(const std::vector<float>& L, long long a = 0, long long b = -1) { float p = 0; if (b < 0) b = (long long)L.size(); for (long long i = a; i < b && i < (long long)L.size(); ++i) p = std::max(p, std::fabs(L[(size_t)i])); return p; }
static float rms(const std::vector<float>& L, long long a, long long b) { double s = 0; long long n = 0; for (long long i = a; i < b && i < (long long)L.size(); ++i) { s += (double)L[(size_t)i] * L[(size_t)i]; ++n; } return n ? (float)std::sqrt(s / n) : 0.f; }
static bool finite(const std::vector<float>& L) { for (float v : L) if (!std::isfinite(v)) return false; return true; }

static bs4_engine* make(const std::string& js) {
    bs4_engine* e = bs4_create(); bs4_prepare(e, SR); click(e, "k"); click(e, "s", 4800, .5f); tone(e, "t", 440, 2.0);
    CHECK(bs4_load(e, js.c_str()) == 1, "load"); LAT = bs4_latency(e);
    return e;
}
static const double STEP = SR * 60 / 120 / 4;   // 6000 frames

int main() {
    std::vector<float> L, R;
    // ---- 1. slagen hamnar på rätt sampel
    {
        bs4_engine* e = make(basic()); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0);
        play(e, L, R, (long long)(STEP * 32));
        auto o = onsets(L);
        CHECK(o.size() == 8, "8 slag på två takter, fick %zu", o.size());
        for (size_t i = 0; i < o.size() && i < 8; ++i) CHECK(o[i] == LAT + (long long)(STEP * 4 * i), "slag %zu på %lld, väntat %lld", i, o[i], LAT + (long long)(STEP * 4 * i));
        // pad 1 (0,5) ligger på steg 4 och 12 ovanpå pad 0: toppen där = 1 + .5 … men nivån är pad.level × anslag: 127 → 1.0, 100 → ((100/127)^2·.85+.15) = .68
        const float v100 = .5f * ((100.f / 127) * (100.f / 127) * .85f + .15f);
        CHECK(std::fabs(peak(L, LAT + (long long)(STEP * 4), LAT + (long long)(STEP * 4) + 10) - (1.f + v100)) < .02f, "nivå på steg 4: %.3f", peak(L, LAT + (long long)(STEP * 4), LAT + (long long)(STEP * 4) + 10));
        CHECK(finite(L) && finite(R), "finite");
        float m[22]; uint32_t h[8]; bs4_meters(e, m, h);
        CHECK(m[13] == 1.f, "spelar"); CHECK(std::fabs(m[14] - (32.f - LAT / (float)STEP)) < 1e-3f, "fasen 32 steg minus fördröjningen (det som hörs): %f", m[14]); CHECK(h[0] == 3u, "pad-slag mask %u", h[0]); CHECK(m[8] > .9f, "master topp %f", m[8]);
        bs4_destroy(e);
    }
    // ---- 2. stop, panic, play igen från början; olika blockstorlekar ger samma slag
    {
        bs4_engine* e = make(basic()); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 6), 97);
        bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 4), 61); CHECK(onsets(L).empty(), "tyst efter stop");
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 16), 333); auto o = onsets(L);
        CHECK(o.size() == 4 && o[0] == LAT && o[1] == LAT + (long long)(STEP * 4), "play igen från början: %zu slag, första %lld", o.size(), o.empty() ? -1 : o[0]);
        bs4_destroy(e);
    }
    // ---- 3. swing: udda 16-delar senare
    {
        bs4_engine* e = make(basic()); std::string js = basic();
        // pad 0 på steg 0..3
        js = std::string("{\"name\":\"t\",\"bpm\":120,\"swing\":1,\"groups\":[{\"pads\":[") + padJson("k") + "],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0],[1,127,0],[2,127,0],[3,127,0]]}}]}],\"master\":{\"limiter\":false}}";
        bs4_load(e, js.c_str()); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 8)); auto o = onsets(L);
        CHECK(o.size() == 4, "4 slag, fick %zu", o.size());
        if (o.size() == 4) { CHECK(o[0] == LAT && o[2] == LAT + (long long)(STEP * 2), "jämna steg orörda"); CHECK(o[1] == LAT + (long long)(STEP * 1.5) && o[3] == LAT + (long long)(STEP * 3.5), "udda steg en halv 16-del sena: %lld %lld", o[1], o[3]); }
        // nudge: −25 % på steg 2
        bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); bs4_cmd(e, 3, 0, 0, 0, 0, 0, 0); bs4_cmd(e, 8, 0, 0, 0, 2, -25, 0); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0);
        play(e, L, R, (long long)(STEP * 8)); o = onsets(L);
        CHECK(o.size() == 4 && o[2] == LAT + (long long)(STEP * 1.75), "nudge −25 %%: steg 2 på %lld", o.size() == 4 ? o[2] : -1);
        bs4_destroy(e);
    }
    // ---- 4. mönsterlängd 2 takter + byte vid takt, scen, tempo
    {
        std::string js = std::string("{\"bpm\":120,\"groups\":[{\"pads\":[") + padJson("k") + "],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0]]}},{\"bars\":2,\"steps\":{\"0\":[[0,127,0],[20,127,0]]}}]}],\"scenes\":[{\"pat\":[0,0,0,0,0,0,0,0]},{\"pat\":[1,0,0,0,0,0,0,0]}],\"master\":{\"limiter\":false}}";
        bs4_engine* e = make(js); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0);
        play(e, L, R, (long long)(STEP * 8)); bs4_cmd(e, 11, 0, 0, 1, 0, 0, 0);   // byt till mönster 1 mitt i takten: gäller från nästa takt
        play(e, L, R, (long long)(STEP * 40)); auto o = onsets(L);
        // efter bytet (vid steg 16): mönster 1 (32 steg) spelar steg 0 och 20 → absoluta steg 16+0 … men mönster 1 räknas på den globala klockan: steg 32 (0 mod 32) och 20
        // från fasen 8 → 48: mönster 0 spelar steg 16? nej, bytet sker vid 16. Mönster 1 ger slag på globala steg 20, 32, 52(>48). Alltså 20 och 32.
        CHECK(o.size() == 2 && o[0] == LAT + (long long)(STEP * 12) && o[1] == LAT + (long long)(STEP * 24), "mönsterbyte vid takt: %zu slag, %lld %lld", o.size(), o.size() ? o[0] : -1, o.size() > 1 ? o[1] : -1);
        bs4_cmd(e, 13, 0, 0, 0, 0, 0, 0);   // scen 1 → mönster 0; kommandot kommer exakt på taktslaget (fas 48), så det gäller direkt: slag på 48 och 64
        play(e, L, R, (long long)(STEP * 32)); o = onsets(L);
        CHECK(o.size() == 2 && o[0] == LAT && o[1] == LAT + (long long)(STEP * 16), "scen: %zu slag, %lld %lld", o.size(), o.size() ? o[0] : -1, o.size() > 1 ? o[1] : -1);
        // tempo 60: en 16-del = 12000 frames; fasen är 80 (taktslag) → slag på 80 och 96
        bs4_cmd(e, 2, 0, 0, 0, 0, 60, 0); play(e, L, R, (long long)(STEP * 2 * 17)); o = onsets(L);
        CHECK(o.size() == 2 && o[0] == LAT && o[1] == LAT + (long long)(STEP * 2 * 16), "tempo 60: %zu slag, %lld %lld", o.size(), o.size() ? o[0] : -1, o.size() > 1 ? o[1] : -1);
        bs4_destroy(e);
    }
    // ---- 5. live-slag nu och schemalagt, release i hold-läge, cut, choke
    {
        bs4_engine* e = make(basic(padJson("t", "\"mode\":1,\"choke\":1").c_str()));
        bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, 4800);
        CHECK(rms(L, 2400, 4800) > .1f, "hold-tonen låter: %f", rms(L, 2400, 4800));
        bs4_cmd(e, 5, 0, 2, 0, 0, 0, 0); play(e, L, R, 9600);
        CHECK(rms(L, 4800, 9600) < 1e-3f, "släppt ton tystnar: %f", rms(L, 4800, 9600));
        // choke: pad 1 får choke 1 → ett slag på pad 1 tystar tonen (pad 2) inom 8 ms
        bs4_cmd(e, 9, 0, 1, 0, PkChoke, 1, 0); bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, 4800); bs4_cmd(e, 4, 0, 1, 0, 0, 1, 0); play(e, L, R, 4800);
        CHECK(rms(L, 1000, 4800) < 2e-3f, "choke tystar tonen: %f", rms(L, 1000, 4800));
        // schemalagt slag: 1000 frames in i nästa block
        const double now = bs4_time(e); bs4_cmd(e, 4, 0, 0, 0, 0, 1, now + 1000); play(e, L, R, 4800); auto o = onsets(L);
        CHECK(o.size() == 1 && o[0] == 1000, "schemalagt slag på %lld", o.size() ? o[0] : -1);
        // cut: samma pad igen tystar förra (tonen på pad 2 i one shot-läge)
        bs4_cmd(e, 9, 0, 2, 0, PkMode, 0, 0); bs4_cmd(e, 9, 0, 2, 0, PkChoke, 0, 0);
        bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, 2400); bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, 2400);
        // två överlagrade toner skulle ge upp till 2× nivån; med cut ska toppen vara ≈ en ton
        CHECK(peak(L, 600, 2400) < .5f * .7071f * 1.4142f * 1.15f, "cut: toppen %f", peak(L, 600, 2400));
        bs4_cmd(e, 9, 0, 2, 0, PkCut, 0, 0); bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 2400);
        bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, 2400); bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, 2400);
        CHECK(peak(L, 600, 2400) > .5f * 1.3f, "utan cut: två toner %f", peak(L, 600, 2400));
        bs4_destroy(e);
    }
    // ---- 6. pad-rattar: nivå, pan, decay, tune, tone, mute; grupp mute/solo; master nivå; limitern
    {
        bs4_engine* e = make(basic(padJson("t").c_str()));
        auto hit = [&](long long n) { bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 600); bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, n); };
        hit(4800); const float ref = rms(L, 0, 4800);
        bs4_cmd(e, 9, 0, 2, 0, PkLevel, .5f, 0); hit(4800); CHECK(std::fabs(rms(L, 0, 4800) / ref - .5f) < .02f, "nivå .5: %f", rms(L, 0, 4800) / ref);
        bs4_cmd(e, 9, 0, 2, 0, PkLevel, 1, 0); bs4_cmd(e, 9, 0, 2, 0, PkPan, -1, 0); hit(4800); CHECK(rms(R, 0, 4800) < 1e-4f && rms(L, 0, 4800) > ref, "pan vänster: L %f R %f", rms(L, 0, 4800), rms(R, 0, 4800));
        bs4_cmd(e, 9, 0, 2, 0, PkPan, 0, 0); bs4_cmd(e, 9, 0, 2, 0, PkDecay, .3f, 0); hit(SR); CHECK(rms(L, 20000, 48000) < 1e-3f && rms(L, 0, 2000) > .1f, "decay .3: slut %f", rms(L, 20000, 48000));
        bs4_cmd(e, 9, 0, 2, 0, PkDecay, 1, 0); bs4_cmd(e, 9, 0, 2, 0, PkTune, 12, 0); hit(SR);
        { int z = 0; for (int i = 2001; i < 26000; ++i) if ((L[i - 1] < 0) != (L[i] < 0)) ++z; CHECK(std::abs(z - 880) < 6, "tune +12: %d nollgenomgångar per halv sekund (väntat 880)", z); }
        bs4_cmd(e, 9, 0, 2, 0, PkTune, 0, 0); bs4_cmd(e, 9, 0, 2, 0, PkTone, -1, 0); hit(4800); CHECK(rms(L, 1000, 4800) < ref * .8f, "tone LP dämpar 440 Hz: %f", rms(L, 1000, 4800) / ref);
        bs4_cmd(e, 9, 0, 2, 0, PkTone, 0, 0); bs4_cmd(e, 9, 0, 2, 0, PkMute, 1, 0); hit(4800); CHECK(rms(L, 1000, 4800) < ref * 1e-3f, "pad mute %f", rms(L, 1000, 4800));
        bs4_cmd(e, 9, 0, 2, 0, PkMute, 0, 0); bs4_cmd(e, 10, 0, 0, 0, GkMute, 1, 0); hit(4800); CHECK(rms(L, 2000, 4800) < ref * 1e-3f, "grupp mute %f", rms(L, 2000, 4800));
        bs4_cmd(e, 10, 0, 0, 0, GkMute, 0, 0); bs4_cmd(e, 10, 1, 0, 0, GkSolo, 1, 0); hit(4800); CHECK(rms(L, 2000, 4800) < ref * 1e-3f, "solo på B tystar A %f", rms(L, 2000, 4800));
        bs4_cmd(e, 10, 1, 0, 0, GkSolo, 0, 0); bs4_cmd(e, 14, 0, 0, 0, MkLevel, .25f, 0); hit(4800); CHECK(std::fabs(rms(L, 2000, 4800) / ref - .25f) < .03f, "master .25: %f", rms(L, 2000, 4800) / ref);
        bs4_cmd(e, 14, 0, 0, 0, MkLevel, 2, 0); bs4_cmd(e, 14, 0, 0, 0, MkLimiter, 1, 0); bs4_cmd(e, 14, 0, 0, 0, MkCeiling, -1, 0); bs4_cmd(e, 9, 0, 2, 0, PkLevel, 2, 0); hit(SR);
        CHECK(peak(L, 4800, 48000) <= std::pow(10.f, -1.f / 20) + .01f && peak(L, 4800, 48000) > .5f, "limitern håller −1 dBTP: %f", peak(L, 4800, 48000));
        float m[22]; bs4_meters(e, m, nullptr); CHECK(m[11] > -30 && m[11] < 0, "LUFS kort %f", m[11]);
        bs4_destroy(e);
    }
    // ---- 7. fx-rack: en effekt ändrar ljudet, uppdaterade rattar utan nya objekt, master-rack
    {
        bs4_engine* e = make(basic(padJson("t").c_str()));
        auto hit = [&](long long n) { bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 600); bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, n); };
        hit(4800); const float ref = rms(L, 1000, 4800);
        bs4_set_rack(e, 0, "[{\"id\":\"a\",\"type\":\"lpf\",\"on\":true,\"p\":{\"freq\":200}}]"); hit(4800); const float lp = rms(L, 1000, 4800);
        CHECK(lp < ref * .7f, "lpf 200 Hz dämpar: %f", lp / ref);
        bs4_set_rack(e, 0, "[{\"id\":\"a\",\"type\":\"lpf\",\"on\":true,\"p\":{\"freq\":8000}}]"); hit(4800); CHECK(rms(L, 1000, 4800) > ref * .9f, "lpf 8 kHz släpper igenom: %f", rms(L, 1000, 4800) / ref);
        bs4_set_rack(e, 0, "[{\"id\":\"a\",\"type\":\"lpf\",\"on\":false,\"p\":{\"freq\":200}}]"); hit(4800); CHECK(std::fabs(rms(L, 1000, 4800) - ref) < ref * .05f, "förbikopplad: %f", rms(L, 1000, 4800) / ref);
        bs4_set_rack(e, 0, "[]"); bs4_set_rack(e, -1, "[{\"id\":\"m\",\"type\":\"hpf\",\"on\":true,\"p\":{\"freq\":2000}}]"); hit(4800); CHECK(rms(L, 1000, 4800) < ref * .7f, "master hpf: %f", rms(L, 1000, 4800) / ref);
        bs4_set_rack(e, -1, "[{\"id\":\"m\",\"type\":\"hall\",\"on\":true,\"p\":{}},{\"id\":\"n\",\"type\":\"drumbus\",\"on\":true,\"p\":{}}]"); hit(4800); CHECK(finite(L), "hall + drumbus finite");
        bs4_destroy(e);
    }
    // ---- 8. JSON fram och tillbaka, rack-namn i samma ordning som bfx
    {
        bs4_engine* e = make(basic(padJson("t", "\"level\":1.5,\"pan\":-.5,\"tune\":3,\"decay\":.4,\"attack\":.1,\"tone\":.2,\"mode\":1,\"choke\":2,\"cut\":false,\"mute\":true").c_str(), ",\"rack\":[{\"id\":\"x\",\"type\":\"plate\",\"on\":true,\"p\":{\"mix\":.3}}]"));
        play(e, L, R, 256);
        char* js = bs4_project_json(e); CHECK(js != nullptr, "project json");
        if (js) {
            json::Value v; CHECK(json::parse(js, v), "parse");
            const json::Value& p2 = v["groups"][0]["pads"][2];
            CHECK(p2["sid"].strOr("") == "t" && std::fabs(p2["level"].numOr(0) - 1.5) < 1e-6 && p2["mode"].numOr(0) == 1 && p2["choke"].numOr(0) == 2 && p2["cut"].b == false && p2["mute"].b == true, "pad-fält");
            CHECK(v["groups"][0]["rack"][0]["type"].strOr("") == "plate" && std::fabs(v["groups"][0]["rack"][0]["p"]["mix"].numOr(0) - .3) < 1e-6, "rack-fält");
            CHECK(v["groups"][0]["patterns"][0]["steps"]["0"].size() == 4, "stegen");
            bs4_engine* e2 = make(js); play(e2, L, R, 256); char* js2 = bs4_project_json(e2);
            CHECK(js2 && std::strcmp(js, js2) == 0, "rundturen ger samma JSON");
            bs4_free(js2); bs4_destroy(e2); bs4_free(js);
        }
        for (int t = 0; t < FxTypes; ++t) CHECK(fxTypeOf(fxTypeName(t)) == t, "fx-namn %d (%s)", t, fxTypeName(t));
        bs4_destroy(e);
    }
    // ---- 9. byte av sampel medan det spelar, och rendering till WAV
    {
        bs4_engine* e = make(basic()); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 2));
        bs4_pad_sample(e, 0, 0, "t"); play(e, L, R, (long long)(STEP * 6)); CHECK(rms(L, (long long)(STEP * 2) + 100, (long long)(STEP * 3)) > .1f, "pad 0 spelar tonen efter bytet");
        bs4_sample_clear(e, "t"); for (int i = 0; i < 300; ++i) { play(e, L, R, 4800); bs4_collect(e); } CHECK(finite(L), "inget läser frigjort minne (ASan ser det)");
        bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0);
        const std::string js = basic();
        CHECK(bs4_render(e, js.c_str(), "/tmp/seq4test.wav", 2, 1) == 1, "render");
        FILE* f = std::fopen("/tmp/seq4test.wav", "rb"); CHECK(f != nullptr, "wav finns");
        if (f) { std::fseek(f, 0, SEEK_END); const long sz = std::ftell(f); std::fclose(f); CHECK(sz == 44 + (long)((STEP * 32 + SR * 2) * 6), "wav-storlek %ld", sz); }
        f = std::fopen("/tmp/seq4test-A.wav", "rb"); CHECK(f != nullptr, "stem A finns"); if (f) std::fclose(f);
        bs4_destroy(e);
    }
    // ---- 10. note repeat, inspelning, tonhöjd på slag, song-läge
    {
        bs4_engine* e = make(basic(padJson("t").c_str()));
        // repeat stoppat: fritt från tryckögonblicket, 1/16 = STEP frames
        bs4_cmd(e, 18, 0, 0, 0, 4, 1, 0); play(e, L, R, (long long)(STEP * 4)); auto o = onsets(L);
        CHECK(o.size() == 4 && o[1] - o[0] == (long long)STEP && o[0] == LAT, "repeat stoppat: %zu slag, första %lld, avstånd %lld", o.size(), o.size() ? o[0] : -1, o.size() > 1 ? o[1] - o[0] : -1);
        bs4_cmd(e, 19, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 2)); CHECK(onsets(L).empty(), "repeat av");
        // repeat spelande: på rutnätet. Mönstret har pad 0 på 0,4,8,12; repeat på pad 1 med 1/8 (k = 8) ger 1-slag på 0,2,4,…
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 1.5));   // mitt mellan steg 1 och 2
        bs4_cmd(e, 18, 0, 1, 0, 8, 1, 0); play(e, L, R, (long long)(STEP * 6.5)); o = onsets(L);
        // från fas 1.5 till 8: pad 0 på 4; repeat på 2, 4, 6 → slag vid rel. 0.5, 2.5, 4.5 (steg 4 sammanfaller)
        CHECK(o.size() == 3 && o[0] == LAT + (long long)(STEP * .5) && o[1] == LAT + (long long)(STEP * 2.5) && o[2] == LAT + (long long)(STEP * 4.5), "repeat på rutnätet: %zu slag, %lld %lld %lld", o.size(), o.size() ? o[0] : -1, o.size() > 1 ? o[1] : -1, o.size() > 2 ? o[2] : -1);
        bs4_cmd(e, 19, -1, 0, 0, 0, 0, 0); bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); play(e, L, R, 1000);
        // tonhöjd på slag: tonen 440 med i = 12 → 880 Hz
        bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 600); bs4_cmd(e, 4, 0, 2, 12, 0, 1, 0); play(e, L, R, (long long)SR);
        { int z = 0; for (int i = 2001; i < 26000; ++i) if ((L[i - 1] < 0) != (L[i] < 0)) ++z; CHECK(std::abs(z - 880) < 6, "slag +12 halvtoner: %d (väntat 880)", z); }
        // inspelning: spela, record på, slag på pad 1 strax efter steg 6 → steg 6 i mönster 0 får ett steg; händelsen rapporteras
        bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); bs4_cmd(e, 20, 0, 0, 0, 0, 1, 0);
        play(e, L, R, (long long)(STEP * 6.2)); bs4_cmd(e, 4, 0, 1, 0, 0, .8f, 0); play(e, L, R, 256);
        float ev[12]; const int n = bs4_events(e, ev, 2);
        CHECK(n == 1 && ev[0] == 0 && ev[1] == 1 && ev[2] == 0 && ev[3] == 6 && std::fabs(ev[4] - 102) < 1 && ev[5] == 0, "inspelat steg: n %d [%g %g %g %g %g %g]", n, ev[0], ev[1], ev[2], ev[3], ev[4], ev[5]);
        bs4_cmd(e, 20, 0, 0, 0, 0, 0, 0); bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); play(e, L, R, 256);
        char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["groups"][0]["patterns"][0]["steps"]["1"].size() == 3, "steget finns i projektet"); bs4_free(js);
        bs4_destroy(e);
    }
    // ---- 10b. tonhöjd per steg: steg 0 på pad 2 (tonen 440) med note +12 → 880 Hz; sparas i JSON som fjärde fältet; inspelat slag med i = 7 får note 7
    {
        bs4_engine* e = make(basic(padJson("t").c_str()));
        bs4_cmd(e, 17, 0, 0, 0, 0, 0, 0);   // tomt mönster
        bs4_cmd(e, 6, 0, 2, 0, 0, 1, 0); bs4_cmd(e, 24, 0, 2, 0, 0, 12, 0); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)SR);
        { int z = 0; for (int i = LAT + 2001; i < LAT + 26000; ++i) if ((L[i - 1] < 0) != (L[i] < 0)) ++z; CHECK(std::abs(z - 880) < 6, "steg +12 halvtoner: %d (väntat 880)", z); }
        char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["groups"][0]["patterns"][0]["steps"]["2"][0].size() == 4 && v["groups"][0]["patterns"][0]["steps"]["2"][0][3].numOr(0) == 12, "note i JSON"); 
        bs4_engine* e2 = make(js); bs4_free(js); play(e2, L, R, 256); js = bs4_project_json(e2); json::Value v2; CHECK(js && json::parse(js, v2) && v2["groups"][0]["patterns"][0]["steps"]["2"][0][3].numOr(0) == 12, "note överlever rundturen: %.200s", js ? js : "-"); bs4_free(js); bs4_destroy(e2);
        bs4_cmd(e, 20, 0, 0, 0, 0, 1, 0); play(e, L, R, (long long)(STEP * 3.9)); bs4_cmd(e, 4, 0, 1, 7, 0, .8f, 0); play(e, L, R, 256);
        float ev[12]; const int n = bs4_events(e, ev, 2); CHECK(n == 1 && ev[3] == 12 && ev[5] == 7, "inspelat steg med ton: n %d steg %g note %g", n, ev[3], ev[5]);
        bs4_destroy(e);
    }
    {
        // song: scen 0 = mönster 0 (slag på steg 0), scen 1 = mönster 1 (slag på steg 8); song = [scen 0 × 1 takt, scen 1 × 1 takt], songOn
        std::string js = std::string("{\"bpm\":120,\"groups\":[{\"pads\":[") + padJson("k") + "],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0]]}},{\"bars\":1,\"steps\":{\"0\":[[8,127,0]]}}]}],\"scenes\":[{\"pat\":[0,0,0,0,0,0,0,0]},{\"pat\":[1,0,0,0,0,0,0,0]}],\"song\":[{\"scene\":0,\"bars\":1},{\"scene\":1,\"bars\":1}],\"songOn\":true,\"master\":{\"limiter\":false}}";
        bs4_engine* e = make(js); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 48)); auto o = onsets(L);
        // takt 1: steg 0; takt 2: steg 8 (= 24); takt 3: steg 0 igen (= 32)
        CHECK(o.size() == 3 && o[0] == LAT && o[1] == LAT + (long long)(STEP * 24) && o[2] == LAT + (long long)(STEP * 32), "song: %zu slag, %lld %lld %lld", o.size(), o.size() ? o[0] : -1, o.size() > 1 ? o[1] : -1, o.size() > 2 ? o[2] : -1);
        bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); play(e, L, R, 256);
        char* j2 = bs4_project_json(e); json::Value v; CHECK(j2 && json::parse(j2, v) && v["song"].size() == 2 && v["songOn"].b, "song i JSON"); bs4_free(j2);
        // song av: bara det valda mönstret loopar
        bs4_cmd(e, 23, 0, 0, 0, 0, 0, 0); bs4_cmd(e, 11, 0, 0, 1, 0, 0, 0); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 32)); o = onsets(L);
        CHECK(o.size() == 2 && o[0] == LAT + (long long)(STEP * 8) && o[1] == LAT + (long long)(STEP * 24), "song av: %zu slag, %lld", o.size(), o.size() ? o[0] : -1);
        bs4_destroy(e);
    }
    // ---- 11. utsnitt (start/end) på en pad
    {
        bs4_engine* e = make(basic(padJson("t", "\"start\":0.5,\"end\":0.75").c_str()));   // tonen är 2 s: utsnitt 1,0–1,5 s
        bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, (long long)(SR * 1.0)); 
        CHECK(rms(L, 1000, 20000) > .2f, "utsnittet låter: %f", rms(L, 1000, 20000));
        CHECK(rms(L, 26000, 48000) < 1e-3f, "utsnittet slutar efter 0,5 s: %f", rms(L, 26000, 48000));
        // ändra live: start 0, end 0 (= hela) → hela 2 s
        bs4_cmd(e, 9, 0, 2, 0, PkStart, 0, 0); bs4_cmd(e, 9, 0, 2, 0, PkEnd, 0, 0); bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 600);
        bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, (long long)(SR * 1.5)); CHECK(rms(L, 60000, 72000) > .2f, "hela ljudet låter vid 1,3 s: %f", rms(L, 60000, 72000));
        char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["groups"][0]["pads"][2].has("start"), "start/end i JSON"); bs4_free(js);
        bs4_destroy(e);
    }
    // ---- 12. synthgrupp (BLONDA BRIS): stegen spelar toner, gate släpper, preset byter klang, live-ton hålls till release
    {
        char* pr = bs4_synth_presets("bris"); json::Value pv; CHECK(pr && json::parse(pr, pv) && pv.size() > 10, "BRIS fabriksljud: %zu", pv.size()); bs4_free(pr);
        std::string js = "{\"bpm\":120,\"groups\":[{\"synth\":\"bris\",\"preset\":1,\"root\":48,\"gate\":1,\"pads\":[],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0]],\"7\":[[8,127,0]]}}]}],\"master\":{\"limiter\":false}}";
        bs4_engine* e = bs4_create(); bs4_prepare(e, SR); CHECK(bs4_load(e, js.c_str()) == 1, "load synth");
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 16));
        CHECK(rms(L, 500, (long long)STEP) > .01f, "tonen på steg 0 låter: %f", rms(L, 500, (long long)STEP));
        CHECK(rms(L, (long long)(STEP * 4), (long long)(STEP * 7)) < rms(L, 500, (long long)STEP) * .5f, "gate 1 steg: tystare efter release: %f mot %f", rms(L, (long long)(STEP * 4), (long long)(STEP * 7)), rms(L, 500, (long long)STEP));
        CHECK(rms(L, (long long)(STEP * 8) + 500, (long long)(STEP * 9)) > .01f, "tonen på steg 8 (pad 8 = root + 7) låter");
        CHECK(finite(L) && finite(R), "finite");
        float m[22]; uint32_t h[8]; bs4_meters(e, m, h); CHECK((h[0] & 0x81) == 0x81, "pad-slag från synthen: %u", h[0]);
        bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)SR);
        // live-ton: hålls tills release
        bs4_cmd(e, 4, 0, 3, 0, 0, 1, 0); play(e, L, R, (long long)(SR * .8)); const float held = rms(L, 30000, 38000);
        bs4_cmd(e, 5, 0, 3, 0, 0, 0, 0); play(e, L, R, (long long)(SR * .8)); CHECK(held > .01f && rms(L, 30000, 38000) < held * .3f, "live-ton hålls (%f) och släpps (%f)", held, rms(L, 30000, 38000));
        // preset byter klang
        bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 4800); bs4_cmd(e, 4, 0, 0, 0, 0, 1, 0); play(e, L, R, 24000); const float a1 = rms(L, 2000, 20000); bs4_cmd(e, 5, 0, 0, 0, 0, 0, 0);
        bs4_cmd(e, 10, 0, 0, 0, GkPreset, 5, 0); play(e, L, R, 24000); bs4_cmd(e, 4, 0, 0, 0, 0, 1, 0); play(e, L, R, 24000); const float a2 = rms(L, 2000, 20000); bs4_cmd(e, 5, 0, 0, 0, 0, 0, 0);
        CHECK(a1 > 0 && a2 > 0 && std::fabs(a1 - a2) > 1e-4f, "preset 1 och 5 låter olika: %f %f", a1, a2);
        char* j2 = bs4_project_json(e); json::Value v; CHECK(j2 && json::parse(j2, v) && v["groups"][0]["synth"].strOr("") == "bris" && v["groups"][0]["preset"].numOr(0) == 5, "synth i JSON"); bs4_free(j2);
        // tillbaka till sampel: synthen tystnar
        bs4_group_synth(e, 0, "", 0); play(e, L, R, 4800); bs4_cmd(e, 4, 0, 0, 0, 0, 1, 0); play(e, L, R, 9600); CHECK(rms(L, 100, 9600) < 1e-4f, "utan synth och utan sampel: tyst");
        bs4_destroy(e);
    }
    // ---- 10c. chans och roll: prob 0 spelar aldrig, prob 100 alltid; roll 4 ger fyra slag jämnt över steget (sampelexakt); JSON fält 5–6
    {
        bs4_engine* e = make(basic(padJson("k").c_str())); bs4_cmd(e, 17, 0, 0, 0, 0, 0, 0);
        bs4_cmd(e, 6, 0, 0, 0, 0, 1, 0); bs4_cmd(e, 25, 0, 0, 0, 0, 0, 0);   // steg 0 på pad 0, chans 0 %
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 16)); CHECK(rms(L, 0, (long long)(STEP * 16)) < 1e-6f, "chans 0 %%: tyst (%g)", rms(L, 0, (long long)(STEP * 16)));
        bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); play(e, L, R, 4096);
        bs4_cmd(e, 25, 0, 0, 0, 0, 100, 0); bs4_cmd(e, 26, 0, 0, 0, 0, 4, 0);   // chans 100 %, roll 4
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 2));
        { auto o = onsets(L); CHECK(o.size() == 4, "roll 4: %zu slag", o.size());
          for (size_t i = 0; i < o.size() && i < 4; ++i) CHECK(std::llabs(o[i] - (LAT + std::llround(i * STEP / 4.0))) <= 1, "roll-slag %zu på %lld (väntat %lld)", i, o[i], LAT + std::llround(i * STEP / 4.0)); }
        char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["groups"][0]["patterns"][0]["steps"]["0"][0].size() == 6 && v["groups"][0]["patterns"][0]["steps"]["0"][0][5].numOr(0) == 4, "roll i JSON"); 
        bs4_engine* e2 = make(js); bs4_free(js); play(e2, L, R, 256); js = bs4_project_json(e2); json::Value v2; CHECK(js && json::parse(js, v2) && v2["groups"][0]["patterns"][0]["steps"]["0"][0][5].numOr(0) == 4 && v2["groups"][0]["patterns"][0]["steps"]["0"][0][4].numOr(0) == 100, "roll överlever rundturen"); bs4_free(js); bs4_destroy(e2);
        bs4_destroy(e);
        // chans 50 % över 64 steg: mellan 16 och 48 slag, och renderingen (frö 0) är deterministisk
        bs4_engine* e3 = make(basic(padJson("k").c_str())); bs4_cmd(e3, 17, 0, 0, 0, 0, 0, 0);
        for (int s = 0; s < 16; ++s) { bs4_cmd(e3, 6, 0, 0, 0, s, 1, 0); bs4_cmd(e3, 25, 0, 0, 0, s, 50, 0); }
        bs4_cmd(e3, 0, 0, 0, 0, 0, 0, 0); play(e3, L, R, (long long)(STEP * 64)); { auto o = onsets(L); CHECK(o.size() > 16 && o.size() < 48, "chans 50 %%: %zu av 64", o.size()); }
        bs4_destroy(e3);
    }
    // ---- 10d. notlängd per steg: HOLD-sampel med len 2 släpps efter två steg (tyst efter ~2 steg + 30 ms), utan len spelar det vidare; synth med len 4 låter längre än gruppens gate; JSON fält 7
    {
        bs4_engine* e = make(basic(padJson("t").c_str())); bs4_cmd(e, 17, 0, 0, 0, 0, 0, 0);
        bs4_cmd(e, 9, 0, 2, 0, PkMode, 1, 0);   // pad 2 (tonen) HOLD
        bs4_cmd(e, 6, 0, 2, 0, 0, 1, 0); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 8));
        const float utan = rms(L, (long long)(STEP * 4), (long long)(STEP * 5)); CHECK(utan > .01f, "HOLD utan längd spelar vidare vid steg 4: %f", utan);
        bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); play(e, L, R, 8192); bs4_cmd(e, 27, 0, 2, 0, 0, 2, 0); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 8));
        const float med = rms(L, (long long)(STEP * 4), (long long)(STEP * 5)); CHECK(med < utan * .05f, "HOLD med len 2 är tyst vid steg 4: %f mot %f", med, utan);
        char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["groups"][0]["patterns"][0]["steps"]["2"][0].size() == 7 && v["groups"][0]["patterns"][0]["steps"]["2"][0][6].numOr(0) == 2, "len i JSON"); bs4_free(js);
        bs4_destroy(e);
        std::string sj = "{\"bpm\":120,\"groups\":[{\"synth\":\"bris\",\"preset\":1,\"root\":48,\"gate\":0.5,\"pads\":[],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0,0,100,1,4]]}}]}],\"master\":{\"limiter\":false}}";
        bs4_engine* s2 = bs4_create(); bs4_prepare(s2, SR); CHECK(bs4_load(s2, sj.c_str()) == 1, "load synth med len"); bs4_cmd(s2, 0, 0, 0, 0, 0, 0, 0); play(s2, L, R, (long long)(STEP * 6));
        const float a3 = rms(L, (long long)(STEP * 3), (long long)(STEP * 3.5)); CHECK(a3 > .002f, "synth med len 4 låter vid steg 3: %f", a3); bs4_destroy(s2);
    }
    // ---- 10e. modulation per steg: TUNE-fält med +12 halvtoner på steg 0 (värde 0.75 av −24..24) → 880 Hz; steg utan värde → 440; JSON-rundtur; ModKey nollar fältet
    {
        bs4_engine* e = make(basic(padJson("t").c_str())); bs4_cmd(e, 17, 0, 0, 0, 0, 0, 0);
        bs4_cmd(e, 6, 0, 2, 0, 0, 1, 0); bs4_cmd(e, 6, 0, 2, 0, 8, 1, 0);
        bs4_cmd(e, 28, 0, 2, 0, 0, PkTune, 0); bs4_cmd(e, 29, 0, 2, 0, 0 * 128 + 0, .75f, 0);
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 16));
        auto zc = [&](long long a, long long b) { int z = 0, st = 0; for (long long i = a; i < b; ++i) { const int ny = L[i] > .02f ? 1 : L[i] < -.02f ? -1 : 0; if (ny && ny != st) { if (st) ++z; st = ny; } } return z; };   // med hysteres: tysta svansar räknas inte
        const int z0 = zc(LAT + 1000, LAT + 1000 + SR / 2), z8 = zc(LAT + (long long)(STEP * 8) + 1000, LAT + (long long)(STEP * 8) + 1000 + SR / 2);
        CHECK(std::abs(z0 - 880) < 10, "modulerat steg: %d nollgenomgångar (väntat 880)", z0); CHECK(std::abs(z8 - 440) < 8, "omodulerat steg: %d (väntat 440)", z8);
        char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["groups"][0]["patterns"][0]["mod"]["2"][0]["k"].numOr(-1) == PkTune && v["groups"][0]["patterns"][0]["mod"]["2"][0]["v"][0][1].numOr(-1) == 191, "modulation i JSON: %s", js ? strstr(js, "\"mod\"") : "-");
        bs4_engine* e2 = make(js); bs4_free(js); bs4_cmd(e2, 0, 0, 0, 0, 0, 0, 0); play(e2, L, R, (long long)(STEP * 6)); CHECK(std::abs(zc(LAT + 1000, LAT + 1000 + SR / 2) - 880) < 10, "modulationen överlever rundturen"); bs4_destroy(e2);
        bs4_cmd(e, 1, 0, 0, 0, 0, 0, 0); bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 8192); bs4_cmd(e, 28, 0, 2, 0, 0, PkLevel, 0); play(e, L, R, 4096); CHECK(rms(L, 0, 4096) < 1e-4f, "tyst efter panic: %f", rms(L, 0, 4096)); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 6));
        CHECK(std::abs(zc(LAT + 1000, LAT + 1000 + SR / 2) - 440) < 8, "ModKey nollar fältet: %d (%d i 0..0.25 s, %d i 0.25..0.5)", zc(LAT + 1000, LAT + 1000 + SR / 2), zc(LAT + 1000, LAT + 1000 + SR / 4), zc(LAT + 1000 + SR / 4, LAT + 1000 + SR / 2));
        bs4_destroy(e);
    }
    // ---- 10f. radlängd per pad: pad 2 med rad 12 steg och slag på steg 0 spelar vid 0, 12, 24 (inte 16); JSON-rundtur
    {
        bs4_engine* e = make(basic(padJson("k").c_str())); bs4_cmd(e, 17, 0, 0, 0, 0, 0, 0);
        bs4_cmd(e, 6, 0, 2, 0, 0, 1, 0); bs4_cmd(e, 30, 0, 2, 0, 0, 12, 0);
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 32));
        auto o = onsets(L); CHECK(o.size() == 3, "rad 12: %zu slag på 32 steg (väntat 3)", o.size());
        for (size_t i = 0; i < o.size() && i < 3; ++i) CHECK(std::llabs(o[i] - (LAT + std::llround(i * 12 * STEP))) <= 1, "rad 12: slag %zu på %lld (väntat %lld)", i, o[i], LAT + std::llround(i * 12 * STEP));
        char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["groups"][0]["patterns"][0]["rowLen"][2].numOr(0) == 12, "rowLen i JSON");
        bs4_engine* e2 = make(js); bs4_free(js); play(e2, L, R, 256); js = bs4_project_json(e2); json::Value v2; CHECK(js && json::parse(js, v2) && v2["groups"][0]["patterns"][0]["rowLen"][2].numOr(0) == 12, "rowLen överlever rundturen"); bs4_free(js); bs4_destroy(e2);
        bs4_destroy(e);
    }
    // ---- 10g. sidechain: grupp B (ton, HOLD, hela mönstret) duckas av grupp A:s kick på steg 0 och 8 med amt 0.8, rel 0.1 s: B:s nivå strax efter kicken är
    //      mycket lägre än mitt emellan; med scMaster = A och B på standard (−2) ger samma sak; tempo-källan duckar varje taktslag utan kick; ScTrig duckar från utsidan
    {
        std::string js = "{\"bpm\":120,\"groups\":[{\"pads\":[" + padJson("k") + "],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127],[8,127]]}}]},"
            "{\"sc\":{\"src\":0,\"amt\":0.8,\"att\":0.01,\"rel\":0.1},\"pads\":[" + padJson("t") + "],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0,0,100,1,16]]}}]}],\"master\":{\"limiter\":false}}";
        auto korning = [&](const std::string& j, int ext) { bs4_engine* e = make(j); bs4_cmd(e, 9, 1, 0, 0, PkMode, 1, 0); bs4_cmd(e, 9, 0, 0, 0, PkLevel, 0, 0);   // kicken tyst så att bara tonen mäts; pad B HOLD
            bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); if (ext > 0) { play(e, L, R, (long long)(STEP * 4)); bs4_cmd(e, 31, 0, 0, 0, 0, 1, 0); play(e, L, R, (long long)(STEP * 12)); } else play(e, L, R, (long long)(STEP * 16));
            const float efter = rms(L, LAT + (long long)(STEP * 8) + 200, LAT + (long long)(STEP * 8) + 1200), mellan = rms(L, LAT + (long long)(STEP * 6), LAT + (long long)(STEP * 7)); bs4_destroy(e); return std::make_pair(efter, mellan); };
        { auto r = korning(js, 0); CHECK(r.first < r.second * .45f && r.second > .01f, "sidechain från grupp A: efter kick %f, mellan %f", r.first, r.second); }
        { std::string j2 = js; j2.replace(j2.find("\"src\":0"), 7, "\"src\":-2"); j2.replace(j2.find("\"limiter\":false"), 15, "\"limiter\":false,\"scMaster\":0"); auto r = korning(j2, 0); CHECK(r.first < r.second * .45f && r.second > .01f, "sidechain via scMaster: %f / %f", r.first, r.second); }
        { std::string j3 = js; j3.replace(j3.find("\"src\":0"), 7, "\"src\":-3"); { const std::string q = "\"0\":[[0,127],[8,127]]"; j3.replace(j3.find(q), q.size(), "\"0\":[]"); } auto r = korning(j3, 0); CHECK(r.first < r.second * .45f && r.second > .01f, "sidechain från tempot (taktslag 3 på steg 8): %f / %f", r.first, r.second); }
        { std::string j4 = js; j4.replace(j4.find("\"src\":0"), 7, "\"src\":-4"); { const std::string q = "\"0\":[[0,127],[8,127]]"; j4.replace(j4.find(q), q.size(), "\"0\":[]"); }
          bs4_engine* e = make(j4); bs4_cmd(e, 9, 1, 0, 0, PkMode, 1, 0); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 8)); const float fore = rms(L, (long long)(STEP * 7), (long long)(STEP * 8));
          bs4_cmd(e, 31, 0, 0, 0, 0, 1, 0); play(e, L, R, 2048); const float ducked = rms(L, 300, 1300); CHECK(ducked < fore * .45f && fore > .01f, "extern trigg (MIDI) duckar: %f mot %f", ducked, fore); bs4_destroy(e); }
        { bs4_engine* e = make(js); play(e, L, R, 256); char* o = bs4_project_json(e); json::Value v; CHECK(o && json::parse(o, v) && v["groups"][1]["sc"]["src"].numOr(9) == 0 && std::fabs(v["groups"][1]["sc"]["amt"].numOr(0) - 0.8) < 1e-6, "sidechain i JSON"); bs4_free(o); bs4_destroy(e); }
    }
    // ---- 10h. LIVE FX: GATE hållen (skiva 1 steg) gör ljudet periodiskt tyst (halva steget); glitch-sekvensen med STOP på steg 8 ger tystnad i slutet av blocket;
    //      filtret −1 (lågpass 200 Hz) dämpar tonen 440 Hz tydligt; mätare 18 = aktiv mask
    {
        bs4_engine* e = make(basic(padJson("t").c_str())); bs4_cmd(e, 17, 0, 0, 0, 0, 0, 0); bs4_cmd(e, 9, 0, 2, 0, PkMode, 1, 0);
        bs4_cmd(e, 6, 0, 2, 0, 0, 1, 0); bs4_cmd(e, 27, 0, 2, 0, 0, 16, 0);   // ton hela takten
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 4));
        bs4_cmd(e, 32, 0, 128, 0, 0, 1, 0); play(e, L, R, (long long)(STEP * 4));   // GATE som lager, skiva 1 steg → halva steget tyst
        { float m[22]; bs4_meters(e, m, nullptr); CHECK(((int)m[18] & 128) != 0, "glitch-masken visar GATE: %d", (int)m[18]); }
        { const long long h = (long long)(STEP / 2); const float a = rms(L, LAT + h / 4, LAT + h * 3 / 4), b = rms(L, LAT + h + h / 4, LAT + h + h * 3 / 4); CHECK((a < b * .1f || b < a * .1f) && std::max(a, b) > .01f, "gate: ena halvan tyst (%f / %f)", a, b); }
        bs4_cmd(e, 32, 0, 0, 0, 0, 1, 0); play(e, L, R, (long long)(STEP * 4)); { float m[22]; bs4_meters(e, m, nullptr); CHECK((int)m[18] == 0, "släppt: masken tom"); }
        bs4_cmd(e, 33, 0, 0, 0, 0, -1, 0); play(e, L, R, (long long)(STEP * 8)); const float lp = rms(L, (long long)(STEP * 6), (long long)(STEP * 8)); bs4_cmd(e, 33, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 8)); const float ren = rms(L, (long long)(STEP * 6), (long long)(STEP * 8));
        CHECK(lp < ren * .5f && ren > .01f, "lågpass −1 dämpar 440 Hz: %f mot %f", lp, ren);
        bs4_destroy(e);
        std::string js = basic(padJson("t").c_str(), "", ",\"glitch\":{\"on\":true,\"blocks\":[{\"s\":8,\"fx\":7,\"len\":4,\"slice\":1}]}");
        bs4_engine* e2 = make(js); bs4_cmd(e2, 17, 0, 0, 0, 0, 0, 0); bs4_cmd(e2, 9, 0, 2, 0, PkMode, 1, 0); bs4_cmd(e2, 6, 0, 2, 0, 0, 1, 0); bs4_cmd(e2, 27, 0, 2, 0, 0, 16, 0);
        bs4_cmd(e2, 0, 0, 0, 0, 0, 0, 0); play(e2, L, R, (long long)(STEP * 16));
        const long long h = (long long)(STEP / 2), s9 = LAT + (long long)(STEP * 9); const float a = rms(L, s9 + h / 4, s9 + h * 3 / 4), b = rms(L, s9 + h + h / 4, s9 + h + h * 3 / 4), fore = rms(L, LAT + (long long)(STEP * 6), LAT + (long long)(STEP * 7)); CHECK((a < b * .1f || b < a * .1f) && fore > .01f, "sekvensens GATE på steg 8–12: %f / %f (före %f)", a, b, fore);
        char* o = bs4_project_json(e2); json::Value v; CHECK(o && json::parse(o, v) && v["glitch"]["on"].b && v["glitch"]["blocks"][0]["fx"].numOr(0) == 7, "glitch-sekvensen i JSON"); bs4_free(o); bs4_destroy(e2);
    }
    // ---- 12b. systrarna ur blonda-motor: ONE, ORGEL, STAV, KÖR, SLÖJA har fabriksljud och låter på en grupp; okänt id = samples
    for (const char* id : {"one", "orgel", "stav", "kor", "sloja"}) {
        char* pr = bs4_synth_presets(id); json::Value pv; CHECK(pr && json::parse(pr, pv) && pv.size() > 3, "%s fabriksljud: %zu", id, pr ? pv.size() : 0); bs4_free(pr);
        std::string js = std::string("{\"bpm\":120,\"groups\":[{\"synth\":\"") + id + "\",\"preset\":1,\"root\":48,\"gate\":2,\"pads\":[],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0]]}}]}],\"master\":{\"limiter\":false}}";
        bs4_engine* e = bs4_create(); bs4_prepare(e, SR); CHECK(bs4_load(e, js.c_str()) == 1, "load %s", id);
        bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0); play(e, L, R, (long long)(STEP * 4));
        CHECK(rms(L, 500, (long long)(STEP * 2)) > .005f, "%s låter: %f", id, rms(L, 500, (long long)(STEP * 2)));
        char* out = bs4_project_json(e); json::Value v; CHECK(out && json::parse(out, v) && v["groups"][0]["synth"].strOr("") == id, "%s i JSON", id); bs4_free(out);
        bs4_destroy(e);
    }
    { char* pr = bs4_synth_presets("finnsinte"); json::Value pv; CHECK(pr && json::parse(pr, pv) && pv.size() == 0, "okänd synth: inga fabriksljud"); bs4_free(pr); }
    // ---- 12c. SAMPLER: zoner väljs av anslaget (velocity-lager) och tangenten (multisample, root), amp-kuvert, filter med kuvert, LFO, velocity → nivå
    {
        auto zc = [&](long long a, long long b) { int z = 0, st = 0; for (long long i = a; i < b; ++i) { const int ny = L[i] > .02f ? 1 : L[i] < -.02f ? -1 : 0; if (ny && ny != st) { if (st) ++z; st = ny; } } return z; };
        // zon 1 = 440 Hz (anslag 1..64), zon 2 = 880 Hz (65..127, root 72 = låter 880 på tangent 72, dvs 440 på 60)
        bs4_engine* e = make(basic(padJson("t", "\"zones\":[{\"sid\":\"t\",\"lo\":1,\"hi\":64},{\"sid\":\"t2\",\"lo\":65,\"hi\":127,\"root\":72}]").c_str()));
        tone(e, "t2", 880, 2.0); CHECK(bs4_load(e, basic(padJson("t", "\"zones\":[{\"sid\":\"t\",\"lo\":1,\"hi\":64},{\"sid\":\"t2\",\"lo\":65,\"hi\":127,\"root\":72}]").c_str()).c_str()) == 1, "load zoner");
        auto hit = [&](float vel, int semis, long long n) { bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 600); bs4_cmd(e, 4, 0, 2, semis, 0, vel, 0); play(e, L, R, n); };
        hit(.3f, 0, SR); CHECK(std::abs(zc(LAT + 1000, LAT + 1000 + SR / 2) - 440) < 8, "svagt anslag → zon 1 (440 Hz): %d", zc(LAT + 1000, LAT + 1000 + SR / 2));
        hit(1.f, 0, SR); CHECK(std::abs(zc(LAT + 1000, LAT + 1000 + SR / 2) - 440) < 8, "hårt anslag → zon 2 (880 Hz med root 72 → 440 på tangent 60): %d", zc(LAT + 1000, LAT + 1000 + SR / 2));
        hit(1.f, 12, SR); CHECK(std::abs(zc(LAT + 1000, LAT + 1000 + SR / 2) - 880) < 12, "tangent 72 → zon 2 oförändrad (880): %d", zc(LAT + 1000, LAT + 1000 + SR / 2));
        // JSON-rundtur med zoner och samp
        { char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["groups"][0]["pads"][2]["zones"].size() == 2 && (int)v["groups"][0]["pads"][2]["zones"][1]["root"].numOr(0) == 72 && v["groups"][0]["pads"][2]["samp"]["velAmp"].numOr(0) > .8, "zoner och samp i JSON"); bs4_free(js); }
        bs4_destroy(e);
        // velAmp 0: anslaget påverkar inte nivån; amp-kuvert: attack 0.2 s gör starten tyst, release 0.3 s ger svans efter släpp i HOLD
        e = make(basic(padJson("t", "\"samp\":{\"velAmp\":0}").c_str()));
        hit(.1f, 0, SR / 2); const float svag = rms(L, LAT + 2000, LAT + 8000); hit(1.f, 0, SR / 2); const float stark = rms(L, LAT + 2000, LAT + 8000);
        CHECK(std::abs(svag - stark) < .01f && stark > .2f, "velAmp 0: anslag 0.1 och 1 lika starka (%.3f, %.3f)", svag, stark);
        bs4_destroy(e);
        e = make(basic(padJson("t", "\"mode\":1,\"samp\":{\"ampOn\":true,\"ampA\":0.2,\"ampD\":0.1,\"ampS\":0.5,\"ampR\":0.3}").c_str()));
        bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 600); bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, SR);
        const float tidigt = rms(L, LAT + 100, LAT + 1000), sen = rms(L, LAT + SR / 2, LAT + SR / 2 + 4000);
        CHECK(tidigt < sen * .3f, "amp attack 0.2 s: starten (%.3f) tystare än sustain (%.3f)", tidigt, sen);
        CHECK(std::abs(sen - .5f * .35355f) < .05f, "sustain 0.5 → nivå ≈ 0.177 rms (%.3f)", sen);
        bs4_cmd(e, 5, 0, 2, 0, 0, 0, 0); play(e, L, R, SR);   // release
        CHECK(rms(L, 4000, 8000) > .02f && rms(L, 4000, 8000) < sen && rms(L, SR / 2 + 10000, SR / 2 + 14000) < .002f, "release 0.3 s: svans (%.3f) som dör ut (%.4f)", rms(L, 4000, 8000), rms(L, SR / 2 + 10000, SR / 2 + 14000));
        bs4_destroy(e);
        // filter: LP med cut 0.3 (≈158 Hz) dämpar 440 Hz kraftigt; HP med samma cut släpper igenom; filterkuvertet (env +0.7, decay 0.3) öppnar först
        e = make(basic(padJson("t", "\"samp\":{\"fType\":1,\"fCut\":0.3}").c_str()));
        hit(1.f, 0, SR / 2); const float lp = rms(L, LAT + 4000, LAT + 12000); bs4_destroy(e);
        e = make(basic(padJson("t", "\"samp\":{\"fType\":2,\"fCut\":0.3}").c_str()));
        hit(1.f, 0, SR / 2); const float hp = rms(L, LAT + 4000, LAT + 12000); bs4_destroy(e);
        e = make(basic(padJson("t").c_str())); hit(1.f, 0, SR / 2); const float torr = rms(L, LAT + 4000, LAT + 12000); bs4_destroy(e);
        CHECK(lp < torr * .25f && hp > torr * .8f, "LP 158 Hz dämpar 440 Hz (%.3f av %.3f), HP släpper igenom (%.3f)", lp, torr, hp);
        e = make(basic(padJson("t", "\"samp\":{\"fType\":1,\"fCut\":0.3,\"fEnv\":0.7,\"fA\":0,\"fD\":0.3,\"fS\":0}").c_str()));
        hit(1.f, 0, SR); const float oppet = rms(L, LAT + 1000, LAT + 4000), stangt = rms(L, LAT + SR / 2 + 10000, LAT + SR / 2 + 14000);
        CHECK(oppet > torr * .7f && stangt < torr * .3f, "filterkuvert: öppet först (%.3f) och stängt efter decay (%.3f), torrt %.3f", oppet, stangt, torr); bs4_destroy(e);
        // LFO → tonhöjd: 12 halvtoner fyrkant 1 Hz: första halvsekunden 880 Hz, andra 220 Hz
        e = make(basic(padJson("t", "\"samp\":{\"lfoShape\":3,\"lfoRate\":1,\"lfoPitch\":12}").c_str()));
        hit(1.f, 0, SR + SR / 2); const int zA = zc(LAT + 1000, LAT + 1000 + SR / 4), zB = zc(LAT + SR / 2 + 1000, LAT + SR / 2 + 1000 + SR / 4);
        CHECK(std::abs(zA - 440) < 10 && std::abs(zB - 110) < 6, "LFO fyrkant ±12 st: %d (väntat 440 på 0.25 s) och %d (väntat 110)", zA, zB); bs4_destroy(e);
        // LFO → nivå: tremolo 1 Hz, amp 1: tyst runt 0.5 s, fullt runt 1.0 s
        e = make(basic(padJson("t", "\"samp\":{\"lfoShape\":3,\"lfoRate\":1,\"lfoAmp\":1}").c_str()));
        hit(1.f, 0, SR + SR / 2); const float hog = rms(L, LAT + 2000, LAT + 6000), lag = rms(L, LAT + SR / 2 + 2000, LAT + SR / 2 + 6000);
        CHECK(hog > .3f && lag < .01f, "LFO tremolo: %.3f och %.3f", hog, lag); bs4_destroy(e);
        // velFilt: svagt anslag stänger filtret mer än hårt
        e = make(basic(padJson("t", "\"samp\":{\"fType\":1,\"fCut\":0.6,\"velFilt\":1}").c_str()));
        hit(.2f, 0, SR / 2); const float vs = rms(L, LAT + 4000, LAT + 12000); hit(1.f, 0, SR / 2); const float vh = rms(L, LAT + 4000, LAT + 12000);
        CHECK(vs < vh * .5f, "velFilt: svagt anslag (%.3f) dovare än hårt (%.3f)", vs, vh); bs4_destroy(e);
    }
    // ---- 12d. Mätare för MASTER-bilden: TAK-sänkning när mastern drivs hårt, spektrumets topp vid tonen, goniometern
    {
        bs4_engine* e = make(basic(padJson("t", "\"level\":1.0").c_str())); bs4_cmd(e, 14, 0, 0, 0, 1, 1, 0); bs4_cmd(e, 14, 0, 0, 0, 3, 18, 0);   /* limiter på, in +18 dB */
        bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 600); bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, SR / 2);
        float m[22]; bs4_meters(e, m, nullptr); CHECK(m[19] < -6, "TAK sänker när in = +18 dB: %.1f dB", m[19]);
        CHECK(m[21] > .9f, "korrelation för mono-ton ≈ +1: %.2f", m[21]);
        float sp[96], gn[512]; bs4_scope(e, sp, gn); int topp = 0; for (int i = 1; i < 96; ++i) if (sp[i] > sp[topp]) topp = i;
        const double fTopp = 20 * std::pow(1000.0, (topp + .5) / 96); CHECK(fTopp > 380 && fTopp < 510, "spektrumets topp vid 440 Hz: stapel %d ≈ %.0f Hz (%.1f dB)", topp, fTopp, sp[topp]);
        float mx = 0; for (int i = 0; i < 512; ++i) mx = std::max(mx, std::fabs(gn[i])); CHECK(mx > .05f, "goniometern har signal: %.3f", mx);
        bs4_destroy(e);
    }
    // ---- 13. MASTER-kedjan: tone (EQ) och width ändrar ljudet, glue sänker toppar
    {
        char* dj = bs4_master_defs(); json::Value dv; CHECK(dj && json::parse(dj, dv) && dv.size() == 3 && dv[0]["id"].strOr("") == "ton" && dv[0]["p"].size() == 15, "master defs"); bs4_free(dj);
        bs4_engine* e = make(basic(padJson("t").c_str()));
        auto hit = [&](long long n) { bs4_cmd(e, 15, 0, 0, 0, 0, 0, 0); play(e, L, R, 600); bs4_cmd(e, 4, 0, 2, 0, 0, 1, 0); play(e, L, R, n); };
        hit(9600); const float ref = rms(L, 2000, 9600);
        bs4_cmd(e, 14, 0, 0, 0, MkChainOn, 1, 0); bs4_cmd(e, 14, 0, 14, 0, MkChainParam, -12, 0);   // tone på, OUTPUT −12 dB
        hit(9600); CHECK(std::fabs(rms(L, 2000, 9600) / ref - .25f) < .03f, "tone output −12 dB: %f", rms(L, 2000, 9600) / ref);
        bs4_cmd(e, 14, 0, 0, 0, MkChainOn, 0, 0); hit(9600); CHECK(std::fabs(rms(L, 2000, 9600) - ref) < ref * .03f, "tone av: %f", rms(L, 2000, 9600) / ref);
        bs4_cmd(e, 14, 0, 0, 2, MkChainOn, 1, 0); bs4_cmd(e, 14, 0, 0, 2, MkChainParam, 0, 0);   // width 0 % = mono
        bs4_cmd(e, 9, 0, 2, 0, PkPan, -1, 0); hit(9600); CHECK(std::fabs(rms(L, 2000, 9600) - rms(R, 2000, 9600)) < 1e-3f && rms(R, 2000, 9600) > .05f, "width 0: mono L %f R %f", rms(L, 2000, 9600), rms(R, 2000, 9600));
        bs4_cmd(e, 14, 0, 0, 2, MkChainOn, 0, 0); bs4_cmd(e, 9, 0, 2, 0, PkPan, 0, 0);
        bs4_cmd(e, 14, 0, 0, 1, MkChainOn, 1, 0); bs4_cmd(e, 14, 0, 0, 1, MkChainParam, -40, 0); bs4_cmd(e, 14, 0, 1, 1, MkChainParam, 10, 0);   // glue: tröskel −40, ratio 10
        hit(9600); CHECK(rms(L, 4000, 9600) < ref * .6f, "glue trycker: %f", rms(L, 4000, 9600) / ref);
        char* js = bs4_project_json(e); json::Value v; CHECK(js && json::parse(js, v) && v["mchain"].size() == 3 && v["mchain"][1]["on"].b && std::fabs(v["mchain"][1]["p"][0].numOr(0) + 40) < 1e-6, "mchain i JSON"); bs4_free(js);
        bs4_destroy(e);
    }
    std::printf("%d ok, %d fel\n", oks, fails);
    return fails ? 1 : 0;
}
