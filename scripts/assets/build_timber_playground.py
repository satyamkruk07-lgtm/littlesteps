"""
Headless Blender 5.1 script authoring the contemporary Timber Playground (`timber-playground.glb`)
aligned cleanly to the West Courtyard zone (world space: Blender X -11.5..-2.8, Y -7.2..-0.4).

Includes:
- Precast concrete coping curb border + safe organic bark/mulch play court
- Landscaped grass embankment berm with brushed stainless-steel hill slide
- Dual elevated chamfered hardwood Robinia play decks connected via arched oak-and-rope bridge
- Architectural timber & galvanized steel twin swing portal (`SwingSeat_A`, `SwingSeat_B`)
- Oak balance log & stepping-stump agility trail

Usage:
    blender --background --factory-startup --python scripts/assets/build_timber_playground.py -- \
        --manifest "<cache>/manifest.json" --output "<path>/timber-playground-raw.glb"
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from blender_utils import (  # noqa: E402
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


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--output", required=True)
    return parser.parse_args(argv)


def build_embankment_berm(
    center: tuple[float, float],
    radius_x: float,
    radius_y: float,
    height: float,
    mat_grass: bpy.types.Material,
    col: bpy.types.Collection,
) -> None:
    mesh = bpy.data.meshes.new("Playground_Grass_Berm")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=28, y_segments=28, size=max(radius_x, radius_y))

    cx, cy = center
    for v in bm.verts:
        nx = v.co.x / radius_x
        ny = v.co.y / radius_y
        r = math.hypot(nx, ny)
        falloff = max(0.0, 1.0 - r * r)
        v.co.x += cx
        v.co.y += cy
        v.co.z = (falloff * falloff) * height - 0.02

    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Playground_Grass_Berm", mesh)
    obj.data.materials.append(mat_grass)
    link_obj(obj, col)
    finalize_mesh(obj, uv_scale=2.2, bevel_width=None)


def build_stainless_slide(
    name: str,
    origin: tuple[float, float, float],
    yaw: float,
    mat_steel: bpy.types.Material,
    mat_timber: bpy.types.Material,
    col: bpy.types.Collection,
) -> None:
    """Author a realistic smooth-troughed brushed stainless steel slide anchored cleanly into ground."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    steps = 18
    half_w = 0.28
    lip_h = 0.11

    profile_rings: list[list[bmesh.types.BMVert]] = []
    for i in range(steps + 1):
        t = i / steps
        # Smooth cubic architectural slide curve (4.0m run, 1.48m top height -> 0.14m runout)
        local_x = t * 3.15
        # Smooth ease-out landing flare
        z_curve = 1.48 * (1.0 - (3 * t * t - 2 * t * t * t)) + 0.12 * math.sin(t * math.pi)
        z_pos = max(0.11, z_curve)

        pts = [
            Vector((local_x, -half_w - 0.04, z_pos + lip_h)),
            Vector((local_x, -half_w, z_pos)),
            Vector((local_x, 0.0, z_pos - 0.03)),
            Vector((local_x, half_w, z_pos)),
            Vector((local_x, half_w + 0.04, z_pos + lip_h)),
        ]
        ring = [bm.verts.new(p) for p in pts]
        profile_rings.append(ring)

    for i in range(steps):
        r0 = profile_rings[i]
        r1 = profile_rings[i + 1]
        for j in range(len(r0) - 1):
            bm.faces.new((r0[j], r1[j], r1[j + 1], r0[j + 1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(origin)
    obj.rotation_euler = (0.0, 0.0, yaw)
    obj.data.materials.append(mat_steel)
    link_obj(obj, col)

    sol = obj.modifiers.new(name="SlideThickness", type="SOLIDIFY")
    sol.thickness = 0.032
    sol.offset = 0.0
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier="SlideThickness")
    obj.select_set(False)
    finalize_mesh(obj, uv_scale=1.2, bevel_width=None)

    # Timber slide entry cheek curbs framing top of slide
    dx = -math.sin(yaw) * 0.34
    dy = math.cos(yaw) * 0.34
    make_box(f"{name}_AnchorPost_L", (0.14, 0.14, 1.65), (origin[0] + dx, origin[1] + dy, 0.84), mat_timber, col, uv_scale=1.2, bevel=0.01)
    make_box(f"{name}_AnchorPost_R", (0.14, 0.14, 1.65), (origin[0] - dx, origin[1] - dy, 0.84), mat_timber, col, uv_scale=1.2, bevel=0.01)


def main() -> None:
    args = parse_args()
    manifest = load_manifest(args.manifest)
    tex = manifest["textures"]

    clear_scene()

    col_court = get_or_create_collection("Playground_Surfacing")
    col_towers = get_or_create_collection("Playground_TimberTowers")
    col_swings = get_or_create_collection("Playground_SwingPortal")
    col_trail = get_or_create_collection("Playground_AgilityTrail")

    mat_mulch = build_pbr_material("Mat_Safety_BarkMulch", tex["bark_brown_02"], base_tint=(0.86, 0.78, 0.7, 1.0), roughness_factor=0.96, normal_strength=0.65, use_ao=True)
    mat_concrete = build_pbr_material("Mat_Playground_Curb", tex["brushed_concrete_03"], base_tint=(0.94, 0.92, 0.89, 1.0), roughness_factor=0.86, normal_strength=0.45)
    mat_oak = build_pbr_material("Mat_Robinia_Timber", tex["fine_grained_wood"], base_tint=(0.94, 0.86, 0.76, 1.0), roughness_factor=0.74, normal_strength=0.45)
    mat_deck = build_pbr_material("Mat_Timber_Decking", tex["brown_planks_09"], base_tint=(0.98, 0.9, 0.82, 1.0), roughness_factor=0.76, normal_strength=0.5, use_ao=True)
    mat_grass = build_pbr_material("Mat_Berm_Grass", tex["leafy_grass"], roughness_factor=0.95, normal_strength=0.6)
    mat_steel = build_pbr_material("Mat_Brushed_Stainless", None, base_tint=(0.8, 0.82, 0.84, 1.0), roughness_factor=0.25, metallic=0.88)
    mat_canopy_fabric = build_pbr_material("Mat_Tensile_ShadeSail", None, base_tint=(0.93, 0.89, 0.82, 1.0), roughness_factor=0.65, metallic=0.0)
    mat_rubber_seat = build_pbr_material("Mat_Molded_SafetySeat", None, base_tint=(0.24, 0.26, 0.3, 1.0), roughness_factor=0.55, metallic=0.05)

    # -------------------------------------------------------------------------
    # 1. SUNKEN ARCHITECTURAL PLAY COURT BORDER & BARK SAFETY SURFACING
    #    Positioned in West Courtyard (Blender X: -11.4..-3.2, Y: -7.2..-0.4)
    # -------------------------------------------------------------------------
    cx, cy = -7.3, -3.8
    make_box("Playground_Safety_Surface", (7.8, 6.4, 0.06), (cx, cy, 0.03), mat_mulch, col_court, uv_scale=2.2, bevel=None)

    # Architectural Concrete Coping Curb Enclosure (bench-height framing around play court)
    make_box("Playground_Curb_North", (8.2, 0.36, 0.32), (cx, cy + 3.25, 0.16), mat_concrete, col_court, uv_scale=1.8, bevel=0.015)
    make_box("Playground_Curb_South", (5.4, 0.36, 0.32), (cx - 1.4, cy - 3.25, 0.16), mat_concrete, col_court, uv_scale=1.8, bevel=0.015)
    make_box("Playground_Curb_West", (0.36, 6.8, 0.32), (cx - 3.98, cy, 0.16), mat_concrete, col_court, uv_scale=1.8, bevel=0.015)
    make_box("Playground_Curb_EastNorth", (0.36, 3.0, 0.32), (cx + 3.98, cy + 1.8, 0.16), mat_concrete, col_court, uv_scale=1.8, bevel=0.015)

    # Planted Turf Embankment Berm integrated on West corner of court
    build_embankment_berm((-9.8, -2.0), 2.4, 2.2, 1.48, mat_grass, col_court)

    # -------------------------------------------------------------------------
    # 2. MULTI-LEVEL ROBINIA TIMBER PLAY DECKS + SLATTED RAMP + BRIDGE + SLIDE
    # -------------------------------------------------------------------------
    # Tower A (Tall 1.45m Platform anchored beside planted berm)
    tA_x, tA_y = -8.9, -2.3
    for px, py in [(-0.8, -0.8), (0.8, -0.8), (-0.8, 0.8), (0.8, 0.8)]:
        make_cylinder(f"TowerA_Post_{px:.1f}_{py:.1f}", 0.085, 3.25, (tA_x + px, tA_y + py, 1.62), mat_oak, col_towers, vertices=16, bevel=0.008)
        make_cylinder(f"TowerA_SteelFoot_{px:.1f}_{py:.1f}", 0.1, 0.18, (tA_x + px, tA_y + py, 0.09), mat_steel, col_towers, vertices=16, bevel=0.004)

    make_box("TowerA_Deck_Floor", (1.76, 1.76, 0.12), (tA_x, tA_y, 1.45), mat_deck, col_towers, uv_scale=1.4, bevel=0.012)
    # Architectural slatted cedar safety screens along back/left deck edges
    for s_idx in range(8):
        offset = -0.68 + s_idx * 0.19
        make_box(f"TowerA_BackSlat_{s_idx}", (0.09, 0.04, 1.05), (tA_x + offset, tA_y + 0.82, 2.04), mat_oak, col_towers, uv_scale=1.0, bevel=0.005)
        make_box(f"TowerA_WestSlat_{s_idx}", (0.04, 0.09, 1.05), (tA_x - 0.82, tA_y + offset, 2.04), mat_oak, col_towers, uv_scale=1.0, bevel=0.005)

    # Architectural Pitched Tensile / Timber Shade Canopy above Tower A
    make_box("TowerA_ShadeCanopy", (2.25, 2.25, 0.08), (tA_x, tA_y, 3.22), mat_canopy_fabric, col_towers, rotation=(0.14, -0.1, 0.0), uv_scale=1.8, bevel=0.01)

    # Tower B (Mid 0.92m Platform to the South-East of Tower A)
    tB_x, tB_y = -6.0, -2.5
    for px, py in [(-0.7, -0.7), (0.7, -0.7), (-0.7, 0.7), (0.7, 0.7)]:
        make_cylinder(f"TowerB_Post_{px:.1f}_{py:.1f}", 0.08, 2.15, (tB_x + px, tB_y + py, 1.08), mat_oak, col_towers, vertices=16, bevel=0.008)
        make_cylinder(f"TowerB_SteelFoot_{px:.1f}_{py:.1f}", 0.095, 0.16, (tB_x + px, tB_y + py, 0.08), mat_steel, col_towers, vertices=16, bevel=0.004)

    make_box("TowerB_Deck_Floor", (1.55, 1.55, 0.11), (tB_x, tB_y, 0.92), mat_deck, col_towers, uv_scale=1.4, bevel=0.012)
    for s_idx in range(6):
        offset = -0.55 + s_idx * 0.22
        make_box(f"TowerB_BackSlat_{s_idx}", (0.09, 0.04, 0.82), (tB_x + offset, tB_y + 0.72, 1.4), mat_oak, col_towers, uv_scale=1.0, bevel=0.005)

    # Suspended Catenary Oak Plank Bridge linking Tower A (x=-8.02, z=1.45) to Tower B (x=-6.76, z=0.92)
    for b_idx in range(7):
        t = b_idx / 6.0
        bx = -7.95 + t * 1.18
        bz = 1.42 * (1.0 - t) + 0.94 * t - math.sin(t * math.pi) * 0.14
        make_box(f"Bridge_Plank_{b_idx}", (0.14, 0.74, 0.05), (bx, -2.4, bz), mat_deck, col_towers, uv_scale=1.0, bevel=0.006)
    for ry in [-2.0, -2.8]:
        make_box(f"Bridge_Handrail_{ry:.1f}", (1.52, 0.045, 0.045), (-7.38, ry, 1.85), mat_oak, col_towers, rotation=(0.0, -0.34, 0.0), uv_scale=1.0, bevel=0.005)

    # Inclined Cleated Timber Climbing Ramp anchored flush onto Tower B's East rim
    make_box("Climbing_Ramp_Deck", (1.58, 0.84, 0.08), (-4.60, -2.5, 0.50), mat_deck, col_towers, rotation=(0.0, 0.56, 0.0), uv_scale=1.2, bevel=0.008)

    # Architectural Brushed Stainless-Steel Embankment Slide sweeping gracefully South-West into Bark Surface
    build_stainless_slide("Embankment_Steel_Slide", (tA_x + 0.25, tA_y - 0.85, 0.0), -1.25, mat_steel, mat_oak, col_towers)

    # -------------------------------------------------------------------------
    # 3. ARCHITECTURAL ROBINIA & GALVANIZED STEEL TWIN SWING PORTAL
    # -------------------------------------------------------------------------
    sw_x, sw_y = -6.2, -5.6
    # Slanted timber portal A-frames + horizontal steel beam
    for sx_off in [-1.55, 1.55]:
        make_cylinder(f"Swing_FrameLegA_{sx_off:.1f}", 0.08, 2.55, (sw_x + sx_off, sw_y - 0.65, 1.18), mat_oak, col_swings, rotation=(-0.27, 0, 0), vertices=14)
        make_cylinder(f"Swing_FrameLegB_{sx_off:.1f}", 0.08, 2.55, (sw_x + sx_off, sw_y + 0.65, 1.18), mat_oak, col_swings, rotation=(0.27, 0, 0), vertices=14)
    make_cylinder("Swing_SteelCrossbar", 0.065, 3.45, (sw_x, sw_y, 2.34), mat_steel, col_swings, rotation=(0, math.pi / 2, 0), vertices=16)

    for seat_tag, sx_center in [("SwingSeat_A", sw_x - 0.58), ("SwingSeat_B", sw_x + 0.58)]:
        for chain_off in [-0.21, 0.21]:
            make_cylinder(f"{seat_tag}_Cable_{chain_off:.2f}", 0.009, 1.74, (sx_center + chain_off, sw_y, 1.46), mat_steel, col_swings, vertices=8, bevel=None)
        make_box(seat_tag, (0.48, 0.22, 0.045), (sx_center, sw_y, 0.58), mat_rubber_seat, col_swings, uv_scale=1.0, bevel=0.01)

    # -------------------------------------------------------------------------
    # 4. NATURAL OAK AGILITY TRAIL (Stepping Stumps & Balance Logs)
    # -------------------------------------------------------------------------
    stumps = [
        (-8.8, -5.6, 0.34, 0.22),
        (-9.4, -5.1, 0.42, 0.2),
        (-9.7, -4.4, 0.38, 0.23),
        (-9.3, -3.7, 0.46, 0.21),
    ]
    for idx, (lx, ly, lh, lr) in enumerate(stumps):
        make_cylinder(f"Agility_OakStump_{idx}", lr, lh, (lx, ly, lh * 0.5), mat_oak, col_trail, vertices=18, bevel=0.012)

    make_cylinder("Agility_BalanceLog", 0.14, 2.25, (-4.1, -5.2, 0.2), mat_oak, col_trail, rotation=(math.pi / 2, 0.0, 0.45), vertices=16, bevel=0.012)

    export_glb(args.output)


if __name__ == "__main__":
    main()
