# GTA Business Watcher

Tracks product and supply levels for GTA Online passive businesses and alerts you when product is full or supplies are empty.

Runs purely in the browser: no server, no build, no dependencies. Open `index.html`.

```
node --test      # optional: run the tests (Node 20+, nothing to install)
```

## How it works
- Drag the 5-segment bars (0–100%) to match your in-game levels; use −1/+1 for one segment, **Sold** to zero product, **Resupplied** to fill supplies.
- Businesses only produce while you are in a GTA Online session, so levels advance only while the **In session** toggle is on.
- Boost coefficients: a per-business boost, a Nightclub boost, and a global event boost multiply together. Supplies drain proportionally faster.
- Acid Lab daily boost (table of chemicals): ×2 speed for up to 80 units or 24 real-time hours, once per day (resets 06:00 GMT). Start it in the app when you use it in game.
- Alerts fire only at full / empty (desktop notification, sound, title badge, card banner) and stay until the condition clears.
- Theme: Auto (follows the system light/dark setting, live), Light or Dark; saved per device, not in the export.
- Data lives in localStorage; Export/Import JSON for backup.

## Deploy (GitHub Pages)
`.github/workflows/pages.yml` runs the tests on every push to `main`, then publishes `index.html`, `style.css`, `favicon.svg`, `core.js` and `app.js`.
One-time setup: repo **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site is then at `https://<user>.github.io/<repo>/`.
Served over HTTPS, so desktop notifications work there.

## Files
- `core.js` — data, simulation and state transitions (pure; also `require()`d by the tests)
- `app.js` — UI, alerts, persistence
- `index.html`, `style.css`, `favicon.svg`
- `tests/` — `node:test` tests with a tiny `expect` shim

## Data
Defaults come from gta.wiki (cross-checked with Fandom, gtaboss.gg, gamers.wiki), researched 2026-12-10. Values marked `derived` in `core.js` (shown with `~` in the UI) are estimates; every rate, capacity and supply-per-bar value is overridable per business under Settings.
