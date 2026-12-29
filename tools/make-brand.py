"""The OnTV brand artwork, all from the outlines below (own artwork).
   python tools/make-brand.py
   -> brand/svg, brand/png, brand/web (logo files, favicons, share image)
   -> app/img, android/app/src/main/res (app icons, Android TV banner)
   Needs Pillow and Chrome (set CHROME if it is not in the default place)."""
import os, shutil, subprocess, tempfile
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"
RES = ROOT / "android" / "app" / "src" / "main" / "res"
CHROME = os.environ.get("CHROME", "C:/Program Files/Google/Chrome/Application/chrome.exe")

BLUE, NIGHT, WHITE = "#1a6dff", "#0a1628", "#f2f6fc"

# Outlines. Cap height 100, stroke 20: "On" written on a TV screen, "TV" next to it.
SCREEN = "M34 0H218A34 34 0 0 1 252 34V130A34 34 0 0 1 218 164H34A34 34 0 0 1 0 130V34A34 34 0 0 1 34 0Z"
STAND = "M91 178H161A7 7 0 0 1 161 192H91A7 7 0 0 1 91 178Z"
O = "M86 30A52 52 0 1 1 86 134A52 52 0 1 1 86 30ZM86 51A31 31 0 1 0 86 113A31 31 0 1 0 86 51Z"
N = "M154 62H187C207 62 218 73 218 93V132H198V95C198 85 194 81 185 81H174V132H154Z"
T = "M276 32H352V52H324V132H304V52H276Z"
V = "M360 32H382L404 102L426 32H448L415 132H393Z"
O_BIG = "M126 22A60 60 0 1 1 126 142A60 60 0 1 1 126 22ZM126 54A28 28 0 1 0 126 110A28 28 0 1 0 126 54Z"   # alone on the screen, for tiny icons

def mark(screen, letters, text=O + N):
    return f'<path fill="{screen}" d="{SCREEN}{STAND}"/><path fill="{letters}" d="{text}"/>'

def word(screen, letters, tv):
    return mark(screen, letters) + f'<path fill="{tv}" d="{T}{V}"/>'

def mono(color):   # one colour, the letters are holes in the screen
    return f'<path fill="{color}" fill-rule="evenodd" d="{SCREEN}{STAND}{O}{N}{T}{V}"/>'

def svg(w, h, body, box=None):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="{box or f"0 0 {w} {h}"}" role="img" aria-label="OnTV">{body}</svg>\n'

def icon(radius, width=370, text=O + N):   # 512 square, the screen in the middle
    k = width / 252
    return svg(512, 512, f'<rect width="512" height="512" rx="{radius}" fill="{BLUE}"/>'
               f'<g transform="translate({256 - 126 * k:.2f} {256 - 96 * k:.2f}) scale({k:.4f})">{mark("#ffffff", BLUE, text)}</g>')

def centred(w, h, width, bg):
    k = width / 448
    return svg(w, h, f'<rect width="{w}" height="{h}" fill="{bg}"/>'
               f'<g transform="translate({(w - width) / 2:.2f} {(h - 192 * k) / 2:.2f}) scale({k:.4f})">{word(BLUE, "#ffffff", WHITE)}</g>')

SVGS = {
    "ontv-logo-on-dark": svg(448, 192, word(BLUE, "#ffffff", WHITE)),
    "ontv-logo-on-light": svg(448, 192, word(BLUE, "#ffffff", NIGHT)),
    "ontv-logo-mono-dark": svg(448, 192, mono(NIGHT)),
    "ontv-logo-mono-white": svg(448, 192, mono("#ffffff")),
    "ontv-mark": svg(252, 192, mark(BLUE, "#ffffff")),
    "ontv-icon": icon(112),
    "ontv-icon-square": icon(0),
    "ontv-icon-small": icon(96, 430, O_BIG),
}

TMP = Path(tempfile.mkdtemp())

def render(html, w, h):
    """HTML -> RGBA image, through headless Chrome with a transparent page."""
    page, png = TMP / "p.html", TMP / "p.png"
    page.write_text(f'<!doctype html><meta charset="utf-8"><style>*{{margin:0}}svg{{display:block}}</style>{html}', encoding="utf-8")
    png.unlink(missing_ok=True)
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
                    "--default-background-color=00000000", f"--user-data-dir={TMP / 'profile'}", f"--window-size={w},{h}",
                    f"--screenshot={png}", page.as_uri()], check=True, capture_output=True)
    return Image.open(png).convert("RGBA").crop((0, 0, w, h))

def fit(source, w, h):
    return source.replace("<svg ", f'<svg style="width:{w}px;height:{h}px" ', 1)

def save(img, path, size=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    (img.resize(size, Image.LANCZOS) if size else img).save(path, optimize=True)

def main():
    for name, text in SVGS.items():
        p = BRAND / "svg" / (name + ".svg")
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8", newline="\n")
        w, h = (1792, 768) if "logo" in name else (1260, 960) if "mark" in name else (1024, 1024)
        save(render(fit(text, w, h), w, h), BRAND / "png" / (name + ".png"))

    rounded = Image.open(BRAND / "png" / "ontv-icon.png")
    square = Image.open(BRAND / "png" / "ontv-icon-square.png")

    small = Image.open(BRAND / "png" / "ontv-icon-small.png")

    # website
    web = BRAND / "web"
    web.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(BRAND / "svg" / "ontv-icon-small.svg", web / "favicon.svg")
    small.save(web / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
    save(square, web / "apple-touch-icon.png", (180, 180))
    save(rounded, web / "icon-192.png", (192, 192))
    save(rounded, web / "icon-512.png", (512, 512))
    font = lambda s: (ROOT / "app" / "fonts" / f"noto-sans-georgian-georgian-{s}-normal.woff2").as_uri()
    og = (f'<style>@font-face{{font-family:G;font-weight:600;src:url({font(600)})}}'
          f'.o{{width:1200px;height:630px;background:{NIGHT};display:flex;flex-direction:column;align-items:center;justify-content:center}}'
          f'.o p{{font:600 44px G;color:{WHITE};margin-top:48px}}</style>'
          f'<div class="o">{fit(SVGS["ontv-logo-on-dark"], 700, 300)}<p>ჩართე და უყურე</p></div>')
    save(render(og, 1200, 630).convert("RGB"), web / "og-image.png")

    # webOS
    save(rounded, ROOT / "app" / "img" / "icon.png", (80, 80))
    save(rounded, ROOT / "app" / "img" / "largeIcon.png", (130, 130))
    # Android launcher + Android TV banner
    for d, s in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
        save(rounded, RES / f"mipmap-{d}" / "ic_launcher.png", (s, s))
    save(render(centred(1280, 720, 860, NIGHT), 1280, 720), RES / "drawable-xhdpi" / "banner.png", (320, 180))
    shutil.rmtree(TMP, ignore_errors=True)
    print("ok")

main()
