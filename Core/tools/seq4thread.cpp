// BLONDA SEQ.4 – trådtest: UI-tråden laddar projekt, byter rack, sampel och skickar kommandon i rasande takt medan
// ljudtråden spelar. Körs under ThreadSanitizer i CI. Allt ska vara ändligt och inget får läcka.
#include "blonda/seq4_c.h"
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <string>
#include <thread>
#include <vector>

int main() {
    bs4_engine* e = bs4_create(); bs4_prepare(e, 48000);
    std::vector<float> L(4800); for (int i = 0; i < 4800; ++i) L[i] = (float)std::sin(i * .05) * std::exp(-i / 800.f);
    for (int i = 0; i < 8; ++i) bs4_sample_set(e, ("s" + std::to_string(i)).c_str(), L.data(), nullptr, 4800, 48000);
    auto proj = [](int seed) {
        std::string g;
        for (int gi = 0; gi < 8; ++gi) {
            std::string pads = "[";
            for (int p = 0; p < 16; ++p) pads += std::string(p ? "," : "") + "{\"sid\":\"s" + std::to_string((p + seed) % 8) + "\"}";
            pads += "]";
            g += std::string(gi ? "," : "") + "{\"pads\":" + pads + ",\"rack\":[{\"id\":\"a\",\"type\":\"" + (seed % 2 ? "plate" : "lpf") + "\",\"on\":true,\"p\":{}}],\"patterns\":[{\"bars\":1,\"steps\":{\"0\":[[0,127,0],[8,127,0]],\"3\":[[4,100,0]]}}]}";
        }
        return "{\"bpm\":" + std::to_string(100 + seed % 60) + ",\"groups\":[" + g + "],\"master\":{\"rack\":[{\"id\":\"m\",\"type\":\"drumbus\",\"on\":true,\"p\":{}}],\"limiter\":true}}";
    };
    bs4_load(e, proj(0).c_str()); bs4_cmd(e, 0, 0, 0, 0, 0, 0, 0);
    std::atomic<bool> run{true}; std::atomic<long long> blocks{0}; std::atomic<bool> bad{false};
    std::thread audio([&] {
        std::vector<float> l(256), r(256);
        while (run.load()) { bs4_process(e, l.data(), r.data(), 256); for (int i = 0; i < 256; ++i) if (!std::isfinite(l[i]) || !std::isfinite(r[i]) || std::fabs(l[i]) > 2) bad = true; ++blocks; std::this_thread::sleep_for(std::chrono::microseconds(300)); }
    });
    const auto t0 = std::chrono::steady_clock::now(); int seed = 1;
    while (std::chrono::steady_clock::now() - t0 < std::chrono::seconds(4)) {
        bs4_load(e, proj(seed).c_str());
        for (int i = 0; i < 50; ++i) {
            bs4_cmd(e, 4, seed % 8, i % 16, 0, 0, 1, 0); bs4_cmd(e, 6, (seed + i) % 8, i % 16, 0, i % 32, (float)(i % 2), 0); bs4_cmd(e, 9, i % 8, i % 16, 0, i % 10, (float)(i % 3) * .5f, 0);
            if (i % 7 == 0) bs4_set_rack(e, i % 8, "[{\"id\":\"a\",\"type\":\"lpf\",\"on\":true,\"p\":{\"freq\":500}}]");
            if (i % 11 == 0) bs4_set_rack(e, -1, i % 2 ? "[]" : "[{\"id\":\"m\",\"type\":\"hall\",\"on\":true,\"p\":{}}]");
            if (i % 13 == 0) bs4_pad_sample(e, i % 8, i % 16, ("s" + std::to_string(i % 8)).c_str());
            if (i % 17 == 0) bs4_sample_set(e, "s3", L.data(), nullptr, 4800, 48000);
            bs4_cmd(e, 2, 0, 0, 0, 0, (float)(80 + i), 0); bs4_cmd(e, 11, i % 8, 0, i % 16, 0, 0, 0);
        }
        float m[19]; uint32_t h[8]; bs4_meters(e, m, h); bs4_collect(e);
        std::this_thread::sleep_for(std::chrono::milliseconds(5)); ++seed;
    }
    run = false; audio.join(); bs4_collect(e); bs4_destroy(e);
    std::printf("%lld block, %d projekt, %s\n", blocks.load(), seed, bad ? "FEL: oändligt eller för starkt" : "ok");
    return bad ? 1 : 0;
}
