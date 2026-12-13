import json
import os
import shutil
import subprocess
import time
import urllib.request

ROOT = os.path.abspath(".")
IMG_DIR = os.path.join(ROOT, "public", "images", "sitara")
VID_DIR = os.path.join(ROOT, "public", "videos", "sitara")
FRAME_DIR = os.path.join(ROOT, "public", "frames_sitara")
MOBILE_FRAME_DIR = os.path.join(ROOT, "public", "frames_sitara_mobile")
os.makedirs(VID_DIR, exist_ok=True)
os.makedirs(FRAME_DIR, exist_ok=True)
os.makedirs(MOBILE_FRAME_DIR, exist_ok=True)

API_KEY = os.environ.get("WAVESPEED_API_KEY", "").strip()
if not API_KEY:
    raise RuntimeError("WAVESPEED_API_KEY environment variable is required")

API_BASE = "https://api.wavespeed.ai/api/v3"
MODEL_ID = "vidu/q2-pro/start-end-to-video-fast"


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
    boundary = "----AntigravityBoundarySitaraLoop"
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


def run_batch(batch_specs, urls):
    pending = {}
    for cid, start_n, end_n, prompt in batch_specs:
        payload = {
            "image": urls[start_n],
            "last_image": urls[end_n],
            "prompt": prompt,
            "duration": 5,
            "resolution": "720p",
            "movement_amplitude": "medium",
            "bgm": False,
        }
        print(f"Submitting {cid} ({start_n} -> {end_n})...")
        resp = http_json("POST", f"{API_BASE}/{MODEL_ID}", payload)
        tid = resp.get("data", {}).get("id")
        if not tid:
            raise RuntimeError(f"Failed to submit {cid}: {resp}")
        print(f"  -> task_id: {tid}")
        pending[cid] = tid

    outputs = {}
    start_ts = time.time()
    while pending:
        if time.time() - start_ts > 300:
            raise TimeoutError(f"Timed out: {list(pending.keys())}")
        time.sleep(4)
        for cid in list(pending.keys()):
            tid = pending[cid]
            poll = http_json("GET", f"{API_BASE}/predictions/{tid}/result")
            data = poll.get("data", {})
            status = data.get("status")
            if status == "completed":
                outputs[cid] = data["outputs"][0]
                print(f"COMPLETED {cid}: {outputs[cid]}")
                del pending[cid]
            elif status in ("failed", "cancelled", "timeout", "deleted"):
                raise RuntimeError(f"Task {cid} ({tid}) failed: {poll}")
            else:
                print(f"  {cid}: {status}")
    return outputs


def clear_frames(directory):
    for f in os.listdir(directory):
        if f.endswith((".jpg", ".webp")):
            os.remove(os.path.join(directory, f))


def main():
    bal_before = http_json("GET", f"{API_BASE}/balance")
    print("Balance before:", bal_before.get("data"))

    # Keep existing clip_1, clip_2, clip_3 intact; back up old map clip_4 if not backed up yet
    old_clip4 = os.path.join(VID_DIR, "clip_4.mp4")
    backup_clip4 = os.path.join(VID_DIR, "clip_4_map_backup.mp4")
    if os.path.exists(old_clip4) and not os.path.exists(backup_clip4):
        shutil.copy2(old_clip4, backup_clip4)

    names = [
        "sitara_04_bedroom.jpg",
        "sitara_05_dining.jpg",
        "sitara_01_hero.jpg",
    ]
    urls = {}
    for n in names:
        print(f"Uploading {n}...")
        urls[n] = upload_image(os.path.join(IMG_DIR, n))

    outputs = run_batch(
        [
            (
                "clip_4",
                "sitara_04_bedroom.jpg",
                "sitara_05_dining.jpg",
                "Continuous smooth interior steadicam tour gliding seamlessly out of the dusty-pink master bedroom past the teal curtains through an open residential doorway straight into this warm evening-lit 3BHK dining room with teal curtains, dark wood dining chairs, marigold flower garland, and glowing candles. Steady fluid architectural walk-through, photorealistic real estate cinema, no text.",
            ),
            (
                "clip_5",
                "sitara_05_dining.jpg",
                "sitara_01_hero.jpg",
                "Continuous smooth architectural camera pullback gliding gracefully backward out of the warm dining room past the teal window drapes through the second-floor terrace balcony out into the blue-hour twilight sky, pulling back cleanly to reveal the full illuminated exterior facade of the residential building framed on the right. Seamless unbroken interior-to-exterior pullback flight, photorealistic cinema, no text.",
            ),
        ],
        urls,
    )

    for cid in ("clip_4", "clip_5"):
        mp4_path = os.path.join(VID_DIR, f"{cid}.mp4")
        urllib.request.urlretrieve(outputs[cid], mp4_path)
        print(f"Downloaded {mp4_path} ({os.path.getsize(mp4_path)} bytes)")

    clip_paths = [os.path.join(VID_DIR, f"clip_{i}.mp4") for i in range(1, 6)]
    for p in clip_paths:
        if not os.path.exists(p):
            raise FileNotFoundError(f"Missing required clip: {p}")

    concat_mp4 = os.path.join(ROOT, "public", "videos", "sitara_flythrough.mp4")
    filter_complex = (
        "[0:v]fps=24,scale=1280:720:flags=lanczos,setsar=1[v0];"
        "[1:v]fps=24,scale=1280:720:flags=lanczos,setsar=1,trim=start_frame=2,setpts=PTS-STARTPTS[v1];"
        "[2:v]fps=24,scale=1280:720:flags=lanczos,setsar=1,trim=start_frame=2,setpts=PTS-STARTPTS[v2];"
        "[3:v]fps=24,scale=1280:720:flags=lanczos,setsar=1,trim=start_frame=2,setpts=PTS-STARTPTS[v3];"
        "[4:v]fps=24,scale=1280:720:flags=lanczos,setsar=1,trim=start_frame=2,setpts=PTS-STARTPTS[v4];"
        "[v0][v1][v2][v3][v4]concat=n=5:v=1:a=0[vout]"
    )
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", clip_paths[0],
            "-i", clip_paths[1],
            "-i", clip_paths[2],
            "-i", clip_paths[3],
            "-i", clip_paths[4],
            "-filter_complex", filter_complex,
            "-map", "[vout]",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16",
            concat_mp4,
        ],
        check=True,
    )
    print("Stitched 5-clip walkthrough:", concat_mp4)

    clear_frames(FRAME_DIR)
    clear_frames(MOBILE_FRAME_DIR)

    # Extract 14fps crisp WebP frames (~354 frames) for Desktop (1280x720) & Mobile (768x432)
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", concat_mp4,
            "-vf", "fps=14,scale=1280:720:flags=lanczos,unsharp=3:3:0.25",
            "-c:v", "libwebp", "-q:v", "78", "-compression_level", "4",
            os.path.join(FRAME_DIR, "frame_%04d.webp"),
        ],
        check=True,
    )
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", concat_mp4,
            "-vf", "fps=14,scale=768:432:flags=lanczos,unsharp=3:3:0.35",
            "-c:v", "libwebp", "-q:v", "74", "-compression_level", "4",
            os.path.join(MOBILE_FRAME_DIR, "frame_%04d.webp"),
        ],
        check=True,
    )

    desk_files = sorted(f for f in os.listdir(FRAME_DIR) if f.endswith(".webp"))
    mob_files = sorted(f for f in os.listdir(MOBILE_FRAME_DIR) if f.endswith(".webp"))
    desk_mb = sum(os.path.getsize(os.path.join(FRAME_DIR, f)) for f in desk_files) / (1024 * 1024)
    mob_mb = sum(os.path.getsize(os.path.join(MOBILE_FRAME_DIR, f)) for f in mob_files) / (1024 * 1024)
    print(f"Desktop frames: {len(desk_files)} WebP files ({desk_mb:.2f} MB)")
    print(f"Mobile frames:  {len(mob_files)} WebP files ({mob_mb:.2f} MB)")

    bal_after = http_json("GET", f"{API_BASE}/balance")
    print("Balance after:", bal_after.get("data"))


if __name__ == "__main__":
    main()
