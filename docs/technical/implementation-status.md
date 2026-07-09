# Kingdoms Implementation Status

Last updated: 2026-07-09

## Repository state
- The design/Codex documentation workflow is established and merged on `main`.
- The game source is present: `index.html` is the browser entry point and `systems/game.js` is the main runtime source.
- The repository contains the source-to-bundle workflow described in `README.md`.
- The V1.2 audio integration specification is not currently present at `assets/KINGDOM_IDLE_AUDIO_CODEX_INTEGRATION_SPEC_V1_2.md`. This does not block Realm Map groundwork, but the full audio package must be added before audio integration work.
- See `docs/technical/repository-inventory.md` for the current verified inventory.

## Current playable foundation
- Vanilla browser civilization/idle simulation.
- Early manual gathering for Food, Wood, and Stone.
- Existing systems include buildings, population, religion, military, trade, seasons, raids, worker jobs, hiring, saves, and progressive tabs.
- UI Foundation Refactor I is implemented: semantic shell, sticky desktop chrome, dynamic overview cards, Inspector detail surface, mobile Inspector sheet, and non-destructive Chronicle region.
- Realm Map Groundwork Slice I is implemented: data-driven nearby-area schema, SVG realm map renderer, staged capital silhouette, map modes, soft reveal/fog classes, layered sovereignty hooks, and Inspector details for areas, routes, local powers, and points of interest.

## Approved but not yet implemented
1. Deeper Realm Map progression: scouting/contact, road projects, neighbor diplomacy/trade hooks, and capital-map art refinement.
2. Split population simulation for high-scale population.
3. Politics and influence campaigns.
4. V1.2 audio integration using the supplied asset contract.

## Current task
Realm Map Groundwork Slice I is implemented on `codex/realm-map-groundwork`.

## Completed scope
- Added a small, expandable Realm Map data set for Reach Valley: 9 nearby areas, 4 roads/routes, 2 rivers, 4 local powers, 5 points of interest, nearby threat examples, neighbor/trade/diplomacy hooks, ruins/shrine/resource sites, reveal states, and layered sovereignty/control examples.
- Added reusable Realm Map modules for schema/data, safe state hydration, snapshot/export helpers, map modes, control labels, area/route/power/POI lookup, and staged capital-art mapping.
- Added a responsive SVG "pretty pixel map" renderer with hand-shaped regions, roads, rivers, local power markers, POI markers, hidden-rumor markers, seasonal class hooks, terrain/control/threat/roads/influence styling, and a capital silhouette that changes from Thorp through City.
- Added a `Realm Map` progressive tab, a Main-page Realm Map access row, map mode controls, keyboard/click selection, and Inspector details for provinces, local powers, points of interest, routes, hidden rumors, and placeholder-planned influence actions.
- Preserved existing simulation ownership. The map does not duplicate economy, population, military, religion, character, trade, or conquest math.

## Touched modules and migrations
- `index.html`: added Realm Map tab markup and responsive/pixel-map styles.
- `systems/realmMapData.js`: new static Realm Map schema, map mode data, control layer definitions, areas, roads, rivers, local powers, and POIs.
- `systems/realmMap.js`: new hydration/defaulting, lookup, count, control-label, capital-stage, and export snapshot helpers.
- `systems/realmMapRenderer.js`: new data-driven SVG map renderer.
- `systems/game.js`: Realm Map state backfill, tab unlock/access, Main-page access, render loop wiring, mode switching, and Inspector interactions.
- `systems/registry.js`: registered `realmMap` module metadata.
- `systems/build-bundle.mjs`: added Realm Map modules to the generated compatibility bundle.
- `systems/game.bundle.js`: regenerated compatibility bundle.
- Save migrations: non-destructive defaulting only. `game.realmMap` initializes when missing and backfills missing reveal/control/map-mode fields; map selection remains UI-only and is not saved.

## Checks actually run
- `node --check systems/realmMapData.js`
- `node --check systems/realmMap.js`
- `node --check systems/realmMapRenderer.js`
- `node --check systems/registry.js`
- `node --check systems/game.js`
- `node --check systems/build-bundle.mjs`
- `node systems/build-bundle.mjs`
- `node --check systems/game.bundle.js`
- Realm Map hydration/defaulting smoke test: `hydrateRealmMapState(null)` and corrupt map-mode/reveal/control fields backfill safely; expected area/route counts remain 9/4.
- `node systems/dev-server.mjs` with bundled Node runtime.
- Browser checks at `http://127.0.0.1:8000/`: startup, no console errors, visible locked Realm Map tab/access row, dev-unlocked Realm Map open, 9 areas/4 routes/4 powers/5 POI markers rendered, staged capital silhouette present, map mode switch to Roads, province/local-power/route/hidden-POI Inspector details, Escape closes Inspector, 390px and 320px no-overflow/mobile Inspector checks, resource-card gathering for Food/Wood/Stone, Help and Options modal open/close.
- Bundle contract static check: `systems/game.bundle.js` has no leftover source `import`/`export` statements and includes the `realmMap` registry entry plus `WOODSTOCK_SYSTEMS`/`WOODSTOCK_RUN_PACING_TEST` assignments.

## Known limitations or regressions
- The Realm Map is a groundwork slice only. Scout, envoy, trade, patrol, road-building, tribute, diplomacy, warfront, vassalage, faith, culture, claims, and occupation actions are intentionally disabled/planned placeholders.
- Area/POI/local-power data is static and small; no procedural generation or full scouting system is implemented yet.
- The in-app browser's read-only evaluation scope did not expose custom `window` debug properties during QA, so the module registry/pacing harness were confirmed statically in the generated bundle rather than through browser evaluation.
- Direct `file://` startup was not literally opened in the in-app browser. Structural direct-browser compatibility is preserved: `index.html` still loads `./systems/game.bundle.js` directly and no framework, backend, dependency, TypeScript migration, or dev-server-only requirement was added.

## Next recommended task
Realm Map Slice II: scouting/contact defaults, first neighbor event hooks, and safe road/route project integration without changing economy or military ownership.

## Update protocol
After a task is merged, update this file with:
- completed scope;
- touched modules and migrations;
- checks actually run;
- known limitations or regressions;
- the next recommended task.
