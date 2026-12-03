#!/usr/bin/env python3
"""Pull FleetYards commodities and build the normalized price index for sc-item-forge.

Usage: python3 tools/fetch_commodities.py
Writes: data/commodities_raw.json (raw list), data/comm_prices.json (per-slug
        availability cache, checkpointed), data/commodities.json (normalized index).

Price semantics (verified against the API):
  priceType "buy"  = the terminal BUYS the commodity from the player
                     (this is the player's SELL price).
  priceType "sell" = the terminal SELLS the commodity to the player
                     (this is the player's BUY price).
Per-location prices only exist on the detail endpoint /v1/commodities/:slug;
the list endpoint carries only aggregate buyPrice/sellPrice. A per-slug cache
keeps weekly refreshes cheap (same pattern as bp_sources.json).
"""
import json, os, time, urllib.request

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(HERE, "data")
API = "https://api.fleetyards.net/v1/commodities"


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


def _num(v):
    try:
        f = float(v)
        return int(f) if f == int(f) else f
    except (TypeError, ValueError):
        return None


def _rows(rows):
    out = []
    for r in rows or []:
        row = {
            "location": r.get("location"),
            "price": _num(r.get("price")),
            "scu": _num(r.get("scu")),
            "updated": r.get("sourceUpdatedAt"),
        }
        row = {k: v for k, v in row.items() if v is not None}
        if row.get("location"):
            out.append(row)
    return out


def normalize(items, cache):
    out = []
    for i in items:
        avail = cache.get(i.get("slug")) or {}
        buys = _rows(avail.get("boughtAt"))   # terminals buying from player
        sells = _rows(avail.get("soldAt"))    # terminals selling to player
        buys.sort(key=lambda r: -(r.get("price") or 0))
        sells.sort(key=lambda r: (r.get("price") if r.get("price") is not None else float("inf")))
        best_sell = buys[0] if buys else None   # best place to SELL (max buy price)
        best_buy = sells[0] if sells else None  # best place to BUY (min sell price)
        n = {
            "name": i.get("name"),
            "slug": i.get("slug"),
            "desc": (i.get("description") or "").strip() or None,
            "type": "commodity",
            "typeLabel": "Commodity",
            "itemType": i.get("commodityType"),
            "containerSizes": i.get("containerSizes") or None,
            "refinesInto": (i.get("refinesInto") or {}).get("slug") or None,
            "buys": buys or None,      # {location, price, scu, updated} — player sells here
            "sells": sells or None,    # {location, price, scu, updated} — player buys here
            "bestSell": best_sell,
            "bestBuy": best_buy,
            "margin": (_num(best_sell["price"] - best_buy["price"])
                       if best_sell and best_buy and best_buy["price"] is not None else None),
            "retired": bool(i.get("retired")),
            "updated": i.get("updatedAt"),
        }
        n = {k: v for k, v in n.items() if v is not None or k in ("name", "slug", "type", "typeLabel", "retired")}
        out.append(n)
    return out


def main():
    os.makedirs(DATA, exist_ok=True)
    cache_path = os.path.join(DATA, "comm_prices.json")
    try:
        cache = json.load(open(cache_path))
    except Exception:
        cache = {}

    print("fetching commodity list…")
    raw = fetch_all(API)
    print(f"commodities: {len(raw)}")
    json.dump(raw, open(os.path.join(DATA, "commodities_raw.json"), "w"))

    missing = [c["slug"] for c in raw if c.get("slug") and c["slug"] not in cache]
    if missing:
        print(f"prices: fetching {len(missing)} new (of {len(raw)})…")
    for n, slug in enumerate(missing):
        try:
            with urllib.request.urlopen(f"{API}/{slug}", timeout=30) as r:
                d = json.load(r)
                av = d.get("availability") or {}
                cache[slug] = {"boughtAt": av.get("boughtAt"), "soldAt": av.get("soldAt")}
        except Exception as e:
            print(f"  {slug}: fetch failed ({e})")
            cache[slug] = {}
        if n % 50 == 0:
            json.dump(cache, open(cache_path, "w"))
        time.sleep(0.25)
    json.dump(cache, open(cache_path, "w"))
    print(f"prices: cache now {len(cache)}")

    normalized = normalize(raw, cache)
    json.dump(normalized, open(os.path.join(DATA, "commodities.json"), "w"))
    priced = sum(1 for c in normalized if c.get("buys") or c.get("sells"))
    print(f"total: {len(normalized)} commodities ({priced} with location prices) -> data/commodities.json")


if __name__ == "__main__":
    main()
