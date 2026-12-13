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
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code} on {url}: {body}")


def upload_image(local_path):
    boundary = "----AntigravityBoundarySitara7MA4"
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


def run_edit_pair(jobs):
    """Submit up to 2 edit jobs concurrently (respecting plan concurrency=2) and download results."""
    pending = {}
    for out_name, payload in jobs:
        print(f"Submitting edit for {out_name}...")
        res = http_json("POST", f"{API_BASE}/pruna-ai/p-image/edit", payload)
        tid = res.get("data", {}).get("id")
        if not tid:
            raise RuntimeError(f"Submit failed for {out_name}: {res}")
        pending[out_name] = tid
        print(f"  -> task_id: {tid}")

    start_ts = time.time()
    while pending:
        if time.time() - start_ts > 180:
            raise TimeoutError(f"Timed out: {list(pending.keys())}")
        time.sleep(2.5)
        for out_name in list(pending.keys()):
            tid = pending[out_name]
            poll = http_json("GET", f"{API_BASE}/predictions/{tid}/result")
            data = poll.get("data", {})
            status = data.get("status")
            if status == "completed":
                url = data["outputs"][0]
                raw_path = os.path.join(OUT_DIR, f"raw_{out_name}")
                final_path = os.path.join(OUT_DIR, out_name)
                urllib.request.urlretrieve(url, raw_path)
                # Normalize strictly to 1280x720 JPEG for exact Vidu Q2 Fast matching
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
                print(f"COMPLETED {out_name} -> {final_path}")
                del pending[out_name]
            elif status in ("failed", "cancelled", "timeout", "deleted"):
                raise RuntimeError(f"Edit failed for {out_name}: {poll}")


def main():
    bal = http_json("GET", f"{API_BASE}/balance")
    print("Balance before keyframes:", bal.get("data"))

    # Pad small 172x172 room crops up to 512x512 first so upload meets min 300px cleanly
    padded_living = os.path.join(OUT_DIR, "tmp_living_512.jpg")
    padded_bed = os.path.join(OUT_DIR, "tmp_bed_512.jpg")
    subprocess.run(["ffmpeg", "-y", "-i", os.path.join(IMG_DIR, "living-room.jpg"), "-vf", "scale=512:512:flags=lanczos", "-q:v", "2", padded_living], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run(["ffmpeg", "-y", "-i", os.path.join(IMG_DIR, "master-bedroom.jpg"), "-vf", "scale=512:512:flags=lanczos", "-q:v", "2", padded_bed], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    u_building = upload_image(os.path.join(IMG_DIR, "building.jpg"))
    u_living = upload_image(padded_living)
    u_bed = upload_image(padded_bed)
    os.remove(padded_living)
    os.remove(padded_bed)

    # Batch 1: Hero Exterior + Ground Floor Parking (from real Building.jpeg)
    run_edit_pair([
        (
            "sitara_01_hero.jpg",
            {
                "images": [u_building],
                "aspect_ratio": "16:9",
                "prompt": "Widescreen 16:9 luxury real estate twilight architectural photograph preserving this exact multi-story concrete residential building (with its exact terracotta balcony overhangs, stainless steel railings, balcony plants, rooftop pergola with hanging planters, and ground floor stilt columns) positioned on the right half of the frame. Extend deep blue-hour dusk sky smoothly across the left half for clean composition. Remove hanging black electrical wires and blue clinic banner, add warm golden interior lighting glowing softly inside the 2nd floor apartment windows. Crisp photorealistic architectural photography.",
            },
        ),
        (
            "sitara_02_parking.jpg",
            {
                "images": [u_building],
                "aspect_ratio": "16:9",
                "prompt": "Street-level 16:9 twilight architectural photograph zoomed into the ground-floor covered stilt parking entrance and first-floor balcony of this exact concrete building. Keep the exact concrete columns, grooved concrete texture, and terracotta soffit balcony above. Show two sleek modern cars parked neatly inside the warmly lit covered ground-floor parking bay, clean wet stone driveway reflections, manicured planters, remove wires and clinic banner. Photorealistic luxury architectural photography.",
            },
        ),
    ])

    # Batch 2: 2nd Floor Living Lounge + Master Suite (from real room photos)
    run_edit_pair([
        (
            "sitara_03_living.jpg",
            {
                "images": [u_living],
                "aspect_ratio": "16:9",
                "prompt": "Widescreen 16:9 ultra-crisp real estate interior photograph preserving this exact living room: the lime-green accent wall, blue and warm LED cove ceiling lighting, dark grey L-shaped sectional sofa with patterned cushions, glass coffee table, and dark wood TV console on the right. Remove any curved crop edges, extend walls naturally to widescreen, sharp DSLR high-resolution interior photography with warm evening ambience.",
            },
        ),
        (
            "sitara_04_bedroom.jpg",
            {
                "images": [u_bed],
                "aspect_ratio": "16:9",
                "prompt": "Widescreen 16:9 ultra-crisp real estate interior photograph preserving this exact master bedroom: the soft dusty-pink accent wall, dark wood and cream tufted headboard king bed with white quilted bedding, wooden bedside table, teal curtains, and framed picture above the bed. Remove any curved crop edges, extend room naturally to widescreen, sharp DSLR high-resolution interior photography with warm evening lighting.",
            },
        ),
    ])

    # Keyframe 5: Real Satellite Map of 29°14'36.9"N 79°32'06.3"E formatted cleanly to 1280x720 twilight grade
    sat_out = os.path.join(OUT_DIR, "sitara_05_topview.jpg")
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", os.path.join(IMG_DIR, "ground-satellite.jpg"),
            "-vf", "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,eq=brightness=-0.06:contrast=1.12:saturation=0.88",
            "-q:v", "2",
            sat_out,
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    print("Prepared real satellite top view:", sat_out)

    bal_after = http_json("GET", f"{API_BASE}/balance")
    print("Balance after keyframes:", bal_after.get("data"))


if __name__ == "__main__":
    main()
