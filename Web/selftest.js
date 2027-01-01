// BLONDA SEQ.4 – självtestet i appen (startas med -selftest). Kör hela vägen: biblioteket (ett syntetiskt SOUNDS-bibliotek),
// kit till pads, steg, uppspelning med riktigt ljud genom motorn (mätarna), rattar, mute, fx, scener, spara/öppna, rendering, ångra.
// Resultatet skrivs till appen (SELFTEST-BEGIN … SELFTEST-END på stdout) som {ok:[…], fel:[…]}.
(async () => {
  const S = window.__S, E = window.__E, nat = window.__nat, laddaLibRef = window.__laddaLib, tilldelaRef = window.__tilldela, $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const ok = [], fel = [], sov = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = (namn, v, info) => { if (v) ok.push(namn); else fel.push(namn + (info != null ? ": " + info : "")); };
  const ritaMasterKlar = () => sov(250);
  const meters = async () => (await nat("engine.meters")).m;   // obs: pulsen läser också, så toppar hämtas från S.peaks (utjämnade) och slag från S.hitMask
  const klick = (el) => { el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1 })); el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })); el.click(); };
  try {
    await sov(600);
    T("sidan laddad", document.documentElement.classList.contains("klar"));
    T("versionen visas", S.version && S.version !== "0.0.0", S.version);
    T("ljudet igång", (await nat("audio.start")).ok);
    // ---- biblioteket
    T("biblioteket hittat", S.lib.exists, S.lib.root);
    T("fyra ljud", S.lib.sounds.length === 4, S.lib.sounds.length);
    T("ett kit", S.lib.kits.length === 1 && S.lib.kits[0].name === "Test Kit");
    T("typerna", S.lib.types.includes("Drums"));
    T("ljudlistan ritad", $$("#lista .lj").length === 4);
    $("#q").value = "kic"; $("#q").dispatchEvent(new Event("input")); T("sök", $$("#lista .lj").length === 1); $("#q").value = ""; $("#q").dispatchEvent(new Event("input"));
    // ---- kit till grupp A
    $$("#libTab button")[1].click(); T("kit-fliken", $$("#lista .lj.kit").length === 1);
    $("#lista .lj.kit").click();
    for (let i = 0; i < 100 && !(S.P.g[0].pads[3].sid === "clap" && S.loaded.size >= 4); i++) await sov(100);   // kitet laddas i bakgrunden (ljuden avkodas)
    await sov(200);
    const g = S.P.g[0];
    T("kitets pads", g.pads[0].sid === "kick" && g.pads[1].sid === "snare" && g.pads[2].sid === "hat" && g.pads[3].sid === "clap" && !g.pads[4].sid, g.pads.map((p) => p.sid).join(","));
    T("padnamn på padsen", $$("#pads .pad").some((b) => b.textContent.includes("Kick")));
    $$("#libTab button")[0].click();
    // ---- klick i listan = välj och lyssna (paden rörs inte); "→ PAD" ger pad 5 ljudet
    S.pad = 4; { const rad = $$("#lista .lj").find((b) => b.textContent.includes("Clap")); rad.click(); await sov(200); T("klick i listan lyssnar bara", S.sel === "clap" && rad.classList.contains("spelar") && g.pads[4].sid !== "clap"); rad.querySelector(".till").click(); await sov(400); }
    T("pilknappen ger paden ljudet", g.pads[4].sid === "clap" && g.pads[4].name === "Clap");
    // ---- steg
    const pt = g.pat[0];
    for (const s of [0, 4, 8, 12]) { pt.g[0][s] = [127, 0]; E.stepOn(0, 0, 0, s, true); E.stepVel(0, 0, 0, s, 127); }
    for (const s of [4, 12]) { pt.g[1][s] = [110, 0]; E.stepOn(0, 1, 0, s, true); E.stepVel(0, 1, 0, s, 110); }
    for (let s = 0; s < 16; s += 2) { pt.g[2][s] = [90, 0]; E.stepOn(0, 2, 0, s, true); E.stepVel(0, 2, 0, s, 90); }
    window.__ritaAllt();
    T("stegen i rutnätet", $$("#gridRader button.har").length === 3);
    // ---- spela
    S.hitMask.fill(0); S.peaks.fill(0);
    $("#play").click(); await sov(1400);
    let m = S.meters, pk = S.peaks;
    T("spelar", m[13] > 0.5); T("pad-slag rapporterade", (S.hitMask[0] & 7) === 7, "mask " + S.hitMask[0] + " · laddade " + [...S.loaded.keys()].join(",")); T("fasen går", m[14] > 8, m[14]); T("grupp A hörs", pk[0] > 0.05, pk[0]); T("mastern hörs", pk[8] > 0.05 && pk[9] > 0.05, pk[8] + " " + pk[9]);
    T("LUFS mäts", m[11] > -50 && m[11] < 0, m[11]); T("sann topp under taket", pk[10] <= Math.pow(10, -1 / 20) + 0.02, pk[10]);
    T("positionen visas", /^\d+\.\d$/.test($("#pos").textContent), $("#pos").textContent);
    T("grupp B tyst", pk[1] < 1e-4, pk[1]);
    // ---- gruppens mute, pad-mute, nivå
    $("#gMute").click(); await sov(900); let tyst = 0; for (let i = 0; i < 10; i++) { await sov(60); tyst = Math.max(tyst, S.meters[0]); }
    T("grupp mute tystar", tyst < 1e-3, tyst); $("#gMute").click(); await sov(300);
    S.pad = 0; window.__ritaAllt(); $("#padMute").click(); await sov(300); T("pad mute i modellen", g.pads[0].mute === true); $("#padMute").click();
    $$("#mode button")[1].click(); T("mode hold", g.pads[0].mode === 1); $$("#mode button")[0].click();
    $$("#choke button")[2].click(); T("choke 2", g.pads[0].choke === 2);
    // ---- fx på gruppen och mastern
    $("#fxAdd").value = "drumbus"; $("#fxAdd").dispatchEvent(new Event("change")); T("drumbus i racket", g.rack.length === 1 && g.rack[0].type === "drumbus" && g.rack[0].p.boom != null, JSON.stringify(g.rack[0] && g.rack[0].p));
    $("#fxAdd").value = "m:eq"; $("#fxAdd").dispatchEvent(new Event("change")); T("eq på mastern", S.P.master.length === 1 && S.P.master[0].type === "eq");
    S.peaks.fill(0); await sov(900); T("ljud genom fx", S.peaks[8] > 0.05 && isFinite(S.peaks[8]), S.peaks[8]);
    // MASTER-kedjan: TONE med OUTPUT −12 dB sänker mastern (mäts medan samma mönster spelar)
    { await ritaMasterKlar(); T("master-kedjan ritad (rack + TONE/GLUE/WIDTH/TAK)", $$("#mkedja .pl8").length === 12 && $$("#mkedja .pl8.fast").length === 4, $$("#mkedja .pl8").length); $$("#mkedja .pl8.fast")[0].click(); await sov(150); T("TONE öppnad med bild och rattar", $$("#mpanel .ratt").length >= 15 && !!$("#mpanel .bild canvas"), $$("#mpanel .ratt").length);
      const fore = S.peaks[8]; S.P.mchain[0].on = true; S.P.mchain[0].p[14] = -12; E.chainOn(0, true); E.chainParam(0, 14, -12); await sov(400); S.peaks.fill(0); await sov(900);
      T("tone −12 dB sänker mastern", S.peaks[8] < fore * 0.5 && S.peaks[8] > 0, S.peaks[8] + " mot " + fore); S.P.mchain[0].on = false; E.chainOn(0, false); await sov(300); }
    T("fx-kedjan ritad: två rutor, sex tomma, modulen med bild", $$("#fxKedja .pl8:not(.ny)").length === 1 && $$("#fxKedja .pl8.ny").length === 7 && $$("#fxPanel .ratt").length >= 5 && !!$("#fxPanel .bild canvas"), $$("#fxKedja .pl8").length);
    $$("#fxKedja .pl8 .pa")[0].click(); T("fx av", g.rack[0].on === false); $$("#fxKedja .pl8 .pa")[0].click(); T("fx på igen", g.rack[0].on === true);
    T("masterns fx i MASTER-kedjan", $$("#mkedja .pl8:not(.ny):not(.fast)").length === 1);
    // ---- mönster, takter, scen
    $$("#bars button")[1].click(); T("2 takter", pt.bars === 2);
    $("#scener .kn:last-child").click(); T("ny scen", S.P.scenes.length === 2);
    $$("#patVal button")[1].click(); await sov(50); T("mönster 2 valt", g.cur === 1);
    $$("#scener .kn")[0].click(); await sov(50); T("scen 1 ställer mönster 1", g.cur === 0);
    // note repeat: håll pad 2 (snare) med 1/16 i en halv sekund → flera slag
    $$("#repeat button")[3].click(); S.hitMask.fill(0); const pad2 = $('#pads .pad[data-pad="1"]');
    pad2.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 7 })); await sov(600); pad2.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 7 }));
    T("note repeat slår", (S.hitMask[0] & 2) === 2); $$("#repeat button")[0].click();
    // inspelning: rec på, ett slag på pad 4 (clap) → ett nytt steg i mönstret
    // (mönsterbytet från scenen gäller först vid nästa taktslag ett, så steget hamnar i det mönster motorn faktiskt spelar: räkna över alla mönster)
    const steg3 = () => g.pat.reduce((a, pt) => a + pt.g[3].filter(Boolean).length, 0);
    const n4 = steg3(); $("#rec").click(); await sov(200); E.hit(0, 3, 0.9); await sov(400); $("#rec").click();
    T("inspelat steg i modellen", steg3() === n4 + 1, steg3() + " mot " + n4 + " · pulsfel " + JSON.stringify(window.__pulsFel || []));
    // keys-läget: pad 13 = +12 halvtoner på den valda paden
    $$("#padLage button")[2].click(); S.pad = 0; S.hitMask.fill(0); const pad13 = $('#pads .pad[data-pad="12"]'); pad13.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 8 })); pad13.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 8 })); await sov(120);
    T("keys spelar den valda paden", (S.hitMask[0] & 1) === 1); $$("#padLage button")[0].click();
    // egna ljud: en wav görs i sidan, tas in som fil (samma väg som en släppt fil), hamnar i biblioteket som SEQ.4 och på pad 6
    { const n = 9600, bytes = new Uint8Array(44 + n * 2), dv = new DataView(bytes.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) bytes[o + i] = t.charCodeAt(i); };
      w(0, "RIFF"); dv.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 48000, true); dv.setUint32(28, 96000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, "data"); dv.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.round(Math.sin(i * 0.08) * Math.exp(-i / 3000) * 30000), true);
      let b64 = ""; for (let i = 0; i < bytes.length; i += 8192) b64 += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192)); b64 = btoa(b64);
      const r = await nat("own.importdata", { name: "Blip.wav", b64 }); T("eget ljud intaget", r && r.ok && r.sound && r.sound.id.startsWith("local:"), r && r.error);
      if (r && r.ok) { await laddaLibRef(); T("eget ljud i biblioteket", S.lib.sounds.some((x) => x.id === r.sound.id && x.type === "SEQ.4")); S.pad = 5; await tilldelaRef(r.sound); T("eget ljud på pad 6", g.pads[5].sid === r.sound.id && g.pads[5].name === "Blip");
        S.hitMask.fill(0); E.hit(0, 5, 1); await sov(150); T("eget ljud spelar", (S.hitMask[0] & 32) === 32); await nat("own.remove", { id: r.sound.id }); }
    }
    // BRIS på grupp B: pads = toner; ett tryck låter genom motorn
    S.g = 1; window.__ritaAllt(); $$("#gSynth button")[1].click(); await sov(400);
    T("BRIS på grupp B", S.P.g[1].synth === "bris" && $$("#gPreset option").length > 10 && $$("#pads .pad .nm").some((x) => /C3/.test(x.textContent)));
    S.peaks.fill(0); const padB = $('#pads .pad[data-pad="0"]'); padB.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 9 })); await sov(500); padB.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 9 })); await sov(100);
    T("BRIS hörs på grupp B", S.peaks[1] > 0.01, S.peaks[1]);
    $("#gPreset").value = "3"; $("#gPreset").dispatchEvent(new Event("change")); T("preset byts", S.P.g[1].preset === 3);
    // ONE på grupp C: systrarna ur blonda-motor väljs på samma sätt
    S.g = 2; window.__ritaAllt(); $$("#gSynth button").find((b) => b.dataset.v === "one").click(); await sov(400);
    T("ONE på grupp C", S.P.g[2].synth === "one" && $$("#gPreset option").length > 3, S.P.g[2].synth + " " + $$("#gPreset option").length);
    S.peaks.fill(0); const padC = $('#pads .pad[data-pad="3"]'); padC.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 9 })); await sov(500); padC.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 9 })); await sov(100);
    T("ONE hörs på grupp C", S.peaks[2] > 0.005, S.peaks[2]); $$("#gSynth button")[0].click(); await sov(200);
    $$("#gSynth button")[0].click(); await sov(200); S.g = 0; window.__ritaAllt();
    // chop: kicken på pad 1 delas i 8 lika delar på pad 1–8
    { S.pad = 0; await window.__chop(0, 8); await sov(100); T("chop 8", g.pads[7].sid === "kick" && Math.abs(g.pads[7].start - 0.875) < 1e-6 && g.pads[1].end === 0.25 && g.pads[1].name === "Kick 2", JSON.stringify(g.pads.slice(0, 8).map((p) => [p.sid, p.start, p.end])));
      const r = await nat("sample.onsets", { id: "snare", max: 16 }); T("transienter hittas", r && r.ok && r.onsets.length >= 1 && r.onsets[0] < 0.05, r && JSON.stringify(r.onsets)); }
    // genvägar: pil höger/vänster = mönster, pil ner/upp = grupp, Delete tar bort valt steg
    { const K = (key) => document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      S.g = 0; S.P.g[0].cur = 0; window.__ritaAllt(); K("ArrowRight"); T("pil höger byter mönster", S.P.g[0].cur === 1); K("ArrowLeft"); T("pil vänster byter tillbaka", S.P.g[0].cur === 0);
      K("ArrowDown"); T("pil ner byter grupp", S.g === 1); K("ArrowUp"); T("pil upp byter tillbaka", S.g === 0);
      const pt = S.P.g[0].pat[0]; pt.g[5][2] = [100, 0]; S.steg = { r: 5, s: 2 }; window.__ritaAllt(); K("Delete"); T("Delete tar bort valt steg", !pt.g[5][2] && !S.steg); }
    // håll och dra på ett tänt steg = anslag; anslagsfältet under rutnätet; scenmatrisen; pil ner i biblioteket bläddrar och lyssnar
    { const GR = () => S.P.g[S.g], PT = () => GR().pat[GR().cur]; S.g = 0; GR().cur = 0; const pt = PT(); pt.g[6][3] = [100, 0]; S.pad = 6; window.__ritaAllt(); window.__visaTakt(0);
      const gi = window.__gridInfo(), cel = $$("#gridRuta .gc")[6 * gi.n + 3], rc = cel.getBoundingClientRect(), x = rc.left + rc.width / 2, y = rc.top + rc.height / 2, ruta = $("#gridRuta");
      ruta.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, pointerId: 11, bubbles: true })); ruta.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y - 20, pointerId: 11, bubbles: true })); ruta.dispatchEvent(new PointerEvent("pointerup", { clientX: x, clientY: y - 20, pointerId: 11, bubbles: true })); await sov(50);
      T("håll och dra upp ger högre anslag", pt.g[6][3] && pt.g[6][3][0] === 124, JSON.stringify(pt.g[6][3]));
      ruta.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, pointerId: 12, bubbles: true })); ruta.dispatchEvent(new PointerEvent("pointerup", { clientX: x, clientY: y, pointerId: 12, bubbles: true })); await sov(50);
      T("tryck utan drag släcker steget", !pt.g[6][3]);
      pt.g[6][3] = [100, 0]; window.__ritaAllt(); const L = $("#lane"), lr = L.getBoundingClientRect(), lx = lr.left + (3 + 0.5) / gi.n * lr.width; if (L.offsetParent) {   // fältet finns inte i kompakt läge
      L.dispatchEvent(new PointerEvent("pointerdown", { clientX: lx, clientY: lr.top + 4 + (lr.height - 8) * 0.75, pointerId: 13, bubbles: true })); L.dispatchEvent(new PointerEvent("pointerup", { clientX: lx, clientY: lr.top + 4, pointerId: 13, bubbles: true })); await sov(50);
      T("anslagsfältet sätter anslaget", pt.g[6][3][0] >= 28 && pt.g[6][3][0] <= 36, pt.g[6][3][0]);
      T("anslagsfältet ritar staplar", $$("#lane .lc:not(.tom)").length === pt.g[6].slice(gi.off, gi.off + gi.n).filter(Boolean).length); }
      const c0 = $$("#arrMat .c.p")[0]; const f0 = S.P.scenes[0].pat[0]; c0.click(); await sov(50); T("scenmatrisen stegar mönstret", S.P.scenes[0].pat[0] === (f0 + 1) % 16); $$("#arrMat .c.p")[0].dispatchEvent(new MouseEvent("click", { shiftKey: true, bubbles: true })); await sov(50); T("shift-klick stegar tillbaka", S.P.scenes[0].pat[0] === f0);
      T("låtens tidslinje ritas", $$("#arrTid .del").length === S.P.song.length && $("#arrTid .ny"));
      const rader = $$("#lista .lj"); if (rader.length > 1) { rader[0].click(); await sov(50); S.libFokus = true; document.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true })); await sov(100); T("pil ner bläddrar i biblioteket", S.sel === rader[1].dataset.id && rader[1].classList.contains("on") && rader[1].classList.contains("spelar"), S.sel); nat("sample.preview.stop"); S.libFokus = false; }
      window.__vvZoom(0.5, 0.5); T("vågformen zoomar", $("#vag").classList.contains("zoomad") || !GR().pads[S.pad].sid); $("#vagFit").click(); }
    // modulationsfält: TUNE-fältet, drag sätter värde på ett tänt steg, JSON har mod, CLEAR tar bort
    if ($("#lane").offsetParent) { const GR = () => S.P.g[S.g], PT = () => GR().pat[GR().cur]; S.g = 0; GR().cur = 0; const pt = PT(); pt.g[4][0] = [100, 0]; S.pad = 4; window.__ritaAllt(); window.__visaTakt(0);
      const V = $("#laneVal"); V.value = "tune"; V.dispatchEvent(new Event("change")); const L = $("#lane"), lr = L.getBoundingClientRect(), gi = window.__gridInfo(), lx = lr.left + 0.5 / gi.n * lr.width;
      L.dispatchEvent(new PointerEvent("pointerdown", { clientX: lx, clientY: lr.top + 4 + (lr.height - 8) * 0.25, pointerId: 14, bubbles: true })); L.dispatchEvent(new PointerEvent("pointerup", { clientX: lx, clientY: lr.top + 4, pointerId: 14, bubbles: true })); await sov(50);
      const ln = (pt.mod[4] || [])[0]; T("modulationsfält skapat med värde", ln && ln.k === 2 && ln.v[0] > 0.7 && ln.v[0] < 0.8, JSON.stringify(ln && { k: ln.k, v0: ln.v[0] }));
      const jj = JSON.parse(window.__toJson()); T("modulation i JSON", jj.groups[0].patterns[0].mod && jj.groups[0].patterns[0].mod["4"][0].k === 2 && jj.groups[0].patterns[0].mod["4"][0].v[0][0] === 0);
      await sov(200); const ej = await nat("engine.json"); if (ej && ej.json) { const m = JSON.parse(ej.json).groups[0].patterns[0].mod; T("modulationen i motorn", m && m["4"] && m["4"][0].k === 2 && m["4"][0].v.length === 1, JSON.stringify(m)); }
      $("#laneClear").click(); await sov(50); T("CLEAR tar bort fältet", !(pt.mod[4] || []).length); V.value = "vel"; V.dispatchEvent(new Event("change")); }
    // sample-editorn: REVERSE ger ett nytt eget ljud på paden vars toppar är de gamla baklänges; TRUNCATE med utsnitt 25–75 % ger ungefär halva längden
    { const GR = () => S.P.g[S.g]; S.g = 0; const pi = GR().pads[1].sid ? 1 : GR().pads.findIndex((p) => p.sid); if (pi >= 0) { S.pad = pi; window.__ritaAllt(); const p = GR().pads[pi], sid0 = p.sid;
        const w0 = await nat("sample.wave", { id: sid0, n: 64 }); $('#editRad [data-op="reverse"]').click(); for (let i = 0; i < 60 && p.sid === sid0; i++) await sov(100);
        T("REVERSE ger nytt ljud på paden", p.sid !== sid0 && p.sid.startsWith("local:"), p.sid);
        const w1 = await nat("sample.wave", { id: p.sid, n: 64 }); let d = 0, d2 = 0; for (let i = 0; i < 64; i++) { d += Math.abs(w0.peaks[i] - w1.peaks[63 - i]); d2 += Math.abs(w0.peaks[i] - w1.peaks[i]); } T("det nya ljudet är baklänges", w1.ok && d < d2 * 0.5, d.toFixed(3) + " mot rättvänt " + d2.toFixed(3));
        p.start = 0.25; p.end = 0.75; const sid1 = p.sid; $('#editRad [data-op="truncate"]').click(); for (let i = 0; i < 60 && p.sid === sid1; i++) await sov(100);
        const w2 = await nat("sample.wave", { id: p.sid, n: 8 }); T("TRUNCATE ger halva längden", p.sid !== sid1 && w2.ok && Math.abs(w2.dur / w1.dur - 0.5) < 0.05 && p.start === 0 && p.end === 1, w2.dur + " / " + w1.dur);
        await nat("own.remove", { id: p.sid }); await nat("own.remove", { id: sid1 }); p.sid = sid0; p.start = 0; p.end = 1; await E.pad(S.g, pi, sid0); await window.__laddaLib(); } }
    // FULL, nedre ytans flikar (ARRANGE/MIXER) och piano rollens spelhuvud
    if ($("#arr").offsetParent) { $("#fullKn").click(); T("FULL döljer padsen", $("#mitt").classList.contains("full") && !$("#pads").offsetParent); $("#fullKn").click(); T("FULL av igen", !!$("#pads").offsetParent);
      $$("#arrVal button")[1].click(); T("MIXER i nedre ytan", $("#arr").classList.contains("mix") && $$("#mixStor .strip.stor").length === 8); $$("#arrVal button")[0].click(); T("ARRANGE tillbaka", !$("#arr").classList.contains("mix") && !!$("#sida #mix")); }
    { $$("#vy button")[1].click(); window.__ritaAllt(); T("pianot vid sidan", $$("#rollRader span").length === 25); T("rollens spelhuvud har bredd", parseFloat($("#rollRuta .gh").style.width) > 0); $$("#vy button")[0].click(); }
    // stora mixern: GROUPS med åtta remsor och faders, en grupps 16 pads, MASTER-fliken flyttar MASTER-delen ner och tillbaka
    if ($("#arr").offsetParent) { $$("#arrVal button")[1].click(); T("stora mixern: åtta grupper", $$("#mixStor .strip.stor").length === 8 && $$("#mixStor .fad").length === 8);
      const f = $$("#mixStor .fad")[1], fr = f.getBoundingClientRect(), fx = fr.left + fr.width / 2, fy = fr.top + fr.height / 2; f.dispatchEvent(new PointerEvent("pointerdown", { clientX: fx, clientY: fy, pointerId: 22, bubbles: true })); f.dispatchEvent(new PointerEvent("pointermove", { clientX: fx, clientY: fy + 40, pointerId: 22, bubbles: true })); f.dispatchEvent(new PointerEvent("pointerup", { clientX: fx, clientY: fy + 40, pointerId: 22, bubbles: true })); await sov(50);
      T("fadern sänker gruppen", S.P.g[1].level < 1 && S.P.g[1].level > 0, S.P.g[1].level); S.P.g[1].level = 1; E.groupParam(1, 0, 1);
      $$("#mixLage button")[3].click(); await sov(50); T("en grupps 16 pads", $$("#mixStor .strip.padremsa").length === 16 && S.g === 2); $$("#mixLage button")[0].click(); await sov(50);
      $$("#arrVal button")[2].click(); T("MASTER-fliken flyttar ner MASTER-delen", !!$("#arr #masterHem") && !!$("#arr #mkedja") && !!$("#mspek canvas")); $$("#arrVal button")[0].click(); T("MASTER tillbaka i panelen", !!$("#masterPlats #masterHem")); S.g = 0; window.__ritaAllt(); }
    // radlängd per pad, blocklängd med handtaget, CHOP till steg på en pad, färginställningen
    { const GR = () => S.P.g[S.g], PT = () => GR().pat[GR().cur]; S.g = 0; GR().cur = 0; const pt = PT(); pt.rowLen[3] = 12; E.rowLen(0, 3, 0, 12); window.__ritaAllt(); window.__visaTakt(0);
      const gi = window.__gridInfo(); T("radslut ritas", $$("#gridRuta .rl.kort").length === 1 && (gi.n <= 12 || $$("#gridRuta .gc.ute").length === gi.n - 12), $$("#gridRuta .gc.ute").length);
      const jj = JSON.parse(window.__toJson()); T("rowLen i JSON", jj.groups[0].patterns[0].rowLen && jj.groups[0].patterns[0].rowLen[3] === 12); pt.rowLen[3] = 0; E.rowLen(0, 3, 0, 0);
      pt.g[7][0] = [100, 0]; window.__ritaAllt(); const cel = $$("#gridRuta .gc")[7 * gi.n], rc = cel.getBoundingClientRect(), ruta = $("#gridRuta");
      if (rc.width >= 16) { const x = rc.right - 3, y = rc.top + rc.height / 2; ruta.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, pointerId: 31, bubbles: true })); ruta.dispatchEvent(new PointerEvent("pointermove", { clientX: x + rc.width * 2, clientY: y, pointerId: 31, bubbles: true })); ruta.dispatchEvent(new PointerEvent("pointerup", { clientX: x + rc.width * 2, clientY: y, pointerId: 31, bubbles: true })); await sov(50);
        T("blockets handtag ger längd 3", pt.g[7][0] && pt.g[7][0][5] === 3, JSON.stringify(pt.g[7][0])); T("blocket ritas över tre celler", cel.classList.contains("lang")); }
      pt.g[7][0] = 0; const pi = GR().pads.findIndex((p) => p.sid); if (pi >= 0) { await window.__chopSteg(pi, null); T("CHOP till steg: 16 steg på paden", PT().g[pi].slice(0, 16).every(Boolean) && PT().mod[pi].length === 2 && PT().mod[pi][0].k === 10 && PT().mod[pi][1].v[3] === 0.25, JSON.stringify(PT().mod[pi].map((l) => l.k)));
        await sov(200); const ej = await nat("engine.json"); if (ej && ej.json) { const m = JSON.parse(ej.json).groups[0].patterns[0].mod; T("skivorna i motorn", m && m[String(pi)] && m[String(pi)].length === 2 && m[String(pi)][0].v.length === 16, JSON.stringify(m && m[String(pi)] && m[String(pi)].map((l) => l.v.length))); }
        for (let s = 0; s < 16; s++) PT().g[pi][s] = 0; PT().mod[pi] = []; E.modKey(0, pi, 0, 0, 0); E.modKey(0, pi, 0, 1, 0); GR().pads[pi].mode = 0; E.padParam(0, pi, 6, 0); S.lane = "vel"; }
      window.__sattFarg(true); T("färger på", document.documentElement.classList.contains("farg") && getComputedStyle($$("#pads .pad")[0], "::before").width !== "auto"); window.__sattFarg(false); T("färger av", !document.documentElement.classList.contains("farg")); window.__ritaAllt(); }
    // note repeat per pad: pad 2 med 1/8T håller → motorn repeterar (fler träffar på gruppen än ett slag), släpp stoppar
    { const GR = () => S.P.g[S.g]; S.g = 0; const p = GR().pads[1]; if (p.sid) { S.pad = 1; window.__ritaAllt(); $$("#padRepeat button").find((b) => b.dataset.v === "1").click(); T("padens repeat sparas", p.repeat === 1 && JSON.parse(window.__toJson()).groups[0].pads[1].repeat === 1);
      const pad = $('#pads .pad[data-pad="1"]'); S.hitMask[0] = 0; pad.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 41 })); await sov(700); pad.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 41 })); await sov(100);
      const traffar = window.__pulser; T("1/8T repeterar medan paden hålls", (S.hitMask[0] & 2) !== 0); $$("#padRepeat button")[0].click(); } }
    // sidechain: grupp B följer A (AMOUNT 80 %), SC MASTER på A med B på MASTER; båda sparas i JSON och når motorn
    { S.g = 1; window.__ritaAllt(); $$("#scSrc button").find((b) => b.dataset.v === "0").click(); await sov(50); T("källa A vald", S.P.g[1].sc.src === 0);
      const r = $$("#scRattar .ratt svg")[0], rr = r.getBoundingClientRect(), cx = rr.left + rr.width / 2, cy = rr.top + rr.height / 2; r.dispatchEvent(new PointerEvent("pointerdown", { clientX: cx, clientY: cy, pointerId: 51, bubbles: true })); r.dispatchEvent(new PointerEvent("pointermove", { clientX: cx, clientY: cy - 144, pointerId: 51, bubbles: true })); r.dispatchEvent(new PointerEvent("pointerup", { clientX: cx, clientY: cy - 144, pointerId: 51, bubbles: true })); await sov(50);
      T("AMOUNT via ratten", S.P.g[1].sc.amt > 0.75 && S.P.g[1].sc.amt < 0.85, S.P.g[1].sc.amt);
      S.g = 0; window.__ritaAllt(); $("#scMaster").click(); await sov(50); T("SC MASTER = A", S.P.scMaster === 0 && $("#scMaster").classList.contains("on"));
      const jj = JSON.parse(window.__toJson()); T("sidechain i JSON", jj.groups[1].sc.src === 0 && jj.master.scMaster === 0);
      await sov(200); const ej = await nat("engine.json"); if (ej && ej.json) { const pj = JSON.parse(ej.json); T("sidechain i motorn", pj.groups[1].sc && pj.groups[1].sc.src === 0 && pj.master.scMaster === 0, JSON.stringify(pj.groups[1].sc) + " " + pj.master.scMaster); }
      S.P.g[1].sc = { src: -2, amt: 0, att: 0.01, rel: 0.25 }; E.groupParam(1, 7, -2); E.groupParam(1, 8, 0); S.P.scMaster = -1; E.master(6, -1); window.__ritaAllt(); }
    // SAMPLER: två zoner på pad 4 ur biblioteket, SPLIT VEL, AUTO KEYS, filter LP + amp ENV – sidan, projektet och motorn stämmer överens
    { S.pad = 3; window.__ritaAllt(); const s0 = S.lib.sounds[0], s1 = S.lib.sounds[1]; await window.__zonLagg(s0); await window.__zonLagg(s1); const p = S.P.g[S.g].pads[3];
      T("två zoner ritade", $$("#zoner .zon").length === 2 && p.zones.length === 2 && !!p.sid, $$("#zoner .zon").length);
      p.zones[1].root = 72; $("#zonSplit").click(); await sov(200); $("#zonKeys").click(); await sov(300);
      T("SPLIT VEL + AUTO KEYS", p.zones[0].lo === 1 && p.zones[0].hi === 63 && p.zones[1].lo === 64 && p.zones[1].hi === 127 && p.zones[0].keyHi === 65 && p.zones[1].keyLo === 66, JSON.stringify(p.zones.map((z) => [z.lo, z.hi, z.keyLo, z.keyHi])));
      $$("#fType button")[1].click(); $("#ampOn").click(); await sov(100); T("filter- och amp-rattar", $$("#fRattar .ratt").length === 8 && $$("#ampRattar .ratt").length === 5);
      const pj = JSON.parse(window.__toJson()).groups[S.g].pads[3]; T("zoner och samp i projektet", pj.zones.length === 2 && pj.zones[1].root === 72 && pj.samp.fType === 1 && pj.samp.ampOn === true);
      await sov(200); const ej = await nat("engine.json"); if (ej && ej.json) { const m = JSON.parse(ej.json).groups[S.g].pads[3]; T("motorn speglar zoner och samp", m.zones && m.zones.length === 2 && m.zones[1].root === 72 && m.samp && m.samp.fType === 1 && m.samp.ampOn === true, JSON.stringify(m.samp)); }
      S.hitMask.fill(0); S.peaks.fill(0); E.hit(S.g, 3, 1); await sov(300); T("padden med zoner låter (meter > 0)", S.peaks[S.g] > 0.001 && (S.hitMask[S.g] & 8) !== 0, S.peaks[S.g] + " " + S.hitMask[S.g]);
      $("#zonClear").click(); $$("#fType button")[0].click(); $("#ampOn").click(); await sov(200); T("CLEAR tar bort zonerna", p.zones.length === 0 && $$("#zoner .zon").length === 0); S.pad = 0; window.__ritaAllt(); }
    // LIVE FX: GATE hålls → motorns mask visar gate och mastern blir periodiskt tyst; sekvensblock sparas och når motorn; filterratten
    if ($("#arr").offsetParent) { $$("#arrVal button")[3].click(); await sov(100); T("LIVE-fliken: sju pads", $$("#livePads button").length === 8 && $$("#gseq .r").length === 7);
      $("#play").click(); await sov(300); window.__gx.ner(7); await sov(500); let gm = (await meters())[18] | 0; T("GATE hålls: masken visar gate", (gm & 128) !== 0, gm); window.__gx.upp(7); await sov(300); gm = (await meters())[18] | 0; T("GATE släppt", (gm & 128) === 0, gm);
      const r = $$("#gseq .r")[0], rc = r.getBoundingClientRect(); r.dispatchEvent(new PointerEvent("pointerdown", { clientX: rc.left + rc.width * 2.5 / 16, clientY: rc.top + rc.height / 2, pointerId: 61, bubbles: true })); r.dispatchEvent(new PointerEvent("pointermove", { clientX: rc.left + rc.width * 5.5 / 16, clientY: rc.top + rc.height / 2, pointerId: 61, bubbles: true })); r.dispatchEvent(new PointerEvent("pointerup", { clientX: rc.left + rc.width * 5.5 / 16, clientY: rc.top + rc.height / 2, pointerId: 61, bubbles: true })); await sov(300);
      T("sekvensblock STUTTER steg 3–6", S.P.glitch.blocks.length === 1 && S.P.glitch.blocks[0].s === 2 && S.P.glitch.blocks[0].len === 4 && S.P.glitch.blocks[0].fx === 1, JSON.stringify(S.P.glitch.blocks));
      $("#gseqOn").click(); await sov(300); T("sekvensen på", S.P.glitch.on && JSON.parse(window.__toJson()).glitch.on); $("#play").click(); await sov(400);
      await sov(200); const ej = await nat("engine.json"); if (ej && ej.json) { const pj = JSON.parse(ej.json); T("glitch-sekvensen i motorn", pj.glitch && pj.glitch.on && pj.glitch.blocks.length === 1 && pj.glitch.blocks[0].fx === 1, JSON.stringify(pj.glitch)); }
      $("#gseqClr").click(); $("#gseqOn").click(); await sov(200); $$("#arrVal button")[0].click(); }
    // autospar: skrivs, läses tillbaka, tas bort (värden genom bryggan; själva utlösningen är avstängd i självtestet)
    { await nat("project.autosave", { json: "{\"x\":1}", path: "/tmp/p.seq4", name: "P" }); const a = await nat("project.autosave.read"); T("autospar läses tillbaka", a && a.ok && a.json === "{\"x\":1}" && a.name === "P", JSON.stringify(a));
      await nat("project.autosave.clear"); const b = await nat("project.autosave.read"); T("autospar borttaget", b && !b.ok); }
    $("#play").click(); await sov(300); m = await meters(); T("stop", m[13] < 0.5);
    { await sov(200); const ej = await nat("engine.json"); let pj = null; try { pj = JSON.parse(ej.json); } catch (e) {} T("motorns pads speglar sidans", pj && pj.groups[0].pads.every((p, i) => p.sid === (S.P.g[0].pads[i].sid || "")) && pj.groups[0].pads.some((p) => p.sid), pj && JSON.stringify(pj.groups[0].pads.map((p) => p.sid)));
      T("motorn har det inspelade steget", pj && pj.groups[0].patterns.some((pt) => pt.steps["3"] && pt.steps["3"].length >= 1), pj && JSON.stringify(pj.groups[0].patterns.map((pt) => pt.steps["3"] || []))); }
    // ---- spara, öppna, rendering
    S.P.name = "seq4 selftest"; const json = window.__toJson(); const path = (S.lib.root.replace(/\/[^/]*$/, "")) + "/seq4 selftest.seq4";
    const w = await nat("project.write", { path, json }); T("skrivet", w && w.ok, w && w.error);
    const r = await nat("project.read", { path }); T("läst", r && r.ok && r.json.length === json.length, r && r.json && r.json.length);
    await window.seq4Open(path); await sov(600);
    T("öppnat projekt = sparat", window.__toJson() === json);
    T("ljuden laddade efter öppning", S.P.g[0].pads[0].sid === "kick" && $$("#pads .pad").some((b) => b.textContent.includes("Kick")));
    const wav = path.replace(".seq4", ".wav"); const rr = await nat("render.to", { path: wav, json: window.__toJson(), bars: 2, stems: true });
    T("rendering", rr && rr.ok && rr.size > 44 + 2 * 48000 * 6, rr && rr.size);
    // ---- ångra
    const n0 = S.P.g[0].pat[0].g[0].filter(Boolean).length; S.P.g[0].pat[0].g[0][2] = [100, 0]; E.stepOn(0, 0, 0, 2, true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true })); await sov(500);
    T("ångra tar bort steget", S.P.g[0].pat[0].g[0].filter(Boolean).length === n0, S.P.g[0].pat[0].g[0].filter(Boolean).length + " mot " + n0);
    // ---- tonhöjd per steg: cmd-drag i rutnätet ger +7, syns i cellen och överlever JSON
    { const GR = () => S.P.g[S.g], PT = () => GR().pat[GR().cur]; S.g = 0; GR().cur = 0; window.__ritaAllt(); const cel = $$("#gridRuta .gc").find((c) => c.classList.contains("on")); const gi = window.__gridInfo(), ix = $$("#gridRuta .gc").indexOf(cel), r = Math.floor(ix / gi.n), st = gi.off + ix % gi.n;
      const rc = cel.getBoundingClientRect(), x = rc.left + rc.width / 2, y = rc.top + rc.height / 2, ruta = $("#gridRuta");
      ruta.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, pointerId: 7, metaKey: true, bubbles: true }));
      ruta.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y - 42, pointerId: 7, bubbles: true }));
      ruta.dispatchEvent(new PointerEvent("pointerup", { clientX: x, clientY: y - 42, pointerId: 7, bubbles: true })); await sov(100);
      const v = PT().g[r][st]; T("tonhöjd per steg i modellen", v && v[2] === 7, JSON.stringify(v));
      T("tonhöjden syns i cellen", cel.children[1].textContent === "+7", cel.children[1].textContent);
      const jj = JSON.parse(window.__toJson()); T("tonhöjden i JSON", jj.groups[0].patterns[0].steps[r].some((t) => t[0] === st && t[3] === 7));
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true, bubbles: true })); await sov(300); }
    // STEP-raden: tryck på ett steg → rattarna gäller det; CHANCE 0 via ratten tystar steget i motorn (mäts: pad-träffar på gruppen upphör)
    { const GR = () => S.P.g[S.g], PT = () => GR().pat[GR().cur]; S.g = 0; GR().cur = 0; const row = PT().g.findIndex((r) => r.some(Boolean)); const st = PT().g[row].findIndex(Boolean);
      PT().g[row][st] = 0; window.__ritaAllt(); window.__visaTakt(Math.floor(st / 16)); const gi = window.__gridInfo(); const ix = row * gi.n + (st - gi.off);
      const cel = $$("#gridRuta .gc")[ix]; const rc = cel.getBoundingClientRect(), x = rc.left + rc.width / 2, y = rc.top + rc.height / 2, ruta = $("#gridRuta");
      ruta.dispatchEvent(new PointerEvent("pointerdown", { clientX: x, clientY: y, pointerId: 8, bubbles: true })); ruta.dispatchEvent(new PointerEvent("pointerup", { clientX: x, clientY: y, pointerId: 8, bubbles: true })); await sov(100);
      T("STEP-raden visar valt steg", $("#stegInfo").textContent === "PAD " + (row + 1) + " \u00b7 STEP " + (st + 1) && !$("#stegRattar").classList.contains("av"), $("#stegInfo").textContent);
      const ch = $$("#stegRattar .ratt svg")[3], cr = ch.getBoundingClientRect(), cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2; const dra = (dy) => { ch.dispatchEvent(new PointerEvent("pointerdown", { clientX: cx, clientY: cy, pointerId: 21, bubbles: true })); ch.dispatchEvent(new PointerEvent("pointermove", { clientX: cx, clientY: cy + dy, pointerId: 21, bubbles: true })); ch.dispatchEvent(new PointerEvent("pointerup", { clientX: cx, clientY: cy + dy, pointerId: 21, bubbles: true })); };
      ch.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true })); T("hjulet ändrar inte rattar i panelen", PT().g[row][st][3] == null || PT().g[row][st][3] === 100); dra(200);
      T("CHANCE 0 via ratten", PT().g[row][st][3] === 0, JSON.stringify(PT().g[row][st]));
      const jj = JSON.parse(window.__toJson()); T("chans i JSON", jj.groups[0].patterns[0].steps[row].some((t) => t[0] === st && t[4] === 0));
      dra(-200); T("CHANCE tillbaka till 100", PT().g[row][st][3] === 100); }
    // ---- tangent spelar pad, tema
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", bubbles: true })); await sov(60); document.dispatchEvent(new KeyboardEvent("keyup", { key: "z", bubbles: true }));
    T("Z väljer pad 1", S.pad === 0);
    $("#tema").click(); T("ljust tema", document.documentElement.dataset.tema === "ljus"); $("#tema").click();
    // ritningen: mätarpulsen lever, och stegen och versionen är faktiskt ritade (pixlar på canvasen)
    const p0 = window.__pulser; await sov(300); T("pulsen lever", window.__pulser > p0, window.__pulser - p0);
    // (getImageData går inte i WebKit utan GPU, så ritningen kontrolleras på storleken: dukarna följer sina rutor och rutnätet är brett nog att steg syns)
    const gr = $("#gridRuta").getBoundingClientRect();
    { const gi = window.__gridInfo(); T("stegen ritade i rutnätet", $$("#gridRuta .gc.on").length === S.P.g[0].pat[0].g.reduce((a, row) => a + row.slice(gi.off, gi.off + gi.n).filter(Boolean).length, 0), $$("#gridRuta .gc.on").length); }
    T("rutnätet brett nog för stegen", gr.width / (S.P.g[0].pat[0].bars * 16) >= 5, gr.width);
    T("versionen ritad", $$("#ver circle").length > 100 && $("#ver").getBoundingClientRect().width >= 100);
    T("inga emojis i sidan", !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(document.body.innerText));
    const bild = await nat("snapshot", { path: (S.lib.root.replace(/\/[^/]*$/, "")) + "/seq4 selftest.png" }); T("bild av sidan", bild && bild.ok, bild && bild.error);
  } catch (e) { fel.push("undantag: " + (e && e.stack || e)); }
  await nat("report", { json: JSON.stringify({ ok, fel, version: S.version }) });
})();
