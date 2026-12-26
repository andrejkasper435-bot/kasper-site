#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Иконки приложения «Презентации»: графит + лайм, стопка слайдов."""
import os
from PIL import Image, ImageDraw

BASE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(BASE, "img")
os.makedirs(IMG, exist_ok=True)

GRAPHITE = (20, 23, 28)
GRAPHITE_2 = (42, 48, 58)
LIME = (198, 242, 78)
WHITE = (247, 248, 245)


def icon(size, path, maskable=False):
    img = Image.new("RGB", (size, size), GRAPHITE)
    d = ImageDraw.Draw(img)
    pad = int(size * (0.26 if maskable else 0.16))
    side = size - 2 * pad

    def frame(x, y, w, h, fill, radius, outline=None):
        d.rounded_rectangle([x, y, x + w, y + h], radius=radius, fill=fill,
                            outline=outline, width=max(1, int(size * 0.012)))

    # задние два слайда — приглушённый графит
    frame(pad + int(side * 0.14), pad + int(side * 0.06), int(side * 0.72), int(side * 0.52),
          GRAPHITE_2, int(side * 0.09))
    frame(pad + int(side * 0.07), pad + int(side * 0.20), int(side * 0.72), int(side * 0.52),
          GRAPHITE_2, int(side * 0.09))
    # передний слайд — лаймовый
    fx = pad
    fy = pad + int(side * 0.34)
    fw = int(side * 0.72)
    fh = int(side * 0.52)
    frame(fx, fy, fw, fh, LIME, int(side * 0.09))
    # полосы «текста» внутри слайда
    d.rounded_rectangle([fx + int(fw * 0.12), fy + int(fh * 0.18), fx + int(fw * 0.62), fy + int(fh * 0.32)],
                        radius=int(fh * 0.07), fill=GRAPHITE)
    d.rounded_rectangle([fx + int(fw * 0.12), fy + int(fh * 0.42), fx + int(fw * 0.48), fy + int(fh * 0.52)],
                        radius=int(fh * 0.05), fill=(30, 36, 28))
    d.rounded_rectangle([fx + int(fw * 0.12), fy + int(fh * 0.62), fx + int(fw * 0.40), fy + int(fh * 0.72)],
                        radius=int(fh * 0.05), fill=(30, 36, 28))
    # маркер курсора/акцента
    d.polygon([(fx + int(fw * 0.70), fy + int(fh * 0.16)),
               (fx + int(fw * 0.70), fy + int(fh * 0.62)),
               (fx + int(fw * 0.56), fy + int(fh * 0.50))], fill=WHITE)
    img.save(path, "PNG")
    print(path, img.size)


if __name__ == "__main__":
    icon(192, os.path.join(IMG, "icon-192.png"))
    icon(512, os.path.join(IMG, "icon-512.png"))
    icon(512, os.path.join(IMG, "icon-maskable-512.png"), maskable=True)
    icon(180, os.path.join(IMG, "apple-touch-icon.png"))
