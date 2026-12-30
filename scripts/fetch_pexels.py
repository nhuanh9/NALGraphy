from io import BytesIO
from pathlib import Path
import requests
from PIL import Image, ImageEnhance, ImageOps

OUT = Path(r"D:\PhotoBookingWeb\dist\assets\images")
OUT.mkdir(parents=True, exist_ok=True)
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}


def shift(img, rm, gm, bm, ra=0, ga=0, ba=0):
    r, g, b = img.split()
    r = r.point(lambda x: max(0, min(255, int(x * rm + ra))))
    g = g.point(lambda x: max(0, min(255, int(x * gm + ga))))
    b = b.point(lambda x: max(0, min(255, int(x * bm + ba))))
    return Image.merge("RGB", (r, g, b))


def flat_raw(img):
    out = ImageEnhance.Color(img).enhance(0.55)
    out = ImageEnhance.Contrast(out).enhance(0.75)
    out = ImageEnhance.Brightness(out).enhance(0.95)
    lut = [max(0, min(255, int(22 + (i / 255.0) * 214))) for i in range(256)]
    return out.point(lut * 3)


def grade_img(img, kind):
    if kind == "hero_warm":
        out = ImageEnhance.Contrast(img).enhance(1.12)
        out = ImageEnhance.Color(out).enhance(1.15)
        return shift(out, 1.05, 1.01, 0.96, 6, 2, -4)
    if kind == "trang_hong":
        out = ImageEnhance.Brightness(img).enhance(1.08)
        out = ImageEnhance.Contrast(out).enhance(1.06)
        out = ImageEnhance.Color(out).enhance(1.05)
        return shift(out, 1.07, 1.02, 1.05, 8, 3, 7)
    if kind == "classic_neg":
        out = ImageEnhance.Contrast(img).enhance(1.22)
        out = ImageEnhance.Color(out).enhance(0.92)
        r, g, b = out.split()
        r = r.point(lambda x: max(0, min(255, int(x * 1.04 + (9 if x > 140 else -8)))))
        g = g.point(lambda x: max(0, min(255, int(x * 1.01 + (4 if x < 100 else 0)))))
        b = b.point(lambda x: max(0, min(255, int(x * 0.96 + (10 if x < 90 else -6)))))
        return Image.merge("RGB", (r, g, b))
    if kind == "classic_chrome":
        out = ImageEnhance.Contrast(img).enhance(1.18)
        out = ImageEnhance.Color(out).enhance(0.78)
        return shift(out, 0.98, 1.0, 1.03, -2, 0, 5)
    if kind == "leica_look":
        out = ImageEnhance.Contrast(img).enhance(1.25)
        out = ImageEnhance.Color(out).enhance(1.14)
        out = ImageEnhance.Sharpness(out).enhance(1.2)
        return shift(out, 1.05, 0.98, 1.07, -5, -6, 4)
    if kind == "film_am":
        out = ImageEnhance.Brightness(img).enhance(1.04)
        out = ImageEnhance.Contrast(out).enhance(1.10)
        out = ImageEnhance.Color(out).enhance(1.16)
        return shift(out, 1.10, 1.02, 0.84, 10, 4, -10)
    if kind == "flash_party":
        out = ImageEnhance.Contrast(img).enhance(1.24)
        out = ImageEnhance.Color(out).enhance(1.22)
        out = ImageEnhance.Sharpness(out).enhance(1.2)
        return shift(out, 1.05, 1.0, 1.03, 0, -2, 2)
    return img


JOBS = [
    ("tone_trang_hong", ["37303444", "37303418"], "trang_hong", True),
    ("tone_classic_neg", ["30372338", "6669786"], "classic_neg", True),
    ("tone_classic_chrome", ["16459408", "17894668"], "classic_chrome", True),
    ("tone_leica", ["6015282", "30027736"], "leica_look", True),
    ("tone_film_am", ["35742087", "38800073"], "film_am", True),
    ("event_prom", ["36697306", "32333364"], "flash_party", True),
    # Backup hero (sparklers / ao dai landscape) until graduation ID is confirmed
    ("hero_graduation", ["267885", "1205651", "7944035", "7942544", "32333364"], "hero_warm", False),
]

for key, ids, grade, make_before in JOBS:
    done = False
    for pid in ids:
        url = f"https://images.pexels.com/photos/{pid}/pexels-photo-{pid}.jpeg?auto=compress&cs=tinysrgb&w=1400"
        r = requests.get(url, headers=H, timeout=20)
        if r.status_code == 200 and len(r.content) > 20000:
            img = Image.open(BytesIO(r.content))
            img = ImageOps.exif_transpose(img).convert("RGB")
            if max(img.size) > 1400:
                img.thumbnail((1400, 1400), Image.Resampling.LANCZOS)
            after = grade_img(img, grade)
            after_path = OUT / f"{key}.webp"
            after.save(after_path, "WEBP", quality=82, method=4)
            msg = f"OK {key} <- pexels:{pid} ({img.size[0]}x{img.size[1]}) after={after_path.stat().st_size // 1024}KB"
            if make_before:
                before = flat_raw(img)
                before_path = OUT / f"{key}_before.webp"
                before.save(before_path, "WEBP", quality=78, method=4)
                msg += f" before={before_path.stat().st_size // 1024}KB"
            print(msg)
            done = True
            break
    if not done:
        print(f"FAIL {key}")
