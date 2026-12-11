# Little Steps — 3D Asset & Optimization Pipeline

This document records the reproducible Phase 1A pipeline used to source CC0 textures/foliage, author contemporary architectural and playground GLB assets in headless Blender, and optimize geometry and textures for the persistent WebGL campus stage.

---

## 1. Toolchain Versions

- **Blender**: `5.1.1` (`C:\Program Files\Blender Foundation\Blender 5.1\blender.exe`), bundled `io_scene_gltf2` exporter
- **glTF Optimizer**: `@gltf-transform/cli` `4.5.1` (Node.js `v24.14.1`)
- **Python Sourcing**: Python `3.14.3` standard library (`scripts/assets/fetch_cc0_assets.py`)
- **WebGL Runtime**: `three@0.187.0`, `@react-three/fiber@9.8.2`, `@react-three/drei@10.7.9`

---

## 2. Reproducible Pipeline Scripts (`scripts/assets/`)

All pipeline logic lives under `scripts/assets/` and can be executed end-to-end with:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/assets/run_pipeline.ps1
```

| File | Responsibility |
|---|---|
| `scripts/assets/fetch_cc0_assets.py` | Downloads Poly Haven CC0 glTF foliage kits and 2K/1K PBR texture sets into scratch cache and emits `manifest.json` with URLs, licenses, and byte counts. |
| `scripts/assets/blender_utils.py` | Shared `bmesh` architectural box/cylinder builders, real-world meter box UVs (`apply_world_box_uv`), angle-weighted edge bevels (`ArchBevel`), glTF 2.0 `Principled BSDF` PBR wiring, custom `glTF Material Output` AO node group, alpha-blend architectural glass, emissive materials, and GLB export settings. |
| `scripts/assets/build_daycare_campus.py` | Authors the contemporary 2-story timber-and-glass pavilion, cantilevered zinc roofs, oak entrance soffit slats, bronze curtain walls, interior reading tables, pendant globes (`Pendant_Globe_*`), entrance cove (`Canopy_Evening_LinearLight`), bollard fixtures (`Path_Bollard_Light_*`), East timber veranda, courtyard pavers, and contoured meadow ground. |
| `scripts/assets/build_timber_playground.py` | Authors the sunken west-courtyard safety mulch play court, planted grass berm, brushed stainless-steel slide, connected Robinia timber play decks with suspended bridge, climbing ramp, twin swing portal (`SwingSeat_A`, `SwingSeat_B`), and oak agility stumps. |
| `scripts/assets/build_vegetation_kit.py` | Imports Poly Haven CC0 botanical glTFs, clears parent transforms, joins multi-part specimens cleanly into 5 grounded `(0, 0, 0)` real-meter-scale meshes (`Tree_Jacaranda`, `Tree_SmallCanopy`, `Plant_Shrub`, `Plant_Fern`, `Landscape_MossRock`), and applies ratio-based `DECIMATE` modifiers. |
| `scripts/assets/run_pipeline.ps1` | Orchestrates fetch -> Blender builds (`--background --factory-startup`) -> `@gltf-transform/cli optimize` -> byte-size verification report. |

---

## 3. Coordinate System, Scale & UV Workflow

- **Units & Axes**: All scenes are authored in real-world meters (`1 unit = 1m`) in Blender Z-up space and exported via `export_yup=True`, yielding Y-up Three.js coordinates (`(X_blender, Z_blender, -Y_blender)`).
- **Playground Coordinate Alignment**: `timber-playground.glb` is authored directly in world-aligned West Courtyard coordinates (`X: -12.2..-3.14m`, `Z: -0.4..7.23m` in glTF space), allowing both hero GLBs to mount cleanly at `[0, 0, 0]` without ad-hoc offset tuning in application components.
- **Botanical Normalization**: Every foliage specimen in `campus-vegetation.glb` has its base centered at `[0, 0, 0]` (`minY = 0` in glTF) so `CampusVegetation.tsx` can place multiple instances naturally across terrain elevations.
- **UV Projection**: `apply_world_box_uv()` projects face loops in world meters (`1.2m–3.2m` tile scale depending on surface), keeping timber slats, plank grain, plaster, and concrete consistent across mixed architectural dimensions.
- **Ambient Occlusion Hygiene**: Baked AO maps are connected strictly through Blender's custom `glTF Material Output` -> `Occlusion` socket when `use_ao=True` (`Mat_Warm_LimePlaster`, `Mat_Cedar_Cladding`, `Mat_Arch_Concrete`, `Mat_Safety_BarkMulch`, `Mat_Timber_Decking`), avoiding multiplicative double-darkening with runtime Three.js `<ContactShadows>` and hemisphere/environment lighting.

---

## 4. Blender Export & Optimization Settings

### Blender glTF 2.0 Export (`export_glb`)
```python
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
```

### `@gltf-transform/cli 4.5.1` Compression Commands

Because `@gltf-transform/cli optimize` enables scene flattening (`--flatten`), mesh joining (`--join`), and GPU instancing (`--instance`) by default, those flags are explicitly disabled (`false`) so individual animated and queryable named nodes remain intact (notably `SwingSeat_A`, `SwingSeat_B`, `Pendant_Globe_*`, `Path_Bollard_Light_*`, `Canopy_Evening_LinearLight`, `*_Glass`, and all five `campus-vegetation.glb` prototypes).

Note on `--palette`: `@gltf-transform/cli optimize` consolidated small untextured uniform materials in `daycare-campus.glb` into palette materials (`PaletteMaterial001`–`PaletteMaterial006`). Consequently, runtime R3F traversal matches animated lighting fixtures and architectural glass deterministically by node/mesh name prefixes rather than relying solely on raw Blender material names.

Exact CLI arguments run per asset:

```powershell
# Daycare Campus (2K architectural PBR maps preserved)
npx --yes @gltf-transform/cli optimize daycare-campus-raw.glb public/models/campus/daycare-campus.glb `
  --compress draco --texture-compress webp --texture-size 2048 `
  --flatten false --join false --simplify false --instance false --prune true --prune-solid-textures false

# Timber Playground (1K courtyard/play surface PBR maps)
npx --yes @gltf-transform/cli optimize timber-playground-raw.glb public/models/playground/timber-playground.glb `
  --compress draco --texture-compress webp --texture-size 1024 `
  --flatten false --join false --simplify false --instance false --prune true --prune-solid-textures false

# Campus Vegetation Kit (512px foliage & rock maps for balanced payload)
npx --yes @gltf-transform/cli optimize campus-vegetation-raw.glb public/models/campus/campus-vegetation.glb `
  --compress draco --texture-compress webp --texture-size 512 `
  --flatten false --join false --simplify false --instance false --prune true --prune-solid-textures false
```

### Texture Compression Note (`WebP` vs `KTX2 / Basis`)
- **Status**: `KTX-Software` (`toktx` CLI) is not installed on the build host, so `--texture-compress ktx2` could not be executed locally without external GPU encoder tooling.
- **Implemented Alternative**: All textures inside the three GLBs are compressed using **`EXT_texture_webp`** (`--texture-compress webp`), which Three.js `GLTFLoader` decodes natively across Chromium, Firefox, and Safari, paired with **`KHR_draco_mesh_compression`**.
- **Runtime Ready**: `three@0.187.0`'s official `basis_transcoder.js` and `basis_transcoder.wasm` are already staged under `public/decoders/basis/` alongside `public/decoders/draco/` so enabling `--texture-compress ktx2` on a CI or workstation runner with `toktx` requires zero runtime code changes.

---

## 5. Multi-Tier LOD Assets, Fallback Render & Final Sizes

| Output Asset | Raw Source Tri/File | Optimized File | Size (bytes) | Size (MB / KB) | Target Tier & Texture Cap |
|---|---|---|---:|---:|---|
| `public/models/campus/daycare-campus-high.glb` | `daycare-campus-raw.glb` (`49.53 MB`) | Draco + WebP | 6,049,580 | 6.05 MB | Tier 1 High (`2048px`) |
| `public/models/campus/daycare-campus-medium.glb` | `daycare-campus-medium-raw.glb` (`49.38 MB`) | Draco + WebP | 2,618,576 | 2.62 MB | Tier 2 Balanced (`1024px`) |
| `public/models/campus/daycare-campus-low.glb` | `daycare-campus-low-raw.glb` (`49.19 MB`) | Draco + WebP | 765,828 | 765.83 KB | Tier 3 Mobile (`512px`) |
| `public/models/interior/daycare-interior-high.glb` | `daycare-interior-raw.glb` (`44.12 MB`) | Draco + WebP | 4,005,472 | 4.01 MB | Tier 1 High Lazy-Loaded (`1024px`) |
| `public/models/interior/daycare-interior-medium.glb` | `daycare-interior-medium-raw.glb` (`40.5 MB`) | Draco + WebP | 1,516,976 | 1.52 MB | Tier 2 Balanced Lazy-Loaded (`512px`) |
| `public/models/interior/daycare-interior-low.glb` | `daycare-interior-low-raw.glb` (`37.64 MB`) | Draco + WebP | 1,287,508 | 1.29 MB | Tier 3 Mobile Lazy-Loaded (`512px`) |
| `public/models/playground/timber-playground-high.glb` | 33.25 MB raw (`11,600` tris) | Draco + WebP | 2,564,888 | 2.56 MB | Tier 1 High (`1024px`) |
| `public/models/playground/timber-playground-medium.glb` | `timber-playground-medium-raw.glb` (`8,424` tris) | Draco + WebP | 709,648 | 709.65 KB | Tier 2 Balanced (`512px`) |
| `public/models/playground/timber-playground-low.glb` | `timber-playground-low-raw.glb` (`6,940` tris) | Draco + WebP | 704,424 | 704.42 KB | Tier 3 Mobile (`512px`) |
| `public/models/campus/campus-vegetation.glb` | 30.36 MB raw (`118,301` tris) | Draco + WebP | 2,667,460 | 2.67 MB | Tier 1 & Tier 2 (`512px`) |
| `public/models/campus/campus-vegetation-low.glb` | `campus-vegetation-low-raw.glb` (`50,093` tris) | Draco + WebP | 1,202,336 | 1.20 MB | Tier 3 Mobile (`256px`) |
| `public/images/experience/campus-fallback.webp` | Blender EEVEE `1920×1080` render | WebP (`1600×900`) | 169,612 | 169.6 KB | Static / Reduced-Motion / Recovery |
| `public/images/experience/campus-fallback.avif` | Blender EEVEE `1920×1080` render | AVIF (`1600×900`) | 145,416 | 145.4 KB | Responsive high-efficiency fallback |

- **Initial Hero Payload (before Interior lazy-load)**: Tier 1 High `11.28 MB`, Tier 2 Balanced `6.00 MB`, Tier 3 Mobile `2.67 MB`.
- **Full Interior Lazy-Load Addition (once scroll passes initial hero)**: Tier 1 `+4.01 MB`, Tier 2 `+1.52 MB`, Tier 3 `+1.29 MB`.

---

## 6. Local Decoder Paths (`public/decoders/`)

- **Draco path configured in React Three Fiber**: `/decoders/draco/`
  - `public/decoders/draco/draco_decoder.js` (`512,465` B)
  - `public/decoders/draco/draco_decoder.wasm` (`192,420` B)
  - `public/decoders/draco/draco_wasm_wrapper.js` (`58,456` B)
- **Basis / KTX2 path staged**: `/decoders/basis/`
  - `public/decoders/basis/basis_transcoder.js` (`57,529` B)
  - `public/decoders/basis/basis_transcoder.wasm` (`527,333` B)
