"""
Download verified CC0 Poly Haven interior furniture, books, indoor botanicals,
and soft-surface fabric textures for the Little Steps daycare interior GLBs.

Usage:
    python -u scripts/assets/fetch_cc0_interior_assets.py --cache-dir "<path>"
"""

from __future__ import annotations

import argparse
from pathlib import Path
import json
import os
import sys

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from fetch_cc0_assets import (  # noqa: E402
    download_gltf_bundle,
    download_texture_set,
)

INTERIOR_MODEL_SLUGS: dict[str, str] = {
    "Sofa_01": "1k",
    "Ottoman_01": "1k",
    "SchoolChair_01": "1k",
    "SchoolDesk_01": "1k",
    "round_wooden_table_01": "1k",
    "wooden_display_shelves_01": "1k",
    "book_encyclopedia_set_01": "1k",
    "wooden_stool_02": "1k",
    "calathea_orbifolia_01": "1k",
    "potted_plant_02": "1k",
    "throw_pillows_01": "1k",
    "rubber_duck_toy": "1k",
    "wall_clock": "1k",
    "standing_picture_frame_01": "1k",
}

INTERIOR_TEXTURE_SPECS: dict[str, str] = {
    "caban": "1k",
    "curly_teddy_natural": "1k",
    "cotton_jersey": "1k",
}


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Fetch verified Poly Haven CC0 interior models & textile maps."
    )
    parser.add_argument(
        "--cache-dir",
        default=os.environ.get("LITTLE_STEPS_ASSET_CACHE", "scripts/assets/.cache"),
        help="Shared scratch cache directory containing ph_assets.",
    )
    args = parser.parse_args()
    cache_dir = Path(args.cache_dir).resolve()
    cache_dir.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, dict] = {"models": {}, "textures": {}}

    for slug, res in INTERIOR_MODEL_SLUGS.items():
        print(f"[interior model] Fetching {slug} ({res})...", flush=True)
        manifest["models"][slug] = download_gltf_bundle(slug, res, cache_dir)
        mb = manifest["models"][slug]["raw_total_bytes"] / (1024 * 1024)
        print(f"   -> {mb:.2f} MB", flush=True)

    for slug, res in INTERIOR_TEXTURE_SPECS.items():
        print(f"[interior texture] Fetching {slug} ({res})...", flush=True)
        manifest["textures"][slug] = download_texture_set(slug, res, cache_dir)
        mb = manifest["textures"][slug]["raw_total_bytes"] / (1024 * 1024)
        print(f"   -> {mb:.2f} MB", flush=True)

    out_path = cache_dir / "interior_manifest.json"
    out_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"[interior manifest] Saved {out_path}", flush=True)


if __name__ == "__main__":
    main()
