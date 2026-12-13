import json
import os
import subprocess
import time
import urllib.request

ROOT = os.path.abspath(".")
IMG_DIR = os.path.join(ROOT, "public", "images", "sitara")
VID_DIR = os.path.join(ROOT, "public", "videos", "sitara")
FRAME_DIR = os.path.join(ROOT, "public", "frames_sitara")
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


def upload_image(local_path):
    boundary = "----AntigravityBoundarySitaraVid"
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


def main():
    bal_before = http_json("GET", f"{API_BASE}/balance")
    print("Balance before:", bal_before.get("data"))

    names = [
        "sitara_01_hero.jpg",
        "sitara_02_parking.jpg",
        "sitara_03_living.jpg",
        "sitara_04_bedroom.jpg",
        "sitara_05_topview.jpg",
    ]
    urls = {}
    for n in names:
        print(f"Uploading {n}...")
        urls[n] = upload_image(os.path.join(IMG_DIR, n))

    outputs = {}
    outputs.update(
        run_batch(
            [
                (
                    "clip_1",
                    "sitara_01_hero.jpg",
                    "sitara_02_parking.jpg",
                    "Continuous smooth cinematic architectural drone push-in descending from the blue-hour residential building exterior straight down to street level framing the warmly lit covered ground-floor stilt parking bays and concrete columns. Photorealistic real estate cinema, no text.",
                ),
                (
                    "clip_2",
                    "sitara_02_parking.jpg",
                    "sitara_03_living.jpg",
                    "Continuous smooth architectural camera glide rising from the illuminated ground-floor stilt parking up past the concrete balcony directly into the second-floor 3BHK living lounge with lime-green walls, LED cove ceiling, and L-shaped sectional sofa. Uninterrupted camera flight, photorealistic cinema, no text.",
                ),
            ],
            urls,
        )
    )

    outputs.update(
        run_batch(
            [
                (
                    "clip_3",
                    "sitara_03_living.jpg",
                    "sitara_04_bedroom.jpg",
                    "Continuous smooth interior steadicam tour gliding smoothly out of the lime-green living lounge through an open doorway right into the dusty-pink master bedroom suite with the tufted bed and teal curtains. Steady architectural motion, photorealistic real estate cinema, no text.",
                ),
                (
                    "clip_4",
                    "sitara_04_bedroom.jpg",
                    "sitara_05_topview.jpg",
                    "Continuous smooth architectural drone pull-back ascending gracefully out the window past the rooftop pergola high into the sky, tilting straight down into an aerial satellite top-down view of the surrounding neighborhood and main road below. Smooth vertical crane pull-back, photorealistic cinema, no text.",
                ),
            ],
            urls,
        )
    )

    clip_paths = []
    for cid in ("clip_1", "clip_2", "clip_3", "clip_4"):
        mp4_path = os.path.join(VID_DIR, f"{cid}.mp4")
        urllib.request.urlretrieve(outputs[cid], mp4_path)
        print(f"Downloaded {mp4_path} ({os.path.getsize(mp4_path)} bytes)")
        clip_paths.append(mp4_path)

    concat_mp4 = os.path.join(ROOT, "public", "videos", "sitara_flythrough.mp4")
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
