#!/usr/bin/env python3
"""Проверка зеркала gh-pages: коды 200, ld+json, canonical, относительные ссылки."""
import json, re, os, urllib.request, urllib.error, time

ROOT = "/tmp/ghp2"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
PAGES = "https://andrejkasper435-bot.github.io/kasper-site"


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, ""
    except Exception as e:
        return 0, str(e)


def main():
    sm = open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8").read()
    locs = re.findall(r"<loc>(.*?)</loc>", sm)
    bad, stats = [], {"sitemap": len(locs), "ok": 0, "ld": 0, "json_err": 0, "canon_bad": 0, "abs_link": 0}
    for u in locs:
        path = u.replace("https://kasper-vercel.vercel.app", PAGES)
        code, body = get(path)
        if code != 200:
            bad.append("%s -> %s" % (path, code))
            print("HTTP", code, path, flush=True)
            time.sleep(1)
            continue
        stats["ok"] += 1
        blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', body, re.S)
        if blocks:
            stats["ld"] += 1
            for b in blocks:
                try:
                    json.loads(b)
                except Exception as e:
                    stats["json_err"] += 1
                    bad.append("%s: ld+json %s" % (path, e))
        canon = re.findall(r'<link rel="canonical" href="([^"]+)"', body)
        if len(canon) != 1 or not canon[0].startswith("https://kasper-vercel.vercel.app"):
            stats["canon_bad"] += 1
            bad.append("%s: canonical %s" % (path, canon))
        # внутренних абсолютных ссылок быть не должно
        for m in re.findall(r'(?:href|src)="(/[^"]*)"', body):
            if m.startswith("//"):
                continue
            stats["abs_link"] += 1
            bad.append("%s: абсолютная ссылка %s" % (path, m))
        time.sleep(0.5)
    print(json.dumps(stats, ensure_ascii=False))
    print("ПРОБЛЕМЫ:", len(bad))
    for b in bad[:40]:
        print("  ", b)


if __name__ == "__main__":
    main()
