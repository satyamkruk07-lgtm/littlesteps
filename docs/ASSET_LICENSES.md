# Little Steps — 3D Asset & Decoder Attribution Inventory

All external 3D models, PBR texture maps, and runtime decoder libraries bundled with the Little Steps Phase 1 homepage are verified under permissive open licenses (`CC0 1.0 Universal` for creative assets, `MIT` for Three.js/Draco/Basis runtime libraries). Custom architectural and playground meshes authored via headless Blender Python scripts are repository-original project assets.

---

## 1. Runtime Decoders (`public/decoders/`)

| File Path | Upstream Package / Source | Purpose | License | Size (bytes) |
|---|---|---|---|---:|
| `public/decoders/draco/draco_decoder.js` | `three@0.187.0` (`examples/jsm/libs/draco/gltf/`) | Local Draco geometry decompression fallback | Apache 2.0 / MIT | 512,465 |
| `public/decoders/draco/draco_decoder.wasm` | `three@0.187.0` (`examples/jsm/libs/draco/gltf/`) | Local Draco WASM geometry decoder | Apache 2.0 / MIT | 192,420 |
| `public/decoders/draco/draco_wasm_wrapper.js` | `three@0.187.0` (`examples/jsm/libs/draco/gltf/`) | Draco WASM loader glue | Apache 2.0 / MIT | 58,456 |
| `public/decoders/basis/basis_transcoder.js` | `three@0.187.0` (`examples/jsm/libs/basis/`) | Local KTX2 / Basis Universal transcoder glue | Apache 2.0 / MIT | 57,529 |
| `public/decoders/basis/basis_transcoder.wasm` | `three@0.187.0` (`examples/jsm/libs/basis/`) | Local KTX2 / Basis Universal WASM transcoder | Apache 2.0 / MIT | 527,333 |

No external CDN requests are made at runtime for decoder binaries (`useGLTF.setDecoderPath("/decoders/draco/")`).

---

## 2. External Botanical & Landscape 3D Assets (`Poly Haven`)

Fetched cleanly via `scripts/assets/fetch_cc0_assets.py` from official Poly Haven endpoints (`api.polyhaven.com` / `dl.polyhaven.org`). All five assets are dedicated to the public domain under **CC0 1.0 Universal** (`https://creativecommons.org/publicdomain/zero/1.0/`).

| Exported Node (`campus-vegetation.glb`) | Source Asset Name (`slug`) | Official Source URL | License | Downloaded Bundle | Raw Size (bytes) | Modifications Applied in Blender + glTF-Transform |
|---|---|---|---|---|---:|---|
| `Tree_Jacaranda` | Jacaranda Tree (`jacaranda_tree`) | `https://polyhaven.com/a/jacaranda_tree` | CC0 1.0 Universal | `jacaranda_tree_1k.gltf` + `.bin` + `diff`/`nor_gl`/`arm` 1K JPGs | 214,609,299 | Grounded bounding box origin `(0, 0, 0)`, normalized height to `6.6m`, collapsed hierarchy into multi-primitive mesh, decimated canopy geometry (`LOD_Decimate` target 22k tris), WebP `512` textures + Draco compression. |
| `Tree_SmallCanopy` | Tree Small 02 (`tree_small_02`) | `https://polyhaven.com/a/tree_small_02` | CC0 1.0 Universal | `tree_small_02_1k.gltf` + `.bin` + `diff`/`nor_gl`/`arm` 1K JPGs | 100,974,143 | Selected after evaluating `pine_tree_01` (`~913 MB` raw pine needle dataset caused multi-million-triangle collapse stalls). Grounded to `(0, 0, 0)`, scaled to `5.4m`, decimated (`target_tris: 15000`), WebP `512` + Draco. |
| `Plant_Shrub` | Shrub 02 (`shrub_02`) | `https://polyhaven.com/a/shrub_02` | CC0 1.0 Universal | `shrub_02_1k.gltf` + `.bin` + `diff`/`nor_gl`/`arm` 1K JPGs | 1,966,425 | Grounded to `(0, 0, 0)`, normalized to `1.15m`, decimated (`target_tris: 2400`), WebP `512` + Draco. |
| `Plant_Fern` | Fern 02 (`fern_02`) | `https://polyhaven.com/a/fern_02` | CC0 1.0 Universal | `fern_02_1k.gltf` + `.bin` + `diff`/`nor_gl`/`arm` 1K JPGs | 1,146,361 | Grounded to `(0, 0, 0)`, normalized to `0.65m`, decimated (`target_tris: 1800`), WebP `512` + Draco. Used both on courtyard planting beds and subtle `ForegroundDepthLayer` peripheral accents. |
| `Landscape_MossRock` | Rock Moss Set 01 (`rock_moss_set_01`) | `https://polyhaven.com/a/rock_moss_set_01` | CC0 1.0 Universal | `rock_moss_set_01_1k.gltf` + `.bin` + `diff`/`nor_gl`/`rough` 1K JPGs | 1,937,065 | Grounded to `(0, 0, 0)`, normalized to `0.68m`, decimated (`target_tris: 2600`), WebP `512` + Draco. |

### Evaluated Candidate Excluded From Bundle
- `pine_tree_01` (`https://polyhaven.com/a/pine_tree_01`, CC0 1.0 Universal): Evaluated during sourcing, but its 1K glTF binary payload exceeded practical headless decimation and bundle budgets. Replaced with verified CC0 alternatives `tree_small_02` and `shrub_02` to preserve realistic foliage diversity within the `8–12 MB` total scene budget.

---

## 3. External PBR Architectural & Landscape Textures (`Poly Haven`)

All seven PBR texture sets were downloaded via `scripts/assets/fetch_cc0_assets.py` under **CC0 1.0 Universal** and embedded as WebP textures inside `daycare-campus.glb` and `timber-playground.glb`. Maps fetched per material: `Diffuse` (sRGB), `nor_gl` (Non-Color tangent normal), `Rough` (Non-Color roughness), and `AO` (ambient occlusion packed into the glTF `occlusionTexture` slot where indicated).

| Material Target | Source Asset Name (`slug`) | Official Source URL | License | Source Res | Target Max GLB Res | Raw JPG Set (bytes) | Usage |
|---|---|---|---|---|---|---:|---|
| `Mat_Warm_LimePlaster` | Clay Plaster (`clay_plaster`) | `https://polyhaven.com/a/clay_plaster` | CC0 1.0 Universal | `2k` | `2048` | 7,479,257 | Contemporary insulated exterior structural walls & upper west core (`use_ao=True`). |
| `Mat_Nordic_Oak` / `Mat_Robinia_Timber` | Fine Grained Wood (`fine_grained_wood`) | `https://polyhaven.com/a/fine_grained_wood` | CC0 1.0 Universal | `2k` | `2048` / `1024` | 5,415,191 | Canopy acoustic ceiling soffit slats, brise-soleil vertical sunshades, interior reading tables, hardwood Robinia playground structure & railings. |
| `Mat_Cedar_Cladding` / `Mat_Timber_Decking` | Brown Planks 09 (`brown_planks_09`) | `https://polyhaven.com/a/brown_planks_09` | CC0 1.0 Universal | `2k` | `2048` / `1024` | 7,087,598 | Upper cantilevered studio timber cladding, east terrace veranda decking, and playground elevated play decks (`use_ao=True`). |
| `Mat_Arch_Concrete` / `Mat_Playground_Curb` | Brushed Concrete 03 (`brushed_concrete_03`) | `https://polyhaven.com/a/brushed_concrete_03` | CC0 1.0 Universal | `2k` | `2048` / `1024` | 13,507,165 | Architectural pavilion plinth, walkway stepping slabs, low garden seat-walls, and precast playground coping curbs (`use_ao=True` on campus). |
| `Mat_Courtyard_Pavers` | Cobblestone Floor 07 (`cobblestone_floor_07`) | `https://polyhaven.com/a/cobblestone_floor_07` | CC0 1.0 Universal | `1k` | `2048` (capped at source `1k`) | 1,533,592 | Entry forecourt arrival plaza and east courtyard walkway. |
| `Mat_Meadow_Grass` / `Mat_Berm_Grass` | Leafy Grass (`leafy_grass`) | `https://polyhaven.com/a/leafy_grass` | CC0 1.0 Universal | `1k` | `2048` / `1024` | 4,229,130 | Sculpted landscaped meadow terrain (`Campus_Meadow_Ground`) and planted playground embankment berm (`Playground_Grass_Berm`). |
| `Mat_Safety_BarkMulch` | Bark Brown 02 (`bark_brown_02`) | `https://polyhaven.com/a/bark_brown_02` | CC0 1.0 Universal | `1k` | `1024` | 2,527,747 | Organic playground impact safety bark/mulch court (`use_ao=True`). |

---

## 4. Custom Repository-Authored Architectural & Interior Meshes

| Deliverable | Generating Script | Notes |
|---|---|---|
| `public/models/campus/daycare-campus-*.glb` | `scripts/assets/build_daycare_campus.py` | Project-original contemporary two-story timber-and-glass daycare pavilion, glazed west reading corner bay, open `2.1m` entrance sliding portal, veranda terrace, courtyard paving slabs, acoustic resting screen, pendant lighting globes, and path bollards. |
| `public/models/interior/daycare-interior-*.glb` | `scripts/assets/build_daycare_interior.py` | Six furnished architectural interior zones: Reception & Cubby Lockers, Reading & Storytelling Corner (nordic timber bench, bouclé rug, bookshelves), Bright Classroom (tables, child chairs, shelving), Children's Activity Studio (easels, prep desk, kinetic mobile), Indoor Play Area (balance beam, tactile blocks, play mat), and Quiet Rest Nook (slatted oak cots, folded quilts, wall sconces). |
| `public/models/playground/timber-playground-*.glb` | `scripts/assets/build_timber_playground.py` | Project-original Robinia hardwood multi-level play decks, suspended plank bridge, embankment stainless-steel slide, twin A-portal swing bay (`SwingSeat_A`, `SwingSeat_B`), climbing ramp, and stepping-stump agility trail. |

---

## 5. External Interior Props & Soft Textile Maps (`Poly Haven · CC0 1.0 Universal`)

Embedded inside `public/models/interior/daycare-interior-*.glb` via `scripts/assets/fetch_cc0_interior_assets.py` (strictly excluding unused downloads):

| Prop / Material Target | Source Slug | Official Source URL | License | Usage in Interior Pavilion |
|---|---|---|---|---|
| `Classroom_Chair_*` | School Chair (`SchoolChair_01`) | `https://polyhaven.com/a/SchoolChair_01` | CC0 1.0 Universal | Scaled to `0.62m` preschool seat height around round classroom tables. |
| `Classroom_Table_*` | Round Wooden Table (`round_wooden_table_01`) | `https://polyhaven.com/a/round_wooden_table_01` | CC0 1.0 Universal | Scaled to `0.54m` child-height classroom activity tables. |
| `Activity_Craft_Desk` | School Desk (`SchoolDesk_01`) | `https://polyhaven.com/a/SchoolDesk_01` | CC0 1.0 Universal | Studio prep bench paired with solid wooden stools (`wooden_stool_02`). |
| `Classroom_Supply_Shelf` | Wooden Display Shelves (`wooden_display_shelves_01`) | `https://polyhaven.com/a/wooden_display_shelves_01` | CC0 1.0 Universal | Open classroom shelving displaying book sets. |
| `Reading_Books_*` | Encyclopedia Book Set (`book_encyclopedia_set_01`) | `https://polyhaven.com/a/book_encyclopedia_set_01` | CC0 1.0 Universal | Hardcover book rows stocked inside Reading Corner shelves & front display stand. |
| `Reception_Planter_Calathea`, `Classroom_Atrium_Plant` | Calathea (`calathea_orbifolia_01`), Potted Plant 02 (`potted_plant_02`) | `https://polyhaven.com/a/calathea_orbifolia_01`, `https://polyhaven.com/a/potted_plant_02` | CC0 1.0 Universal | Biophilic indoor greenery beside Reception counter and East atrium glazing. |
| `Reception_Wall_Clock`, `Reception_Desk_Frame` | Wall Clock (`wall_clock`), Standing Picture Frame (`standing_picture_frame_01`) | `https://polyhaven.com/a/wall_clock`, `https://polyhaven.com/a/standing_picture_frame_01` | CC0 1.0 Universal | Arrival wall timepiece and welcome reception desktop detail. |
| `Play_Mat_DuckToy` | Rubber Duck Toy (`rubber_duck_toy`) | `https://polyhaven.com/a/rubber_duck_toy` | CC0 1.0 Universal | Small tactile play prop resting on Indoor Play woven mat. |
| `Mat_Rug_Reading`, `Mat_Rug_Play` / `Mat_Quilt_*` | Curly Teddy Natural (`curly_teddy_natural`), Cotton Jersey (`cotton_jersey`) | `https://polyhaven.com/a/curly_teddy_natural`, `https://polyhaven.com/a/cotton_jersey` | CC0 1.0 Universal | Plush bouclé reading rug, woven sage play mat, linen resting mattresses & folded quilts. |

### Evaluated Asset Gap (Intentionally Omitted)
- **3D Human Child & Caregiver Characters**: Evaluated CC0 rigged options (`human-base.blend`, `Quaternius-human-packs.blend`, `Quaternius-Modular-women.blend` from `mesh2motion-assets`). Visual Blender renders showed faceless crash-test mannequins or faceted flat-shaded low-poly characters, conflicting with the prompt's styling standards. No suitable high-quality stylized CC0 child/caregiver character pack was available, so placeholder human characters were intentionally omitted.
