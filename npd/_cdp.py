#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Минимальный драйвер Chromium через CDP (websocket) для проверки страницы НПД."""
import json
import subprocess
import sys
import time
import urllib.request

import websocket  # из venv


class Chrome:
    def __init__(self, port=9333, headless=True):
        args = ["/usr/bin/chromium", "--remote-debugging-port=%d" % port,
                "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
                "--user-data-dir=/tmp/cdp-profile-%d" % port,
                "--no-proxy-server", "--proxy-bypass-list=*",
               
                "--window-size=430,900"]
        if headless:
            args.append("--headless=new")
        self.proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        self.port = port
        self.msg_id = 0
        self.ws = None
        self.events = []
        for _ in range(80):
            try:
                r = urllib.request.urlopen("http://127.0.0.1:%d/json/version" % port, timeout=1)
                json.load(r)
                break
            except Exception:
                time.sleep(0.25)
        else:
            raise RuntimeError("chromium не поднялся")

    def new_page(self, url):
        req = urllib.request.Request("http://127.0.0.1:%d/json/new?%s" % (self.port, urllib.parse.quote(url, safe="")),
                                     method="PUT")
        r = urllib.request.urlopen(req)
        info = json.load(r)
        self.ws = websocket.create_connection(info["webSocketDebuggerUrl"], timeout=60)
        self.send("Runtime.enable")
        self.send("Log.enable")
        self.send("Page.enable")
        self.send("Page.navigate", {"url": url})
        time.sleep(2.5)
        return info

    def send(self, method, params=None):
        self.msg_id += 1
        mid = self.msg_id
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("method") in ("Runtime.consoleAPICalled", "Runtime.exceptionThrown",
                                     "Log.entryAdded"):
                self.events.append(msg)
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg.get("result", {})

    def eval(self, expr, awaitp=False):
        r = self.send("Runtime.evaluate", {
            "expression": expr, "awaitPromise": awaitp, "returnByValue": True})
        res = r.get("result", {})
        if r.get("exceptionDetails"):
            raise RuntimeError(json.dumps(r["exceptionDetails"], ensure_ascii=False)[:800])
        return res.get("value")

    def errors(self):
        out = []
        for e in self.events:
            if e["method"] == "Runtime.exceptionThrown":
                d = e["params"]["exceptionDetails"]
                out.append("EXC: " + (d.get("text", "") + " " + str(d.get("exception", {}).get("description", "")))[:400])
            elif e["method"] == "Runtime.consoleAPICalled":
                if e["params"]["type"] in ("error", "warning"):
                    txt = " ".join(str(a.get("value", a.get("description", ""))) for a in e["params"]["args"])
                    out.append(e["params"]["type"].upper() + ": " + txt[:400])
            elif e["method"] == "Log.entryAdded":
                en = e["params"]["entry"]
                if en.get("level") in ("error",):
                    out.append("LOG: " + str(en.get("text"))[:300])
        return out

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        self.proc.terminate()


import urllib.parse  # noqa: E402


if __name__ == "__main__":
    c = Chrome()
    c.new_page(sys.argv[1])
    print(json.dumps(c.eval("document.title"), ensure_ascii=False))
    print(c.errors())
    c.close()
