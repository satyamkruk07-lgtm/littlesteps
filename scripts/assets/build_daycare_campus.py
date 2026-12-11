"""
Headless Blender 5.1 script authoring the contemporary Little Steps daycare campus:
- Landscaped multi-contour meadow ground + concrete perimeter curbing
- Stepped travertine/concrete entrance forecourt walkway + accessibility ramp
- Two-wing timber-and-glass contemporary pavilion with cantilevered roof canopy,
  anodized bronze curtain-wall mullions, low-iron tinted glass, warm oiled oak
  acoustic soffit beams, interior reading alcove, acoustic slat partitions,
  suspended pendant lamps, east glazed veranda deck, and evening bollard/cove lights.

Usage:
    blender --background --factory-startup --python scripts/assets/build_daycare_campus.py -- \
        --manifest "<cache>/manifest.json" --output "<path>/daycare-campus-raw.glb"
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from blender_utils import (  # noqa: E402
    build_architectural_glass_material,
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


def parse_args() -> argparse.Namespace:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--manifest", required=True)
    parser.add_argument("--output", required=True)
    return parser.parse_args(argv)


def build_sculpted_ground(
    mat_grass: bpy.types.Material,
    col: bpy.types.Collection,
) -> None:
    """Create a large undulating natural grass terrain sloping gently along rear berms."""
    mesh = bpy.data.meshes.new("Campus_Meadow_Ground")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=64, y_segments=64, size=34.0)

    for v in bm.verts:
        x, y = v.co.x, v.co.y
        # Keep building footprint & courtyard play pad flat while rolling outer hills subtly
        in_core = (-15.0 <= x <= 15.0) and (-14.0 <= y <= 15.0)
        dist_edge = max(0.0, math.hypot(x / 24.0, y / 22.0) - 0.55)
        rear_rise = max(0.0, (y - 12.0) * 0.14) if y > 12.0 else 0.0
        west_berm = max(0.0, 1.0 - math.hypot(x + 15.5, y - 5.0) / 8.0) * 0.9
        gentle_wave = (math.sin(x * 0.22) * math.cos(y * 0.22) * 0.16) * (0.15 if in_core else 1.0)
        v.co.z = -0.02 + rear_rise + west_berm + (dist_edge * dist_edge * 1.4) + gentle_wave

    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new("Campus_Meadow_Ground", mesh)
    obj.data.materials.append(mat_grass)
    link_obj(obj, col)
    finalize_mesh(obj, uv_scale=3.2, bevel_width=None)


def build_curtain_wall(
    prefix: str,
    x_start: float,
    x_end: float,
    y_plane: float,
    z_base: float,
    height: float,
    bays: int,
    mat_mullion: bpy.types.Material,
    mat_glass: bpy.types.Material,
    col: bpy.types.Collection,
    along_y: bool = False,
) -> None:
    """Build multi-bay recessed aluminum-and-glass curtain wall assembly."""
    span = abs(x_end - x_start)
    bay_w = span / bays
    z_mid = z_base + height * 0.5

    # Horizontal sill, transom & head frames
    for z_rail, thickness in [(z_base + 0.04, 0.08), (z_base + height * 0.74, 0.05), (z_base + height - 0.04, 0.08)]:
        if along_y:
            cx, cy = y_plane, (x_start + x_end) * 0.5
            size = (0.12, span, thickness)
        else:
            cx, cy = (x_start + x_end) * 0.5, y_plane
            size = (span, 0.12, thickness)
        make_box(f"{prefix}_Rail_{z_rail:.2f}", size, (cx, cy, z_rail), mat_mullion, col, uv_scale=1.0, bevel=0.004)

    # Vertical mullions & full glass glazing
    for i in range(bays + 1):
        pos = min(x_start, x_end) + i * bay_w
        if along_y:
            make_box(f"{prefix}_Mullion_{i}", (0.13, 0.075, height), (y_plane, pos, z_mid), mat_mullion, col, uv_scale=1.0, bevel=0.004)
        else:
            make_box(f"{prefix}_Mullion_{i}", (0.075, 0.13, height), (pos, y_plane, z_mid), mat_mullion, col, uv_scale=1.0, bevel=0.004)

    glass_size = (0.03, span - 0.06, height - 0.08) if along_y else (span - 0.06, 0.03, height - 0.08)
    glass_center = (y_plane, (x_start + x_end) * 0.5, z_mid) if along_y else ((x_start + x_end) * 0.5, y_plane, z_mid)
    make_box(f"{prefix}_Glass", glass_size, glass_center, mat_glass, col, uv_scale=2.0, bevel=None)


def build_timber_soffit_slats(
    prefix: str,
    x_min: float,
    x_max: float,
    y_min: float,
    y_max: float,
    z_bottom: float,
    spacing: float,
    mat_oak: bpy.types.Material,
    col: bpy.types.Collection,
) -> None:
    count = max(2, int(abs(x_max - x_min) / spacing))
    y_center = (y_min + y_max) * 0.5
    depth_y = abs(y_max - y_min)
    for i in range(count + 1):
        px = x_min + (i / count) * (x_max - x_min)
        make_box(
            f"{prefix}_Slat_{i}",
            (0.065, depth_y, 0.09),
            (px, y_center, z_bottom),
            mat_oak,
            col,
            uv_scale=1.2,
            bevel=0.005,
        )


def main() -> None:
    args = parse_args()
    manifest = load_manifest(args.manifest)
    tex = manifest["textures"]

    clear_scene()

    col_ground = get_or_create_collection("Landscape_Hardscape")
    col_shell = get_or_create_collection("Pavilion_Architecture")
    col_glass = get_or_create_collection("Pavilion_Glazing")
    col_interior = get_or_create_collection("Pavilion_Interior")
    col_lighting = get_or_create_collection("Evening_Lighting_Fixtures")

    # Materials (verified Poly Haven CC0 PBR sets)
    mat_grass = build_pbr_material("Mat_Meadow_Grass", tex["leafy_grass"], roughness_factor=0.95, normal_strength=0.65)
    mat_concrete = build_pbr_material("Mat_Arch_Concrete", tex["brushed_concrete_03"], base_tint=(0.94, 0.92, 0.89, 1.0), roughness_factor=0.88, normal_strength=0.45, use_ao=True)
    mat_pavers = build_pbr_material("Mat_Courtyard_Pavers", tex["cobblestone_floor_07"], base_tint=(0.96, 0.94, 0.91, 1.0), roughness_factor=0.85, normal_strength=0.5)
    mat_plaster = build_pbr_material("Mat_Warm_LimePlaster", tex["clay_plaster"], base_tint=(0.98, 0.95, 0.9, 1.0), roughness_factor=0.82, normal_strength=0.32, use_ao=True)
    mat_oak = build_pbr_material("Mat_Nordic_Oak", tex["fine_grained_wood"], base_tint=(0.96, 0.88, 0.78, 1.0), roughness_factor=0.68, normal_strength=0.4)
    # Warm honey-oak plank floor & bright soft gallery-cream exterior/interior walls
    mat_floor_oak = build_pbr_material("Mat_Interior_NordicFloor", tex["brown_planks_09"], base_tint=(0.98, 0.94, 0.87, 1.0), roughness_factor=0.58, normal_strength=0.35)
    mat_interior_wall = build_pbr_material("Mat_Interior_GalleryCream", {"maps": {"Rough": tex["clay_plaster"]["maps"].get("Rough", {}), "nor_gl": tex["clay_plaster"]["maps"].get("nor_gl", {})}}, base_tint=(0.94, 0.90, 0.84, 1.0), roughness_factor=0.84, normal_strength=0.22)
    mat_cedar = build_pbr_material("Mat_Cedar_Cladding", tex["brown_planks_09"], base_tint=(0.98, 0.9, 0.82, 1.0), roughness_factor=0.72, normal_strength=0.5, use_ao=True)
    mat_mullion = build_pbr_material("Mat_Anodized_Bronze", None, base_tint=(0.14, 0.14, 0.15, 1.0), roughness_factor=0.34, metallic=0.75)
    mat_roof_zinc = build_pbr_material("Mat_StandingSeam_SandZinc", None, base_tint=(0.48, 0.46, 0.43, 1.0), roughness_factor=0.48, metallic=0.42)
    mat_glass = build_architectural_glass_material("Mat_LowIron_Glass", tint=(0.82, 0.91, 0.95, 1.0), alpha=0.26, roughness=0.05)

    # Named emissive materials animated cleanly in Chapter 04 dusk transition
    mat_cove = build_emissive_material("Mat_Emissive_EveningCove", (1.0, 0.84, 0.58, 1.0), strength=0.35)
    mat_pendants = build_emissive_material("Mat_Emissive_Pendants", (1.0, 0.88, 0.66, 1.0), strength=0.45)
    mat_bollards = build_emissive_material("Mat_Emissive_Bollards", (1.0, 0.85, 0.6, 1.0), strength=0.25)

    # -------------------------------------------------------------------------
    # 1. LANDSCAPE COURTYARD, APPROACH PAVERS & RETAINING PLANTER WALLS
    # -------------------------------------------------------------------------
    build_sculpted_ground(mat_grass, col_ground)

    # Central stepped architectural forecourt & approach pavers (Y: -12.5m to +2.8m in Blender -> Z: -2.8 to +12.5m in glTF)
    make_box("Forecourt_Entry_Plaza", (9.2, 5.4, 0.1), (1.0, 1.0, 0.04), mat_pavers, col_ground, uv_scale=2.2, bevel=0.015)

    # Wide linear walkway slabs with grass reveal joints leading up from South entrance
    for step_idx in range(7):
        py = -10.8 + step_idx * 1.38
        width = 3.2 if step_idx > 1 else 3.8
        make_box(
            f"Approach_Slab_{step_idx}",
            (width, 1.12, 0.07),
            (0.0, py, 0.025),
            mat_concrete,
            col_ground,
            uv_scale=1.8,
            bevel=0.012,
        )

    # East courtyard connector path to veranda terrace & playground path
    make_box("Courtyard_West_Walkway", (4.6, 1.4, 0.06), (-2.4, -4.2, 0.02), mat_concrete, col_ground, uv_scale=1.8, bevel=0.012)
    make_box("Courtyard_East_Terrace_Walk", (5.5, 2.2, 0.08), (7.6, -1.6, 0.03), mat_pavers, col_ground, uv_scale=2.0, bevel=0.012)

    # Low architectural limestone/concrete garden retaining seat-walls
    make_box("Planter_Wall_SouthWest", (4.4, 0.45, 0.44), (-3.8, -8.2, 0.22), mat_concrete, col_ground, uv_scale=1.6, bevel=0.016)
    make_box("Planter_Wall_SouthEast", (5.6, 0.45, 0.44), (6.4, -6.2, 0.22), mat_concrete, col_ground, uv_scale=1.6, bevel=0.016)
    make_box("Planter_Bench_TimberTop", (3.6, 0.52, 0.08), (6.4, -6.2, 0.47), mat_oak, col_ground, uv_scale=1.4, bevel=0.012)
    make_box("Planter_Bench_TimberWest", (2.8, 0.52, 0.08), (-3.8, -8.2, 0.47), mat_oak, col_ground, uv_scale=1.4, bevel=0.012)

    # Pathside Modern Bollards (illuminated warmly during Ch.04/Ch.05)
    bollard_coords = [
        (-1.9, -9.6), (-1.9, -6.8), (-1.9, -4.0),
        (2.1, -8.2), (2.1, -5.2),
        (5.2, -3.6), (8.8, -3.6),
    ]
    for idx, (bx, by) in enumerate(bollard_coords):
        make_box(f"Path_Bollard_Post_{idx}", (0.11, 0.11, 0.72), (bx, by, 0.36), mat_mullion, col_lighting, uv_scale=1.0, bevel=0.008)
        make_box(f"Path_Bollard_Light_{idx}", (0.095, 0.095, 0.12), (bx, by, 0.64), mat_bollards, col_lighting, uv_scale=0.5, bevel=0.004)
        make_box(f"Path_Bollard_Cap_{idx}", (0.12, 0.12, 0.04), (bx, by, 0.73), mat_mullion, col_lighting, uv_scale=1.0, bevel=0.004)

    # -------------------------------------------------------------------------
    # 2. MAIN CONTEMPORARY TIMBER & GLASS PAVILION (Y: +3.2m to +12.8m)
    # -------------------------------------------------------------------------
    # Elevated architectural concrete plinth + sloped entry threshold
    make_box("Pavilion_Plinth_Main", (18.6, 9.8, 0.34), (2.6, 8.1, 0.17), mat_concrete, col_shell, uv_scale=2.4, bevel=0.016)
    make_box("Pavilion_Entry_Threshold", (4.2, 1.4, 0.18), (0.0, 2.75, 0.09), mat_concrete, col_shell, rotation=(-0.09, 0, 0), uv_scale=1.8, bevel=0.012)

    # Ground-floor Interior Pale Nordic Oak Slab & Ceiling Finish
    make_box("Pavilion_Floor_Oak", (17.8, 8.8, 0.06), (2.6, 8.1, 0.36), mat_floor_oak, col_interior, uv_scale=2.2, bevel=None)

    # Structural Warm Gallery Plaster Cores (perimeter insulated walls, keeping entire interior bright & sunlit)
    # West architectural plaster wall (0.45m thick) + front glazed corner curtain bay for Reading Corner
    make_box("Pavilion_Core_WestWall", (0.45, 7.6, 3.65), (-6.08, 8.5, 2.15), mat_interior_wall, col_shell, uv_scale=2.5, bevel=0.018)
    # Rear North insulated garden wall with corner wing returns
    make_box("Pavilion_Core_NorthLeft", (10.4, 0.48, 3.65), (-1.1, 12.2, 2.15), mat_interior_wall, col_shell, uv_scale=2.5, bevel=0.016)
    make_box("Pavilion_Core_NorthRight", (6.2, 0.48, 3.65), (8.4, 12.2, 2.15), mat_interior_wall, col_shell, uv_scale=2.5, bevel=0.016)
    # East wing architectural wing wall + timber terrace overhang frame
    make_box("Pavilion_Core_EastWingPier", (0.55, 6.2, 3.65), (11.2, 9.2, 2.15), mat_interior_wall, col_shell, uv_scale=2.4, bevel=0.016)

    # Ground-Floor Panoramic Curtain Walls with an Open Central Double-Door Entrance Portal (-1.05..+1.05m)
    # West Reading Nook glazed corner wall
    build_curtain_wall("Facade_South_WestWing", -5.9, -3.05, 4.7, 0.34, 3.45, bays=2, mat_mullion=mat_mullion, mat_glass=mat_glass, col=col_glass)
    # South Entrance Flanking Glazing + Upper Transom over open sliding portal
    build_curtain_wall("Facade_South_EntryLeft", -3.0, -1.05, 3.7, 0.34, 3.45, bays=1, mat_mullion=mat_mullion, mat_glass=mat_glass, col=col_glass)
    build_curtain_wall("Facade_South_EntryRight", 1.05, 4.4, 3.7, 0.34, 3.45, bays=2, mat_mullion=mat_mullion, mat_glass=mat_glass, col=col_glass)
    build_curtain_wall("Facade_South_EntryTransom", -1.05, 1.05, 3.7, 2.72, 1.07, bays=1, mat_mullion=mat_mullion, mat_glass=mat_glass, col=col_glass)
    # Recessed open sliding glass door panels parked cleanly beside portal piers
    make_box("Entrance_DoorPanel_Left_Glass", (0.98, 0.03, 2.34), (-1.62, 3.6, 1.54), mat_glass, col_glass, uv_scale=1.5, bevel=None)
    make_box("Entrance_DoorPanel_Right_Glass", (0.98, 0.03, 2.34), (1.62, 3.6, 1.54), mat_glass, col_glass, uv_scale=1.5, bevel=None)
    # East Atrium Glass Bay (recessed slightly under veranda canopy)
    build_curtain_wall("Facade_South_EastWing", 4.6, 10.9, 4.4, 0.34, 3.45, bays=3, mat_mullion=mat_mullion, mat_glass=mat_glass, col=col_glass)
    # East Glass Terrace Return Curtain Wall
    build_curtain_wall("Facade_East_Return", 4.4, 11.8, 10.9, 0.34, 3.45, bays=4, mat_mullion=mat_mullion, mat_glass=mat_glass, col=col_glass, along_y=True)

    # Dramatic Entrance Recessed Frame Portal (anodized bronze frame projecting gracefully forward)
    make_box("Entrance_Portal_LeftPier", (0.28, 1.35, 3.55), (-1.45, 3.15, 2.12), mat_mullion, col_shell, uv_scale=1.2, bevel=0.01)
    make_box("Entrance_Portal_RightPier", (0.28, 1.35, 3.55), (1.45, 3.15, 2.12), mat_mullion, col_shell, uv_scale=1.2, bevel=0.01)

    # -------------------------------------------------------------------------
    # 3. GROUND-FLOOR CANOPY, EAST VERANDA & UPPER TIMBER GALLERY VOLUME
    # -------------------------------------------------------------------------
    # Dramatic Horizontal Canopy Slabs Separating Ground Glazing & Upper Studio
    make_box("Canopy_LowerRoof_Main", (20.4, 11.4, 0.34), (2.9, 7.3, 3.94), mat_roof_zinc, col_shell, uv_scale=2.5, bevel=0.018)
    # Warm timber recessed soffit under deep 2.1m front entrance overhang
    make_box("Canopy_Soffit_Backing", (19.6, 2.2, 0.08), (2.7, 2.75, 3.75), mat_oak, col_shell, uv_scale=2.0, bevel=None)
    build_timber_soffit_slats("Canopy_FrontSoffit", -6.2, 11.8, 1.75, 3.75, 3.69, 0.36, mat_oak, col_shell)

    # Recessed Linear Entrance Cove Strip beneath the cantilevered overhang (for Evening lighting)
    make_box("Canopy_Evening_LinearLight", (8.2, 0.12, 0.04), (0.6, 2.35, 3.71), mat_cove, col_lighting, uv_scale=1.0, bevel=None)

    # Sculptural Timber Canopy Columns supporting outer entrance corner cleanly
    for col_x, col_y in [(-5.4, 2.2), (11.4, 2.4)]:
        make_cylinder(f"Canopy_SupportCol_{col_x:.0f}", 0.13, 3.5, (col_x, col_y, 2.08), mat_mullion, col_shell, vertices=20, bevel=0.008)

    # East Elevated Timber Veranda Terrace + Laminated Glass Balustrade
    make_box("Veranda_Deck_Timber", (6.8, 3.6, 0.14), (8.2, 2.65, 0.38), mat_cedar, col_shell, uv_scale=1.8, bevel=0.012)
    make_box("Veranda_Railing_Glass", (6.4, 0.03, 0.96), (8.2, 0.95, 0.94), mat_glass, col_glass, uv_scale=2.0, bevel=None)
    make_box("Veranda_Railing_OakCap", (6.5, 0.09, 0.05), (8.2, 0.95, 1.44), mat_oak, col_shell, uv_scale=1.2, bevel=0.008)

    # Cantilevered Upper Studio Volume (shifted subtly East & clad in warm Cedar Planks + Vertical Oak Brise-Soleil Louvers!)
    make_box("UpperStudio_Core_West", (1.6, 7.4, 3.1), (-2.2, 8.2, 5.65), mat_plaster, col_shell, uv_scale=2.2, bevel=0.016)
    make_box("UpperStudio_TimberClad_East", (5.2, 7.6, 3.1), (8.8, 8.2, 5.65), mat_cedar, col_shell, uv_scale=2.2, bevel=0.018)
    make_box("UpperStudio_BackWall", (14.4, 0.45, 3.1), (3.8, 11.75, 5.65), mat_cedar, col_shell, uv_scale=2.2, bevel=0.016)
    make_box("UpperStudio_InteriorFloor", (13.6, 7.0, 0.08), (3.4, 8.2, 4.14), mat_oak, col_interior, uv_scale=2.0, bevel=None)

    # Second-Story Panoramic Studio Window overlooking the landscaped courtyard
    build_curtain_wall("UpperStudio_SouthWindow", -1.4, 6.2, 4.6, 4.12, 2.95, bays=4, mat_mullion=mat_mullion, mat_glass=mat_glass, col=col_glass)

    # Architectural Vertical Oak Sunshade Fins along Upper East Gallery
    for l_idx in range(9):
        lx = -1.2 + l_idx * 0.46
        make_box(f"UpperStudio_BriseSoleil_{l_idx}", (0.06, 0.34, 2.96), (lx, 4.38, 5.6), mat_oak, col_shell, uv_scale=1.2, bevel=0.006)

    # Upper Studio Sleek Butterfly/Gently Pitched Architectural Canopy Roof
    make_box(
        "UpperStudio_RoofSlab",
        (16.2, 9.2, 0.32),
        (3.4, 8.1, 7.36),
        mat_roof_zinc,
        col_shell,
        rotation=(-0.035, 0.018, 0.0),
        uv_scale=2.5,
        bevel=0.018,
    )
    make_box("UpperStudio_Soffit", (15.8, 1.4, 0.06), (3.4, 4.0, 7.16), mat_oak, col_shell, uv_scale=2.0, bevel=None)

    # -------------------------------------------------------------------------
    # 4. ARCHITECTURAL SHELL INTERIOR PARTITIONS & PENDANT GLOBES
    # (Detailed furnished 6-zone interior rooms live in daycare-interior-*.glb)
    # -------------------------------------------------------------------------
    # Architectural Acoustic Oak Partition framing Quiet Resting Nook cleanly at East Rear
    for slat_idx in range(10):
        sx = 4.4
        sy = 8.4 + slat_idx * 0.34
        make_box(f"Interior_OakPartition_{slat_idx}", (0.18, 0.08, 3.35), (sx, sy, 2.08), mat_oak, col_interior, uv_scale=1.2, bevel=0.006)

    # Warm Architectural Pendant Lamps suspended across reception, classroom & reading hall
    pendant_locs = [
        (-3.6, 7.4, 2.85), (0.6, 5.8, 2.95), (2.4, 6.4, 2.85),
        (6.4, 6.2, 2.85), (8.6, 6.4, 2.9),
        (1.6, 6.6, 6.1), (4.2, 6.6, 6.1),
    ]
    for p_idx, (px, py, pz) in enumerate(pendant_locs):
        cord_len = (3.75 if pz < 4.0 else 7.1) - pz
        make_cylinder(f"Pendant_Cord_{p_idx}", 0.012, max(0.3, cord_len), (px, py, pz + cord_len * 0.5), mat_mullion, col_lighting, vertices=8, bevel=None)
        # Warm glowing frosted globe
        mesh = bpy.data.meshes.new(f"Pendant_Globe_{p_idx}")
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=0.19)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"Pendant_Globe_{p_idx}", mesh)
        obj.location = Vector((px, py, pz))
        obj.data.materials.append(mat_pendants)
        link_obj(obj, col_lighting)
        finalize_mesh(obj, uv_scale=1.0, bevel_width=None)

    export_glb(args.output)


if __name__ == "__main__":
    main()
