# BLONDA SEQ.4 – ändringar

2026-12-27 · 0.1.0 · Första versionen. Motorn (Core): 8 grupper × 16 pads med one shot/hold/loop, nivå/pan/tune/decay/attack/tone,
choke-grupper och cut; mönster 1–8 takter per grupp med anslag och nudge, swing, scener som byter vid taktslag ett; fx-rack per
grupp och på mastern (SEQ.3:s bfx), MASTER:s TAK-limiter och mätare (topp, sann topp, LUFS); rendering till 24-bitars WAV med
stems. 113 motortester + trådtest (ASan/TSan). Mac-appen: sidan i MASTER/SOUNDS-stil, SOUNDS-biblioteket (ljud och kits, iCloud),
tangenter ZXCV/ASDF/QWER/1234, MIDI in (toner 36–51), projekt (.seq4) spara/öppna, export, ångra, mörkt och ljust tema, självtest.
2026-12-27 · 0.1.1 · Tangenterna som på ett tangentbord: ZXCV = pads 1–4, 1234 = pads 13–16. Ångra fungerar direkt efter nytt/öppnat projekt. Självtestet sparar under projektets namn.
2026-12-27 · 0.1.2 · Stegrutnätet och versionsprickarna ritas som DOM/SVG i stället för canvas (canvas blev tomt i WebKit utan GPU). Layouten ryms i 1024 px. Tempo- och swingrattarna överlappar inte längre sina värden.
2026-12-27 · 0.2.0 · iPad och iPhone Duo: samma sida och motor i en iOS-app (mål SEQ4iOS), kompakt läge med flikar längst ner, PLAY-vyn med pads bredvid stegen på tvären och pads över stegen på höjden; biblioteket väljs i Filer (iCloud Drive). CI testar i iPad- och iPhone Duo-simulatorn och laddar upp till TestFlight.
2026-12-27 · 0.3.0 · Note repeat (1/4–1/32, 1/16T) på rutnätet när det spelar och fritt när det står still; REC spelar in pads på närmaste 16-del; pad-lägen VELOCITY (16 anslag) och KEYS (16 halvtoner) för den valda paden; song-läge (scener i följd med takter, PLAY SONG). 124 motortester.
2026-12-27 · 0.4.0 · Egna ljud: SAMPLE i huvudet spelar in från ljudingången till den valda paden (tystnad i början klipps), IMPORT tar in en ljudfil, filer kan släppas direkt på en pad. Ljuden sparas i appens egen mapp (Mac: Music/BLONDA SEQ.4/Samples) och listas i biblioteket som typ SEQ.4; högerklick: byt namn, ta bort, visa mappen.
2026-12-27 · 0.5.0 · Utsnitt per pad: START/END-rattar och vågform i pad-panelen (dra kanterna, dubbelklick = hela); utsnittet gäller också decay och loop. MIXER: åtta remsor med nivå, pan, mute/solo och mätare.
2026-12-27 · 0.6.0 · Synthgrupper: SOUND = BRIS gör gruppens pads till toner (ROOT + pad) med BLONDA BRIS från blonda-motor, fabriksljud i en lista, GATE styr tonlängden i stegen, live-toner hålls tills paden släpps; pinnad kopia i External/blonda-motor. 140 motortester.
2026-12-27 · 0.7.0 · MASTER-kedjan på mastern: TONE (EQ), GLUE (kompressor) och WIDTH från BLONDA MASTER med samma rattar, efter fx-racket och före limitern. Chop: 16/8 lika delar eller efter transienter. 147 motortester.
2026-12-27 · 0.7.1 · Självtestet mäter MASTER-kedjan medan mönstret spelar (CI).
2026-12-27 · 0.8.0 · Tonhöjd per steg: cmd/ctrl-drag upp/ner på ett steg ger −24..+24 halvtoner (visas i cellen), sparas som fjärde fältet i steget; inspelade KEYS-slag får sin ton. 153 motortester.
2026-12-27 · 0.9.0 · Smal skärm (hopfälld iPhone Duo): rutnätet visar en takt i taget med BAR-val som följer spelhuvudet; trängre rader, inget spill bakom flikarna.
2026-12-27 · 0.10.0 · Fler synthar ur blonda-motor på grupperna: ONE, ORGEL, STAV, KÖR och SLÖJA bredvid BRIS (samma röstfördelning, fabriksljud per motor). 174 motortester.
2026-12-27 · 0.10.1 · Rutnätets drag följer pekar-id i stället för pointer capture (självtestet i WebKit).
2026-12-28 · 0.10.2 · Hopfälld iPhone Duo: pads/rutnät delar höjden med fr-enheter (WebKit räknade % fel så rutnätet hamnade bakom flikarna), versionen trycks inte ihop i huvudet, självtestet räknar bara den visade takten.
2026-12-29 · 0.11.0 · STEP-raden i panelen: tryck på ett steg och ställ VEL, NUDGE, NOTE, CHANCE och ROLL med rattar (fungerar med fingret på iPad/Duo). Nytt i motorn: chans per steg (0–100 %, nytt frö per play, renderingen deterministisk) och roll (1–4 slag jämnt i steget, sampelexakt). Stegfält 5–6 i projektfilen. 186 motortester.
2026-12-29 · 0.11.1 · Autospar: osparade ändringar skrivs till appens egen mapp 1,5 s efter varje ändring och återställs vid nästa start (iOS stänger appar i bakgrunden); tas bort vid Save/New.
2026-12-29 · 0.11.2 · Genvägar överallt (även iPad med tangentbord): cmd-S/shift-S/O/N, pil höger/vänster = mönster, pil upp/ner = grupp, Enter = REC, Delete = ta bort valt steg, Esc = tysta allt.
2026-12-29 · 0.11.3 · Självtestet för STEP-raden visar rätt takt på smal skärm (iPhone).
2026-12-29 · 0.12.0 · Nytt stegrutnät: linjal med taktslag (1.1, 1.2 …), steg som block i stället för prickar — höjd = anslag, förskjutning = nudge, delat = roll, snedstreckat = chans; ton uppe till vänster (+7), chans/roll som liten etikett. Låga rader (Duo hopfälld) visar bara blocken.
2026-12-29 · 0.12.1 · Mac: allt något mindre (46 px huvud, 34 px rader, 22 px knappar, mindre rattar); padsen fasta 120 × 96 px och stegrutnätet 23 px rader som Maschine, med raknummer och ljudnamn till vänster och tydliga block.
2026-12-29 · 0.12.2 · Padsen skalar med fönstret (max 120 × 96 px) så rutnätet alltid får plats; självtestet i mindre fönster.
2026-12-29 · 0.12.3 · Stegrutnätet visar varje 1/16 med linjer (fjärdedelar starkare, takter starkast). Bara PLAY blir gul vid uppspelning; REC är röd och blinkar, SAMPLE röd med puls – så syns inspelning även när det spelar.
2026-12-29 · 0.13.0 · Bibliotek som SOUNDS: klick = lyssna (förlyssning utanför motorn), dubbelklick, Enter eller "→ PAD" = till vald pad, pil upp/ner bläddrar och lyssnar. Vågformen zoomas med hjul/trackpad eller nyp med två fingrar, panoreras med drag, FIT visar allt. Håll på ett tänt steg och dra upp/ner = anslag. Anslagsfält under rutnätet (velocity-lane). ARRANGE under pads/rutnät: scenmatris (grupper × scener, mönster per cell) och låtens delar som block med dragbar längd; sidan följer låten när den spelar (mätare 16–17 = del och scen).
2026-12-30 · 0.14.0 · Piano roll (VIEW ROLL): vald pads toner över tid, ±12 halvtoner (synthgrupper visar notnamn från ROOT), klick = ny ton, dra = ton, höger kant = längd, dubbeltryck = ta bort. Notlängd per steg i motorn (synth = gate-tid, HOLD/LOOP-sampel släpps efter längden; stegfält 7) och LENGTH-ratt i STEP-raden. 192 motortester.
2026-12-30 · 0.15.0 · Sample-editor i pad-panelen (EDIT): TRUNCATE, NORM, REVERSE, FADE IN, FADE OUT, SILENCE på utsnittet start–end. Varje knapp gör ett nytt eget ljud (32-bitars WAV i SEQ.4-mappen) och lägger det på paden; SOUNDS-biblioteket rörs aldrig.
2026-12-30 · 0.16.0 · Modulation per steg (som Maschines step modulation): fältet under rutnätet väljer VELOCITY eller LEVEL/PAN/TUNE/TONE/DECAY/ATTACK/START/END; drag sätter värden på tända steg, värdet gäller slaget på det steget. Upp till tre fält per pad och mönster, sparas i mönstret ("mod"), CLEAR tar bort. 200 motortester.
2026-12-30 · 0.16.1 · Självtestet följer det nya biblioteksbeteendet (klick = lyssna, pilknappen = till pad).
2026-12-30 · 0.16.2 · Självtestet för sample-editorn körs på pad 2 och jämför baklänges mot rättvänt.
2026-12-30 · 0.16.3 · Självtestet kontrollerar att motorns pads speglar sidans (oberoende av testordningen).
2026-12-30 · 0.16.4 · Självtestet hoppar över fältet under rutnätet i kompakt läge (iPhone), där det inte visas.
2026-12-30 · 0.17.0 · cmd-Q avslutar (sidan skickar app.quit, ljudet stoppas inte synkront vid avslut). FULL: sequencern över hela mittytan. Nedre ytan har flikar ARRANGE / MIXER (mixern i stort format). Piano rollen har piano vid sidan, spelhuvud och lysande not/tangent när den spelar. Ingen sidzoom på iPad (nyp bara i vågformen). Panelen rullar inte i sidled.
2026-12-30 · 0.17.1 · Självtestet för pianot räknar rader oavsett sampel/synth.
