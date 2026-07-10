# Current Task - Realm Map Groundwork Slice I

**Status:** Implemented on `codex/realm-map-groundwork`.

## Read first
- `AGENTS.md`
- `docs/design/KINGDOMS_GAME_BIBLE.md`
- `docs/technical/architecture.md`
- `docs/technical/implementation-status.md`
- Uploaded Realm Map framework reference files: `FRAMEWORK_SYSTEMS.md`, `INTEGRATION_NOTES.md`, `README.md`, and package `index.html`

## Goal
Begin integrating the Realm Map / Main Map Framework as a safe vertical slice while preserving existing mechanics, balance, resource flows, progression thresholds, saves, raids, construction, jobs, religion, trade, UI contracts, and startup behavior.

## Completed scope
- Added a data-driven Reach Valley Realm Map schema with 9 areas/provinces, 4 roads/routes, rivers, capital area, local powers, points of interest, threat/opportunity notes, soft reveal states, and layered sovereignty/control hooks.
- Added Realm Map modules:
  - `systems/realmMapData.js`
  - `systems/realmMap.js`
  - `systems/realmMapRenderer.js`
- Added a responsive SVG pixel-fantasy map renderer with hand-shaped areas, roads, rivers, terrain/control/threat/roads/influence styling, fog/reveal classes, local power markers, POI markers, hidden-rumor markers, and a staged capital silhouette for Thorp, Hamlet, Village, Town, and City.
- Added progressive UI access through a `Realm Map` tab and a Main-page Realm Map access row. The tab is available at Small Village or through dev tab unlocks for testing.
- Added Inspector interactions for provinces/areas, routes, local powers, points of interest, and hidden rumors.
- Added map mode structure for Terrain, Control, Roads, Threat, and Influence, plus documented future mode hooks.
- Added disabled/planned action buttons for Scout, Send Envoy, Trade, Patrol, Build Road, Aid, Threaten, Negotiate, Demand Tribute, and related future actions where relevant.
- Added safe save defaulting: missing `game.realmMap` and missing map fields are backfilled without a destructive migration; map selection stays UI-only.
- Regenerated `systems/game.bundle.js`.

## Explicit exclusions
- No full scouting system.
- No full diplomacy, war, vassal, tribute, claims, culture, faith, occupation, or politics implementation.
- No duplicate economy, population, military, character, religion, trade, or conquest simulation.
- No tactical unit movement.
- No new framework, dependency, TypeScript migration, backend, audio integration, gameplay redesign, balance change, or asset replacement.

## Verification performed
See `docs/technical/implementation-status.md` for the exact checks run. Highlights:
- JS syntax checks for new Realm Map modules, registry, game runtime, bundle builder, and generated bundle.
- Compatibility bundle regenerated and checked.
- Browser startup at `http://127.0.0.1:8000/` with no console errors.
- Realm Map open, map modes, selection, Inspector, hidden-rumor behavior, Escape close, and 390px/320px no-overflow checks.
- Existing resource-card gathering and Help/Options modal flows smoke-tested.

## Known limitations
- Realm Map data is static and intentionally small.
- Actions are disabled/planned placeholders.
- Hidden/revealed data is represented visually and in Inspector text, but there is no scouting/travel/contact system yet.
- Browser QA could not directly inspect custom `window` debug exports through the in-app browser's read-only scope, so bundle contract presence was confirmed statically.

## Next recommended task
Realm Map Slice II: implement safe scouting/contact defaults, first-neighbor event hooks, and initial road/route project integration while keeping existing simulation systems authoritative.
