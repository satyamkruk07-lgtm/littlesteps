"""
Headless Blender 5.1 script authoring the complete contemporary 6-zone interior
architecture & furnishings for the Little Steps daycare pavilion:
  1. Welcoming Reception & Cubby Locker Entry
  2. Reading & Storytelling Corner (Plush rug, sofa, ottoman, bookcases, sconces)
  3. Bright Preschool Classroom (Child-scaled round tables, chairs, shelving, plants)
  4. Children's Activity & Art Studio (A-frame easels, prep desk, kinetic play mobile)
  5. Indoor Play Area (Balance beam, Pikler-style arch, wooden blocks, woven rug)
  6. Quiet & Resting Nook (Low slatted oak resting cots, folded quilts, warm sconces)

Aligned millimeter-for-millimeter with `daycare-campus-*.glb` floorplate:
  X: [-5.85 .. +10.85], Y_blender: [+4.4 .. +11.9], floor_top Z_blender: 0.39m

Usage:
    blender --background --factory-startup --python scripts/assets/build_daycare_interior.py -- \
        --manifest "<cache>/manifest.json" --interior-manifest "<cache>/interior_manifest.json" \
        --output "<cache>/raw_glb/daycare-interior-raw.glb"
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from blender_utils import (  # noqa: E402
    build_emissive_material,
    build_pbr_material,
    clear_scene,
    export_glb,
    finalize_mesh,
    get_or_create_collection,
    link_obj,
    load_manifest,
    make_box,
    make_cylinder,
)

FLOOR_Z = 0.39


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--interior-manifest", required=True)
    parser.add_argument("--output", required=True)
    return parser.parse_args(argv)


def import_gltf_prototype(
    gltf_path: str,
    name: str,
    col: bpy.types.Collection,
    target_height: float | None = None,
) -> bpy.types.Object:
    """
    Import a verified Poly Haven glTF prop, flatten hierarchy into one named mesh,
    normalize origin to bottom-center (0, 0, minZ), and optionally scale uniformly to height.
    """
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(gltf_path))
    added = [o for o in bpy.data.objects if o not in before]

    meshes = [o for o in added if o.type == "MESH"]
    empties = [o for o in added if o.type != "MESH"]

    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        if m.data and m.data.users > 1:
            m.data = m.data.copy()
        link_obj(m, col)
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    if len(meshes) > 1:
        bpy.ops.object.join()

    obj = bpy.context.view_layer.objects.active
    obj.name = name

    for e in empties:
        if e.name in bpy.data.objects:
            bpy.data.objects.remove(e, do_unlink=True)

    # Center XY and align bottom Z = 0 inside mesh coordinates
    coords = [obj.matrix_world @ v.co for v in obj.data.vertices]
    min_x = min(c.x for c in coords)
    max_x = max(c.x for c in coords)
    min_y = min(c.y for c in coords)
    max_y = max(c.y for c in coords)
    min_z = min(c.z for c in coords)
    max_z = max(c.z for c in coords)

    cx = 0.5 * (min_x + max_x)
    cy = 0.5 * (min_y + max_y)
    cur_h = max(0.01, max_z - min_z)
    scl = (target_height / cur_h) if target_height is not None else 1.0

    shift = Vector((-cx, -cy, -min_z))
    for v in obj.data.vertices:
        v.co = (v.co + shift) * scl
    obj.location = Vector((0.0, 0.0, 0.0))
    obj.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    obj.scale = Vector((1.0, 1.0, 1.0))

    if isinstance(obj.data, bpy.types.Mesh):
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))

    bpy.ops.object.select_all(action="DESELECT")
    return obj


def place_prop(
    proto: bpy.types.Object,
    instance_name: str,
    loc_xy: tuple[float, float],
    rot_z_deg: float = 0.0,
    z_base: float = FLOOR_Z,
    scale_mul: float = 1.0,
    col: bpy.types.Collection | None = None,
    reuse_proto: bool = False,
) -> bpy.types.Object:
    if reuse_proto:
        obj = proto
    else:
        obj = proto.copy()
        obj.data = proto.data
        target_col = col or proto.users_collection[0]
        target_col.objects.link(obj)
    obj.name = instance_name
    obj.location = Vector((loc_xy[0], loc_xy[1], z_base))
    obj.rotation_euler = Euler((0.0, 0.0, math.radians(rot_z_deg)), "XYZ")
    obj.scale = Vector((scale_mul, scale_mul, scale_mul))
    return obj


def build_oval_rug(
    name: str,
    rx: float,
    ry: float,
    thickness: float,
    center: tuple[float, float, float],
    material: bpy.types.Material,
    col: bpy.types.Collection,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=36,
        radius1=1.0,
        radius2=0.985,
        depth=thickness,
    )
    bmesh.ops.scale(bm, vec=Vector((rx, ry, 1.0)), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(center)
    obj.data.materials.append(material)
    link_obj(obj, col)
    finalize_mesh(obj, uv_scale=1.6, bevel_width=0.008)
    return obj


def build_easel(
    prefix: str,
    loc: tuple[float, float],
    rot_z_deg: float,
    mat_oak: bpy.types.Material,
    mat_paper: bpy.types.Material,
    mat_tray: bpy.types.Material,
    col: bpy.types.Collection,
) -> None:
    root = bpy.data.objects.new(f"{prefix}_Group", None)
    root.location = Vector((loc[0], loc[1], FLOOR_Z))
    root.rotation_euler = Euler((0.0, 0.0, math.radians(rot_z_deg)), "XYZ")
    link_obj(root, col)

    parts = [
        (f"{prefix}_LegFL", (0.04, 0.04, 1.08), (-0.28, -0.14, 0.52), (0.14, 0.0, 0.0), mat_oak),
        (f"{prefix}_LegFR", (0.04, 0.04, 1.08), (0.28, -0.14, 0.52), (0.14, 0.0, 0.0), mat_oak),
        (f"{prefix}_LegBack", (0.04, 0.04, 1.04), (0.0, 0.24, 0.50), (-0.24, 0.0, 0.0), mat_oak),
        (f"{prefix}_Board", (0.64, 0.025, 0.54), (0.0, -0.09, 0.78), (0.14, 0.0, 0.0), mat_oak),
        (f"{prefix}_Paper", (0.52, 0.012, 0.42), (0.0, -0.11, 0.79), (0.14, 0.0, 0.0), mat_paper),
        (f"{prefix}_Tray", (0.66, 0.11, 0.03), (0.0, -0.18, 0.51), (0.0, 0.0, 0.0), mat_tray),
    ]
    for pname, size, offset, rot, mat in parts:
        mesh_obj = make_box(pname, size, offset, mat, col, rotation=rot, uv_scale=1.0, bevel=0.004)
        mesh_obj.parent = root


def build_resting_cot(
    prefix: str,
    loc: tuple[float, float],
    mat_oak: bpy.types.Material,
    mat_linen: bpy.types.Material,
    mat_quilt: bpy.types.Material,
    col: bpy.types.Collection,
) -> None:
    lx, ly = loc
    # Low solid-oak perimeter frame + short cylindrical feet
    make_box(f"{prefix}_Frame", (0.76, 1.38, 0.09), (lx, ly, FLOOR_Z + 0.11), mat_oak, col, uv_scale=1.2, bevel=0.008)
    for fx in (-0.33, 0.33):
        for fy in (-0.61, 0.61):
            make_cylinder(f"{prefix}_Foot_{fx:.1f}_{fy:.1f}", 0.028, 0.08, (lx + fx, ly + fy, FLOOR_Z + 0.04), mat_oak, col, vertices=12, bevel=0.003)
    # Soft cream linen mattress
    make_box(f"{prefix}_Mattress", (0.68, 1.28, 0.09), (lx, ly, FLOOR_Z + 0.185), mat_linen, col, uv_scale=1.2, bevel=0.022)
    # Folded cotton-jersey blanket over lower two-thirds
    make_box(f"{prefix}_Quilt", (0.70, 0.86, 0.045), (lx, ly - 0.18, FLOOR_Z + 0.24), mat_quilt, col, uv_scale=1.1, bevel=0.015)
    # Soft headboard cushion
    make_box(f"{prefix}_Pillow", (0.48, 0.28, 0.075), (lx, ly + 0.44, FLOOR_Z + 0.265), mat_linen, col, rotation=(0.12, 0.0, 0.0), uv_scale=1.0, bevel=0.022)


def build_kinetic_mobile(
    center: tuple[float, float, float],
    mat_oak: bpy.types.Material,
    mat_sage: bpy.types.Material,
    mat_peach: bpy.types.Material,
    mat_sky: bpy.types.Material,
    col: bpy.types.Collection,
) -> None:
    """Suspended nursery timber & felt mobile anchored cleanly to a bronze ceiling pivot."""
    root = make_cylinder(
        "Interior_Play_Mobile",
        0.075,
        0.04,
        center,
        mat_oak,
        col,
        vertices=16,
        uv_scale=0.6,
        bevel=0.006,
    )

    stem = make_cylinder("PlayMobile_Stem", 0.012, 0.85, (0.0, 0.0, -0.42), mat_oak, col, vertices=10, bevel=None)
    arm1 = make_box("PlayMobile_ArmA", (1.28, 0.028, 0.022), (0.0, 0.0, -0.84), mat_oak, col, uv_scale=1.0, bevel=0.005)
    arm2 = make_box("PlayMobile_ArmB", (0.028, 0.96, 0.022), (0.28, 0.0, -0.98), mat_oak, col, rotation=(0.0, 0.0, 0.32), uv_scale=1.0, bevel=0.005)
    d1 = make_cylinder("PlayMobile_DiscSage", 0.14, 0.018, (-0.56, 0.0, -1.02), mat_sage, col, vertices=22, rotation=(1.57, 0.0, 0.2), bevel=0.004)
    d2 = make_cylinder("PlayMobile_DiscPeach", 0.11, 0.018, (0.28, 0.44, -1.16), mat_peach, col, vertices=22, rotation=(1.57, 0.0, -0.4), bevel=0.004)
    d3 = make_cylinder("PlayMobile_DiscSky", 0.125, 0.018, (0.28, -0.44, -1.12), mat_sky, col, vertices=22, rotation=(1.57, 0.0, 0.7), bevel=0.004)
    for part in (stem, arm1, arm2, d1, d2, d3):
        part.parent = root


def main() -> None:
    args = parse_args()
    base_manifest = load_manifest(args.manifest)
    int_manifest = load_manifest(args.interior_manifest)

    tex_base = base_manifest["textures"]
    tex_int = int_manifest["textures"]
    models = int_manifest["models"]

    clear_scene()

    col_reception = get_or_create_collection("Interior_Zone01_Reception")
    col_reading = get_or_create_collection("Interior_Zone02_Reading")
    col_classroom = get_or_create_collection("Interior_Zone03_Classroom")
    col_activity = get_or_create_collection("Interior_Zone04_Activity")
    col_play = get_or_create_collection("Interior_Zone05_Play")
    col_resting = get_or_create_collection("Interior_Zone06_Resting")

    # Shared warm Scandinavian oak/beech timber materials using crisp cedar/oak plank maps
    mat_oak = build_pbr_material("Mat_Interior_BirchOak", tex_base["brown_planks_09"], base_tint=(0.98, 0.93, 0.85, 1.0), roughness_factor=0.58, normal_strength=0.35)
    mat_cedar = build_pbr_material("Mat_Interior_WarmBeech", tex_base["fine_grained_wood"], base_tint=(0.96, 0.88, 0.78, 1.0), roughness_factor=0.64, normal_strength=0.38)
    mat_plaster = build_pbr_material("Mat_Interior_Plaster", tex_base["clay_plaster"], base_tint=(0.99, 0.97, 0.94, 1.0), roughness_factor=0.82, normal_strength=0.22)
    mat_bronze = build_pbr_material("Mat_Interior_Bronze", None, base_tint=(0.15, 0.15, 0.16, 1.0), roughness_factor=0.36, metallic=0.72)

    mat_rug_reading = build_pbr_material("Mat_Rug_Reading", tex_int["curly_teddy_natural"], base_tint=(0.96, 0.93, 0.88, 1.0), roughness_factor=0.94, normal_strength=0.55)
    mat_rug_play = build_pbr_material("Mat_Rug_Play", tex_int["cotton_jersey"], base_tint=(0.78, 0.87, 0.81, 1.0), roughness_factor=0.92, normal_strength=0.45)
    mat_linen = build_pbr_material("Mat_Cot_Linen", tex_int["cotton_jersey"], base_tint=(0.97, 0.95, 0.92, 1.0), roughness_factor=0.9, normal_strength=0.35)
    mat_quilt_sage = build_pbr_material("Mat_Quilt_Sage", tex_int["cotton_jersey"], base_tint=(0.74, 0.84, 0.77, 1.0), roughness_factor=0.88, normal_strength=0.35)
    mat_quilt_peach = build_pbr_material("Mat_Quilt_Peach", tex_int["cotton_jersey"], base_tint=(0.92, 0.77, 0.70, 1.0), roughness_factor=0.88, normal_strength=0.35)
    mat_quilt_sky = build_pbr_material("Mat_Quilt_Sky", tex_int["cotton_jersey"], base_tint=(0.76, 0.84, 0.91, 1.0), roughness_factor=0.88, normal_strength=0.35)

    mat_sage_paint = build_pbr_material("Mat_Accent_Sage", None, base_tint=(0.62, 0.76, 0.67, 1.0), roughness_factor=0.72)
    mat_peach_paint = build_pbr_material("Mat_Accent_Peach", None, base_tint=(0.88, 0.62, 0.51, 1.0), roughness_factor=0.72)
    mat_sky_paint = build_pbr_material("Mat_Accent_Sky", None, base_tint=(0.62, 0.76, 0.86, 1.0), roughness_factor=0.72)
    mat_paper = build_pbr_material("Mat_ArtPaper", None, base_tint=(0.98, 0.96, 0.91, 1.0), roughness_factor=0.85)

    mat_sconce = build_emissive_material("Mat_Emissive_Sconces", (1.0, 0.87, 0.64, 1.0), strength=0.45)

    # -------------------------------------------------------------------------
    # ZONE 1 · WELCOMING RECEPTION & CUBBY LOCKER ENTRY
    # -------------------------------------------------------------------------
    make_box("Reception_Counter_Body", (1.65, 0.64, 0.92), (2.25, 6.1, FLOOR_Z + 0.46), mat_oak, col_reception, rotation=(0.0, 0.0, -0.22), uv_scale=1.2, bevel=0.016)
    make_box("Reception_Counter_Top", (1.72, 0.72, 0.055), (2.25, 6.1, FLOOR_Z + 0.945), mat_plaster, col_reception, rotation=(0.0, 0.0, -0.22), uv_scale=1.2, bevel=0.012)
    make_box("Reception_CheckIn_Tablet", (0.26, 0.18, 0.022), (2.15, 5.95, FLOOR_Z + 0.99), mat_bronze, col_reception, rotation=(0.45, 0.0, -0.22), uv_scale=0.5, bevel=0.004)

    # Entry coat & backpack Cubby Locker Bay (thin rear backboard so open cubbies & bins stand proud)
    make_box("Cubby_Frame_Back", (2.6, 0.04, 1.56), (-0.75, 11.88, FLOOR_Z + 0.78), mat_plaster, col_reception, uv_scale=1.5, bevel=0.008)
    for col_i in range(5):
        cx = -1.95 + col_i * 0.6
        make_box(f"Cubby_Divider_{col_i}", (0.04, 0.42, 1.56), (cx, 11.67, FLOOR_Z + 0.78), mat_oak, col_reception, uv_scale=1.0, bevel=0.004)
    for row_z in (FLOOR_Z + 0.02, FLOOR_Z + 0.44, FLOOR_Z + 1.04, FLOOR_Z + 1.54):
        make_box(f"Cubby_Shelf_{row_z:.2f}", (2.52, 0.42, 0.035), (-0.75, 11.67, row_z), mat_oak, col_reception, uv_scale=1.2, bevel=0.004)
    for bin_i in range(4):
        bx = -1.65 + bin_i * 0.6
        b_mat = (mat_sage_paint, mat_peach_paint, mat_sky_paint, mat_quilt_sage)[bin_i]
        make_box(f"Cubby_Bin_{bin_i}", (0.44, 0.34, 0.24), (bx, 11.64, FLOOR_Z + 0.16), b_mat, col_reception, uv_scale=1.0, bevel=0.012)

    # Architectural limestone planter pot cradling indoor Calathea by Reception desk
    make_cylinder("Reception_Planter_Pot", 0.24, 0.36, (3.25, 5.25, FLOOR_Z + 0.18), mat_plaster, col_reception, vertices=24, bevel=0.014)
    proto_calathea = import_gltf_prototype(models["calathea_orbifolia_01"]["entrypoint"], "Prop_Calathea", col_reception, target_height=0.72)
    place_prop(proto_calathea, "Reception_Planter_Calathea", (3.25, 5.25), rot_z_deg=25.0, z_base=FLOOR_Z + 0.31, col=col_reception, reuse_proto=True)

    proto_frame = import_gltf_prototype(models["standing_picture_frame_01"]["entrypoint"], "Prop_Frame", col_reception, target_height=0.28)
    place_prop(proto_frame, "Reception_Desk_Frame", (2.55, 6.28), rot_z_deg=-18.0, z_base=FLOOR_Z + 0.975, col=col_reception, reuse_proto=True)

    proto_clock = import_gltf_prototype(models["wall_clock"]["entrypoint"], "Prop_Clock", col_reception, target_height=0.44)
    place_prop(proto_clock, "Reception_Wall_Clock", (1.2, 11.9), rot_z_deg=180.0, z_base=FLOOR_Z + 2.05, col=col_reception, reuse_proto=True)

    # -------------------------------------------------------------------------
    # ZONE 2 · READING & STORYTELLING CORNER (West Sunlit Window Bay)
    # -------------------------------------------------------------------------
    build_oval_rug("Reading_Boucle_Rug", 1.75, 1.5, 0.024, (-3.85, 7.8, FLOOR_Z + 0.012), mat_rug_reading, col_reading)

    # Contemporary Nordic timber & cushioned reading bench sofa matching campus architecture
    make_box("Reading_Sofa_Base", (0.86, 1.88, 0.12), (-4.95, 7.9, FLOOR_Z + 0.20), mat_oak, col_reading, rotation=(0.0, 0.0, 0.08), uv_scale=1.2, bevel=0.012)
    for fx in (-0.34, 0.34):
        for fy in (-0.82, 0.82):
            make_cylinder(f"Reading_Sofa_Leg_{fx:.1f}_{fy:.1f}", 0.026, 0.14, (-4.95 + fx, 7.9 + fy, FLOOR_Z + 0.07), mat_cedar, col_reading, vertices=12, bevel=0.004)
    make_box("Reading_Sofa_SeatCushion", (0.80, 1.80, 0.16), (-4.94, 7.9, FLOOR_Z + 0.34), mat_linen, col_reading, rotation=(0.0, 0.0, 0.08), uv_scale=1.1, bevel=0.03)
    make_box("Reading_Sofa_Backrest", (0.18, 1.82, 0.44), (-5.28, 7.92, FLOOR_Z + 0.56), mat_quilt_sage, col_reading, rotation=(0.0, -0.14, 0.08), uv_scale=1.1, bevel=0.03)
    make_box("Reading_Sofa_PillowL", (0.22, 0.38, 0.34), (-5.12, 7.34, FLOOR_Z + 0.54), mat_quilt_peach, col_reading, rotation=(0.0, 0.22, 0.22), uv_scale=1.0, bevel=0.03)
    make_box("Reading_Sofa_PillowR", (0.22, 0.38, 0.34), (-5.06, 8.48, FLOOR_Z + 0.54), mat_quilt_sky, col_reading, rotation=(0.0, 0.22, -0.14), uv_scale=1.0, bevel=0.03)

    # Low soft round reading poufs & low round book table on rug
    make_cylinder("Reading_Pouf_Peach", 0.34, 0.22, (-3.25, 7.05, FLOOR_Z + 0.12), mat_quilt_peach, col_reading, vertices=24, bevel=0.04)
    make_cylinder("Reading_Pouf_Sky", 0.32, 0.20, (-3.65, 8.75, FLOOR_Z + 0.11), mat_quilt_sky, col_reading, vertices=24, bevel=0.04)

    # Built-in open oak library bookcase (thin rear panel at y=11.88 so open shelves & books pop cleanly!)
    make_box("Reading_Bookcase_Back", (2.28, 0.04, 1.38), (-4.0, 11.88, FLOOR_Z + 0.69), mat_plaster, col_reading, uv_scale=1.4, bevel=0.008)
    for side_x in (-5.1, -4.0, -2.9):
        make_box(f"Reading_CaseGable_{side_x:.1f}", (0.04, 0.38, 1.38), (side_x, 11.69, FLOOR_Z + 0.69), mat_oak, col_reading, uv_scale=1.2, bevel=0.006)
    for sz in (FLOOR_Z + 0.03, FLOOR_Z + 0.44, FLOOR_Z + 0.88, FLOOR_Z + 1.36):
        make_box(f"Reading_BookShelf_{sz:.2f}", (2.24, 0.38, 0.032), (-4.0, 11.69, sz), mat_oak, col_reading, uv_scale=1.2, bevel=0.004)

    # Low Montessori front-facing picture-book display stand near corner window
    make_box("Reading_Display_Rack", (1.24, 0.34, 0.54), (-4.9, 5.55, FLOOR_Z + 0.27), mat_oak, col_reading, rotation=(0.0, 0.0, 0.38), uv_scale=1.2, bevel=0.01)

    proto_books = import_gltf_prototype(models["book_encyclopedia_set_01"]["entrypoint"], "Prop_Books", col_reading, target_height=0.26)
    place_prop(proto_books, "Reading_Books_RowA", (-4.55, 11.65), rot_z_deg=0.0, z_base=FLOOR_Z + 0.456, scale_mul=0.95, col=col_reading, reuse_proto=True)
    place_prop(proto_books, "Reading_Books_RowB", (-3.45, 11.65), rot_z_deg=4.0, z_base=FLOOR_Z + 0.896, scale_mul=0.92, col=col_reading)
    place_prop(proto_books, "Reading_Books_RackTop", (-4.88, 5.55), rot_z_deg=22.0, z_base=FLOOR_Z + 0.54, scale_mul=0.78, col=col_reading)

    # Warm Alabaster Wall Sconces in Reading Corner
    for idx, sy in enumerate((6.8, 9.4)):
        make_cylinder(f"Interior_Sconce_Reading_{idx}", 0.11, 0.24, (-5.79, sy, FLOOR_Z + 1.82), mat_sconce, col_reading, vertices=14, bevel=0.008)

    # -------------------------------------------------------------------------
    # ZONE 3 · BRIGHT CLASSROOM (East Glass Curtain Atrium)
    # -------------------------------------------------------------------------
    proto_table = import_gltf_prototype(models["round_wooden_table_01"]["entrypoint"], "Prop_RoundTable", col_classroom, target_height=0.54)
    place_prop(proto_table, "Classroom_Table_A", (6.2, 6.2), rot_z_deg=15.0, col=col_classroom, reuse_proto=True)
    place_prop(proto_table, "Classroom_Table_B", (8.85, 6.45), rot_z_deg=55.0, col=col_classroom)

    proto_chair = import_gltf_prototype(models["SchoolChair_01"]["entrypoint"], "Prop_SchoolChair", col_classroom, target_height=0.62)
    chair_specs = [
        ("Classroom_Chair_A1", (5.55, 5.75), 52.0, True),
        ("Classroom_Chair_A2", (6.85, 5.82), -48.0, False),
        ("Classroom_Chair_A3", (6.15, 6.95), 178.0, False),
        ("Classroom_Chair_B1", (8.2, 5.95), 44.0, False),
        ("Classroom_Chair_B2", (9.55, 6.08), -52.0, False),
        ("Classroom_Chair_B3", (8.85, 7.22), 182.0, False),
    ]
    for cname, cloc, crot, reuse in chair_specs:
        place_prop(proto_chair, cname, cloc, rot_z_deg=crot, col=col_classroom, reuse_proto=reuse)

    # Sketch papers & wood pencil cup on classroom tables
    for idx, (tx, ty) in enumerate(((6.12, 6.18), (8.8, 6.42))):
        make_box(f"Classroom_PaperPad_{idx}", (0.32, 0.24, 0.015), (tx, ty, FLOOR_Z + 0.548), mat_paper, col_classroom, rotation=(0.0, 0.0, 0.25 * idx), uv_scale=0.6, bevel=None)
        make_cylinder(f"Classroom_Cup_{idx}", 0.045, 0.11, (tx + 0.24, ty - 0.1, FLOOR_Z + 0.595), (mat_peach_paint, mat_sage_paint)[idx], col_classroom, vertices=12, bevel=0.004)

    proto_shelf = import_gltf_prototype(models["wooden_display_shelves_01"]["entrypoint"], "Prop_DisplayShelf", col_classroom, target_height=1.08)
    place_prop(proto_shelf, "Classroom_Supply_Shelf", (7.6, 8.05), rot_z_deg=180.0, col=col_classroom, reuse_proto=True)
    place_prop(proto_books, "Classroom_Shelf_Books", (7.6, 8.05), rot_z_deg=0.0, z_base=FLOOR_Z + 0.69, scale_mul=0.62, col=col_classroom)

    proto_plant_2 = import_gltf_prototype(models["potted_plant_02"]["entrypoint"], "Prop_IndoorPlant", col_classroom, target_height=1.18)
    place_prop(proto_plant_2, "Classroom_Atrium_Plant", (10.15, 5.05), rot_z_deg=40.0, col=col_classroom, reuse_proto=True)

    # -------------------------------------------------------------------------
    # ZONE 4 · CHILDREN'S ACTIVITY & ART STUDIO (Central Rear Studio)
    # -------------------------------------------------------------------------
    proto_desk = import_gltf_prototype(models["SchoolDesk_01"]["entrypoint"], "Prop_ArtDesk", col_activity, target_height=0.64)
    place_prop(proto_desk, "Activity_Craft_Desk", (2.4, 10.65), rot_z_deg=180.0, col=col_activity, reuse_proto=True)

    proto_stool = import_gltf_prototype(models["wooden_stool_02"]["entrypoint"], "Prop_WoodStool", col_activity, target_height=0.38)
    place_prop(proto_stool, "Activity_Stool_Left", (1.95, 10.1), rot_z_deg=15.0, col=col_activity, reuse_proto=True)
    place_prop(proto_stool, "Activity_Stool_Right", (2.82, 10.12), rot_z_deg=-24.0, col=col_activity)

    build_easel("Activity_Easel_A", (1.35, 9.15), -26.0, mat_oak, mat_paper, mat_sage_paint, col_activity)
    build_easel("Activity_Easel_B", (3.25, 9.05), 22.0, mat_oak, mat_paper, mat_peach_paint, col_activity)

    build_kinetic_mobile((2.3, 9.3, FLOOR_Z + 3.32), mat_cedar, mat_sage_paint, mat_peach_paint, mat_sky_paint, col_activity)

    # -------------------------------------------------------------------------
    # ZONE 5 · INDOOR PLAY AREA (Central-West Montessori Play Court)
    # -------------------------------------------------------------------------
    build_oval_rug("Play_Woven_Mat", 1.48, 1.38, 0.022, (-0.7, 8.95, FLOOR_Z + 0.011), mat_rug_play, col_play)

    # Low oak balance beam + rounded end risers
    make_box("Play_BalanceBeam", (1.72, 0.14, 0.065), (-0.75, 8.15, FLOOR_Z + 0.115), mat_oak, col_play, rotation=(0.0, 0.0, -0.18), uv_scale=1.0, bevel=0.01)
    make_box("Play_BeamSupport_L", (0.14, 0.28, 0.085), (-1.52, 8.29, FLOOR_Z + 0.042), mat_cedar, col_play, rotation=(0.0, 0.0, -0.18), uv_scale=1.0, bevel=0.008)
    make_box("Play_BeamSupport_R", (0.14, 0.28, 0.085), (0.02, 8.01, FLOOR_Z + 0.042), mat_cedar, col_play, rotation=(0.0, 0.0, -0.18), uv_scale=1.0, bevel=0.008)

    # Wooden architectural blocks cluster on play mat
    blocks = [
        ("Play_Block_BaseA", (0.24, 0.12, 0.12), (-0.52, 9.15, FLOOR_Z + 0.082), 0.2, mat_oak),
        ("Play_Block_BaseB", (0.24, 0.12, 0.12), (-0.52, 9.32, FLOOR_Z + 0.082), -0.1, mat_sage_paint),
        ("Play_Block_Bridge", (0.36, 0.12, 0.08), (-0.52, 9.23, FLOOR_Z + 0.182), 1.52, mat_peach_paint),
        ("Play_Block_CubeTop", (0.14, 0.14, 0.14), (-0.52, 9.23, FLOOR_Z + 0.292), 0.4, mat_sky_paint),
        ("Play_Block_Loose", (0.12, 0.12, 0.12), (-0.18, 8.85, FLOOR_Z + 0.082), 0.7, mat_sage_paint),
    ]
    for bname, bsize, bpos, brot, bmat in blocks:
        make_box(bname, bsize, bpos, bmat, col_play, rotation=(0.0, 0.0, brot), uv_scale=0.6, bevel=0.008)

    proto_duck = import_gltf_prototype(models["rubber_duck_toy"]["entrypoint"], "Prop_DuckToy", col_play, target_height=0.19)
    place_prop(proto_duck, "Play_Mat_DuckToy", (-1.15, 9.35), rot_z_deg=-42.0, z_base=FLOOR_Z + 0.022, col=col_play, reuse_proto=True)

    # -------------------------------------------------------------------------
    # ZONE 6 · QUIET & RESTING NOOK (Sheltered East Rear Behind Oak Louver Screen)
    # -------------------------------------------------------------------------
    make_box("Resting_Acoustic_WallPanel", (4.8, 0.06, 1.9), (7.6, 11.9, FLOOR_Z + 1.35), mat_linen, col_resting, uv_scale=1.5, bevel=0.015)

    build_resting_cot("Resting_Cot_01", (5.8, 10.65), mat_oak, mat_linen, mat_quilt_sage, col_resting)
    build_resting_cot("Resting_Cot_02", (7.65, 10.65), mat_oak, mat_linen, mat_quilt_peach, col_resting)
    build_resting_cot("Resting_Cot_03", (9.5, 10.65), mat_oak, mat_linen, mat_quilt_sky, col_resting)

    for idx, sx in enumerate((6.7, 8.6)):
        make_cylinder(f"Interior_Sconce_Rest_{idx}", 0.12, 0.22, (sx, 11.84, FLOOR_Z + 1.92), mat_sconce, col_resting, vertices=14, bevel=0.008)

    export_glb(args.output)


if __name__ == "__main__":
    main()
