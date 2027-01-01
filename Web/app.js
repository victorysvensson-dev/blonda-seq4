// BLONDA SEQ.4 – sidan. Sidan äger projektet (S.P); motorn i appen speglar det genom bryggan (nat).
// Upplägg: bibliotek (SOUNDS) till vänster, grupper A–H · pads 4×4 · stegrutnät i mitten, pad/grupp/fx/master till höger.
"use strict";
(() => {
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const klamp = (v, a, b) => Math.min(b, Math.max(a, v)), nm = (v, d) => (v == null || isNaN(+v) ? d : +v);
  const H = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.seq4;
  // bryggan: i en vanlig webbläsare (sidtestet i CI) svarar en låtsasbrygga så att sidan går att rita och klicka i
  const fake = { info: () => ({ version: "0.0.0", selftest: false, latency: 252, rate: 48000, platform: "web" }), "audio.start": () => ({ ok: true, rate: 48000 }), "lib.list": () => ({ root: "", exists: false, sounds: [], kits: [], types: [] }), "engine.scope": () => ({ spec: Array.from({ length: 96 }, (_, i) => -30 - i * 0.4 - Math.random() * 6), gon: Array.from({ length: 512 }, () => (Math.random() - 0.5) * 0.4) }), "master.curve": () => ({ k: new Array(96).fill(0) }), "engine.meters": () => ({ m: new Array(22).fill(0), h: new Array(8).fill(0), t: 0 }), "engine.cmd": () => ({ ok: true }), "engine.load": () => ({ ok: true }), "sample.load": () => ({ ok: true }), "prefs.get": () => ({ value: "" }), "project.recent": () => ({ path: "" }), "fx.defaults": () => ({ json: "{}" }), "engine.events": () => ({ n: 0, ev: [] }), "own.record": () => ({ ok: false, error: "no input in the browser" }), "synth.presets": () => ({ json: JSON.stringify(["init", "Poly Magic", "Brass", "Pad"]) }), "master.defs": () => ({ json: JSON.stringify([{ id: "ton", name: "EQ", what: "tone", p: [{ id: "hp", name: "LOW CUT", min: 10, max: 300, std: 10, unit: "Hz", log: 1 }] }, { id: "tryck", name: "COMPRESSOR", what: "glue", p: [{ id: "thr", name: "THRESHOLD", min: -40, max: 0, std: -12, unit: "dB", log: 0 }] }, { id: "bredd", name: "WIDTH", what: "stereo", p: [{ id: "br", name: "WIDTH", min: 0, max: 200, std: 100, unit: "%", log: 0 }] }]) }), "sample.onsets": () => ({ ok: true, onsets: [0, .25, .5, .75] }), "sample.preview": () => ({ ok: true, dur: 1 }), "sample.process": (a) => ({ ok: true, sound: { id: "local:edit-" + a.op, name: a.name, type: "SEQ.4" } }), "sample.preview.stop": () => ({ ok: true }), "sample.wave": () => ({ ok: true, peaks: Array.from({ length: 300 }, (_, i) => Math.abs(Math.sin(i / 9)) * Math.exp(-i / 120)), dur: 1 }) };
  const nat = (cmd, o) => H ? H.postMessage(Object.assign({ cmd }, o || {})) : Promise.resolve(fake[cmd] ? fake[cmd](o || {}) : null);
  window.__nat = nat;

  // ---------------------------------------------------------------------------------------- tillstånd
  const G = 8, PADS = 16, PATS = 16, NAMES = "ABCDEFGH";
  const ORD = [12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3], KEYS = "1234QWERASDFZXCV";   // KEYS i samma ordning som ORD (DOM-ordning, pad 13 först): Z = pad 1
  const S = { P: null, g: 0, pad: 0, lib: { sounds: [], kits: [], types: [], root: "", exists: false }, tab: "sounds", q: "", typ: "", playing: false, phase: 0, bpmNu: 120, meters: new Array(22).fill(0), peaks: new Array(11).fill(0), tpMax: 0, lufsInt: null, hitMask: new Array(8).fill(0), padLage: "pads", steg: null, songIx: -1, toppar: [], repeat: -1, rec: false, version: "", name: "Untitled", path: "", dirty: false, undo: [], redo: [], klipp: null, loaded: new Map(), sel: null, info: {} };
  const SYNTHAR = ["bris", "one", "orgel", "stav", "kor", "sloja"];   // synthgrupper ur blonda-motor (samma id som i motorn)
  const PAD = () => S.P.g[S.g].pads[S.pad], GR = () => S.P.g[S.g], PT = () => GR().pat[GR().cur];
  // SAMPLER: zoner (velocity-lager/multisample; tom = padens eget ljud) och modulation. Standardvärdena låter exakt som utan sampler.
  const SAMP = { ampOn: false, ampA: 0, ampD: 0.2, ampS: 1, ampR: 0.1, fType: 0, fCut: 1, fRes: 0, fEnv: 0, fA: 0, fD: 0.2, fS: 0, fR: 0.1, lfoShape: 0, lfoRate: 2, lfoPitch: 0, lfoFilt: 0, lfoAmp: 0, velAmp: 0.85, velFilt: 0 };
  const newPad = () => ({ sid: "", name: "", level: 1, pan: 0, tune: 0, decay: 1, attack: 0, tone: 0, mode: 0, choke: 0, cut: true, mute: false, start: 0, end: 1, zones: [], ...SAMP });
  // mod: per pad upp till 3 fält { k: PadKey, v: [128 värden 0..1 eller null] } – modulation per steg (Maschines step modulation)
  const newPat = () => ({ bars: 1, g: Array.from({ length: PADS }, () => new Array(128).fill(0)), mod: Array.from({ length: PADS }, () => []), rowLen: new Array(PADS).fill(0) });   // rowLen: radens egen längd per pad (0 = hela mönstret)
  const newGroup = (i) => ({ name: "", pads: Array.from({ length: PADS }, newPad), pat: Array.from({ length: PATS }, newPat), cur: 0, level: 1, pan: 0, mute: false, solo: false, rack: [], sc: { src: -2, amt: 0, att: 0.01, rel: 0.25 }, synth: "", preset: 1, root: 48, gate: 0.5 });
  const newProject = () => ({ name: "Untitled", bpm: 120, swing: 0, g: Array.from({ length: G }, (_, i) => newGroup(i)), scenes: [{ name: "1", pat: new Array(G).fill(0) }], song: [], songOn: false, master: [], scMaster: -1, glitch: { on: false, blocks: [] }, mchain: [{ on: false, p: [] }, { on: false, p: [] }, { on: false, p: [] }], masterLevel: 1, limiter: true, ceiling: -1, limIn: 0 });

  // projektet som JSON (motorns och filens format) och tillbaka
  function toJson(P) {
    return JSON.stringify({ v: 1, name: P.name, bpm: P.bpm, swing: P.swing,
      groups: P.g.map((g) => ({ name: g.name, level: g.level, pan: g.pan, mute: g.mute, solo: g.solo, cur: g.cur, rack: g.rack, synth: g.synth, preset: g.preset, root: g.root, gate: g.gate, sc: { src: g.sc.src, amt: g.sc.amt, att: g.sc.att, rel: g.sc.rel },
        pads: g.pads.map((p) => ({ sid: p.sid, name: p.name, level: p.level, pan: p.pan, tune: p.tune, decay: p.decay, attack: p.attack, tone: p.tone, mode: p.mode, choke: p.choke, cut: p.cut, mute: p.mute, start: p.start, end: p.end, repeat: p.repeat == null ? -1 : p.repeat, zones: (p.zones || []).map((z) => ({ sid: z.sid, name: z.name, lo: z.lo, hi: z.hi, root: z.root, keyLo: z.keyLo, keyHi: z.keyHi, level: z.level, tune: z.tune })), samp: Object.fromEntries(Object.keys(SAMP).map((k) => [k, p[k] == null ? SAMP[k] : p[k]])) })),
        patterns: g.pat.map((pt) => { const steps = {}; pt.g.forEach((row, pi) => { const r = []; for (let s = 0; s < pt.bars * 16; s++) if (row[s]) { const t = row[s], x = [s, t[0], t[1] || 0, t[2] | 0, t[3] == null ? 100 : t[3], t[4] || 1, t[5] | 0]; while (x.length > 3 && x[x.length - 1] === [0, 0, 0, 0, 100, 1, 0][x.length - 1]) x.pop(); r.push(x); } if (r.length) steps[pi] = r; }); const mod = {}; (pt.mod || []).forEach((lanes, pi) => { const ls = []; lanes.forEach((ln, l) => { const v = []; for (let s = 0; s < pt.bars * 16; s++) if (ln.v[s] != null) v.push([s, Math.round(ln.v[s] * 254)]); if (v.length) ls.push({ k: ln.k, l, v }); }); if (ls.length) mod[pi] = ls; }); const o = { bars: pt.bars, steps }; if (Object.keys(mod).length) o.mod = mod; if ((pt.rowLen || []).some(Boolean)) o.rowLen = pt.rowLen.slice(); return o; }) })),
      scenes: P.scenes, song: P.song, songOn: P.songOn, mchain: P.mchain.map((c, i) => ({ id: ["ton", "tryck", "bredd"][i], on: c.on, p: c.p })), glitch: { on: !!P.glitch.on, blocks: P.glitch.blocks.map((b) => ({ s: b.s, fx: b.fx, len: b.len, slice: b.slice })) }, master: { rack: P.master, level: P.masterLevel, limiter: P.limiter, ceiling: P.ceiling, in: P.limIn, scMaster: P.scMaster } });
  }
  function fromJson(txt) {
    const o = JSON.parse(txt), P = newProject();
    P.name = o.name || "Untitled"; P.bpm = klamp(nm(o.bpm, 120), 20, 300); P.swing = klamp(nm(o.swing, 0), 0, 1);
    (o.groups || []).slice(0, G).forEach((go, gi) => {
      const g = P.g[gi]; g.name = go.name || ""; g.level = klamp(nm(go.level, 1), 0, 2); g.pan = klamp(nm(go.pan, 0), -1, 1); g.mute = !!go.mute; g.solo = !!go.solo; g.cur = klamp(go.cur | 0, 0, PATS - 1); g.rack = Array.isArray(go.rack) ? go.rack : [];
      const sc = go.sc || {}; g.sc = { src: klamp(nm(sc.src, -2), -4, 7), amt: klamp(nm(sc.amt, 0), 0, 1), att: klamp(nm(sc.att, 0.01), 0, 1), rel: klamp(nm(sc.rel, 0.25), 0.01, 4) };
      g.synth = SYNTHAR.includes(go.synth) ? go.synth : ""; g.preset = Math.max(0, go.preset | 0); g.root = klamp(nm(go.root, 48), 0, 112); g.gate = klamp(nm(go.gate, 0.5), 0.05, 4);
      (go.pads || []).slice(0, PADS).forEach((po, pi) => { if (!po) return; const p = g.pads[pi]; p.repeat = po.repeat == null ? -1 : po.repeat | 0; p.zones = (Array.isArray(po.zones) ? po.zones : []).slice(0, 32).map((z) => ({ sid: z.sid || "", name: z.name || "", lo: klamp(z.lo | 0 || 1, 1, 127), hi: klamp(z.hi == null ? 127 : z.hi | 0, 1, 127), root: klamp(z.root == null ? 60 : z.root | 0, 0, 127), keyLo: klamp(z.keyLo | 0, 0, 127), keyHi: klamp(z.keyHi == null ? 127 : z.keyHi | 0, 0, 127), level: klamp(nm(z.level, 1), 0, 2), tune: klamp(nm(z.tune, 0), -24, 24) })); const sm = po.samp || {}; for (const k in SAMP) p[k] = k === "ampOn" ? !!sm[k] : (sm[k] == null ? SAMP[k] : +sm[k]); Object.assign(p, { sid: po.sid || "", name: po.name || "", level: klamp(nm(po.level, 1), 0, 2), pan: klamp(nm(po.pan, 0), -1, 1), tune: klamp(nm(po.tune, 0), -24, 24), decay: klamp(nm(po.decay, 1), 0, 1), attack: klamp(nm(po.attack, 0), 0, 1), tone: klamp(nm(po.tone, 0), -1, 1), mode: klamp(po.mode | 0, 0, 2), choke: klamp(po.choke | 0, 0, 4), cut: po.cut !== false, mute: !!po.mute, start: klamp(nm(po.start, 0), 0, 1), end: klamp(nm(po.end, 1), 0, 1) }); });
      (go.patterns || []).slice(0, PATS).forEach((pv, k) => { const pt = g.pat[k]; pt.bars = [1, 2, 4, 8].includes(pv.bars | 0) ? pv.bars | 0 : klamp(pv.bars | 0, 1, 8); for (const pi in pv.steps || {}) { const row = pt.g[pi | 0]; if (!row) continue; for (const t of pv.steps[pi]) { const s = t[0] | 0; if (s >= 0 && s < 128) row[s] = [klamp(t[1] | 0, 1, 127), klamp(t[2] | 0, -50, 50), klamp(t[3] | 0, -24, 24), t[4] == null ? 100 : klamp(t[4] | 0, 0, 100), klamp(t[5] || 1, 1, 4), klamp(t[6] | 0, 0, 128)]; } } if (Array.isArray(pv.rowLen)) pt.rowLen = Array.from({ length: PADS }, (_, i) => klamp(pv.rowLen[i] | 0, 0, 128)); for (const pi in pv.mod || {}) { const lanes = pt.mod[pi | 0]; if (!lanes) continue; for (const lv of pv.mod[pi]) { const l = lv.l == null ? lanes.length : lv.l | 0; if (l < 0 || l > 2) continue; const ln = { k: klamp(lv.k | 0, 0, 11), v: new Array(128).fill(null) }; for (const t of lv.v || []) if (t[0] >= 0 && t[0] < 128) ln.v[t[0]] = klamp((t[1] | 0) / 254, 0, 1); lanes[l] = ln; } } });
    });
    if (Array.isArray(o.scenes) && o.scenes.length) P.scenes = o.scenes.map((s, i) => ({ name: s.name || String(i + 1), pat: Array.from({ length: G }, (_, k) => klamp((s.pat || [])[k] | 0, 0, PATS - 1)) }));
    if (Array.isArray(o.mchain)) o.mchain.slice(0, 3).forEach((c, i) => { P.mchain[i] = { on: !!c.on, p: Array.isArray(c.p) ? c.p.map(Number) : [] }; });
    P.song = Array.isArray(o.song) ? o.song.slice(0, 64).map((e) => ({ scene: klamp(e.scene | 0, 0, 63), bars: klamp(e.bars | 0 || 4, 1, 64) })) : []; P.songOn = !!o.songOn;
    const gl = o.glitch || {}; P.glitch = { on: !!gl.on, blocks: (Array.isArray(gl.blocks) ? gl.blocks : []).slice(0, 32).map((b) => ({ s: klamp(b.s | 0, 0, 15), fx: klamp(b.fx | 0, 1, 7), len: klamp(nm(b.len, 1), 0.25, 16), slice: klamp(nm(b.slice, 0.25), 0.0625, 4) })) };
    const m = o.master || {}; P.master = Array.isArray(m.rack) ? m.rack : []; P.masterLevel = klamp(nm(m.level, 1), 0, 2); P.scMaster = klamp(nm(m.scMaster, -1), -1, 7); P.limiter = m.limiter !== false; P.ceiling = klamp(nm(m.ceiling, -1), -3, 0); P.limIn = klamp(nm(m.in, 0), 0, 18);
    return P;
  }

  // ---------------------------------------------------------------------------------------- motorn
  const E = {
    cmd: (t, g, p, i, k, v, at) => nat("engine.cmd", { t, g: g | 0, p: p | 0, i: i | 0, k: k | 0, v: +v || 0, at: at || 0 }),
    play: () => E.cmd(0), stop: () => E.cmd(1), bpm: (v) => E.cmd(2, 0, 0, 0, 0, v), swing: (v) => E.cmd(3, 0, 0, 0, 0, v),
    hit: (g, p, vel, at, semis) => E.cmd(4, g, p, semis || 0, 0, vel, at), release: (g, p) => E.cmd(5, g, p),
    stepOn: (g, p, pat, step, on) => E.cmd(6, g, p, pat, step, on ? 1 : 0), stepVel: (g, p, pat, step, vel) => E.cmd(7, g, p, pat, step, vel), stepNudge: (g, p, pat, step, n) => E.cmd(8, g, p, pat, step, n), stepNote: (g, p, pat, step, n) => E.cmd(24, g, p, pat, step, n), stepProb: (g, p, pat, step, n) => E.cmd(25, g, p, pat, step, n), stepRoll: (g, p, pat, step, n) => E.cmd(26, g, p, pat, step, n), stepLen: (g, p, pat, step, n) => E.cmd(27, g, p, pat, step, n), modKey: (g, p, pat, lane, key) => E.cmd(28, g, p, pat, lane, key), modSet: (g, p, pat, lane, step, v) => E.cmd(29, g, p, pat, lane * 128 + step, v == null ? -1 : v), rowLen: (g, p, pat, n) => E.cmd(30, g, p, pat, 0, n), scTrig: (v) => E.cmd(31, 0, 0, 0, 0, v), gxHold: (src, mods, crush, slice, p) => E.cmd(32, src, mods, crush, 0, slice, Math.round((p || 0) * 1000)), gxFilter: (v) => E.cmd(33, 0, 0, 0, 0, v),
    padParam: (g, p, k, v) => E.cmd(9, g, p, 0, k, v), groupParam: (g, k, v) => E.cmd(10, g, 0, 0, k, v), pattern: (g, i) => E.cmd(11, g, 0, i), bars: (g, i, b) => E.cmd(12, g, 0, i, 0, b),
    scene: (i) => E.cmd(13, 0, 0, i), master: (k, v) => E.cmd(14, 0, 0, 0, k, v), chainOn: (i, on) => E.cmd(14, 0, 0, i, 4, on ? 1 : 0), chainParam: (i, k, v) => E.cmd(14, 0, k, i, 5, v), panic: () => E.cmd(15), clear: (g, i) => E.cmd(17, g, 0, i),
    repeat: (g, p, div, vel) => E.cmd(18, g, p, 0, div, vel), repeatOff: (g, p) => E.cmd(19, g, p), record: (on) => E.cmd(20, 0, 0, 0, 0, on ? 1 : 0),
    songSet: (i, scene, bars) => E.cmd(21, 0, 0, i, scene, bars), songLen: (n) => E.cmd(22, 0, 0, 0, 0, n), songOn: (on) => E.cmd(23, 0, 0, 0, 0, on ? 1 : 0),
    rack: (g, rack) => nat("engine.rack", { g, json: JSON.stringify(rack) }),
    pad: (g, p, id) => nat("engine.pad", { g, p, id }),
    synth: (g, synth, preset) => nat("engine.synth", { g, synth, preset }),
    load: async () => { await loadSamples(S.P); const r = await nat("engine.load", { json: toJson(S.P) }); if (!r || !r.ok) toast("The engine could not load the project"); },
  };
  const PK = { level: 0, pan: 1, tune: 2, decay: 3, attack: 4, tone: 5, mode: 6, choke: 7, cut: 8, mute: 9, start: 10, end: 11, ampOn: 12, ampA: 13, ampD: 14, ampS: 15, ampR: 16, fType: 17, fCut: 18, fRes: 19, fEnv: 20, fA: 21, fD: 22, fS: 23, fR: 24, lfoRate: 25, lfoShape: 26, lfoPitch: 27, lfoFilt: 28, lfoAmp: 29, velAmp: 30, velFilt: 31 }, GK = { level: 0, pan: 1, mute: 2, solo: 3, preset: 4, root: 5, gate: 6 }, MK = { level: 0, limiter: 1, ceiling: 2, in: 3, chainOn: 4, chainParam: 5, scMaster: 6 };
  async function loadSamples(P) {
    const ids = new Set(); P.g.forEach((g) => g.pads.forEach((p) => { if (p.sid) ids.add(p.sid); (p.zones || []).forEach((z) => { if (z.sid) ids.add(z.sid); }); }));
    await Promise.all([...ids].map(loadSample));
  }
  async function loadSample(id) {
    const m = S.lib.sounds.find((x) => x.id === id), key = id + ":" + (m ? m.u || 0 : 0);
    if (S.loaded.get(id) === key) return true;
    const r = await nat("sample.load", { id, v: String(m ? m.u || 0 : 0) });
    if (r && r.ok) { S.loaded.set(id, key); return true; }
    return false;
  }

  // ---------------------------------------------------------------------------------------- ändringar, ångra
  let undoT = 0, lastSnap = "";
  function snapshot() { const j = toJson(S.P); if (j === lastSnap) return; S.undo.push(lastSnap || j); if (S.undo.length > 60) S.undo.shift(); S.redo = []; lastSnap = j; }
  function changed(now) { S.dirty = true; $("#titel").classList.add("andrad"); clearTimeout(undoT); if (now) snapshot(); else undoT = setTimeout(snapshot, 400); clearTimeout(autoT); autoT = setTimeout(autospara, 1500); }
  // autospar till appens egen mapp (inte projektfilen): återställs vid nästa start om appen stängdes med osparade ändringar
  let autoT = 0; function autospara() { if (!S.dirty || S.info.selftest) return; nat("project.autosave", { json: toJson(S.P), path: S.path, name: S.P.name }); }
  async function restore(j) { if (!j) return; S.P = fromJson(j); lastSnap = j; S.g = klamp(S.g, 0, G - 1); await E.load(); ritaAllt(); }
  async function undo() { clearTimeout(undoT); snapshot(); const j = S.undo.pop(); if (!j || j === lastSnap) { if (S.undo.length) { S.redo.push(lastSnap); await restore(S.undo.pop()); } return; } S.redo.push(lastSnap); await restore(j); }
  async function redo() { const j = S.redo.pop(); if (!j) return; S.undo.push(lastSnap); await restore(j); }

  // ---------------------------------------------------------------------------------------- rattar (som i MASTER)
  const tillNorm = (d, v) => (d.log ? Math.log(v / d.min) / Math.log(d.max / d.min) : d.kurva ? Math.pow(Math.max(0, (v - d.min) / (d.max - d.min)), 1 / d.kurva) : (v - d.min) / (d.max - d.min));
  const franNorm = (d, x) => (d.log ? d.min * Math.pow(d.max / d.min, x) : d.kurva ? d.min + Math.pow(x, d.kurva) * (d.max - d.min) : d.min + x * (d.max - d.min));
  function vardeTxt(d, v) {
    if (typeof d.txt === "function") return d.txt(v);
    if (d.enhet === "Hz") return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + " k" : v.toFixed(0) + " Hz";
    if (d.enhet === "dB") return (v > 0 ? "+" : "") + v.toFixed(1) + " dB";
    if (d.enhet === "%") return (v * 100).toFixed(0) + " %";
    if (d.enhet === "st") return (v > 0 ? "+" : "") + v.toFixed(d.int ? 0 : 1);
    if (d.int) return String(Math.round(v));
    return v.toFixed(2);
  }
  function ratt(d, hamta, satt) {
    const r = el("div", "ratt");
    r.innerHTML = '<svg viewBox="-20 -20 40 40"><path class="sp"/><path class="vr"/><line class="vs" x1="0" y1="0" x2="0" y2="0"/><circle class="vp" r="2.2"/></svg>';
    const rv = el("div", "rv"), rn = el("div", "rn", d.namn); r.appendChild(rv); r.appendChild(rn);
    r.title = d.namn + "  \u00b7  drag up or down, Shift for fine, double-click to reset";
    const A0 = -225, A1 = 45, R = 15;
    const pkt = (a, rr) => [Math.cos((a * Math.PI) / 180) * rr, Math.sin((a * Math.PI) / 180) * rr];
    const bage = (a, b) => { if (b < a) [a, b] = [b, a]; const [x1, y1] = pkt(a, R), [x2, y2] = pkt(b, R); return `M${x1.toFixed(2)} ${y1.toFixed(2)}A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`; };
    $(".sp", r).setAttribute("d", bage(A0, A1));
    const tva = !d.log && d.min < 0 && d.max > 0;
    function rita() {
      const v = hamta(), x = klamp(tillNorm(d, v), 0, 1), a = A0 + x * (A1 - A0), fran = tva ? A0 + tillNorm(d, 0) * (A1 - A0) : A0;
      $(".vr", r).setAttribute("d", Math.abs(a - fran) < 0.5 ? "" : bage(fran, a));
      const [x1, y1] = pkt(a, 6), [x2, y2] = pkt(a, 11.5), [px, py] = pkt(a, R), vs = $(".vs", r), vp = $(".vp", r);
      vs.setAttribute("x1", x1); vs.setAttribute("y1", y1); vs.setAttribute("x2", x2); vs.setAttribute("y2", y2); vp.setAttribute("cx", px); vp.setAttribute("cy", py);
      rv.textContent = vardeTxt(d, v); r.classList.toggle("rord", Math.abs(v - d.std) > 1e-9);
    }
    let y0 = 0, x0 = 0; const svg = $("svg", r);
    const nytt = (x) => { let v = franNorm(d, x); if (d.int) v = Math.round(v); satt(v); rita(); };
    let pid = null;
    svg.onpointerdown = (e) => { try { svg.setPointerCapture(e.pointerId); } catch (x) {} pid = e.pointerId; y0 = e.clientY; x0 = tillNorm(d, hamta()); r.classList.add("drar"); e.preventDefault(); };
    svg.onpointermove = (e) => { if (pid !== e.pointerId) return; nytt(klamp(x0 + ((y0 - e.clientY) / 180) * (e.shiftKey ? 0.2 : 1), 0, 1)); };
    svg.onpointerup = svg.onpointercancel = (e) => { if (pid !== e.pointerId) return; pid = null; r.classList.remove("drar"); try { svg.releasePointerCapture(e.pointerId); } catch (x) {} changed(true); };
    svg.ondblclick = () => { satt(d.std); rita(); changed(true); };
    // hjulet ändrar inte rattar i sidopanelen (där vill man rulla panelen, inte råka vrida en ratt); i huvudet och nedre ytan fungerar det
    r.addEventListener("wheel", (e) => { if (r.closest("#sida")) return; e.preventDefault(); nytt(klamp(tillNorm(d, hamta()) - Math.sign(e.deltaY) * (d.steg ? d.steg / (d.max - d.min) : e.shiftKey ? 0.002 : 0.01), 0, 1)); changed(); }, { passive: false });   // steg: heltalsrattar hoppar en enhet per hjulsteg
    r.rita = rita; rita(); return r;
  }
  const dB = (v) => (v <= 0.0005 ? "-inf" : (20 * Math.log10(v) > 0 ? "+" : "") + (20 * Math.log10(v)).toFixed(1) + " dB");
  const lvl = { min: 0, max: 2, std: 1, txt: dB }, pan = { min: -1, max: 1, std: 0, txt: (v) => (Math.abs(v) < 0.005 ? "C" : (v < 0 ? "L" : "R") + Math.abs(v * 100).toFixed(0)) };

  // ---------------------------------------------------------------------------------------- effekter (SEQ.3:s bfx; de som passar trummor och grupper)
  const FX = [
    { t: "drumbus", n: "DRUM BUS", p: [["boom", 0, 1], ["punch", 0, 1], ["crunch", 0, 1], ["air", 0, 1], ["glue", 0, 1], ["mix", 0, 1]] },
    { t: "butter", n: "BUTTER", p: [["amount", 0, 1], ["boom", 0, 1], ["shack", 0, 1], ["punch", 0, 1], ["sustain", 0, 1], ["drive", 0, 1], ["glue", 0, 1], ["air", 0, 1], ["mix", 0, 1]] },
    { t: "punch", n: "PUNCH", p: [["punch", 0, 1], ["sustain", 0, 1], ["drive", 0, 1], ["sub", 0, 1], ["freq", 30, 120, "Hz"], ["clip", 0, 1]] },
    { t: "eq", n: "EQ", p: [["lf", 30, 300, "Hz", 1], ["lg", -12, 12, "dB"], ["lmf", 100, 2000, "Hz", 1], ["lmg", -12, 12, "dB"], ["hmf", 500, 8000, "Hz", 1], ["hmg", -12, 12, "dB"], ["hf", 2000, 16000, "Hz", 1], ["hg", -12, 12, "dB"], ["out", -12, 12, "dB"]] },
    { t: "hpf", n: "HIGH PASS", p: [["freq", 20, 2000, "Hz", 1], ["reso", 0, 1]] },
    { t: "lpf", n: "LOW PASS", p: [["freq", 200, 20000, "Hz", 1], ["reso", 0, 1]] },
    { t: "tape", n: "TAPE", p: [["drive", 0, 1], ["tone", 0, 1], ["wow", 0, 1], ["flutter", 0, 1], ["hiss", 0, 1], ["mix", 0, 1]] },
    { t: "lofi", n: "LOFI", p: [["noise", 0, 1], ["wobble", 0, 1], ["tone", 0, 1], ["drive", 0, 1], ["bits", 4, 16, "", 0, 1], ["mix", 0, 1]] },
    { t: "crush", n: "CRUSH", p: [["bits", 1, 16, "", 0, 1], ["rate", 1, 32, "", 0, 1], ["mix", 0, 1]] },
    { t: "overdrive", n: "OVERDRIVE", p: [["drive", 0, 1], ["tone", 0, 1], ["level", 0, 1], ["mix", 0, 1]] },
    { t: "distortion", n: "DISTORTION", p: [["drive", 0, 1], ["tone", 0, 1], ["level", 0, 1], ["mix", 0, 1]] },
    { t: "fold", n: "FOLD", p: [["drive", 0, 1], ["bias", 0, 1], ["tone", 0, 1], ["out", -24, 0, "dB"], ["mix", 0, 1]] },
    { t: "ott", n: "OTT", p: [["depth", 0, 1], ["time", 0, 1], ["up", 0, 1], ["down", 0, 1], ["out", -12, 12, "dB"]] },
    { t: "clipper", n: "CLIPPER", p: [["drive", 0, 12, "dB"], ["ceiling", -6, 0, "dB"], ["soft", 0, 1], ["mix", 0, 1]] },
    { t: "plate", n: "PLATE", p: [["decay", 0, 1], ["damp", 0, 1], ["tone", 0, 1], ["mix", 0, 1]] },
    { t: "hall", n: "HALL", p: [["decay", 0.5, 10, "s", 1], ["damp", 0, 1], ["mix", 0, 1]] },
    { t: "room", n: "ROOM", p: [["decay", 0.1, 2, "s", 1], ["damp", 0, 1], ["early", 0, 1], ["mix", 0, 1]] },
    { t: "pingpong", n: "PING PONG", p: [["time", 0, 1], ["feedback", 0, 0.95], ["tone", 500, 10000, "Hz", 1], ["width", 0, 1], ["mix", 0, 1]] },
    { t: "tapeecho", n: "TAPE ECHO", p: [["time", 0, 1], ["feedback", 0, 0.95], ["wow", 0, 1], ["tone", 500, 10000, "Hz", 1], ["drive", 0, 1], ["mix", 0, 1]] },
    { t: "chorus", n: "CHORUS", p: [["rate", 0.05, 5, "Hz", 1], ["depth", 0, 1], ["width", 0, 1], ["mix", 0, 1]] },
    { t: "phaser", n: "PHASER", p: [["rate", 0.05, 5, "Hz", 1], ["depth", 0, 1], ["feedback", 0, 0.9], ["mix", 0, 1]] },
    { t: "autofilter", n: "AUTO FILTER", p: [["rate", 0.05, 10, "Hz", 1], ["freq", 100, 8000, "Hz", 1], ["depth", 0, 1], ["reso", 0, 6], ["mix", 0, 1]] },
    { t: "grain", n: "GRAIN", p: [["size", 20, 400, "ms"], ["density", 2, 40, "", 0, 1], ["spread", 0, 1], ["pitch", -12, 12, "st", 0, 1], ["mix", 0, 1]] },
  ];
  const fxDef = (t) => FX.find((f) => f.t === t);
  let fxId = 0, FXSTD = {};   // motorns standardvärden per effekt (hämtas vid start)
  function nyFx(t) { const d = fxDef(t), e = { id: "f" + Date.now().toString(36) + (fxId++), type: t, on: true, p: {} }; (d ? d.p : []).forEach(([k, mn, mx]) => { e.p[k] = klamp(nm((FXSTD[t] || {})[k], (mn + mx) / 2), mn, mx); }); return e; }

  // ---------------------------------------------------------------------------------------- bibliotek
  async function laddaLib() {
    const l = await nat("lib.list"); if (!l) return;
    S.lib = { sounds: l.sounds || [], kits: l.kits || [], types: l.types || [], root: l.root || "", exists: !!l.exists };
    const sel = $("#typ"); sel.innerHTML = '<option value="">ALL TYPES</option>'; S.lib.types.forEach((t) => { const o = el("option", "", t.toUpperCase()); o.value = t; sel.appendChild(o); });
    $("#libRoot").textContent = S.lib.root; ritaLista();
  }
  function ritaLista() {
    const L = $("#lista"); L.innerHTML = "";
    if (!S.lib.exists || S.lib.empty) { const t = el("div", "", ""); t.id = "tomLib"; t.innerHTML = (S.lib.exists ? "THIS BLONDA SOUNDS FOLDER IS EMPTY" : "NO BLONDA SOUNDS LIBRARY FOUND") + "<br>Press FOLDER below and choose the folder you use in the SOUNDS app" + (S.lib.icloud ? " \u2013 it looks like it is <b>iCloud Drive \u203a BLONDA SOUNDS</b>." : " (usually iCloud Drive \u203a BLONDA SOUNDS, or Music \u203a BLONDA SOUNDS)."); const k = el("button", "kn", "FOLDER\u2026"); k.onclick = valjMapp; t.appendChild(el("br")); t.appendChild(k); L.appendChild(t); if (!S.lib.exists) return; }
    const q = S.q.trim().toLowerCase();
    if (S.tab === "kits") {
      const kits = S.lib.kits.filter((k) => !q || (k.name || "").toLowerCase().includes(q));
      if (!kits.length) { const t = el("div", "", "NO KITS"); t.id = "tomLib"; L.appendChild(t); }
      kits.forEach((k) => { const b = el("button", "lj kit"); b.appendChild(el("span", "n", k.name)); b.appendChild(el("span", "i", (k.pads || []).filter(Boolean).length + " PADS")); b.onclick = () => laddaKit(k); L.appendChild(b); });
      return;
    }
    const ljud = S.lib.sounds.filter((m) => (!S.typ || m.type === S.typ) && (!q || (m.name || "").toLowerCase().includes(q) || (m.tags || []).join(" ").toLowerCase().includes(q)));
    if (!ljud.length) { const t = el("div", "", "NO SOUNDS"); t.id = "tomLib"; L.appendChild(t); }
    ljud.slice(0, 600).forEach((m) => {
      const b = el("button", "lj" + (m.local === false ? " moln" : "") + (S.sel === m.id ? " on" : "")); b.dataset.id = m.id;
      b.appendChild(el("span", "n", m.name || m.id));
      b.appendChild(el("span", "i", [m.type, m.key, m.bpm ? Math.round(m.bpm) + " BPM" : ""].filter(Boolean).join(" \u00b7 ").toUpperCase()));
      // som SOUNDS: klick = välj och lyssna (klick igen = tyst), dubbelklick eller pilknappen = till vald pad; dra till en pad går också
      b.onclick = (e) => { if (e.target.closest(".till")) return; if (S.sel === m.id && S.lyssnar) { S.lyssnar = false; nat("sample.preview.stop"); b.classList.remove("spelar"); return; } S.sel = m.id; S.lyssnar = true; $$("#lista .lj").forEach((x) => x.classList.toggle("on", x.dataset.id === m.id)); $$("#lista .lj.spelar").forEach((x) => x.classList.remove("spelar")); b.classList.add("spelar"); nat("sample.preview", { id: m.id }).then((r) => { if (r && r.dur) setTimeout(() => { if (S.sel === m.id) { S.lyssnar = false; b.classList.remove("spelar"); } }, Math.min(r.dur, 30) * 1000); }); };
      b.ondblclick = () => tilldela(m); const till = el("button", "till", "\u2192 PAD"); till.title = "Load into the selected pad"; till.onclick = (e) => { e.stopPropagation(); tilldela(m); }; b.appendChild(till); b.draggable = true; b.ondragstart = (e) => { e.dataTransfer.setData("text/seq4-sound", m.id); e.dataTransfer.effectAllowed = "copy"; };
      if (m.id.startsWith("local:")) b.oncontextmenu = (e) => { e.preventDefault(); meny(e, [["RENAME", () => namnge("Sound", m.name, async (n) => { await nat("own.rename", { id: m.id, name: n }); S.P.g.forEach((g) => g.pads.forEach((p) => { if (p.sid === m.id) p.name = n; })); await laddaLib(); ritaPads(); ritaRader(); })], ["DELETE", async () => { if (!confirm("Delete \u201c" + m.name + "\u201d? Pads using it go silent.")) return; await nat("own.remove", { id: m.id }); S.P.g.forEach((g) => g.pads.forEach((p) => { if (p.sid === m.id) { p.sid = ""; p.name = ""; } })); S.loaded.delete(m.id); await laddaLib(); ritaPads(); ritaRader(); ritaPanel(); }], ["SHOW FOLDER", () => nat("own.reveal")]]); };
      L.appendChild(b);
    });
  }
  async function tilldela(m, g = S.g, p = S.pad) {
    S.sel = m.id; S.lyssnar = false; nat("sample.preview.stop"); $$("#lista .lj").forEach((b) => { b.classList.toggle("on", b.dataset.id === m.id); b.classList.remove("spelar"); });
    const ok = await loadSample(m.id);
    if (!ok) { toast("Could not read \u201c" + (m.name || m.id) + "\u201d. If it is in iCloud it is being downloaded; try again in a moment."); laddaLib(); return; }
    const pad = S.P.g[g].pads[p]; pad.sid = m.id; pad.name = m.name || m.id;
    await E.pad(g, p, m.id); E.hit(g, p, 1); changed(true); ritaPads(); ritaPanel(); ritaRader();
  }
  async function laddaKit(k) {
    const g = GR();
    for (let i = 0; i < PADS; i++) {
      const kp = (k.pads || [])[i], pad = g.pads[i];
      if (!kp || !kp.s) { Object.assign(pad, newPad()); await E.pad(S.g, i, ""); continue; }
      const m = S.lib.sounds.find((x) => x.id === kp.s);
      Object.assign(pad, newPad(), { sid: kp.s, name: m ? m.name : kp.s, level: klamp(Math.pow(10, (+kp.vol || 0) / 20), 0, 2), tune: klamp(+kp.pit || 0, -24, 24), pan: klamp(+kp.pan || 0, -1, 1), mode: kp.mode === "hold" ? 1 : kp.mode === "loop" ? 2 : 0, choke: klamp(kp.choke | 0, 0, 4) });
      if (m) await loadSample(m.id);
      await E.pad(S.g, i, m ? m.id : "");
      for (const key of ["level", "pan", "tune", "mode", "choke"]) E.padParam(S.g, i, PK[key], pad[key]);
    }
    if (!g.name) g.name = k.name;
    changed(true); ritaAllt(); toast("Loaded kit \u201c" + k.name + "\u201d into group " + NAMES[S.g]);
  }

  // ---------------------------------------------------------------------------------------- grupper, pads, mönster, scener
  function ritaGrupper() {
    const W = $("#grupper"); W.innerHTML = "";
    S.P.g.forEach((g, i) => {
      const b = el("button", "grp" + (i === S.g ? " on" : "") + (g.mute ? " mute" : "") + (g.solo ? " solo" : "")); b.appendChild(el("span", "m")); b.appendChild(el("span", "", NAMES[i]));
      if (g.name) b.appendChild(el("span", "nm", g.name)); const m = el("i"); m.appendChild(el("b")); b.appendChild(m);
      b.onclick = () => { S.g = i; S.pad = klamp(S.pad, 0, PADS - 1); ritaAllt(); };
      b.ondblclick = () => namnge("Group " + NAMES[i], g.name, (n) => { g.name = n; changed(true); ritaGrupper(); ritaPanel(); });
      b.oncontextmenu = (e) => { e.preventDefault(); meny(e, [["MUTE " + (g.mute ? "OFF" : "ON"), () => { g.mute = !g.mute; E.groupParam(i, GK.mute, g.mute); changed(true); ritaGrupper(); ritaPanel(); }], ["SOLO " + (g.solo ? "OFF" : "ON"), () => { g.solo = !g.solo; E.groupParam(i, GK.solo, g.solo); changed(true); ritaGrupper(); ritaPanel(); }], ["RENAME", () => b.ondblclick()], ["CLEAR GROUP", () => { S.P.g[i] = newGroup(i); changed(true); E.load(); ritaAllt(); }]]); };
      W.appendChild(b);
    });
  }
  // pads: 16 SOUNDS (ett ljud per pad), VELOCITY (den valda paden i 16 anslag) eller KEYS (den valda paden i 16 halvtoner)
  const VELS = [8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 104, 112, 120, 127];
  const TON = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  function ritaPads() {
    const W = $("#pads"); W.innerHTML = "";
    ORD.forEach((pi) => {
      const lage = S.padLage, p = lage === "pads" ? GR().pads[pi] : PAD(), vald = lage === "pads" ? pi === S.pad : false;
      const b = el("button", "pad" + (vald ? " on" : "") + (p.sid ? "" : " tom") + (p.mute ? " mute" : "")); b.dataset.pad = pi; b.style.setProperty("--pc", PALETT[pi % 16]);
      b.appendChild(el("span", "nr", String(pi + 1))); b.appendChild(el("span", "tg", KEYS[ORD.indexOf(pi)]));
      if (lage === "vel") b.appendChild(el("span", "ton", "VEL " + VELS[pi]));
      if (lage === "keys") b.appendChild(el("span", "ton", TON[pi % 12] + (pi >= 12 ? "+1" : "") + "  " + (pi ? "+" + pi : "0")));
      const syn = GR().synth; if (syn && lage === "pads") { const n = GR().root + pi; b.appendChild(el("span", "nm", TON[n % 12] + (Math.floor(n / 12) - 1))); b.classList.remove("tom"); } else b.appendChild(el("span", "nm", p.name || "\u2013"));
      b.onpointerdown = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} if (lage === "pads") S.pad = pi; padNer(pi); if (lage === "pads") ritaPadVal(); };
      b.onpointerup = () => padUpp(pi); b.onpointercancel = () => padUpp(pi);
      if (lage === "pads") {
        b.ondragover = (e) => { if (e.dataTransfer.types.includes("text/seq4-sound") || e.dataTransfer.types.includes("Files")) { e.preventDefault(); b.classList.add("mal"); } };
        b.ondragleave = () => b.classList.remove("mal");
        b.ondrop = (e) => { e.preventDefault(); b.classList.remove("mal"); const id = e.dataTransfer.getData("text/seq4-sound"), m = S.lib.sounds.find((x) => x.id === id); if (m) { S.pad = pi; tilldela(m, S.g, pi); } else if (e.dataTransfer.files && e.dataTransfer.files[0]) slappFil(e.dataTransfer.files[0], S.g, pi); };
        b.oncontextmenu = (e) => { e.preventDefault(); S.pad = pi; ritaPadVal(); meny(e, [["EMPTY PAD", tomPad], [p.mute ? "UNMUTE" : "MUTE", () => sattPad("mute", !p.mute)], ["COPY PAD", () => { S.klippPad = JSON.parse(JSON.stringify(p)); }], ["PASTE PAD", () => { if (!S.klippPad) return; Object.assign(p, S.klippPad); tilldelaKopia(pi); }], ["CHOP · 16 EQUAL", () => chop(pi, null)], ["CHOP · 8 EQUAL", () => chop(pi, 8)], ["CHOP · BY TRANSIENTS", () => chop(pi, "transients")], ["CHOP · TO STEPS (THIS PAD)", () => chopSteg(pi, null)], ["CHOP · TRANSIENTS TO STEPS", () => chopSteg(pi, "transients")]]); };
      }
      W.appendChild(b);
    });
  }
  // ett tryck: vilken pad som faktiskt spelas, med vilket anslag och vilken tonhöjd, beror på pad-läget
  const padHit = (pi, vel) => (S.padLage === "vel" ? { p: S.pad, vel: VELS[pi] / 127, semis: 0 } : S.padLage === "keys" ? { p: S.pad, vel: vel == null ? 1 : vel, semis: pi } : { p: pi, vel: vel == null ? 1 : vel, semis: 0 });
  function padNer(pi, vel) {
    const h = padHit(pi, vel); if (!GR().synth && !GR().pads[h.p].sid) return;
    // note repeat per pad (som SEQ.3): padens egen inställning gäller före REPEAT-raden
    const rep = GR().pads[h.p].repeat != null && GR().pads[h.p].repeat >= 0 ? GR().pads[h.p].repeat : S.repeat; if (rep >= 0) E.repeat(S.g, h.p, rep, h.vel); else E.hit(S.g, h.p, h.vel, 0, h.semis);
    lys(S.g, h.p);
  }
  function padUpp(pi) { const h = padHit(pi); const rep = GR().pads[h.p].repeat != null && GR().pads[h.p].repeat >= 0 ? GR().pads[h.p].repeat : S.repeat; if (rep >= 0) E.repeatOff(S.g, h.p); if (GR().synth || GR().pads[h.p].mode) E.release(S.g, h.p); }
  function slaPad(pi, vel) { padNer(pi, vel); }
  // chop: ljudet på paden delas i bitar som läggs på pads från pad 1 och uppåt (samma ljud, olika utsnitt)
  async function chop(pi, hur) {
    const src = GR().pads[pi]; if (!src.sid) return toast("The pad is empty");
    let gr = [];
    if (hur === "transients") { const r = await nat("sample.onsets", { id: src.sid, max: 16 }); if (!r || !r.ok || !r.onsets.length) return toast("No transients found"); gr = r.onsets; }
    else { const n = hur || 16; for (let i = 0; i < n; i++) gr.push(i / n); }
    const kopia = JSON.parse(JSON.stringify(src));
    for (let i = 0; i < 16; i++) {
      const p = GR().pads[i];
      if (i < gr.length) { Object.assign(p, kopia, { start: gr[i], end: i + 1 < gr.length ? gr[i + 1] : 1, name: (kopia.name || "Slice") + " " + (i + 1), cut: true, choke: 1, zones: [] }); await E.pad(S.g, i, p.sid); for (const k in PK) E.padParam(S.g, i, PK[k], +p[k]); }
    }
    S.pad = 0; changed(true); ritaPads(); ritaRader(); ritaPanel(); toast("Chopped into " + gr.length + " pads");
  }
  // CHOP i en enda pad: skivorna blir steg i mönstret på samma pad (ett steg per skiva, i ordning) med START/END-modulation per steg,
  // så att hela loopen spelas uppdelad från en pad och kan arrangeras om genom att flytta stegen eller ändra fälten. Raden får skivornas antal som längd.
  async function chopSteg(pi, hur) {
    const src = GR().pads[pi]; if (!src.sid) return toast("The pad is empty");
    let gr = [];
    if (hur === "transients") { const r = await nat("sample.onsets", { id: src.sid, max: 16 }); if (!r || !r.ok || !r.onsets.length) return toast("No transients found"); gr = r.onsets; }
    else { for (let i = 0; i < 16; i++) gr.push(i / 16); }
    const pt = PT(), n = Math.min(gr.length, pt.bars * 16); if (!pt.mod) pt.mod = Array.from({ length: PADS }, () => []);
    pt.mod[pi] = [{ k: PK.start, v: new Array(128).fill(null) }, { k: PK.end, v: new Array(128).fill(null) }];
    E.modKey(S.g, pi, GR().cur, 0, PK.start); E.modKey(S.g, pi, GR().cur, 1, PK.end); E.modKey(S.g, pi, GR().cur, 2, 0);
    for (let s = 0; s < pt.bars * 16; s++) if (pt.g[pi][s]) sattSteg(pi, s, false);
    for (let i = 0; i < n; i++) { const a = gr[i], b = i + 1 < gr.length ? gr[i + 1] : 1; sattSteg(pi, i, true); pt.mod[pi][0].v[i] = a; pt.mod[pi][1].v[i] = b; E.modSet(S.g, pi, GR().cur, 0, i, a); E.modSet(S.g, pi, GR().cur, 1, i, b); }
    pt.rowLen = pt.rowLen || new Array(PADS).fill(0); pt.rowLen[pi] = n >= pt.bars * 16 ? 0 : n; E.rowLen(S.g, pi, GR().cur, pt.rowLen[pi]);
    if (src.mode === 0) { src.mode = 1; E.padParam(S.g, pi, PK.mode, 1); }   // HOLD så att skivan spelar hela vägen till END
    src.start = 0; src.end = 1; E.padParam(S.g, pi, PK.start, 0); E.padParam(S.g, pi, PK.end, 1);
    S.pad = pi; S.lane = "start"; changed(true); ritaAllt(); toast("Chopped into " + n + " steps on pad " + (pi + 1));
  }
  window.__chopSteg = chopSteg;
  async function tilldelaKopia(pi) { const p = GR().pads[pi]; if (p.sid) await loadSample(p.sid); await E.pad(S.g, pi, p.sid); for (const k in PK) E.padParam(S.g, pi, PK[k], +p[k]); changed(true); ritaPads(); ritaPanel(); ritaRader(); }
  function ritaPadVal() { $$("#pads .pad").forEach((b) => b.classList.toggle("on", +b.dataset.pad === S.pad)); $$("#gridRader button").forEach((b, i) => b.classList.toggle("on", i === S.pad)); ritaPanel(); }
  function slaPad(pi, vel) { if (!GR().pads[pi].sid) return; E.hit(S.g, pi, vel); lys(S.g, pi); }
  const lysT = new Map();
  function lys(g, pi) { if (g !== S.g) return; const b = $(`#pads .pad[data-pad="${pi}"]`); if (!b) return; b.classList.add("lit"); clearTimeout(lysT.get(pi)); lysT.set(pi, setTimeout(() => b.classList.remove("lit"), 90)); }
  // sample-editorn (som Maschines Edit): varje knapp gör ett nytt eget ljud av padens ljud (med utsnittet som område) och lägger det på paden.
  // SOUNDS-biblioteket rörs aldrig; det nya ljudet hamnar i SEQ.4:s egen mapp (typ SEQ.4) och kan användas som vilket ljud som helst.
  $("#editRad").onclick = async (e) => {
    const b = e.target.closest("button"); if (!b) return; const p = PAD(); if (!p.sid) return toast("Empty pad");
    const op = b.dataset.op, namn = (p.name || "Sound").replace(/ \((truncate|norm|reverse|fade in|fade out|silence)\)$/i, "") + " (" + b.textContent.toLowerCase() + ")";
    b.disabled = true; const r = await nat("sample.process", { id: p.sid, op, start: p.start, end: p.end, name: namn }); b.disabled = false;
    if (!r || !r.ok) return toast(r && r.error ? r.error : "Could not edit the sound");
    await laddaLib(); const m = S.lib.sounds.find((x) => x.id === r.sound.id) || r.sound; const ok = await loadSample(m.id); if (!ok) return toast("Could not load the edited sound");
    p.sid = m.id; p.name = m.name || namn; if (op === "truncate") { p.start = 0; p.end = 1; E.padParam(S.g, S.pad, PK.start, 0); E.padParam(S.g, S.pad, PK.end, 1); }
    await E.pad(S.g, S.pad, m.id); vagC.delete(m.id); E.hit(S.g, S.pad, 1); changed(true); ritaPads(); ritaPanel(); ritaRader(); toast(b.textContent + " \u2192 new sound on the pad");
  };
  function tomPad() { const p = PAD(); Object.assign(p, newPad()); E.pad(S.g, S.pad, ""); for (const k in PK) E.padParam(S.g, S.pad, PK[k], +p[k]); changed(true); ritaPads(); ritaPanel(); ritaRader(); }
  function sattPad(k, v) { const p = PAD(); p[k] = v; E.padParam(S.g, S.pad, PK[k], +v); changed(k === "mode" || k === "choke" || k === "cut" || k === "mute"); if (k === "mute") { ritaPads(); } ritaVal(); }

  function ritaPatRad() {
    const g = GR(), V = $("#patVal"); V.innerHTML = "";
    for (let i = 0; i < PATS; i++) { const har = g.pat[i].g.some((row) => row.some(Boolean)); const b = el("button", (i === g.cur ? "on" : "") + (har ? " har" : ""), String(i + 1)); b.onclick = () => valjPattern(i); V.appendChild(b); }
    $$("#bars button").forEach((b) => b.classList.toggle("on", +b.dataset.b === PT().bars));
    const Sc = $("#scener"); Sc.innerHTML = "";
    S.P.scenes.forEach((s, i) => { const b = el("button", "kn" + (S.scen === i ? " on" : ""), s.name); b.onclick = () => startaScen(i); b.oncontextmenu = (e) => { e.preventDefault(); meny(e, [["UPDATE FROM CURRENT", () => { s.pat = S.P.g.map((g) => g.cur); changed(true); }], ["RENAME", () => namnge("Scene", s.name, (n) => { s.name = n; changed(true); ritaPatRad(); })], ["DELETE", () => { if (S.P.scenes.length > 1) { S.P.scenes.splice(i, 1); if (S.scen === i) S.scen = -1; changed(true); E.load(); ritaPatRad(); } }]]); }; Sc.appendChild(b); });
    const add = el("button", "kn", "+"); add.title = "New scene from the patterns playing now"; add.onclick = () => { S.P.scenes.push({ name: String(S.P.scenes.length + 1), pat: S.P.g.map((g) => g.cur) }); changed(true); E.load(); ritaPatRad(); }; Sc.appendChild(add);
  }
  function valjPattern(i) { const g = GR(); g.cur = i; S.scen = -1; E.pattern(S.g, i); changed(true); ritaPatRad(); ritaRader(); ritaGrid(); }
  function startaScen(i) { S.scen = i; S.P.scenes[i].pat.forEach((p, gi) => { S.P.g[gi].cur = p; }); E.scene(i); changed(true); ritaPatRad(); ritaRader(); ritaGrid(); ritaArr(); }
  function ritaRader() {
    const R = $("#gridRader"); R.innerHTML = "";
    GR().pads.forEach((p, i) => { const har = PT().g[i].some(Boolean); const b = el("button", (i === S.pad ? "on" : "") + (har ? " har" : "")); b.style.setProperty("--pc", PALETT[i % 16]); b.appendChild(el("span", "nr", String(i + 1))); b.appendChild(el("span", "", p.name || "\u2013")); b.onclick = () => { S.pad = i; slaPad(i, 1); ritaPadVal(); }; R.appendChild(b); });
  }

  // stegrutnätet: rad = pad, kolumn = steg. Klick = av/på, drag = måla, shift-klick = anslag i steg (127 → 100 → 80 → 60), alt-drag = nudge,
  // cmd/ctrl-drag upp/ner = tonhöjd per steg (−24..24 halvtoner, visas som +7 / −5 i cellen; spelar sampel i annan hastighet och synthar i annan ton).
  const grid = { c: null, g: null, w: 0, h: 0, cw: 0, rh: 0, drar: null, takt: 0 };
  // smal skärm (hopfälld iPhone Duo): rutnätet visar en takt i taget (16 steg); takten följer spelhuvudet och kan väljas i BAR-segmentet
  const smal = () => window.innerWidth <= 700;
  function ritaTaktVal() { const W = $("#taktVal"), b = PT().bars; if (grid.takt >= b) grid.takt = 0; if (W.childElementCount !== b) { W.innerHTML = ""; for (let i = 0; i < b; i++) { const k = el("button", "", String(i + 1)); k.onclick = () => { grid.takt = i; grid.folj = false; ritaGrid(); }; W.appendChild(k); } } Array.from(W.children).forEach((k, i) => k.classList.toggle("on", i === grid.takt)); }
  function duk(c) { const r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); return [g, r.width, r.height]; }
  const farg = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  // rutnätet ritas som DOM (inte canvas): celler i ett CSS-grid, en prick per steg vars storlek följer anslaget och som
  // förskjuts med nudge; spelhuvudet är en kolumn som flyttas. Byggs om bara när mönstret byter form; annars uppdateras cellerna.
  const gridDom = { n: 0, celler: [], huvud: null, kol: -1, off: 0, rad: [], rest: [] };
  const rowLenNu = (pt, r) => (pt.rowLen && pt.rowLen[r]) ? Math.min(pt.rowLen[r], pt.bars * 16) : pt.bars * 16;
  // ---- piano roll: rader = halvtoner +12..−12 kring padens ton (synthgrupp: notnamn från ROOT + padens tangent), kolumner = steg (samma takt-sida som rutnätet).
  // Ett steg kan bara ha en ton per pad (det är stegets note-fält), så en ny ton i en kolumn flyttar den befintliga. Block = längd i steg (0 = ett steg).
  // Klick i tom cell = nytt steg med den tonen; klick på block = välj (och STEP-raden visar det); dra block upp/ner = ton, höger kant = längd; dubbelklick = ta bort.
  const NOTN = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  const rollDom = { n: 0, celler: [], huvud: null, kol: -1 };
  S.vy = "grid";
  function ritaRoll() {
    const R = $("#rollRuta"), Rr = $("#rollRader"), pt = PT(), g = GR(), n = gridDom.n, off = gridDom.off, row = pt.g[S.pad] || []; R.style.setProperty("--pc", PALETT[S.pad % 16]);
    if (Rr.childElementCount !== 25 || Rr.dataset.g !== String(S.g) + ":" + S.pad) { Rr.innerHTML = ""; Rr.dataset.g = S.g + ":" + S.pad; for (let i = 0; i < 25; i++) { const semi = 12 - i; const midi = g.synth ? g.root + S.pad + semi : null; const sp = el("span", (midi != null ? (midi % 12 === 0 ? " c" : [1, 3, 6, 8, 10].includes(midi % 12) ? " sv" : "") : (semi === 0 ? " c" : ""))); sp.textContent = midi != null ? NOTN[midi % 12] + (Math.floor(midi / 12) - 1) : (semi > 0 ? "+" : "") + semi; Rr.appendChild(sp); } }
    if (rollDom.n !== n || !rollDom.huvud || !R.contains(rollDom.huvud)) {
      R.innerHTML = ""; rollDom.celler = []; rollDom.n = n; rollDom.kol = -1;
      const yta = el("div", "ry"); for (let i = 0; i < 25; i++) { const semi = 12 - i, midi = g.synth ? g.root + S.pad + semi : semi, rr = el("div", "rr" + (g.synth && [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12) ? " sv" : "")); rr.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`; for (let st = 0; st < n; st++) { const gg = off + st, c = el("div", "rc" + (gg % 16 === 0 ? " takt" : gg % 4 === 0 ? " fj" : "")); c.dataset.r = i; c.dataset.s = st; rr.appendChild(c); } yta.appendChild(rr); rollDom.celler.push(rr); }
      R.appendChild(yta);
      const lin = el("div", "gl"); lin.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`; for (let st = 0; st < n; st++) { const gg = off + st; lin.appendChild(el("span", gg % 16 === 0 ? "takt" : gg % 4 === 0 ? "fj" : "", gg % 4 === 0 ? (Math.floor(gg / 16) + 1) + "." + (Math.floor(gg / 4) % 4 + 1) : "")); } R.appendChild(lin);
      rollDom.huvud = el("div", "gh"); rollDom.huvud.style.width = (100 / n) + "%"; R.appendChild(rollDom.huvud);
    }
    $$("#rollRuta .rnot").forEach((x) => x.remove());
    for (let st = 0; st < n; st++) { const gg = off + st, v = row[gg]; if (!v) continue; const semi = klamp(v[2] | 0, -12, 12), i = 12 - semi, len = Math.max(1, v[5] | 0); const b = el("div", "rnot" + (S.steg && S.steg.r === S.pad && S.steg.s === gg ? " sel" : "")); b.style.left = (st * 100 / n) + "%"; b.style.width = (Math.min(len, n - st) * 100 / n) + "%"; b.style.setProperty("--s", (v[0] / 127).toFixed(2)); b.dataset.s = gg; b.appendChild(el("div", "h")); rollDom.celler[i].appendChild(b); }
    const kol = S.playing ? Math.floor(S.phase) % (pt.bars * 16) - off : -1; rollDom.huvud.style.display = kol < 0 || kol >= n ? "none" : "block"; rollDom.huvud.style.left = (kol * 100 / n) + "%";
    // noten som spelar just nu lyser, och dess tangent i pianot
    const spel = kol >= 0 ? row[off + kol] : null; $$("#rollRuta .rnot.nu").forEach((x) => x.classList.remove("nu")); $$("#rollRader span.nu").forEach((x) => x.classList.remove("nu"));
    if (spel) { const i = 12 - klamp(spel[2] | 0, -12, 12); const b = rollDom.celler[i] && rollDom.celler[i].querySelector(`.rnot[data-s="${off + kol}"]`); if (b) b.classList.add("nu"); if (Rr.children[i]) Rr.children[i].classList.add("nu"); }
  }
  { const R = $("#rollRuta"); let d = null;
    const pos = (e) => { const r = R.getBoundingClientRect(), n = rollDom.n || 16; return { s: klamp(Math.floor((e.clientX - r.left) / r.width * n), 0, n - 1), i: klamp(Math.floor((e.clientY - r.top - 16) / ((r.height - 16) / 25)), 0, 24), cw: r.width / n, rh: (r.height - 16) / 25 }; };
    R.onpointerdown = (e) => { e.preventDefault(); try { R.setPointerCapture(e.pointerId); } catch (x) {} const p = pos(e), pt = PT(), row = pt.g[S.pad], blk = e.target.closest(".rnot");
      if (blk) { const gg = +blk.dataset.s, st = row[gg]; if (!st) return; const nu = performance.now(); const hand = e.target.classList.contains("h"); if (!hand && R.sistTapp && R.sistTapp.gg === gg && nu - R.sistTapp.t < 400) { R.sistTapp = null; sattSteg(S.pad, gg, false); S.steg = null; changed(true); ritaRoll(); ritaGrid(); ritaRader(); ritaPatRad(); ritaSteg(); return; } R.sistTapp = hand ? null : { gg, t: nu }; S.steg = { r: S.pad, s: gg }; d = { pid: e.pointerId, gg, st, hand: e.target.classList.contains("h"), x0: e.clientX, y0: e.clientY, n0: st[2] | 0, l0: Math.max(1, st[5] | 0), cw: p.cw, rh: p.rh, moved: false }; ritaRoll(); ritaSteg(); return; }
      const gg = gridDom.off + p.s, semi = 12 - p.i; if (!row[gg]) { sattSteg(S.pad, gg, true); } row[gg][2] = semi; E.stepNote(S.g, S.pad, GR().cur, gg, semi); S.steg = { r: S.pad, s: gg }; d = { pid: e.pointerId, gg, st: row[gg], hand: false, x0: e.clientX, y0: e.clientY, n0: semi, l0: Math.max(1, row[gg][5] | 0), cw: p.cw, rh: p.rh, moved: true, ny: true }; E.hit(S.g, S.pad, row[gg][0] / 127); changed(); ritaRoll(); ritaGrid(); ritaRader(); ritaPatRad(); ritaSteg(); };
    R.onpointermove = (e) => { if (!d || d.pid !== e.pointerId) return; const dx = e.clientX - d.x0, dy = e.clientY - d.y0; if (!d.moved && Math.abs(dx) < 4 && Math.abs(dy) < 4) return; d.moved = true; R.sistTapp = null;
      if (d.hand) { const l = klamp(d.l0 + Math.round(dx / d.cw), 1, 128); if (l !== (d.st[5] | 0)) { d.st[5] = l; E.stepLen(S.g, S.pad, GR().cur, d.gg, l); ritaRoll(); ritaSteg(); } return; }
      const semi = klamp(d.n0 - Math.round(dy / d.rh), -12, 12); if (semi !== (d.st[2] | 0)) { d.st[2] = semi; E.stepNote(S.g, S.pad, GR().cur, d.gg, semi); ritaRoll(); ritaGrid(); ritaSteg(); } };
    R.onpointerup = R.onpointercancel = (e) => { if (!d || d.pid !== e.pointerId) return; const dd = d; d = null; if (dd.moved || dd.ny) changed(true); };
    $("#fullKn").onclick = () => { S.full = !S.full; $("#fullKn").classList.toggle("on", S.full); $("#mitt").classList.toggle("full", S.full); ritaGrid(); };
    $("#arrVal").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; $$("#arrVal button").forEach((x) => x.classList.toggle("on", x === b)); S.nedre = b.dataset.v; const A = $("#arr"); A.classList.toggle("mix", S.nedre === "mix"); A.classList.toggle("mas", S.nedre === "mas"); A.classList.toggle("live", S.nedre === "live"); if (S.nedre === "live") ritaLive(); const M = $("#masterHem"); if (S.nedre === "mas") A.appendChild(M); else $("#masterPlats").appendChild(M); ritaMixStor(); ritaMatare(); };
    $("#vy").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; S.vy = b.dataset.v; $$("#vy button").forEach((x) => x.classList.toggle("on", x === b)); $("#grid").classList.toggle("roll", S.vy === "roll"); ritaGrid(); };
  }
  function ritaGrid() {
    const R = $("#gridRuta"), pt = PT(), nAlla = pt.bars * 16;
    if (smal() && S.playing && grid.folj !== false) grid.takt = Math.floor((Math.floor(S.phase) % nAlla) / 16);
    ritaTaktVal(); const n = smal() ? 16 : nAlla, off = smal() ? grid.takt * 16 : 0; gridDom.off = off;
    if (gridDom.n !== n || !gridDom.huvud || !R.contains(gridDom.huvud)) {
      R.innerHTML = ""; gridDom.celler = []; gridDom.n = n; gridDom.kol = -1; gridDom.rad = []; gridDom.rest = [];
      const yta = el("div", "gy"); yta.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      for (let r = 0; r < PADS; r++) for (let st = 0; st < n; st++) { const c = el("div", "gc" + ((st >> 2) & 1 ? " q" : "") + (st % 16 === 0 && st ? " takt" : st % 4 === 0 && st ? " fj" : "")); c.appendChild(el("i")); c.appendChild(el("u")); c.appendChild(el("b")); c.style.setProperty("--pc", PALETT[r % 16]); yta.appendChild(c); gridDom.celler.push(c); }
      const lin = el("div", "gl"); lin.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`; for (let st = 0; st < n; st++) { const g = off + st; lin.appendChild(el("span", g % 16 === 0 ? "takt" : g % 4 === 0 ? "fj" : "", g % 4 === 0 ? (Math.floor(g / 16) + 1) + "." + (Math.floor(g / 4) % 4 + 1) : "")); } R.appendChild(lin);
      R.appendChild(yta); gridDom.huvud = el("div", "gh"); gridDom.huvud.style.width = (100 / n) + "%"; R.appendChild(gridDom.huvud);
    }
    for (let r = 0; r < PADS; r++) for (let st = 0; st < n; st++) {
      const c = gridDom.celler[r * n + st], v = pt.g[r][off + st], i = c.firstChild;
      if (!v) { if (c.classList.contains("on")) { c.classList.remove("on", "vald", "sel", "chans"); i.style.cssText = ""; c.lastChild.textContent = ""; c.children[1].textContent = ""; } continue; }
      c.classList.add("on"); c.classList.toggle("vald", r === S.pad);
      const vel = v[0] / 127, ch = v[3] == null ? 100 : v[3], roll = v[4] || 1, len = Math.max(1, v[5] | 0); i.style.cssText = `--s:${(0.45 + 0.55 * vel).toFixed(2)};--n:${((v[1] || 0) * 0.5).toFixed(1)};--r:${roll};--c:${(0.35 + 0.65 * ch / 100).toFixed(2)};--l:${len}`; c.classList.toggle("chans", ch < 100); c.classList.toggle("lang", len > 1);
      const nt = v[2] | 0, ntx = nt ? (nt > 0 ? "+" : "\u2212") + Math.abs(nt) : ""; if (c.children[1].textContent !== ntx) c.children[1].textContent = ntx;
      const btx = ch < 100 && roll > 1 ? ch + "%\u00b7" + roll : ch < 100 ? ch + "%" : roll > 1 ? "\u00d7" + roll : ""; if (c.lastChild.textContent !== btx) c.lastChild.textContent = btx;
      c.classList.toggle("sel", !!S.steg && S.steg.r === r && S.steg.s === off + st);
    }
    // radslut: cellerna bortom radens egen längd tonas, och ett handtag visar var raden börjar om
    for (let r = 0; r < PADS; r++) { const rl = rowLenNu(pt, r); let h = gridDom.rad[r]; if (!h) { h = gridDom.rad[r] = el("div", "rl"); h.style.top = (r * 100 / PADS) + "%"; h.style.height = (100 / PADS) + "%"; R.querySelector(".gy").appendChild(h); } const x = rl - off; h.style.display = x < 0 || x > n ? "none" : "block"; h.style.left = (x * 100 / n) + "%"; let rt = gridDom.rest[r]; if (!rt) { rt = gridDom.rest[r] = el("div", "rt"); rt.style.top = (r * 100 / PADS) + "%"; rt.style.height = (100 / PADS) + "%"; R.querySelector(".gy").appendChild(rt); } const kort = rl < nAlla && x < n; rt.style.display = kort ? "block" : "none"; if (kort) { rt.style.left = (Math.max(0, x) * 100 / n) + "%"; rt.style.width = ((n - Math.max(0, x)) * 100 / n) + "%"; } h.classList.toggle("kort", rl < nAlla); for (let st = 0; st < n; st++) gridDom.celler[r * n + st].classList.toggle("ute", off + st >= rl); }
    const kol = S.playing ? Math.floor(S.phase) % nAlla - off : -1;
    if (kol !== gridDom.kol) { gridDom.kol = kol; gridDom.huvud.style.display = kol < 0 || kol >= n ? "none" : "block"; gridDom.huvud.style.left = (kol * 100 / n) + "%"; }
    ritaLane(); if (S.vy === "roll") ritaRoll();
    grid.cw = R.clientWidth / n; grid.rh = (R.clientHeight - 16) / PADS; R.classList.toggle("lag", grid.rh < 20);
  }
  // fältet under rutnätet: VELOCITY (stegets anslag) eller modulation av en padparameter per steg (LEVEL, PAN, TUNE, TONE, DECAY, ATTACK, START, END).
  // Modulationen ligger i mönstret per pad (upp till tre fält); ett värde ersätter padens parameter för slaget på det steget, resten av stegen följer ratten.
  // Drag sätter värden på tända steg; ta bort ett fält med CLEAR. Steg utan värde ritas som en tunn linje vid padens nuvarande värde.
  const LANES = [["vel", "VELOCITY"], ["level", "LEVEL"], ["pan", "PAN"], ["tune", "TUNE"], ["tone", "TONE"], ["decay", "DECAY"], ["attack", "ATTACK"], ["start", "START"], ["end", "END"], ["fCut", "CUTOFF"], ["fRes", "RESO"]];
  S.lane = "vel";
  const padNorm = (k, p) => k === "level" ? klamp(p.level / 2, 0, 1) : k === "pan" ? (p.pan + 1) / 2 : k === "tune" ? (p.tune + 24) / 48 : k === "tone" ? (p.tone + 1) / 2 : k === "decay" ? p.decay : k === "attack" ? p.attack : k === "start" ? p.start : k === "end" ? (p.end <= p.start + 1e-4 ? 1 : p.end) : 0;
  function laneNu(skapa) { if (S.lane === "vel") return null; const pt = PT(); if (!pt.mod) pt.mod = Array.from({ length: PADS }, () => []); const lanes = pt.mod[S.pad], key = PK[S.lane]; let ln = lanes.find((l) => l.k === key); if (!ln && skapa) { if (lanes.length >= 3) { toast("Three modulation lanes per pad \u2014 clear one first"); return null; } ln = { k: key, v: new Array(128).fill(null) }; lanes.push(ln); E.modKey(S.g, S.pad, GR().cur, lanes.length - 1, key); } return ln; }
  function ritaLane() {
    const L = $("#lane"), pt = PT(), n = gridDom.n || 16, off = gridDom.off || 0, row = pt.g[S.pad] || [], p = GR().pads[S.pad], ln = laneNu(false), bas = S.lane === "vel" ? null : padNorm(S.lane, p); L.style.setProperty("--pc", PALETT[S.pad % 16]);
    const V = $("#laneVal"); if (V.childElementCount !== LANES.length) { V.innerHTML = ""; LANES.forEach(([k, n]) => { const o = el("option", "", n); o.value = k; V.appendChild(o); }); V.onchange = () => { S.lane = V.value; ritaLane(); }; $("#laneClear").onclick = () => { const l = laneNu(false); if (!l) return; const lanes = pt.mod[S.pad], i = lanes.indexOf(l); lanes.splice(i, 1); E.modKey(S.g, S.pad, GR().cur, i, 0); lanes.forEach((x, j) => { if (j >= i) { E.modKey(S.g, S.pad, GR().cur, j, x.k); x.v.forEach((v, st) => { if (v != null) E.modSet(S.g, S.pad, GR().cur, j, st, v); }); } }); E.modKey(S.g, S.pad, GR().cur, lanes.length, 0); changed(true); ritaLane(); }; }
    V.value = S.lane; $("#laneClear").style.display = ln ? "" : "none"; $("#lanePad").textContent = (S.pad + 1) + " \u00b7 " + (p.name || "\u2014") + ((pt.mod && pt.mod[S.pad] || []).length ? " \u00b7 " + pt.mod[S.pad].length + " MOD" : "");
    if (L.childElementCount !== n) { L.innerHTML = ""; L.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`; for (let i = 0; i < n; i++) { const c = el("div", "lc"); c.appendChild(el("i")); c.appendChild(el("u")); L.appendChild(c); } }
    L.classList.toggle("mod", S.lane !== "vel");
    for (let i = 0; i < n; i++) { const g = off + i, c = L.children[i], v = row[g]; const mv = ln ? ln.v[g] : null; c.className = "lc" + (g % 16 === 0 ? " takt" : g % 4 === 0 ? " fj" : "") + (v ? "" : " tom") + (S.steg && S.steg.r === S.pad && S.steg.s === g ? " ljus" : "") + (S.lane !== "vel" && v && mv == null ? " bas" : "");
      c.firstChild.style.display = v ? "block" : "none"; if (v) c.firstChild.style.setProperty("--v", (S.lane === "vel" ? v[0] / 127 : mv != null ? mv : bas).toFixed(3)); }
  }
  { const L = $("#lane"); let pid = null;
    const satt = (e) => { const r = L.getBoundingClientRect(), n = gridDom.n || 16, i = klamp(Math.floor((e.clientX - r.left) / r.width * n), 0, n - 1), g = (gridDom.off || 0) + i, st = PT().g[S.pad][g]; if (!st) return; const u = klamp(1 - (e.clientY - r.top - 4) / (r.height - 8), 0, 1);
      if (S.lane === "vel") { st[0] = klamp(Math.round(u * 127), 1, 127); E.stepVel(S.g, S.pad, GR().cur, g, st[0]); } else { const ln = laneNu(true); if (!ln) return; ln.v[g] = u; E.modSet(S.g, S.pad, GR().cur, PT().mod[S.pad].indexOf(ln), g, u); } S.steg = { r: S.pad, s: g }; };
    L.onpointerdown = (e) => { e.preventDefault(); try { L.setPointerCapture(e.pointerId); } catch (x) {} pid = e.pointerId; satt(e); ritaGrid(); ritaSteg(); };
    L.onpointermove = (e) => { if (pid !== e.pointerId) return; satt(e); ritaGrid(); ritaSteg(); };
    L.onpointerup = L.onpointercancel = (e) => { if (pid !== e.pointerId) return; pid = null; changed(true); };
    window.__laneNu = laneNu;
  }
  function gridPos(e) { const r = $("#gridRuta").getBoundingClientRect(); return { s: klamp(gridDom.off + Math.floor((e.clientX - r.left) / grid.cw), 0, PT().bars * 16 - 1), r: klamp(Math.floor((e.clientY - r.top - 16) / grid.rh), 0, PADS - 1), x: e.clientX }; }
  function sattSteg(r, s, on, vel) { const pt = PT(), i = GR().cur; if (on) { pt.g[r][s] = [vel || 100, 0]; E.stepOn(S.g, r, i, s, true); E.stepVel(S.g, r, i, s, vel || 100); } else { pt.g[r][s] = 0; E.stepOn(S.g, r, i, s, false); } changed(); }
  {
    const c = $("#gridRuta");
    c.onpointerdown = (e) => {
      e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch (x) {} const { s, r, x } = gridPos(e), pt = PT(); let st = pt.g[r][s];
      // radens slut (handtaget vid radlängden): drag i sidled = radens egen längd
      const rl = rowLenNu(pt, r), rlx = c.getBoundingClientRect().left + (rl - gridDom.off) * grid.cw; if (Math.abs(e.clientX - rlx) <= 5 && !st) { grid.drar = { rad: true, r, pid: e.pointerId }; return; }
      // ett block som sträcker sig över flera steg: hitta blockets start; nära högerkanten = dra längden
      let bs = s; if (!st) { for (let q = s - 1; q >= 0 && q >= s - 128; q--) { const v = pt.g[r][q]; if (v) { if (q + Math.max(1, v[5] | 0) > s) { bs = q; st = v; } break; } } }
      if (st) { const kant = c.getBoundingClientRect().left + (bs + Math.max(1, st[5] | 0) - gridDom.off) * grid.cw - 2; if ((grid.cw >= 16 && Math.abs(e.clientX - kant) <= 6) || bs !== s) { grid.drar = { len: true, r, s: bs, x0: e.clientX, l0: Math.max(1, st[5] | 0), pid: e.pointerId }; S.steg = { r, s: bs }; ritaGrid(); ritaSteg(); return; } }
      if (e.altKey && st) { grid.drar = { nudge: true, r, s, x0: x, n0: st[1] || 0, pid: e.pointerId }; return; }
      if ((e.metaKey || e.ctrlKey) && st) { grid.drar = { note: true, r, s, y0: e.clientY, t0: st[2] | 0, pid: e.pointerId }; return; }
      if (e.shiftKey && st) { const v = st[0] >= 127 ? 100 : st[0] >= 100 ? 80 : st[0] >= 80 ? 60 : 127; st[0] = v; E.stepVel(S.g, r, GR().cur, s, v); changed(); ritaGrid(); return; }
      // tänt steg: håll och dra upp/ner = anslag (Maschine-känsla), dra i sidled = måla av, släpp utan att dra = släck. Släckt steg: tänds direkt och drag målar.
      if (st) { grid.drar = { vant: true, r, s, sist: s, pid: e.pointerId, x0: e.clientX, y0: e.clientY, v0: st[0] }; S.steg = { r, s }; if (r !== S.pad) { S.pad = r; ritaPadVal(); } ritaGrid(); ritaSteg(); return; }
      sattSteg(r, s, true); grid.drar = { on: true, r, sist: s, pid: e.pointerId }; S.steg = { r, s }; if (r !== S.pad) { S.pad = r; ritaPadVal(); } ritaGrid(); ritaRader(); ritaPatRad(); ritaSteg();
    };
    c.onpointermove = (e) => {
      if (!grid.drar || grid.drar.pid !== e.pointerId) return; const { s, r, x } = gridPos(e), d = grid.drar;
      if (d.vant) { const dx = e.clientX - d.x0, dy = e.clientY - d.y0; if (Math.abs(dy) > 4 && Math.abs(dy) >= Math.abs(dx)) { d.vant = false; d.vel = true; } else if (Math.abs(dx) > 6) { d.vant = false; d.on = false; } else return; }
      if (d.rad) { const pt = PT(), n = pt.bars * 16, x = gridPos(e).s; const nl = klamp(Math.round(gridDom.off + (e.clientX - c.getBoundingClientRect().left) / grid.cw), 1, n); const v = nl >= n ? 0 : nl; if (v !== (pt.rowLen[d.r] | 0)) { pt.rowLen[d.r] = v; E.rowLen(S.g, d.r, GR().cur, v); changed(); ritaGrid(); } return; }
      if (d.len) { const pt = PT(), st = pt.g[d.r][d.s]; if (!st) return; const l = klamp(d.l0 + Math.round((e.clientX - d.x0) / grid.cw), 1, 128); if (l !== Math.max(1, st[5] | 0)) { st[5] = l === 1 ? 0 : l; E.stepLen(S.g, d.r, GR().cur, d.s, st[5]); changed(); ritaGrid(); ritaSteg(); } return; }
      if (d.vel) { const pt = PT(), st = pt.g[d.r][d.s]; if (!st) return; st[0] = klamp(Math.round(d.v0 + (d.y0 - e.clientY) * 1.2), 1, 127); E.stepVel(S.g, d.r, GR().cur, d.s, st[0]); changed(); ritaGrid(); ritaSteg(); return; }
      if (d.note) { const pt = PT(), st = pt.g[d.r][d.s]; if (!st) return; st[2] = klamp(Math.round(d.t0 + (d.y0 - e.clientY) / 6), -24, 24); E.stepNote(S.g, d.r, GR().cur, d.s, st[2]); changed(); ritaGrid(); return; }
      if (d.nudge) { const pt = PT(), st = pt.g[d.r][d.s]; if (!st) return; st[1] = klamp(Math.round(d.n0 + ((x - d.x0) / grid.cw) * 100), -50, 50); E.stepNudge(S.g, d.r, GR().cur, d.s, st[1]); changed(); ritaGrid(); return; }
      if (r !== d.r || s === d.sist) return; d.sist = s; if (!!PT().g[r][s] !== d.on) { sattSteg(r, s, d.on); ritaGrid(); }
    };
    c.onpointerup = (e) => { const d = grid.drar; grid.drar = null; try { c.releasePointerCapture(e.pointerId); } catch (x) {} if (d && d.vant) { sattSteg(d.r, d.s, false); S.steg = null; ritaGrid(); ritaSteg(); } changed(true); ritaRader(); ritaPatRad(); };
  }
  $$("#bars button").forEach((b) => (b.onclick = () => { PT().bars = +b.dataset.b; E.bars(S.g, GR().cur, PT().bars); changed(true); ritaPatRad(); ritaGrid(); }));
  $("#patClear").onclick = () => { const pt = PT(); pt.g = Array.from({ length: PADS }, () => new Array(128).fill(0)); E.clear(S.g, GR().cur); changed(true); ritaGrid(); ritaRader(); ritaPatRad(); };
  $("#patCopy").onclick = () => { S.klipp = JSON.parse(JSON.stringify(PT())); toast("Pattern copied"); };
  $("#patPaste").onclick = async () => { if (!S.klipp) return; GR().pat[GR().cur] = JSON.parse(JSON.stringify(S.klipp)); changed(true); await E.load(); ritaGrid(); ritaRader(); ritaPatRad(); };

  // ---------------------------------------------------------------------------------------- högerpanelen
  const panel = { pad: [], grp: [], master: [] };
  // ---- SAMPLER-sektionen: zoner, amp-kuvert, filter, LFO, velocity. Rattarna går direkt till motorn (padParam); zoner går via projektet (E.load).
  const NOT = (n) => TON[n % 12] + (Math.floor(n / 12) - 1);
  const sek = { min: 0, max: 10, std: 0, txt: (v) => (v < 1 ? (v * 1000).toFixed(0) + " ms" : v.toFixed(2) + " s"), kurva: 2 };
  async function zonerAndrade() { changed(true); await E.load(); ritaSampler(); ritaPads(); }
  function ritaZoner() {
    const p = PAD(), Z = $("#zoner"); Z.innerHTML = "";
    (p.zones || []).forEach((z, zi) => {
      const r = el("div", "zon" + (S.zon === zi ? " on" : "")); r.dataset.zi = zi;
      const n = el("span", "zn", (z.name || z.sid || "EMPTY").toUpperCase()); n.appendChild(el("small", "", z.keyLo > 0 || z.keyHi < 127 ? NOT(z.keyLo) + "\u2013" + NOT(z.keyHi) : "")); n.title = "Zone " + (zi + 1) + " \u00b7 drop a library sound here to change it"; r.appendChild(n);
      const v = el("div", "zv"); const b = el("b"); b.style.left = ((z.lo - 1) / 127 * 100) + "%"; b.style.width = ((z.hi - z.lo + 1) / 127 * 100) + "%"; v.appendChild(b); v.title = "Velocity " + z.lo + "\u2013" + z.hi + " \u00b7 drag the edges or the block";
      let d = null; v.onpointerdown = (e) => { e.preventDefault(); try { v.setPointerCapture(e.pointerId); } catch (x) {} const rc = v.getBoundingClientRect(), x = (e.clientX - rc.left) / rc.width * 127 + 1, nLo = Math.abs(x - z.lo), nHi = Math.abs(x - z.hi - 1); d = { pid: e.pointerId, vad: nLo < 6 && nLo <= nHi ? "lo" : nHi < 6 ? "hi" : "flytt", x0: x, lo: z.lo, hi: z.hi }; S.zon = zi; };
      v.onpointermove = (e) => { if (!d || d.pid !== e.pointerId) return; const rc = v.getBoundingClientRect(), x = (e.clientX - rc.left) / rc.width * 127 + 1, dx = Math.round(x - d.x0);
        if (d.vad === "lo") z.lo = klamp(Math.round(x), 1, z.hi); else if (d.vad === "hi") z.hi = klamp(Math.round(x) - 1, z.lo, 127); else { const w = d.hi - d.lo; z.lo = klamp(d.lo + dx, 1, 127 - w); z.hi = z.lo + w; }
        b.style.left = ((z.lo - 1) / 127 * 100) + "%"; b.style.width = ((z.hi - z.lo + 1) / 127 * 100) + "%"; v.title = "Velocity " + z.lo + "\u2013" + z.hi; };
      v.onpointerup = v.onpointercancel = (e) => { if (!d || d.pid !== e.pointerId) return; d = null; zonerAndrade(); };
      const rt = el("span", "zr", NOT(z.root)); rt.title = "Root note (the key where the sound plays as recorded) \u00b7 drag up/down, double-click = C4"; r.appendChild(rt);
      let rd = null; rt.onpointerdown = (e) => { e.preventDefault(); try { rt.setPointerCapture(e.pointerId); } catch (x) {} rd = { pid: e.pointerId, y0: e.clientY, r0: z.root }; };
      rt.onpointermove = (e) => { if (!rd || rd.pid !== e.pointerId) return; z.root = klamp(rd.r0 + Math.round((rd.y0 - e.clientY) / 6), 0, 127); rt.textContent = NOT(z.root); };
      rt.onpointerup = rt.onpointercancel = (e) => { if (!rd || rd.pid !== e.pointerId) return; const andrad = z.root !== rd.r0; rd = null; if (andrad) zonerAndrade(); };
      rt.ondblclick = () => { z.root = 60; zonerAndrade(); };
      const x = el("button", "kn x", "\u00d7"); x.title = "Remove zone"; x.onclick = () => { p.zones.splice(zi, 1); if (S.zon >= p.zones.length) S.zon = Math.max(0, p.zones.length - 1); zonerAndrade(); }; r.appendChild(x); r.appendChild(v);
      r.onclick = (e) => { if (e.target.closest(".zv,.zr,.x")) return; S.zon = zi; ritaZoner(); };
      r.ondragover = (e) => { if (e.dataTransfer.types.includes("text/seq4-sound")) { e.preventDefault(); r.classList.add("mal"); } }; r.ondragleave = () => r.classList.remove("mal");
      r.ondrop = async (e) => { e.preventDefault(); e.stopPropagation(); r.classList.remove("mal"); const id = e.dataTransfer.getData("text/seq4-sound"), m = S.lib.sounds.find((q) => q.id === id); if (!m) return; if (!(await loadSample(m.id))) return; z.sid = m.id; z.name = m.name || m.id; zonerAndrade(); };
      Z.appendChild(r);
    });
  }
  async function zonLagg(m) { const p = PAD(); if (!m) { toast("Pick a sound in the library first (or drop one on the zone list)."); return; } if (!(await loadSample(m.id))) return; p.zones = p.zones || []; if (p.zones.length >= 32) return;
    p.zones.push({ sid: m.id, name: m.name || m.id, lo: 1, hi: 127, root: 60, keyLo: 0, keyHi: 127, level: 1, tune: 0 }); if (!p.sid) { p.sid = m.id; p.name = m.name || m.id; await E.pad(S.g, S.pad, m.id); } S.zon = p.zones.length - 1; await zonerAndrade(); ritaPanel(); }
  window.__zonLagg = zonLagg;
  function ritaSampler() {
    const p = PAD(); ritaZoner();
    $("#sampInfo").textContent = p.zones && p.zones.length ? p.zones.length + (p.zones.length === 1 ? " ZONE" : " ZONES") : "";
    $("#ampOn").classList.toggle("on", !!p.ampOn);
    const A = $("#ampRattar"); A.innerHTML = "";
    const r2 = (k, d) => ratt(d, () => PAD()[k], (v) => { PAD()[k] = v; E.padParam(S.g, S.pad, PK[k], v); });
    if (p.ampOn) { A.appendChild(r2("ampA", { namn: "ATTACK", ...sek })); A.appendChild(r2("ampD", { namn: "DECAY", ...sek, std: 0.2 })); A.appendChild(r2("ampS", { namn: "SUSTAIN", min: 0, max: 1, std: 1, enhet: "%" })); A.appendChild(r2("ampR", { namn: "RELEASE", ...sek, std: 0.1 })); }
    A.appendChild(r2("velAmp", { namn: "VEL\u2192AMP", min: 0, max: 1, std: 0.85, enhet: "%" }));
    $$("#fType button").forEach((b) => b.classList.toggle("on", +b.dataset.v === (p.fType | 0)));
    const F = $("#fRattar"); F.innerHTML = "";
    if (p.fType) { F.appendChild(r2("fCut", { namn: "CUTOFF", min: 0, max: 1, std: 1, txt: (v) => { const hz = 20 * Math.pow(1000, v); return hz >= 1000 ? (hz / 1000).toFixed(hz >= 10000 ? 1 : 2) + " k" : hz.toFixed(0) + " Hz"; } })); F.appendChild(r2("fRes", { namn: "RESO", min: 0, max: 1, std: 0, enhet: "%" })); F.appendChild(r2("fEnv", { namn: "ENV AMT", min: -1, max: 1, std: 0, enhet: "%" })); F.appendChild(r2("velFilt", { namn: "VEL\u2192FILT", min: 0, max: 1, std: 0, enhet: "%" }));
      F.appendChild(r2("fA", { namn: "F ATTACK", ...sek })); F.appendChild(r2("fD", { namn: "F DECAY", ...sek, std: 0.2 })); F.appendChild(r2("fS", { namn: "F SUSTAIN", min: 0, max: 1, std: 0, enhet: "%" })); F.appendChild(r2("fR", { namn: "F RELEASE", ...sek, std: 0.1 })); }
    $$("#lfoShape button").forEach((b) => b.classList.toggle("on", +b.dataset.v === (p.lfoShape | 0)));
    const L = $("#lfoRattar"); L.innerHTML = "";
    L.appendChild(r2("lfoRate", { namn: "RATE", min: 0.05, max: 20, std: 2, log: true, txt: (v) => v.toFixed(2) + " Hz" })); L.appendChild(r2("lfoPitch", { namn: "\u2192PITCH", min: 0, max: 12, std: 0, txt: (v) => v.toFixed(1) + " st" })); L.appendChild(r2("lfoFilt", { namn: "\u2192FILTER", min: -1, max: 1, std: 0, enhet: "%" })); L.appendChild(r2("lfoAmp", { namn: "\u2192AMP", min: 0, max: 1, std: 0, enhet: "%" }));
  }
  $("#ampOn").onclick = () => { const p = PAD(); p.ampOn = !p.ampOn; E.padParam(S.g, S.pad, PK.ampOn, p.ampOn ? 1 : 0); changed(true); ritaSampler(); };
  $$("#fType button").forEach((b) => (b.onclick = () => { const p = PAD(); p.fType = +b.dataset.v; E.padParam(S.g, S.pad, PK.fType, p.fType); changed(true); ritaSampler(); }));
  $$("#lfoShape button").forEach((b) => (b.onclick = () => { const p = PAD(); p.lfoShape = +b.dataset.v; E.padParam(S.g, S.pad, PK.lfoShape, p.lfoShape); changed(true); ritaSampler(); }));
  $("#zonAdd").onclick = () => zonLagg(S.lib && S.lib.sounds.find((x) => x.id === S.sel));
  $("#zonSplit").onclick = () => { const z = PAD().zones || []; if (!z.length) return; z.forEach((q, i) => { q.lo = Math.round(1 + 126 * i / z.length); q.hi = i + 1 === z.length ? 127 : Math.round(126 * (i + 1) / z.length); }); zonerAndrade(); };
  $("#zonKeys").onclick = () => { const z = (PAD().zones || []).slice().sort((a, b) => a.root - b.root); if (!z.length) return; z.forEach((q, i) => { q.keyLo = i === 0 ? 0 : Math.ceil((z[i - 1].root + q.root) / 2); q.keyHi = i + 1 === z.length ? 127 : Math.ceil((q.root + z[i + 1].root) / 2) - 1; }); zonerAndrade(); };
  $("#zonClear").onclick = () => { PAD().zones = []; S.zon = 0; zonerAndrade(); };
  $("#zoner").ondragover = (e) => { if (e.dataTransfer.types.includes("text/seq4-sound") && !e.target.closest(".zon")) e.preventDefault(); };
  $("#zoner").ondrop = (e) => { if (e.target.closest(".zon")) return; e.preventDefault(); const m = S.lib.sounds.find((q) => q.id === e.dataTransfer.getData("text/seq4-sound")); if (m) zonLagg(m); };
  function ritaPanel() {
    const p = PAD(), g = GR();
    $("#padTitel").textContent = "PAD " + (S.pad + 1) + (p.name ? " \u00b7 " + p.name.toUpperCase() : ""); $("#padLjud").textContent = p.sid ? "" : "EMPTY";
    const W = $("#padRattar"); W.innerHTML = ""; panel.pad = [];
    const defs = [["level", { namn: "LEVEL", ...lvl }], ["pan", { namn: "PAN", ...pan }], ["tune", { namn: "TUNE", min: -24, max: 24, std: 0, enhet: "st" }], ["decay", { namn: "DECAY", min: 0, max: 1, std: 1, enhet: "%" }], ["attack", { namn: "ATTACK", min: 0, max: 1, std: 0, enhet: "%" }], ["tone", { namn: "TONE", min: -1, max: 1, std: 0, txt: (v) => (Math.abs(v) < 0.005 ? "FLAT" : (v < 0 ? "LP " : "HP ") + Math.abs(v * 100).toFixed(0)) }],
      ["start", { namn: "START", min: 0, max: 1, std: 0, enhet: "%" }], ["end", { namn: "END", min: 0, max: 1, std: 1, enhet: "%" }]];
    defs.forEach(([k, d]) => { const r = ratt(d, () => PAD()[k], (v) => { PAD()[k] = v; E.padParam(S.g, S.pad, PK[k], v); ritaVag(); }); panel.pad.push(r); W.appendChild(r); });
    ritaSampler();
    ritaVag(true);
    ritaVal();
    $("#grpTitel").textContent = "GROUP " + NAMES[S.g] + (g.name ? " \u00b7 " + g.name.toUpperCase() : "");
    const GW = $("#grpRattar"); GW.innerHTML = "";
    [["level", { namn: "LEVEL", ...lvl }], ["pan", { namn: "PAN", ...pan }]].forEach(([k, d]) => GW.appendChild(ratt(d, () => GR()[k], (v) => { GR()[k] = v; E.groupParam(S.g, GK[k], v); })));
    $$("#gSynth button").forEach((b) => b.classList.toggle("on", b.dataset.v === (g.synth || "")));
    if (g.synth) {
      GW.appendChild(ratt({ namn: "ROOT", min: 0, max: 112, std: 48, int: true, txt: (v) => TON[Math.round(v) % 12] + (Math.floor(Math.round(v) / 12) - 1) }, () => GR().root, (v) => { GR().root = Math.round(v); E.groupParam(S.g, GK.root, GR().root); ritaPads(); }));
      GW.appendChild(ratt({ namn: "GATE", min: 0.05, max: 4, std: 0.5, txt: (v) => v.toFixed(2) + " st" }, () => GR().gate, (v) => { GR().gate = v; E.groupParam(S.g, GK.gate, v); }));
      ritaPresets();
    } else $("#gPreset").hidden = true;
    // sidechain: källa (MASTER = följer projektets sidechain-master), mängd, hålltid, släpptid; SC MASTER gör gruppen till master
    $$("#scSrc button").forEach((b) => b.classList.toggle("on", +b.dataset.v === g.sc.src)); $("#scMaster").classList.toggle("on", S.P.scMaster === S.g);
    const SW = $("#scRattar"); SW.innerHTML = "";
    SW.appendChild(ratt({ namn: "AMOUNT", min: 0, max: 100, std: 0, txt: (v) => v.toFixed(0) + " %" }, () => GR().sc.amt * 100, (v) => { GR().sc.amt = v / 100; E.groupParam(S.g, 8, v / 100); }));
    SW.appendChild(ratt({ namn: "HOLD", min: 0, max: 500, std: 10, txt: (v) => v.toFixed(0) + " ms" }, () => GR().sc.att * 1000, (v) => { GR().sc.att = v / 1000; E.groupParam(S.g, 9, v / 1000); }));
    SW.appendChild(ratt({ namn: "RELEASE", min: 10, max: 2000, std: 250, log: true, txt: (v) => v.toFixed(0) + " ms" }, () => GR().sc.rel * 1000, (v) => { GR().sc.rel = v / 1000; E.groupParam(S.g, 10, v / 1000); }));
    $("#gMute").classList.toggle("on", g.mute); $("#gSolo").classList.toggle("on", g.solo);
    ritaMix(); ritaFx();
    ritaMaster();
  }
  // vågformen: toppar hämtas en gång per ljud (2000 punkter); vyn S.vv (0..1 av ljudet) zoomas med hjul/trackpad eller nyp med två fingrar,
  // panoreras med drag (när inzoomad) eller sidledes rullning; start/end dras i närmaste kant; dubbelklick nollställer utsnittet; FIT-knappen vyn.
  const vagC = new Map(); S.vv = { a: 0, b: 1 }; let vvSid = "";
  const vvSpan = () => S.vv.b - S.vv.a;
  function vvZoom(k, at) { const c = S.vv.a + at * vvSpan(), sp = klamp(vvSpan() * k, 0.004, 1); let a = c - at * sp; a = klamp(a, 0, 1 - sp); S.vv = { a, b: a + sp }; ritaVag(); }
  function vvPan(d) { const sp = vvSpan(); let a = klamp(S.vv.a + d, 0, 1 - sp); S.vv = { a, b: a + sp }; ritaVag(); }
  async function ritaVag() {
    const p = PAD(), V = $("#vag"), svg = $("#vagS");
    if (!p.sid) { V.classList.remove("har"); svg.innerHTML = ""; return; }
    V.classList.add("har"); if (vvSid !== p.sid) { vvSid = p.sid; S.vv = { a: 0, b: 1 }; }
    let pk = vagC.get(p.sid);
    if (!pk) { const r = await nat("sample.wave", { id: p.sid, n: 2000 }); if (!r || !r.ok || PAD().sid !== p.sid) return; pk = r.peaks; vagC.set(p.sid, pk); if (vagC.size > 64) vagC.delete(vagC.keys().next().value); }
    const W = 300, H = 72, n = pk.length, a0 = S.vv.a, sp = vvSpan(); svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    // synliga toppar: max över varje kolumns del av ljudet
    const kol = new Float32Array(W); for (let x = 0; x < W; x++) { const i0 = Math.floor((a0 + x / W * sp) * n), i1 = Math.max(i0 + 1, Math.floor((a0 + (x + 1) / W * sp) * n)); let m = 0; for (let i = i0; i < i1 && i < n; i++) if (pk[i] > m) m = pk[i]; kol[x] = m; }
    let d = "M0 36 "; for (let x = 0; x < W; x++) d += `L${x} ${(36 - kol[x] * 34).toFixed(1)} `; for (let x = W - 1; x >= 0; x--) d += `L${x} ${(36 + kol[x] * 34).toFixed(1)} `; d += "Z";
    const tx = (u) => ((u - a0) / sp * W), a = tx(p.start), b = tx(p.end <= p.start + 1e-4 ? 1 : p.end);
    let h = `<path class="vf" d="${d}"/><rect class="ut" x="${Math.min(0, a).toFixed(1)}" y="0" width="${Math.max(0, a).toFixed(1)}" height="${H}"/><rect class="ut" x="${b.toFixed(1)}" y="0" width="${Math.max(0, W - b).toFixed(1)}" height="${H}"/><line class="hl" x1="${a.toFixed(1)}" y1="0" x2="${a.toFixed(1)}" y2="${H}"/><line class="hl" x1="${b.toFixed(1)}" y1="0" x2="${b.toFixed(1)}" y2="${H}"/>`;
    if (sp < 0.999) h += `<rect class="vvb" x="0" y="${H - 4}" width="${W}" height="4"/><rect class="vvh" x="${(a0 * W).toFixed(1)}" y="${H - 4}" width="${Math.max(3, sp * W).toFixed(1)}" height="4"/>`;
    svg.innerHTML = h; V.classList.toggle("zoomad", sp < 0.999);
  }
  {
    const V = $("#vag"); let vilken = null; const fing = new Map();
    const fx = (e) => { const r = V.getBoundingClientRect(); return klamp((e.clientX - r.left) / r.width, 0, 1); }, pos = (e) => klamp(S.vv.a + fx(e) * vvSpan(), 0, 1);
    V.onpointerdown = (e) => {
      const p = PAD(); if (!p.sid) return; e.preventDefault(); try { V.setPointerCapture(e.pointerId); } catch (x) {} fing.set(e.pointerId, fx(e));
      if (fing.size === 2) { vilken = "nyp"; return; }
      const x = pos(e), en = p.end <= p.start + 1e-4 ? 1 : p.end, tol = (e.pointerType === "touch" ? 24 : 12) / V.clientWidth * vvSpan();
      const da = Math.abs(x - p.start), db = Math.abs(x - en);
      vilken = Math.min(da, db) <= tol || vvSpan() > 0.999 ? (da <= db ? "start" : "end") : "pan";   // inzoomad: drag mellan kanterna panorerar
      if (vilken !== "pan") V.onpointermove(e);
    };
    V.onpointermove = (e) => {
      if (!vilken || !fing.has(e.pointerId)) return; const old = fing.get(e.pointerId), nw = fx(e); fing.set(e.pointerId, nw);
      if (vilken === "nyp") { const o = [...fing.entries()].find(([i]) => i !== e.pointerId); if (o) { const d0 = Math.abs(old - o[1]), d1 = Math.abs(nw - o[1]); vvPan(-(nw - old) / 2 * vvSpan()); if (d0 > 0.01 && d1 > 0.01) vvZoom(d0 / d1, (nw + o[1]) / 2); } return; }
      if (vilken === "pan") return vvPan(-(nw - old) * vvSpan());
      const p = PAD(), x = pos(e); if (vilken === "start") p.start = Math.min(x, (p.end || 1) - 0.005); else p.end = Math.max(x, p.start + 0.005); E.padParam(S.g, S.pad, PK[vilken], p[vilken]); panel.pad.forEach((r) => r.rita()); ritaVag();
    };
    V.onpointerup = V.onpointercancel = (e) => { const v = vilken; fing.delete(e.pointerId); try { V.releasePointerCapture(e.pointerId); } catch (x) {} if (v === "nyp") { if (!fing.size) vilken = null; return; } vilken = null; if (v === "start" || v === "end") { changed(true); E.hit(S.g, S.pad, 1); } };
    V.addEventListener("wheel", (e) => { if (!PAD().sid) return; e.preventDefault(); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) vvPan(e.deltaX / V.clientWidth * vvSpan()); else vvZoom(Math.exp(klamp(e.deltaY, -60, 60) * (e.ctrlKey ? 0.012 : 0.005)), fx(e)); }, { passive: false });
    V.ondblclick = () => { const p = PAD(); p.start = 0; p.end = 1; E.padParam(S.g, S.pad, PK.start, 0); E.padParam(S.g, S.pad, PK.end, 1); panel.pad.forEach((r) => r.rita()); ritaVag(); changed(true); };
    $("#vagFit").onclick = () => { S.vv = { a: 0, b: 1 }; ritaVag(); };
    window.__vvZoom = vvZoom;   // självtestet
  }
  // mixern: åtta remsor med nivå, pan, mute/solo och mätare
  function ritaMix() {
    const W = $("#mix"); W.innerHTML = "";
    S.P.g.forEach((g, i) => {
      const st = el("div", "strip" + (i === S.g ? " on" : "")); st.appendChild(el("div", "n", NAMES[i]));
      st.appendChild(ratt({ namn: "LEVEL", ...lvl }, () => S.P.g[i].level, (v) => { S.P.g[i].level = v; E.groupParam(i, GK.level, v); }));
      st.appendChild(ratt({ namn: "PAN", ...pan }, () => S.P.g[i].pan, (v) => { S.P.g[i].pan = v; E.groupParam(i, GK.pan, v); }));
      const ms = el("div", "ms"), m = el("button", "m" + (g.mute ? " on" : ""), "M"), so = el("button", "s" + (g.solo ? " on" : ""), "S");
      m.onclick = () => { g.mute = !g.mute; E.groupParam(i, GK.mute, g.mute); changed(true); ritaGrupper(); ritaPanel(); }; so.onclick = () => { g.solo = !g.solo; E.groupParam(i, GK.solo, g.solo); changed(true); ritaGrupper(); ritaPanel(); };
      ms.appendChild(m); ms.appendChild(so); st.appendChild(ms);
      const mt = el("div", "mt"); mt.appendChild(el("b")); st.appendChild(mt);
      st.querySelector(".n").onclick = () => { S.g = i; ritaAllt(); };
      W.appendChild(st);
    });
  }
  // den stora mixern i nedre ytan: GROUPS = åtta grupper (namn, kit/synth, fx, pan, fader med dB-skala, mätare med topp, M/S) eller en grupps 16 pads
  // (namn, läge/choke, pan, fader, träff-lampa, M). Fadern är logaritmisk: läge 0..1 ↔ −60..+6 dB, botten = tyst; dubbelklick = 0 dB.
  S.mixLage = "g";
  const fadTill = (lv) => lv <= 0 ? 0 : klamp((20 * Math.log10(lv) + 60) / 66, 0, 1), fadFran = (u) => u <= 0 ? 0 : Math.pow(10, (u * 66 - 60) / 20);
  const dBtxt = (lv) => lv <= 0 ? "\u2212\u221e" : (lv >= 1 ? "+" : "") + (20 * Math.log10(lv)).toFixed(1) + " dB";
  function fader(hamta, satt) {
    const f = el("div", "fad"), sp = el("div", "sp"), h = el("div", "h"), tx = el("div", "tx"); f.appendChild(sp); f.appendChild(h); f.appendChild(tx);
    [6, 0, -6, -12, -24, -48].forEach((db) => { const t = el("i", "", String(db)); t.style.bottom = (fadTill(Math.pow(10, db / 20)) * 100) + "%"; sp.appendChild(t); });
    const rita = () => { const u = fadTill(hamta()); h.style.bottom = (u * 100) + "%"; tx.textContent = dBtxt(hamta()); f.classList.toggle("rord", Math.abs(hamta() - 1) > 1e-6); };
    let pid = null, y0 = 0, u0 = 0;
    f.onpointerdown = (e) => { e.preventDefault(); try { f.setPointerCapture(e.pointerId); } catch (x) {} pid = e.pointerId; y0 = e.clientY; u0 = fadTill(hamta()); f.classList.add("drar"); };
    f.onpointermove = (e) => { if (pid !== e.pointerId) return; const r = f.getBoundingClientRect(); satt(fadFran(klamp(u0 + (y0 - e.clientY) / (r.height - 12) * (e.shiftKey ? 0.2 : 1), 0, 1))); rita(); };
    f.onpointerup = f.onpointercancel = (e) => { if (pid !== e.pointerId) return; pid = null; f.classList.remove("drar"); changed(true); };
    f.ondblclick = () => { satt(1); rita(); changed(true); };
    f.rita = rita; rita(); return f;
  }
  const mixStor = { faders: [], mt: [] };
  function ritaMixStor() {
    const W = $("#mixStor"); if (!$("#arr").classList.contains("mix")) return; W.innerHTML = ""; mixStor.faders = []; mixStor.mt = [];
    const V = $("#mixLage"); if (V.childElementCount !== 9) { V.innerHTML = ""; ["GROUPS", ...NAMES].forEach((n, i) => { const b = el("button", "", n); b.onclick = () => { S.mixLage = i === 0 ? "g" : i - 1; if (i > 0) { S.g = i - 1; ritaAllt(); } else ritaMixStor(); }; V.appendChild(b); }); }
    Array.from(V.children).forEach((b, i) => b.classList.toggle("on", S.mixLage === "g" ? i === 0 : i === S.mixLage + 1));
    if (S.mixLage === "g") {
      W.className = "grupper";
      S.P.g.forEach((g, i) => {
        const st = el("div", "strip stor" + (i === S.g ? " on" : "")); const hd = el("div", "hd"); hd.appendChild(el("b", "", NAMES[i])); hd.appendChild(el("span", "", g.name || (g.synth ? g.synth.toUpperCase() : "\u2014"))); st.appendChild(hd);
        const tg = el("div", "tg"); tg.appendChild(el("i", "", g.synth ? g.synth.toUpperCase() : "SAMPLES")); tg.appendChild(el("i", "", (g.rack || []).length ? (g.rack.length + " FX") : "NO FX")); if (S.P.scMaster === i) tg.appendChild(el("i", "", "SC MASTER")); else if (g.sc && g.sc.amt > 0) tg.appendChild(el("i", "", "SC " + (g.sc.src === -2 ? "MASTER" : g.sc.src === -3 ? "TEMPO" : g.sc.src === -4 ? "MIDI" : g.sc.src >= 0 ? NAMES[g.sc.src] : "OFF"))); st.appendChild(tg);
        st.appendChild(ratt({ namn: "PAN", ...pan }, () => S.P.g[i].pan, (v) => { S.P.g[i].pan = v; E.groupParam(i, GK.pan, v); ritaPanel(); }));
        const rad = el("div", "fr"); const f = fader(() => S.P.g[i].level, (v) => { S.P.g[i].level = v; E.groupParam(i, GK.level, v); ritaPanel(); }); rad.appendChild(f); const mt = el("div", "mt"); mt.appendChild(el("b")); mt.appendChild(el("u")); rad.appendChild(mt); st.appendChild(rad); mixStor.faders.push(f); mixStor.mt.push(mt);
        const ms = el("div", "ms"), m = el("button", "m" + (g.mute ? " on" : ""), "M"), so = el("button", "s" + (g.solo ? " on" : ""), "S");
        m.onclick = () => { g.mute = !g.mute; E.groupParam(i, GK.mute, g.mute); changed(true); ritaGrupper(); ritaPanel(); ritaMixStor(); }; so.onclick = () => { g.solo = !g.solo; E.groupParam(i, GK.solo, g.solo); changed(true); ritaGrupper(); ritaPanel(); ritaMixStor(); };
        ms.appendChild(m); ms.appendChild(so); st.appendChild(ms);
        hd.onclick = () => { S.g = i; ritaAllt(); };
        W.appendChild(st);
      });
    } else {
      W.className = "pads"; const gi = S.mixLage, g = S.P.g[gi];
      g.pads.forEach((p, i) => {
        const st = el("div", "strip stor padremsa" + (i === S.pad ? " on" : "") + (p.sid ? "" : " tom")); st.style.setProperty("--pc", PALETT[i % 16]); const hd = el("div", "hd"); hd.appendChild(el("b", "", String(i + 1))); hd.appendChild(el("span", "", p.name || "\u2014")); st.appendChild(hd);
        const tg = el("div", "tg"); tg.appendChild(el("i", "", ["SHOT", "HOLD", "LOOP"][p.mode | 0])); tg.appendChild(el("i", "", p.choke ? "CHOKE " + p.choke : "")); st.appendChild(tg);
        st.appendChild(ratt({ namn: "PAN", ...pan }, () => g.pads[i].pan, (v) => { g.pads[i].pan = v; E.padParam(gi, i, PK.pan, v); if (i === S.pad) ritaPanel(); }));
        const rad = el("div", "fr"); const f = fader(() => g.pads[i].level, (v) => { g.pads[i].level = v; E.padParam(gi, i, PK.level, v); if (i === S.pad) ritaPanel(); }); rad.appendChild(f); const mt = el("div", "mt"); mt.appendChild(el("b")); rad.appendChild(mt); st.appendChild(rad); mixStor.faders.push(f); mixStor.mt.push(mt);
        const ms = el("div", "ms"), m = el("button", "m" + (p.mute ? " on" : ""), "M"); m.onclick = () => { p.mute = !p.mute; E.padParam(gi, i, PK.mute, p.mute); changed(true); ritaPads(); ritaPanel(); ritaMixStor(); }; ms.appendChild(m); st.appendChild(ms);
        hd.onclick = () => { S.pad = i; if (S.g !== gi) S.g = gi; ritaAllt(); };
        W.appendChild(st);
      });
    }
  }
  // ---- LIVE FX: SEQ.3:s glitch på mastern. Håll en pad (eller tangent 5–9, 0, +): STUTTER/ROLL/REVERSE/STOP/HALF är källor (en i taget),
  // CRUSH och GATE är lager ovanpå. SLICE = skivans längd i steg. Parametern per pad: REVERSE-hastighet, STOP-tid, HALF-hastighet, CRUSH-bitar.
  // FILTER −1..1 = lågpass … högpass på mastern. Sekvensen: sju rader × 16 steg per takt; dra i en rad = block, tryck på ett block = bort.
  const GX = [["STUTTER", "#E2F53C"], ["ROLL", "#FF9A52"], ["REVERSE", "#7FD3E8"], ["STOP", "#B9A6FF"], ["HALF", "#6BE28C"], ["CRUSH", "#F07AB0"], ["GATE", "#F2C318"]], GXK = ["5", "6", "7", "8", "9", "0", "+"];
  S.gx = { held: [], slice: 1, p: { 3: 1, 4: 1, 5: 0.5, 6: 4 }, filter: 0 };
  function gxSkicka() { const h = S.gx.held; const src = [...h].reverse().find((f) => f <= 5) || 0; const mods = (h.includes(6) ? 64 : 0) | (h.includes(7) ? 128 : 0); const p = src ? (src === 3 ? S.gx.p[3] : src === 4 ? S.gx.p[4] : src === 5 ? S.gx.p[5] : 0) : 0; E.gxHold(src, mods, S.gx.p[6] | 0, S.gx.slice, p); $$("#livePads button").forEach((b, i) => b.classList.toggle("on", h.includes(i + 1))); }
  function gxNer(fx) { if (!S.gx.held.includes(fx)) { S.gx.held.push(fx); gxSkicka(); } }
  function gxUpp(fx) { const i = S.gx.held.indexOf(fx); if (i >= 0) { S.gx.held.splice(i, 1); gxSkicka(); } }
  window.__gx = { ner: gxNer, upp: gxUpp };
  function ritaLive() {
    const P = $("#livePads"); if (!P.childElementCount) { GX.forEach(([n, c], i) => { const b = el("button"); b.style.setProperty("--gc", c); b.appendChild(el("span", "", n)); b.appendChild(el("small", "", i === 2 ? "speed" : i === 3 ? "time" : i === 4 ? "speed" : i === 5 ? "bits" : "slice")); b.appendChild(el("span", "k", GXK[i])); b.onpointerdown = (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} gxNer(i + 1); }; b.onpointerup = b.onpointercancel = () => gxUpp(i + 1); P.appendChild(b); });
      const tom = el("button"); tom.style.setProperty("--gc", "transparent"); tom.appendChild(el("span", "", "")); tom.appendChild(el("small", "", "hold a pad \u00b7 keys 5\u20139, 0, +")); P.appendChild(tom); }
    $$("#gxSlice button").forEach((b) => b.classList.toggle("on", +b.dataset.v === S.gx.slice));
    const W = $("#liveRattar"); if (!W.childElementCount) {
      W.appendChild(ratt({ namn: "FILTER", min: -1, max: 1, std: 0, txt: (v) => Math.abs(v) < .005 ? "OFF" : (v < 0 ? "LP " : "HP ") + Math.abs(v * 100).toFixed(0) + " %" }, () => S.gx.filter, (v) => { S.gx.filter = v; E.gxFilter(v); }));
      W.appendChild(ratt({ namn: "REV SPEED", min: 0.25, max: 4, std: 1, log: true, txt: (v) => "\u00d7" + v.toFixed(2) }, () => S.gx.p[3], (v) => { S.gx.p[3] = v; }));
      W.appendChild(ratt({ namn: "STOP TIME", min: 0.1, max: 4, std: 1, log: true, txt: (v) => (v * 0.9).toFixed(2) + " s" }, () => S.gx.p[4], (v) => { S.gx.p[4] = v; }));
      W.appendChild(ratt({ namn: "HALF SPEED", min: 0.25, max: 0.95, std: 0.5, txt: (v) => "\u00d7" + v.toFixed(2) }, () => S.gx.p[5], (v) => { S.gx.p[5] = v; }));
      W.appendChild(ratt({ namn: "CRUSH BITS", min: 2, max: 8, std: 4, int: true, txt: (v) => v.toFixed(0) + " BIT" }, () => S.gx.p[6], (v) => { S.gx.p[6] = Math.round(v); })); }
    $("#gseqOn").classList.toggle("on", !!S.P.glitch.on);
    const G = $("#gseq"); G.innerHTML = "";
    GX.forEach(([n, c], fi) => { const fx = fi + 1; G.appendChild(el("div", "n", n)).style.setProperty("--gc", c); const r = el("div", "r"); r.style.setProperty("--gc", c); for (let i = 0; i < 16; i++) r.appendChild(el("i", i % 16 === 0 ? "takt" : i % 4 === 0 ? "fj" : ""));
      const ph = el("div", "ph"); ph.style.display = "none"; r.appendChild(ph);
      const block = () => { $$("b", r).forEach((x) => x.remove()); S.P.glitch.blocks.forEach((b, bi) => { if (b.fx !== fx) return; const x = el("b"); x.style.left = (b.s * 100 / 16) + "%"; x.style.width = (Math.min(b.len, 16 - b.s) * 100 / 16) + "%"; x.dataset.bi = bi; r.appendChild(x); }); }; block();
      let d = null; r.onpointerdown = (e) => { e.preventDefault(); try { r.setPointerCapture(e.pointerId); } catch (x) {} const blk = e.target.closest("b"); if (blk) { S.P.glitch.blocks.splice(+blk.dataset.bi, 1); changed(true); E.load(); ritaLive(); return; } const rc = r.getBoundingClientRect(), s = klamp(Math.floor((e.clientX - rc.left) / rc.width * 16), 0, 15); d = { pid: e.pointerId, s, e: s }; S.P.glitch.blocks = S.P.glitch.blocks.filter((b) => !(b.fx === fx && s >= b.s && s < b.s + b.len)); S.P.glitch.blocks.push({ s, fx, len: 1, slice: S.gx.slice }); block(); };
      r.onpointermove = (e) => { if (!d || d.pid !== e.pointerId) return; const rc = r.getBoundingClientRect(), s = klamp(Math.floor((e.clientX - rc.left) / rc.width * 16), d.s, 15); if (s !== d.e) { d.e = s; const b = S.P.glitch.blocks[S.P.glitch.blocks.length - 1]; b.len = s - d.s + 1; S.P.glitch.blocks = S.P.glitch.blocks.filter((x) => x === b || x.fx !== b.fx || !(x.s < b.s + b.len && b.s < x.s + x.len)); block(); } };
      r.onpointerup = r.onpointercancel = (e) => { if (!d || d.pid !== e.pointerId) return; d = null; changed(true); E.load(); ritaLive(); };
      G.appendChild(r); });
  }
  $$("#gxSlice button").forEach((b) => (b.onclick = () => { S.gx.slice = +b.dataset.v; ritaLive(); if (S.gx.held.length) gxSkicka(); }));
  $("#gseqOn").onclick = () => { S.P.glitch.on = !S.P.glitch.on; changed(true); E.load(); ritaLive(); };
  $("#gseqClr").onclick = () => { S.P.glitch.blocks = []; changed(true); E.load(); ritaLive(); };
  const PRESETS = {};
  async function ritaPresets() {
    const g = GR(), sel = $("#gPreset"); sel.hidden = false;
    if (!PRESETS[g.synth]) { const r = await nat("synth.presets", { synth: g.synth }); try { PRESETS[g.synth] = JSON.parse(r && r.json || "[]"); } catch (e) { PRESETS[g.synth] = []; } if (GR() !== g) return; }
    sel.innerHTML = ""; PRESETS[g.synth].forEach((n, i) => { const o = el("option", "", (i + 1) + " · " + n.toUpperCase()); o.value = i; sel.appendChild(o); }); sel.value = g.preset;
  }
  $("#gPreset").onchange = () => { const g = GR(); g.preset = +$("#gPreset").value; E.groupParam(S.g, GK.preset, g.preset); changed(true); };
  $$("#gSynth button").forEach((b) => (b.onclick = () => { const g = GR(); g.synth = b.dataset.v; E.synth(S.g, g.synth, g.preset); changed(true); ritaPads(); ritaRader(); ritaPanel(); }));
  // MASTER-kedjan: TONE, GLUE, WIDTH med MASTER:s egna rattar (definitionerna hämtas från motorn en gång)
  let MDEFS = null;
  // STEP-raden: det senast tända steget (tryck i rutnätet) får rattar för anslag, nudge, ton, chans och roll – samma sak som
  // shift/alt/cmd i rutnätet, men nåbart med fingret på iPad och iPhone Duo. Stegets fält: [vel, nudge, note, prob, roll].
  const STEGDEF = [["VEL", 1, 127, 100, 0, (v) => v.toFixed(0)], ["NUDGE", -50, 50, 0, 1, (v) => v.toFixed(0) + " %"], ["NOTE", -24, 24, 0, 2, (v) => (v > 0 ? "+" : "") + v.toFixed(0) + " st"], ["CHANCE", 0, 100, 100, 3, (v) => v.toFixed(0) + " %"], ["ROLL", 1, 4, 1, 4, (v) => "\u00d7" + v.toFixed(0)], ["LENGTH", 0, 32, 0, 5, (v) => v < 1 ? "AUTO" : v.toFixed(0) + (v > 1 ? " STEPS" : " STEP")]];
  const STEGCMD = [(g, r, i, s, v) => E.stepVel(g, r, i, s, v), (g, r, i, s, v) => E.stepNudge(g, r, i, s, v), (g, r, i, s, v) => E.stepNote(g, r, i, s, v), (g, r, i, s, v) => E.stepProb(g, r, i, s, v), (g, r, i, s, v) => E.stepRoll(g, r, i, s, v), (g, r, i, s, v) => E.stepLen(g, r, i, s, v)];
  const stegRattar = [];
  function stegNu() { if (!S.steg) return null; const pt = PT(); return pt.g[S.steg.r] && pt.g[S.steg.r][S.steg.s] ? pt.g[S.steg.r][S.steg.s] : null; }
  function ritaSteg() {
    const W = $("#stegRattar"), st = stegNu();
    if (!stegRattar.length) STEGDEF.forEach(([namn, min, max, std, ix, txt]) => {
      const r = ratt({ namn, min, max, std, txt, steg: 1 }, () => { const v = stegNu(); return v ? (v[ix] == null ? std : v[ix]) : std; },
        (v) => { const s = stegNu(); if (!s) return; const n = Math.round(v); s[ix] = n; STEGCMD[ix](S.g, S.steg.r, GR().cur, S.steg.s, n); ritaGrid(); });
      stegRattar.push(r); W.appendChild(r); });
    W.classList.toggle("av", !st); $("#stegInfo").textContent = st ? "PAD " + (S.steg.r + 1) + " \u00b7 STEP " + (S.steg.s + 1) : "tap a step in the grid";
    stegRattar.forEach((r) => r.rita());
  }
  function ritaVal() { const p = PAD(); $$("#padRepeat button").forEach((b) => b.classList.toggle("on", +b.dataset.v === (p.repeat == null ? -1 : p.repeat))); $$("#mode button").forEach((b) => b.classList.toggle("on", +b.dataset.v === p.mode)); $$("#choke button").forEach((b) => b.classList.toggle("on", +b.dataset.v === p.choke)); $("#cut").classList.toggle("on", p.cut); $("#padMute").classList.toggle("on", p.mute); }
  $$("#mode button").forEach((b) => (b.onclick = () => sattPad("mode", +b.dataset.v)));
  $$("#choke button").forEach((b) => (b.onclick = () => sattPad("choke", +b.dataset.v)));
  $("#cut").onclick = () => sattPad("cut", !PAD().cut);
  $("#padMute").onclick = () => sattPad("mute", !PAD().mute);
  $("#padClear").onclick = tomPad;
  $("#gMute").onclick = () => { const g = GR(); g.mute = !g.mute; E.groupParam(S.g, GK.mute, g.mute); changed(true); ritaGrupper(); ritaPanel(); };
  $("#gSolo").onclick = () => { const g = GR(); g.solo = !g.solo; E.groupParam(S.g, GK.solo, g.solo); changed(true); ritaGrupper(); ritaPanel(); };
  $$("#scSrc button").forEach((b) => (b.onclick = () => { GR().sc.src = +b.dataset.v; E.groupParam(S.g, 7, GR().sc.src); changed(true); ritaPanel(); }));
  $("#scMaster").onclick = () => { S.P.scMaster = S.P.scMaster === S.g ? -1 : S.g; E.master(MK.scMaster, S.P.scMaster); changed(true); ritaPanel(); ritaMixStor(); };
  $("#limOn").onclick = () => { S.P.limiter = !S.P.limiter; E.master(MK.limiter, S.P.limiter); changed(true); $("#limOn").classList.toggle("on", S.P.limiter); };

  // fx-racket: gruppens, och mastern (G = −1) som en rad i samma lista
  // ---- FX-kedjan i MASTER:s stil: åtta rutor (nr, namn, värden, strömbrytare, liten bild), dra för att byta plats, tryck = öppna modulen
  // med bild och rattar. Sidopanelen visar gruppens rack; MASTER-fliken visar masterns rack + TONE/GLUE/WIDTH/TAK.
  S.fxSel = 0; S.mSel = "tak"; S.hist = { tak: { v: new Float32Array(240), i: 0 }, glue: { v: new Float32Array(240), i: 0 } }; S.scope = null; S.toneK = null; S.lastHit = new Array(8).fill(-1e9); S.niva = new Array(9).fill(0);
  const modulPaneler = {};   // id → { canvas, grm, typ, p (funktion), ctx (funktion) } för animationsslingan
  const vdText = (d, e) => d.p.slice(0, 3).map(([k, mn, mx, enhet]) => k.toUpperCase() + " " + vardeTxt({ min: mn, max: mx, enhet: enhet || (mx === 1 && mn === 0 ? "%" : "") }, e.p[k])).join(" \u00b7 ");
  function ruta(nr, namn, vd, o) {
    const b = el("div", "pl8" + (o.vald ? " vald" : "") + (o.av ? " av" : "") + (o.fast ? " fast" : "")); b.appendChild(el("span", "nr", nr)); b.appendChild(el("span", "nm", namn)); b.appendChild(el("span", "vd", vd || ""));
    if (o.power) { const pa = el("button", "pa"); pa.innerHTML = '<svg class="ic" viewBox="0 0 24 24" style="width:11px;height:11px"><path d="M12 4v8M6.5 7.5a7.5 7.5 0 1 0 11 0"/></svg>'; pa.title = "On / off"; pa.onclick = (e) => { e.stopPropagation(); o.power(); }; b.appendChild(pa); }
    if (o.mini) { const c = el("canvas"); b.appendChild(c); o.mini(c); }
    b.onclick = o.klick; return b;
  }
  function tomRuta(nr, klick) { const b = el("div", "pl8 ny"); b.appendChild(el("span", "nr", nr)); b.innerHTML += '<svg class="ic" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M12 5v14M5 12h14"/></svg>'; b.title = "Add an effect here"; b.onclick = klick; return b; }
  function fxMeny(e, rack, gi, plats) { meny(e, FX.map((f) => [f.n, () => { if (rack.length >= 8) return toast("The rack is full (8)"); const ny = { type: f.t, on: true, p: {} }; f.p.forEach(([k, mn, mx]) => { ny.p[k] = klamp(nm((FXSTD[f.t] || {})[k], (mn + mx) / 2), mn, mx); }); rack.splice(Math.min(plats, rack.length), 0, ny); skickaRack(gi); changed(true); if (gi < 0) { S.mSel = "r" + rack.indexOf(ny); ritaMaster(); } else { S.fxSel = rack.indexOf(ny); ritaFx(); } }])); }
  // dra en ruta till en annan plats i samma kedja
  function dragbar(b, rack, i, gi, efter) {
    let d = null;
    b.onpointerdown = (e) => { if (e.target.closest(".pa")) return; d = { pid: e.pointerId, x: e.clientX, y: e.clientY, igang: false }; };
    b.onpointermove = (e) => { if (!d || d.pid !== e.pointerId) return; if (!d.igang) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return; d.igang = true; try { b.setPointerCapture(e.pointerId); } catch (x) {} b.classList.add("drar"); }
      const m = document.elementFromPoint(e.clientX, e.clientY), mal = m && m.closest(".pl8"); $$(".pl8.mal").forEach((x) => x.classList.remove("mal")); if (mal && mal !== b && mal.parentNode === b.parentNode && mal.dataset.plats != null) mal.classList.add("mal"); };
    b.onpointerup = b.onpointercancel = (e) => { if (!d || d.pid !== e.pointerId) return; const var_ = d; d = null; b.classList.remove("drar"); const mal = $(".pl8.mal"); $$(".pl8.mal").forEach((x) => x.classList.remove("mal")); if (!var_.igang) return; e.preventDefault(); b.dataset.dragit = "1"; setTimeout(() => delete b.dataset.dragit, 50);
      if (!mal) return; const till = Math.min(+mal.dataset.plats, rack.length - 1); if (till === i || till < 0) return; const [x] = rack.splice(i, 1); rack.splice(till, 0, x); skickaRack(gi); changed(true); efter(till); };
  }
  function fxRutor(K, rack, gi, sel, valj) {
    for (let i = 0; i < 8; i++) {
      if (i < rack.length) { const e = rack[i], d = fxDef(e.type); if (!d) continue;
        const b = ruta("FX " + (i + 1), d.n, vdText(d, e), { vald: sel === i, av: !e.on, power: () => { e.on = !e.on; skickaRack(gi); changed(true); (gi < 0 ? ritaMaster : ritaFx)(); }, klick: () => { if (b.dataset.dragit) return; valj(i); }, mini: (c) => { modulPaneler["mini:" + (gi < 0 ? "m" : "g") + i] = { mini: c, typ: e.type, p: () => e.p, ctx: () => fxCtx(gi) }; } });
        b.dataset.plats = i; dragbar(b, rack, i, gi, (till) => { valj(till); }); K.appendChild(b); }
      else { const t = tomRuta("FX " + (i + 1), (e) => fxMeny(e, rack, gi, i)); t.dataset.plats = i; K.appendChild(t); }
    }
  }
  function fxCtx(gi) { const now = performance.now(); return { spec: S.scope && S.scope.spec, gon: S.scope && S.scope.gon, level: S.niva[gi < 0 ? 8 : gi], phase: S.phase, bpm: S.bpmNu || (S.P && S.P.bpm) || 120, playing: S.playing, t: now / 1000, hitAge: gi >= 0 ? (now - S.lastHit[gi]) / 1000 : null, hist: null }; }
  // modulen: rubrik + bild (+ GR-mätare) + rattar. def = { nr, namn, vad, on, power, bort, bild(c), grm (bool), rattar(R) }
  function modul(P, id, def) {
    P.innerHTML = ""; delete modulPaneler[id];
    const h = el("div", "ph" + (def.on === false ? " av" : "")); h.appendChild(el("span", "nr", def.nr)); h.appendChild(el("span", "t", def.namn)); if (def.vad) h.appendChild(el("span", "v", def.vad));
    if (def.power) { const pa = el("button", "ikn" + (def.on ? " on" : "")); pa.innerHTML = '<svg class="ic" viewBox="0 0 24 24" style="width:12px;height:12px"><path d="M12 4v8M6.5 7.5a7.5 7.5 0 1 0 11 0"/></svg>'; pa.title = "On / off"; pa.onclick = def.power; h.appendChild(pa); }
    if (def.bort) { const x = el("button", "ikn", "\u00d7"); x.title = "Remove"; x.onclick = def.bort; h.appendChild(x); }
    P.appendChild(h);
    const ov = el("div", "ov"), bild = el("div", "bild"), c = el("canvas"); bild.appendChild(c); ov.appendChild(bild); let grm = null;
    if (def.grm) { const g = el("div", "grm"); grm = el("canvas"); g.appendChild(grm); ov.appendChild(g); }
    P.appendChild(ov);
    const R = el("div", "rattar"); def.rattar(R); P.appendChild(R);
    modulPaneler[id] = { canvas: c, grm, rita: def.bild, gr: def.gr };
  }
  function fxModul(P, id, rack, i, gi, efter) {
    const e = rack[i], d = e && fxDef(e.type); if (!e || !d) { P.innerHTML = ""; delete modulPaneler[id]; return; }
    modul(P, id, { nr: (gi < 0 ? "MASTER \u00b7 " : "") + "FX " + (i + 1), namn: d.n, on: e.on, power: () => { e.on = !e.on; skickaRack(gi); changed(true); efter(); }, bort: () => { rack.splice(i, 1); skickaRack(gi); changed(true); if (gi < 0) S.mSel = rack.length ? "r" + Math.min(i, rack.length - 1) : "tak"; else S.fxSel = Math.max(0, Math.min(i, rack.length - 1)); efter(); },
      bild: (c) => BILDER.fx(c, e.type, e.p, fxCtx(gi)),
      rattar: (R) => d.p.forEach(([k, mn, mx, enhet, log, int]) => { const std = klamp(nm((FXSTD[e.type] || {})[k], (mn + mx) / 2), mn, mx); if (e.p[k] == null) e.p[k] = std; R.appendChild(ratt({ namn: k.toUpperCase(), min: mn, max: mx, std, enhet: enhet || (mx === 1 && mn === 0 ? "%" : ""), log: !!log, int: !!int }, () => e.p[k], (v) => { e.p[k] = v; skickaRack(gi); })); }) });
  }
  function ritaFx() {
    const sel = $("#fxAdd"); if (sel.options.length < 2) { FX.forEach((f) => { const o = el("option", "", f.n); o.value = f.t; sel.appendChild(o); }); const o = el("option", "", "\u2014 ON MASTER \u2014"); o.disabled = true; sel.appendChild(o); FX.forEach((f) => { const q = el("option", "", "M \u00b7 " + f.n); q.value = "m:" + f.t; sel.appendChild(q); }); }
    const K = $("#fxKedja"); K.innerHTML = ""; Object.keys(modulPaneler).forEach((k) => { if (k.startsWith("mini:g")) delete modulPaneler[k]; });
    const rack = GR().rack; if (S.fxSel >= rack.length) S.fxSel = Math.max(0, rack.length - 1);
    fxRutor(K, rack, S.g, rack.length ? S.fxSel : -1, (i) => { S.fxSel = i; ritaFx(); });
    fxModul($("#fxPanel"), "fx", rack, S.fxSel, S.g, ritaFx);
  }
  // MASTER: masterns rack (8) + TONE, GLUE, WIDTH, TAK
  const MNAMN = ["TONE", "GLUE", "WIDTH"], MVAD = ["EQ", "COMPRESSOR", "STEREO IMAGE"], MBILD = ["tone", "glue", "width"];
  async function ritaMaster() {
    if (!MDEFS) { const r = await nat("master.defs"); try { MDEFS = JSON.parse(r && r.json || "[]"); } catch (e) { MDEFS = []; } }
    const K = $("#mkedja"); K.innerHTML = ""; Object.keys(modulPaneler).forEach((k) => { if (k.startsWith("mini:m")) delete modulPaneler[k]; });
    const rack = S.P.master;
    fxRutor(K, rack, -1, S.mSel.startsWith("r") ? +S.mSel.slice(1) : -1, (i) => { S.mSel = "r" + i; ritaMaster(); });
    MDEFS.forEach((d, i) => { const c = S.P.mchain[i]; if (!c.p.length) c.p = d.p.map((q) => q.std); const id = MBILD[i];
      const b = ruta(MNAMN[i], d.what.toUpperCase(), d.p.slice(0, 2).map((q, k) => q.name + " " + vardeTxt({ min: q.min, max: q.max, enhet: q.unit === "%" ? "" : q.unit }, c.p[k]) + (q.unit === "%" ? " %" : "")).join(" \u00b7 "), { vald: S.mSel === id, av: !c.on, fast: true, power: () => { c.on = !c.on; E.chainOn(i, c.on); changed(true); ritaMaster(); }, klick: () => { S.mSel = id; ritaMaster(); }, mini: (cv) => { modulPaneler["mini:m" + id] = { mini: cv, typ: id, p: () => c.p, ctx: () => mCtx(id) }; } });
      K.appendChild(b); });
    K.appendChild(ruta("TAK", "LIMITER", "CEILING " + S.P.ceiling.toFixed(1) + " dBTP \u00b7 IN +" + S.P.limIn.toFixed(0) + " dB", { vald: S.mSel === "tak", av: !S.P.limiter, fast: true, power: () => { S.P.limiter = !S.P.limiter; E.master(MK.limiter, S.P.limiter ? 1 : 0); changed(true); ritaMaster(); }, klick: () => { S.mSel = "tak"; ritaMaster(); }, mini: (cv) => { modulPaneler["mini:mtak"] = { mini: cv, typ: "tak", p: () => [], ctx: () => mCtx("tak") }; } }));
    $("#limOn").classList.toggle("on", S.P.limiter);
    const P = $("#mpanel");
    if (S.mSel.startsWith("r")) { const i = +S.mSel.slice(1); if (i >= rack.length) { S.mSel = "tak"; return ritaMaster(); } fxModul(P, "m", rack, i, -1, ritaMaster); return; }
    if (S.mSel === "tak") {
      modul(P, "m", { nr: "MASTER", namn: "TAK \u00b7 LIMITER", vad: "TRUE PEAK", on: S.P.limiter, power: () => { S.P.limiter = !S.P.limiter; E.master(MK.limiter, S.P.limiter ? 1 : 0); changed(true); ritaMaster(); }, grm: true, gr: () => S.grVisad.tak,
        bild: (c) => BILDER.master(c, "tak", [], mCtx("tak")),
        rattar: (R) => { R.appendChild(ratt({ namn: "LEVEL", ...lvl }, () => S.P.masterLevel, (v) => { S.P.masterLevel = v; E.master(MK.level, v); })); R.appendChild(ratt({ namn: "GAIN", min: 0, max: 18, std: 0, enhet: "dB" }, () => S.P.limIn, (v) => { S.P.limIn = v; E.master(MK.in, v); })); R.appendChild(ratt({ namn: "CEILING", min: -3, max: 0, std: -1, enhet: "dB" }, () => S.P.ceiling, (v) => { S.P.ceiling = v; E.master(MK.ceiling, v); })); } });
      return;
    }
    const i = MBILD.indexOf(S.mSel), d = MDEFS[i], c = S.P.mchain[i]; if (!d) return;
    modul(P, "m", { nr: "MASTER", namn: MNAMN[i] + " \u00b7 " + d.name.toUpperCase(), vad: d.what.toUpperCase(), on: c.on, power: () => { c.on = !c.on; E.chainOn(i, c.on); changed(true); ritaMaster(); }, grm: i === 1, gr: () => S.grVisad.glue,
      bild: (cv) => BILDER.master(cv, MBILD[i], c.p, mCtx(MBILD[i])),
      rattar: (R) => d.p.forEach((q, k) => R.appendChild(ratt({ namn: q.name, min: q.min, max: q.max, std: q.std, log: !!q.log, enhet: q.unit === "%" ? "" : q.unit, txt: q.unit === "%" ? (v) => v.toFixed(0) + " %" : q.unit === ":1" ? (v) => v.toFixed(1) + ":1" : q.unit === "dBTP" ? (v) => v.toFixed(1) + " dB" : null }, () => S.P.mchain[i].p[k], (v) => { S.P.mchain[i].p[k] = v; E.chainParam(i, k, v); if (i === 0) begarKurva(); }))) });
    if (i === 0) begarKurva();
  }
  function mCtx(id) { const c = fxCtx(-1); c.hist = id === "tak" ? S.hist.tak : id === "glue" ? S.hist.glue : null; c.kurva = S.toneK; c.ceiling = S.P.ceiling; return c; }
  let kurvaT = 0;
  function begarKurva() { clearTimeout(kurvaT); kurvaT = setTimeout(async () => { const r = await nat("master.curve", { p: S.P.mchain[0].p.slice(0, 15) }); if (r && r.k) S.toneK = r.k; }, 30); }
  const ritaMChain = ritaMaster;
  S.grVisad = { tak: 0, glue: 0 };
  // animationsslingan: bilderna i de öppna modulerna, små bilder i kedjan, MASTER-mätarna (bara det som syns)
  function synlig(e) { return !!(e && e.offsetParent); }
  function bild() {
    const now = performance.now() / 1000;
    for (const id in modulPaneler) { const m = modulPaneler[id]; if (m.mini) { if (synlig(m.mini)) BILDER.mini(m.mini, m.typ, m.p(), m.ctx()); continue; } if (!synlig(m.canvas)) continue; m.rita(m.canvas); if (m.grm && m.gr) BILDER.gr(m.grm, m.gr()); }
    if (synlig($("#mStaplar"))) { const m = S.meters, dbv = (v) => v > 1e-5 ? 20 * Math.log10(v) : -100; BILDER.staplar($("#mStaplar"), m[12], m[11], dbv(S.niva[8]), dbv(S.niva[8]), m[10] > 0 ? 20 * Math.log10(m[10]) : null); }
    if (synlig($("#mGon"))) { BILDER.gon($("#mGon"), S.scope && S.scope.gon); BILDER.korr($("#mKorrC"), S.meters[21] || 0); }
    if (synlig($("#mspek"))) BILDER.spektrum($("#mspek canvas"), S.scope && S.scope.spec);
    requestAnimationFrame(bild);
  }
  requestAnimationFrame(bild);
  function skickaRack(gi) { E.rack(gi, gi < 0 ? S.P.master : S.P.g[gi].rack); }
  $("#fxAdd").onchange = () => { const v = $("#fxAdd").value; $("#fxAdd").value = ""; if (!v) return; const m = v.startsWith("m:"), t = m ? v.slice(2) : v, rack = m ? S.P.master : GR().rack; if (rack.length >= 8) return toast("The rack is full (8)"); rack.push(nyFx(t)); skickaRack(m ? -1 : S.g); changed(true); ritaFx(); };

  // ---------------------------------------------------------------------------------------- transport, mätare
  const ratBpm = ratt({ namn: "BPM", min: 40, max: 240, std: 120, txt: (v) => v.toFixed(1) }, () => S.P ? S.P.bpm : 120, (v) => { S.P.bpm = Math.round(v * 10) / 10; E.bpm(S.P.bpm); skickaRack(S.g); skickaRack(-1); $("#bpmTxt").textContent = S.P.bpm.toFixed(0); });
  const ratSwing = ratt({ namn: "SWING", min: 0, max: 1, std: 0, txt: (v) => (50 + v * 25).toFixed(0) + " %" }, () => S.P ? S.P.swing : 0, (v) => { S.P.swing = v; E.swing(v); });
  $("#rBpm").replaceWith(ratBpm); $("#rSwing").replaceWith(ratSwing); ratSwing.id = "rSwingWrap";
  function spela(on) { S.playing = on; document.body.classList.toggle("spelar", on); if (on) { grid.folj = true; E.play(); } else { E.stop(); S.phase = 0; } ritaGrid(); }
  window.addEventListener("resize", () => ritaGrid());
  window.__gridInfo = () => ({ n: gridDom.n, off: gridDom.off });
  window.__visaTakt = (t) => { grid.takt = t; grid.folj = false; ritaGrid(); };   // för självtestet (smal skärm visar en takt)
  $("#play").onclick = () => spela(!S.playing); $("#play2").onclick = () => spela(!S.playing);
  $$("#padLage button").forEach((b) => (b.onclick = () => { S.padLage = b.dataset.v; $$("#padLage button").forEach((x) => x.classList.toggle("on", x === b)); ritaPads(); }));
  $$("#padRepeat button").forEach((b) => (b.onclick = () => { PAD().repeat = +b.dataset.v; changed(true); ritaVal(); ritaPads(); }));
  $$("#repeat button").forEach((b) => (b.onclick = () => { S.repeat = +b.dataset.v; $$("#repeat button").forEach((x) => x.classList.toggle("on", x === b)); if (S.repeat < 0) E.repeatOff(-1, 0); }));
  // egna ljud: sampla från ingången, ta in filer, släpp filer på en pad
  let samplar = false, sampleNr = 1;
  async function sampla() {
    if (!samplar) { const r = await nat("own.record"); if (!r || !r.ok) return toast("Could not start sampling: " + (r && r.error || "")); samplar = true; $("#sample").classList.add("on"); return; }
    samplar = false; $("#sample").classList.remove("on");
    const r = await nat("own.stop", { name: "Sample " + sampleNr++ }); if (!r || !r.ok) return toast("Nothing recorded" + (r && r.error ? ": " + r.error : ""));
    await laddaLib(); await tilldela(r.sound); toast("Sampled \u201c" + r.sound.name + "\u201d to pad " + (S.pad + 1));
  }
  $("#sample").onclick = sampla;
  $("#libImport").onclick = async () => { const r = await nat("own.import"); if (!r || !r.ok) return; await laddaLib(); await tilldela(r.sound); };
  async function slappFil(file, g, p) {
    if (!file || file.size > 60e6) return toast("The file is too big (max 60 MB)");
    const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result.split(",")[1]); fr.onerror = rej; fr.readAsDataURL(file); });
    const r = await nat("own.importdata", { name: file.name, b64 }); if (!r || !r.ok) return toast("Could not read " + file.name);
    await laddaLib(); S.pad = p; await tilldela(r.sound, g, p);
  }
  $("#rec").onclick = () => { S.rec = !S.rec; $("#rec").classList.toggle("on", S.rec); E.record(S.rec); if (S.rec && !S.playing) spela(true); };
  // song-läget: scener i följd
  function ritaSong() {
    const W = $("#song"); W.innerHTML = "";
    S.P.song.forEach((e, i) => { const b = el("button", "kn" + (S.songIx === i ? " nu" : ""), (S.P.scenes[e.scene] ? S.P.scenes[e.scene].name : "?") + " \u00d7 " + e.bars); b.title = "Click: bars · right-click: remove";
      b.onclick = () => { const n = prompt("Bars for this part:", String(e.bars)); if (n == null) return; e.bars = klamp(+n || 1, 1, 64); E.songSet(i, e.scene, e.bars); changed(true); ritaSong(); };
      b.oncontextmenu = (ev) => { ev.preventDefault(); S.P.song.splice(i, 1); skickaSong(); changed(true); ritaSong(); }; W.appendChild(b); });
    const add = el("button", "kn", "+"); add.title = "Add the current scene, 4 bars"; add.onclick = () => { S.P.song.push({ scene: Math.max(0, S.scen | 0), bars: 4 }); skickaSong(); changed(true); ritaSong(); }; W.appendChild(add);
    $("#songOn").classList.toggle("on", S.P.songOn);
  }
  // ARRANGE: scenmatris (rader = grupper, kolumner = scener; klick i cell stegar mönstret 1..16, shift-klick bakåt) och låtens tidslinje (1 takt = 14 px)
  function ritaArr() {
    const M = $("#arrMat"), sc = S.P.scenes, n = sc.length; M.innerHTML = ""; M.style.gridTemplateColumns = `64px repeat(${n}, minmax(44px, 1fr)) 36px`;
    M.appendChild(el("div", "c g", ""));
    sc.forEach((s, i) => { const h = el("div", "c h" + (S.scen === i ? " on" : ""), s.name); h.onclick = () => startaScen(i); h.oncontextmenu = (e) => { e.preventDefault(); meny(e, [["RENAME", () => namnge("Scene", s.name, (nn) => { s.name = nn; changed(true); ritaPatRad(); ritaArr(); })], ["DUPLICATE", () => { S.P.scenes.splice(i + 1, 0, { name: s.name + "'", pat: s.pat.slice() }); changed(true); E.load(); ritaPatRad(); ritaArr(); }], ["DELETE", () => { if (n > 1) { S.P.scenes.splice(i, 1); if (S.scen === i) S.scen = -1; S.P.song = S.P.song.filter((d) => d.scene !== i).map((d) => ({ scene: d.scene > i ? d.scene - 1 : d.scene, bars: d.bars })); skickaSong(); changed(true); E.load(); ritaPatRad(); ritaArr(); ritaSong(); } }]]); }; M.appendChild(h); });
    const plus = el("div", "c h plus", "+"); plus.title = "New scene from the patterns playing now"; plus.onclick = () => { S.P.scenes.push({ name: String(n + 1), pat: S.P.g.map((g) => g.cur) }); changed(true); E.load(); ritaPatRad(); ritaArr(); }; M.appendChild(plus);
    S.P.g.forEach((g, gi) => {
      M.appendChild(el("div", "c g", NAMES[gi]));
      sc.forEach((s, i) => { const pi = s.pat[gi] | 0, har = g.pat[pi].g.some((row) => row.some(Boolean)); const c = el("div", "c p" + (har ? " har" : "") + (S.scen === i && g.cur === pi ? " nu" : ""), String(pi + 1)); c.title = "Click: next pattern \u00b7 shift-click: previous";
        c.onclick = (e) => { s.pat[gi] = (pi + (e.shiftKey ? PATS - 1 : 1)) % PATS; if (S.scen === i) { g.cur = s.pat[gi]; E.pattern(gi, g.cur); ritaPatRad(); ritaRader(); ritaGrid(); } changed(true); E.load(); ritaArr(); };
        M.appendChild(c); });
      M.appendChild(el("div", "c", ""));
    });
    const T = $("#arrTid"); T.innerHTML = ""; const PX = 14; let x = 0; const tot = S.P.song.reduce((a, d) => a + d.bars, 0);
    S.P.song.forEach((d, i) => { const w = Math.max(28, d.bars * PX), b = el("div", "del" + (S.songIx === i ? " nu" : "")); b.style.left = x + "px"; b.style.width = w + "px";
      b.appendChild(el("span", "", (S.P.scenes[d.scene] || { name: "?" }).name)); b.appendChild(el("span", "b", d.bars + " BAR" + (d.bars > 1 ? "S" : ""))); const h = el("div", "h"); b.appendChild(h);
      b.onclick = (e) => { if (e.target === h) return; startaScen(d.scene); }; b.oncontextmenu = (e) => { e.preventDefault(); meny(e, [["BARS\u2026", () => { const nn = prompt("Bars:", String(d.bars)); if (nn == null) return; d.bars = klamp(+nn || 1, 1, 64); E.songSet(i, d.scene, d.bars); changed(true); ritaSong(); ritaArr(); }], ["MOVE LEFT", () => { if (i > 0) { S.P.song.splice(i - 1, 0, S.P.song.splice(i, 1)[0]); skickaSong(); changed(true); ritaSong(); ritaArr(); } }], ["MOVE RIGHT", () => { if (i < S.P.song.length - 1) { S.P.song.splice(i + 1, 0, S.P.song.splice(i, 1)[0]); skickaSong(); changed(true); ritaSong(); ritaArr(); } }], ["REMOVE", () => { S.P.song.splice(i, 1); skickaSong(); changed(true); ritaSong(); ritaArr(); }]]); };
      h.onpointerdown = (e) => { e.stopPropagation(); e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch (x) {} const x0 = e.clientX, b0 = d.bars; h.onpointermove = (ev) => { const nb = klamp(b0 + Math.round((ev.clientX - x0) / PX), 1, 64); if (nb !== d.bars) { d.bars = nb; E.songSet(i, d.scene, d.bars); b.style.width = Math.max(28, nb * PX) + "px"; b.children[1].textContent = nb + " BAR" + (nb > 1 ? "S" : ""); } }; h.onpointerup = () => { h.onpointermove = h.onpointerup = null; changed(true); ritaSong(); ritaArr(); }; };
      T.appendChild(b); x += w + 4; });
    const ny = el("div", "ny", "+"); ny.style.left = x + "px"; ny.title = "Add the current scene, 4 bars"; ny.onclick = () => { S.P.song.push({ scene: Math.max(0, S.scen | 0), bars: 4 }); skickaSong(); changed(true); ritaSong(); ritaArr(); }; T.appendChild(ny);
    let bx = 0; S.P.song.forEach((d) => { const l = el("div", "lin", String(Math.round(bx / PX) + 1)); l.style.left = bx + "px"; T.appendChild(l); bx += Math.max(28, d.bars * PX) + 4; });
    $("#arrInfo").textContent = S.P.song.length ? S.P.song.length + " PARTS \u00b7 " + tot + " BARS" + (S.P.songOn ? " \u00b7 PLAYING SONG" : "") : "no parts yet \u00b7 press + to add the current scene";
  }
  function skickaSong() { S.P.song.forEach((e, i) => E.songSet(i, e.scene, e.bars)); E.songLen(S.P.song.length); }
  $("#songOn").onclick = () => { S.P.songOn = !S.P.songOn; if (S.P.songOn && !S.P.song.length) { S.P.song.push({ scene: Math.max(0, S.scen | 0), bars: 4 }); skickaSong(); } E.songOn(S.P.songOn); changed(true); ritaSong(); };
  // flikarna (kompakt läge): en vy i taget
  function sattFlik(f) { document.documentElement.dataset.flik = f; $$("#flikar button[data-flik]").forEach((b) => b.classList.toggle("on", b.dataset.flik === f)); if (f === "mitt") ritaGrid(); }
  $$("#flikar button[data-flik]").forEach((b) => (b.onclick = () => sattFlik(b.dataset.flik)));
  window.__sattFlik = sattFlik;
  function ritaMatare() {
    const m = S.meters;
    $("#lufs").textContent = (m[11] > -60 ? m[11].toFixed(1) + " LUFS" : "\u2013") + "  \u00b7  " + (m[10] > 0 ? (20 * Math.log10(m[10])).toFixed(1) + " dBTP" : "\u2013");
    if ($("#mmat .stor").offsetParent) { prickar($("#mLufs"), m[11] > -60 ? m[11].toFixed(1) : "--.-"); $("#mTp").textContent = S.tpMax > 0 ? (20 * Math.log10(S.tpMax)).toFixed(1) + " dBTP" : "\u2013"; $("#mInt").textContent = S.lufsInt != null ? S.lufsInt.toFixed(1) + " LUFS" : "\u2013"; $("#mKorr").textContent = ((m[21] || 0) >= 0 ? "+" : "") + (m[21] || 0).toFixed(2); }
  }
  let pulsFel = 0; window.__pulser = 0;
  async function puls() {
    try {
      const r = await nat("engine.meters");
      if (r && r.m) {
        S.meters = r.m; for (let i = 0; i < 11; i++) S.peaks[i] = Math.max(r.m[i], S.peaks[i] * 0.985);
        for (let i = 0; i < 9; i++) { const v = i < 8 ? r.m[i] : Math.max(r.m[8], r.m[9]); S.niva[i] = v > S.niva[i] ? v : S.niva[i] * 0.8; }
        { const H = S.hist; H.tak.v[H.tak.i] = r.m[19] || 0; H.tak.i = (H.tak.i + 1) % H.tak.v.length; H.glue.v[H.glue.i] = r.m[20] || 0; H.glue.i = (H.glue.i + 1) % H.glue.v.length;
          S.grVisad.tak = Math.abs(r.m[19]) > Math.abs(S.grVisad.tak) ? r.m[19] : S.grVisad.tak + (r.m[19] - S.grVisad.tak) * 0.25; S.grVisad.glue = Math.abs(r.m[20]) > Math.abs(S.grVisad.glue) ? r.m[20] : S.grVisad.glue + (r.m[20] - S.grVisad.glue) * 0.25;
          if (r.m[10] > S.tpMax) S.tpMax = r.m[10]; if (r.m[13] > 0.5 && r.m[11] > -60) { S.lufsN = (S.lufsN || 0) + 1; S.lufsSum = (S.lufsSum || 0) + Math.pow(10, r.m[11] / 10); S.lufsInt = 10 * Math.log10(S.lufsSum / S.lufsN); } }
        if (S.nedre === "mas" && $("#arr #mspek") && ((S.pulsN = (S.pulsN || 0) + 1) & 1)) { const sc = await nat("engine.scope"); if (sc && sc.spec) S.scope = sc; }   // spektrum/goniometer bara när MASTER-fliken syns, varannan puls
        const spelade = S.playing; S.playing = r.m[13] > 0.5; S.phase = r.m[14]; S.bpmNu = r.m[15];
        if (spelade !== S.playing) document.body.classList.toggle("spelar", S.playing);
        // låtens del och scen från motorn: när song-läget går vidare följer sidan med (scen, mönster per grupp, ARRANGE)
        const gm = r.m[18] | 0; $$("#livePads button").forEach((b, i) => { if (i < 7) b.classList.toggle("nu", !!(gm & (1 << (i + 1)))); }); if (S.nedre === "live") { const x = S.playing ? ((Math.floor(S.phase) % 16) * 100 / 16) + "%" : null; $$("#gseq .ph").forEach((p) => { p.style.display = x == null ? "none" : "block"; if (x != null) p.style.left = x; }); }
        const six = r.m[16] | 0, scn = r.m[17] | 0; if (six !== S.songIx || (S.P.songOn && scn !== S.scen && scn >= 0)) { S.songIx = six; if (scn >= 0 && S.P.scenes[scn] && S.P.songOn) { S.scen = scn; S.P.scenes[scn].pat.forEach((p, gi) => { S.P.g[gi].cur = p; }); ritaPatRad(); ritaRader(); ritaGrid(); } ritaSong(); ritaArr(); }
        (r.h || []).forEach((mask, gi) => { if (mask) { S.lastHit[gi] = performance.now(); S.hitMask[gi] |= mask; for (let p = 0; p < 16; p++) if (mask & (1 << p)) lys(gi, p); } });
        const n = PT().bars * 16, st = Math.floor(S.phase) % n; $("#pos").textContent = $("#fpos").textContent = S.playing ? Math.floor(S.phase / 16) + 1 + "." + (Math.floor(st / 4) % 4 + 1) : "1.1";
        ritaGrid(); ritaMatare();
        const hs = S.peaks.map((v) => (klamp(1 + (20 * Math.log10(Math.max(1e-5, v))) / 60, 0, 1) * 100).toFixed(0) + "%");
        $$("#grupper .grp").forEach((b, i) => { const bar = b.querySelector("i b"); if (bar) bar.style.height = hs[i]; });
        $$("#mix .strip .mt b").forEach((b, i) => { b.style.height = hs[i]; });
        if ($("#arr").classList.contains("mix")) { if (S.mixLage === "g") mixStor.mt.forEach((mt, i) => { mt.firstChild.style.height = hs[i]; const u = mt.children[1]; if (u) { S.toppar[i] = Math.max((S.toppar[i] || 0) * 0.999, S.peaks[i]); u.style.bottom = (klamp(1 + (20 * Math.log10(Math.max(1e-5, S.toppar[i]))) / 60, 0, 1) * 100) + "%"; } }); else mixStor.mt.forEach((mt, i) => { if (((r.h || [])[S.mixLage] >> i) & 1) { mt.firstChild.style.height = "100%"; mt.firstChild.dataset.t = Date.now(); } else if (Date.now() - (+mt.firstChild.dataset.t || 0) > 120) mt.firstChild.style.height = "0%"; }); }
        window.__pulser++;
      }
      if (S.rec) { const ev = await nat("engine.events"); if (ev && ev.n > 0) { for (let i = 0; i < ev.n; i++) { const [g, p, pat, st, vel, note] = ev.ev.slice(i * 6, i * 6 + 6); S.P.g[g].pat[pat].g[p][st] = [vel, 0, note | 0]; } changed(); if (S.playing) { ritaGrid(); ritaRader(); ritaPatRad(); } } }
    } catch (e) { if (pulsFel++ < 3) { nat("log", { text: "puls: " + (e && e.stack || e) }); (window.__pulsFel = window.__pulsFel || []).push(String(e && e.stack || e)); } }
    setTimeout(puls, 33);
  }

  // ---------------------------------------------------------------------------------------- tangenter, MIDI
  const held = new Set();
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
    if (e.code === "Space") { e.preventDefault(); spela(!S.playing); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    // genvägar som fungerar överallt (även iPad med tangentbord, där det inte finns någon meny): cmd-S/O/N, piltangenter, Enter, Delete, Esc
    if (e.metaKey || e.ctrlKey) { const k = e.key.toLowerCase(); if (k === "s") { e.preventDefault(); spara(e.shiftKey); } else if (k === "o") { e.preventDefault(); window.seq4Menu().open(); } else if (k === "n") { e.preventDefault(); nytt(); } else if (k === "q" && !e.shiftKey) { e.preventDefault(); autospara(); nat("app.quit"); } return; }
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); valjPattern(klamp(GR().cur + (e.key === "ArrowRight" ? 1 : -1), 0, PATS - 1)); return; }
    // pil upp/ner i biblioteket (när listan senast klickats): bläddra och lyssna; Enter där = till vald pad. Annars byter pilarna grupp.
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && S.libFokus) { e.preventDefault(); const rader = $$("#lista .lj"); if (!rader.length) return; let i = rader.findIndex((b) => b.dataset.id === S.sel); i = klamp(i + (e.key === "ArrowDown" ? 1 : -1), 0, rader.length - 1); S.lyssnar = false; rader[i].click(); rader[i].scrollIntoView({ block: "nearest" }); return; }
    if (e.key === "Enter" && S.libFokus && S.sel) { e.preventDefault(); const m = S.lib.sounds.find((x) => x.id === S.sel); if (m) tilldela(m); return; }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); S.g = klamp(S.g + (e.key === "ArrowDown" ? 1 : -1), 0, G - 1); ritaAllt(); return; }
    { const gi = GXK.indexOf(e.key); if (gi >= 0 && !e.repeat && !e.metaKey) { e.preventDefault(); gxNer(gi + 1); return; } }
    if (e.key === "Enter") { e.preventDefault(); $("#rec").click(); return; }
    if ((e.key === "Backspace" || e.key === "Delete") && S.steg && stegNu()) { e.preventDefault(); sattSteg(S.steg.r, S.steg.s, false); S.steg = null; ritaGrid(); ritaSteg(); ritaRader(); ritaPatRad(); return; }
    if (e.key === "Escape") { e.preventDefault(); E.panic(); S.steg = null; ritaGrid(); ritaSteg(); return; }
    const k = KEYS.indexOf(e.key.toUpperCase()); if (k < 0 || e.repeat) return;
    const pi = ORD[k]; held.add(pi); S.pad = pi; slaPad(pi, e.shiftKey ? 0.6 : 1); ritaPadVal();
  });
  document.addEventListener("keyup", (e) => { const gi = GXK.indexOf(e.key); if (gi >= 0) { gxUpp(gi + 1); return; } const k = KEYS.indexOf(e.key.toUpperCase()); if (k < 0) return; const pi = ORD[k]; held.delete(pi); padUpp(pi); });
  window.seq4Midi = (st, a, b) => {
    const typ = st & 0xf0, pi = a - 36;
    if (typ === 0x90 && b > 0 && pi >= 0 && pi < 16) { S.pad = pi; slaPad(pi, b / 127); ritaPadVal(); }
    else if ((typ === 0x80 || (typ === 0x90 && b === 0)) && pi >= 0 && pi < 16) { if (GR().pads[pi].mode) E.release(S.g, pi); }
    else if (typ === 0xb0 && a === 1) { /* modhjul: inget än */ }
    if (typ === 0x90 && b > 0 && (st & 0x0f) === 15) E.scTrig(b / 127);   // MIDI-kanal 16 = sidechain-trigg (vilken ton som helst)
  };

  // ---------------------------------------------------------------------------------------- projekt: nytt, öppna, spara, export
  async function nytt() { if (S.dirty && !confirm("Discard the changes to \u201c" + S.P.name + "\u201d?")) return; S.P = newProject(); S.path = ""; S.g = 0; S.pad = 0; S.scen = -1; S.dirty = false; S.undo = []; S.redo = []; lastSnap = toJson(S.P); $("#titel").classList.remove("andrad"); spela(false); await E.load(); ritaAllt(); }
  async function oppna(r) { if (!r || !r.ok) return; try { S.P = fromJson(r.json); } catch (e) { return toast("Could not read the project: " + e.message); } S.path = r.path || ""; S.P.name = r.name || S.P.name; S.g = 0; S.pad = 0; S.scen = -1; S.dirty = false; S.undo = []; S.redo = []; lastSnap = toJson(S.P); $("#titel").classList.remove("andrad"); spela(false); await E.load(); ritaAllt(); nat("prefs.set", { key: "last", value: S.path }); }
  window.addEventListener("pagehide", autospara);
  async function spara(som) { const r = await nat("project.save", { json: toJson(S.P), name: S.P.name, as: !!som || !S.path }); if (r && r.ok) { S.path = r.path; if (r.name && r.name !== S.P.name) { S.P.name = r.name; } S.dirty = false; $("#titel").classList.remove("andrad"); ritaTitel(); toast("Saved"); nat("prefs.set", { key: "last", value: S.path }); clearTimeout(autoT); nat("project.autosave.clear"); } }
  async function exportera(stems) { const bars = Math.max(...S.P.g.map((g) => g.pat[g.cur].bars)); const n = prompt("Bars to export (the patterns playing now, looped):", String(bars * 4)); if (!n) return; toast("Rendering\u2026"); const r = await nat("render", { json: toJson(S.P), bars: klamp(+n || 4, 1, 256), stems: !!stems, name: S.P.name }); toast(r && r.ok ? "Exported " + r.path : "Export failed"); }
  window.seq4Menu = (v) => ({ new: nytt, open: async () => oppna(await nat("project.open")), save: () => spara(false), saveas: () => spara(true), export: () => exportera(false), library: valjMapp, undo, redo })[v]?.();
  window.seq4Open = async (path) => oppna(await nat("project.read", { path }));
  window.seq4Quit = () => {};
  async function valjMapp() { const r = await nat("lib.pick"); if (r && r.ok) { await laddaLib(); toast("Library: " + r.root); } else if (r && r.root !== undefined) toast("That folder has no BLONDA SOUNDS library (_Library)."); }
  $("#meny").onclick = (e) => meny(e, [["NEW", nytt], ["OPEN\u2026", () => seq4Menu("open")], ["SAVE", () => spara(false)], ["SAVE AS\u2026", () => spara(true)], ["RENAME", () => namnge("Project", S.P.name, (n) => { S.P.name = n; changed(true); ritaTitel(); })], ["EXPORT AUDIO\u2026", () => exportera(false)], ["EXPORT STEMS\u2026", () => exportera(true)], ["SOUNDS FOLDER\u2026", valjMapp], [(S.farg ? "\u25cf " : "\u25cb ") + "PAD COLOURS (SEQ.3)", () => sattFarg(!S.farg)]]);
  // färger per pad som i SEQ.3 (inställning, sparas): padens färg på pad, rad i rutnätet, block, noter, fält och mixerremsa
  const PALETT = ["#E9C54A", "#F07AB0", "#6FD0C5", "#B9A6FF", "#FF8A3D", "#6BE28C", "#E2F53C", "#EE6A2C", "#F5A3C7", "#8AD9FF", "#D7C4FF", "#FFD27A", "#9BE8B1", "#FF7A7A", "#C9F26B", "#7FD8E6"];
  function sattFarg(on) { S.farg = !!on; document.documentElement.classList.toggle("farg", S.farg); nat("prefs.set", { key: "farg", value: S.farg ? "ja" : "nej" }); ritaAllt(); }
  window.__sattFarg = sattFarg;
  $("#libPick").onclick = valjMapp; $("#libRoot").onclick = () => nat("lib.reveal");
  function ritaTitel() { $("#titel").textContent = S.P.name.toUpperCase(); document.title = "BLONDA SEQ.4 \u2013 " + S.P.name; }

  // ---------------------------------------------------------------------------------------- små hjälpare: meny, namn, besked, tema, version
  function meny(e, rader) {
    const P = $("#popup"); P.innerHTML = ""; rader.forEach(([t, f]) => { const b = el("button", "", t); b.onclick = () => { P.hidden = true; f(); }; P.appendChild(b); });
    P.hidden = false; const x = Math.min(e.clientX, window.innerWidth - 220), y = Math.min(e.clientY, window.innerHeight - P.offsetHeight - 10); P.style.left = x + "px"; P.style.top = y + "px";
    setTimeout(() => document.addEventListener("pointerdown", (ev) => { if (!P.contains(ev.target)) P.hidden = true; }, { once: true }), 0);
  }
  function namnge(vad, nu, done) { const n = prompt(vad + " name:", nu || ""); if (n != null) done(n.trim()); }
  let toastT = 0;
  function toast(t, ms) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove("on"), ms || 5000); }
  const GLYF = { "0": "01110100011000110001100011000101110", "1": "00100011000010000100001000010001110", "2": "01110100010000100010001000100011111", "3": "11111000100010000010000011000101110", "4": "00010001100101010010111110001000010", "5": "11111100001111000001000011000101110", "6": "00110010001000011110100011000101110", "7": "11111000010001000100010000100001000", "8": "01110100011000101110100011000101110", "9": "01110100011000101111000010001001100", ".": "00000000000000000000000000110001100", " ": "00000000000000000000000000000000000", E: "11111100001000011110100001000011111", Q: "01110100011000110001101011001001101", S: "01111100001000001110000010000111110", V: "10001100011000110001100010101000100" };
  // text som prickar (som MASTER:s version), som SVG så att den ritas lika överallt
  function prickar(c, text) {
    const n = text.length, kol = n * 6 - 1, W = kol, H = 7; let out = "";
    for (let i = 0; i < n; i++) { const gl = GLYF[text[i]] || GLYF[" "]; for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) out += `<circle cx="${i * 6 + x + 0.5}" cy="${y + 0.5}" r=".36" fill="currentColor" opacity="${gl[y * 5 + x] === "1" ? 1 : 0.09}"/>`; }
    c.setAttribute("viewBox", `0 0 ${W} ${H}`); c.setAttribute("preserveAspectRatio", "xMinYMid meet"); c.innerHTML = out;
  }
  function sattTema(t) { document.documentElement.dataset.tema = t; nat("prefs.set", { key: "tema", value: t }); prickar($("#ver"), "SEQ.4 " + S.version); ritaMatare(); }
  $("#tema").onclick = () => sattTema(document.documentElement.dataset.tema === "mork" ? "ljus" : "mork");
  $("#ver").title = "BLONDA SEQ.4"; $("#ver").onclick = () => toast("BLONDA SEQ.4 version " + S.version);
  $$("#libTab button").forEach((b) => (b.onclick = () => { S.tab = b.dataset.t; $$("#libTab button").forEach((x) => x.classList.toggle("on", x === b)); ritaLista(); }));
  $("#q").oninput = () => { S.q = $("#q").value; ritaLista(); }; $("#typ").onchange = () => { S.typ = $("#typ").value; ritaLista(); };

  document.addEventListener("pointerdown", (e) => { S.libFokus = !!e.target.closest("#lib"); }, true);
  document.addEventListener("gesturestart", (e) => e.preventDefault());   // iPad: ingen zoom av hela sidan (vågformen har egen nyp)
  document.addEventListener("dragover", (e) => e.preventDefault()); document.addEventListener("drop", (e) => e.preventDefault());
  function ritaAllt() { ritaTitel(); ritaGrupper(); ritaPads(); ritaPatRad(); ritaSong(); ritaRader(); ritaGrid(); ritaPanel(); ritaSteg(); ritaArr(); ritaMixStor(); ratBpm.rita(); ratSwing.rita(); $("#bpmTxt").textContent = S.P.bpm.toFixed(0); }
  window.__S = S; window.__E = E; window.__laddaLib = laddaLib; window.__tilldela = tilldela; window.__chop = chop; window.__toJson = () => toJson(S.P); window.__ritaAllt = ritaAllt;

  // ---------------------------------------------------------------------------------------- start
  (async () => {
    S.P = newProject();
    const info = (await nat("info")) || {}; S.info = info; S.version = info.version || "0.0.0";
    try { const fd = await nat("fx.defaults"); if (fd && fd.json) FXSTD = JSON.parse(fd.json); } catch (e) {}
    const tema = (await nat("prefs.get", { key: "tema" })) || {}; if (tema.value === "ljus") document.documentElement.dataset.tema = "ljus";
    const farg = (await nat("prefs.get", { key: "farg" })) || {}; S.farg = farg.value === "ja"; document.documentElement.classList.toggle("farg", S.farg);
    prickar($("#ver"), "SEQ.4 " + S.version);
    const au = await nat("audio.start"); if (au && !au.ok) toast("Audio could not start: " + au.error);
    await laddaLib();
    ritaAllt(); puls();
    await E.load(); lastSnap = toJson(S.P);
    const last = (await nat("prefs.get", { key: "last" })) || {};
    if (last.value && !info.selftest) { const r = await nat("project.read", { path: last.value }); if (r && r.ok) await oppna(r); }
    if (!info.selftest) { const a = await nat("project.autosave.read"); if (a && a.ok && a.json) { await oppna({ ok: true, json: a.json, path: a.path, name: a.name }); S.dirty = true; $("#titel").classList.add("andrad"); ritaTitel(); toast("Restored unsaved changes"); } }
    if (info.selftest) { const s = document.createElement("script"); s.src = "selftest.js"; document.body.appendChild(s); }
    document.documentElement.classList.add("klar");
  })();
})();
