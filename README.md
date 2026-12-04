# SC Item Forge

Star Citizen item finder + comparison tool. Zero-dependency Node server + vanilla JS frontend.

## Run

    node server/index.js          # serves on :8877

- `/` — Finder UI (search, filter by type/class/slot, sort, compare up to 4 items)
- `/api/items` — filtered list (params: q, type, itemType, slot, sort, limit, active, available)
- `/api/item/:slug` — single item detail
- `/api/stats` — dataset summary + refresh status
- `/api/refresh` (POST) — trigger a data refresh immediately

## Data & weekly refresh

`tools/fetch_data.py` pulls the full FleetYards.net catalogs (equipment, ship components,
ships/vehicles — the same upstream Erkul uses) and normalizes them into `data/items.json`.

The server auto-refreshes **once a week by default** (`REFRESH_HOURS=168`): it re-runs
`fetch_data.py` in-process and hot-reloads the dataset — no restart needed. Tuning:

    REFRESH_HOURS=0    node server/index.js   # disable auto-refresh
    REFRESH_HOURS=24   node server/index.js   # daily instead

Failures keep the current dataset. Manual trigger: `curl -X POST localhost:8877/api/refresh`.
`/api/stats` shows `lastRefreshAt` / `nextRefreshAt`.

### Static hosting (no Node API)

`public/data/items.json` is a prebuilt export the UI falls back to when no API is present
(e.g. plain static hosting). After a refresh, run `python3 tools/build_static.py` to
regenerate it, then redeploy the `public/` folder.

Coverage: personal armor/clothing/undersuits, FPS weapons + attachments, ship components
(guns, turrets, missiles, shields, power plants, coolers, quantum drives, radar...), ships
and ground vehicles (crew, cargo, dimensions, speeds, aUEC/pledge prices), with shop/vendor
availability and prices where recorded.

Not affiliated with CIG or Cloud Imperium.

### Commodities tab

232 commodities with per-location terminal prices (buy/sell, SCU stock, data
freshness) from FleetYards' crowdsource data. Best-margin sort ranks trade
opportunities. Pipeline: `tools/fetch_commodities.py` (checkpointed cache in
`data/comm_prices.json`); the weekly server refresh runs it after `fetch_data.py`.

### Deploying to sc.thmms.org

Live site = Caddy `file_server` on the Lightsail box (mms6.thmms.org), reading
the `caddy-config` docker volume. Deploy = replace the files:

    python3 tools/build_static.py && tools/deploy.sh

The script retries around Lightsail's SSH rate-limiting (waits ~105s between
attempts) and verifies the deployed data over HTTPS.
