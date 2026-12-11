"""
Download verified CC0 botanical GLTF models and architectural PBR textures from Poly Haven.
Stores raw assets in a working cache directory and records exact source metadata in manifest.json.

Usage:
    python -u scripts/assets/fetch_cc0_assets.py --cache-dir "<path>"
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
import socket
import time
import urllib.error
import urllib.request
from pathlib import Path

USER_AGENT = "LittleStepsAssetPipeline/1.0 (+https://littlesteps.local)"

MODEL_SLUGS: dict[str, str] = {
    "jacaranda_tree": "1k",
    "tree_small_02": "1k",
    "shrub_02": "1k",
    "fern_02": "1k",
    "rock_moss_set_01": "1k",
}

TEXTURE_SPECS: dict[str, str] = {
    # 2K Hero Architectural Surfaces
    "clay_plaster": "2k",
    "fine_grained_wood": "2k",
    "brown_planks_09": "2k",
    "brushed_concrete_03": "2k",
    # 1K Courtyard & Playground Ground Surfaces
    "cobblestone_floor_07": "1k",
    "leafy_grass": "1k",
    "bark_brown_02": "1k",
}

MAP_KEYS = ("Diffuse", "nor_gl", "Rough", "AO")

# Avoid 20s per-request IPv6 SYN stall on Windows networks where IPv6 routes blackhole.
_ORIG_GETADDRINFO = socket.getaddrinfo


def _ipv4_first_getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    try:
        return _ORIG_GETADDRINFO(host, port, socket.AF_INET, type, proto, flags)
    except OSError:
        return _ORIG_GETADDRINFO(host, port, family, type, proto, flags)


socket.getaddrinfo = _ipv4_first_getaddrinfo


def fetch_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_file(url: str, dest: Path) -> int:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return dest.stat().st_size

    last_err: Exception | None = None
    for attempt in range(1, 4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = resp.read()
            tmp = dest.with_suffix(dest.suffix + ".part")
            tmp.write_bytes(data)
            tmp.replace(dest)
            return len(data)
        except (urllib.error.URLError, OSError, TimeoutError) as err:
            last_err = err
            time.sleep(attempt * 1.5)
    raise RuntimeError(f"Failed downloading {url}: {last_err}")


def download_gltf_bundle(slug: str, res: str, cache_dir: Path) -> dict:
    info = fetch_json(f"https://api.polyhaven.com/info/{slug}")
    files = fetch_json(f"https://api.polyhaven.com/files/{slug}")
    gltf_entry = files["gltf"][res]["gltf"]
    base_dir = cache_dir / "models" / slug

    main_url: str = gltf_entry["url"]
    main_filename = Path(main_url).name
    main_path = base_dir / main_filename
    total_bytes = download_file(main_url, main_path)

    includes: dict[str, dict] = gltf_entry.get("include", {})
    tasks: list[tuple[str, Path, str]] = []
    for rel_path, meta in includes.items():
        tasks.append((meta["url"], base_dir / rel_path, rel_path))

    with ThreadPoolExecutor(max_workers=2) as pool:
        sizes = list(pool.map(lambda item: download_file(item[0], item[1]), tasks))
    total_bytes += sum(sizes)

    return {
        "slug": slug,
        "name": info.get("name", slug),
        "license": "CC0 1.0 Universal",
        "source_url": f"https://polyhaven.com/a/{slug}",
        "resolution": res,
        "format": "glTF 2.0",
        "entrypoint": str(main_path),
        "included_files": [t[2] for t in tasks],
        "raw_total_bytes": total_bytes,
    }


def download_texture_set(slug: str, res: str, cache_dir: Path) -> dict:
    info = fetch_json(f"https://api.polyhaven.com/info/{slug}")
    files = fetch_json(f"https://api.polyhaven.com/files/{slug}")
    tex_dir = cache_dir / "textures" / slug

    map_tasks: list[tuple[str, str, Path, str]] = []
    for map_key in MAP_KEYS:
        if map_key not in files or res not in files[map_key]:
            continue
        res_block = files[map_key][res]
        ext = "jpg" if "jpg" in res_block else "png"
        url = res_block[ext]["url"]
        out_path = tex_dir / Path(url).name
        map_tasks.append((map_key, url, out_path, ext))

    with ThreadPoolExecutor(max_workers=2) as pool:
        sizes = list(pool.map(lambda item: download_file(item[1], item[2]), map_tasks))

    maps_downloaded: dict[str, dict] = {}
    for (map_key, url, out_path, ext), size in zip(map_tasks, sizes):
        maps_downloaded[map_key] = {
            "url": url,
            "file": str(out_path),
            "bytes": size,
            "format": ext,
        }

    return {
        "slug": slug,
        "name": info.get("name", slug),
        "license": "CC0 1.0 Universal",
        "source_url": f"https://polyhaven.com/a/{slug}",
        "resolution": res,
        "maps": maps_downloaded,
        "raw_total_bytes": sum(sizes),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch verified Poly Haven CC0 assets.")
    parser.add_argument(
        "--cache-dir",
        default=os.environ.get("LITTLE_STEPS_ASSET_CACHE", "scripts/assets/.cache"),
        help="Directory to store downloaded raw source assets.",
    )
    args = parser.parse_args()
    cache_dir = Path(args.cache_dir).resolve()
    cache_dir.mkdir(parents=True, exist_ok=True)

    manifest: dict[str, dict] = {"models": {}, "textures": {}}

    for slug, res in MODEL_SLUGS.items():
        print(f"[model] Fetching {slug} ({res})...", flush=True)
        manifest["models"][slug] = download_gltf_bundle(slug, res, cache_dir)
        print(f"   -> {manifest['models'][slug]['raw_total_bytes'] / (1024 * 1024):.2f} MB", flush=True)

    for slug, res in TEXTURE_SPECS.items():
        print(f"[texture] Fetching {slug} ({res})...", flush=True)
        manifest["textures"][slug] = download_texture_set(slug, res, cache_dir)
        print(f"   -> {manifest['textures'][slug]['raw_total_bytes'] / (1024 * 1024):.2f} MB", flush=True)

    manifest_path = cache_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Saved asset manifest to {manifest_path}", flush=True)


if __name__ == "__main__":
    main()
