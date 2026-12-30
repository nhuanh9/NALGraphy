import requests

base = "http://127.0.0.1:5050"
paths = [
    "/", "/admin", "/admin/", "/api/health", "/api/data", "/data.json",
    "/assets/css/styles.css", "/assets/js/store.js", "/assets/js/app.js", "/assets/js/admin.js",
]
ok = True
for p in paths:
    r = requests.get(base + p, timeout=5)
    flag = "OK" if r.status_code == 200 else "FAIL"
    if flag == "FAIL":
        ok = False
    print(f"{flag} {r.status_code} {p} ({len(r.content)} bytes)")

data = requests.get(base + "/api/data", timeout=5).json()
imgs = [data["contact"]["heroImage"]]
for t in data["colorTones"]:
    imgs.extend([t["imageAfter"], t["imageBefore"]])

for im in sorted(set(imgs)):
    r = requests.head(base + "/" + im, timeout=5)
    cl = r.headers.get("content-length", "?")
    flag = "OK" if r.status_code == 200 else "FAIL"
    if flag == "FAIL":
        ok = False
    print(f"IMG {flag} {r.status_code} {im} ({cl} bytes)")

print("ALL_OK" if ok else "SOME_FAILED")
