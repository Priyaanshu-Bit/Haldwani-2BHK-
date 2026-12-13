import bpy
import os

ROOT = os.path.abspath(".")
BLEND_IN = os.path.join(ROOT, "assets", "aurelia_scene.blend")
OUT_FRAMES = os.path.join(ROOT, "public", "frames")
os.makedirs(OUT_FRAMES, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=BLEND_IN)
scene = bpy.context.scene

# Ensure GPU OPTIX + fast high-quality settings for 100-frame sequence
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.refresh_devices()
for d in prefs.devices:
    d.use = (d.type == 'OPTIX')
scene.cycles.device = 'GPU'
scene.cycles.samples = 48
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.025
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPTIX'

scene.render.resolution_x = 1440
scene.render.resolution_y = 810
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'JPEG'
scene.render.image_settings.quality = 90

cam_obj = bpy.data.objects["AureliaCam"]
cam_data = cam_obj.data

# Create empty Track-To target for silky-smooth gaze interpolation
target_empty = bpy.data.objects.new("CamTarget", None)
scene.collection.objects.link(target_empty)

# Remove existing rotation and use Track To constraint
cam_obj.rotation_euler = (0, 0, 0)
track = cam_obj.constraints.new(type='TRACK_TO')
track.target = target_empty
track.track_axis = 'TRACK_NEGATIVE_Z'
track.up_axis = 'UP_Y'

# Keyframes: (frame, cam_loc, target_loc, lens_mm)
keyframes = [
    (1,   (-44.0, -104.0, 18.0), (-15.0,  0.0, 48.0), 26.0), # 0.00 Hero Exterior
    (22,  ( -8.0,  -25.0,  3.0), ( -1.0, -6.0,  3.2), 26.0), # 0.21 Porte-Cochere Arrival
    (34,  ( -2.6,  -11.5,  2.7), ( -0.5,  2.5,  3.0), 23.0), # 0.33 Gliding into Lobby aisle
    (46,  ( -2.2,   -5.6,  2.5), (  0.5,  3.2,  3.0), 21.0), # 0.45 Inside Double-Height Lobby
    (56,  ( -3.0,  -17.0,  2.9), (  0.0,  0.0, 14.0), 25.0), # 0.55 Exiting cleanly under canopy
    (74,  (-18.0,  -24.0, 64.5), ( -1.0, -3.5, 63.5), 26.0), # 0.74 Level 32 Corner Suite
    (88,  (-29.0,  -48.0, 90.0), ( -8.0,  0.0, 74.0), 25.0), # 0.88 Ascending past terraces
    (100, (-42.0,  -78.0,108.0), (-16.0,  0.0, 68.0), 25.0), # 1.00 Sky Level 48 Skyline
]

scene.frame_start = 1
scene.frame_end = 100

for frame, cpos, tpos, lens in keyframes:
    scene.frame_set(frame)
    cam_obj.location = cpos
    cam_obj.keyframe_insert(data_path="location", frame=frame)
    target_empty.location = tpos
    target_empty.keyframe_insert(data_path="location", frame=frame)
    cam_data.lens = lens
    cam_data.keyframe_insert(data_path="lens", frame=frame)

# Smooth Bezier easing on all F-curves
for obj in (cam_obj, target_empty, cam_data):
    if obj.animation_data and obj.animation_data.action:
        action = obj.animation_data.action
        fcurves = getattr(action, "fcurves", None)
        if fcurves is None and hasattr(action, "layers"):
            for layer in action.layers:
                for strip in layer.strips:
                    for bag in strip.channelbags:
                        for fc in bag.fcurves:
                            for kp in fc.keyframe_points:
                                kp.interpolation = 'BEZIER'
                                kp.handle_left_type = 'AUTO_CLAMPED'
                                kp.handle_right_type = 'AUTO_CLAMPED'
        elif fcurves is not None:
            for fc in fcurves:
                for kp in fc.keyframe_points:
                    kp.interpolation = 'BEZIER'
                    kp.handle_left_type = 'AUTO_CLAMPED'
                    kp.handle_right_type = 'AUTO_CLAMPED'

scene.render.filepath = os.path.join(OUT_FRAMES, "frame_")
bpy.ops.render.render(animation=True)
print("SEQUENCE COMPLETE: 100 frames rendered to", OUT_FRAMES)
