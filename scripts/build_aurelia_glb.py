import bpy
import bmesh
import math
import os
import random

# Clear default scene
bpy.ops.wm.read_factory_settings(use_empty=True)

scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0

# Ensure output directories exist
OUT_GLB = os.path.abspath("public/models/aurelia_tower.glb")
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)


def make_mat(
    name,
    base_color=(0.5, 0.5, 0.5, 1.0),
    metallic=0.0,
    roughness=0.5,
    emission_color=(0.0, 0.0, 0.0, 1.0),
    emission_strength=0.0,
    alpha=1.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = base_color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Alpha"].default_value = alpha
    if "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 1.0:
        mat.blend_method = 'BLEND' if hasattr(mat, 'blend_method') else 'OPAQUE'
    return mat


# Materials palette matching AURELIA RESIDENCES
mat_limestone = make_mat("Limestone", (0.28, 0.30, 0.34, 1.0), metallic=0.1, roughness=0.65)
mat_travertine = make_mat("Travertine", (0.76, 0.70, 0.60, 1.0), metallic=0.0, roughness=0.38)
mat_dark_metal = make_mat("DarkAnodizedMetal", (0.07, 0.09, 0.12, 1.0), metallic=0.9, roughness=0.25)
mat_gold = make_mat("ChampagneGold", (0.78, 0.64, 0.42, 1.0), metallic=0.92, roughness=0.22)
mat_gold_glow = make_mat(
    "GoldLightStrip",
    (1.0, 0.85, 0.60, 1.0),
    emission_color=(1.0, 0.80, 0.50, 1.0),
    emission_strength=3.0,
)
mat_glass = make_mat("CurtainGlass", (0.06, 0.14, 0.24, 1.0), metallic=0.85, roughness=0.06, alpha=0.42)
mat_balustrade_glass = make_mat("BalustradeGlass", (0.14, 0.26, 0.38, 1.0), metallic=0.6, roughness=0.06, alpha=0.30)
mat_plaza = make_mat("WetStonePlaza", (0.10, 0.12, 0.15, 1.0), metallic=0.15, roughness=0.28)
mat_marble_floor = make_mat("MarbleFloor", (0.82, 0.78, 0.72, 1.0), metallic=0.05, roughness=0.14)
mat_warm_interior = make_mat(
    "WarmInteriorGlow",
    (0.95, 0.80, 0.58, 1.0),
    roughness=0.8,
    emission_color=(1.0, 0.78, 0.48, 1.0),
    emission_strength=1.8,
)
mat_dim_interior = make_mat(
    "DimInteriorGlow",
    (0.22, 0.28, 0.36, 1.0),
    roughness=0.8,
    emission_color=(0.35, 0.48, 0.65, 1.0),
    emission_strength=0.35,
)
mat_boucle = make_mat("CreamBoucle", (0.86, 0.82, 0.75, 1.0), roughness=0.88)
mat_wood = make_mat("FlutedOak", (0.42, 0.26, 0.15, 1.0), roughness=0.55)
mat_foliage = make_mat("Foliage", (0.12, 0.24, 0.14, 1.0), roughness=0.75)
mat_city_block = make_mat("CityBlock", (0.05, 0.08, 0.13, 1.0), metallic=0.35, roughness=0.45)
mat_city_window = make_mat(
    "CityWindowGlow",
    (0.95, 0.82, 0.58, 1.0),
    emission_color=(1.0, 0.82, 0.52, 1.0),
    emission_strength=2.2,
)


def add_box(name, size, loc, mat, bevel_width=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel_width > 0:
        bev = obj.modifiers.new(name="Bevel", type='BEVEL')
        bev.width = bevel_width
        bev.segments = 2
        bpy.ops.object.modifier_apply(modifier="Bevel")
    return obj


def add_cylinder(name, radius, depth, loc, mat, segments=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segments, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


# 1. GROUND PLAZA & PORTE-COCHERE (z = 0..7m)
add_box("PlazaGround", (160.0, 160.0, 0.2), (0, 0, -0.1), mat_plaza, bevel_width=0.0)
add_box("PodiumStep", (24.0, 22.0, 0.25), (0, 0, 0.125), mat_limestone, bevel_width=0.03)

# Cantilevered Porte-Cochere Canopy (front south side y = -8.5)
add_box("PorteCochereCanopy", (13.0, 5.2, 0.55), (0, -7.8, 4.4), mat_limestone, bevel_width=0.04)
add_box("PorteCochereGlow", (11.2, 3.6, 0.06), (0, -7.8, 4.10), mat_gold_glow, bevel_width=0.0)

# Driveway planters
for px in (-6.8, 6.8):
    add_box(f"Planter_{px}", (1.8, 4.4, 0.65), (px, -7.6, 0.55), mat_dark_metal, bevel_width=0.03)
    add_cylinder(f"PlanterTree_{px}", 0.75, 1.8, (px, -7.6, 1.6), mat_foliage, segments=12)

# 2. DOUBLE-HEIGHT MARBLE LOBBY (z = 0.25 .. 7.0m)
add_box("LobbyMarbleFloor", (15.6, 13.6, 0.1), (0, 0, 0.28), mat_marble_floor, bevel_width=0.01)
add_box("LobbyCeilingSlab", (16.0, 14.0, 0.4), (0, 0, 6.8), mat_limestone, bevel_width=0.03)

# 6 Fluted Travertine Columns
for cx in (-5.6, 0.0, 5.6):
    for cy in (-5.2, 4.2):
        add_cylinder(f"LobbyCol_{cx}_{cy}", 0.52, 6.3, (cx, cy, 3.45), mat_travertine, segments=24)

# Sculptural Undulating Ceiling Light Ring
bpy.ops.mesh.primitive_torus_add(
    major_radius=2.8,
    minor_radius=0.14,
    major_segments=36,
    minor_segments=12,
    location=(0, -0.5, 6.45),
)
sculpt_light = bpy.context.active_object
sculpt_light.name = "LobbySculpturalLight"
sculpt_light.scale = (1.6, 0.9, 0.6)
bpy.ops.object.transform_apply(scale=True)
sculpt_light.data.materials.append(mat_gold_glow)

# Concierge Desk (back of lobby)
add_box("ConciergeDesk", (4.4, 1.1, 1.05), (0, 3.6, 0.82), mat_travertine, bevel_width=0.03)
add_box("ConciergeBrassTrim", (4.45, 1.14, 0.08), (0, 3.6, 0.34), mat_gold, bevel_width=0.01)

# Residents' Lounge Seating
for lx in (-3.2, 3.2):
    add_box(f"LoungeSofa_{lx}", (2.4, 0.95, 0.72), (lx, -1.2, 0.68), mat_boucle, bevel_width=0.06)
    add_box(f"LoungeTable_{lx}", (1.3, 0.75, 0.38), (lx, -2.3, 0.50), mat_travertine, bevel_width=0.02)

# Lobby Glass Curtain Walls
add_box("LobbyGlassFront", (15.4, 0.08, 6.2), (0, -6.5, 3.4), mat_glass, bevel_width=0.0)
add_box("LobbyGlassLeft", (0.08, 13.0, 6.2), (-7.7, 0, 3.4), mat_glass, bevel_width=0.0)
add_box("LobbyGlassRight", (0.08, 13.0, 6.2), (7.7, 0, 3.4), mat_glass, bevel_width=0.0)

# 3. TOWER STORIES (16 Floors: z = 7.0m .. 55.0m, 3.0m per floor)
NUM_FLOORS = 16
FLOOR_H = 3.0
BASE_Z = 7.0
W = 15.2
D = 13.2

# Central structural concrete core
add_box("TowerCore", (7.6, 6.6, NUM_FLOORS * FLOOR_H), (0, 0, BASE_Z + (NUM_FLOORS * FLOOR_H) / 2), mat_limestone, bevel_width=0.0)

# 4 Corner Architectural Light Fins
for fx in (-W / 2 - 0.05, W / 2 + 0.05):
    for fy in (-D / 2 - 0.05, D / 2 + 0.05):
        add_box(f"LightFin_{fx}_{fy}", (0.14, 0.14, NUM_FLOORS * FLOOR_H + 5.0), (fx, fy, BASE_Z + (NUM_FLOORS * FLOOR_H) / 2 + 2.0), mat_gold_glow, bevel_width=0.01)

random.seed(42)
for f in range(NUM_FLOORS):
    fz = BASE_Z + f * FLOOR_H
    # Floor slab + wrap-around balcony overhang
    add_box(f"Slab_{f}", (W + 1.4, D + 1.4, 0.24), (0, 0, fz), mat_limestone, bevel_width=0.02)
    # Glass balustrade on wrap-around balcony
    add_box(f"BalustradeF_{f}", (W + 1.35, 0.05, 0.95), (0, -(D + 1.35) / 2, fz + 0.58), mat_balustrade_glass, bevel_width=0.0)
    add_box(f"BalustradeR_{f}", (0.05, D + 1.35, 0.95), ((W + 1.35) / 2, 0, fz + 0.58), mat_balustrade_glass, bevel_width=0.0)
    add_box(f"BalustradeL_{f}", (0.05, D + 1.35, 0.95), (-(W + 1.35) / 2, 0, fz + 0.58), mat_balustrade_glass, bevel_width=0.0)

    # Recessed Curtain-Wall Glass Box
    add_box(f"CurtainGlass_{f}", (W, D, FLOOR_H - 0.26), (0, 0, fz + FLOOR_H / 2), mat_glass, bevel_width=0.0)

    # Interior warm/dim lit apartment volume (leave floor 9 = "Level 32" open for furnished suite)
    if f != 9:
        mat_int = mat_warm_interior if random.random() > 0.35 else mat_dim_interior
        add_box(f"InteriorVol_{f}", (W - 1.2, D - 1.2, FLOOR_H - 0.5), (0, 0, fz + FLOOR_H / 2), mat_int, bevel_width=0.0)

# 4. FURNISHED CORNER RESIDENCE (Floor 9 -> z = 34.0m .. 37.0m, representing "Level 32")
RES_Z = BASE_Z + 9 * FLOOR_H
add_box("ResFloor", (W - 0.2, D - 0.2, 0.12), (0, 0, RES_Z + 0.16), mat_wood, bevel_width=0.0)
add_box("ResWoodWall", (6.5, 0.22, 2.7), (-1.5, -1.2, RES_Z + 1.5), mat_wood, bevel_width=0.02)
# L-shaped cream sectional sofa
add_box("ResSofaA", (3.6, 1.0, 0.72), (-2.6, -4.2, RES_Z + 0.55), mat_boucle, bevel_width=0.06)
add_box("ResSofaB", (1.0, 2.6, 0.72), (-4.0, -3.2, RES_Z + 0.55), mat_boucle, bevel_width=0.06)
add_box("ResCoffeeTable", (1.4, 0.9, 0.38), (-2.4, -2.9, RES_Z + 0.40), mat_travertine, bevel_width=0.02)
# Dining table + 3 glowing pendants
add_box("ResDiningTable", (2.6, 1.1, 0.75), (3.4, -3.8, RES_Z + 0.55), mat_wood, bevel_width=0.02)
for px in (2.6, 3.4, 4.2):
    add_cylinder(f"ResPendant_{px}", 0.14, 0.22, (px, -3.8, RES_Z + 2.15), mat_gold_glow, segments=16)

# 5. ROOFTOP CROWN & SKY LEVEL 48 (z = 55.0m .. 61.0m)
TOP_Z = BASE_Z + NUM_FLOORS * FLOOR_H
add_box("RoofSlab", (W + 1.6, D + 1.6, 0.35), (0, 0, TOP_Z), mat_limestone, bevel_width=0.03)
add_box("PenthouseCrown", (11.2, 9.6, 4.6), (0, 0, TOP_Z + 2.4), mat_glass, bevel_width=0.0)
add_box("PenthouseCore", (10.0, 8.4, 4.2), (0, 0, TOP_Z + 2.3), mat_warm_interior, bevel_width=0.0)
add_box("CrownRoof", (12.2, 10.6, 0.45), (0, 0, TOP_Z + 4.9), mat_limestone, bevel_width=0.04)
add_box("CrownGoldTrim", (12.3, 10.7, 0.12), (0, 0, TOP_Z + 4.65), mat_gold_glow, bevel_width=0.0)

# 6. SURROUNDING METROPOLITAN SKYLINE (keep front-left camera corridor completely clear!)
for i in range(22):
    angle = (i / 22.0) * math.pi * 2.0 + random.uniform(-0.08, 0.08)
    dist = random.uniform(36.0, 72.0)
    bx = math.cos(angle) * dist
    by = math.sin(angle) * dist
    # Skip front-south/west camera corridor so hero & arrival shots are never blocked
    if by < -12.0 and bx < 18.0:
        continue
    bw = random.uniform(7.0, 13.0)
    bd = random.uniform(7.0, 13.0)
    bh = random.uniform(14.0, 44.0)
    add_box(f"CityTower_{i}", (bw, bd, bh), (bx, by, bh / 2), mat_city_block, bevel_width=0.04)
    add_box(f"CityGlow_{i}", (bw + 0.08, bd + 0.08, 0.45), (bx, by, bh * 0.72), mat_city_window, bevel_width=0.0)

# Export Draco-compressed GLB
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format='GLB',
    export_apply=True,
    export_materials='EXPORT',
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=6,
    export_yup=True,
)
print(f"EXPORTED GLB: {OUT_GLB}")
