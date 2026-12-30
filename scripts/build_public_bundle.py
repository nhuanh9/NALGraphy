"""
Build a clean, privacy-safe static deploy bundle at D:\PhotoBookingWeb\dist-public
by copying D:\PhotoBookingWeb\dist and masking personal phone numbers, raw Excel notes,
and Facebook profile links inside data.json.
"""
import json
import re
import shutil
from pathlib import Path

BASE = Path(r"D:\PhotoBookingWeb")
SRC_DIST = BASE / "dist"
OUT_DIST = BASE / "dist-public"

PHONE_RE = re.compile(r"(?:\b0\d{2,3}[\s.]?\d{3}[\s.]?\d{3,4}\b|\b\d{3}\.\d{3}\.\d{3}\b)")
URL_RE = re.compile(r"https?://\S+")


def mask_phone(phone: str) -> str:
    digits = re.sub(r"\D+", "", str(phone or ""))
    if len(digits) < 6:
        return ""
    return f"{digits[:3]}****{digits[-3:]}"


def clean_customer_label(text: str) -> str:
    s = PHONE_RE.sub("", str(text or ""))
    s = URL_RE.sub("", s)
    s = re.sub(r"\s+", " ", s).strip(" ,.;:-/()'")
    return s or "Khách đặt lịch"


def main():
    if OUT_DIST.exists():
        shutil.rmtree(OUT_DIST)
    shutil.copytree(SRC_DIST, OUT_DIST)

    # Ensure no user-uploaded temp files leak accidentally if unused? Keep assets/images cleanly
    data_path = OUT_DIST / "data.json"
    data = json.loads(data_path.read_text(encoding="utf-8"))

    # Sanitize booking entries (keep dates/timeSlots/status/packages intact for realistic busy-date testing!)
    masked_count = 0
    for b in data.get("bookings", []):
        if b.get("phone"):
            b["phone"] = mask_phone(b["phone"])
            masked_count += 1
        b["customerName"] = clean_customer_label(b.get("customerName", ""))
        b["location"] = clean_customer_label(b.get("location", "")) if b.get("location") else ""
        # Strip raw unredacted Excel text and FB links from notes
        note = str(b.get("note", ""))
        if "Gốc Excel:" in note or "FB:" in note or "SĐT khác:" in note:
            b["note"] = "Dữ liệu lịch mẫu (đã ẩn SĐT để test online)"

    # Also mask real contact numbers only? Keep studio demo contact placeholders clean as-is.
    data_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    # Verify zero unmasked phone numbers remain inside bookings
    raw_bookings = json.dumps(data.get("bookings", []), ensure_ascii=False)
    leaks = re.findall(r"\b0\d{9}\b", raw_bookings)
    total_files = sum(1 for p in OUT_DIST.rglob("*") if p.is_file())
    total_kb = sum(p.stat().st_size for p in OUT_DIST.rglob("*") if p.is_file()) // 1024
    print(f"Built {OUT_DIST} -> {total_files} files, {total_kb} KB")
    print(f"Masked {masked_count} phone entries; unmasked 10-digit phones remaining in bookings: {len(leaks)}")


if __name__ == "__main__":
    main()
