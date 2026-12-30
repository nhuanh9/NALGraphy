import hashlib
import hmac
import json
import os
import re
import subprocess
import time
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

try:
    from PIL import Image, ImageOps
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

BASE_DIR = Path(__file__).resolve().parent
DIST_DIR = BASE_DIR / "dist"
MASTER_DATA = BASE_DIR / "data.json"
DIST_DATA = DIST_DIR / "data.json"
SEED_DATA = BASE_DIR / "data.seed.json"
UPLOAD_DIR = DIST_DIR / "assets" / "images" / "uploads"

UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def ensure_data_files():
    """Bootstrap data.json & dist/data.json from data.seed.json on fresh server deploys."""
    if not MASTER_DATA.exists() and not DIST_DATA.exists() and SEED_DATA.exists():
        seed_text = SEED_DATA.read_text(encoding="utf-8")
        MASTER_DATA.write_text(seed_text, encoding="utf-8")
        DIST_DATA.write_text(seed_text, encoding="utf-8")
    elif MASTER_DATA.exists() and not DIST_DATA.exists():
        DIST_DATA.write_text(MASTER_DATA.read_text(encoding="utf-8"), encoding="utf-8")
    elif not MASTER_DATA.exists() and DIST_DATA.exists():
        MASTER_DATA.write_text(DIST_DATA.read_text(encoding="utf-8"), encoding="utf-8")


def get_deploy_secret() -> str:
    env_secret = os.environ.get("DEPLOY_SECRET", "").strip()
    if env_secret:
        return env_secret
    secret_file = BASE_DIR / "deploy_secret.txt"
    if secret_file.is_file():
        return secret_file.read_text(encoding="utf-8").strip()
    return ""


def find_wsgi_file() -> Path | None:
    custom = os.environ.get("WSGI_PATH", "").strip()
    if custom:
        p = Path(custom)
        if p.is_file():
            return p
    www_dir = Path("/var/www")
    if www_dir.is_dir():
        matches = sorted(www_dir.glob("*_pythonanywhere_com_wsgi.py"))
        if matches:
            return matches[0]
    return None


ensure_data_files()

app = Flask(__name__, static_folder=str(DIST_DIR), static_url_path="")
app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024  # 50 MB upload limit


@app.errorhandler(413)
def handle_too_large(_err):
    return jsonify({"error": "File ảnh quá lớn (tối đa 50 MB/ảnh)."}), 413


def read_data():
    if MASTER_DATA.exists():
        return json.loads(MASTER_DATA.read_text(encoding="utf-8"))
    if DIST_DATA.exists():
        return json.loads(DIST_DATA.read_text(encoding="utf-8"))
    return {}


def write_data(payload: dict):
    payload["updatedAt"] = datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
    text = json.dumps(payload, ensure_ascii=False, indent=2)
    MASTER_DATA.write_text(text, encoding="utf-8")
    DIST_DATA.write_text(text, encoding="utf-8")
    return payload


def sanitize_filename(name: str) -> str:
    stem = Path(name).stem
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", stem).strip("_").lower()
    return stem[:40] or "photo"


@app.after_request
def add_headers(resp):
    path = request.path.lower()
    if path.startswith("/api/") or path.endswith((".json", ".html")) or path in ("/", "/admin", "/admin/"):
        resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    elif path.startswith("/assets/images/"):
        resp.headers["Cache-Control"] = "public, max-age=86400"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    return resp


@app.get("/api/health")
def api_health():
    return jsonify({
        "status": "ok",
        "mode": "local-server",
        "hasPillow": HAS_PIL,
        "updatedAt": read_data().get("updatedAt"),
    })


def classify_slot(time_slot: str) -> str:
    s = str(time_slot or "").lower()
    if "cả ngày" in s or "full" in s:
        return "all"
    if "sáng" in s or "07:" in s or "08:" in s or "09:" in s or "10:" in s:
        if "chiều" in s or "16:" in s or "17:" in s or "15:" in s:
            return "all"
        return "morning"
    if "chiều" in s or "13:" in s or "14:" in s or "15:" in s or "16:" in s:
        return "afternoon"
    if "tối" in s or "18:" in s or "19:" in s or "20:" in s:
        return "evening"
    return "all"


@app.get("/api/availability")
def api_availability():
    """Privacy-safe public schedule: ONLY returns photographerId, date, and coarse slot (no PII)."""
    data = read_data()
    out = []
    for b in data.get("bookings") or []:
        if b.get("status") == "Hủy" or not b.get("date"):
            continue
        out.append({
            "photographerId": b.get("photographerId") or "",
            "date": b.get("date"),
            "slot": classify_slot(b.get("timeSlot")),
        })
    return jsonify({"availability": out})


@app.get("/api/data")
def api_get_data():
    return jsonify(read_data())


@app.post("/api/data")
def api_save_data():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"error": "Dữ liệu JSON không hợp lệ."}), 400
    saved = write_data(payload)
    return jsonify({"ok": True, "updatedAt": saved["updatedAt"], "data": saved})


@app.post("/api/bookings")
def api_add_booking():
    entry = request.get_json(silent=True)
    if not isinstance(entry, dict):
        return jsonify({"error": "Thông tin lịch chụp không hợp lệ."}), 400
    data = read_data()
    bookings = data.get("bookings")
    if not isinstance(bookings, list):
        bookings = []
    stamp = datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
    record = {
        "id": entry.get("id") or f"lich-{int(time.time() * 1000)}",
        "photographerId": str(entry.get("photographerId") or ""),
        "date": str(entry.get("date") or ""),
        "timeSlot": str(entry.get("timeSlot") or "Chưa chốt giờ"),
        "customerName": str(entry.get("customerName") or "").strip(),
        "phone": str(entry.get("phone") or "").strip(),
        "packageName": str(entry.get("packageName") or "").strip(),
        "toneName": str(entry.get("toneName") or "").strip(),
        "addonsText": str(entry.get("addonsText") or "").strip(),
        "people": int(entry.get("people") or 1),
        "location": str(entry.get("location") or "").strip(),
        "total": int(float(entry.get("total") or 0)),
        "deposit": int(float(entry.get("deposit") or 0)),
        "status": str(entry.get("status") or "Chờ xác nhận"),
        "note": str(entry.get("note") or "").strip(),
        "source": str(entry.get("source") or "web"),
        "createdAt": stamp,
    }
    bookings.insert(0, record)
    data["bookings"] = bookings
    saved = write_data(data)
    return jsonify({"ok": True, "booking": record, "updatedAt": saved["updatedAt"]})


@app.post("/api/git-update")
def api_git_update():
    """
    GitHub Webhook endpoint for automatic zero-click deploys on PythonAnywhere.
    Verifies X-Hub-Signature-256 (HMAC-SHA256) using DEPLOY_SECRET env var
    or deploy_secret.txt (both ignored by Git).
    """
    secret = get_deploy_secret()
    if not secret:
        return jsonify({"error": "Chưa cấu hình DEPLOY_SECRET trên server."}), 503

    sig_header = request.headers.get("X-Hub-Signature-256", "")
    raw_body = request.get_data() or b""
    expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    if not sig_header or not hmac.compare_digest(sig_header, expected):
        return jsonify({"error": "Chữ ký webhook không hợp lệ."}), 403

    event = request.headers.get("X-GitHub-Event", "push")
    if event == "ping":
        return jsonify({"ok": True, "message": "Webhook ping thành công!"})
    if event != "push":
        return jsonify({"ok": True, "skipped": True, "reason": f"Bỏ qua event '{event}'"})

    try:
        payload = json.loads(raw_body.decode("utf-8")) if raw_body else {}
    except Exception:
        payload = {}
    target_branch = os.environ.get("DEPLOY_BRANCH", "main").strip() or "main"
    ref = str(payload.get("ref") or "")
    if ref and ref != f"refs/heads/{target_branch}":
        return jsonify({"ok": True, "skipped": True, "reason": f"Bỏ qua branch '{ref}'"})

    try:
        proc = subprocess.run(
            ["git", "pull", "--ff-only", "origin", target_branch],
            cwd=str(BASE_DIR),
            capture_output=True,
            text=True,
            timeout=60,
        )
    except Exception as exc:
        return jsonify({"ok": False, "error": f"Lỗi chạy git pull: {exc}"}), 500

    reloaded = False
    wsgi = find_wsgi_file()
    if proc.returncode == 0 and wsgi:
        try:
            wsgi.touch()
            reloaded = True
        except Exception:
            reloaded = False

    if proc.returncode != 0:
        return jsonify({
            "ok": False,
            "error": "git pull thất bại",
            "stderr": (proc.stderr or "")[-1000:],
        }), 500

    return jsonify({
        "ok": True,
        "branch": target_branch,
        "reloaded": reloaded,
        "output": (proc.stdout or "").strip()[-1000:],
    })


@app.post("/api/upload")
def api_upload():
    file = request.files.get("file")
    if not file or not file.filename:
        return jsonify({"error": "Chưa chọn file ảnh."}), 400

    allowed = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".jfif", ".tif", ".tiff", ".gif"}
    ext = Path(file.filename).suffix.lower()
    if ext not in allowed and not HAS_PIL:
        return jsonify({"error": "Chỉ hỗ trợ file ảnh JPG, PNG, WebP, JFIF, TIFF hoặc BMP."}), 400

    stamp = int(time.time() * 1000)
    safe = sanitize_filename(file.filename)
    raw_bytes = file.read()

    if HAS_PIL:
        try:
            img = Image.open(BytesIO(raw_bytes))
            img = ImageOps.exif_transpose(img)
            if img.mode in ("RGBA", "LA", "P"):
                img = img.convert("RGB")
            max_edge = 1600
            if max(img.size) > max_edge:
                img.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
            out_name = f"{safe}_{stamp}.webp"
            out_path = UPLOAD_DIR / out_name
            img.save(out_path, "WEBP", quality=82, method=4)
            return jsonify({
                "ok": True,
                "url": f"assets/images/uploads/{out_name}",
                "optimized": True,
                "sizeKB": round(out_path.stat().st_size / 1024, 1),
                "width": img.size[0],
                "height": img.size[1],
            })
        except Exception as exc:
            return jsonify({"error": f"Không thể xử lý ảnh: {exc}"}), 400

    out_name = f"{safe}_{stamp}{ext}"
    out_path = UPLOAD_DIR / out_name
    out_path.write_bytes(raw_bytes)
    return jsonify({
        "ok": True,
        "url": f"assets/images/uploads/{out_name}",
        "optimized": False,
        "sizeKB": round(out_path.stat().st_size / 1024, 1),
    })


@app.get("/")
def serve_index():
    return send_from_directory(DIST_DIR, "index.html")


@app.get("/admin")
@app.get("/admin/")
def serve_admin():
    return send_from_directory(DIST_DIR, "admin.html")


@app.get("/data.json")
def serve_data_json():
    return jsonify(read_data())


@app.get("/<path:filename>")
def serve_static(filename):
    target = DIST_DIR / filename
    if target.is_file():
        return send_from_directory(DIST_DIR, filename)
    if filename.rstrip("/") == "admin":
        return send_from_directory(DIST_DIR, "admin.html")
    return send_from_directory(DIST_DIR, "index.html")


if __name__ == "__main__":
    ensure_data_files()
    port = int(os.environ.get("PORT", "5050"))
    print(f"Mau Phim Studio server running at http://127.0.0.1:{port}")
    app.run(host="127.0.0.1", port=port, debug=False, threaded=True)
