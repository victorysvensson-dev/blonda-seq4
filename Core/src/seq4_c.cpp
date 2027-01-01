// BLONDA SEQ.4 – C-gränssnittet (se seq4_c.h) + sampelförrådet + rendering utan ljudkort.
#include "blonda/seq4_c.h"
#include "blonda/seq4.hpp"
#include "pluggar.h"
#include <cmath>
#include <cstdio>
#include <cstring>
#include <map>
#include <memory>
#include <string>

using namespace blonda;
using namespace blonda::seq4;

struct bs4_engine {
    Engine eng;
    std::map<std::string, std::shared_ptr<const SampleData>> store;
    double sr = 48000;
    std::string lastJson;   // projektet som senast laddades (racken uppdateras i det när bs4_set_rack kommer)
    json::Value proj;       // samma, som värde (sidan äger projektet; det här är bara för render och självtest)
    std::string padSid[kGroups][kPads];   // vilket ljud varje pad pekar på (UI-trådens egen bild, så att projektet aldrig läses medan det spelar)
    std::shared_ptr<const SampleData> find(const std::string& id) { auto it = store.find(id); return it == store.end() ? nullptr : it->second; }
};

bs4_engine* bs4_create(void) { return new bs4_engine(); }
void bs4_destroy(bs4_engine* e) { delete e; }
void bs4_prepare(bs4_engine* e, double sr) { e->sr = sr; e->eng.prepare(sr); }
void bs4_process(bs4_engine* e, float* L, float* R, int n) { e->eng.process(L, R, n); }

void bs4_sample_set(bs4_engine* e, const char* id, const float* L, const float* R, int frames, double rate) {
    if (!id || !L || frames < 1) return;
    auto s = std::make_shared<SampleData>(); s->id = id; s->rate = rate > 1000 ? rate : 48000; s->frames = frames;
    s->L.assign(L, L + frames); if (R) s->R.assign(R, R + frames);
    auto it = e->store.find(id);
    if (it != e->store.end()) {
        // samma id med nytt innehåll (ljudet editerat i SOUNDS): padsen som pekar på det byts över till det nya
        e->eng.keepSample(it->second); it->second = s; e->eng.keepSample(s);
        for (int g = 0; g < kGroups; ++g) for (int k = 0; k < kPads; ++k) if (e->padSid[g][k] == id) { Cmd c; c.t = Cmd::PadSample; c.g = (int16_t)g; c.p = (int16_t)k; c.ptr = s.get(); e->eng.send(c); }
    } else e->store[id] = s;
}
int bs4_sample_has(bs4_engine* e, const char* id) { return id && e->store.count(id) ? 1 : 0; }
void bs4_sample_clear(bs4_engine* e, const char* id) {
    if (!id) return; auto it = e->store.find(id); if (it == e->store.end()) return;
    e->eng.keepSample(it->second);   // lever kvar tills inget pekar på det
    for (int g = 0; g < kGroups; ++g) for (int k = 0; k < kPads; ++k) if (e->padSid[g][k] == id) { Cmd c; c.t = Cmd::PadSample; c.g = (int16_t)g; c.p = (int16_t)k; c.ptr = nullptr; e->eng.send(c); }
    e->store.erase(it);
}
void bs4_pad_sample(bs4_engine* e, int group, int pad, const char* id) {
    if (group < 0 || group >= kGroups || pad < 0 || pad >= kPads) return;
    std::shared_ptr<const SampleData> s = id && *id ? e->find(id) : nullptr;
    if (id && *id && !s) return;
    if (s) e->eng.keepSample(s);
    Cmd c; c.t = Cmd::PadSample; c.g = (int16_t)group; c.p = (int16_t)pad; c.ptr = s.get(); e->eng.send(c);
    e->padSid[group][pad] = id ? id : "";
    if (e->proj.type == json::Value::Object) { auto& po = e->proj.at("groups").at((size_t)group).at("pads").at((size_t)pad); po.at("sid") = json::Value::string_(id ? id : ""); }
}

int bs4_load(bs4_engine* e, const char* js) {
    if (!js) return 0;
    json::Value v; if (!json::parse(js, v)) return 0;
    auto p = std::make_unique<Project>();
    if (!fromJson(v, *p, [e](const std::string& id) { return e->find(id); })) return 0;
    e->proj = v; e->lastJson = js;
    for (int g = 0; g < kGroups; ++g) for (int k = 0; k < kPads; ++k) e->padSid[g][k] = p->g[g].pads[k].sid;
    for (int g = 0; g < kGroups; ++g) { e->eng.setRack(g, p->g[g].rack); e->eng.setSynth(g, p->g[g].synth, p->g[g].preset); }
    e->eng.setRack(-1, p->master);
    e->eng.load(std::move(p));
    return 1;
}
char* bs4_project_json(bs4_engine* e) {
    const Project* p = e->eng.current(); if (!p) return nullptr;
    const std::string s = json::dump(toJson(*p)); char* out = (char*)std::malloc(s.size() + 1); std::memcpy(out, s.c_str(), s.size() + 1); return out;
}
void bs4_free(char* s) { std::free(s); }
char* bs4_fx_defaults(void) {
    json::Value o = json::Value::object();
    for (int t = 0; t < FxTypes; ++t) { json::Value d = json::Value::object(); for (int k = 0; k < FkKeys; ++k) if (fxHasKey(t, k)) { FxEntry e; e.type = t; d.at(kFxKeyName(k)) = json::Value::number(fxDefault(t, k)); } o.at(fxTypeName(t)) = d; }
    const std::string s = json::dump(o); char* out = (char*)std::malloc(s.size() + 1); std::memcpy(out, s.c_str(), s.size() + 1); return out;
}
void bs4_tone_curve(const float* p15, float* out96, double sr) {
    double p[16]; for (int i = 0; i < 15; ++i) p[i] = p15 ? p15[i] : 0; p[15] = 0;
    for (int i = 0; i < 96; ++i) { const double f = 20.0 * std::pow(1000.0, i / 95.0); out96[i] = (float)blonda::master::Ton::kurva(sr > 0 ? sr : 48000.0, p, f); }
}
char* bs4_master_defs(void) {
    json::Value a = json::Value::array();
    for (int i = 1; i <= 3; ++i) { const auto& d = blonda::master::pluggDef(i); json::Value o = json::Value::object(); o.at("id") = json::Value::string_(d.id); o.at("name") = json::Value::string_(d.namn); o.at("what") = json::Value::string_(d.vad);
        json::Value ps = json::Value::array(); for (int k = 0; k < d.antal; ++k) { json::Value q = json::Value::object(); q.at("id") = json::Value::string_(d.p[k].id); q.at("name") = json::Value::string_(d.p[k].namn); q.at("min") = json::Value::number(d.p[k].min); q.at("max") = json::Value::number(d.p[k].max); q.at("std") = json::Value::number(d.p[k].std); q.at("unit") = json::Value::string_(d.p[k].enhet); q.at("log") = json::Value::number(d.p[k].log); ps.arr.push_back(q); }
        o.at("p") = ps; a.arr.push_back(o); }
    const std::string s = json::dump(a); char* out = (char*)std::malloc(s.size() + 1); std::memcpy(out, s.c_str(), s.size() + 1); return out;
}
void bs4_group_synth(bs4_engine* e, int group, const char* synth, int preset) {
    e->eng.setSynth(group, synth ? synth : "", preset);
    if (e->proj.type == json::Value::Object && group >= 0 && group < kGroups) { auto& go = e->proj.at("groups").at((size_t)group); go.at("synth") = json::Value::string_(synth ? synth : ""); go.at("preset") = json::Value::number(preset); }
}
char* bs4_synth_presets(const char* synth) {
    json::Value a = json::Value::array(); for (const auto& n : Engine::synthPresets(synth ? synth : "")) a.arr.push_back(json::Value::string_(n));
    const std::string s = json::dump(a); char* out = (char*)std::malloc(s.size() + 1); std::memcpy(out, s.c_str(), s.size() + 1); return out;
}
void bs4_set_rack(bs4_engine* e, int group, const char* js) {
    if (!js || group < -1 || group >= kGroups) return;
    json::Value v; if (!json::parse(js, v)) return;
    e->eng.setRack(group, rackFromJson(v));
    if (e->proj.type == json::Value::Object) { if (group < 0) e->proj.at("master").at("rack") = v; else e->proj.at("groups").at((size_t)group).at("rack") = v; }
}
int bs4_cmd(bs4_engine* e, int type, int g, int p, int i, int k, float v, double at) {
    if (type < 0 || type > (int)Cmd::GxFilter || type == (int)Cmd::PadSample) return 0;
    Cmd c; c.t = (Cmd::Type)type; c.g = (int16_t)g; c.p = (int16_t)p; c.i = (int16_t)i; c.k = (int16_t)k; c.v = v; c.at = at;
    return e->eng.send(c) ? 1 : 0;
}
void bs4_scope(bs4_engine* e, float* spec96, float* gon512) { float s[Engine::kSpec], g[2 * Engine::kGon]; e->eng.scope(s, g); if (spec96) std::memcpy(spec96, s, sizeof s); if (gon512) std::memcpy(gon512, g, sizeof g); }
void bs4_meters(bs4_engine* e, float* out19, uint32_t* hits8) { float m[kMeters]; uint32_t h[kGroups]; e->eng.meters(m, h); if (out19) std::memcpy(out19, m, sizeof m); if (hits8) std::memcpy(hits8, h, sizeof h); }
double bs4_time(bs4_engine* e) { return e->eng.time(); }
int bs4_events(bs4_engine* e, float* out, int max) { if (!out || max < 1) return 0; std::vector<Event> ev((size_t)max); const int n = e->eng.events(ev.data(), max); for (int i = 0; i < n; ++i) { out[i * 6] = ev[i].g; out[i * 6 + 1] = ev[i].p; out[i * 6 + 2] = ev[i].pat; out[i * 6 + 3] = ev[i].step; out[i * 6 + 4] = ev[i].v; out[i * 6 + 5] = ev[i].note; } return n; }
int bs4_latency(bs4_engine* e) { return e->eng.latency(); }
void bs4_collect(bs4_engine* e) { e->eng.collect(); }

// ------------------------------------------------------------------------------------------------ rendering
namespace {
bool writeWav24(const std::string& path, const std::vector<float>& L, const std::vector<float>& R, int sr) {
    FILE* f = std::fopen(path.c_str(), "wb"); if (!f) return false;
    const uint32_t n = (uint32_t)L.size(), data = n * 6, ch = 2, bits = 24, br = sr * ch * 3; const uint16_t ba = ch * 3;
    auto w32 = [&](uint32_t v) { std::fputc(v & 255, f); std::fputc((v >> 8) & 255, f); std::fputc((v >> 16) & 255, f); std::fputc((v >> 24) & 255, f); };
    auto w16 = [&](uint16_t v) { std::fputc(v & 255, f); std::fputc((v >> 8) & 255, f); };
    std::fwrite("RIFF", 1, 4, f); w32(36 + data); std::fwrite("WAVEfmt ", 1, 8, f); w32(16); w16(1); w16((uint16_t)ch); w32((uint32_t)sr); w32(br); w16(ba); w16(bits); std::fwrite("data", 1, 4, f); w32(data);
    auto s24 = [&](float v) { const int32_t x = (int32_t)std::lround(std::max(-1.f, std::min(1.f, v)) * 8388607.f); std::fputc(x & 255, f); std::fputc((x >> 8) & 255, f); std::fputc((x >> 16) & 255, f); };
    for (uint32_t i = 0; i < n; ++i) { s24(L[i]); s24(R[i]); }
    std::fclose(f); return true;
}
bool renderOne(bs4_engine* e, const std::string& js, int bars, int soloGroup, std::vector<float>& L, std::vector<float>& R) {
    Engine eng; eng.prepare(e->sr);
    json::Value v; if (!json::parse(js, v)) return false;
    auto p = std::make_unique<Project>(); if (!fromJson(v, *p, [e](const std::string& id) { return e->find(id); })) return false;
    if (soloGroup >= 0) { for (int g = 0; g < kGroups; ++g) { p->g[g].solo = g == soloGroup; } p->master.clear(); p->limiter = false; }
    const double bpm = p->bpm;
    for (int g = 0; g < kGroups; ++g) { eng.setRack(g, p->g[g].rack); eng.setSynth(g, p->g[g].synth, p->g[g].preset); }
    eng.setRack(-1, p->master); eng.load(std::move(p));
    Cmd c; c.t = Cmd::Play; eng.send(c);
    const long long total = (long long)(e->sr * 60.0 / bpm * 4.0 * bars), tail = (long long)(e->sr * 2);
    const long long lat = eng.latency(); L.assign((size_t)(total + tail + lat), 0.f); R.assign((size_t)(total + tail + lat), 0.f);
    long long done = 0; bool stopped = false;
    while (done < total + tail + lat) {
        if (!stopped && done >= total) { Cmd s; s.t = Cmd::Stop; eng.send(s); stopped = true; }
        const int n = (int)std::min<long long>(kBlock, total + tail + lat - done);
        eng.process(L.data() + done, R.data() + done, n); done += n;
    }
    eng.collect();
    L.erase(L.begin(), L.begin() + lat); R.erase(R.begin(), R.begin() + lat);
    return true;
}
}  // namespace

int bs4_render(bs4_engine* e, const char* jsIn, const char* path, int bars, int stems) {
    if (!path || !jsIn) return 0;
    json::Value pv; if (!json::parse(jsIn, pv) || pv.type != json::Value::Object) return 0;
    const std::string js = jsIn; bars = std::max(1, std::min(256, bars));
    std::vector<float> L, R;
    if (!renderOne(e, js, bars, -1, L, R) || !writeWav24(path, L, R, (int)e->sr)) return 0;
    if (stems) {
        std::string base = path; if (base.size() > 4 && base.compare(base.size() - 4, 4, ".wav") == 0) base.resize(base.size() - 4);
        static const char* names[kGroups] = {"A", "B", "C", "D", "E", "F", "G", "H"};
        for (int g = 0; g < kGroups; ++g) {
            bool any = false; const json::Value& go = pv["groups"][(size_t)g];
            for (size_t k = 0; k < go["pads"].size() && !any; ++k) any = !go["pads"][k]["sid"].strOr("").empty();
            if (!any) continue;
            if (!renderOne(e, js, bars, g, L, R) || !writeWav24(base + "-" + names[g] + ".wav", L, R, (int)e->sr)) return 0;
        }
    }
    return 1;
}
