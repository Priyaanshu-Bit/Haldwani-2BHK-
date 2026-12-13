import bpy
import bmesh
import math
import os
import random
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0

ROOT = os.path.abspath(".")
ASSETS = os.path.join(ROOT, "assets", "polyhaven")
OUT_DIR = os.path.join(ROOT, "scratch", "test_renders")
BLEND_OUT = os.path.join(ROOT, "assets", "aurelia_scene.blend")
os.makedirs(OUT_DIR, exist_ok=True)


def setup_cycles_optix():
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.refresh_devices()
    for d in prefs.devices:
        d.use = (d.type == 'OPTIX')
    scene.cycles.device = 'GPU'
    scene.cycles.samples = 96
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.02
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPTIX'
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 8

    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    scene.view_settings.exposure = 0.15


def setup_compositor_glare():
    scene.use_nodes = True
    nt = bpy.data.node_groups.new("AureliaCompositor", 'CompositorNodeTree')
    nt.interface.new_socket(name="Image", in_out='OUTPUT', socket_type='NodeSocketColor')
    scene.compositing_node_group = nt

    rl = nt.nodes.new("CompositorNodeRLayers")
    glare = nt.nodes.new("CompositorNodeGlare")
    glare.inputs["Type"].default_value = 'Fog Glow'
    glare.inputs["Quality"].default_value = 'High'
    glare.inputs["Threshold"].default_value = 1.15
    glare.inputs["Strength"].default_value = 0.24
    glare.inputs["Size"].default_value = 7

    out = nt.nodes.new("NodeGroupOutput")
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], out.inputs["Image"])


def load_pbr_mat(name, tex_folder, scale=0.25, rough_mult=1.0, bump_strength=0.35, color_tint=None):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (scale, scale, scale)
    nt.links.new(coord.outputs["Object"], mapping.inputs["Vector"])

    tdir = os.path.join(ASSETS, "textures", tex_folder)
    diff_path = os.path.join(tdir, "Diffuse.jpg")
    rough_path = os.path.join(tdir, "Rough.jpg")
    nor_path = os.path.join(tdir, "nor_gl.jpg")

    if os.path.exists(diff_path):
        tex_d = nt.nodes.new("ShaderNodeTexImage")
        tex_d.image = bpy.data.images.load(diff_path)
        tex_d.projection = 'BOX'
        tex_d.projection_blend = 0.2
        nt.links.new(mapping.outputs["Vector"], tex_d.inputs["Vector"])
        if color_tint is not None:
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = 'RGBA'
            mix.blend_type = 'MULTIPLY'
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["B"].default_value = color_tint
            nt.links.new(tex_d.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tex_d.outputs["Color"], bsdf.inputs["Base Color"])

    if os.path.exists(rough_path):
        tex_r = nt.nodes.new("ShaderNodeTexImage")
        tex_r.image = bpy.data.images.load(rough_path)
        tex_r.image.colorspace_settings.name = 'Non-Color'
        tex_r.projection = 'BOX'
        tex_r.projection_blend = 0.2
        nt.links.new(mapping.outputs["Vector"], tex_r.inputs["Vector"])
        mult = nt.nodes.new("ShaderNodeMath")
        mult.operation = 'MULTIPLY'
        mult.inputs[1].default_value = rough_mult
        nt.links.new(tex_r.outputs["Color"], mult.inputs[0])
        nt.links.new(mult.outputs["Value"], bsdf.inputs["Roughness"])

    if os.path.exists(nor_path):
        tex_n = nt.nodes.new("ShaderNodeTexImage")
        tex_n.image = bpy.data.images.load(nor_path)
        tex_n.image.colorspace_settings.name = 'Non-Color'
        tex_n.projection = 'BOX'
        tex_n.projection_blend = 0.2
        nt.links.new(mapping.outputs["Vector"], tex_n.inputs["Vector"])
        norm = nt.nodes.new("ShaderNodeNormalMap")
        norm.inputs["Strength"].default_value = bump_strength
        nt.links.new(tex_n.outputs["Color"], norm.inputs["Color"])
        nt.links.new(norm.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_arch_glass(name, tint=(0.65, 0.78, 0.92, 1.0), reflection_mix=0.22):
    """Noise-free architectural glass (Transparent + Glossy Fresnel mix) for crisp reflections and clean interior visibility."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    mix = nt.nodes.new("ShaderNodeMixShader")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.inputs["Color"].default_value = tint

    glossy = nt.nodes.new("ShaderNodeBsdfGlossy")
    glossy.inputs["Color"].default_value = (0.85, 0.92, 1.0, 1.0)
    glossy.inputs["Roughness"].default_value = 0.02

    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = reflection_mix

    nt.links.new(lw.outputs["Facing"], mix.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix.inputs[1])
    nt.links.new(glossy.outputs["BSDF"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return mat


def make_simple_mat(name, color, metallic=0.0, rough=0.4, emit_color=None, emit_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = rough
    if emit_color is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emit_color
        bsdf.inputs["Emission Strength"].default_value = emit_strength
    return mat


def make_city_skyscraper_mat():
    """Crisp rectangular architectural lit-window grid on dark glass towers (no Voronoi circles/triangles)."""
    mat = bpy.data.materials.new(name="CitySkyscraperWindows")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (0.02, 0.035, 0.065, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.72
    bsdf.inputs["Roughness"].default_value = 0.16
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    sep_pos = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Position"], sep_pos.inputs["Vector"])

    # Separate X-facing vs Y-facing wall coordinates using Normal.X
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])
    abs_nx = nt.nodes.new("ShaderNodeMath")
    abs_nx.operation = 'ABSOLUTE'
    nt.links.new(sep_n.outputs["X"], abs_nx.inputs[0])

    # Choose Y when facing X, X when facing Y
    pick_u = nt.nodes.new("ShaderNodeMix")
    pick_u.data_type = 'FLOAT'
    nt.links.new(abs_nx.outputs["Value"], pick_u.inputs["Factor"])
    nt.links.new(sep_pos.outputs["X"], pick_u.inputs["A"])
    nt.links.new(sep_pos.outputs["Y"], pick_u.inputs["B"])

    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(pick_u.outputs["Result"], comb.inputs["X"])
    nt.links.new(sep_pos.outputs["Z"], comb.inputs["Y"])

    # Snap U & V into cell coordinates so Brick + Voronoi share exact rectangular grid cells!
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.0
    brick.inputs["Scale"].default_value = 0.42
    brick.inputs["Brick Width"].default_value = 0.65
    brick.inputs["Row Height"].default_value = 0.45
    brick.inputs["Mortar Size"].default_value = 0.14
    brick.inputs["Mortar Smooth"].default_value = 0.01
    brick.inputs["Color1"].default_value = (1.0, 0.72, 0.36, 1.0)
    brick.inputs["Color2"].default_value = (0.58, 0.74, 0.96, 1.0)
    brick.inputs["Mortar"].default_value = (0.0, 0.0, 0.0, 1.0)
    nt.links.new(comb.outputs["Vector"], brick.inputs["Vector"])

    # Quantize UV to exact floor/window cell centers using White Noise / Math Floor
    scale_uv = nt.nodes.new("ShaderNodeVectorMath")
    scale_uv.operation = 'MULTIPLY'
    scale_uv.inputs[1].default_value = (0.42 / 0.65, 0.42 / 0.45, 0.0)
    nt.links.new(comb.outputs["Vector"], scale_uv.inputs[0])

    floor_uv = nt.nodes.new("ShaderNodeVectorMath")
    floor_uv.operation = 'FLOOR'
    nt.links.new(scale_uv.outputs["Vector"], floor_uv.inputs[0])

    wnoise = nt.nodes.new("ShaderNodeTexWhiteNoise")
    wnoise.noise_dimensions = '2D'
    nt.links.new(floor_uv.outputs["Vector"], wnoise.inputs["Vector"])

    lit_thresh = nt.nodes.new("ShaderNodeMath")
    lit_thresh.operation = 'GREATER_THAN'
    lit_thresh.inputs[1].default_value = 0.68
    nt.links.new(wnoise.outputs["Value"], lit_thresh.inputs[0])

    # Mask out flat roofs (abs(Normal.Z) > 0.5 => dark)
    abs_nz = nt.nodes.new("ShaderNodeMath")
    abs_nz.operation = 'ABSOLUTE'
    nt.links.new(sep_n.outputs["Z"], abs_nz.inputs[0])
    wall_mask = nt.nodes.new("ShaderNodeMath")
    wall_mask.operation = 'LESS_THAN'
    wall_mask.inputs[1].default_value = 0.5
    nt.links.new(abs_nz.outputs["Value"], wall_mask.inputs[0])

    mask_comb = nt.nodes.new("ShaderNodeMath")
    mask_comb.operation = 'MULTIPLY'
    nt.links.new(lit_thresh.outputs["Value"], mask_comb.inputs[0])
    nt.links.new(wall_mask.outputs["Value"], mask_comb.inputs[1])

    mult_col = nt.nodes.new("ShaderNodeMix")
    mult_col.data_type = 'RGBA'
    mult_col.blend_type = 'MULTIPLY'
    mult_col.inputs["Factor"].default_value = 1.0
    nt.links.new(brick.outputs["Color"], mult_col.inputs["A"])
    nt.links.new(mask_comb.outputs["Value"], mult_col.inputs["B"])

    nt.links.new(mult_col.outputs["Result"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 0.95
    return mat


def setup_world_dusk():
    """Rich deep blue-hour twilight sky (#081324 -> #162945) matching AURELIA RESIDENCES."""
    world = bpy.data.worlds.new("AureliaDusk")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 0.46
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Rotation"].default_value = (0.0, 0.0, 2.6)
    nt.links.new(coord.outputs["Generated"], mapping.inputs["Vector"])

    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(os.path.join(ASSETS, "evening_road_01_puresky_2k.exr"))
    nt.links.new(mapping.outputs["Vector"], env.inputs["Vector"])

    # Deep dusk twilight ramp: subtle muted horizon glow -> deep navy blue hour zenith
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(coord.outputs["Generated"], sep.inputs["Vector"])
    grad = nt.nodes.new("ShaderNodeValToRGB")
    grad.color_ramp.elements[0].position = 0.47
    grad.color_ramp.elements[0].color = (0.14, 0.16, 0.24, 1.0)
    e_mid = grad.color_ramp.elements.new(0.58)
    e_mid.color = (0.045, 0.10, 0.21, 1.0)
    grad.color_ramp.elements[2].position = 0.85
    grad.color_ramp.elements[2].color = (0.015, 0.04, 0.09, 1.0)
    nt.links.new(sep.outputs["Z"], grad.inputs["Fac"])

    mix_sky = nt.nodes.new("ShaderNodeMix")
    mix_sky.data_type = 'RGBA'
    mix_sky.blend_type = 'MULTIPLY'
    mix_sky.inputs["Factor"].default_value = 0.90
    nt.links.new(env.outputs["Color"], mix_sky.inputs["A"])
    nt.links.new(grad.outputs["Color"], mix_sky.inputs["B"])
    nt.links.new(mix_sky.outputs["Result"], bg.inputs["Color"])


def add_box(name, size, loc, mat, bevel=0.025):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    if bevel > 0:
        b = obj.modifiers.new("Bevel", 'BEVEL')
        b.width = bevel
        b.segments = 2
        bpy.ops.object.modifier_apply(modifier="Bevel")
    return obj


def add_fluted_column(name, radius, height, loc, mat, flutes=28):
    bm = bmesh.new()
    segs = flutes * 2
    ring_bot = []
    ring_top = []
    for i in range(segs):
        ang = (i / segs) * math.pi * 2.0
        r = radius if i % 2 == 0 else radius * 0.94
        x = math.cos(ang) * r
        y = math.sin(ang) * r
        ring_bot.append(bm.verts.new((x, y, -height / 2)))
        ring_top.append(bm.verts.new((x, y, height / 2)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((ring_bot[i], ring_bot[ni], ring_top[ni], ring_top[i]))
    bm.faces.new(ring_bot[::-1])
    bm.faces.new(ring_top)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    scene.collection.objects.link(obj)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def import_gltf_asset(model_name, loc, scale=(1, 1, 1), rot_z=0.0):
    mdir = os.path.join(ASSETS, "models", model_name)
    gltf_file = os.path.join(mdir, f"{model_name}_2k.gltf")
    if not os.path.exists(gltf_file):
        return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=gltf_file)
    imported = [o for o in bpy.data.objects if o not in before]
    parent = bpy.data.objects.new(f"Inst_{model_name}", None)
    scene.collection.objects.link(parent)
    parent.location = loc
    parent.scale = scale
    parent.rotation_euler = (0, 0, rot_z)
    for o in imported:
        if o.parent is None:
            o.parent = parent
    return parent


def aim_at(obj, target):
    direction = (Vector(target) - obj.location).normalized()
    obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()


def add_area_light(name, loc, target, energy, color, size_x, size_y):
    ldata = bpy.data.lights.new(name=name, type='AREA')
    ldata.energy = energy
    ldata.color = color
    ldata.shape = 'RECTANGLE'
    ldata.size = size_x
    ldata.size_y = size_y
    lobj = bpy.data.objects.new(name, ldata)
    lobj.location = loc
    scene.collection.objects.link(lobj)
    aim_at(lobj, target)
    return lobj


# ---------------------------------------------------------
# BUILD SCENE
# ---------------------------------------------------------
setup_cycles_optix()
setup_compositor_glare()
setup_world_dusk()

mat_concrete = load_pbr_mat("ArchConcrete", "concrete_wall_008", scale=0.22, rough_mult=0.85, bump_strength=0.45)
mat_marble_floor = load_pbr_mat("LobbyMarbleFloor", "marble_01", scale=0.32, rough_mult=0.14, bump_strength=0.12)
mat_marble_col = load_pbr_mat("TravertineCol", "marble_01", scale=0.42, rough_mult=0.45, bump_strength=0.22)
mat_granite = load_pbr_mat("WetGraniteDark", "granite_tile_02", scale=0.35, rough_mult=0.18, bump_strength=0.25, color_tint=(0.24, 0.26, 0.30, 1.0))
mat_parquet = load_pbr_mat("OakParquet", "herringbone_parquet", scale=0.55, rough_mult=0.40, bump_strength=0.25)

mat_glass = make_arch_glass("CurtainGlass", tint=(0.68, 0.80, 0.92, 1.0), reflection_mix=0.24)
mat_balustrade = make_arch_glass("BalustradeGlass", tint=(0.76, 0.86, 0.96, 1.0), reflection_mix=0.20)
mat_mullion = make_simple_mat("DarkAluminum", (0.04, 0.045, 0.055, 1.0), metallic=0.9, rough=0.28)
mat_brass = make_simple_mat("BrushedBrass", (0.78, 0.62, 0.36, 1.0), metallic=0.92, rough=0.22)
mat_warm_ceiling = make_simple_mat("WarmCoveGlow", (1.0, 0.85, 0.65, 1.0), emit_color=(1.0, 0.76, 0.45, 1.0), emit_strength=3.8)
mat_dim_ceiling = make_simple_mat("DimAcousticCeiling", (0.16, 0.19, 0.24, 1.0), rough=0.85)
mat_warm_wall = make_simple_mat("WarmPlasterInterior", (0.72, 0.66, 0.58, 1.0), rough=0.78)
mat_gold_strip = make_simple_mat("GoldRevealStrip", (1.0, 0.80, 0.48, 1.0), emit_color=(1.0, 0.74, 0.38, 1.0), emit_strength=5.5)
mat_city = make_city_skyscraper_mat()
mat_road_glow = make_simple_mat("RoadLightTrail", (1.0, 0.72, 0.40, 1.0), emit_color=(1.0, 0.68, 0.32, 1.0), emit_strength=3.5)

# 1. GROUND PLAZA & PORTE-COCHERE
add_box("CityGround", (4000, 4000, 0.4), (0, 0, -0.2), mat_granite, bevel=0.0)
add_box("TowerPodium", (26, 24, 0.3), (0, 0, 0.15), mat_marble_col, bevel=0.03)

# Porte-Cochere Canopy (y = -11.2)
add_box("PorteCanopy", (15.5, 6.2, 0.65), (0, -10.8, 4.8), mat_concrete, bevel=0.05)
add_box("PorteCanopyBrass", (15.56, 6.26, 0.10), (0, -10.8, 4.46), mat_brass, bevel=0.01)
add_box("PorteCovePanel", (13.4, 4.4, 0.05), (0, -10.8, 4.44), mat_warm_ceiling, bevel=0.0)
for cx in (-6.8, 6.8):
    add_box(f"CanopyPier_{cx}", (0.85, 0.85, 4.6), (cx, -12.8, 2.3), mat_concrete, bevel=0.03)

add_area_light("CanopyDownlight", (0, -10.8, 4.35), (0, -10.8, 0), 950, (1.0, 0.80, 0.55), 8.0, 3.0)

# Grounded arrival planters (bottom sits flush at z=0.0 on CityGround)
for px in (-4.8, 4.8):
    add_box(f"PlanterBox_{px}", (1.5, 1.5, 0.85), (px, -13.4, 0.425), mat_mullion, bevel=0.03)
    import_gltf_asset("potted_plant_01", (px, -13.4, 0.85), scale=(2.2, 2.2, 2.2))

# 2. DOUBLE-HEIGHT MARBLE LOBBY (z = 0.3 .. 7.8m)
LOBBY_H = 7.5
add_box("LobbyFloor", (17.6, 15.6, 0.12), (0, 0, 0.32), mat_marble_floor, bevel=0.01)
add_box("LobbyCeiling", (18.0, 16.0, 0.45), (0, 0, LOBBY_H + 0.3), mat_concrete, bevel=0.03)

# 6 Fluted Travertine Columns (back columns pushed to y=5.5 so concierge desk at y=3.0 is completely free!)
for cx in (-5.8, 0.0, 5.8):
    for cy in (-6.2, 5.5):
        add_fluted_column(f"FlutedCol_{cx}_{cy}", 0.56, LOBBY_H - 0.1, (cx, cy, LOBBY_H / 2 + 0.3), mat_marble_col, flutes=28)

# Organic Double-Loop Sculptural Ceiling Light
curve_data = bpy.data.curves.new("SculpturalLightCurve", type='CURVE')
curve_data.dimensions = '3D'
curve_data.resolution_u = 28
curve_data.bevel_depth = 0.15
curve_data.bevel_resolution = 4
spline = curve_data.splines.new('BEZIER')
pts = [(-5.0, -3.5, 6.95), (-1.5, -0.4, 6.85), (2.4, -3.4, 6.95), (5.0, 0.4, 6.85), (1.4, 3.0, 6.95), (-3.8, 1.4, 6.90)]
spline.bezier_points.add(len(pts) - 1)
for idx, pt in enumerate(pts):
    bp = spline.bezier_points[idx]
    bp.co = pt
    bp.handle_left_type = 'AUTO'
    bp.handle_right_type = 'AUTO'
spline.use_cyclic_u = True
sculpt_obj = bpy.data.objects.new("LobbySculpturalCeilingLight", curve_data)
scene.collection.objects.link(sculpt_obj)
sculpt_obj.data.materials.append(mat_warm_ceiling)

# Lobby Back Feature Wall (travertine) + Free-Standing Concierge Desk at y = 2.9
add_box("LobbyBackWall", (17.2, 0.4, LOBBY_H), (0, 7.2, LOBBY_H / 2 + 0.3), mat_marble_col, bevel=0.02)
add_box("ConciergeDesk", (4.8, 1.05, 1.08), (0, 2.9, 0.86), mat_marble_col, bevel=0.03)
add_box("ConciergeBrass", (4.86, 1.11, 0.09), (0, 2.9, 0.38), mat_brass, bevel=0.01)

# Real Poly Haven Furniture + Scaled Indoor Architectural Trees (5.8x)
import_gltf_asset("Sofa_01", (-3.6, -1.6, 0.38), scale=(1.25, 1.25, 1.25), rot_z=0.5)
import_gltf_asset("CoffeeTable_01", (-2.6, -3.1, 0.38), scale=(1.15, 1.15, 1.15), rot_z=0.5)
import_gltf_asset("Sofa_01", (3.6, -1.6, 0.38), scale=(1.25, 1.25, 1.25), rot_z=-0.5)
import_gltf_asset("CoffeeTable_01", (2.6, -3.1, 0.38), scale=(1.15, 1.15, 1.15), rot_z=-0.5)
import_gltf_asset("potted_plant_04", (-5.8, 0.6, 0.38), scale=(5.8, 5.8, 5.8))
import_gltf_asset("potted_plant_04", (5.8, 0.6, 0.38), scale=(5.8, 5.8, 5.8))

# Lobby Glass Curtain Walls + Mullions (center doorway open)
add_box("LobbyGlassL", (0.04, 14.4, LOBBY_H - 0.3), (-8.6, 0, LOBBY_H / 2 + 0.3), mat_glass, bevel=0.0)
add_box("LobbyGlassR", (0.04, 14.4, LOBBY_H - 0.3), (8.6, 0, LOBBY_H / 2 + 0.3), mat_glass, bevel=0.0)
add_box("LobbyGlassFL", (5.5, 0.04, LOBBY_H - 0.3), (-5.8, -7.2, LOBBY_H / 2 + 0.3), mat_glass, bevel=0.0)
add_box("LobbyGlassFR", (5.5, 0.04, LOBBY_H - 0.3), (5.8, -7.2, LOBBY_H / 2 + 0.3), mat_glass, bevel=0.0)
for mx in (-8.6, -5.8, -3.1, 3.1, 5.8, 8.6):
    add_box(f"LobbyMullion_{mx}", (0.14, 0.18, LOBBY_H), (mx, -7.2, LOBBY_H / 2 + 0.3), mat_mullion, bevel=0.01)

add_area_light("LobbyKeyArea", (0, -0.8, 6.6), (0, 2.2, 0.5), 2400, (1.0, 0.84, 0.62), 8.0, 8.0)
add_area_light("ConciergeWash", (0, 5.8, 6.2), (0, 7.2, 2.2), 1100, (1.0, 0.78, 0.52), 6.0, 1.5)

# 3. SKYSCRAPER TOWER WITH STEPPED SETBACK CROWN (26 Stories: z = 7.8m .. 91.0m)
NUM_FLOORS = 26
FLOOR_H = 3.2
BASE_Z = 7.8
W = 16.4
D = 14.4
MAIN_TOP_Z = BASE_Z + 22 * FLOOR_H  # main body up to floor 22

add_box("TowerCore", (8.2, 7.2, NUM_FLOORS * FLOOR_H), (0, 0, BASE_Z + (NUM_FLOORS * FLOOR_H) / 2), mat_concrete, bevel=0.0)

# 4 Corner Structural Piers stopping cleanly at MAIN_TOP_Z (no poles sticking out!)
for px in (-W / 2 - 0.3, W / 2 + 0.3):
    for py in (-D / 2 - 0.3, D / 2 + 0.3):
        add_box(f"CornerPier_{px}_{py}", (1.05, 1.05, MAIN_TOP_Z - BASE_Z), (px, py, (BASE_Z + MAIN_TOP_Z) / 2), mat_concrete, bevel=0.04)
        sx = px + (-0.54 if px < 0 else 0.54)
        add_box(f"GoldChannel_{px}_{py}", (0.05, 0.10, MAIN_TOP_Z - BASE_Z), (sx, py, (BASE_Z + MAIN_TOP_Z) / 2), mat_gold_strip, bevel=0.0)

random.seed(101)
RES_FLOOR = 17

for f in range(NUM_FLOORS):
    fz = BASE_Z + f * FLOOR_H
    # Upper 4 stories step inward for sleek architectural penthouse silhouette!
    scale_f = 1.0 if f < 22 else 0.80
    fw = W * scale_f
    fd = D * scale_f

    add_box(f"FloorSlab_{f}", (fw + 1.8, fd + 1.8, 0.28), (0, 0, fz), mat_concrete, bevel=0.03)
    add_box(f"BalGlassF_{f}", (fw + 1.65, 0.04, 1.0), (0, -(fd + 1.65) / 2, fz + 0.62), mat_balustrade, bevel=0.0)
    add_box(f"BalGlassL_{f}", (0.04, fd + 1.65, 1.0), (-(fw + 1.65) / 2, 0, fz + 0.62), mat_balustrade, bevel=0.0)
    add_box(f"BalGlassR_{f}", (0.04, fd + 1.65, 1.0), ((fw + 1.65) / 2, 0, fz + 0.62), mat_balustrade, bevel=0.0)
    add_box(f"BalRailF_{f}", (fw + 1.72, 0.08, 0.06), (0, -(fd + 1.65) / 2, fz + 1.14), mat_mullion, bevel=0.01)

    add_box(f"CurtainGlass_{f}", (fw, fd, FLOOR_H - 0.30), (0, 0, fz + FLOOR_H / 2), mat_glass, bevel=0.0)

    for mx in (-fw * 0.33, -fw * 0.16, 0.0, fw * 0.16, fw * 0.33):
        add_box(f"MullF_{f}_{mx:.1f}", (0.10, 0.14, FLOOR_H - 0.28), (mx, -fd / 2, fz + FLOOR_H / 2), mat_mullion, bevel=0.0)
    for my in (-fd * 0.33, 0.0, fd * 0.33):
        add_box(f"MullL_{f}_{my:.1f}", (0.14, 0.10, FLOOR_H - 0.28), (-fw / 2, my, fz + FLOOR_H / 2), mat_mullion, bevel=0.0)
        add_box(f"MullR_{f}_{my:.1f}", (0.14, 0.10, FLOOR_H - 0.28), (fw / 2, my, fz + FLOOR_H / 2), mat_mullion, bevel=0.0)

    # Rhythm of warm lit vs dark dusk apartments
    if f != RES_FLOOR:
        is_lit = random.random() > 0.45
        c_mat = mat_warm_ceiling if is_lit else mat_dim_ceiling
        add_box(f"IntCeiling_{f}", (fw - 2.0, fd - 2.0, 0.08), (0, 0, fz + FLOOR_H - 0.38), c_mat, bevel=0.0)
        if is_lit:
            add_box(f"IntWall_{f}", (fw - 4.0, 0.25, FLOOR_H - 0.6), (random.uniform(-1.5, 1.5), -1.8, fz + FLOOR_H / 2), mat_warm_wall, bevel=0.0)

# Setback terrace plants on Floor 22
for px in (-6.2, 6.2):
    import_gltf_asset("potted_plant_01", (px, -6.2, MAIN_TOP_Z + 0.18), scale=(2.5, 2.5, 2.5))

# 4. FURNISHED CORNER RESIDENCE ("LEVEL 32" at f = 17, z = 62.2m)
RZ = BASE_Z + RES_FLOOR * FLOOR_H
add_box("ResParquetFloor", (W - 0.2, D - 0.2, 0.10), (0, 0, RZ + 0.18), mat_parquet, bevel=0.0)
add_box("ResAccentWall", (7.2, 0.24, FLOOR_H - 0.4), (-1.2, -1.6, RZ + FLOOR_H / 2), mat_warm_wall, bevel=0.02)
import_gltf_asset("Sofa_01", (-3.8, -4.4, RZ + 0.24), scale=(1.15, 1.15, 1.15), rot_z=0.35)
import_gltf_asset("CoffeeTable_01", (-2.9, -5.6, RZ + 0.24), scale=(1.05, 1.05, 1.05), rot_z=0.35)
import_gltf_asset("dining_table", (3.6, -4.4, RZ + 0.24), scale=(1.05, 1.05, 1.05), rot_z=0.0)
import_gltf_asset("dining_chair_02", (2.7, -4.4, RZ + 0.24), scale=(1.05, 1.05, 1.05), rot_z=1.57)
import_gltf_asset("dining_chair_02", (4.5, -4.4, RZ + 0.24), scale=(1.05, 1.05, 1.05), rot_z=-1.57)
import_gltf_asset("potted_plant_01", (-6.2, -5.4, RZ + 0.24), scale=(1.6, 1.6, 1.6))
add_area_light("ResSuiteLight", (-1.5, -4.2, RZ + FLOOR_H - 0.4), (-1.5, -4.2, RZ), 1300, (1.0, 0.80, 0.55), 7.0, 4.0)

# 5. ROOFTOP SKY PENTHOUSE & TERRACE ("LEVEL 48" at TOP_Z = 91.0m)
TOP_Z = BASE_Z + NUM_FLOORS * FLOOR_H
add_box("RoofDeck", (W * 0.80 + 1.8, D * 0.80 + 1.8, 0.35), (0, 0, TOP_Z), mat_concrete, bevel=0.03)
add_box("PenthouseGlass", (10.4, 8.8, 4.8), (0, 0.4, TOP_Z + 2.5), mat_glass, bevel=0.0)
add_box("PenthouseWarmCeil", (9.2, 7.6, 0.1), (0, 0.4, TOP_Z + 4.6), mat_warm_ceiling, bevel=0.0)
add_box("PenthouseCrown", (11.6, 10.0, 0.55), (0, 0.4, TOP_Z + 5.15), mat_concrete, bevel=0.04)
add_box("PenthouseGoldTrim", (11.68, 10.08, 0.10), (0, 0.4, TOP_Z + 4.86), mat_gold_strip, bevel=0.0)
import_gltf_asset("potted_plant_01", (-5.0, -4.8, TOP_Z + 0.2), scale=(2.6, 2.6, 2.6))
import_gltf_asset("potted_plant_01", (5.0, -4.8, TOP_Z + 0.2), scale=(2.6, 2.6, 2.6))
add_area_light("PenthouseLight", (0, 0.4, TOP_Z + 4.4), (0, 0.4, TOP_Z), 1800, (1.0, 0.82, 0.56), 8.0, 6.0)

# 6. DENSE METROPOLITAN SKYLINE (320 varied towers extending 650m to horizon; low horizon on left)
random.seed(2026)
for i in range(320):
    angle = (i / 320.0) * math.pi * 2.0 + random.uniform(-0.08, 0.08)
    dist = random.uniform(54.0, 620.0)
    bx = math.cos(angle) * dist
    by = math.sin(angle) * dist
    if by < -14.0 and bx < 28.0:
        continue
    bw = random.uniform(10.0, 26.0)
    bd = random.uniform(10.0, 26.0)
    max_h = 30.0 if bx < -25.0 else 72.0
    bh = random.uniform(12.0, max_h)
    add_box(f"SkyTower_{i}", (bw, bd, bh), (bx, by, bh / 2), mat_city, bevel=0.04)

# Subtle cool dusk fill aimed ONLY at AURELIA tower
add_area_light("AureliaFacadeFill", (-28, -42, 48), (0, 0, 44), 5200, (0.58, 0.76, 1.0), 18.0, 26.0)

# ---------------------------------------------------------
# CAMERA & RENDER 5 CYCLES OPTIX QA SHOTS
# ---------------------------------------------------------
cam_data = bpy.data.cameras.new("AureliaCam")
cam_data.lens = 26.0
cam_data.clip_end = 2500.0
cam_obj = bpy.data.objects.new("AureliaCam", cam_data)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 92

bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT)
print("Saved blend:", BLEND_OUT)

test_shots = [
    ("qa_01_hero.jpg", (-44, -104, 18), (-15, 0, 48), 26.0),
    ("qa_02_arrival.jpg", (-8, -25, 3.0), (0, -6, 3.2), 26.0),
    ("qa_03_lobby.jpg", (-2.2, -5.8, 2.5), (0.5, 3.2, 3.0), 21.0),
    ("qa_04_level32.jpg", (-18, -24, 64.5), (-1, -3.5, 63.5), 26.0),
    ("qa_05_sky48.jpg", (-42, -78, 108), (-16, 0, 68), 25.0),
]

for fname, cpos, clook, lens in test_shots:
    cam_obj.location = cpos
    cam_data.lens = lens
    aim_at(cam_obj, clook)
    scene.render.filepath = os.path.join(OUT_DIR, fname)
    bpy.ops.render.render(write_still=True)
    print("Rendered:", fname)
