// BLONDA SEQ.4 – C-gränssnittet till motorn, för Swift/Objective-C (och tester). En handtagspekare per motor.
// Alla anrop utom bs4_process görs från UI-tråden; bs4_process från ljudtråden.
#pragma once
#include <stddef.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif

typedef struct bs4_engine bs4_engine;

bs4_engine* bs4_create(void);
void bs4_destroy(bs4_engine*);
void bs4_prepare(bs4_engine*, double sample_rate);
/// ljudtråden: n frames stereo
void bs4_process(bs4_engine*, float* L, float* R, int n);

/// ett ljud i förrådet (kopieras; R får vara NULL = mono). Pads hittar det via sitt sid.
void bs4_sample_set(bs4_engine*, const char* id, const float* L, const float* R, int frames, double rate);
int bs4_sample_has(bs4_engine*, const char* id);
void bs4_sample_clear(bs4_engine*, const char* id);
/// byt ett pads ljud utan att ladda om projektet (ljudet måste finnas i förrådet; id "" = inget ljud)
void bs4_pad_sample(bs4_engine*, int group, int pad, const char* id);

/// hela projektet som JSON (sidans format). Bygger också alla fx-rack. 1 = ok.
int bs4_load(bs4_engine*, const char* json);
/// det spelande projektet som JSON (för självtest och export); anroparen frigör med bs4_free
char* bs4_project_json(bs4_engine*);
void bs4_free(char*);
/// MASTER-kedjans pluggar (tone, glue, width) med rattar: JSON [{id, name, p:[{id,name,min,max,std,unit,log}]}]; anroparen frigör med bs4_free
char* bs4_master_defs(void);
void bs4_tone_curve(const float* p15, float* out96, double sr);   /* TONE-kurvan (dB vid 96 log-frekvenser 20 Hz–20 kHz) för bilden, samma filter som hörs */
/// gruppens synth: "" = sampel, "bris" = BLONDA BRIS (padsen blir toner)
void bs4_group_synth(bs4_engine*, int group, const char* synth, int preset);
/// synthens fabriksljud som JSON-lista med namn; anroparen frigör med bs4_free
char* bs4_synth_presets(const char* synth);
/// ett racks effekter som JSON-lista (group −1 = master)
void bs4_set_rack(bs4_engine*, int group, const char* json);

/// alla effekter med sina rattars standardvärden, som JSON {"hall":{"decay":3.2,…},…}; anroparen frigör med bs4_free
char* bs4_fx_defaults(void);

/// kommandon (se seq4.hpp Cmd::Type i samma ordning): 0 play, 1 stop, 2 bpm, 3 swing, 4 hit, 5 release, 6 step on, 7 step vel,
/// 8 step nudge, 9 pad param, 10 group param, 11 pattern, 12 pattern bars, 13 scene, 14 master, 15 panic, (16 pad sample: använd bs4_pad_sample), 17 clear pattern,
/// 18 repeat (k = 16-delar × 4 per slag, 0 = 1/16T; v = anslag), 19 repeat off (g = −1: alla), 20 record (v), 21 song set (i = plats, k = scen, v = takter), 22 song len (v), 23 song on (v)
/// Hit (4): i = halvtoner upp/ned på slaget (keyboard-läge)
int bs4_cmd(bs4_engine*, int type, int g, int p, int i, int k, float v, double at);

/// mätarna (16 värden, se seq4.hpp) och pad-slag per grupp (8 bitmaskar); nollar topparna
void bs4_meters(bs4_engine*, float* out19, uint32_t* hits8);   /* 22 värden: toppar, LUFS, spelar, fas, bpm, låtens del, scen, glitch-mask, TAK-/GLUE-sänkning dB, korrelation */
void bs4_scope(bs4_engine*, float* spec96, float* gon512);        /* spektrum 96 staplar (dB) och goniometer 256 L/R-par, för MASTER-bilden */
double bs4_time(bs4_engine*);
/// inspelade steg sedan förra anropet: ger antalet; varje händelse = 5 tal [grupp, pad, mönster, steg, anslag] i out (plats för max × 5)
int bs4_events(bs4_engine*, float* out, int max);
/// fördröjningen genom mastern i frames (limiterns framförhållning), alltid densamma
int bs4_latency(bs4_engine*);
/// frigör det ljudtråden lämnat; anropa var 100 ms
void bs4_collect(bs4_engine*);

/// rendera utan ljudkort: spelar projektet (JSON från sidan, som bs4_load) från start i `bars` takter (+ 2 s svans) och
/// skriver 24-bitars WAV i motorns samplingsfrekvens. stems != 0: också en fil per grupp bredvid (…-A.wav …). 1 = ok.
int bs4_render(bs4_engine*, const char* json, const char* wav_path, int bars, int stems);

#ifdef __cplusplus
}
#endif
