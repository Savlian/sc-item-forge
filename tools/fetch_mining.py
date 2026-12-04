#!/usr/bin/env python3
"""Enrich sc-item-forge commodities with mining data.

Sources (both free, no API key):
  1. UEX API (api.uexcorp.space/2.0) — where each ore spawns:
     planets, moons, asteroid belts / POIs, per commodity row's ids_* fields.
  2. starcitizen.tools MediaWiki API — mining signature stats
     (Signature / Instability / Resistance / Type / Acquisition).

Writes: data/uex_locations.json (ID->name maps, cached),
        data/mining_stats.json (per-ore stats cache, checkpointed),
        and merges everything into data/commodities.json + public/data/commodities.json.

Slugs: UEX ore slugs (e.g. "agricium-ore", "ouratite-raw") map to wiki page
titles by stripping -ore/-raw and title-casing. FleetYards slugs differ, so
matching back onto the forge index is by normalized name, skipping unmatched.

Notes from discovery:
  - UEX query-string filters are unreliable; fetch the full list and filter.
  - python urllib fails TLS on starcitizen.tools here — shell out to curl.
  - Only ~34 of ~46 mining commodities carry location IDs; that's normal.
"""
import html as H
import json
import os
import re
import subprocess
import time
import urllib.request

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(HERE, "data")
UEX = "https://api.uexcorp.space/2.0"
WIKI = "https://starcitizen.tools/api.php"

STAT_FIELDS = ("Signature", "Instability", "Resistance", "Type", "Acquisition")


def http_json(url, timeout=40):
    r = subprocess.run(["curl", "-s", "-f", "-H", "User-Agent: sc-item-forge/1.0", url],
                       capture_output=True, text=True, timeout=timeout)
    return json.loads(r.stdout)


def wiki_text(title):
    """Fetch parsed HTML of a wiki page via curl (urllib TLS fails on this host)."""
    r = subprocess.run(
        ["curl", "-s", f"{WIKI}?action=parse&page={title}&prop=text&format=json"],
        capture_output=True, text=True, timeout=60)
    try:
        return json.loads(r.stdout)["parse"]["text"]["*"]
    except Exception:
        return None


def parse_stats(page_html):
    items = re.findall(
        r't-infobox-item-label">([^<]+)</dt><dd class="t-infobox-item-content">(.*?)</dd>',
        page_html, re.S)
    out = {}
    for k, v in items:
        v = re.sub(r"<[^>]+>", "", H.unescape(v)).strip()
        if k in STAT_FIELDS:
            out[k] = v
    return out


def ore_wiki_title(slug):
    base = re.sub(r"-(ore|raw)$", "", slug or "")
    return "".join(w.capitalize() if w not in ("of", "the") else w
                   for w in base.split("-"))


def load_or_create(path, default):
    try:
        return json.load(open(path))
    except Exception:
        return default


def main():
    os.makedirs(DATA, exist_ok=True)

    print("uex: fetching commodities…")
    uex_all = http_json(f"{UEX}/commodities")["data"]
    ores = [c for c in uex_all
            if (c.get("is_raw") == 1 or "ore" in (c.get("slug") or ""))
            and c.get("is_visible") == 1]
    print(f"uex: {len(uex_all)} commodities, {len(ores)} mining ores")

    print("uex: fetching location name maps…")
    locmap = load_or_create(os.path.join(DATA, "uex_locations.json"), {})
    if not locmap:
        for kind, ep in (("planets", "planets"), ("moons", "moons"),
                         ("belts", "orbits"), ("poi", "poi")):
            rows = http_json(f"{UEX}/{ep}")["data"]
            locmap[kind] = {str(r["id"]): {
                "name": r.get("name"),
                "system": r.get("star_system_name"),
                "planet": r.get("planet_name"),
                "asteroid": r.get("is_asteroid"),
            } for r in rows}
            time.sleep(0.4)
        json.dump(locmap, open(os.path.join(DATA, "uex_locations.json"), "w"))
        print("uex: location maps cached")
    else:
        print("uex: location maps cached")

    def resolve(kind, ids):
        table = locmap.get(kind) or {}
        out = []
        for i in (ids or "").split(","):
            i = i.strip()
            if not i or i not in table:
                continue
            r = table[i]
            label = r.get("name") or i
            bits = []
            if kind == "moons" and r.get("planet"):
                bits.append(r["planet"])
            if r.get("system"):
                bits.append(r["system"])
            out.append({"name": label, "system": bits[-1] if bits else None,
                        "parent": bits[0] if kind == "moons" else None})
        return out

    # Mining stats via wiki (checkpointed)
    stats_path = os.path.join(DATA, "mining_stats.json")
    stats = load_or_create(stats_path, {})
    todo = [o for o in ores if o["slug"] and o["slug"] not in stats]
    print(f"wiki: fetching {len(todo)} new of {len(ores)} ores…")
    for n, o in enumerate(todo):
        title = ore_wiki_title(o["slug"])
        html = wiki_text(title)
        s = parse_stats(html) if html else {}
        stats[o["slug"]] = {
            "wikiTitle": title,
            "type": s.get("Type"),
            "acquisition": s.get("Acquisition"),
            "signature": s.get("Signature"),
            "instability": s.get("Instability"),
            "resistance": s.get("Resistance"),
        }
        if n % 10 == 0:
            json.dump(stats, open(stats_path, "w"))
        time.sleep(0.4)
    json.dump(stats, open(stats_path, "w"))
    got = sum(1 for v in stats.values() if v.get("instability") or v.get("signature"))
    print(f"wiki: stats for {got}/{len(stats)} ores -> data/mining_stats.json")

    # Merge into commodities index
    comm_path = os.path.join(DATA, "commodities.json")
    comms = json.load(open(comm_path))

    def norm_name(s):
        return re.sub(r"[^a-z0-9]", "", (s or "").lower())

    uex_by_name = {}
    uex_by_slug = {}
    for o in uex_all:
        if not (o.get("slug") and (o["slug"] in stats or o.get("is_raw") == 1 or "ore" in o["slug"])):
            continue
        bare_slug = re.sub(r"-(ore|raw)$", "", o["slug"])
        bare = norm_name(re.sub(r"\s*\((raw|ore)\)$", "", o["name"]))
        uex_by_name[norm_name(o["name"])] = o
        uex_by_name[bare] = o
        # FleetYards style variants: "Raw Ouratite" (prefix) and "Ouratite (Raw)"
        uex_by_name[norm_name("Raw " + re.sub(r"\s*\((raw|ore)\)$", "", o["name"]))] = o
        uex_by_name[norm_name(re.sub(r"\s*\((raw|ore)\)$", "", o["name"]) + " (Raw)")] = o
        # slug aliases: FY "raw-ouratite" vs UEX "ouratite-raw"
        uex_by_slug[o["slug"]] = o
        uex_by_slug[bare_slug] = o
        uex_by_slug["raw-" + bare_slug] = o

    enriched = 0
    for c in comms:
        u = uex_by_slug.get(c["slug"]) or uex_by_name.get(norm_name(c["name"]))
        if not u:
            continue
        systems = sorted({r["system"] for r in resolve("planets", u.get("ids_star_systems") or "") if r["system"]})
        planets = [r for r in resolve("planets", u.get("ids_planets"))]
        moons = [r for r in resolve("moons", u.get("ids_moons"))]
        belts = [r for r in resolve("belts", u.get("ids_orbits"))]
        pois = [r for r in resolve("poi", u.get("ids_poi"))]
        if any([systems, planets, moons, belts, pois]):
            c["foundAt"] = {
                "systems": systems or None,
                "planets": [p["name"] for p in planets] or None,
                "moons": [f"{m['name']} ({m['parent']})" if m["parent"] else m["name"] for m in moons] or None,
                "belts": [b["name"] for b in belts] or None,
                "pois": [p["name"] for p in pois] or None,
            }
            enriched += 1
        s = stats.get(u["slug"])
        if s and any(v for v in s.values() if v):
            c["mining"] = s
        elif "mining" in c:
            del c["mining"]

    json.dump(comms, open(comm_path, "w"))
    print(f"merge: {enriched} commodities with spawn locations -> data/commodities.json")

    # refresh static export
    subprocess.run(["python3", os.path.join(HERE, "tools", "build_static.py")], check=False)


if __name__ == "__main__":
    main()
