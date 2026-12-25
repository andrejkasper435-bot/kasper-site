#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Иконки PWA для «Калькулятора НПД»: светлый стиль — кремовый фон,
бирюзово-зелёная карточка-калькулятор и коралловая монета."""
import os
from PIL import Image, ImageDraw

CREAM = (253, 247, 238)
TEAL = (22, 163, 152)
TEAL_D = (13, 131, 122)
LIME = (121, 190, 63)
CORAL = (255, 133, 100)
WHITE = (255, 255, 255)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def gradient(size, c1, c2):
    img = Image.new("RGB", (size, size))
    d = ImageDraw.Draw(img)
    for y in range(size):
        d.line([(0, y), (size, y)], fill=lerp(c1, c2, y / max(1, size - 1)))
    return img


def make(size, path, maskable=False):
    img = Image.new("RGB", (size, size), CREAM)
    # карточка-калькулятор с диагональным градиентом
    card = gradient(size, TEAL, TEAL_D)
    pad = int(size * (0.24 if maskable else 0.16))
    side = size - 2 * pad
    card = card.resize((side, side), Image.LANCZOS)
    mask = Image.new("L", (side, side), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, side - 1, side - 1],
                                           radius=int(side * 0.26), fill=255)
    img.paste(card, (pad, pad), mask)
    d = ImageDraw.Draw(img)
    # «дисплей» калькулятора
    dw = int(side * 0.62)
    dh = int(side * 0.20)
    dx = pad + (side - dw) // 2
    dy = pad + int(side * 0.12)
    d.rounded_rectangle([dx, dy, dx + dw, dy + dh], radius=int(dh * 0.35), fill=WHITE)
    d.rounded_rectangle([dx + int(dw * 0.08), dy + int(dh * 0.32),
                         dx + int(dw * 0.55), dy + int(dh * 0.68)],
                        radius=int(dh * 0.18), fill=LIME)
    # кнопки
    bx0 = pad + int(side * 0.20)
    by = pad + int(side * 0.44)
    bw = int(side * 0.16)
    bh = int(side * 0.13)
    gap = int(side * 0.10)
    for row in range(2):
        for col in range(3):
            x = bx0 + col * (bw + gap)
            y = by + row * (bh + gap)
            col_fill = WHITE if (row + col) % 2 == 0 else CREAM
            d.rounded_rectangle([x, y, x + bw, y + bh], radius=int(bw * 0.32), fill=col_fill)
    # коралловая монета
    cr = int(size * 0.13)
    ccx, ccy = int(size * 0.76), int(size * 0.76)
    d.ellipse([ccx - cr, ccy - cr, ccx + cr, ccy + cr], fill=CORAL)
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
