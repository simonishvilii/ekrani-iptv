"""Draws the Tanks app icons (own artwork): olive tile, a tank seen from above with its gun up, a gold star."""
import sys, math
from PIL import Image, ImageDraw

def draw(size):
    S = size * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    grad = Image.new("RGBA", (S, S))
    px = grad.load()
    top, bot = (92, 120, 52), (34, 52, 26)
    for y in range(S):
        t = y / S
        c = tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,)
        for x in range(S):
            px[x, y] = c
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    img.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(img)
    def R(x0, y0, x1, y1, col, r=0.02):
        d.rounded_rectangle([S * x0, S * y0, S * x1, S * y1], radius=int(S * r), fill=col)
    # tracks
    R(0.22, 0.34, 0.36, 0.86, (30, 31, 34, 255))
    R(0.64, 0.34, 0.78, 0.86, (30, 31, 34, 255))
    for k in range(8):
        y = 0.37 + k * 0.062
        d.rectangle([S * 0.23, S * y, S * 0.35, S * (y + 0.02)], fill=(78, 80, 86, 255))
        d.rectangle([S * 0.65, S * y, S * 0.77, S * (y + 0.02)], fill=(78, 80, 86, 255))
    # hull, turret, gun
    R(0.32, 0.38, 0.68, 0.84, (242, 193, 46, 255), 0.04)
    R(0.32, 0.38, 0.68, 0.44, (255, 226, 130, 255), 0.03)
    d.rectangle([S * 0.47, S * 0.10, S * 0.53, S * 0.52], fill=(46, 48, 54, 255))
    d.rectangle([S * 0.455, S * 0.10, S * 0.545, S * 0.15], fill=(26, 27, 30, 255))
    d.ellipse([S * 0.37, S * 0.47, S * 0.63, S * 0.73], fill=(214, 160, 28, 255))
    d.ellipse([S * 0.43, S * 0.53, S * 0.57, S * 0.67], fill=(160, 118, 18, 255))
    # star in the corner
    cx, cy, r1, r2 = S * 0.82, S * 0.18, S * 0.11, S * 0.045
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        r = r1 if i % 2 == 0 else r2
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    d.polygon(pts, fill=(255, 236, 160, 255))
    return img.resize((size, size), Image.LANCZOS)

out = sys.argv[1]
draw(80).save(out + "/icon.png")
draw(130).save(out + "/largeIcon.png")
print("ok")
