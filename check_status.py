#!/usr/bin/env python3
"""Статус-код всех URL сайта через внешний анонимный прокси (Vercel блокирует наш IP)."""
import re, sys, time, urllib.request, urllib.error

PROXY = "https://r.jina.ai/"
sm = open("/workspace/kasper-vercel/sitemap.xml", encoding="utf-8").read()
locs = re.findall(r"<loc>(.*?)</loc>", sm)
bad = []
for u in locs:
    url = PROXY + u
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0",
                                                   "x-respond-with": "text"})
        with urllib.request.urlopen(req, timeout=60) as r:
            code = r.status
            body = r.read().decode("utf-8", "replace")
        ok = code == 200 and "Title:" in body
    except urllib.error.HTTPError as e:
        code, ok = e.code, False
    except Exception as e:
        code, ok = str(e), False
    print(("OK  " if ok else "FAIL"), code, u, flush=True)
    if not ok:
        bad.append((u, code))
    time.sleep(2)
print("ВСЕГО:", len(locs), "проблем:", len(bad))
for b in bad:
    print("  ", b)
