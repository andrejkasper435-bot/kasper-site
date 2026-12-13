#!/usr/bin/env python3
"""Анонимная проверка продакшена Vercel через внешний прокси (наш IP блокирует Vercel)."""
import json, re, time, urllib.request, urllib.error

PROXY = "https://r.jina.ai/"
sm = open("/workspace/kasper-vercel/sitemap.xml", encoding="utf-8").read()
locs = re.findall(r"<loc>(.*?)</loc>", sm)
stats = {"sitemap": len(locs), "http_200": 0, "pages": 0, "ld": 0, "json_err": 0, "canon_bad": 0}
bad = []
for u in locs:
    try:
        req = urllib.request.Request(PROXY + u, headers={"x-respond-with": "html", "x-no-cache": "true"})
        with urllib.request.urlopen(req, timeout=90) as r:
            code = r.status
            body = r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        code, body = e.code, ""
    except Exception as e:
        code, body = 0, str(e)
    if code != 200:
        bad.append("%s -> %s" % (u, code)); print("HTTP", code, u, flush=True)
        time.sleep(2); continue
    stats["http_200"] += 1
    stats["pages"] += 1
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', body, re.S)
    if blocks:
        stats["ld"] += 1
        for b in blocks:
            try:
                json.loads(b)
            except Exception as e:
                stats["json_err"] += 1
                bad.append("%s: ld+json %s" % (u, e))
    canon = re.findall(r'<link rel="canonical" href="([^"]+)"', body)
    if len(canon) != 1 or canon[0] != u:
        stats["canon_bad"] += 1
        bad.append("%s: canonical %s" % (u, canon))
    time.sleep(2)
print(json.dumps(stats, ensure_ascii=False))
print("ПРОБЛЕМ:", len(bad))
for b in bad:
    print("  ", b)
