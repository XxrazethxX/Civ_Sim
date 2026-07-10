import { REALM_CONTROL_TYPES, REALM_MAP_BLUEPRINT, REALM_MAP_MODES } from './realmMapData.js';
import { getRealmMapAreas, getRealmMapControlLabel, getRealmMapLocalPowers, getRealmMapMode, getRealmMapPois, getRealmMapRoads, getRealmMapStageKey } from './realmMap.js';

function realmMapEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function realmMapAttr(value) {
  return realmMapEscape(value).replace(/\n/g, ' ');
}

function selectedClass(selection, kind, id) {
  return selection && selection.kind === kind && selection.id === id ? ' is-selected' : '';
}

function sovereigntyClasses(control = {}) {
  const type = REALM_CONTROL_TYPES[control.type]?.className || 'control-independent';
  const layers = Array.isArray(control.sovereignty)
    ? control.sovereignty.map(key => REALM_CONTROL_TYPES[key]?.className).filter(Boolean)
    : [];
  return [type].concat(layers.map(name => 'layer-' + name)).join(' ');
}

function terrainClass(terrain) {
  return 'terrain-' + String(terrain || 'unknown').toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

function revealLabel(reveal) {
  if (reveal === 'revealed') return 'Revealed';
  if (reveal === 'known') return 'Known terrain';
  if (reveal === 'rumored') return 'Rumored';
  return 'Hidden';
}

function areaPath(area, mode, selection) {
  const controlLabel = getRealmMapControlLabel(area.control);
  const label = `${area.name}, ${area.terrain}, ${revealLabel(area.reveal)}, ${controlLabel}`;
  return `
    <path
      class="realm-region ${terrainClass(area.terrain)} reveal-${area.reveal} ${sovereigntyClasses(area.control)} mode-${realmMapAttr(mode)}${selectedClass(selection, 'area', area.id)}"
      d="${realmMapAttr(area.shape)}"
      data-realm-kind="area"
      data-realm-id="${realmMapAttr(area.id)}"
      tabindex="0"
      role="button"
      aria-label="${realmMapAttr(label)}"
    ></path>
  `;
}

function routePath(route, selection) {
  const safety = Number(route.safety) || 0;
  const risk = safety >= 66 ? 'safe' : safety >= 45 ? 'watched' : 'danger';
  return `
    <path
      class="realm-route route-${risk}${selectedClass(selection, 'route', route.id)}"
      d="${realmMapAttr(route.d)}"
      data-realm-kind="route"
      data-realm-id="${realmMapAttr(route.id)}"
      tabindex="0"
      role="button"
      aria-label="${realmMapAttr(route.name + ', ' + route.type + ', ' + route.status)}"
    ></path>
  `;
}

function riverPath(river) {
  return `<path class="realm-river" d="${realmMapAttr(river.d)}" aria-label="${realmMapAttr(river.name)}"></path>`;
}

function localPowerMarker(power, selection) {
  const x = power.marker?.x || 0;
  const y = power.marker?.y || 0;
  const label = `${power.name}, ${power.type}, stance ${power.stance}`;
  return `
    <g
      class="realm-marker local-power-marker stance-${realmMapAttr(power.stance)}${power.threat ? ' marker-threat' : ''}${selectedClass(selection, 'power', power.id)}"
      data-realm-kind="power"
      data-realm-id="${realmMapAttr(power.id)}"
      tabindex="0"
      role="button"
      aria-label="${realmMapAttr(label)}"
    >
      <rect x="${x - 2.9}" y="${y - 2.9}" width="5.8" height="5.8" rx="0.7"></rect>
      <text x="${x}" y="${y + 1.4}">${power.threat ? '!' : 'P'}</text>
    </g>
  `;
}

function poiMarker(poi, selection) {
  const x = poi.marker?.x || 0;
  const y = poi.marker?.y || 0;
  const obscured = poi.hidden && poi.reveal !== 'revealed';
  const label = obscured ? `Rumored site in ${poi.areaId}` : `${poi.name}, ${poi.type}, ${poi.status}`;
  const glyph = obscured ? '?' : ({ ruin: 'R', shrine: 'S', mine: 'M', bridge: 'B', camp: '!' }[poi.type] || '*');
  return `
    <g
      class="realm-marker poi-marker poi-${realmMapAttr(poi.type)} reveal-${realmMapAttr(poi.reveal)}${obscured ? ' marker-obscured' : ''}${selectedClass(selection, 'poi', poi.id)}"
      data-realm-kind="poi"
      data-realm-id="${realmMapAttr(poi.id)}"
      tabindex="0"
      role="button"
      aria-label="${realmMapAttr(label)}"
    >
      <circle cx="${x}" cy="${y}" r="3"></circle>
      <text x="${x}" y="${y + 1.35}">${glyph}</text>
    </g>
  `;
}

function capitalBuilding(x, y, w, h, roof = 'hut') {
  const roofPath = roof === 'tower'
    ? `M${x - 0.7} ${y} L${x + w / 2} ${y - 4.2} L${x + w + 0.7} ${y} Z`
    : `M${x - 1} ${y} L${x + w / 2} ${y - 3.2} L${x + w + 1} ${y} Z`;
  return `
    <path class="capital-roof" d="${roofPath}"></path>
    <rect class="capital-wall" x="${x}" y="${y}" width="${w}" height="${h}"></rect>
  `;
}

function capitalSettlementMarkup(area, stageKey, selection) {
  const x = area.center.x;
  const y = area.center.y;
  const stage = getRealmMapStageKey(stageKey);
  const buildings = {
    thorp: capitalBuilding(x - 4, y - 1, 6, 4),
    hamlet: capitalBuilding(x - 7, y - 2, 5, 4) + capitalBuilding(x + 1, y - 3, 6, 5),
    village: capitalBuilding(x - 8, y - 3, 5, 4) + capitalBuilding(x - 1, y - 5, 7, 6, 'tower') + capitalBuilding(x + 7, y - 2, 5, 4),
    town: `<path class="capital-palisade" d="M${x - 13} ${y + 5} L${x + 14} ${y + 5} L${x + 13} ${y + 8} L${x - 12} ${y + 8} Z"></path>` +
      capitalBuilding(x - 10, y - 3, 5, 5) + capitalBuilding(x - 3, y - 7, 7, 8, 'tower') + capitalBuilding(x + 6, y - 4, 6, 6),
    city: `<path class="capital-palisade" d="M${x - 15} ${y + 5} L${x + 16} ${y + 5} L${x + 15} ${y + 9} L${x - 14} ${y + 9} Z"></path>` +
      capitalBuilding(x - 13, y - 2, 5, 5) + capitalBuilding(x - 6, y - 7, 6, 9, 'tower') + capitalBuilding(x + 2, y - 10, 8, 12, 'tower') + capitalBuilding(x + 11, y - 4, 5, 6)
  };
  return `
    <g
      class="realm-capital-art capital-stage-${stage}${selectedClass(selection, 'area', area.id)}"
      data-realm-kind="area"
      data-realm-id="${realmMapAttr(area.id)}"
      tabindex="0"
      role="button"
      aria-label="${realmMapAttr(area.name + ' capital silhouette, ' + stage)}"
    >
      <ellipse class="capital-ground" cx="${x}" cy="${y + 6}" rx="16" ry="5"></ellipse>
      ${buildings[stage] || buildings.thorp}
      <path class="capital-banner" d="M${x + 9} ${y - 9} L${x + 9} ${y + 5} M${x + 9} ${y - 9} L${x + 15} ${y - 7} L${x + 9} ${y - 5}"></path>
    </g>
  `;
}

function mapModeButtons(activeMode) {
  return REALM_MAP_MODES.map(mode => `
    <button
      class="mini-btn realm-mode-btn ${mode.id === activeMode ? 'active' : ''}"
      type="button"
      data-realm-mode="${realmMapAttr(mode.id)}"
      aria-pressed="${mode.id === activeMode ? 'true' : 'false'}"
    >${realmMapEscape(mode.label)}</button>
  `).join('');
}

function mapStats(areas, roads, powers, pois) {
  const visiblePois = pois.filter(poi => !poi.hidden || poi.reveal === 'revealed').length;
  const threats = powers.filter(power => power.threat).length + areas.filter(area => /threat|raider|bandit/i.test((area.threatNotes || []).join(' '))).length;
  return `
    <div class="realm-map-stats">
      <div><b>${areas.length}</b><span>Areas</span></div>
      <div><b>${roads.length}</b><span>Routes</span></div>
      <div><b>${powers.length}</b><span>Powers</span></div>
      <div><b>${visiblePois}</b><span>Known POIs</span></div>
      <div><b>${threats}</b><span>Threats</span></div>
    </div>
  `;
}

export function renderRealmMapHtml({ state, stageKey, season, selection } = {}) {
  const mode = getRealmMapMode(state?.mapMode || 'terrain');
  const areas = getRealmMapAreas(state);
  const roads = getRealmMapRoads();
  const powers = getRealmMapLocalPowers();
  const pois = getRealmMapPois(state);
  const capital = areas.find(area => area.id === (state?.capitalAreaId || REALM_MAP_BLUEPRINT.capitalAreaId)) || areas[0];
  const selectedArea = selection?.kind === 'area' ? areas.find(area => area.id === selection.id) : null;
  const svg = `
    <svg class="realm-map-svg season-${realmMapAttr(String(season || 'summer').toLowerCase())} mode-${realmMapAttr(mode.id)}" viewBox="${realmMapAttr(REALM_MAP_BLUEPRINT.viewBox)}" role="img" aria-label="Reach Valley realm map">
      <defs>
        <pattern id="realmMapPixelFog" width="4" height="4" patternUnits="userSpaceOnUse">
          <rect width="4" height="4" fill="rgba(0,0,0,0)"></rect>
          <rect x="0" y="0" width="2" height="2" fill="rgba(255,255,255,.08)"></rect>
        </pattern>
      </defs>
      <rect class="realm-map-water" x="0" y="0" width="100" height="72"></rect>
      <g class="realm-map-areas">${areas.map(area => areaPath(area, mode.id, selection)).join('')}</g>
      <g class="realm-map-rivers">${REALM_MAP_BLUEPRINT.rivers.map(riverPath).join('')}</g>
      <g class="realm-map-roads">${roads.map(route => routePath(route, selection)).join('')}</g>
      ${capital ? capitalSettlementMarkup(capital, stageKey, selection) : ''}
      <g class="realm-map-powers">${powers.map(power => localPowerMarker(power, selection)).join('')}</g>
      <g class="realm-map-pois">${pois.map(poi => poiMarker(poi, selection)).join('')}</g>
    </svg>
  `;

  return `
    <div class="panel realm-map-panel primary-panel">
      <h3><span class="panel-title">Realm Map</span></h3>
      <div class="content">
        <div class="realm-map-toolbar" aria-label="Realm map modes">${mapModeButtons(mode.id)}</div>
        <div class="realm-map-frame" data-realm-map-mode="${realmMapAttr(mode.id)}">${svg}</div>
        <div class="realm-map-legend" aria-label="Realm map legend">
          <span><i class="legend-region"></i> Area</span>
          <span><i class="legend-road"></i> Route</span>
          <span><i class="legend-power"></i> Local power</span>
          <span><i class="legend-poi"></i> POI</span>
          <span><i class="legend-threat"></i> Threat</span>
        </div>
      </div>
    </div>
    <div class="panel realm-map-overview-panel">
      <h3><span class="panel-title">Known Region</span></h3>
      <div class="content">
        <div class="storage-row"><span>Map</span><span>${realmMapEscape(REALM_MAP_BLUEPRINT.name)}</span></div>
        <div class="storage-row"><span>Mode</span><span>${realmMapEscape(mode.label)}</span></div>
        <div class="storage-row"><span>Capital Art</span><span>${realmMapEscape(getRealmMapStageKey(stageKey))}</span></div>
        <div class="storage-row"><span>Selected Area</span><span>${selectedArea ? realmMapEscape(selectedArea.name) : 'None'}</span></div>
        ${mapStats(areas, roads, powers, pois)}
        <div class="realm-map-actions" aria-label="Planned realm actions">
          <button class="mini-btn" type="button" disabled>Scout - planned</button>
          <button class="mini-btn" type="button" disabled>Send Envoy - planned</button>
          <button class="mini-btn" type="button" disabled>Trade - planned</button>
          <button class="mini-btn" type="button" disabled>Patrol - planned</button>
          <button class="mini-btn" type="button" disabled>Build Road - planned</button>
        </div>
        <div class="box-sub always-info">${realmMapEscape(mode.desc)}</div>
      </div>
    </div>
  `;
}
