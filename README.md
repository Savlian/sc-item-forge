# SC Item Forge

Star Citizen item finder + comparison tool. Zero-dependency Node server + vanilla JS frontend.

## Run

    node server/index.js          # serves on :8877

- `/` — Finder UI (search, filter by type/class/slot, sort, compare up to 4 items)
- `/api/items` — filtered list (params: q, type, itemType, slot, sort, limit, active)
- `/api/item/:slug` — single item detail
- `/api/stats` — dataset summary

## Data

`tools/fetch_data.py` pulls the full equipment + components catalogs from [FleetYards.net](https://fleetyards.net) (the same upstream Erkul uses) and normalizes them into `data/items.json`. Re-run after game patches.

Coverage: personal armor/clothing/undersuits, FPS weapons + attachments, ship components (guns, turrets, missiles, shields, power plants, coolers, quantum drives, radar...), with shop/vendor availability and prices where recorded.

Not affiliated with CIG or Cloud Imperium.
