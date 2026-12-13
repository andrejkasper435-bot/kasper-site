#!/usr/bin/env python3
"""Сборка зеркала gh-pages из main: абсолютные внутренние ссылки -> относительные.

Запуск: python3 build_mirror.py <out_dir>
Канонические URL и sitemap/robots остаются на главный домен.
"""
import os, re, shutil, sys

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "_mirror")

SKIP_DIRS = {".git", "_mirror", "node_modules", "__pycache__"}
SKIP_FILES = {"build_schema.py", "build_mirror.py", "verify_schema.py",
              "check_live.py", "check_mirror.py", "check_status.py"}


def target_for(path):
    """Абсолютный путь сайта -> путь файла в зеркале, либо None."""
    p = path.lstrip("/")
    if p in ("", "index.html"):
        return "index.html"
    if p == "feed.xml":
        return "blog/rss.xml"
    if p == "blog/rss.xml":
        return "blog/rss.xml"
    if p == "blog":
        return "blog/index.html"
    if p.startswith("blog/"):
        return p + ".html"
    if p == "arb":
        return "arb/index.html"
    if p.startswith("arb/"):
        return p.rstrip("/") + "/index.html"
    if p == "kalkulyator":
        return "kalkulyator/index.html"
    if p.startswith("uslugi/"):
        return p + ".html"
    if p == "policy":
        return "policy.html"
    if p == "checklist":
        return "checklist.html"
    if p.startswith("checklist-"):
        return p + ".html"
    if p in ("styles.css", "favicon.svg", "og.jpg", "app.js"):
        return p
    return None


def rel(frm_dir, target):
    r = os.path.relpath(target, frm_dir)
    return r.replace(os.sep, "/")


def rewrite(html, frm_dir):
    def repl(m):
        attr, url = m.group(1), m.group(2)
        if not url.startswith("/") or url.startswith("//"):
            return m.group(0)
        frag = ""
        if "#" in url:
            url, frag = url.split("#", 1)
            frag = "#" + frag
        if url.startswith("/"):
            t = target_for(url)
            if not t:
                return m.group(0)
            return '%s="%s%s"' % (attr, rel(frm_dir, t), frag)
        return m.group(0)
    return re.sub(r'\b(href|src)="([^"]+)"', repl, html)


def main():
    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        rel_dir = os.path.relpath(dirpath, ROOT)
        target_dir = OUT if rel_dir == "." else os.path.join(OUT, rel_dir)
        os.makedirs(target_dir, exist_ok=True)
        for fn in filenames:
            if fn in SKIP_FILES:
                continue
            src = os.path.join(dirpath, fn)
            dst = os.path.join(target_dir, fn)
            if fn.endswith(".html"):
                html = open(src, encoding="utf-8").read()
                out = rewrite(html, "." if rel_dir == "." else rel_dir)
                open(dst, "w", encoding="utf-8").write(out)
            else:
                shutil.copy2(src, dst)
    print("зеркало собрано в", OUT)


if __name__ == "__main__":
    main()
