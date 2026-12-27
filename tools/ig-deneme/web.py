import re, sys, json, time
from playwright.sync_api import sync_playwright
code = sys.argv[1]
MOB = "Mozilla/5.0 (Linux; Android 14; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    for name, ua, url in [("mobil", MOB, f"https://www.instagram.com/reel/{code}/"),
                          ("masaustu", None, f"https://www.instagram.com/reel/{code}/"),
                          ("embed", MOB, f"https://www.instagram.com/reel/{code}/embed/captioned/")]:
        kw = {"user_agent": ua, "viewport": {"width": 412, "height": 900}} if ua else {}
        c = b.new_context(**kw); pg = c.new_page(); media = []
        pg.on("request", lambda r: media.append(r.url) if ".mp4" in r.url else None)
        try:
            pg.goto(url, wait_until="domcontentloaded", timeout=30000); time.sleep(6)
            h = pg.content()
            print("WEB", name, "son adres:", pg.url[:90], "| baslik:", pg.title()[:60], "| boy:", len(h),
                  "| mp4 istegi:", len(media), [m[:60] for m in media[:2]],
                  "| video etiketi:", pg.evaluate("[...document.querySelectorAll('video')].map(v=>(v.currentSrc||v.src).slice(0,60))"),
                  "| video_versions:", h.count("video_versions"), "| video_url:", h.count("video_url"), "| og:video:", h.count("og:video"))
        except Exception as e: print("WEB", name, "HATA", str(e)[:200])
        c.close()
    b.close()
