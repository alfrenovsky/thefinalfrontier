#!/usr/bin/env python3
"""
Downloads Quest-2-friendly equirectangular Milky Way & planetary textures
into public/assets/textures/.

Uses NASA Scientific Visualization Studio (SVS) Deep Star Maps 2020
(public domain) for the Milky Way backdrop, and Solar System Scope / NASA
2K maps for planets (resized if larger than target width).
"""

from __future__ import annotations

import io
from pathlib import Path

import requests
from PIL import Image

TEX_DIR = Path("public/assets/textures")
TEX_DIR.mkdir(parents=True, exist_ok=True)

ASSETS = {
    # Equirectangular Milky Way sky map (CC BY 4.0, Quest-2-friendly 2K JPEG)
    "milkyway.jpg": (
        "https://www.solarsystemscope.com/textures/download/2k_stars_milky_way.jpg",
        2048,
    ),
    # Solar System Scope CC BY 4.0 equirectangular planet textures (NASA/USGS derived)
    "sun.jpg": ("https://www.solarsystemscope.com/textures/download/2k_sun.jpg", 1024),
    "mercury.jpg": ("https://www.solarsystemscope.com/textures/download/2k_mercury.jpg", 1024),
    "venus.jpg": ("https://www.solarsystemscope.com/textures/download/2k_venus_surface.jpg", 1024),
    "earth.jpg": ("https://www.solarsystemscope.com/textures/download/2k_earth_daymap.jpg", 2048),
    "earth_night.jpg": ("https://www.solarsystemscope.com/textures/download/2k_earth_nightmap.jpg", 2048),
    "earth_clouds.jpg": ("https://www.solarsystemscope.com/textures/download/2k_earth_clouds.jpg", 2048),
    "moon.jpg": ("https://www.solarsystemscope.com/textures/download/2k_moon.jpg", 1024),
    "mars.jpg": ("https://www.solarsystemscope.com/textures/download/2k_mars.jpg", 1024),
    "jupiter.jpg": ("https://www.solarsystemscope.com/textures/download/2k_jupiter.jpg", 2048),
    "saturn.jpg": ("https://www.solarsystemscope.com/textures/download/2k_saturn.jpg", 2048),
    "uranus.jpg": ("https://www.solarsystemscope.com/textures/download/2k_uranus.jpg", 1024),
    "neptune.jpg": ("https://www.solarsystemscope.com/textures/download/2k_neptune.jpg", 1024),
}


def fetch_and_save(filename: str, url: str, max_width: int) -> None:
    dest = TEX_DIR / filename
    if dest.exists() and dest.stat().st_size > 10_000:
        print(f"Skipping {filename} (already exists)")
        return

    print(f"Downloading {filename} from {url} ...")
    try:
        resp = requests.get(url, timeout=60, headers={"User-Agent": "SpaceVRExplorer/0.1"})
        resp.raise_for_status()
        img = Image.open(io.BytesIO(resp.content)).convert("RGB")
        if img.width > max_width:
            ratio = max_width / img.width
            img = img.resize((max_width, int(img.height * ratio)), Image.Resampling.LANCZOS)
        img.save(dest, "JPEG", quality=86, optimize=True)
        print(f"  saved {dest} ({img.width}x{img.height}, {dest.stat().st_size // 1024} KB)")
    except Exception as exc:
        print(f"  WARNING: failed to fetch {filename}: {exc}")


def main() -> None:
    for filename, (url, max_w) in ASSETS.items():
        fetch_and_save(filename, url, max_w)
    print("Texture fetch complete.")


if __name__ == "__main__":
    main()
