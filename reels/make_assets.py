#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Локальные ресурсы «Reels-редактора»: музыкальные бэды (синтез, без лицензий) и иконки PWA."""
import os, struct, wave, math
import numpy as np
from PIL import Image, ImageDraw

BASE = os.path.dirname(os.path.abspath(__file__))
AUD = os.path.join(BASE, "audio")
IMG = os.path.join(BASE, "img")
os.makedirs(AUD, exist_ok=True); os.makedirs(IMG, exist_ok=True)
SR = 44100

def env(n, a=0.01, r=0.3):
    t = np.arange(n)/SR
    e = np.minimum(1, t/a)
    e *= np.minimum(1, (n/SR - t)/max(r, 1e-3))
    return np.clip(e, 0, 1)

def note(freq, dur, amp=0.3, kind="sine", detune=0.0):
    n = int(SR*dur); t = np.arange(n)/SR
    x = np.zeros(n)
    if kind == "sine":
        x = np.sin(2*np.pi*freq*t)
        x += 0.3*np.sin(4*np.pi*freq*t)
    elif kind == "saw":
        x = 2*((freq*t) % 1.0) - 1
    elif kind == "tri":
        x = 2*np.abs(2*((freq*t) % 1.0) - 1) - 1
    else:
        x = np.random.RandomState(int(freq)).randn(n)*np.exp(-t*18)
    if detune:
        x = 0.6*x + 0.4*np.sin(2*np.pi*(freq*(1+detune))*t)
    return x*env(n, 0.01, 0.12)*amp

def lofi(dur=8.0):
    chords = [(220.0, [220, 261.63, 329.63]), (196.0, [196, 246.94, 293.66]),
              (174.61, [174.61, 220, 261.63]), (196.0, [196, 246.94, 293.66])]
    seg = dur/len(chords); n = int(SR*dur); out = np.zeros(n)
    for i, (_, ch) in enumerate(chords):
        s = int(i*seg*SR); e = int((i+1)*seg*SR)
        for f in ch:
            out[s:e] += note(f, (e-s)/SR, 0.16, "sine", 0.004)*np.linspace(1, 0.8, e-s)
    # мягкая ударная
    for k in range(int(dur/0.5)):
        s = int(k*0.5*SR); e = min(n, s+int(0.12*SR))
        out[s:e] += note(70, (e-s)/SR, 0.16, "noise")*np.exp(-np.arange(e-s)/SR*24)
    return out

def bright(dur=8.0):
    n = int(SR*dur); out = np.zeros(n); step = 0.25
    seq = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 783.99]
    k = 0
    for i in range(int(dur/step)):
        s = int(i*step*SR); e = min(n, s+int(step*SR))
        f = seq[k % len(seq)]; k += 1
        out[s:e] += note(f, (e-s)/SR, 0.14, "tri")
    pad = sum(note(f, dur, 0.05, "sine") for f in (261.63, 392.0))
    out += pad
    return out

def calm(dur=8.0):
    n = int(SR*dur); out = np.zeros(n)
    for f in (110.0, 164.81, 220.0, 329.63):
        out += note(f, dur, 0.09, "sine", 0.003)
    out *= np.linspace(0.6, 1.0, n)
    return out

def write_wav(path, data):
    m = np.max(np.abs(data))
    if m > 0:
        data = data/m*0.85
    pcm = (data*32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())

def write_mp3(wav_path, mp3_path):
    import subprocess
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path,
                    "-codec:a", "libmp3lame", "-b:a", "128k", mp3_path], check=True)
    os.remove(wav_path)

def music():
    for name, fn in (("bed-lofi", lofi), ("bed-bright", bright), ("bed-calm", calm)):
        wav = os.path.join(AUD, name + ".wav"); mp3 = os.path.join(AUD, name + ".mp3")
        write_wav(wav, fn())
        write_mp3(wav, mp3)
        print("music", mp3, os.path.getsize(mp3))

CREAM=(253,247,238); TEAL=(14,124,116); TEAL_D=(9,92,86); CORAL=(201,85,60); WHITE=(255,255,255)
def grad(w,h,c1,c2):
    img=Image.new("RGB",(w,h)); d=ImageDraw.Draw(img)
    for y in range(h):
        k=y/max(1,h-1); d.line([(0,y),(w,y)], fill=tuple(int(c1[i]+(c2[i]-c1[i])*k) for i in range(3)))
    return img

def icon(size, path, maskable=False):
    img=Image.new("RGB",(size,size),CREAM); d=ImageDraw.Draw(img)
    pad=int(size*(0.24 if maskable else 0.15)); side=size-2*pad
    fh=int(side*16/9); fw=int(fh*9/16)
    if fw>side: fw=side; fh=int(fw*16/9)
    fx=pad+(side-fw)//2; fy=pad+(side-fh)//2
    frame=grad(fw,fh,TEAL,TEAL_D)
    mask=Image.new("L",(fw,fh),0); ImageDraw.Draw(mask).rounded_rectangle([0,0,fw-1,fh-1],radius=int(fw*0.16),fill=255)
    img.paste(frame,(fx,fy),mask)
    # полосы «кадров» внутри ролика
    for i in range(3):
        yy=fy+int(fh*0.16)+i*int(fh*0.17)
        d.rounded_rectangle([fx+int(fw*0.18),yy,fx+int(fw*0.72),yy+int(fh*0.09)],radius=int(fh*0.04),fill=(226,241,239))
    pr=int(fw*0.26); pcx,pcy=fx+fw//2, fy+fh//2
    d.ellipse([pcx-pr,pcy-pr,pcx+pr,pcy+pr],fill=CORAL)
    d.polygon([(pcx-int(pr*0.28),pcy-int(pr*0.40)),(pcx-int(pr*0.28),pcy+int(pr*0.40)),(pcx+int(pr*0.44),pcy)],fill=WHITE)
    img.save(path,"PNG"); print(path, img.size)

def icons():
    icon(192, os.path.join(IMG,"icon-192.png"))
    icon(512, os.path.join(IMG,"icon-512.png"))
    icon(512, os.path.join(IMG,"icon-maskable-512.png"), maskable=True)
    icon(180, os.path.join(IMG,"apple-touch-icon.png"))

def demo_photo():
    """Демо-кадр 1080×1920: абстрактная сцена, без текста и чужих брендов."""
    w,h=1080,1920
    img=grad(w,h,(13,92,86),(201,85,60))
    d=ImageDraw.Draw(img,"RGBA")
    for i in range(14):
        r=180+i*90
        d.ellipse([540-r,960-r,540+r,960+r], outline=(255,255,255,26), width=10)
    for i in range(0,w+200,160):
        d.polygon([(i,0),(i+80,0),(i-260,h),(i-340,h)], fill=(255,255,255,16))
    d.rounded_rectangle([220,700,860,1180], radius=60, fill=(253,247,238,235))
    d.rounded_rectangle([300,790,780,980], radius=40, fill=(226,241,239,255))
    d.rounded_rectangle([300,1030,620,1100], radius=30, fill=(14,124,116,255))
    d.rounded_rectangle([220,700,860,1180], radius=60, outline=(255,255,255,90), width=6)
    img.save(os.path.join(IMG,"demo-photo.jpg"),"JPEG",quality=86)
    print("demo photo")

if __name__ == "__main__":
    music(); icons(); demo_photo()
