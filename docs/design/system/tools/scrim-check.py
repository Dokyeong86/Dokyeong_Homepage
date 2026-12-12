#!/usr/bin/env python3
# Quest key-art scrim check (HP-012 / HP-107 AC5). Usage: python3 -I scrim-check.py <image>
# Measures Quest text tokens over the image text zone (x 0-50%, y 15-85%) with quest.scrim (#060A14).
# Requires Pillow with WebP support. Token hex values mirror packages/design-tokens/src/tokens.json (quest.dark).
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); W, H = im.size
px = im.load()
def lin(c):
    c/=255; return c/12.92 if c<=0.04045 else ((c+0.055)/1.055)**2.4
def lum(r,g,b): return 0.2126*lin(r)+0.7152*lin(g)+0.0722*lin(b)
def ratio(a,b):
    x,y=lum(*a),lum(*b); return (max(x,y)+.05)/(min(x,y)+.05)
S=(6,10,20)
T={'text.primary':(0xEE,0xF1,0xF5),'text.secondary':(0xA9,0xB4,0xC8),'quest.rarity':(0xE2,0xB4,0x5B),'link.default':(0x8F,0xA0,0xFF)}
x0,x1,y0,y1=0,int(W*0.5),int(H*0.15),int(H*0.85)
# brightest pixel in zone (by luminance), sampled every 2px
best=None; lums=[]
for y in range(y0,y1,2):
    for x in range(x0,x1,2):
        p=px[x,y]; L=lum(*p); lums.append(L)
        if best is None or L>best[0]: best=(L,p,x,y)
lums.sort(); p99=lums[int(len(lums)*0.99)]
print(f"image {W}x{H}, zone x0-50% y15-85%, samples {len(lums)}")
print("brightest pixel", '#%02X%02X%02X'%best[1], f"L={best[0]:.4f} at", best[2:], f"p99 L={p99:.4f}")
def comp(p,a): return tuple(S[i]*a+p[i]*(1-a) for i in range(3))
for name,c in T.items():
    a=0.0
    while ratio(c,comp(best[1],a))<4.5 and a<1: a=round(a+0.01,2)
    print(f"{name}: no-scrim worst {ratio(c,best[1]):.2f}; min alpha on brightest pixel {a}; at alpha .80 -> {ratio(c,comp(best[1],0.8)):.2f}")
# BizLanding gradient: 90deg .94@0 -> .72@42% -> .25@100%; text column x<=42%
def grad(xf): return .94+(.72-.94)*xf/.42 if xf<=.42 else .72+(.25-.72)*(xf-.42)/.58
worst={k:(99,None) for k in T}
for y in range(y0,y1,2):
    for x in range(0,int(W*0.42),2):
        p=comp(px[x,y],grad(x/W))
        for k,c in T.items():
            r=ratio(c,p)
            if r<worst[k][0]: worst[k]=(r,(x,y))
for k,v in worst.items(): print(f"concept-board gradient, x<=42%: {k} min {v[0]:.2f} at {v[1]}")
