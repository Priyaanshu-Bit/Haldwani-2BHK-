import json
import os
import subprocess
import time
import urllib.request

ROOT = os.path.abspath(".")
IMG_DIR = os.path.join(ROOT, "public", "images")
OUT_DIR = os.path.join(ROOT, "public", "images", "sitara")
os.makedirs(OUT_DIR, exist_ok=True)

API_KEY = os.environ.get("WAVESPEED_API_KEY", "").strip()
if not API_KEY:
    raise RuntimeError("WAVESPEED_API_KEY environment variable is required")

API_BASE = "https://api.wavespeed.ai/api/v3"


def http_json(method, url, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json",
        "User-Agent": "AntigravityBuilder/1.0",
    }
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=45) as resp:
        return json.loads(resp.read().decode("utf-8"))


def upload_image(local_path):
    boundary = "----AntigravityBoundarySitaraDining"
    fname = os.path.basename(local_path)
    with open(local_path, "rb") as f:
        file_bytes = f.read()

    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{fname}"\r\n'
        f"Content-Type: image/jpeg\r\n\r\n"
    ).encode("utf-8") + file_bytes + f"\r\n--{boundary}--\r\n".encode("utf-8")

    req = urllib.request.Request(
        f"{API_BASE}/media/upload/binary",
        data=body,
        headers={
            "Authorization": f"Bearer {API_KEY}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "User-Agent": "AntigravityBuilder/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        res = json.loads(resp.read().decode("utf-8"))
        return res["data"]["download_url"]


def main():
    padded_dining = os.path.join(OUT_DIR, "tmp_dining_512.jpg")
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", os.path.join(IMG_DIR, "dining-area.jpg"),
            "-vf", "scale=512:512:flags=lanczos",
            "-q:v", "2",
            padded_dining,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    u_dining = upload_image(padded_dining)
    os.remove(padded_dining)

    payload = {
        "images": [u_dining],
        "aspect_ratio": "16:9",
        "prompt": (
            "Widescreen 16:9 ultra-crisp luxury real estate interior photograph preserving this exact dining room from the second-floor apartment: "
            "keep the dark wood dining chairs around the patterned dining table with glowing candles and orange marigold flowers, "
            "the rich teal floor-to-ceiling curtains draping on the left window, and the warm cream and soft lime-tinted accent walls. "
            "Remove the blue curved brochure edges at the top corners and remove the small utility box on the right wall. "
            "Extend the room naturally into a balanced widescreen perspective with recessed ceiling downlights casting warm evening ambience. "
            "Photorealistic architectural interior DSLR photography."
        ),
    }

    print("Submitting sitara_05_dining.jpg...")
    res = http_json("POST", f"{API_BASE}/pruna-ai/p-image/edit", payload)
    tid = res.get("data", {}).get("id")
    if not tid:
        raise RuntimeError(f"Submit failed: {res}")

    start_ts = time.time()
    while True:
        if time.time() - start_ts > 180:
            raise TimeoutError("Timed out generating dining keyframe")
        time.sleep(2.5)
        poll = http_json("GET", f"{API_BASE}/predictions/{tid}/result")
        data = poll.get("data", {})
        status = data.get("status")
        if status == "completed":
            url = data["outputs"][0]
            raw_path = os.path.join(OUT_DIR, "raw_dining.jpg")
            final_path = os.path.join(OUT_DIR, "sitara_05_dining.jpg")
            urllib.request.urlretrieve(url, raw_path)
            subprocess.run(
                [
                    "ffmpeg", "-y", "-i", raw_path,
                    "-vf", "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720",
                    "-q:v", "2", final_path,
                ],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            os.remove(raw_path)
            print("COMPLETED:", final_path)
            break
        elif status in ("failed", "cancelled", "timeout", "deleted"):
            raise RuntimeError(f"Edit failed: {poll}")


if __name__ == "__main__":
    main()
