#!/usr/bin/env python3
"""Ждать деплой: страница гайда содержит 'Рекламодатель'."""
import time, urllib.request

url = "https://r.jina.ai/https://kasper-vercel.vercel.app/arb/ekvairing-guide/"
for i in range(60):
    try:
        req = urllib.request.Request(url, headers={"x-respond-with": "html"})
        body = urllib.request.urlopen(req, timeout=90).read().decode("utf-8", "replace")
    except Exception as e:
        body = ""
    if "Рекламодатель" in body:
        print("DEPLOYED try", i, flush=True)
        break
    time.sleep(10)
else:
    print("НЕ ЗАДЕПЛОЕНО за 10 минут", flush=True)
