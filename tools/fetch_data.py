#!/usr/bin/env python3
"""Pull FleetYards datasets (equipment + components) and build normalized JSON for sc-item-forge.

Usage: python3 tools/fetch_data.py
Writes: data/equipment.json (raw equipment), data/components.json (raw components),
        data/items.json (normalized index, both sources)
"""
import json, os, time, urllib.request

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(HERE, "data")

ENDPOINTS = {
    "equipment": "https://api.fleetyards.net/v1/equipment",
    "components": "https://api.fleetyards.net/v1/components",
    "models": "https://api.fleetyards.net/v1/models",
    "blueprints": "https://api.fleetyards.net/v1/blueprints",
}

def fetch_all(url):
    items, page = [], 1
    while True:
        with urllib.request.urlopen(f"{url}?perPage=100&page={page}", timeout=30) as r:
            batch = json.load(r).get("items", [])
        print(f"  page {page}: {len(batch)}")
        if not batch:
            break
        items += batch
        page += 1
        time.sleep(0.5)
    seen, dedup = set(), []
    for i in items:
        if i["id"] not in seen:
            seen.add(i["id"])
            dedup.append(i)
    return dedup

def _bp_sources(srcs):
    """Blueprint acquisition sources: contracts, scenarios, vendors."""
    out = []
    for s in srcs or []:
        o = {
            "kind": s.get("kind"),
            "org": s.get("orgName"),
            "alignment": s.get("alignment"),
            "mission": s.get("missionName"),
            "standing": s.get("minStanding"),
        }
        systems = []
        for m in (s.get("missions") or []):
            for sy in (m.get("systems") or []):
                if sy.get("name") and sy["name"] not in systems:
                    systems.append(sy["name"])
        if systems:
            o["systems"] = systems
        o = {k: v for k, v in o.items() if v is not None}
        if o not in out:
            out.append(o)
    return out or None

def _shops(i):
    return [
        {
            "shop": s.get("shop", {}).get("name"),
            "location": s.get("location") or ((s.get("shop") or {}).get("location") or {}).get("name"),
            "planet": (((s.get("shop") or {}).get("location") or {}).get("parentName")),
            "price": _num(s.get("price")),
        }
        for s in ((i.get("availability") or {}).get("soldAt") or [])
    ]

def normalize_equipment(items):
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
            "shops": _shops(i),
            "retired": bool(i.get("retired")),
            "updated": i.get("updatedAt"),
        }
        n = {k: v for k, v in n.items() if v is not None}
        out.append(n)
    return out

def normalize_components(items):
    """Ship components: guns, missiles, turrets, shields, quantum drives, coolers, power plants, etc."""
    out = []
    for i in items:
        td = i.get("typeData") or {}
        n = {
            "name": i.get("name"),
            "slug": i.get("slug"),
            "desc": (i.get("description") or "").strip() or None,
            "type": "component",
            "typeLabel": "Component",
            "itemType": i.get("type"),          # WeaponGun / Shield / QuantumDrive / Cooler ...
            "subType": i.get("subType"),
            "grade": _num(i.get("grade")),
            "gradeLabel": i.get("gradeLabel"),
            "size": _num(i.get("size")),
            "itemClass": i.get("itemClassLabel"),
            "manufacturer": (i.get("manufacturer") or {}).get("name") if isinstance(i.get("manufacturer"), dict) else i.get("manufacturer"),
            "durability": td.get("durability") or td.get("lifetime"),
            "health": td.get("health"),
            "powerDraw": _num(td.get("powerConsumption") or td.get("powerBase")),
            "shops": _shops(i),
            "retired": bool(i.get("retired")),
            "hidden": bool(i.get("hidden")),
            "updated": i.get("updatedAt"),
        }
        # type-specific performance stats
        if td.get("fireRate"):
            n["fireRate"] = _num(td["fireRate"])
        if td.get("range"):
            n["range"] = _num(td["range"])
        if td.get("speed"):
            n["projectileSpeed"] = _num(td["speed"])
        if td.get("maxAmmo"):
            n["maxAmmo"] = _num(td["maxAmmo"])
        dps_dmg = td.get("damagePerShot")
        if isinstance(dps_dmg, dict):
            total = sum(v for v in dps_dmg.values() if isinstance(v, (int, float)))
            if total:
                n["damagePerShot"] = _num(total)
                if n.get("fireRate"):
                    n["dps"] = _num(total * td["fireRate"])
        elif isinstance(dps_dmg, (int, float)):
            n["damagePerShot"] = _num(dps_dmg)
            if n.get("fireRate"):
                n["dps"] = _num(dps_dmg * td["fireRate"])
        if td.get("coolingRate"):
            n["coolingRate"] = _num(td["coolingRate"])
        if td.get("maxHealth"):
            n["shieldHealth"] = _num(td["maxHealth"])
        if td.get("maxRegen"):
            n["shieldRegen"] = _num(td["maxRegen"])
        if td.get("quantumSpoolTime") or td.get("spoolTime"):
            n["spoolTime"] = _num(td.get("quantumSpoolTime") or td.get("spoolTime"))
        if td.get("quantumRange") or td.get("range"):
            n["quantumRange"] = _num(td.get("quantumRange") or td.get("range"))
        n = {k: v for k, v in n.items() if v is not None and v != 0 or k in ("name", "slug", "type", "typeLabel", "retired")}
        out.append(n)
    return out

def normalize_ships(items):
    """Ships/vehicles from /v1/models."""
    out = []
    for i in items:
        m = i.get("metrics") or {}
        sp = i.get("speeds") or {}
        n = {
            "name": i.get("name"),
            "slug": i.get("slug"),
            "desc": (i.get("description") or "").strip() or None,
            "type": "ship",
            "typeLabel": "Ship",
            "itemType": i.get("classificationLabel") or i.get("classification"),
            "manufacturer": (i.get("manufacturer") or {}).get("name"),
            "crew": ((i.get("crew") or {}).get("value")),
            "cargo": _num(m.get("maxCargo") or m.get("cargo")),
            "length": _num(m.get("length")),
            "beam": _num(m.get("beam")),
            "height": _num(m.get("height")),
            "mass": _num(m.get("mass")),
            "beds": _num(m.get("beds")),
            "scmSpeed": _num(sp.get("scmSpeed")),
            "maxSpeed": _num(sp.get("maxSpeed")),
            "hydrogenFuel": _num(m.get("hydrogenFuelTankSize")),
            "priceAuec": _num(i.get("price")),
            "pledgePrice": _num(i.get("pledgePrice")),
            "shops": _shops(i),
            "productionStatus": i.get("productionStatus"),
            "inGame": bool(i.get("inGame")),
            "foci": i.get("fociLabels") or None,
            "updated": i.get("updatedAt"),
        }
        n = {k: v for k, v in n.items() if v is not None or k in ("name", "slug", "type", "typeLabel")}
        out.append(n)
    return out

def normalize_blueprints(items):
    """Crafting blueprints from /v1/blueprints."""
    out = []
    for i in items:
        c = i.get("craftable") or {}
        n = {
            "name": i.get("name"),
            "slug": i.get("slug"),
            "desc": None,
            "type": "blueprint",
            "typeLabel": "Blueprint",
            "itemType": (c.get("type") or "Blueprint"),
            "manufacturer": None,
            "craftTime": _num(i.get("craftTime")),
            "slotCount": _num(i.get("slotCount")),
            "materials": [m.get("name") for m in (i.get("materials") or []) if m.get("name")] or None,
            "alignments": i.get("sourceAlignments") or None,
            "producesSlug": c.get("slug"),
            "sources": _bp_sources(i.get("sources")),
            "retired": bool(i.get("retired")),
            "updated": i.get("updatedAt"),
        }
        n = {k: v for k, v in n.items() if v is not None or k in ("name", "slug", "type", "typeLabel")}
        out.append(n)
    return out

def _num(v):
    try:
        f = float(v)
        return int(f) if f == int(f) else f
    except (TypeError, ValueError):
        return None

def _enrich_with_blueprints(items, raw_bp):
    """Fold blueprint data into the items they craft: green BP flag + acquisition sources.

    The list endpoint omits sources; they only come from /v1/blueprints/:slug.
    A cache file (data/bp_sources.json) persists per-slug sources across runs,
    so the weekly refresh only fetches blueprints it has never seen.
    """
    cache_path = os.path.join(DATA, "bp_sources.json")
    try:
        cache = json.load(open(cache_path))
    except Exception:
        cache = {}
    bps = normalize_blueprints(raw_bp)
    by_slug = {b["slug"]: b for b in bps if b.get("producesSlug")}
    missing = [s for s in by_slug if s not in cache]
    if missing:
        print(f"blueprint sources: fetching {len(missing)} new (of {len(by_slug)})...")
        for n, s in enumerate(missing):
            try:
                with urllib.request.urlopen(f"https://api.fleetyards.net/v1/blueprints/{s}", timeout=30) as r:
                    cache[s] = _bp_sources(json.load(r).get("sources")) or []
            except Exception as e:
                print(f"  {s}: fetch failed ({e})")
                cache[s] = []
            if n % 200 == 0:
                json.dump(cache, open(cache_path, "w"))
            time.sleep(0.25)
        json.dump(cache, open(cache_path, "w"))
        print(f"blueprint sources: cache now {len(cache)}")
    for i in items:
        bp = by_slug.get(i.get("slug"))
        if not bp:
            continue
        i["craftable"] = True
        srcs = cache.get(bp["slug"]) or []
        if srcs:
            i["bpSources"] = srcs
        if bp.get("materials"):
            i["bpMaterials"] = bp["materials"]
        if bp.get("craftTime"):
            i["bpCraftTime"] = bp["craftTime"]
        if bp.get("slotCount"):
            i["bpSlotCount"] = bp["slotCount"]
    return items

if __name__ == "__main__":
    os.makedirs(DATA, exist_ok=True)
    raw_e = fetch_all(ENDPOINTS["equipment"])
    print(f"equipment: {len(raw_e)}")
    json.dump(raw_e, open(os.path.join(DATA, "equipment.json"), "w"))
    raw_c = fetch_all(ENDPOINTS["components"])
    print(f"components: {len(raw_c)}")
    json.dump(raw_c, open(os.path.join(DATA, "components.json"), "w"))
    raw_m = fetch_all(ENDPOINTS["models"])
    print(f"models: {len(raw_m)}")
    json.dump(raw_m, open(os.path.join(DATA, "models.json"), "w"))
    raw_bp = fetch_all(ENDPOINTS["blueprints"])
    print(f"blueprints: {len(raw_bp)}")
    json.dump(raw_bp, open(os.path.join(DATA, "blueprints.json"), "w"))
    items = (normalize_equipment(raw_e) + normalize_components(raw_c)
             + normalize_ships(raw_m))
    items = _enrich_with_blueprints(items, raw_bp)
    json.dump(items, open(os.path.join(DATA, "items.json"), "w"))
    print(f"total: {len(items)} -> data/items.json")
