"""
Headless Blender 5.1 architectural render of the actual Little Steps daycare campus,
playground, and botanical trees from Waypoint 01 for the Phase 3B HeroVisualFallback.

Usage:
    blender --background --factory-startup --python scripts/assets/render_fallback_image.py -- \
        --raw-dir "<cache>/raw_glb" --output "<path>/campus-fallback.png"
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path
import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from blender_utils import clear_scene  # noqa: E402


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw-dir", required=True)
    parser.add_argument("--output", required=True)
    return parser.parse_args(argv)


def look_at(obj: bpy.types.Object, target: tuple[float, float, float]) -> None:
    direction = Vector(target) - obj.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    obj.rotation_euler = rot_quat.to_euler()


def setup_world() -> None:
    world = bpy.data.worlds.new("CampusFallbackWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.05

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.985, 0.94, 0.885, 1.0)
    ramp.color_ramp.elements[1].position = 0.45
    ramp.color_ramp.elements[1].color = (0.76, 0.86, 0.955, 1.0)

    nt.links.new(tex_coord.outputs["Normal"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def main() -> None:
    args = parse_args()
    raw_dir = Path(args.raw_dir)
    out_png = Path(args.output).resolve()
    out_png.parent.mkdir(parents=True, exist_ok=True)

    clear_scene()
    setup_world()

    # 1. Import actual raw hero assets (high architectural fidelity)
    bpy.ops.import_scene.gltf(filepath=str(raw_dir / "daycare-campus-raw.glb"))
    bpy.ops.import_scene.gltf(filepath=str(raw_dir / "daycare-interior-raw.glb"))
    bpy.ops.import_scene.gltf(filepath=str(raw_dir / "timber-playground-raw.glb"))
    bpy.ops.import_scene.gltf(filepath=str(raw_dir / "campus-vegetation-raw.glb"))

    # Remove leaf blend alpha flicker in Cycles/EEVEE by using clean hashed/dithered alpha or opaque cutout
    for mat in bpy.data.materials:
        if mat.name.endswith("leaves") and mat.use_nodes:
            mat.blend_method = "CLIP" if hasattr(mat, "blend_method") else "HASHED"
            if hasattr(mat, "alpha_threshold"):
                mat.alpha_threshold = 0.42

    # Position the 5 botanical prototypes at key Waypoint 01 courtyard coordinates
    # Remember Blender Z-up coordinates correspond to (glTF_X, -glTF_Z, glTF_Y)
    veg_placements = {
        "Tree_Jacaranda": [(-11.5, 15.6, 0.02, 0.4, 1.08), (15.4, 13.4, 0.04, 2.1, 1.02), (-15.8, -2.6, 0.14, 1.15, 0.96)],
        "Tree_SmallCanopy": [(3.2, 16.8, 0.12, 0.85, 1.05), (17.2, 3.6, 0.02, 3.0, 0.98)],
        "Plant_Shrub": [(-5.6, -9.0, -0.02, 0.5, 1.05), (4.6, -6.8, -0.02, 1.4, 0.95), (8.4, -6.9, -0.02, 3.8, 1.02)],
        "Plant_Fern": [(-2.4, -4.9, 0.0, 0.6, 1.15), (2.7, -4.4, 0.0, 1.9, 1.05), (7.4, -0.45, 0.0, 1.3, 1.1)],
        "Landscape_MossRock": [(-11.8, -5.2, 0.02, 0.7, 1.25), (-6.4, -8.2, 0.0, 2.4, 0.95)],
    }

    for proto_name, locs in veg_placements.items():
        proto = bpy.data.objects.get(proto_name)
        if not proto:
            continue
        for idx, (vx, vy, vz, rot_z, scl) in enumerate(locs):
            target = proto if idx == 0 else proto.copy()
            if idx > 0:
                bpy.context.collection.objects.link(target)
            target.location = Vector((vx, vy, vz))
            target.rotation_euler = (0.0, 0.0, rot_z)
            target.scale = Vector((scl, scl, scl))

    # 2. Natural daylight key sun + gentle sky fill
    sun_data = bpy.data.lights.new(name="FallbackKeySun", type="SUN")
    sun_data.energy = 4.4
    sun_data.color = (1.0, 0.95, 0.88)
    sun_data.angle = math.radians(2.0)
    sun_obj = bpy.data.objects.new(name="FallbackKeySun", object_data=sun_data)
    sun_obj.location = Vector((-14.0, -16.0, 18.0))
    look_at(sun_obj, (0.0, 2.0, 1.5))
    bpy.context.collection.objects.link(sun_obj)

    fill_data = bpy.data.lights.new(name="FallbackCoolFill", type="SUN")
    fill_data.energy = 0.55
    fill_data.color = (0.83, 0.9, 0.98)
    fill_obj = bpy.data.objects.new(name="FallbackCoolFill", object_data=fill_data)
    fill_obj.location = Vector((14.0, 12.0, 10.0))
    look_at(fill_obj, (0.0, 0.0, 1.5))
    bpy.context.collection.objects.link(fill_obj)

    # 3. Architectural Waypoint 01 Camera (glTF [-13.0, 5.6, 19.6] -> target [-3.2, 2.1, -2.2])
    cam_data = bpy.data.cameras.new(name="CampusFallbackCam")
    cam_data.lens_unit = "FOV"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.angle = math.radians(38.0)
    cam_data.clip_start = 0.2
    cam_data.clip_end = 250.0
    cam_obj = bpy.data.objects.new(name="CampusFallbackCam", object_data=cam_data)
    cam_obj.location = Vector((-13.0, -19.6, 5.6))
    look_at(cam_obj, (-3.2, 2.2, 2.1))
    bpy.context.collection.objects.link(cam_obj)
    bpy.context.scene.camera = cam_obj

    scene = bpy.context.scene
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(out_png)
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"

    rendered = False
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        try:
            scene.render.engine = engine
            if engine == "CYCLES":
                scene.cycles.samples = 48
                scene.cycles.use_denoising = True
            elif hasattr(scene, "eevee"):
                scene.eevee.taa_render_samples = 32
            bpy.ops.render.render(write_still=True)
            rendered = True
            print(f"[fallback_render] Rendered cleanly with {engine} -> {out_png}")
            break
        except Exception as err:
            print(f"[fallback_render] Engine {engine} unavailable: {err}")

    if not rendered:
        raise RuntimeError("No Blender render engine succeeded")


if __name__ == "__main__":
    main()
