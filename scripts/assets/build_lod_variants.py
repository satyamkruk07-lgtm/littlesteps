"""
Headless Blender 5.1 script generating genuinely simplified Medium and Low geometry
LOD raw GLBs from the high-detail Phase 1A raw GLB exports while preserving all
architectural silhouettes, glazing, animated swing pivots, and named light fixtures.

Usage:
    blender --background --factory-startup --python scripts/assets/build_lod_variants.py -- \
        --raw-dir "<cache>/raw_glb"
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
import bpy

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from blender_utils import clear_scene, export_glb  # noqa: E402


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw-dir", required=True)
    return parser.parse_args(argv)


def count_scene_tris() -> int:
    total = 0
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            total += sum(len(p.vertices) - 2 for p in obj.data.polygons)
    return total


def decimate_object(obj: bpy.types.Object, ratio: float) -> None:
    if obj.type != "MESH" or ratio >= 0.99:
        return
    tri_count = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tri_count < 24:
        return
    mod = obj.modifiers.new(name="LOD_Decimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.05, ratio)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier="LOD_Decimate")
    obj.select_set(False)


def build_campus_lod(raw_path: Path, out_path: Path, tier: str) -> None:
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(raw_path))
    before_tris = count_scene_tris()

    to_remove: list[bpy.types.Object] = []
    for obj in list(bpy.data.objects):
        if obj.type != "MESH":
            continue
        name = obj.name
        if tier == "medium":
            if name == "Campus_Meadow_Ground":
                decimate_object(obj, 0.35)
            elif name.startswith("Pendant_Globe_"):
                decimate_object(obj, 0.45)
            elif name.startswith("Canopy_SupportCol_"):
                decimate_object(obj, 0.5)
        elif tier == "low":
            if name == "Campus_Meadow_Ground":
                decimate_object(obj, 0.16)
            elif (
                name.startswith("Pendant_Globe_")
                or name.startswith("Canopy_SupportCol_")
                or name.startswith("Interior_TableLeg")
            ):
                decimate_object(obj, 0.3)
            elif name.startswith("Interior_OakPartition_"):
                idx = int(name.rsplit("_", 1)[-1])
                if idx % 2 == 1:
                    to_remove.append(obj)
            elif name.startswith("Canopy_FrontSoffit_Slat_"):
                idx = int(name.rsplit("_", 1)[-1])
                if idx % 2 == 1:
                    to_remove.append(obj)
            elif name.startswith("Path_Bollard_Cap_"):
                to_remove.append(obj)

    for obj in to_remove:
        bpy.data.objects.remove(obj, do_unlink=True)

    after_tris = count_scene_tris()
    print(f"[LOD] campus-{tier}: {before_tris:,} -> {after_tris:,} tris")
    export_glb(str(out_path))


def build_playground_lod(raw_path: Path, out_path: Path, tier: str) -> None:
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(raw_path))
    before_tris = count_scene_tris()

    for obj in list(bpy.data.objects):
        if obj.type != "MESH":
            continue
        name = obj.name
        if tier == "medium":
            if name == "Playground_Grass_Berm":
                decimate_object(obj, 0.45)
            elif name == "Embankment_Steel_Slide":
                decimate_object(obj, 0.55)
            elif (
                name.startswith("Tower")
                and ("_Post_" in name or "_SteelFoot_" in name)
            ) or name.startswith("Swing_FrameLeg") or name.startswith("Agility_"):
                decimate_object(obj, 0.55)
        elif tier == "low":
            if name == "Playground_Grass_Berm":
                decimate_object(obj, 0.22)
            elif name == "Embankment_Steel_Slide":
                decimate_object(obj, 0.36)
            elif (
                name.startswith("Tower")
                and ("_Post_" in name or "_SteelFoot_" in name)
            ) or name.startswith("Swing_FrameLeg") or name.startswith("Agility_") or name == "Swing_SteelCrossbar":
                decimate_object(obj, 0.35)

    after_tris = count_scene_tris()
    print(f"[LOD] playground-{tier}: {before_tris:,} -> {after_tris:,} tris")
    export_glb(str(out_path))


def build_vegetation_low(raw_path: Path, out_path: Path) -> None:
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=str(raw_path))
    before_tris = count_scene_tris()

    for obj in list(bpy.data.objects):
        if obj.type != "MESH":
            continue
        if obj.name in ("Tree_Jacaranda", "Tree_SmallCanopy"):
            decimate_object(obj, 0.42)
        else:
            decimate_object(obj, 0.48)

    after_tris = count_scene_tris()
    print(f"[LOD] vegetation-low: {before_tris:,} -> {after_tris:,} tris")
    export_glb(str(out_path))


def main() -> None:
    args = parse_args()
    raw_dir = Path(args.raw_dir)

    campus_raw = raw_dir / "daycare-campus-raw.glb"
    playground_raw = raw_dir / "timber-playground-raw.glb"
    veg_raw = raw_dir / "campus-vegetation-raw.glb"

    build_campus_lod(campus_raw, raw_dir / "daycare-campus-medium-raw.glb", "medium")
    build_campus_lod(campus_raw, raw_dir / "daycare-campus-low-raw.glb", "low")
    build_playground_lod(playground_raw, raw_dir / "timber-playground-medium-raw.glb", "medium")
    build_playground_lod(playground_raw, raw_dir / "timber-playground-low-raw.glb", "low")
    build_vegetation_low(veg_raw, raw_dir / "campus-vegetation-low-raw.glb")


if __name__ == "__main__":
    main()
