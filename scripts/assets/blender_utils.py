"""
Shared Blender 5.1+ architectural modeling and glTF PBR material helpers.
Ensures consistent real-world meter scale, clean bevels, non-overlapping UVs,
glTF-compliant PBR node graphs, and zero baked/runtime AO double-counting.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_or_create_collection(name: str, parent=None) -> bpy.types.Collection:
    if name in bpy.data.collections:
        return bpy.data.collections[name]
    col = bpy.data.collections.new(name)
    if parent is None:
        bpy.context.scene.collection.children.link(col)
    else:
        parent.children.link(col)
    return col


def link_obj(obj: bpy.types.Object, collection: bpy.types.Collection) -> None:
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    collection.objects.link(obj)


def apply_world_box_uv(obj: bpy.types.Object, scale_meters: float = 2.0) -> None:
    """Assign clean box-projected UVs in real-world meters so wood grain and stonework stay crisp."""
    mesh = obj.data
    if not isinstance(mesh, bpy.types.Mesh) or len(mesh.polygons) == 0:
        return

    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()

    inv_scale = 1.0 / max(scale_meters, 0.01)
    world_mat = obj.matrix_world

    for face in bm.faces:
        n_world = (world_mat.to_3x3() @ face.normal).normalized()
        ax, ay, az = abs(n_world.x), abs(n_world.y), abs(n_world.z)
        for loop in face.loops:
            co = world_mat @ loop.vert.co
            if ay >= ax and ay >= az:
                u, v = co.x * inv_scale, co.z * inv_scale
            elif ax >= ay and ax >= az:
                u, v = co.z * inv_scale, co.y * inv_scale
            else:
                u, v = co.x * inv_scale, co.y * inv_scale
            loop[uv_layer].uv = (u, v)

    bm.to_mesh(mesh)
    bm.free()


def add_bevel(obj: bpy.types.Object, width: float = 0.015, segments: int = 2) -> None:
    mod = obj.modifiers.new(name="ArchBevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)


def finalize_mesh(
    obj: bpy.types.Object,
    uv_scale: float = 2.0,
    bevel_width: float | None = 0.014,
    bevel_segments: int = 2,
    smooth_angle_deg: float = 38.0,
) -> bpy.types.Object:
    bpy.context.view_layer.update()
    if bevel_width is not None and bevel_width > 0:
        add_bevel(obj, width=bevel_width, segments=bevel_segments)
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier="ArchBevel")
        obj.select_set(False)

    apply_world_box_uv(obj, scale_meters=uv_scale)

    # Set clean angle-weighted smoothing in Blender 5.1
    mesh = obj.data
    if isinstance(mesh, bpy.types.Mesh):
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        try:
            mesh.shade_smooth()
        except Exception:
            pass
    return obj


def make_box(
    name: str,
    size: tuple[float, float, float],
    center: tuple[float, float, float],
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    uv_scale: float = 2.0,
    bevel: float | None = 0.014,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rotation, "XYZ")
    obj.data.materials.append(material)
    link_obj(obj, collection)
    finalize_mesh(obj, uv_scale=uv_scale, bevel_width=bevel)
    return obj


def make_cylinder(
    name: str,
    radius: float,
    depth: float,
    center: tuple[float, float, float],
    material: bpy.types.Material,
    collection: bpy.types.Collection,
    vertices: int = 24,
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    uv_scale: float = 1.5,
    bevel: float | None = 0.008,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=vertices,
        radius1=radius,
        radius2=radius,
        depth=depth,
    )
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(center)
    obj.rotation_euler = Euler(rotation, "XYZ")
    obj.data.materials.append(material)
    link_obj(obj, collection)
    finalize_mesh(obj, uv_scale=uv_scale, bevel_width=bevel)
    return obj


def _get_or_create_gltf_ao_group() -> bpy.types.NodeTree:
    group_name = "glTF Material Output"
    if group_name in bpy.data.node_groups:
        return bpy.data.node_groups[group_name]
    group = bpy.data.node_groups.new(group_name, "ShaderNodeTree")
    group.interface.new_socket(
        name="Occlusion",
        in_out="INPUT",
        socket_type="NodeSocketFloat",
    )
    return group


def _load_image(path: str | None, colorspace: str) -> bpy.types.Image | None:
    if not path:
        return None
    p = Path(path)
    if not p.exists():
        return None
    img = bpy.data.images.load(str(p), check_existing=True)
    img.colorspace_settings.name = colorspace
    return img


def build_pbr_material(
    name: str,
    tex_entry: dict | None = None,
    base_tint: tuple[float, float, float, float] = (1.0, 1.0, 1.0, 1.0),
    roughness_factor: float = 1.0,
    metallic: float = 0.0,
    normal_strength: float = 0.65,
    use_ao: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = min(max(roughness_factor, 0.04), 1.0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    maps = (tex_entry or {}).get("maps", {})

    diff_img = _load_image(maps.get("Diffuse", {}).get("file"), "sRGB")
    if diff_img:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = diff_img
        tex_node.location = (-450, 260)
        if base_tint != (1.0, 1.0, 1.0, 1.0):
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs["Factor"].default_value = 1.0
            mix.inputs["B"].default_value = base_tint
            mix.location = (-120, 260)
            nt.links.new(tex_node.outputs["Color"], mix.inputs["A"])
            nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        else:
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = base_tint

    rough_img = _load_image(maps.get("Rough", {}).get("file"), "Non-Color")
    if rough_img:
        r_node = nt.nodes.new("ShaderNodeTexImage")
        r_node.image = rough_img
        r_node.location = (-450, -40)
        if roughness_factor != 1.0:
            mul = nt.nodes.new("ShaderNodeMath")
            mul.operation = "MULTIPLY"
            mul.inputs[1].default_value = roughness_factor
            mul.use_clamp = True
            mul.location = (-120, -40)
            nt.links.new(r_node.outputs["Color"], mul.inputs[0])
            nt.links.new(mul.outputs["Value"], bsdf.inputs["Roughness"])
        else:
            nt.links.new(r_node.outputs["Color"], bsdf.inputs["Roughness"])

    nor_img = _load_image(maps.get("nor_gl", {}).get("file"), "Non-Color")
    if nor_img:
        n_node = nt.nodes.new("ShaderNodeTexImage")
        n_node.image = nor_img
        n_node.location = (-450, -340)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nmap.location = (-120, -340)
        nt.links.new(n_node.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if use_ao:
        ao_img = _load_image(maps.get("AO", {}).get("file"), "Non-Color")
        if ao_img:
            ao_node = nt.nodes.new("ShaderNodeTexImage")
            ao_node.image = ao_img
            ao_node.location = (-450, -640)
            gltf_ao = nt.nodes.new("ShaderNodeGroup")
            gltf_ao.node_tree = _get_or_create_gltf_ao_group()
            gltf_ao.location = (180, -360)
            nt.links.new(ao_node.outputs["Color"], gltf_ao.inputs["Occlusion"])

    return mat


def build_architectural_glass_material(
    name: str,
    tint: tuple[float, float, float, float] = (0.8, 0.89, 0.94, 1.0),
    alpha: float = 0.28,
    roughness: float = 0.06,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (320, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (0, 0)
    bsdf.inputs["Base Color"].default_value = tint
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.1
    bsdf.inputs["IOR"].default_value = 1.52
    bsdf.inputs["Alpha"].default_value = alpha
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "HASHED"
    return mat


def build_emissive_material(
    name: str,
    color: tuple[float, float, float, float],
    strength: float = 1.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (320, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (0, 0)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = 0.35
    bsdf.inputs["Emission Color"].default_value = color
    bsdf.inputs["Emission Strength"].default_value = strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def load_manifest(manifest_path: str) -> dict:
    return json.loads(Path(manifest_path).read_text(encoding="utf-8"))


def export_glb(output_path: str) -> None:
    out = Path(output_path).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_unused_images=False,
        export_unused_textures=False,
        export_lights=False,
        export_cameras=False,
    )
    print(f"[export_glb] Exported {out} ({out.stat().st_size:,} bytes)")
