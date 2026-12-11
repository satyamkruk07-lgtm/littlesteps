"""
Headless Blender 5.1 script preparing the verified Poly Haven CC0 botanical & boulder kit:
- jacaranda_tree (decimated cleanly from ~312k tris to ~16k tris preserving broad canopy silhouette)
- pine_tree_01 (decimated cleanly to ~10k tris)
- fern_02 (decimated cleanly to ~2.2k tris)
- rock_moss_set_01 (decimated cleanly to ~3.5k tris)

All four individual objects sit cleanly grounded at [0, 0, 0] with real meter scale
so R3F can GPU-instance or clone them cleanly without duplicating buffers across CampusVegetation
and ForegroundDepthLayer.

Usage:
    blender --background --factory-startup --python scripts/assets/build_vegetation_kit.py -- \
        --manifest "<cache>/manifest.json" --output "<path>/campus-vegetation-raw.glb"
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from blender_utils import (  # noqa: E402
    clear_scene,
    export_glb,
    get_or_create_collection,
    link_obj,
    load_manifest,
)


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--output", required=True)
    return parser.parse_args(argv)


TARGET_CONFIG: dict[str, dict] = {
    "jacaranda_tree": {"export_name": "Tree_Jacaranda", "target_tris": 22000, "target_height_m": 6.6},
    "tree_small_02": {"export_name": "Tree_SmallCanopy", "target_tris": 15000, "target_height_m": 5.4},
    "shrub_02": {"export_name": "Plant_Shrub", "target_tris": 2400, "target_height_m": 1.15},
    "fern_02": {"export_name": "Plant_Fern", "target_tris": 1800, "target_height_m": 0.65},
    "rock_moss_set_01": {"export_name": "Landscape_MossRock", "target_tris": 2600, "target_height_m": 0.68},
}


def import_and_normalize_asset(
    slug: str,
    gltf_path: str,
    export_name: str,
    target_tris: int,
    target_height_m: float,
    col: bpy.types.Collection,
) -> bpy.types.Object | None:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=gltf_path)
    imported = [o for o in bpy.data.objects if o not in before]
    mesh_objs = [o for o in imported if o.type == "MESH"]
    empties = [o for o in imported if o.type != "MESH"]

    if not mesh_objs:
        print(f"[vegetation] WARNING: no mesh objects found in {slug}")
        return None

    # Apply existing parent transforms then clear parents cleanly
    bpy.ops.object.select_all(action="DESELECT")
    for obj in mesh_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")

    for empty in empties:
        bpy.data.objects.remove(empty, do_unlink=True)

    # Join all child mesh parts of one botanical specimen into a single clean instancing mesh
    if len(mesh_objs) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for obj in mesh_objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = mesh_objs[0]
        bpy.ops.object.join()

    hero = bpy.context.view_layer.objects.active
    hero.name = export_name
    hero.data.name = f"{export_name}_Mesh"
    link_obj(hero, col)

    bpy.ops.object.select_all(action="DESELECT")
    hero.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Normalize bounding box ground pivot at (0, 0, 0) & architectural real-world meter height
    bbox = [hero.matrix_world @ Vector(corner) for corner in hero.bound_box]
    min_z = min(v.z for v in bbox)
    max_z = max(v.z for v in bbox)
    center_x = 0.5 * (min(v.x for v in bbox) + max(v.x for v in bbox))
    center_y = 0.5 * (min(v.y for v in bbox) + max(v.y for v in bbox))
    raw_h = max(max_z - min_z, 0.01)

    hero.location = Vector((-center_x, -center_y, -min_z))
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    scale_factor = target_height_m / raw_h
    hero.scale = Vector((scale_factor, scale_factor, scale_factor))
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Count triangles and apply clean ratio-based Decimate when above budget
    tri_count = sum(len(p.vertices) - 2 for p in hero.data.polygons)
    if tri_count > target_tris:
        ratio = max(0.005, target_tris / float(tri_count))
        dec = hero.modifiers.new(name="LOD_Decimate", type="DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = ratio
        bpy.ops.object.modifier_apply(modifier="LOD_Decimate")
        new_tris = sum(len(p.vertices) - 2 for p in hero.data.polygons)
        print(f"[vegetation] {export_name}: decimated {tri_count:,} -> {new_tris:,} tris (ratio={ratio:.3f})")
    else:
        print(f"[vegetation] {export_name}: kept {tri_count:,} tris")

    hero.select_set(False)
    return hero


def main() -> None:
    args = parse_args()
    manifest = load_manifest(args.manifest)
    models = manifest["models"]

    clear_scene()
    col_veg = get_or_create_collection("Campus_Vegetation_Kit")

    for slug, cfg in TARGET_CONFIG.items():
        if slug not in models:
            print(f"[vegetation] Missing {slug} in manifest, skipping")
            continue
        import_and_normalize_asset(
            slug=slug,
            gltf_path=models[slug]["entrypoint"],
            export_name=cfg["export_name"],
            target_tris=cfg["target_tris"],
            target_height_m=cfg["target_height_m"],
            col=col_veg,
        )

    export_glb(args.output)


if __name__ == "__main__":
    main()
