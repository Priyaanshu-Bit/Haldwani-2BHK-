import json
import os
import subprocess
import time
import urllib.request

ROOT = os.path.abspath(".")
IMG_DIR = os.path.join(ROOT, "public", "images", "aurelia")
VID_DIR = os.path.join(ROOT, "public", "videos", "aurelia")
FRAME_DIR = os.path.join(ROOT, "public", "frames_video")
os.makedirs(VID_DIR, exist_ok=True)
os.makedirs(FRAME_DIR, exist_ok=True)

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


def wait_for_pair(pair_tasks):
    """Poll a batch of up to 2 tasks until both complete."""
    pending = dict(pair_tasks)
    outputs = {}
    start_ts = time.time()
    while pending:
        if time.time() - start_ts > 300:
            raise TimeoutError(f"Timed out waiting for tasks: {list(pending.keys())}")
        time.sleep(4)
        for cid in list(pending.keys()):
            tid = pending[cid]
            poll = http_json("GET", f"{API_BASE}/predictions/{tid}/result")
            data = poll.get("data", {})
            status = data.get("status")
            if status == "completed":
                out_list = data.get("outputs") or []
                if not out_list:
                    raise RuntimeError(f"{cid} completed with empty outputs: {poll}")
                outputs[cid] = out_list[0]
                print(f"COMPLETED {cid}: {outputs[cid]}")
                del pending[cid]
            elif status in ("failed", "cancelled", "timeout", "deleted"):
                raise RuntimeError(f"Task {cid} ({tid}) failed: {poll}")
            else:
                print(f"  {cid}: {status}")
    return outputs


def main():
    bal_before = http_json("GET", f"{API_BASE}/balance")
    print("Balance before:", bal_before.get("data"))

    # Reuse already-uploaded URLs from the first run
    urls = {
        "hero.jpg": "https://d2h7xmz5gqybh9.cloudfront.net/media/images/202612131544-13b79e94-27ad-465e-bbf4-9df98f02b67b.jpg",
        "arrival.jpg": "https://d2h7xmz5gqybh9.cloudfront.net/media/images/202612131544-ef30a1cc-0102-4d90-afd3-7b96580cb00e.jpg",
        "lobby.jpg": "https://d2h7xmz5gqybh9.cloudfront.net/media/images/202612131544-6efdebd1-531f-4f0f-901d-ad5fa73c8fdf.jpg",
        "residence.jpg": "https://d2h7xmz5gqybh9.cloudfront.net/media/images/202612131544-2256c422-39dc-4150-ad76-d0aa41a5a4bd.jpg",
        "sky.jpg": "https://d2h7xmz5gqybh9.cloudfront.net/media/images/202612131544-9fef340e-18ef-4653-871d-e5d9f7bc26c0.jpg",
    }

    # Batch 1: already completed!
    outputs = {
        "clip_1": "https://d2h7xmz5gqybh9.cloudfront.net/output/202612131545-a16e73df-d4fb-4687-b016-0d5c1542be2c.mp4",
        "clip_2": "https://d2h7xmz5gqybh9.cloudfront.net/output/202612131545-05589f32-0818-423b-9481-1cacb461878b.mp4",
    }

    # Batch 2: submit clip_3 and clip_4 (respecting max 2 concurrent predictions)
    batch2_specs = [
        (
            "clip_3",
            "lobby.jpg",
            "residence.jpg",
            "Continuous smooth architectural camera rise. Starting inside the warm marble lobby, the camera glides toward the tall glass facade and ascends up the illuminated glass skyscraper exterior to frame the glowing 32nd-floor corner luxury apartment at blue-hour dusk. Photorealistic architectural cinema, no text.",
        ),
        (
            "clip_4",
            "residence.jpg",
            "sky.jpg",
            "Continuous smooth architectural aerial pull-back reveal. Starting outside the glowing 32nd-floor corner glass apartment, the camera ascends and pulls gracefully backward beside the lit luxury glass tower crown overlooking the sparkling twilight city skyline. Photorealistic luxury real estate cinema, no text.",
        ),
    ]

    batch2_tasks = []
    for cid, start_n, end_n, prompt in batch2_specs:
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
        batch2_tasks.append((cid, tid))

    outputs.update(wait_for_pair(batch2_tasks))

    # Download all 4 clips
    clip_paths = []
    for cid in ("clip_1", "clip_2", "clip_3", "clip_4"):
        mp4_path = os.path.join(VID_DIR, f"{cid}.mp4")
        urllib.request.urlretrieve(outputs[cid], mp4_path)
        print(f"Downloaded {mp4_path} ({os.path.getsize(mp4_path)} bytes)")
        clip_paths.append(mp4_path)

    # Concatenate seamlessly with ffmpeg (trim 2-frame duplicate boundary on clips 2-4)
    concat_mp4 = os.path.join(ROOT, "public", "videos", "aurelia_flythrough.mp4")
    filter_complex = (
        "[0:v]fps=24,scale=1280:720:flags=lanczos,setsar=1[v0];"
        "[1:v]fps=24,scale=1280:720:flags=lanczos,setsar=1,trim=start_frame=2,setpts=PTS-STARTPTS[v1];"
        "[2:v]fps=24,scale=1280:720:flags=lanczos,setsar=1,trim=start_frame=2,setpts=PTS-STARTPTS[v2];"
        "[3:v]fps=24,scale=1280:720:flags=lanczos,setsar=1,trim=start_frame=2,setpts=PTS-STARTPTS[v3];"
        "[v0][v1][v2][v3]concat=n=4:v=1:a=0[vout]"
    )
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", clip_paths[0],
            "-i", clip_paths[1],
            "-i", clip_paths[2],
            "-i", clip_paths[3],
            "-filter_complex", filter_complex,
            "-map", "[vout]",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16",
            concat_mp4,
        ],
        check=True,
    )
    print("Stitched:", concat_mp4)

    for old_f in os.listdir(FRAME_DIR):
        if old_f.endswith(".jpg"):
            os.remove(os.path.join(FRAME_DIR, old_f))

    # Extract 10fps crisp scroll frames (~200 frames across 20s)
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-i", concat_mp4,
            "-vf", "fps=10",
            "-q:v", "2",
            os.path.join(FRAME_DIR, "frame_%04d.jpg"),
        ],
        check=True,
    )
    frame_count = len([f for f in os.listdir(FRAME_DIR) if f.endswith(".jpg")])
    print(f"Extracted {frame_count} scroll frames into {FRAME_DIR}")

    bal_after = http_json("GET", f"{API_BASE}/balance")
    print("Balance after:", bal_after.get("data"))


if __name__ == "__main__":
    main()
