# CLAUDE.md – BLONDA SEQ.4

Victorys beatprogram för Mac i Maschine-anda: 8 grupper × 16 pads, mönster per grupp, scener, mixer, fx-rack och master.
Victory skriver svenska; svar, kommentarer och dokumentation på svenska. Appens text är på engelska. Gör arbetet själv,
dubbelkolla innan något lämnas över, och markera tydligt det Victory själv måste göra.

## Hur det hänger ihop
- **`Core/`** – motorn i ren C++17 (`seq4.cpp`): sequencer, röster, grupper, master. Ljudtråden allokerar aldrig; projekt,
  rack och sampel byggs på UI-tråden och lämnas över med atomära pekare (se huvudet i `seq4.hpp`). `seq4_c.h` är C-gränssnittet
  som Swift använder; sampelförrådet och renderingen utan ljudkort ligger i `seq4_c.cpp`.
- **`External/`** – pinnade kopior, ändras aldrig för hand (`tools/uppdatera-externt.sh`):
  `seq3-core/` = SEQ.3:s DSP-klossar (fx-racket `bfx`, `dsp`, `glitch` = LIVE FX, `json`, ljudfiler), `blonda-master/` = MASTER:s pluggar
  (TAK-limitern, TONE/GLUE/WIDTH på mastern) och mätare (LUFS, sann topp), `blonda-motor/` = BRIS, ONE, ORGEL, STAV, KÖR, SLÖJA (synthgrupper). SEQ.4 lånar bara klossar från SEQ.3, inte dess upplägg: känslan och utseendet
  följer BLONDA MASTER och SOUNDS (som Victory är nöjd med).
- **`Web/`** – hela gränssnittet (html/css/js) i en WKWebView, som SOUNDS. `bilder.js` = canvasbilderna i fx-kedjan och MASTER (MASTER:s ritsätt: kurvor, in→ut, sänkningens historia, spektrum, goniometer); de visar bara mätt data (`bs4_meters`, `bs4_scope`) och kurvor ur rattarna. **Sidan äger projektet**; motorn speglar det genom
  bryggan (`nat("engine.cmd" …)`). Stilen är MASTER:s `style.css` men något tätare (46 px huvud, 34 px rubrikrader, 22 px knappar, små versaler,
  linjer kant till kant, inga kort, gult som enda accent). Inga emojis; ikoner är egna SVG-streck. Versionen (`VERSION`) visas
  uppe till vänster som prickar.
- **`App/`** – apparna: `Sources/Shared` (bryggan `Host.swift`, `Audio.mm` = CoreAudio → `bs4_process`, `Library.swift` = läser
  BLONDA SOUNDS-biblioteket `<Typ>/<namn>.wav` + `_Library/sounds/<id>.json` + kits, `Sampler.swift` = egna ljud: inspelning
  från ingången, import, register i appens egen mapp), `Sources/Mac` (AppKit) och `Sources/iOS` (iPad/iPhone Duo, UIKit).
  SEQ.4 skriver aldrig i SOUNDS-biblioteket; SOUNDS äger det. `project.yml` är XcodeGen-specen med målen SEQ4 (Mac) och SEQ4iOS.
- **Kompakt läge** (under 1000 px: iPhone Duo, iPad på höjden): en vy i taget med flikar längst ner (LIBRARY · PLAY · PAD/MIX);
  PLAY på tvären = pads bredvid stegen ("L"), på höjden = pads över stegen; under 700 px visas en takt i taget (BAR-segmentet).
- **Projektfilen** `.seq4` är JSON (format i `seq4.cpp` `toJson`/`fromJson` och `Web/app.js`). Sampel refereras med SOUNDS-id.

## Regler
1. **Ljudet mäts, inte antas.** `Core/tools/seq4test.cpp` mäter var slagen hamnar (sampelexakt), nivåer, choke, swing, scener,
   limitern, JSON-rundturen och renderingen. Nytt i motorn = nytt test. Kör `./kolla.sh` före varje commit.
2. **Realtidssäkert.** Inget `new`, lås, exceptions eller I/O i `process()`. UI-tråden läser aldrig det spelande projektet
   (`Engine::current()` bara i tester och när ljudtråden står still). Trådtestet körs under ThreadSanitizer i CI.
3. **Masterns fördröjning.** TAK-limitern ger en fast fördröjning (`bs4_latency`); sequencern ligger lika långt före så att
   slagen hörs på sin tid. Live-slag hörs fördröjningen sent; schemalagda (`at`) hörs på sin tid.
4. **Bakåtkompatibelt projektformat.** Lägg till fält, byt inte namn eller betydelse. Okända fält ignoreras.
5. **Versioner.** Varje ändring som Victory ska testa höjer `VERSION` (semver) och får en rad i `ÄNDRINGAR.md` i samma commit.
6. **Tänk igenom före bygge** (Victorys regel): hur kopplas det nya till sidan, motorn, projektfilen och ångra, och vad påverkar
   det framåt (SOUNDS-biblioteket, SEQ.3:s klossar, export). Skriv det i filens huvudkommentar.

## Bygge och test
```sh
./kolla.sh                                    # allt CI kör på Linux: motorn + tester (+ ASan/TSan med --allt), sidan i Chrome
cd Core && cmake -S . -B build && cmake --build build -j && ./build/seq4test
python3 tester/sida_test.py bild.png          # sidan mot låtsasbryggan
brew install xcodegen && cd App && xcodegen && open SEQ4.xcodeproj   # Mac
"…/BLONDA SEQ.4.app/Contents/MacOS/BLONDA SEQ.4" -selftest           # självtestet (Web/selftest.js) med ett syntetiskt bibliotek
```
CI (`.github/workflows/bygg.yml`): Linux-tester, Mac-bygge + självtest + skärmbild (grenen `ci-mac`), iPad/iPhone-självtest i simulatorn (`ci-ios`),
och uppladdning till TestFlight (Mac och iOS i samma jobb `testflight`, eftersom xcode-27-runners är få; `bara_ios`/`bara_testflight` vid dispatch) när `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` finns som secrets och appen `se.blonda.seq4` finns i App Store Connect.

## Finns (0.7)
Grupper × pads (shot/hold/loop, utsnitt start/end med vågform, choke, cut) · mönster 1–8 takter med anslag, nudge, tonhöjd, chans, roll och längd per steg (STEP-raden), piano roll, anslags- och modulationsfält, swing ·
scener och song-läge · note repeat · REC (pads in i mönstret) · pad-lägen 16 SOUNDS / VELOCITY / KEYS · fx-rack per grupp och
master (SEQ.3:s bfx) · MASTER-kedjan TONE/GLUE/WIDTH + TAK-limiter · mixer med åtta remsor · sidechain per grupp (grupp, tempo, MIDI, sidechain-master) · synthgrupper (BRIS, ONE, ORGEL, STAV, KÖR, SLÖJA ur blonda-motor) · egna ljud
(SAMPLE från ingången, IMPORT, släpp fil på pad) · CHOP (lika delar / transienter) · nedre ytan med ARRANGE (scenmatris, låtens delar), stor MIXER (grupper eller en grupps pads), MASTER och LIVE FX (glitch-pads, filter, glitch-sekvens) · SAMPLER per pad (zoner = velocity-lager/multisample, amp-ADSR, filter LP/HP/BP med kuvert, LFO, velocity) · sample-editor (truncate, norm, reverse, fade, silence) · förlyssning i biblioteket · rendering till WAV med stems · Mac + iPad/iPhone Duo.

## Kommande
AUv3-hosting som egen kanaltyp · fler Duo-anpassningar (ytterskärmen).
