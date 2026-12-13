#!/usr/bin/env python3
"""Проверка микроразметки и sitemap перед деплоем."""
import json, re, os, html, glob

ROOT = os.path.dirname(os.path.abspath(__file__))
errors = []
stats = {"pages": 0, "ld_blocks": 0, "faq": 0}


def text_of(s):
    s = re.sub(r'<script.*?</script>', ' ', s, flags=re.S)
    s = re.sub(r'<style.*?</style>', ' ', s, flags=re.S)
    s = re.sub(r'<[^>]+>', ' ', s)
    return html.unescape(re.sub(r'\s+', ' ', s))


files = []
for pat in ("index.html", "checklist.html", "policy.html", "blog/*.html",
            "uslugi/*.html", "kalkulyator/*.html", "arb/index.html", "arb/*/index.html"):
    files += sorted(glob.glob(os.path.join(ROOT, pat)))

for f in files:
    rel = os.path.relpath(f, ROOT)
    if rel.startswith("arb/zaym-495-podbor"):
        continue
    s = open(f, encoding="utf-8").read()
    stats["pages"] += 1
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', s, re.S)
    if not blocks:
        errors.append("%s: нет ld+json" % rel)
    for i, b in enumerate(blocks):
        stats["ld_blocks"] += 1
        try:
            data = json.loads(b)
        except Exception as e:
            errors.append("%s: блок %d не парсится: %s" % (rel, i, e))
            continue
        if "{{" in b or "}}" in b:
            errors.append("%s: плейсхолдер в блоке %d" % (rel, i))
        # FAQ: вопрос и ответ должны быть в видимом тексте
        body = text_of(s)
        for node in data.get("@graph", [data]):
            if node.get("@type") == "FAQPage":
                stats["faq"] += 1
                for q in node.get("mainEntity", []):
                    qn = q.get("name", "").strip()
                    an = q.get("acceptedAnswer", {}).get("text", "").strip()
                    if qn not in body:
                        errors.append("%s: вопрос не виден: %r" % (rel, qn))
                    if an not in body:
                        errors.append("%s: ответ не виден: %r" % (rel, an[:60]))
    canon = re.findall(r'<link rel="canonical" href="([^"]+)"', s)
    if len(canon) != 1:
        errors.append("%s: canonical — %d шт." % (rel, len(canon)))
    if len(blocks) > 1:
        errors.append("%s: несколько ld+json блоков (%d)" % (rel, len(blocks)))

sm = open(os.path.join(ROOT, "sitemap.xml"), encoding="utf-8").read()
locs = re.findall(r'<loc>(.*?)</loc>', sm)
stats["sitemap"] = len(locs)
if any("rss.xml" in l for l in locs):
    errors.append("sitemap: содержит rss.xml")
if len(set(locs)) != len(locs):
    errors.append("sitemap: дубли")

print(json.dumps(stats, ensure_ascii=False))
for e in errors:
    print("ОШИБКА:", e)
print("итого ошибок:", len(errors))
