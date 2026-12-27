// BLONDA SEQ.4 – självtestet i appen (startas med -selftest). Kör hela vägen: biblioteket (ett syntetiskt SOUNDS-bibliotek),
// kit till pads, steg, uppspelning med riktigt ljud genom motorn (mätarna), rattar, mute, fx, scener, spara/öppna, rendering, ångra.
// Resultatet skrivs till appen (SELFTEST-BEGIN … SELFTEST-END på stdout) som {ok:[…], fel:[…]}.
(async () => {
  const S = window.__S, E = window.__E, nat = window.__nat, $ = (s) => document.querySelector(s), $$ = (s) => Array.from(document.querySelectorAll(s));
  const ok = [], fel = [], sov = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = (namn, v, info) => { if (v) ok.push(namn); else fel.push(namn + (info != null ? ": " + info : "")); };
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
    // ---- ett ljud till pad 5 genom att klicka i listan
    S.pad = 4; $$("#lista .lj").find((b) => b.textContent.includes("Clap")).click(); await sov(400);
    T("klick i listan ger paden ljudet", g.pads[4].sid === "clap" && g.pads[4].name === "Clap");
    // ---- steg
    const pt = g.pat[0];
    for (const s of [0, 4, 8, 12]) { pt.g[0][s] = [127, 0]; E.stepOn(0, 0, 0, s, true); E.stepVel(0, 0, 0, s, 127); }
    for (const s of [4, 12]) { pt.g[1][s] = [110, 0]; E.stepOn(0, 1, 0, s, true); E.stepVel(0, 1, 0, s, 110); }
    for (let s = 0; s < 16; s += 2) { pt.g[2][s] = [90, 0]; E.stepOn(0, 2, 0, s, true); E.stepVel(0, 2, 0, s, 90); }
    window.__ritaAllt();
    T("stegen i rutnätet", $$("#gridRader button.har").length === 3);
    // ---- spela
    await meters();   // nollställ topparna
    $("#play").click(); await sov(1400);
    let mh = await nat("engine.meters"); let m = mh.m;
    T("spelar", m[13] > 0.5); T("pad-slag rapporterade", (mh.h[0] & 7) === 7, "mask " + mh.h[0] + " · laddade " + [...S.loaded.keys()].join(",") + " · has " + (await Promise.all(["kick", "snare", "hat"].map((id) => nat("sample.has", { id })))).map((r) => r.has).join(",") + " · rate " + S.info.rate + " lat " + S.info.latency); T("fasen går", m[14] > 8, m[14]); T("grupp A hörs", m[0] > 0.05, m[0]); T("mastern hörs", m[8] > 0.05 && m[9] > 0.05, m[8] + " " + m[9]);
    T("LUFS mäts", m[11] > -50 && m[11] < 0, m[11]); T("sann topp under taket", m[10] <= Math.pow(10, -1 / 20) + 0.02, m[10]);
    T("positionen visas", /^\d+\.\d$/.test($("#pos").textContent), $("#pos").textContent);
    T("grupp B tyst", pk[1] < 1e-4, pk[1]);
    // ---- gruppens mute, pad-mute, nivå
    $("#gMute").click(); await sov(600); S.peaks.fill(0); await sov(500);
    T("grupp mute tystar", S.peaks[0] < 1e-3, S.peaks[0]); $("#gMute").click(); await sov(300);
    S.pad = 0; window.__ritaAllt(); $("#padMute").click(); await sov(300); T("pad mute i modellen", g.pads[0].mute === true); $("#padMute").click();
    $$("#mode button")[1].click(); T("mode hold", g.pads[0].mode === 1); $$("#mode button")[0].click();
    $$("#choke button")[2].click(); T("choke 2", g.pads[0].choke === 2);
    // ---- fx på gruppen och mastern
    $("#fxAdd").value = "drumbus"; $("#fxAdd").dispatchEvent(new Event("change")); T("drumbus i racket", g.rack.length === 1 && g.rack[0].type === "drumbus" && g.rack[0].p.boom != null, JSON.stringify(g.rack[0] && g.rack[0].p));
    $("#fxAdd").value = "m:eq"; $("#fxAdd").dispatchEvent(new Event("change")); T("eq på mastern", S.P.master.length === 1 && S.P.master[0].type === "eq");
    S.peaks.fill(0); await sov(900); T("ljud genom fx", S.peaks[8] > 0.05 && isFinite(S.peaks[8]), S.peaks[8]);
    T("fx-rader ritade", $$("#fxRack .fx").length === 2 && $$("#fxRack .ratt").length >= 10);
    $$("#fxRack .fxh .ikn")[0].click(); T("fx av", g.rack[0].on === false); $$("#fxRack .fxh .ikn")[0].click();
    // ---- mönster, takter, scen
    $$("#bars button")[1].click(); T("2 takter", pt.bars === 2);
    $("#scener .kn:last-child").click(); T("ny scen", S.P.scenes.length === 2);
    $$("#patVal button")[1].click(); await sov(50); T("mönster 2 valt", g.cur === 1);
    $$("#scener .kn")[0].click(); await sov(50); T("scen 1 ställer mönster 1", g.cur === 0);
    $("#play").click(); await sov(300); m = await meters(); T("stop", m[13] < 0.5);
    { const ej = await nat("engine.json"); let pj = null; try { pj = JSON.parse(ej.json); } catch (e) {} T("motorns pads har ljud", pj && pj.groups[0].pads[0].sid === "kick" && pj.groups[0].pads[2].sid === "hat", ej.json && ej.json.slice(0, 200)); }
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
    // ---- tangent spelar pad, tema
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "z", bubbles: true })); await sov(60); document.dispatchEvent(new KeyboardEvent("keyup", { key: "z", bubbles: true }));
    T("Z väljer pad 1", S.pad === 0);
    $("#tema").click(); T("ljust tema", document.documentElement.dataset.tema === "ljus"); $("#tema").click();
    // ritningen: mätarpulsen lever, och stegen och versionen är faktiskt ritade (pixlar på canvasen)
    const p0 = window.__pulser; await sov(300); T("pulsen lever", window.__pulser > p0, window.__pulser - p0);
    // (getImageData går inte i WebKit utan GPU, så ritningen kontrolleras på storleken: dukarna följer sina rutor och rutnätet är brett nog att steg syns)
    const gr = $("#gridRuta").getBoundingClientRect();
    T("stegen ritade i rutnätet", $$("#gridRuta .gc.on").length === S.P.g[0].pat[0].g.reduce((a, row) => a + row.filter(Boolean).length, 0), $$("#gridRuta .gc.on").length);
    T("rutnätet brett nog för stegen", gr.width / (S.P.g[0].pat[0].bars * 16) >= 5, gr.width);
    T("versionen ritad", $$("#ver circle").length > 100 && $("#ver").getBoundingClientRect().width >= 150);
    T("inga emojis i sidan", !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(document.body.innerText));
    const bild = await nat("snapshot", { path: (S.lib.root.replace(/\/[^/]*$/, "")) + "/seq4 selftest.png" }); T("bild av sidan", bild && bild.ok, bild && bild.error);
  } catch (e) { fel.push("undantag: " + (e && e.stack || e)); }
  await nat("report", { json: JSON.stringify({ ok, fel, version: S.version }) });
})();
