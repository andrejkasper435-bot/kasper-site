#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Иконки PWA для «Видео-обложки»: кремовый фон, вертикальный ролик 9:16
в бирюзовой рамке и коралловая кнопка записи."""
import os
from PIL import Image, ImageDraw

CREAM = (253, 247, 238)
TEAL = (14, 124, 116)
TEAL_D = (9, 92, 86)
CORAL = (201, 85, 60)
WHITE = (255, 255, 255)
INK = (29, 42, 36)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(w, h, c1, c2):
    img = Image.new("RGB", (w, h))
    d = ImageDraw.Draw(img)
    for y in range(h):
        d.line([(0, y), (w, y)], fill=lerp(c1, c2, y / max(1, h - 1)))
    return img


def make(size, path, maskable=False):
    img = Image.new("RGB", (size, size), CREAM)
    d = ImageDraw.Draw(img)

    pad = int(size * (0.22 if maskable else 0.15))
    side = size - 2 * pad
    # вертикальный ролик 9:16
    fh = int(side * 16 / 9)
    fw = int(fh * 9 / 16)
    if fw > side:
        fw = side
        fh = int(fw * 16 / 9)
    fx = pad + (side - fw) // 2
    fy = pad + (side - fh) // 2

    frame = gradient(fw, fh, TEAL, TEAL_D)
    mask = Image.new("L", (fw, fh), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, fw - 1, fh - 1],
                                           radius=int(fw * 0.16), fill=255)
    img.paste(frame, (fx, fy), mask)

    # «кадр» внутри ролика — светлая карточка товара
    cw = int(fw * 0.62)
    ch = int(cw * 1.25)
    cx = fx + (fw - cw) // 2
    cy = fy + int(fh * 0.14)
    d.rounded_rectangle([cx, cy, cx + cw, cy + ch], radius=int(cw * 0.16), fill=WHITE)
    d.rounded_rectangle([cx + int(cw * 0.18), cy + int(ch * 0.12),
                         cx + int(cw * 0.82), cy + int(ch * 0.55)],
                        radius=int(cw * 0.10), fill=(226, 241, 239))
    d.rounded_rectangle([cx + int(cw * 0.18), cy + int(ch * 0.66),
                         cx + int(cw * 0.62), cy + int(ch * 0.78)],
                        radius=int(cw * 0.06), fill=TEAL)

    # коралловый треугольник play внизу ролика
    pr = int(fw * 0.22)
    pcx, pcy = fx + fw // 2, fy + fh - int(pr * 1.25)
    d.ellipse([pcx - pr, pcy - pr, pcx + pr, pcy + pr], fill=CORAL)
    d.polygon([(pcx - int(pr * 0.30), pcy - int(pr * 0.42)),
               (pcx - int(pr * 0.30), pcy + int(pr * 0.42)),
               (pcx + int(pr * 0.42), pcy)], fill=WHITE)

    img.save(path, "PNG")
    print(path, img.size)


if __name__ == "__main__":
    base = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(base, "img")
    os.makedirs(out, exist_ok=True)
    make(192, os.path.join(out, "icon-192.png"))
    make(512, os.path.join(out, "icon-512.png"))
    make(512, os.path.join(out, "icon-maskable-512.png"), maskable=True)
    make(180, os.path.join(out, "apple-touch-icon.png"))
