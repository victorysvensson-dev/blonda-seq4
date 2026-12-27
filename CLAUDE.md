# CLAUDE.md – BLONDA SEQ.4

Victorys beatprogram för Mac i Maschine-anda: 8 grupper × 16 pads, mönster per grupp, scener, mixer, fx-rack och master.
Victory skriver svenska; svar, kommentarer och dokumentation på svenska. Appens text är på engelska. Gör arbetet själv,
dubbelkolla innan något lämnas över, och markera tydligt det Victory själv måste göra.

## Hur det hänger ihop
- **`Core/`** – motorn i ren C++17 (`seq4.cpp`): sequencer, röster, grupper, master. Ljudtråden allokerar aldrig; projekt,
  rack och sampel byggs på UI-tråden och lämnas över med atomära pekare (se huvudet i `seq4.hpp`). `seq4_c.h` är C-gränssnittet
  som Swift använder; sampelförrådet och renderingen utan ljudkort ligger i `seq4_c.cpp`.
- **`External/`** – pinnade kopior, ändras aldrig för hand (`tools/uppdatera-externt.sh`):
  `seq3-core/` = SEQ.3:s DSP-klossar (fx-racket `bfx`, `dsp`, `json`, ljudfiler) och `blonda-master/` = MASTER:s pluggar
  (TAK-limitern) och mätare (LUFS, sann topp). SEQ.4 lånar bara klossar från SEQ.3, inte dess upplägg: känslan och utseendet
  följer BLONDA MASTER och SOUNDS (som Victory är nöjd med).
- **`Web/`** – hela gränssnittet (html/css/js) i en WKWebView, som SOUNDS. **Sidan äger projektet**; motorn speglar det genom
  bryggan (`nat("engine.cmd" …)`). Stilen är MASTER:s `style.css` (52 px huvud, 40 px rubrikrader, 24 px knappar, små versaler,
  linjer kant till kant, inga kort, gult som enda accent). Inga emojis; ikoner är egna SVG-streck. Versionen (`VERSION`) visas
  uppe till vänster som prickar.
- **`App/`** – Mac-appen (Swift/AppKit): `Host.swift` = bryggan och filerna, `Audio.mm` = CoreAudio → `bs4_process`,
  `Library.swift` = läser BLONDA SOUNDS-biblioteket (`<Typ>/<namn>.wav` + `_Library/sounds/<id>.json`, kits i `_Library/kits/`).
  SEQ.4 skriver aldrig i biblioteket; SOUNDS äger det. `project.yml` är XcodeGen-specen.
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
CI (`.github/workflows/bygg.yml`): Linux-tester, Mac-bygge + självtest + skärmbild (grenen `ci-mac`), och uppladdning till
TestFlight när `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` finns som secrets och appen `se.blonda.seq4` finns i App Store Connect.

## Kommande (i ordning)
Note repeat och pad-lägen (16 velocities, keyboard) · sampling direkt till pad och chop · arrangemang (scener i följd) ·
MASTER-kedjan som helhet på mastern · synthpads via blonda-motor (BRIS m.fl.) · AUv3-hosting som egen kanaltyp · iPad/iPhone Duo.
