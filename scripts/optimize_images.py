"""
Download safe royalty-free photographs from Wikimedia Commons (CC/PD),
optimize them to WebP (max 1600px, quality ~82%), and synthesize realistic
Before (flat RAW) vs After (styled color grade) pairs for the interactive
Before/After slider in Màu Phim Studio.
"""
from io import BytesIO
from pathlib import Path
import random
import requests
from PIL import Image, ImageEnhance, ImageOps, ImageFilter

OUT_DIR = Path(__file__).resolve().parent.parent / "dist" / "assets" / "images"
OUT_DIR.mkdir(parents=True, exist_ok=True)

HEADERS = {"User-Agent": "PhotoBookingWebPortfolio/1.0 (local-demo-setup)"}

TARGETS = [
    {
        "key": "hero_graduation",
        "queries": [
            "graduation ceremony students caps smiling outdoor",
            "university students graduation happy",
            "graduation hats toss celebration",
        ],
        "orient": "landscape",
        "grade": "hero_warm",
        "make_before": False,
    },
    {
        "key": "tone_trang_hong",
        "queries": [
            "Vietnamese woman ao dai portrait flowers",
            "woman white dress portrait flowers soft light",
            "asian woman smiling portrait outdoor park",
        ],
        "orient": "portrait",
        "grade": "trang_hong",
        "make_before": True,
    },
    {
        "key": "tone_classic_neg",
        "queries": [
            "woman coffee shop cafe portrait",
            "young woman sitting cafe window",
            "hanoi coffee shop street portrait",
        ],
        "orient": "portrait",
        "grade": "classic_neg",
        "make_before": True,
    },
    {
        "key": "tone_classic_chrome",
        "queries": [
            "woman blazer portrait city street",
            "fashion portrait woman urban architecture",
            "young woman standing modern building portrait",
        ],
        "orient": "portrait",
        "grade": "classic_chrome",
        "make_before": True,
    },
    {
        "key": "tone_leica",
        "queries": [
            "portrait woman night city neon lights",
            "tokyo street night portrait bokeh",
            "woman evening city lights portrait",
        ],
        "orient": "portrait",
        "grade": "leica_look",
        "make_before": True,
    },
    {
        "key": "tone_film_am",
        "queries": [
            "woman sunset golden hour field portrait",
            "young woman sunlight meadow dress",
            "girl golden hour backlight portrait",
        ],
        "orient": "portrait",
        "grade": "film_am",
        "make_before": True,
    },
    {
        "key": "event_prom",
        "queries": [
            "sparklers night party celebration friends",
            "wedding sparklers night celebration",
            "people holding sparklers dark night",
        ],
        "orient": "landscape",
        "grade": "flash_party",
        "make_before": True,
    },
]


def is_good_candidate(info: dict, title: str, orient: str) -> bool:
    t = title.lower()
    banned = ("logo", "icon", "map", "diagram", "stamp", "poster", "coat of arms", "flag", "painting", "engraving", "drawing", "scan", "archive", "192", "193", "194", "195", "196", "197", "black and white", "statue", "museum", "plaque", "sign", "screenshot", "chart", "collage")
    if any(b in t for b in banned):
        return False
    mime = info.get("mime", "")
    if mime not in ("image/jpeg", "image/png", "image/webp"):
        return False
    w = info.get("width", 0)
    h = info.get("height", 0)
    if w < 700 or h < 500:
        return False
    ratio = w / max(h, 1)
    if orient == "landscape" and ratio < 1.1:
        return False
    if orient == "portrait" and (ratio < 0.55 or ratio > 1.45):
        return False
    return True


def fetch_best_image(queries, orient: str) -> Image.Image:
    for q in queries:
        try:
            r = requests.get(
                "https://commons.wikimedia.org/w/api.php",
                params={
                    "action": "query",
                    "format": "json",
                    "generator": "search",
                    "gsrsearch": f"{q} filetype:bitmap",
                    "gsrnamespace": 6,
                    "gsrlimit": 15,
                    "prop": "imageinfo",
                    "iiprop": "url|size|mime",
                    "iiurlwidth": 1600,
                },
                headers=HEADERS,
                timeout=15,
            )
            if r.status_code != 200:
                continue
            pages = list(r.json().get("query", {}).get("pages", {}).values())
            candidates = []
            for p in pages:
                info = (p.get("imageinfo") or [{}])[0]
                if is_good_candidate(info, p.get("title", ""), orient):
                    candidates.append((p.get("title", ""), info))
            if not candidates:
                continue
            # Prefer clean resolution near 1600px
            candidates.sort(key=lambda x: abs(max(x[1]["width"], x[1]["height"]) - 2000))
            for title, info in candidates[:5]:
                url = info.get("thumburl") or info.get("url")
                if not url:
                    continue
                img_r = requests.get(url, headers=HEADERS, timeout=20)
                if img_r.status_code == 200 and len(img_r.content) > 25000:
                    img = Image.open(BytesIO(img_r.content))
                    img = ImageOps.exif_transpose(img).convert("RGB")
                    print(f"  Selected: {title} ({img.size[0]}x{img.size[1]})")
                    return img
        except Exception as exc:
            print(f"  Query error ({q}): {exc}")
    raise RuntimeError(f"Could not find suitable image for {queries}")


def resize_max(img: Image.Image, max_edge: int = 1600) -> Image.Image:
    out = img.copy()
    if max(out.size) > max_edge:
        out.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
    return out


def make_flat_raw(img: Image.Image) -> Image.Image:
    """Create a realistic flat, slightly muted RAW/LOG-like baseline for Before comparison."""
    out = ImageEnhance.Color(img).enhance(0.58)
    out = ImageEnhance.Contrast(out).enhance(0.76)
    out = ImageEnhance.Brightness(out).enhance(0.95)
    # Slightly lift shadows and lower highlights
    lut = []
    for i in range(256):
        val = int(20 + (i / 255.0) * 218)
        lut.append(max(0, min(255, val)))
    return out.point(lut * 3)


def apply_matrix_shift(img: Image.Image, r_mul, g_mul, b_mul, r_add=0, g_add=0, b_add=0) -> Image.Image:
    r, g, b = img.split()
    r = r.point(lambda x: max(0, min(255, int(x * r_mul + r_add))))
    g = g.point(lambda x: max(0, min(255, int(x * g_mul + g_add))))
    b = b.point(lambda x: max(0, min(255, int(x * b_mul + b_add))))
    return Image.merge("RGB", (r, g, b))


def apply_grade(img: Image.Image, grade: str) -> Image.Image:
    out = img.copy()
    if grade == "hero_warm":
        out = ImageEnhance.Contrast(out).enhance(1.12)
        out = ImageEnhance.Color(out).enhance(1.15)
        out = apply_matrix_shift(out, 1.05, 1.01, 0.96, 6, 2, -4)
    elif grade == "trang_hong":
        out = ImageEnhance.Brightness(out).enhance(1.09)
        out = ImageEnhance.Contrast(out).enhance(1.06)
        out = ImageEnhance.Color(out).enhance(1.04)
        out = apply_matrix_shift(out, 1.07, 1.02, 1.06, 8, 4, 8)
    elif grade == "classic_neg":
        out = ImageEnhance.Contrast(out).enhance(1.22)
        out = ImageEnhance.Color(out).enhance(0.92)
        # Teal-green shadows, warm highlights
        r, g, b = out.split()
        r = r.point(lambda x: max(0, min(255, int(x * 1.04 + (10 if x > 140 else -8)))))
        g = g.point(lambda x: max(0, min(255, int(x * 1.01 + (4 if x < 100 else 0)))))
        b = b.point(lambda x: max(0, min(255, int(x * 0.96 + (10 if x < 90 else -6)))))
        out = Image.merge("RGB", (r, g, b))
    elif grade == "classic_chrome":
        out = ImageEnhance.Contrast(out).enhance(1.18)
        out = ImageEnhance.Color(out).enhance(0.76)
        out = apply_matrix_shift(out, 0.98, 1.0, 1.03, -2, 0, 5)
    elif grade == "leica_look":
        out = ImageEnhance.Contrast(out).enhance(1.28)
        out = ImageEnhance.Color(out).enhance(1.16)
        out = ImageEnhance.Sharpness(out).enhance(1.25)
        out = apply_matrix_shift(out, 1.06, 0.97, 1.08, -6, -8, 4)
    elif grade == "film_am":
        out = ImageEnhance.Brightness(out).enhance(1.04)
        out = ImageEnhance.Contrast(out).enhance(1.10)
        out = ImageEnhance.Color(out).enhance(1.18)
        out = apply_matrix_shift(out, 1.11, 1.02, 0.84, 10, 4, -10)
    elif grade == "flash_party":
        out = ImageEnhance.Contrast(out).enhance(1.26)
        out = ImageEnhance.Color(out).enhance(1.24)
        out = ImageEnhance.Sharpness(out).enhance(1.2)
        out = apply_matrix_shift(out, 1.05, 1.0, 1.04, 0, -2, 2)
    return out


def main():
    for t in TARGETS:
        print(f"Fetching {t['key']}...")
        img = fetch_best_image(t["queries"], t["orient"])
        img = resize_max(img, 1400)

        after = apply_grade(img, t["grade"])
        after_path = OUT_DIR / f"{t['key']}.webp"
        after.save(after_path, "WEBP", quality=82, method=4)
        print(f"  Saved {after_path.name} ({after_path.stat().st_size // 1024} KB)")

        if t["make_before"]:
            before = make_flat_raw(img)
            before_path = OUT_DIR / f"{t['key']}_before.webp"
            before.save(before_path, "WEBP", quality=78, method=4)
            print(f"  Saved {before_path.name} ({before_path.stat().st_size // 1024} KB)")

    print("ALL IMAGES READY!")


if __name__ == "__main__":
    main()
