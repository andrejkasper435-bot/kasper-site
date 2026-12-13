#!/usr/bin/env python3
"""Ждать, пока Vercel задеплоит новый sitemap."""
import time, urllib.request

url = "https://r.jina.ai/https://kasper-vercel.vercel.app/sitemap.xml"
for i in range(60):
    try:
        req = urllib.request.Request(url, headers={"x-respond-with": "html"})
        body = urllib.request.urlopen(req, timeout=90).read().decode("utf-8", "replace")
    except Exception as e:
        body = ""
    if "arb/tbank-kreditka-27<" in body:
        print("DEPLOYED try", i, flush=True)
        break
    time.sleep(10)
else:
    print("НЕ ЗАДЕПЛОЕНО за 10 минут", flush=True)
