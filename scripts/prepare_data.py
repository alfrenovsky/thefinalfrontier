#!/usr/bin/env python3
"""
Downloads the open HYG star catalog (Hipparcos / Yale Bright Star / Gliese)
and packs it into:
  - public/assets/stars.bin       (interleaved Float32: x, y, z, mag, bv)
  - public/assets/named_stars.json (curated list of named bright/nearby stars)

Coordinates are J2000 equatorial Cartesian in parsecs.
"""

from __future__ import annotations

import csv
import gzip
import io
import json
import math
import struct
from pathlib import Path

import requests

OUT_DIR = Path("public/assets")
OUT_DIR.mkdir(parents=True, exist_ok=True)

# Official Astronexus direct downloads (HYG v4.2 primary, v4.1 fallback)
HYG_URLS = [
    "https://www.astronexus.com/downloads/catalogs/hygdata_v42.csv.gz",
    "https://www.astronexus.com/downloads/catalogs/hygdata_v41.csv.gz",
]

MAX_DIST_PC = 350.0  # Keep dense local & naked-eye neighborhood for fast Quest 2 loading


def download_hyg_text() -> str:
    last_err = None
    for url in HYG_URLS:
        try:
            print(f"Fetching HYG catalog from {url} ...")
            resp = requests.get(url, timeout=60)
            resp.raise_for_status()
            if url.endswith(".gz"):
                return gzip.decompress(resp.content).decode("utf-8", errors="replace")
            return resp.text
        except Exception as exc:
            print(f"  failed: {exc}")
            last_err = exc
    raise RuntimeError(f"Could not download HYG catalog from any source: {last_err}")


def main() -> None:
    text = download_hyg_text()
    reader = csv.DictReader(io.StringIO(text))

    packed = bytearray()
    named_stars: list[dict] = []
    star_count = 0

    for row in reader:
        try:
            x = float(row.get("x", ""))
            y = float(row.get("y", ""))
            z = float(row.get("z", ""))
            mag = float(row.get("mag", ""))
        except ValueError:
            continue

        if not (math.isfinite(x) and math.isfinite(y) and math.isfinite(z) and math.isfinite(mag)):
            continue

        proper = (row.get("proper") or "").strip()
        if proper.lower() == "sol":
            continue

        dist = math.sqrt(x * x + y * y + z * z)
        # Keep all named stars, bright naked-eye stars, or stars within MAX_DIST_PC
        if dist > MAX_DIST_PC and mag > 6.5 and not proper:
            continue

        try:
            bv = float(row.get("ci", "") or 0.65)
        except ValueError:
            bv = 0.65
        if not math.isfinite(bv):
            bv = 0.65

        packed.extend(struct.pack("<fffff", x, y, z, mag, bv))
        star_count += 1

        if proper:
            named_stars.append(
                {
                    "name": proper,
                    "x": round(x, 4),
                    "y": round(y, 4),
                    "z": round(z, 4),
                    "mag": round(mag, 3),
                    "bv": round(bv, 3),
                    "dist": round(dist, 3),
                    "spect": (row.get("spect") or "").strip(),
                }
            )

    named_stars.sort(key=lambda s: s["mag"])

    stars_path = OUT_DIR / "stars.bin"
    named_path = OUT_DIR / "named_stars.json"
    stars_path.write_bytes(packed)
    named_path.write_text(json.dumps(named_stars, indent=2), encoding="utf-8")

    mb = len(packed) / (1024 * 1024)
    print(f"Wrote {star_count:,} stars -> {stars_path} ({mb:.2f} MB)")
    print(f"Wrote {len(named_stars):,} named stars -> {named_path}")


if __name__ == "__main__":
    main()
