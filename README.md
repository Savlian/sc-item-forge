# SC Item Forge

Star Citizen personal gear finder + comparison tool. Zero-dependency Node server + vanilla JS frontend.

## Run

    node server/index.js          # serves on :8877

- `/` — Finder UI (search, filter by type/slot, sort, compare up to 4 items)
- `/api/items` — filtered list (params: q, type, slot, sort, limit, active)
- `/api/item/:slug` — single item detail
- `/api/stats` — dataset summary

## Data

`tools/fetch_data.py` pulls the full equipment catalog from [FleetYards.net](https://fleetyards.net) (the same upstream Erkul uses) and normalizes it into `data/items.json`. Re-run after game patches.

Not affiliated with CIG or Cloud Imperium.
