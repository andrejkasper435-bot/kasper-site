#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Иконки PWA для «Калькулятора НПД»: снежинка на тёмно-синем фоне."""
import math
from PIL import Image, ImageDraw

BG = (10, 15, 31)
GOLD = (230, 192, 101)
RED = (224, 69, 58)


def snowflake(draw, cx, cy, r, color, width):
    """Снежинка: 6 лучей, у каждого — веточки."""
    for i in range(6):
        a = math.radians(i * 60)
        x2 = cx + r * math.cos(a)
        y2 = cy + r * math.sin(a)
        draw.line([(cx, cy), (x2, y2)], fill=color, width=width)
        # веточки на 2/3 и 1/3 длины
        for f, ln in ((2 / 3, 0.30), (1 / 3, 0.22)):
            bx, by = cx + r * f * math.cos(a), cy + r * f * math.sin(a)
            for s in (-1, 1):
                a2 = a + s * math.radians(55)
                draw.line([(bx, by), (bx + r * ln * math.cos(a2), by + r * ln * math.sin(a2))],
                          fill=color, width=max(1, width - 1))
    # центр
    draw.ellipse([cx - width, cy - width, cx + width, cy + width], fill=color)


def make(size, path, maskable=False):
    img = Image.new("RGB", (size, size), BG)
    d = ImageDraw.Draw(img)
    pad = int(size * (0.20 if maskable else 0.12))
    r = (size - 2 * pad) / 2
    snowflake(d, size / 2, size / 2, r, GOLD, max(2, int(size * 0.055)))
    # красная точка-акцент снизу справа
    rr = size * 0.055
    d.ellipse([size * 0.74 - rr, size * 0.74 - rr, size * 0.74 + rr, size * 0.74 + rr], fill=RED)
    img.save(path, "PNG")
    print(path, img.size)


if __name__ == "__main__":
    import os
    base = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(base, "img")
    os.makedirs(out, exist_ok=True)
    make(192, os.path.join(out, "icon-192.png"))
    make(512, os.path.join(out, "icon-512.png"))
    make(512, os.path.join(out, "icon-maskable-512.png"), maskable=True)
    make(180, os.path.join(out, "apple-touch-icon.png"))
