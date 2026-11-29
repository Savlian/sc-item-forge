#!/usr/bin/env python3
"""Pull FleetYards equipment dataset and build normalized JSON for sc-item-forge.

Usage: python3 tools/fetch_data.py
Writes: data/equipment.json (raw, deduped) + data/items.json (normalized index)
"""
import json, glob, os, sys, time, urllib.request

BASE = "https://api.fleetyards.net/v1/equipment"
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(HERE, "data")

def fetch_page(page):
    url = f"{BASE}?perPage=100&page={page}"
    with urllib.request.urlopen(url, timeout=20) as r:
        return json.load(r).get("items", [])

def fetch_all():
    items, page = [], 1
    while True:
        batch = fetch_page(page)
        print(f"page {page}: {len(batch)}")
        if not batch:
            break
        items += batch
        page += 1
        time.sleep(1)
    seen, dedup = set(), []
    for i in items:
        if i["id"] not in seen:
            seen.add(i["id"])
            dedup.append(i)
    return dedup

def normalize(items):
    out = []
    for i in items:
        n = {
            "name": i.get("name"),
            "slug": i.get("slug"),
            "desc": (i.get("description") or "").strip() or None,
            "type": i.get("equipmentType"),
            "typeLabel": i.get("equipmentTypeLabel"),
            "itemType": i.get("itemTypeLabel"),
            "subType": i.get("subTypeLabel"),
            "slot": i.get("slotLabel"),
            "grade": _num(i.get("grade")),
            "size": _num(i.get("size")),
            "volume": _num(i.get("volume")),
            "manufacturer": (i.get("manufacturer") or {}).get("name"),
            "damageReduction": _num(i.get("damageReduction")),
            "temperatureRating": i.get("temperatureRating"),
            "radiationProtection": _num(i.get("radiationProtection")),
            "radiationScrubRate": _num(i.get("radiationScrubRate")),
            "storage": _num(i.get("storage")),
            "capacity": ((i.get("inventory") or {}).get("capacity")),
            "shops": [
                {
                    "shop": s.get("shop", {}).get("name"),
                    "location": s.get("location") or ((s.get("shop") or {}).get("location") or {}).get("name"),
                    "planet": (((s.get("shop") or {}).get("location") or {}).get("parentName")),
                    "price": _num(s.get("price")),
                }
                for s in ((i.get("availability") or {}).get("soldAt") or [])
            ],
            "retired": bool(i.get("retired")),
            "updated": i.get("updatedAt"),
        }
        n = {k: v for k, v in n.items() if v is not None}
        out.append(n)
    return out

def _num(v):
    try:
        f = float(v)
        return int(f) if f == int(f) else f
    except (TypeError, ValueError):
        return None

if __name__ == "__main__":
    os.makedirs(DATA, exist_ok=True)
    items = fetch_all()
    json.dump(items, open(os.path.join(DATA, "equipment.json"), "w"))
    json.dump(normalize(items), open(os.path.join(DATA, "items.json"), "w"))
    print(f"total: {len(items)} -> data/equipment.json + data/items.json")
