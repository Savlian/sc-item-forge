#!/usr/bin/env python3
"""Export a trimmed dataset into public/data/ for static hosting (no-API deploys).

The weekly server refresh (server/index.js REFRESH_HOURS) runs fetch_data.py;
static deploys pick up new data when this script runs afterward.
Usage: python3 tools/build_static.py
"""
import json, os

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(HERE, "data", "items.json")
dst = os.path.join(HERE, "public", "data", "items.json")

items = json.load(open(src))
os.makedirs(os.path.dirname(dst), exist_ok=True)
json.dump(items, open(dst, "w"))
print(f"static export: {len(items)} -> {dst}")
