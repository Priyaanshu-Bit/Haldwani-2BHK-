import json
import os
import urllib.request

ROOT = os.path.abspath("assets/polyhaven")
os.makedirs(ROOT, exist_ok=True)
HEADERS = {"User-Agent": "AntigravityRealEstateBuilder/1.0"}


def fetch_json(url):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 1000:
        return
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as resp, open(dest, "wb") as f:
        f.write(resp.read())


# 1. Download 2K Dusk HDRI
hdri_id = "evening_road_01_puresky"
files = fetch_json(f"https://api.polyhaven.com/files/{hdri_id}")
hdri_url = files["hdri"]["2k"]["exr"]["url"]
download_file(hdri_url, os.path.join(ROOT, f"{hdri_id}_2k.exr"))
print("Downloaded HDRI:", hdri_id)

# 2. Download 2K PBR Textures (diff, rough, nor_gl)
tex_ids = ["marble_01", "concrete_wall_008", "granite_tile_02", "herringbone_parquet"]
for tid in tex_ids:
    tfiles = fetch_json(f"https://api.polyhaven.com/files/{tid}")
    tdir = os.path.join(ROOT, "textures", tid)
    for map_key in ("Diffuse", "Rough", "nor_gl"):
        if map_key in tfiles and "2k" in tfiles[map_key]:
            fmt = "jpg" if "jpg" in tfiles[map_key]["2k"] else "png"
            url = tfiles[map_key]["2k"][fmt]["url"]
            download_file(url, os.path.join(tdir, f"{map_key}.{fmt}"))
    print("Downloaded Texture:", tid)

# 3. Check & download real 3D models (GLTF with embedded or linked files, or blend)
all_models = fetch_json("https://api.polyhaven.com/assets?t=models")
plant_candidates = [k for k in all_models.keys() if "potted" in k or "monstera" in k or "palm" in k or "plant" in k]
print("Plant models found:", plant_candidates[:10])

model_ids = ["Sofa_01", "CoffeeTable_01", "dining_table", "dining_chair_02", "potted_plant_01", "potted_plant_04"]

for mid in model_ids:
    mfiles = fetch_json(f"https://api.polyhaven.com/files/{mid}")
    mdir = os.path.join(ROOT, "models", mid)
    if "gltf" in mfiles and "2k" in mfiles["gltf"]:
        ginfo = mfiles["gltf"]["2k"]["gltf"]
        main_url = ginfo["url"]
        main_name = os.path.basename(main_url)
        download_file(main_url, os.path.join(mdir, main_name))
        for rel_path, inc in ginfo.get("include", {}).items():
            download_file(inc["url"], os.path.join(mdir, rel_path))
        print("Downloaded Model (GLTF):", mid)
    elif "blend" in mfiles and "2k" in mfiles["blend"]:
        binfo = mfiles["blend"]["2k"]["blend"]
        download_file(binfo["url"], os.path.join(mdir, f"{mid}.blend"))
        for rel_path, inc in binfo.get("include", {}).items():
            download_file(inc["url"], os.path.join(mdir, rel_path))
        print("Downloaded Model (BLEND):", mid)
