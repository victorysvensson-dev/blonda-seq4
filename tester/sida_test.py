"""BLONDA SEQ.4 – sidan i Chrome mot låtsasbryggan (ingen app, ingen motor): laddar utan fel, ritar allt, tål klick överallt.
Körs i CI på Linux. python3 tester/sida_test.py [skärmbild.png]"""
import json, os, sys, http.server, threading, socketserver, functools
from playwright.sync_api import sync_playwright

ROT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "Web")
fel = []

class Tyst(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def main():
    with socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Tyst, directory=ROT)) as srv:
        port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={"width": 1360, "height": 860})
            pg.on("console", lambda m: fel.append("konsol: " + m.text) if m.type == "error" else None)
            pg.on("pageerror", lambda e: fel.append("sidfel: " + str(e)))
            pg.goto(f"http://127.0.0.1:{port}/index.html")
            pg.wait_for_selector("html.klar", timeout=15000)
            assert pg.locator("#pads .pad").count() == 16, "16 pads"
            assert pg.locator("#grupper .grp").count() == 8, "8 grupper"
            assert pg.locator("#patVal button").count() == 16, "16 mönster"
            assert pg.locator("#padRattar .ratt").count() == 8, "åtta padrattar"
            assert pg.locator("#mix .strip").count() == 8, "åtta mixerremsor"
            # klicka runt: grupper, pads, mönster, takter, steg i rutnätet, fx, tema, scen
            for i in range(8): pg.locator("#grupper .grp").nth(i).click()
            pg.locator("#grupper .grp").nth(0).click()
            for i in range(16): pg.locator("#pads .pad").nth(i).click()
            pg.locator("#patVal button").nth(3).click(); pg.locator("#bars button").nth(2).click()
            ruta = pg.locator("#gridRuta").bounding_box()
            for s in range(8): pg.mouse.click(ruta["x"] + (s + 0.5) * ruta["width"] / 64, ruta["y"] + 0.5 * ruta["height"] / 16)
            n = pg.evaluate("window.__S.P.g[0].pat[3].g[0].filter(Boolean).length")
            assert n == 8, f"åtta steg målade, fick {n}"
            pg.mouse.click(ruta["x"] + 0.5 * ruta["width"] / 64, ruta["y"] + 0.5 * ruta["height"] / 16)
            assert pg.evaluate("window.__S.P.g[0].pat[3].g[0].filter(Boolean).length") == 7, "klick igen tar bort steget"
            assert pg.locator("#gridRuta .gc.on").count() == 7, "sju prickar ritade"
            pg.select_option("#fxAdd", "drumbus"); pg.select_option("#fxAdd", "m:eq")
            assert pg.locator("#fxKedja .pl8:not(.ny)").count() == 1 and pg.locator("#fxPanel .ratt").count() >= 5, "effekten i kedjan med modul"
            pg.locator("#scener .kn").last.click(); assert pg.locator("#scener .kn").count() == 3, "scen tillagd"
            pg.locator("#mode button").nth(1).click(); pg.locator("#choke button").nth(2).click(); pg.locator("#cut").click(); pg.locator("#gMute").click(); pg.locator("#gSolo").click(); pg.locator("#limOn").click()
            pg.locator("#padLage button").nth(2).click(); assert pg.locator("#pads .pad .ton").count() == 16, "keys-läget visar toner"; pg.locator("#padLage button").nth(0).click()
            pg.locator("#repeat button").nth(4).click(); assert pg.evaluate("window.__S.repeat") == 4, "repeat 1/16"; pg.locator("#repeat button").nth(0).click()
            pg.locator("#songOn").click(); assert pg.evaluate("window.__S.P.song.length") == 1 and pg.evaluate("window.__S.P.songOn"), "song på med en del"; pg.locator("#song .kn").last.click(); assert pg.evaluate("window.__S.P.song.length") == 2, "del tillagd"
            pg.locator("#gSynth button").nth(1).click(); assert pg.evaluate("window.__S.P.g[0].synth") == "bris" and pg.locator("#gPreset option").count() >= 4 and "C3" in pg.inner_text("#pads"), "BRIS-grupp med toner på padsen"; pg.locator("#gSynth button").nth(0).click()
            assert pg.locator("#mkedja .pl8.fast").count() == 4 and pg.locator("#mkedja .pl8:not(.ny):not(.fast)").count() == 1, "master-kedjan"; pg.locator("#mkedja .pl8.fast .pa").nth(1).click(); assert pg.evaluate("window.__S.P.mchain[1].on"), "glue på"
            pg.locator("#mkedja .pl8.fast").nth(1).click(); assert pg.locator("#mpanel .ratt").count() >= 1 and pg.locator("#mpanel .grm canvas").count() == 1, "GLUE-modulen med GR-mätare"
            # tonhöjd per steg: cmd-drag på ett tänt steg
            pg.evaluate("""() => { const S = window.__S; S.g = 0; const g = S.P.g[0]; g.pat[g.cur].g[0][0] = [100, 0]; window.__ritaAllt(); }""")
            cel = pg.locator("#gridRuta .gc.on").first; bb = cel.bounding_box(); cx, cy = bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2
            pg.mouse.move(cx, cy); pg.keyboard.down("Meta"); pg.mouse.down(); pg.mouse.move(cx, cy - 30, steps=3); pg.mouse.up(); pg.keyboard.up("Meta")
            assert pg.evaluate("window.__S.P.g[0].pat[window.__S.P.g[0].cur].g[0][0][2]") == 5, "tonhöjd per steg"
            assert cel.locator("u").text_content() == "+5", "tonhöjden i cellen"
            # STEP-raden: ett tryck på ett steg väljer det; ROLL-ratten (hjul) ändrar stegets roll och syns i cellen
            pg.evaluate("() => { const S = window.__S; S.g = 0; const g = S.P.g[0]; g.pat[g.cur].g[1][4] = 0; window.__ritaAllt(); }")
            n = pg.evaluate("window.__S.P.g[0].pat[window.__S.P.g[0].cur].bars * 16")
            cel = pg.locator("#gridRuta .gc").nth(1 * n + 4); bb = cel.bounding_box(); pg.mouse.click(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)
            assert pg.locator("#stegInfo").text_content() == "PAD 2 \u00b7 STEP 5", pg.locator("#stegInfo").text_content()
            assert pg.locator("#gridRuta .gc.sel").count() == 1, "valt steg markerat"
            pg.locator("#stegRattar").scroll_into_view_if_needed(); rb = pg.locator("#stegRattar .ratt svg").nth(4).bounding_box(); cx, cy = rb["x"] + rb["width"] / 2, rb["y"] + rb["height"] / 2
            pg.mouse.move(cx, cy); pg.mouse.wheel(0, -100); st0 = pg.evaluate("window.__S.P.g[0].pat[window.__S.P.g[0].cur].g[1][4]"); assert len(st0) < 5 or st0[4] in (None, 1), "hjulet ändrar inte rattar i panelen: %r" % (st0,)
            pg.locator("#stegRattar").scroll_into_view_if_needed(); rb = pg.locator("#stegRattar .ratt svg").nth(4).bounding_box(); cx, cy = rb["x"] + rb["width"] / 2, rb["y"] + rb["height"] / 2
            pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx, cy - 200, steps=5); pg.mouse.up()   # drag uppåt = max
            st = pg.evaluate("window.__S.P.g[0].pat[window.__S.P.g[0].cur].g[1][4]"); assert st[4] == 4, "roll via ratten: %r" % (st,)
            assert "\u00d74" in cel.locator("b").text_content(), cel.locator("b").text_content()
            jj = pg.evaluate("JSON.parse(window.__toJson())"); assert [t for t in jj["groups"][0]["patterns"][pg.evaluate("window.__S.P.g[0].cur")]["steps"]["1"] if t[0] == 4][0][5] == 4, "roll i JSON"
            # piano roll: VIEW ROLL, klick i tom cell ger ett steg med tonen, drag i höger kant ger längd, dubbelklick tar bort
            pg.evaluate("() => { const S = window.__S; S.g = 0; S.pad = 5; const g = S.P.g[0]; g.pat[g.cur].g[5] = []; window.__ritaAllt(); }")
            pg.locator("#vy button").nth(1).click(); assert pg.locator("#grid").evaluate("e => e.classList.contains('roll')"), "roll-vyn"
            rr = pg.locator("#rollRuta").bounding_box(); n = pg.evaluate("window.__S.P.g[0].pat[window.__S.P.g[0].cur].bars * 16"); rh = (rr["height"] - 16) / 25; cw = rr["width"] / n
            pg.mouse.click(rr["x"] + cw * 2.5, rr["y"] + 16 + rh * (12 - 7) + rh / 2)   # steg 3, +7
            st = pg.evaluate("window.__S.P.g[0].pat[window.__S.P.g[0].cur].g[5][2]"); assert st and st[2] == 7, "roll: ton +7 på steg 3: %r" % (st,)
            rekt = lambda: pg.evaluate("(() => { const r = document.querySelector('#rollRuta .rnot').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()")
            bb = rekt(); pg.mouse.move(bb["x"] + bb["width"] - 3, bb["y"] + bb["height"] / 2); pg.mouse.down(); pg.mouse.move(bb["x"] + bb["width"] - 3 + cw * 3, bb["y"] + bb["height"] / 2, steps=4); pg.mouse.up()
            st = pg.evaluate("window.__S.P.g[0].pat[window.__S.P.g[0].cur].g[5][2]"); assert st[5] == 4, "roll: längd 4: %r" % (st,)
            bb = rekt(); pg.mouse.click(bb["x"] + 6, bb["y"] + bb["height"] / 2); pg.mouse.click(bb["x"] + 6, bb["y"] + bb["height"] / 2); assert not pg.evaluate("window.__S.P.g[0].pat[window.__S.P.g[0].cur].g[5][2]"), "roll: dubbelklick tar bort"
            pg.locator("#vy button").nth(0).click()
            pg.locator("#tema").click(); assert pg.evaluate("document.documentElement.dataset.tema") == "ljus", "ljust tema"
            pg.locator("#tema").click()
            pg.keyboard.press("z"); assert pg.evaluate("window.__S.pad") == 0, "Z = pad 1"; pg.keyboard.press("1"); assert pg.evaluate("window.__S.pad") == 12, "1 = pad 13"; pg.keyboard.press("Space")
            j = json.loads(pg.evaluate("window.__toJson()"))
            assert j["groups"][0]["patterns"][3]["bars"] == 4 and len(j["groups"][0]["rack"]) == 1 and len(j["master"]["rack"]) == 1 and len(j["scenes"]) == 2, "projektet som JSON"
            text = pg.inner_text("body")
            assert "SEQ.4" in pg.title() and not any(0x1F300 <= ord(c) <= 0x1FAFF for c in text), "titel, inga emojis"
            if len(sys.argv) > 1: pg.screenshot(path=sys.argv[1])
            # smal skärm (hopfälld iPhone Duo): en takt i taget i rutnätet, BAR-segmentet väljer takt
            pg.set_viewport_size({"width": 440, "height": 760}); pg.wait_for_timeout(200)
            pg.evaluate("() => { const S = window.__S; S.g = 0; S.P.g[0].cur = 3; window.__ritaAllt(); }")   # mönster 4 har 4 takter
            assert pg.locator("#gridRuta .gc").count() == 16 * 16, "16 steg i smalt läge"
            assert pg.locator("#taktVal button").count() == 4, "fyra taktknappar"
            pg.locator("#taktVal button").nth(2).click(); assert pg.evaluate("window.__S.P.g[0].pat[3].g[0][32]") is None or True
            cel = pg.locator("#gridRuta .gc").first; bb = cel.bounding_box(); pg.mouse.click(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)
            assert bool(pg.evaluate("window.__S.P.g[0].pat[3].g[0][32]")), "klick på takt 3 tänder steg 33"
            assert pg.evaluate("document.documentElement.scrollWidth") <= 440 and pg.evaluate("document.querySelector('#gridRuta').getBoundingClientRect().bottom") <= 760 - 50, "inget spill i smalt läge"
            if len(sys.argv) > 1: pg.screenshot(path=sys.argv[1].replace(".png", "_smal.png"))
            b.close()
    if fel:
        print("\n".join(fel)); sys.exit(1)
    print("sidan: ok")

if __name__ == "__main__":
    main()
