// BLONDA SEQ.4 – bilderna i fx-kedjan och MASTER, i BLONDA MASTER:s stil (samma ritsätt som MASTER:s ui/app.js: frekvensnät, in→ut-kurva,
// sänkningens historia, spektrum, ljudstyrkestaplar, goniometer, korrelation). Allt ritas på canvas i en requestAnimationFrame-slinga i app.js.
// Bilderna visar bara det som finns att mäta: nivåerna ur motorns mätare (toppar per grupp, TAK- och GLUE-sänkning, korrelation, spektrum,
// goniometer) och kurvor räknade ur rattarnas värden. Effekter vars inre nivåer motorn inte lämnar ut (SEQ.3:s bfx) visar sin kurva och
// gruppens innivå som markör – inte en påhittad sänkning.
(() => {
  const farg = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const klamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const TYP8 = '8px "BLONDA Mono", monospace', TYP9 = '500 9px "BLONDA Mono", monospace';
  const fX = (f, w) => (Math.log(f / 20) / Math.log(1000)) * w;
  const DB = 15;
  const db2 = (v) => 20 * Math.log10(Math.max(1e-6, v));
  function duk(c) {
    const r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); return [g, r.width, r.height];
  }
  const frekNat = (g, w, h) => {
    g.lineWidth = 1; g.strokeStyle = farg("--line"); g.fillStyle = farg("--mute"); g.font = TYP8; g.textBaseline = "top"; g.textAlign = "left";
    [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach((f) => { const x = Math.round(fX(f, w)) + 0.5; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.globalAlpha = 1; g.fillText(f >= 1000 ? f / 1000 + "k" : String(f), x + 3, 3); });
  };
  const spekBak = (g, w, h, spec) => { if (!spec) return; g.fillStyle = farg("--svag"); g.beginPath(); g.moveTo(0, h); const n = spec.length; for (let i = 0; i < n; i++) g.lineTo(((i + 0.5) / n) * w, h - klamp((spec[i] + 84) / 84, 0, 1) * h); g.lineTo(w, h); g.fill(); };
  const dbNat = (g, w, y, lista) => { g.strokeStyle = farg("--line"); g.fillStyle = farg("--mute"); g.font = TYP8; g.textBaseline = "top"; g.textAlign = "left"; lista.forEach((db) => { const yy = Math.round(y(db)) + 0.5; g.globalAlpha = db === 0 ? 1 : 0.6; g.beginPath(); g.moveTo(0, yy); g.lineTo(w, yy); g.stroke(); g.globalAlpha = 1; g.fillText((db > 0 ? "+" : "") + db, w - 22, yy + 2); }); };
  const eqY = (db, h) => h / 2 - (db / DB) * (h / 2 - 10);
  const ram = (g, x0, y0, s, t) => { g.strokeStyle = farg("--line"); g.lineWidth = 1; g.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(s), Math.round(t == null ? s : t)); };

  // ---- kurvor: biquad-belopp (RBJ), för EQ/HPF/LPF-bilderna
  const SR = 48000;
  function magn(b0, b1, b2, a0, a1, a2, f) {
    const w = 2 * Math.PI * f / SR, c1 = Math.cos(w), c2 = Math.cos(2 * w), s1 = Math.sin(w), s2 = Math.sin(2 * w);
    const nr = b0 + b1 * c1 + b2 * c2, ni = -(b1 * s1 + b2 * s2), dr = a0 + a1 * c1 + a2 * c2, di = -(a1 * s1 + a2 * s2);
    return Math.sqrt((nr * nr + ni * ni) / Math.max(1e-12, dr * dr + di * di));
  }
  const peakEq = (f0, gdb, Q) => { const A = Math.pow(10, gdb / 40), w = 2 * Math.PI * f0 / SR, al = Math.sin(w) / (2 * Q), c = Math.cos(w); return [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A]; };
  const shelf = (f0, gdb, hog) => { const A = Math.pow(10, gdb / 40), w = 2 * Math.PI * f0 / SR, c = Math.cos(w), al = Math.sin(w) / 2 * Math.sqrt(2), s = 2 * Math.sqrt(A) * al;
    return hog ? [A * ((A + 1) + (A - 1) * c + s), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - s), (A + 1) - (A - 1) * c + s, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - s]
      : [A * ((A + 1) - (A - 1) * c + s), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - s), (A + 1) + (A - 1) * c + s, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - s]; };
  const pass = (f0, Q, hog) => { const w = 2 * Math.PI * f0 / SR, c = Math.cos(w), al = Math.sin(w) / (2 * Q); return hog ? [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al] : [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al]; };
  const kurvaDb = (filter, f) => filter.reduce((s, q) => s + db2(magn(q[0], q[1], q[2], q[3], q[4], q[5], f)), 0);

  function ritaKurva(g, w, h, fn, ctx, lista) {
    frekNat(g, w, h); spekBak(g, w, h, ctx.spec); dbNat(g, w, (db) => eqY(db, h), lista || [-12, -6, 0, 6, 12]);
    g.beginPath(); const N = 160;
    for (let i = 0; i <= N; i++) { const f = 20 * Math.pow(1000, i / N), x = (i / N) * w, y = eqY(klamp(fn(f), -DB * 1.2, DB * 1.2), h); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.strokeStyle = farg("--ink"); g.lineWidth = 1.8; g.stroke();
    g.lineTo(w, eqY(0, h)); g.lineTo(0, eqY(0, h)); g.closePath(); g.fillStyle = farg("--a"); g.globalAlpha = 0.22; g.fill(); g.globalAlpha = 1;
  }
  // in → ut (dB) med innivån som markör
  function ritaInUt(g, x0, y0, s, LO, HI, ut, nivaDb, text) {
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a");
    const X = (db) => x0 + ((db - LO) / (HI - LO)) * s, Y = (db) => y0 + s - ((db - LO) / (HI - LO)) * s;
    g.strokeStyle = line; g.lineWidth = 1; g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.textAlign = "left";
    const steg = HI - LO > 40 ? 12 : 6;
    for (let db = Math.ceil(LO / steg) * steg; db <= HI; db += steg) { const x = Math.round(X(db)) + 0.5, y = Math.round(Y(db)) + 0.5; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + s); g.moveTo(x0, y); g.lineTo(x0 + s, y); g.stroke(); g.globalAlpha = 1; if (db > LO && db < HI) g.fillText(String(db), x + 3, y0 + s - 11); }
    ram(g, x0, y0, s);
    g.setLineDash([3, 3]); g.strokeStyle = mute; g.beginPath(); g.moveTo(X(LO), Y(LO)); g.lineTo(X(HI), Y(HI)); g.stroke(); g.setLineDash([]);
    g.beginPath(); for (let db = LO; db <= HI; db += 0.25) { const x = X(db), y = klamp(Y(ut(db)), y0, y0 + s); if (db === LO) g.moveTo(x, y); else g.lineTo(x, y); }
    g.strokeStyle = ink; g.lineWidth = 1.8; g.stroke();
    g.lineTo(X(HI), y0 + s); g.lineTo(X(LO), y0 + s); g.closePath(); g.fillStyle = farg("--svag"); g.fill();
    if (nivaDb != null && nivaDb > LO) { const x = X(klamp(nivaDb, LO, HI)), y = klamp(Y(ut(klamp(nivaDb, LO, HI))), y0, y0 + s); g.strokeStyle = a; g.lineWidth = 1.2; g.beginPath(); g.moveTo(Math.round(x) + 0.5, y0); g.lineTo(Math.round(x) + 0.5, y0 + s); g.stroke(); g.fillStyle = a; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
    g.fillStyle = mute; g.fillText("IN", x0 + s - 16, y0 + s + 4); g.fillText(text || "OUT", x0 + 4, y0 + 4);
  }
  // sänkningen över tiden (ring med n värden, nyast sist)
  function ritaHist(g, x0, y0, w, h, hist, R, rubrik) {
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a");
    const Y = (db) => y0 + (klamp(Math.abs(db), 0, R) / R) * h;
    g.strokeStyle = line; g.lineWidth = 1; g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.textAlign = "left";
    ram(g, x0, y0, w, h);
    for (let db = 3; db < R; db += R > 12 ? 6 : 3) { const y = Math.round(Y(db)) + 0.5; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + w, y); g.stroke(); g.globalAlpha = 1; g.fillText("-" + db, x0 + 5, y + 3); }
    g.textAlign = "right"; g.fillText(rubrik || "GAIN REDUCTION  \u00b7  LAST 8 SECONDS", x0 + w - 6, y0 + 5); g.textAlign = "left";
    if (!hist) return; const N = hist.v.length;
    g.beginPath(); g.moveTo(x0, y0);
    for (let i = 0; i < N; i++) g.lineTo(x0 + (i / (N - 1)) * w, Y(hist.v[(hist.i + i) % N]));
    g.lineTo(x0 + w, y0); g.closePath(); g.fillStyle = a; g.globalAlpha = 0.9; g.fill(); g.globalAlpha = 1;
    g.beginPath(); for (let i = 0; i < N; i++) { const x = x0 + (i / (N - 1)) * w, y = Y(hist.v[(hist.i + i) % N]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.strokeStyle = ink; g.lineWidth = 1.3; g.stroke();
  }
  function ritaKurvaHist(g, w, h, ut, LO, HI, nivaDb, hist, R) {
    const s = Math.max(50, Math.min(h - 30, w * 0.36)), y0 = (h - s) / 2 - 4;
    if (!hist) { ritaInUt(g, (w - s) / 2, y0, s, LO, HI, ut, nivaDb); return; }   // utan mätdata från motorn: bara kurvan
    if (s < 84) { ritaHist(g, 14, 10, w - 28, h - 26, hist, R); return; }           // lågt fönster (iPad): bara historien, som går att läsa
    ritaInUt(g, 14, y0, s, LO, HI, ut, nivaDb);
    ritaHist(g, 14 + s + 18, y0, w - s - 46, s, hist, R);
  }
  // vågens form in → ut (linjärt) med innivån som punkt
  function ritaVag(g, w, h, f, niva, text) {
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a");
    const s = Math.min(h - 24, w - 24), x0 = (w - s) / 2, y0 = (h - s) / 2, X = (v) => x0 + ((v + 1) / 2) * s, Y = (v) => y0 + s - ((v + 1) / 2) * s;
    ram(g, x0, y0, s);
    g.strokeStyle = line; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(X(0), y0); g.lineTo(X(0), y0 + s); g.moveTo(x0, Y(0)); g.lineTo(x0 + s, Y(0)); g.stroke(); g.globalAlpha = 1;
    g.setLineDash([3, 3]); g.strokeStyle = mute; g.beginPath(); g.moveTo(X(-1), Y(-1)); g.lineTo(X(1), Y(1)); g.stroke(); g.setLineDash([]);
    g.beginPath(); for (let i = 0; i <= 200; i++) { const v = -1 + i / 100, x = X(v), y = klamp(Y(f(v)), y0, y0 + s); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.strokeStyle = ink; g.lineWidth = 1.8; g.stroke();
    if (niva != null && niva > 0.001) { const v = klamp(niva, 0, 1); g.fillStyle = a; g.beginPath(); g.arc(X(v), klamp(Y(f(v)), y0, y0 + s), 3.5, 0, 7); g.fill(); g.beginPath(); g.arc(X(-v), klamp(Y(f(-v)), y0, y0 + s), 3.5, 0, 7); g.fill(); }
    g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.textAlign = "left"; g.fillText(text || "OUT", x0 + 5, y0 + 5); g.textAlign = "right"; g.fillText("IN", x0 + s - 5, y0 + s - 13); g.textAlign = "left";
  }
  // ekon: slag som upprepas (tiden i sekunder, som motorn), taktstrecken ur tempot och spelpositionen som rör sig
  function ritaEkon(g, w, h, ctx, tidSek, fb, pingpong, tonHz) {
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a");
    const x0 = 14, x1 = w - 14, yM = h / 2, hh = h / 2 - 22, T = 4;   // fyra sekunder i bild
    const X = (t) => x0 + (t / T) * (x1 - x0), taktSek = 4 * 60 / Math.max(20, ctx.bpm || 120);
    g.strokeStyle = line; g.lineWidth = 1; for (let t = 0; t < T; t += taktSek) { const x = Math.round(X(t)) + 0.5; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x, 12); g.lineTo(x, h - 12); g.stroke(); } g.globalAlpha = 1;
    g.beginPath(); g.moveTo(x0, Math.round(yM) + 0.5); g.lineTo(x1, Math.round(yM) + 0.5); g.stroke();
    g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.textAlign = "left"; g.fillText("L", x0, 4); g.fillText("R", x0, h - 12);
    let amp = 1, t = 0, k = 0; const dt = Math.max(0.02, tidSek);
    while (amp > 0.03 && t < T && k < 64) { const hoj = hh * amp, upp = !pingpong || k % 2 === 0; g.fillStyle = k === 0 ? ink : a; g.globalAlpha = k === 0 ? 1 : 0.5 + 0.5 * amp; g.fillRect(X(t) - 1.5, upp ? yM - hoj : yM, 3, hoj); t += dt; amp *= fb; k++; }
    g.globalAlpha = 1;
    const pos = ((ctx.phase || 0) / 16 * taktSek) % T, px = X(pos); g.strokeStyle = ink; g.globalAlpha = ctx.playing ? 1 : 0.3; g.beginPath(); g.moveTo(Math.round(px) + 0.5, 0); g.lineTo(Math.round(px) + 0.5, h); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = mute; g.textAlign = "right"; g.fillText((tidSek * 1000).toFixed(0) + " ms  \u00b7  " + (fb * 100).toFixed(0) + " % FEEDBACK" + (tonHz ? "  \u00b7  " + (tonHz >= 1000 ? (tonHz / 1000).toFixed(1) + " kHz" : tonHz.toFixed(0) + " Hz") : ""), x1, 4); g.textAlign = "left";
  }
  // rum: tidiga reflexer och efterklangens kurva, med ett slag som tänds när gruppen spelar
  function ritaRum(g, w, h, ctx, decaySek, damp, early) {
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a");
    const x0 = 14, x1 = w - 14, yB = h - 16, hh = h - 34, T = Math.max(0.3, decaySek * 1.2);
    g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yB + 0.5); g.lineTo(x1, yB + 0.5); g.stroke();
    g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.textAlign = "right"; g.fillText(decaySek.toFixed(2) + " s  \u00b7  DAMP " + (damp * 100).toFixed(0) + " %", x1, 4); g.textAlign = "left"; g.fillText("0", x0, yB + 3); g.textAlign = "right"; g.fillText(T.toFixed(1) + " s", x1, yB + 3); g.textAlign = "left";
    const X = (t) => x0 + (t / T) * (x1 - x0);
    g.beginPath(); g.moveTo(X(0), yB - hh);
    for (let i = 1; i <= 120; i++) { const t = (i / 120) * T, e = Math.exp(-6.9 * t / Math.max(0.05, decaySek)) * Math.exp(-damp * t * 2); g.lineTo(X(t), yB - hh * e); }
    g.lineTo(X(T), yB); g.lineTo(X(0), yB); g.closePath(); g.fillStyle = a; g.globalAlpha = 0.25; g.fill(); g.globalAlpha = 1;
    g.beginPath(); for (let i = 0; i <= 120; i++) { const t = (i / 120) * T, e = Math.exp(-6.9 * t / Math.max(0.05, decaySek)) * Math.exp(-damp * t * 2); if (i) g.lineTo(X(t), yB - hh * e); else g.moveTo(X(t), yB - hh * e); } g.strokeStyle = ink; g.lineWidth = 1.6; g.stroke();
    if (early != null) { g.fillStyle = ink; [0.011, 0.019, 0.027, 0.041, 0.053, 0.071].forEach((t, i) => { const hj = hh * (0.5 + 0.5 * early) * Math.pow(0.8, i); g.fillRect(X(t * (1 + decaySek * 0.2)) - 1, yB - hj, 2, hj); }); }
    // slaget: en markör som vandrar längs kurvan efter senaste slaget
    if (ctx.hitAge != null && ctx.hitAge < T) { const t = ctx.hitAge, e = Math.exp(-6.9 * t / Math.max(0.05, decaySek)) * Math.exp(-damp * t * 2); g.fillStyle = a; g.beginPath(); g.arc(X(t), yB - hh * e, 4, 0, 7); g.fill(); }
  }
  // LFO: vågen som rör sig i takt med hastigheten
  function ritaLfo(g, w, h, ctx, rateHz, depth, text) {
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a");
    const x0 = 14, x1 = w - 14, yM = h / 2 + 4, hh = (h / 2 - 20) * klamp(depth, 0.05, 1), T = 2;   // två sekunder i bild
    g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, Math.round(yM) + 0.5); g.lineTo(x1, Math.round(yM) + 0.5); g.stroke();
    g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.textAlign = "right"; g.fillText(text || rateHz.toFixed(2) + " Hz  \u00b7  DEPTH " + (depth * 100).toFixed(0) + " %", x1, 4); g.textAlign = "left";
    const t0 = ctx.t || 0;
    g.beginPath(); for (let i = 0; i <= 200; i++) { const x = x0 + (i / 200) * (x1 - x0), t = t0 - T + (i / 200) * T, y = yM - Math.sin(2 * Math.PI * rateHz * t) * hh; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.strokeStyle = ink; g.lineWidth = 1.6; g.stroke();
    const yN = yM - Math.sin(2 * Math.PI * rateHz * t0) * hh; g.fillStyle = a; g.beginPath(); g.arc(x1, yN, 4, 0, 7); g.fill();
  }
  // korn: prickar i tid × tonhöjd som byts ut med tätheten
  function ritaKorn(g, w, h, ctx, sizeMs, density, spread, pitch) {
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a");
    const x0 = 14, x1 = w - 14, y0 = 14, y1 = h - 14;
    ram(g, x0, y0, x1 - x0, y1 - y0); g.strokeStyle = line; g.globalAlpha = 0.6; g.beginPath(); g.moveTo(x0, Math.round((y0 + y1) / 2) + 0.5); g.lineTo(x1, Math.round((y0 + y1) / 2) + 0.5); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.textAlign = "right"; g.fillText(sizeMs.toFixed(0) + " ms  \u00b7  " + density.toFixed(0) + " /s  \u00b7  " + (pitch >= 0 ? "+" : "") + pitch.toFixed(0) + " st", x1 - 4, y0 + 4); g.textAlign = "left";
    const t = ctx.t || 0, n = Math.round(klamp(density, 2, 40)), bw = klamp(sizeMs / 400, 0.03, 1) * (x1 - x0) * 0.25;
    for (let i = 0; i < n; i++) {
      const fas = ((t * density / n + i / n) % 1), seed = Math.sin(i * 12.9898 + Math.floor(t * density / n + i / n) * 78.233) * 43758.5453, r = seed - Math.floor(seed);
      const x = x0 + fas * (x1 - x0 - bw), y = (y0 + y1) / 2 - ((pitch / 12) * 0.5 + (r - 0.5) * spread) * (y1 - y0) * 0.8;
      g.fillStyle = i % 3 ? ink : a; g.globalAlpha = 0.35 + 0.65 * (1 - fas); g.fillRect(x, klamp(y, y0 + 2, y1 - 6) - 2, bw, 4);
    }
    g.globalAlpha = 1;
  }
  // anslagskuvert (PUNCH, DRUM BUS): hur ett slag formas, med senaste slaget som rörlig markör
  function ritaKuvert(g, w, h, ctx, punch, sustain, text) {
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a");
    const x0 = 14, x1 = w - 14, yB = h - 16, hh = h - 34, T = 0.6;
    g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(x0, yB + 0.5); g.lineTo(x1, yB + 0.5); g.stroke();
    g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.textAlign = "right"; g.fillText(text, x1, 4); g.textAlign = "left";
    const X = (t) => x0 + (t / T) * (x1 - x0), env = (t, pu, su) => { const att = Math.exp(-t / 0.012) * (0.6 + 1.2 * pu), kropp = Math.exp(-t / (0.08 + 0.5 * su)) * (0.5 + 0.3 * su); return klamp(att + kropp, 0, 1.6) / 1.6; };
    const rita = (pu, su, f, lw, al) => { g.beginPath(); for (let i = 0; i <= 160; i++) { const t = (i / 160) * T, y = yB - hh * env(t, pu, su); if (i) g.lineTo(X(t), y); else g.moveTo(X(t), y); } g.strokeStyle = f; g.lineWidth = lw; g.globalAlpha = al; g.stroke(); g.globalAlpha = 1; };
    rita(0.2, 0.3, mute, 1, 0.6); rita(punch, sustain, ink, 1.8, 1);
    g.beginPath(); g.moveTo(X(0), yB); for (let i = 0; i <= 160; i++) { const t = (i / 160) * T; g.lineTo(X(t), yB - hh * env(t, punch, sustain)); } g.lineTo(X(T), yB); g.closePath(); g.fillStyle = a; g.globalAlpha = 0.2; g.fill(); g.globalAlpha = 1;
    if (ctx.hitAge != null && ctx.hitAge < T) { g.fillStyle = a; g.beginPath(); g.arc(X(ctx.hitAge), yB - hh * env(ctx.hitAge, punch, sustain), 4, 0, 7); g.fill(); }
  }

  // ---- effekterna (SEQ.3:s bfx-typer i SEQ.4). p = rattarnas värden (objekt), ctx = { spec, level (0..1), phase, playing, t, hitAge }
  const FXB = {
    eq: (g, w, h, p, c) => { const f = [shelf(p.lf, p.lg, false), peakEq(p.lmf, p.lmg, 1), peakEq(p.hmf, p.hmg, 1), shelf(p.hf, p.hg, true)]; ritaKurva(g, w, h, (x) => kurvaDb(f, x) + (p.out || 0), c); },
    hpf: (g, w, h, p, c) => { const f = [pass(p.freq, 0.707 + p.reso * 6, true)]; ritaKurva(g, w, h, (x) => kurvaDb(f, x), c); },
    lpf: (g, w, h, p, c) => { const f = [pass(p.freq, 0.707 + p.reso * 6, false)]; ritaKurva(g, w, h, (x) => kurvaDb(f, x), c); },
    autofilter: (g, w, h, p, c) => { const fc = klamp(p.freq * Math.pow(2, 2 * p.depth * Math.sin(2 * Math.PI * p.rate * (c.t || 0))), 30, 18000), f = [pass(fc, 0.707 + p.reso, false)]; ritaKurva(g, w, h, (x) => kurvaDb(f, x), c); g.fillStyle = farg("--mute"); g.font = TYP8; g.textAlign = "right"; g.textBaseline = "top"; g.fillText(p.rate.toFixed(2) + " Hz", w - 30, 3); g.textAlign = "left"; },
    drumbus: (g, w, h, p, c) => ritaKuvert(g, w, h, c, p.punch, 0.5 + 0.5 * p.glue, "PUNCH " + (p.punch * 100).toFixed(0) + " %  \u00b7  GLUE " + (p.glue * 100).toFixed(0) + " %  \u00b7  MIX " + (p.mix * 100).toFixed(0) + " %"),
    butter: (g, w, h, p, c) => ritaKuvert(g, w, h, c, p.punch * p.amount, p.sustain, "AMOUNT " + (p.amount * 100).toFixed(0) + " %  \u00b7  DRIVE " + (p.drive * 100).toFixed(0) + " %"),
    punch: (g, w, h, p, c) => ritaKuvert(g, w, h, c, p.punch, p.sustain, "PUNCH " + (p.punch * 100).toFixed(0) + " %  \u00b7  SUSTAIN " + (p.sustain * 100).toFixed(0) + " %  \u00b7  SUB " + p.freq.toFixed(0) + " Hz"),
    ott: (g, w, h, p, c) => { const d = p.depth, ned = p.down, upp = p.up, thr = -24 - 12 * p.time * 0; ritaKurvaHist(g, w, h, (db) => { let o = db; if (db > thr) o = thr + (db - thr) * (1 - 0.8 * d * ned); else o = thr - (thr - db) * (1 - 0.8 * d * upp); return o + (p.out || 0); }, -48, 0, c.level > 0 ? db2(c.level) : null, null, 12); },
    clipper: (g, w, h, p, c) => { const C = Math.pow(10, p.ceiling / 20), t = C * (1 - 0.6 * p.soft); ritaKurvaHist(g, w, h, (db) => { const a = Math.pow(10, (db + p.drive) / 20); const y = a <= t ? a : C - t > 1e-9 ? t + (C - t) * Math.tanh((a - t) / (C - t)) : C; return 20 * Math.log10(Math.max(1e-6, y)); }, -24, 6, c.level > 0 ? db2(c.level) : null, null, 12); },
    tape: (g, w, h, p, c) => { const k = 0.5 + 4 * p.drive; ritaVag(g, w, h, (v) => Math.tanh(k * v) / Math.tanh(k), c.level, "TAPE  \u00b7  WOW " + (p.wow * 100).toFixed(0) + " %"); },
    overdrive: (g, w, h, p, c) => { const k = 1 + 9 * p.drive; ritaVag(g, w, h, (v) => Math.tanh(k * v) / Math.tanh(k) * (0.5 + 0.5 * p.level), c.level, "OVERDRIVE"); },
    distortion: (g, w, h, p, c) => { const k = 1 + 19 * p.drive; ritaVag(g, w, h, (v) => klamp(k * v, -1, 1) * (0.5 + 0.5 * p.level), c.level, "DISTORTION"); },
    fold: (g, w, h, p, c) => { const k = 1 + 5 * p.drive, b = p.bias * 0.5; ritaVag(g, w, h, (v) => { let x = k * v + b; x = ((x + 1) % 4 + 4) % 4; return (x < 2 ? x : 4 - x) - 1; }, c.level, "FOLD"); },
    crush: (g, w, h, p, c) => { const n = Math.pow(2, Math.max(1, p.bits) - 1); ritaVag(g, w, h, (v) => Math.round(v * n) / n, c.level, p.bits.toFixed(0) + " BIT  \u00b7  RATE /" + p.rate.toFixed(0)); },
    lofi: (g, w, h, p, c) => { const n = Math.pow(2, Math.max(2, p.bits) - 1), k = 1 + 3 * p.drive; ritaVag(g, w, h, (v) => Math.round(Math.tanh(k * v) / Math.tanh(k) * n) / n, c.level, "LOFI  \u00b7  " + p.bits.toFixed(0) + " BIT"); },
    plate: (g, w, h, p, c) => ritaRum(g, w, h, c, 0.5 + 4 * p.decay, p.damp, null),
    hall: (g, w, h, p, c) => ritaRum(g, w, h, c, p.decay, p.damp, null),
    room: (g, w, h, p, c) => ritaRum(g, w, h, c, p.decay, p.damp, p.early),
    pingpong: (g, w, h, p, c) => ritaEkon(g, w, h, c, p.time, p.feedback, true, p.tone),
    tapeecho: (g, w, h, p, c) => ritaEkon(g, w, h, c, p.time, p.feedback, false, p.tone),
    chorus: (g, w, h, p, c) => ritaLfo(g, w, h, c, p.rate, p.depth),
    phaser: (g, w, h, p, c) => ritaLfo(g, w, h, c, p.rate, p.depth, p.rate.toFixed(2) + " Hz  \u00b7  FEEDBACK " + (p.feedback * 100).toFixed(0) + " %"),
    grain: (g, w, h, p, c) => ritaKorn(g, w, h, c, p.size, p.density, p.spread, p.pitch),
  };

  // ---- MASTER-kedjan: TONE (kurva från motorn), GLUE (in→ut + historia), WIDTH (goniometer + bredd), TAK (historia)
  const MB = {
    tone: (g, w, h, p, c) => { const k = c.kurva; frekNat(g, w, h); spekBak(g, w, h, c.spec); dbNat(g, w, (db) => eqY(db, h), [-12, -6, 0, 6, 12]); if (!k) return;
      g.beginPath(); for (let i = 0; i < k.length; i++) { const x = (i / (k.length - 1)) * w, y = eqY(klamp(k[i], -DB * 1.2, DB * 1.2), h); if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.strokeStyle = farg("--ink"); g.lineWidth = 1.8; g.stroke();
      g.lineTo(w, eqY(0, h)); g.lineTo(0, eqY(0, h)); g.closePath(); g.fillStyle = farg("--a"); g.globalAlpha = 0.25; g.fill(); g.globalAlpha = 1;
      if (p[0] > 10.5) { const x = Math.round(fX(p[0], w)) + 0.5; g.strokeStyle = farg("--ink"); g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.setLineDash([]); } },
    glue: (g, w, h, p, c) => { const thr = p[0], slope = 1 - 1 / Math.max(1, p[1]), kna = p[4], upp = p[5]; ritaKurvaHist(g, w, h, (db) => { const o = db - thr; let gr = 0; if (kna > 0.01 && o > -kna / 2 && o < kna / 2) { const x = o + kna / 2; gr = (-slope * x * x) / (2 * kna); } else if (o > 0) gr = -slope * o; return db + gr + upp; }, -48, 0, c.level > 0 ? db2(c.level) : null, c.hist, 12); },
    width: (g, w, h, p, c) => { const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink"), a = farg("--a"); const R = Math.min(w * 0.3, h / 2 - 22), cx = w / 2, cy = h / 2 + 4;
      g.strokeStyle = line; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx + R, cy); g.lineTo(cx, cy + R); g.lineTo(cx - R, cy); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.stroke();
      const bw = R * 2, bx = cx - R, by = cy + R + 10; g.fillStyle = farg("--svag"); g.fillRect(bx, by, bw, 4); g.fillStyle = a; g.fillRect(cx - (p[0] / 200) * R, by, (p[0] / 100) * R, 4);
      g.fillStyle = mute; g.font = TYP8; g.textBaseline = "middle"; g.textAlign = "center"; g.fillText("MID", cx, cy - R - 9); g.fillText("L", cx - R * 0.6, cy - R * 0.6); g.fillText("R", cx + R * 0.6, cy - R * 0.6); g.textAlign = "left"; g.fillText(p[1] > 20.5 ? "MONO BELOW " + p[1].toFixed(0) + " Hz" : "FULL RANGE STEREO", 14, 14);
      gonPunkter(g, c.gon, cx, cy, R, ink); },
    tak: (g, w, h, p, c) => ritaHist(g, 14, 14, w - 28, h - 34, c.hist, 12, "GAIN REDUCTION  \u00b7  LAST 8 SECONDS  \u00b7  CEILING " + (c.ceiling == null ? "" : c.ceiling.toFixed(1) + " dBTP")),
  };
  function gonPunkter(g, gn, cx, cy, R, ink) { if (!gn) return; g.fillStyle = ink; const n = gn.length / 2, k = R * 0.7071; for (let i = 0; i < n; i++) { const l = gn[2 * i], r = gn[2 * i + 1]; g.fillRect(cx + klamp((r - l) * k, -R, R) - 0.8, cy - klamp((l + r) * k, -R, R) - 0.8, 1.6, 1.6); } }

  // ---- mätarna
  function ritaGr(c, db) {
    const [g, w, h] = duk(c); g.clearRect(0, 0, w, h);
    const ink = farg("--ink"), mute = farg("--mute"), top = 34, bot = h - 12, R = 18;
    g.fillStyle = farg("--svag"); g.fillRect(w / 2 - 6, top, 12, bot - top);
    const d = klamp(Math.abs(db), 0, R); g.fillStyle = ink; g.fillRect(w / 2 - 6, top, 12, (d / R) * (bot - top));
    g.fillStyle = mute; g.font = TYP8; g.textAlign = "center"; g.textBaseline = "top"; g.fillText("GR", w / 2, 6);
    [6, 12].forEach((v) => { const y = top + (v / R) * (bot - top); g.fillRect(w / 2 + 9, Math.round(y), 4, 1); });
    g.fillStyle = ink; g.font = TYP9; g.fillText(d < 0.05 ? "0.0" : "-" + d.toFixed(1), w / 2, 18); g.textAlign = "left";
  }
  const hallSpec = { v: null };
  function ritaSpektrum(c, spec) {
    const [g, w, h] = duk(c); g.clearRect(0, 0, w, h);
    const line = farg("--line"), mute = farg("--mute"), ink = farg("--ink");
    g.strokeStyle = line; g.fillStyle = mute; g.font = TYP8; g.textBaseline = "top"; g.lineWidth = 1;
    [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach((f) => { const x = Math.round(fX(f, w)) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); g.fillText(f >= 1000 ? f / 1000 + "k" : String(f), x + 4, 4); });
    if (!spec) return;
    const n = spec.length, bw = w / n, Y = (db) => h - klamp((db + 84) / 84, 0, 1) * h;
    if (!hallSpec.v || hallSpec.v.length !== n) hallSpec.v = new Float32Array(n).fill(-120);
    g.fillStyle = ink;
    for (let i = 0; i < n; i++) { const y = Y(spec[i]); g.fillRect(i * bw + 0.5, y, Math.max(1, bw - 1), h - y); hallSpec.v[i] = Math.max(spec[i], hallSpec.v[i] - 0.25); }
    g.fillStyle = farg("--a");
    for (let i = 0; i < n; i++) { const y = Y(hallSpec.v[i]); if (y < h - 1) g.fillRect(i * bw + 0.5, y - 1, Math.max(1, bw - 1), 2); }
  }
  const TYST = -100;
  function ritaStaplar(c, mom, kort, pkL, pkR, tp) {
    const [g, w, h] = duk(c); g.clearRect(0, 0, w, h);
    const ink = farg("--ink"), mute = farg("--mute"), svag = farg("--svag"), a = farg("--a");
    const LO = -42, x0 = 34, x1 = w - 16, X = (db) => x0 + klamp((db - LO) / -LO, 0, 1) * (x1 - x0);
    g.font = TYP8; g.textBaseline = "middle";
    const rad = (y, namn, db, hojd) => { g.fillStyle = mute; g.fillText(namn, 16, y + hojd / 2); g.fillStyle = svag; g.fillRect(x0, y, x1 - x0, hojd); if (db > LO) { g.fillStyle = ink; g.fillRect(x0, y, X(db) - x0, hojd); } };
    rad(12, "M", mom == null ? TYST : mom, 12); rad(28, "S", kort == null ? TYST : kort, 12);
    rad(50, "L", pkL == null ? TYST : pkL, 6); rad(59, "R", pkR == null ? TYST : pkR, 6);
    if (tp != null && tp > LO) { g.fillStyle = a; g.fillRect(X(Math.min(0, tp)) - 1, 48, 2, 19); }
    g.fillStyle = mute; g.textBaseline = "top";
    [-36, -24, -18, -12, -6, 0].forEach((db) => { const x = X(db); g.fillRect(Math.round(x), h - 13, 1, 4); g.textAlign = db === 0 ? "right" : "center"; g.fillText(String(db), db === 0 ? x1 : x, h - 8); });
    g.textAlign = "left";
  }
  function ritaGon(c, gn) {
    const [g, w, h] = duk(c); g.clearRect(0, 0, w, h);
    const line = farg("--line"), cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 14;
    g.strokeStyle = line; g.lineWidth = 1;
    g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx + R, cy); g.lineTo(cx, cy + R); g.lineTo(cx - R, cy); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.stroke();
    g.fillStyle = farg("--mute"); g.font = TYP8; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText("M", cx, cy - R - 4); g.fillText("L", cx - R * 0.56, cy - R * 0.56); g.fillText("R", cx + R * 0.56, cy - R * 0.56); g.textAlign = "left";
    gonPunkter(g, gn, cx, cy, R, farg("--ink"));
  }
  function ritaKorr(c, k) {
    const [g, w, h] = duk(c); g.clearRect(0, 0, w, h);
    const x0 = 28, x1 = w - 28, mid = (x0 + x1) / 2, y = h / 2 - 3;
    g.fillStyle = farg("--svag"); g.fillRect(x0, y, x1 - x0, 6);
    g.fillStyle = k < 0 ? farg("--a") : farg("--ink");
    const x = mid + (k * (x1 - x0)) / 2; g.fillRect(Math.min(mid, x), y, Math.abs(x - mid), 6);
    g.fillStyle = farg("--ink"); g.fillRect(Math.round(mid), y - 3, 1, 12);
    g.fillStyle = farg("--mute"); g.font = TYP8; g.textBaseline = "middle"; g.textAlign = "left"; g.fillText("-1", 10, h / 2); g.textAlign = "right"; g.fillText("+1", w - 10, h / 2); g.textAlign = "left";
  }
  // liten bild i kedjans ruta: en förenklad kurva/markör så man ser vad modulen gör utan att öppna den
  function ritaMini(c, typ, p, ctx) {
    const [g, w, h] = duk(c); g.clearRect(0, 0, w, h); const ink = farg("--ink"), a = farg("--a");
    g.strokeStyle = ink; g.lineWidth = 1.2; g.beginPath();
    const N = 40; let fn = null;
    if (typ === "eq") { const f = [shelf(p.lf, p.lg, false), peakEq(p.lmf, p.lmg, 1), peakEq(p.hmf, p.hmg, 1), shelf(p.hf, p.hg, true)]; fn = (i) => h / 2 - kurvaDb(f, 20 * Math.pow(1000, i / N)) / DB * (h / 2 - 2); }
    else if (typ === "hpf" || typ === "lpf" || typ === "autofilter") { const f = [pass(p.freq, 0.707 + (p.reso || 0), typ === "hpf")]; fn = (i) => h / 2 - kurvaDb(f, 20 * Math.pow(1000, i / N)) / DB * (h / 2 - 2); }
    else if (typ === "tone" && ctx.kurva) { const k = ctx.kurva; fn = (i) => h / 2 - k[Math.floor(i / N * (k.length - 1))] / DB * (h / 2 - 2); }
    else if (typ === "glue" || typ === "ott" || typ === "clipper" || typ === "tak") { const hist = ctx.hist; if (hist) { const M = hist.v.length; for (let i = 0; i <= N; i++) { const v = Math.abs(hist.v[(hist.i + Math.floor(i / N * (M - 1))) % M]); const y = 1 + klamp(v / 12, 0, 1) * (h - 2); if (i) g.lineTo(i / N * w, y); else g.moveTo(0, y); } g.stroke(); return; } fn = (i) => h - 2 - (i / N) * (h - 4) * 0.5; }
    else if (typ === "chorus" || typ === "phaser") fn = (i) => h / 2 - Math.sin(2 * Math.PI * (i / N + (ctx.t || 0) * (p.rate || 1))) * (h / 2 - 2) * (p.depth || 0.5);
    else if (typ === "width") { g.beginPath(); g.moveTo(w / 2, 1); g.lineTo(w - 1, h / 2); g.lineTo(w / 2, h - 1); g.lineTo(1, h / 2); g.closePath(); g.stroke(); return; }
    else fn = (i) => h - 2 - Math.exp(-3 * i / N) * (h - 4);
    for (let i = 0; i <= N; i++) { const y = klamp(fn(i), 1, h - 1); if (i) g.lineTo(i / N * w, y); else g.moveTo(0, y); } g.stroke();
    g.strokeStyle = a; g.globalAlpha = 0.5; g.beginPath(); g.moveTo(0, h / 2 + 0.5); g.lineTo(w, h / 2 + 0.5); g.stroke(); g.globalAlpha = 1;
  }

  window.BILDER = {
    duk, fx: (c, typ, p, ctx) => { const [g, w, h] = duk(c); g.clearRect(0, 0, w, h); (FXB[typ] || ((gg, ww, hh) => { gg.fillStyle = farg("--mute"); gg.font = TYP8; gg.fillText("NO PICTURE", 14, 14); }))(g, w, h, p, ctx); },
    master: (c, vad, p, ctx) => { const [g, w, h] = duk(c); g.clearRect(0, 0, w, h); (MB[vad] || (() => {}))(g, w, h, p, ctx); },
    mini: ritaMini, gr: ritaGr, spektrum: ritaSpektrum, staplar: ritaStaplar, gon: ritaGon, korr: ritaKorr,
  };
})();
