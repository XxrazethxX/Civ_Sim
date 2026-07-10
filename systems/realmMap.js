import { REALM_CONTROL_TYPES, REALM_MAP_BLUEPRINT, REALM_MAP_MODES, REALM_MAP_SCHEMA_VERSION } from './realmMapData.js';

const DEFAULT_REVEAL_BY_AREA = Object.fromEntries(
  REALM_MAP_BLUEPRINT.areas.map(area => [area.id, area.reveal || 'hidden'])
);

const DEFAULT_CONTROL_BY_AREA = Object.fromEntries(
  REALM_MAP_BLUEPRINT.areas.map(area => [area.id, cloneRealmMapValue(area.control || {})])
);

function cloneRealmMapValue(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalizeReveal(value, fallback = 'hidden') {
  return ['hidden', 'rumored', 'known', 'revealed'].includes(value) ? value : fallback;
}

export function getRealmMapMode(id) {
  return REALM_MAP_MODES.find(mode => mode.id === id) || REALM_MAP_MODES[0];
}

export function createRealmMapState(seed = REALM_MAP_BLUEPRINT.seed) {
  return {
    version: REALM_MAP_SCHEMA_VERSION,
    id: REALM_MAP_BLUEPRINT.id,
    seed,
    mapMode: 'terrain',
    capitalAreaId: REALM_MAP_BLUEPRINT.capitalAreaId,
    reveal: cloneRealmMapValue(DEFAULT_REVEAL_BY_AREA),
    control: cloneRealmMapValue(DEFAULT_CONTROL_BY_AREA),
    flags: {
      initializedAt: 'realm-map-slice-1'
    }
  };
}

export function hydrateRealmMapState(existing = {}, options = {}) {
  const source = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
  const base = createRealmMapState(options.seed || source.seed || REALM_MAP_BLUEPRINT.seed);
  const state = cloneRealmMapValue(source);
  const hydrated = Object.assign(base, state, {
    version: REALM_MAP_SCHEMA_VERSION,
    id: REALM_MAP_BLUEPRINT.id,
    capitalAreaId: REALM_MAP_BLUEPRINT.capitalAreaId
  });

  hydrated.mapMode = getRealmMapMode(hydrated.mapMode).id;
  hydrated.reveal = Object.assign({}, base.reveal, hydrated.reveal || {});
  Object.entries(DEFAULT_REVEAL_BY_AREA).forEach(([areaId, fallback]) => {
    hydrated.reveal[areaId] = normalizeReveal(hydrated.reveal[areaId], fallback);
  });

  hydrated.control = Object.assign({}, base.control, hydrated.control || {});
  Object.entries(DEFAULT_CONTROL_BY_AREA).forEach(([areaId, fallback]) => {
    hydrated.control[areaId] = Object.assign({}, cloneRealmMapValue(fallback), hydrated.control[areaId] || {});
    const type = hydrated.control[areaId].type;
    if (!REALM_CONTROL_TYPES[type]) hydrated.control[areaId].type = fallback.type || 'local_independent_polity';
    hydrated.control[areaId].sovereignty = Array.isArray(hydrated.control[areaId].sovereignty)
      ? hydrated.control[areaId].sovereignty.filter(key => REALM_CONTROL_TYPES[key])
      : cloneRealmMapValue(fallback.sovereignty || [hydrated.control[areaId].type]);
  });

  hydrated.flags = Object.assign({}, base.flags, hydrated.flags || {});
  return hydrated;
}

export function getRealmMapAreas(state = createRealmMapState()) {
  const safe = hydrateRealmMapState(state);
  return REALM_MAP_BLUEPRINT.areas.map(area => {
    const reveal = normalizeReveal(safe.reveal?.[area.id], area.reveal || 'hidden');
    const control = Object.assign({}, area.control || {}, safe.control?.[area.id] || {});
    control.sovereignty = Array.isArray(control.sovereignty) && control.sovereignty.length
      ? control.sovereignty
      : [control.type || 'local_independent_polity'];
    return Object.assign({}, cloneRealmMapValue(area), { reveal, control });
  });
}

export function getRealmMapRoads() {
  return REALM_MAP_BLUEPRINT.roads.map(cloneRealmMapValue);
}

export function getRealmMapLocalPowers() {
  return REALM_MAP_BLUEPRINT.localPowers.map(cloneRealmMapValue);
}

export function getRealmMapPois(state = createRealmMapState()) {
  const safe = hydrateRealmMapState(state);
  const areaReveal = safe.reveal || {};
  return REALM_MAP_BLUEPRINT.pointsOfInterest.map(poi => {
    const reveal = normalizeReveal(areaReveal[poi.areaId], 'hidden');
    return Object.assign({}, cloneRealmMapValue(poi), { reveal });
  });
}

export function getRealmMapArea(state, id) {
  return getRealmMapAreas(state).find(area => area.id === id) || null;
}

export function getRealmMapRoute(id) {
  return REALM_MAP_BLUEPRINT.roads.find(road => road.id === id) || null;
}

export function getRealmMapLocalPower(id) {
  return REALM_MAP_BLUEPRINT.localPowers.find(power => power.id === id) || null;
}

export function getRealmMapPoi(state, id) {
  return getRealmMapPois(state).find(poi => poi.id === id) || null;
}

export function getRealmMapAreaRoutes(areaId) {
  return REALM_MAP_BLUEPRINT.roads.filter(road => road.from === areaId || road.to === areaId);
}

export function getRealmMapAreaLocalPowers(areaId) {
  return REALM_MAP_BLUEPRINT.localPowers.filter(power => power.areaId === areaId);
}

export function getRealmMapAreaPois(areaId, state = createRealmMapState()) {
  return getRealmMapPois(state).filter(poi => poi.areaId === areaId);
}

export function getRealmMapControlLabel(control = {}) {
  const type = REALM_CONTROL_TYPES[control.type] || REALM_CONTROL_TYPES.local_independent_polity;
  const layers = Array.isArray(control.sovereignty)
    ? control.sovereignty.map(key => REALM_CONTROL_TYPES[key]?.label).filter(Boolean)
    : [];
  return layers.length ? layers.join(' + ') : type.label;
}

export function getRealmMapStageKey(stageKey = 'thorp') {
  if (['smallCity', 'mediumCity', 'bigCity'].includes(stageKey)) return 'city';
  if (['smallTown', 'mediumTown', 'bigTown', 'fortifiedTown'].includes(stageKey)) return 'town';
  if (['village', 'mediumVillage', 'bigVillage'].includes(stageKey)) return 'village';
  if (stageKey === 'hamlet') return 'hamlet';
  return 'thorp';
}

export function getRealmMapCounts(state = createRealmMapState()) {
  const safe = hydrateRealmMapState(state);
  const areas = getRealmMapAreas(safe);
  const powers = getRealmMapLocalPowers();
  const pois = getRealmMapPois(safe);
  return {
    areas: areas.length,
    roads: REALM_MAP_BLUEPRINT.roads.length,
    localPowers: powers.length,
    pointsOfInterest: pois.length,
    threats: powers.filter(power => power.threat).length + areas.filter(area => /threat|raider|bandit/i.test((area.threatNotes || []).join(' '))).length,
    rumored: areas.filter(area => area.reveal === 'rumored').length,
    known: areas.filter(area => area.reveal === 'known').length,
    revealed: areas.filter(area => area.reveal === 'revealed').length
  };
}

export function exportRealmMapSnapshot(state = createRealmMapState()) {
  const safe = hydrateRealmMapState(state);
  return {
    version: REALM_MAP_SCHEMA_VERSION,
    id: safe.id,
    seed: safe.seed,
    mapMode: safe.mapMode,
    capitalAreaId: safe.capitalAreaId,
    areas: getRealmMapAreas(safe),
    roads: getRealmMapRoads(),
    rivers: cloneRealmMapValue(REALM_MAP_BLUEPRINT.rivers),
    localPowers: getRealmMapLocalPowers(),
    pointsOfInterest: getRealmMapPois(safe),
    futureModeHooks: cloneRealmMapValue(REALM_MAP_MODES)
  };
}
