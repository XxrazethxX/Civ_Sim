// Generated compatibility bundle from systems/*.js.
// Source modules remain authoritative; regenerate after module edits.


// ---- state.js ----
const stateSystem = {
  id: 'state',
  owns: ['saveable game state', 'balance constants', 'progression thresholds', 'debug snapshots'],
  boundary: 'Simulation state is serializable data. DOM nodes, timers, and browser-only objects stay outside saves.'
};

function cloneForSimulation(value) {
  return JSON.parse(JSON.stringify(value));
}

function makePacingSnapshot(game, helpers = {}) {
  const stage = helpers.getProgressionStage ? helpers.getProgressionStage() : { label: 'Unknown', key: 'unknown' };
  const metrics = helpers.getPopulationMetrics ? helpers.getPopulationMetrics() : null;
  const production = helpers.getJobProduction ? helpers.getJobProduction() : null;
  return {
    time: game.time,
    population: game.population,
    stage: stage.label || stage.key,
    food: Math.floor(game.resources?.food || 0),
    wood: Math.floor(game.resources?.wood || 0),
    stone: Math.floor(game.resources?.stone || 0),
    housing: game.housing || 0,
    stability: metrics?.needs?.overall ?? null,
    foodNet: production ? Number((production.food - (helpers.getFoodConsumption?.() || 0)).toFixed(2)) : null
  };
}


// ---- buildings.js ----
const buildingsSystem = {
  id: 'buildings',
  owns: ['building definitions', 'prerequisites', 'land use', 'conversions', 'build queue'],
  renderSurface: 'Buildings tab and Land Use modal',
  qualityRule: 'Construction should move through the queue; definitions should not mutate during render.'
};

function summarizeBuildQueue(game) {
  const queue = Array.isArray(game.buildQueue) ? game.buildQueue : [];
  return {
    queued: queue.length,
    activeLimit: Math.max(1, game.modifiers?.buildParallelProjects || 1),
    resources: queue.reduce((totals, project) => {
      Object.entries(project.cost || {}).forEach(([resource, required]) => {
        const paid = project.paid?.[resource] || 0;
        totals[resource] = totals[resource] || { paid: 0, remaining: 0 };
        totals[resource].paid += Math.min(required, paid);
        totals[resource].remaining += Math.max(0, required - paid);
      });
      return totals;
    }, {})
  };
}


// ---- population.js ----
const populationSystem = {
  id: 'population',
  owns: ['worker records', 'ages', 'classes', 'jobs', 'births', 'deaths', 'migration', 'social pressure'],
  canonical: 'workers[] records are the source of truth; aggregate age/class/job objects are derived compatibility views.'
};

const AGE_KEYS = ['children', 'adults', 'elders'];
const CLASS_KEYS = ['peasants', 'skilled', 'elites'];

function nextWorkerId(game) {
  game.workerSeq = Math.max(0, Number(game.workerSeq) || 0) + 1;
  return `w${game.workerSeq}`;
}

function normalizeAge(age) {
  return AGE_KEYS.includes(age) ? age : 'adults';
}

function normalizeClass(classType) {
  return CLASS_KEYS.includes(classType) ? classType : 'peasants';
}

function normalizeJob(game, job) {
  return game.jobs && Object.prototype.hasOwnProperty.call(game.jobs, job) ? job : 'idle';
}

function createWorker(game, { age = 'adults', classType = 'peasants', job = 'idle', injured = 0 } = {}) {
  return {
    id: nextWorkerId(game),
    age: normalizeAge(age),
    classType: normalizeClass(classType),
    job: normalizeJob(game, job),
    injured: Math.max(0, Math.floor(Number(injured) || 0))
  };
}

function pushWorkers(game, count, template) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  for (let i = 0; i < n; i++) game.workers.push(createWorker(game, template));
}

function migrateAggregatesToWorkers(game) {
  game.workers = [];
  game.workerSeq = 0;
  const jobs = Object.keys(game.jobs || { idle: 0 });
  const jobAges = game.jobAges || {};
  const classJobs = game.classJobs || {};
  for (const job of jobs) {
    const total = Math.max(0, Math.floor(game.jobs[job] || 0));
    if (!total) continue;
    const ages = jobAges[job] || { adults: total };
    const classes = classJobs[job] || { peasants: total };
    const agePool = [];
    AGE_KEYS.forEach(age => pushWorkers({ workers: agePool, jobs: game.jobs, workerSeq: game.workerSeq }, 0));
    AGE_KEYS.forEach(age => {
      for (let i = 0; i < Math.max(0, Math.floor(ages[age] || 0)); i++) agePool.push(age);
    });
    while (agePool.length < total) agePool.push('adults');
    const classPool = [];
    CLASS_KEYS.forEach(classType => {
      for (let i = 0; i < Math.max(0, Math.floor(classes[classType] || 0)); i++) classPool.push(classType);
    });
    while (classPool.length < total) classPool.push('peasants');
    for (let i = 0; i < total; i++) pushWorkers(game, 1, { age: agePool[i], classType: classPool[i], job });
  }
  const tracked = game.workers.length;
  const population = Math.max(0, Math.floor(game.population || 0));
  if (tracked < population) pushWorkers(game, population - tracked, { age: 'adults', classType: 'peasants', job: 'idle' });
  return game.workers;
}

function ensureWorkerRecords(game) {
  if (!Array.isArray(game.workers) || !game.workers.length) migrateAggregatesToWorkers(game);
  game.workers = game.workers.filter(Boolean).map(worker => ({
    id: worker.id || nextWorkerId(game),
    age: normalizeAge(worker.age),
    classType: normalizeClass(worker.classType),
    job: normalizeJob(game, worker.job),
    injured: Math.max(0, Math.floor(Number(worker.injured) || 0))
  }));
  return game.workers;
}

function applyWorkerRecordsToGame(game) {
  ensureWorkerRecords(game);
  const jobs = Object.keys(game.jobs || { idle: 0 });
  const ages = { children: 0, adults: 0, elders: 0 };
  const classes = { peasants: 0, skilled: 0, elites: 0 };
  const jobTotals = Object.fromEntries(jobs.map(job => [job, 0]));
  const jobAges = Object.fromEntries(jobs.map(job => [job, { adults: 0, children: 0, elders: 0 }]));
  const classJobs = Object.fromEntries(jobs.map(job => [job, { peasants: 0, skilled: 0, elites: 0 }]));
  for (const worker of game.workers) {
    const job = normalizeJob(game, worker.job);
    const age = normalizeAge(worker.age);
    const classType = normalizeClass(worker.classType);
    ages[age]++;
    classes[classType]++;
    jobTotals[job] = (jobTotals[job] || 0) + 1;
    jobAges[job] = jobAges[job] || { adults: 0, children: 0, elders: 0 };
    jobAges[job][age]++;
    classJobs[job] = classJobs[job] || { peasants: 0, skilled: 0, elites: 0 };
    classJobs[job][classType]++;
  }
  game.population = game.workers.length;
  game.ages = Object.assign(game.ages || {}, ages);
  game.classes = Object.assign(game.classes || {}, classes);
  Object.assign(game.jobs, jobTotals);
  game.jobAges = jobAges;
  game.classJobs = classJobs;
  return game;
}

function addWorkerRecord(game, template) {
  ensureWorkerRecords(game);
  game.workers.push(createWorker(game, template));
  applyWorkerRecordsToGame(game);
  return game.workers[game.workers.length - 1];
}

function removeWorkerRecords(game, { age, classType, job, count = 1 } = {}) {
  ensureWorkerRecords(game);
  let left = Math.max(0, Math.floor(Number(count) || 0));
  const removed = [];
  game.workers = game.workers.filter(worker => {
    if (left <= 0) return true;
    if (age && worker.age !== age) return true;
    if (classType && worker.classType !== classType) return true;
    if (job && worker.job !== job) return true;
    removed.push(worker);
    left--;
    return false;
  });
  applyWorkerRecordsToGame(game);
  return removed;
}

function assignWorkerRecords(game, { from = 'idle', to = 'idle', age, classType, count = 1 } = {}) {
  ensureWorkerRecords(game);
  let left = Math.max(0, Math.floor(Number(count) || 0));
  let moved = 0;
  for (const worker of game.workers) {
    if (left <= 0) break;
    if (from && worker.job !== from) continue;
    if (age && worker.age !== age) continue;
    if (classType && worker.classType !== classType) continue;
    worker.job = normalizeJob(game, to);
    left--;
    moved++;
  }
  applyWorkerRecordsToGame(game);
  return moved;
}

function ageWorkerRecords(game, { from = 'children', to = 'adults', job, count = 1 } = {}) {
  ensureWorkerRecords(game);
  let left = Math.max(0, Math.floor(Number(count) || 0));
  let changed = 0;
  for (const worker of game.workers) {
    if (left <= 0) break;
    if (worker.age !== from) continue;
    worker.age = normalizeAge(to);
    worker.job = job ? normalizeJob(game, job) : normalizeJob(game, worker.job);
    left--;
    changed++;
  }
  applyWorkerRecordsToGame(game);
  return changed;
}


// ---- military.js ----
const militarySystem = {
  id: 'military',
  owns: ['raid threat', 'raid battles', 'unit matchups', 'conquest map', 'scouting'],
  qualityRule: 'Combat should expose readable tactical causes and never require a full tab rerender while a modal battle is active.'
};

function summarizeForces(jobs = {}) {
  return {
    frontline: (jobs.guard || 0) + (jobs.soldier || 0) + (jobs.grunt || 0),
    ranged: jobs.archer || 0,
    support: (jobs.scout || 0) + (jobs.medic || 0),
    siege: jobs.sapper || 0
  };
}


// ---- trade.js ----
const tradeSystem = {
  id: 'trade',
  owns: ['market unlocks', 'exchange prices', 'trade routes', 'caravans', 'mercenaries'],
  qualityRule: 'Prices and caravan timers should update smoothly and be inspectable without forcing a tab rebuild.'
};

function marketUnlocked(game) {
  return !!game.hasMarket;
}


// ---- religion.js ----
const religionSystem = {
  id: 'religion',
  owns: ['religious law', 'deities', 'faith spending', 'rituals', 'doctrine', 'favor'],
  qualityRule: 'Religion should stay wizard-like: choose law first, deity only when the law requires one.'
};

function religionSummary(game) {
  return {
    law: game.policies?.religion || game.religiousLaw || 'neutral',
    deity: game.deity || null,
    faith: Math.floor(game.resources?.faith || 0)
  };
}


// ---- ui.js ----
const uiSystem = {
  id: 'ui',
  owns: ['render scheduling', 'tooltips', 'modals', 'masonry layout', 'accessibility labels', 'device classes'],
  qualityRule: 'UI helpers may read simulation state but should not advance gameplay.'
};

function normalizeNativeTooltips(root = document) {
  root.querySelectorAll('[title]').forEach(el => {
    const value = el.getAttribute('title');
    if (!value) return;
    el.dataset.uiTip = el.dataset.uiTip || value;
    el.removeAttribute('title');
    if (!el.getAttribute('aria-label') && ['BUTTON', 'SELECT'].includes(el.tagName)) {
      el.setAttribute('aria-label', (el.textContent || el.value || value).trim().replace(/\s+/g, ' '));
    }
  });
}

function createRenderScheduler(renderers) {
  let lastActiveTab = '';
  let lastSecond = -1;
  return function schedule({ activeTab, time, dropdownActive }) {
    const activeChanged = activeTab !== lastActiveTab;
    const secondChanged = time !== lastSecond;
    lastActiveTab = activeTab;
    lastSecond = time;
    if (dropdownActive) return { fullTab: false, hud: true };
    if (activeChanged) return { fullTab: true, hud: true };
    if (['Military', 'Trade', 'Population'].includes(activeTab)) return { fullTab: false, hud: secondChanged };
    return { fullTab: true, hud: true };
  };
}

function createInspectorHost({
  id = 'inspectorHost',
  titleId = 'inspectorTitle',
  bodyId = 'inspectorBody',
  documentRef = document,
  onOpen,
  onClose
} = {}) {
  let host = documentRef.getElementById(id);
  if (!host) {
    host = documentRef.createElement('aside');
    host.id = id;
    documentRef.body.appendChild(host);
  }
  host.classList.add('inspector-host');
  host.setAttribute('role', 'complementary');
  host.setAttribute('aria-hidden', 'true');
  host.innerHTML = `
    <section class="inspector-panel" aria-labelledby="${titleId}" tabindex="-1">
      <div class="inspector-head">
        <div>
          <div class="inspector-kicker">Inspector</div>
          <h2 id="${titleId}">Details</h2>
          <div class="inspector-subtitle" id="inspectorSubtitle"></div>
        </div>
        <button class="detail-close inspector-close" type="button" data-inspector-close aria-label="Close inspector">x</button>
      </div>
      <div class="inspector-body" id="${bodyId}"></div>
    </section>
  `;

  const panel = host.querySelector('.inspector-panel');
  const title = host.querySelector(`#${titleId}`);
  const subtitle = host.querySelector('#inspectorSubtitle');
  const body = host.querySelector(`#${bodyId}`);
  const closeButton = host.querySelector('[data-inspector-close]');
  let previousFocus = null;

  function close({ restoreFocus = true } = {}) {
    if (!host.classList.contains('show')) return;
    host.classList.remove('show');
    host.setAttribute('aria-hidden', 'true');
    documentRef.body.classList.remove('inspector-open');
    if (restoreFocus && previousFocus && documentRef.contains(previousFocus)) {
      previousFocus.focus();
    }
    previousFocus = null;
    onClose?.();
  }

  function open({ title: nextTitle = 'Details', subtitle: nextSubtitle = '', html = '' } = {}) {
    previousFocus = documentRef.activeElement;
    title.textContent = nextTitle;
    subtitle.textContent = nextSubtitle;
    subtitle.style.display = nextSubtitle ? '' : 'none';
    body.innerHTML = html;
    host.classList.add('show');
    host.setAttribute('aria-hidden', 'false');
    documentRef.body.classList.add('inspector-open');
    onOpen?.(body);
    requestAnimationFrame(() => (closeButton || panel)?.focus());
  }

  closeButton.onclick = () => close();
  documentRef.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !host.classList.contains('show')) return;
    if (documentRef.querySelector('.detail-overlay.show')) return;
    event.preventDefault();
    close();
  });

  return {
    host,
    panel,
    body,
    open,
    close,
    isOpen: () => host.classList.contains('show')
  };
}


// ---- simulation.js ----
const simulationSystem = {
  id: 'simulation',
  owns: ['pacing harness', 'population milestone smoke tests', 'balance reports'],
  qualityRule: 'Simulation tests should be deterministic enough to compare milestones before and after balance changes.'
};

function createPacingHarness({ game, tick, snapshot, prepareMilestone }) {
  const milestones = [10, 50, 200, 500, 2000];
  return {
    milestones,
    run({ maxTicksPerMilestone = 20000 } = {}) {
      const results = [];
      for (const target of milestones) {
        if (prepareMilestone) prepareMilestone(target);
        let ticks = 0;
        while ((game.population || 0) < target && ticks < maxTicksPerMilestone) {
          tick();
          ticks++;
        }
        results.push({ target, reached: (game.population || 0) >= target, ticks, snapshot: snapshot ? snapshot() : null });
      }
      return results;
    }
  };
}


// ---- realmMapData.js ----
const realmMapSystem = {
  id: 'realmMap',
  owns: ['realm map schema', 'province topology', 'map modes', 'reveal/control hooks'],
  boundary: 'Realm Map stores location, topology, reveal, ownership/control hooks, and event targets. Economy, population, military, religion, and characters remain owned by existing systems.'
};

const REALM_MAP_SCHEMA_VERSION = 1;

const REALM_MAP_MODES = [
  { id: 'terrain', label: 'Terrain', desc: 'Default terrain, fog, roads, and landmarks.' },
  { id: 'political', label: 'Control', desc: 'Crown land, local polities, disputed influence, and foreign hooks.' },
  { id: 'roads', label: 'Roads', desc: 'Routes, passes, fords, and future trade paths.' },
  { id: 'threat', label: 'Threat', desc: 'Visible danger and hidden-risk placeholders.' },
  { id: 'influence', label: 'Influence', desc: 'Soft control, local powers, and future relationship pressure.' }
];

const REALM_MAP_FUTURE_MODES = [
  'loyalty',
  'unrest',
  'houses',
  'claims',
  'faith',
  'culture',
  'economy',
  'development',
  'warfronts',
  'occupation',
  'devastation',
  'trade'
];

const REALM_CONTROL_TYPES = {
  crown_land: { label: 'Crown land', className: 'control-crown' },
  local_independent_polity: { label: 'Independent local polity', className: 'control-independent' },
  vassal: { label: 'Vassal', className: 'control-vassal' },
  client_state: { label: 'Client state', className: 'control-client' },
  satellite_state: { label: 'Satellite state', className: 'control-satellite' },
  puppet_ruler: { label: 'Puppet ruler', className: 'control-puppet' },
  protectorate: { label: 'Protectorate', className: 'control-protectorate' },
  tributary: { label: 'Tributary', className: 'control-tributary' },
  occupied_dependency: { label: 'Occupied dependency', className: 'control-occupied' },
  disputed_claim: { label: 'Disputed claim', className: 'control-disputed' },
  contested_sphere: { label: 'Contested sphere', className: 'control-contested' },
  foreign_guarantee: { label: 'Foreign guarantee', className: 'control-guaranteed' },
  rival_influence: { label: 'Rival influence', className: 'control-rival' }
};

const REALM_MAP_BLUEPRINT = {
  id: 'reach-valley-v1',
  seed: 'reach-valley-codex-slice-1',
  name: 'Reach Valley',
  capitalAreaId: 'reachfold',
  viewBox: '0 0 100 72',
  rivers: [
    { id: 'river-ashrun', name: 'Ashrun River', d: 'M11 3 C19 12 22 22 30 31 C39 41 46 44 54 50 C65 58 74 62 91 69' },
    { id: 'river-greyford', name: 'Greyford Branch', d: 'M69 8 C70 18 72 27 76 38 C79 46 82 55 89 66' }
  ],
  areas: [
    {
      id: 'reachfold',
      name: 'Reachfold',
      provinceName: 'Heart Meadow',
      terrain: 'meadow',
      biome: 'temperate valley',
      seasonHooks: { spring: 'green fields', summer: 'dry-gold lanes', autumn: 'harvest smoke', winter: 'frosted palisades' },
      shape: 'M38 31 L50 27 L62 33 L64 45 L54 55 L40 54 L31 44 L33 36 Z',
      center: { x: 48, y: 42 },
      capital: true,
      reveal: 'revealed',
      control: { type: 'crown_land', realmId: 'reach', influence: { reach: 100 }, sovereignty: ['crown_land'] },
      threatNotes: ['Low visible threat near the settlement.'],
      opportunityNotes: ['Future capital districts and roads anchor here.'],
      futureHooks: {
        claims: [],
        houses: ['founding families'],
        warfronts: [],
        culture: 'reach-valley',
        faith: 'local rites',
        unrest: 0,
        prosperity: 38,
        devastation: 0,
        occupation: null,
        diplomacy: [],
        tribute: null,
        guarantees: []
      }
    },
    {
      id: 'pineward',
      name: 'Pineward',
      provinceName: 'Northwood Fringe',
      terrain: 'forest',
      biome: 'cold pinewood',
      seasonHooks: { spring: 'moss bloom', summer: 'resin shade', autumn: 'red needles', winter: 'snow-dark pines' },
      shape: 'M15 7 L34 9 L38 24 L29 34 L12 31 L7 17 Z',
      center: { x: 23, y: 21 },
      reveal: 'revealed',
      control: { type: 'local_independent_polity', realmId: 'woodwise', influence: { reach: 25, woodwise: 68 }, sovereignty: ['local_independent_polity'] },
      threatNotes: ['Wolves and woodwise tolls slow travel.'],
      opportunityNotes: ['Timber, charcoal, and early scout routes.'],
      futureHooks: {
        claims: ['old-forest-rights'],
        houses: ['woodwise elders'],
        warfronts: [],
        culture: 'pine clans',
        faith: 'grove rites',
        unrest: 12,
        prosperity: 24,
        devastation: 0,
        occupation: null,
        diplomacy: ['contact', 'gift', 'forest charter'],
        tribute: null,
        guarantees: []
      }
    },
    {
      id: 'stonefang',
      name: 'Stonefang Pass',
      provinceName: 'Western Teeth',
      terrain: 'mountain',
      biome: 'high pass',
      seasonHooks: { spring: 'thaw falls', summer: 'clear scree', autumn: 'cold winds', winter: 'closed pass' },
      shape: 'M5 38 L23 35 L32 48 L25 65 L7 63 L1 50 Z',
      center: { x: 17, y: 51 },
      reveal: 'known',
      control: { type: 'contested_sphere', realmId: 'none', influence: { reach: 18, emberknife: 28, stoneward: 22 }, sovereignty: ['contested_sphere', 'rival_influence'] },
      threatNotes: ['Rumored bandit lookouts in the upper pass.'],
      opportunityNotes: ['Iron signs and a future road cut.'],
      futureHooks: {
        claims: ['pass-toll-right'],
        houses: [],
        warfronts: ['future western pass front'],
        culture: 'highland fringe',
        faith: 'wayside stones',
        unrest: 18,
        prosperity: 14,
        devastation: 4,
        occupation: null,
        diplomacy: [],
        tribute: null,
        guarantees: []
      }
    },
    {
      id: 'elderbarrow',
      name: 'Elder Barrow',
      provinceName: 'Old Kings Mound',
      terrain: 'moor',
      biome: 'mist barrowland',
      seasonHooks: { spring: 'wet heather', summer: 'droning flies', autumn: 'red grass', winter: 'white fog' },
      shape: 'M30 6 L47 2 L56 13 L53 26 L39 28 L31 22 Z',
      center: { x: 43, y: 15 },
      reveal: 'rumored',
      control: { type: 'disputed_claim', realmId: 'none', influence: { reach: 12, thornmere: 18 }, sovereignty: ['disputed_claim'] },
      threatNotes: ['Rumors mention grave robbers and old oaths.'],
      opportunityNotes: ['Ruins can become knowledge, faith, or legitimacy hooks later.'],
      futureHooks: {
        claims: ['buried-king-oath'],
        houses: ['forgotten barrow line'],
        warfronts: [],
        culture: 'old valley',
        faith: 'ancestral',
        unrest: 8,
        prosperity: 6,
        devastation: 9,
        occupation: null,
        diplomacy: [],
        tribute: null,
        guarantees: []
      }
    },
    {
      id: 'greyford',
      name: 'Greyford Crossing',
      provinceName: 'Eastern Ford',
      terrain: 'riverland',
      biome: 'ford and reeds',
      seasonHooks: { spring: 'high river', summer: 'reed barges', autumn: 'brown shallows', winter: 'thin ice' },
      shape: 'M62 28 L80 25 L91 36 L85 50 L70 51 L62 42 Z',
      center: { x: 76, y: 39 },
      reveal: 'revealed',
      control: { type: 'client_state', realmId: 'greyford', influence: { reach: 38, greyford: 52 }, sovereignty: ['client_state', 'foreign_guarantee'] },
      threatNotes: ['The ford is open, but toll disputes can disrupt trade.'],
      opportunityNotes: ['Best early neighbor for contact and trade.'],
      futureHooks: {
        claims: ['ford-toll'],
        houses: ['greyford factors'],
        warfronts: [],
        culture: 'river traders',
        faith: 'road shrines',
        unrest: 10,
        prosperity: 44,
        devastation: 0,
        occupation: null,
        diplomacy: ['trade', 'envoy', 'guarantee'],
        tribute: null,
        guarantees: ['thornmere bridge oath']
      }
    },
    {
      id: 'moonwell',
      name: 'Moonwell Grove',
      provinceName: 'Silver Copse',
      terrain: 'sacred grove',
      biome: 'wet woodland',
      seasonHooks: { spring: 'bright pools', summer: 'fireflies', autumn: 'silver leaves', winter: 'still water' },
      shape: 'M62 7 L78 5 L86 17 L82 28 L65 27 L58 16 Z',
      center: { x: 72, y: 17 },
      reveal: 'known',
      control: { type: 'protectorate', realmId: 'moonwell', influence: { reach: 20, moonwell: 61 }, sovereignty: ['protectorate'] },
      threatNotes: ['Hidden details remain behind priestly silence.'],
      opportunityNotes: ['Shrine sponsorship and faith route hooks.'],
      futureHooks: {
        claims: [],
        houses: ['grove keepers'],
        warfronts: [],
        culture: 'grove folk',
        faith: 'moonwell cult',
        unrest: 4,
        prosperity: 19,
        devastation: 0,
        occupation: null,
        diplomacy: ['sponsor shrine', 'send offering'],
        tribute: 'ritual gifts',
        guarantees: []
      }
    },
    {
      id: 'southmere',
      name: 'Southmere Fields',
      provinceName: 'Low Grainland',
      terrain: 'farmland',
      biome: 'low fields',
      seasonHooks: { spring: 'wet furrows', summer: 'grain heat', autumn: 'full sheaves', winter: 'black mud' },
      shape: 'M37 54 L57 52 L69 64 L62 71 L42 71 L31 63 Z',
      center: { x: 51, y: 63 },
      reveal: 'known',
      control: { type: 'tributary', realmId: 'southmere', influence: { reach: 31, southmere: 48 }, sovereignty: ['tributary'] },
      threatNotes: ['Harvest theft and road pressure possible.'],
      opportunityNotes: ['Future granary roads and food contracts.'],
      futureHooks: {
        claims: ['grain-tithe'],
        houses: ['southmere reeves'],
        warfronts: [],
        culture: 'field villages',
        faith: 'harvest rites',
        unrest: 14,
        prosperity: 36,
        devastation: 0,
        occupation: null,
        diplomacy: ['aid', 'grain bargain'],
        tribute: 'seasonal grain',
        guarantees: []
      }
    },
    {
      id: 'redcap_hollow',
      name: 'Redcap Hollow',
      provinceName: 'Bandit Hollow',
      terrain: 'badland',
      biome: 'scrub ravine',
      seasonHooks: { spring: 'thorn bloom', summer: 'dust heat', autumn: 'dry grass', winter: 'hard frost' },
      shape: 'M70 51 L88 50 L98 61 L95 71 L72 70 L62 63 Z',
      center: { x: 82, y: 62 },
      reveal: 'rumored',
      control: { type: 'rival_influence', realmId: 'emberknife', influence: { reach: 6, emberknife: 74 }, sovereignty: ['rival_influence', 'contested_sphere'] },
      threatNotes: ['Nearby threat: Emberknife raiders. Hidden camps likely.'],
      opportunityNotes: ['Patrol and negotiation hooks before any war system.'],
      futureHooks: {
        claims: [],
        houses: [],
        warfronts: ['future hollow suppression front'],
        culture: 'ravine outcasts',
        faith: 'none known',
        unrest: 42,
        prosperity: 8,
        devastation: 12,
        occupation: null,
        diplomacy: ['threaten', 'negotiate', 'patrol'],
        tribute: 'extortion demand',
        guarantees: []
      }
    },
    {
      id: 'thornmere',
      name: 'Thornmere March',
      provinceName: 'Old Road March',
      terrain: 'hills',
      biome: 'thorn hills',
      seasonHooks: { spring: 'green thorn', summer: 'dust road', autumn: 'red briars', winter: 'ice ruts' },
      shape: 'M83 10 L98 9 L100 29 L91 39 L80 27 Z',
      center: { x: 91, y: 24 },
      reveal: 'rumored',
      control: { type: 'foreign_guarantee', realmId: 'thornmere', influence: { reach: 9, thornmere: 63 }, sovereignty: ['local_independent_polity', 'foreign_guarantee'] },
      threatNotes: ['A minor lord watches the ford and old road.'],
      opportunityNotes: ['Potential diplomacy, guarantee, tribute, or claim pressure later.'],
      futureHooks: {
        claims: ['old-road-watch'],
        houses: ['house thornmere'],
        warfronts: [],
        culture: 'marcher',
        faith: 'court chapel',
        unrest: 16,
        prosperity: 31,
        devastation: 0,
        occupation: null,
        diplomacy: ['envoy', 'trade', 'guarantee', 'tribute'],
        tribute: null,
        guarantees: ['greyford ford']
      }
    }
  ],
  roads: [
    { id: 'road-reach-pineward', name: 'Pineward Track', from: 'reachfold', to: 'pineward', type: 'forest track', status: 'rough', safety: 62, d: 'M44 39 C37 32 31 27 24 22' },
    { id: 'road-reach-greyford', name: 'Greyford Road', from: 'reachfold', to: 'greyford', type: 'ford road', status: 'open', safety: 74, d: 'M55 42 C62 41 69 40 76 39' },
    { id: 'road-greyford-thornmere', name: 'Old Thorn Road', from: 'greyford', to: 'thornmere', type: 'march road', status: 'watched', safety: 49, d: 'M80 36 C83 31 87 27 91 24' },
    { id: 'road-reach-stonefang', name: 'Stonefang Cut', from: 'reachfold', to: 'stonefang', type: 'mountain pass', status: 'dangerous', safety: 35, d: 'M40 45 C32 48 25 51 18 54' }
  ],
  localPowers: [
    {
      id: 'woodwise_clans',
      name: 'Woodwise Clans',
      areaId: 'pineward',
      type: 'clan',
      stance: 'wary',
      traits: ['forest tolls', 'kinsworn', 'hard to tax'],
      influence: { reach: 25, local: 68 },
      agenda: 'Keep the old forest rights untouched.',
      depth: 'shallow',
      marker: { x: 24, y: 18 },
      futureHooks: ['leaders', 'grievances', 'forest claims', 'tribute talks']
    },
    {
      id: 'greyford_factors',
      name: 'Greyford Factors',
      areaId: 'greyford',
      type: 'trade post',
      stance: 'open',
      traits: ['river tolls', 'merchant kin', 'contract minded'],
      influence: { reach: 38, local: 52 },
      agenda: 'Turn safe roads into predictable toll income.',
      depth: 'shallow',
      marker: { x: 78, y: 41 },
      futureHooks: ['trade diplomacy', 'leaders', 'deals', 'guarantees']
    },
    {
      id: 'lord_thornmere',
      name: 'Lord Aldric of Thornmere',
      areaId: 'thornmere',
      type: 'minor lord',
      stance: 'calculating',
      traits: ['old claim', 'bridge oath', 'keeps records'],
      influence: { reach: 9, local: 63 },
      agenda: 'Keep Greyford dependent on Thornmere protection.',
      depth: 'shallow',
      marker: { x: 91, y: 23 },
      futureHooks: ['house', 'claims', 'diplomacy', 'tribute', 'vassalage']
    },
    {
      id: 'emberknife_camp',
      name: 'Emberknife Camp',
      areaId: 'redcap_hollow',
      type: 'camp',
      stance: 'hostile',
      traits: ['raiders', 'hidden lookouts', 'takes tribute'],
      influence: { reach: 6, local: 74 },
      agenda: 'Feed on road fear before the valley organizes patrols.',
      depth: 'shallow',
      marker: { x: 83, y: 62 },
      threat: true,
      futureHooks: ['warfronts', 'patrols', 'negotiation', 'occupation']
    }
  ],
  pointsOfInterest: [
    {
      id: 'moonwell_shrine',
      name: 'Moonwell Shrine',
      areaId: 'moonwell',
      type: 'shrine',
      status: 'rumored blessing',
      reward: 'faith legitimacy and shrine sponsorship hooks',
      risk: 'priestly silence hides politics',
      strategicValue: 'Faith contact and soft-power route.',
      inspectable: true,
      futureOwnable: true,
      marker: { x: 72, y: 16 },
      futureHooks: ['garrison', 'restoration', 'sponsorship', 'province integration']
    },
    {
      id: 'elder_barrow_ruin',
      name: 'Elder Barrow Ruin',
      areaId: 'elderbarrow',
      type: 'ruin',
      status: 'rumored',
      reward: 'knowledge, legitimacy, or ancestral claim hooks',
      risk: 'grave robbers and oath disputes',
      strategicValue: 'Old-right claim pressure.',
      inspectable: true,
      futureOwnable: true,
      marker: { x: 43, y: 15 },
      futureHooks: ['restoration', 'house grants', 'faith conflict']
    },
    {
      id: 'stonefang_iron',
      name: 'Stonefang Iron Seam',
      areaId: 'stonefang',
      type: 'mine',
      status: 'known signs',
      reward: 'future tools, steel, and pass-control value',
      risk: 'dangerous road and rival influence',
      strategicValue: 'Resource site and military logistics hook.',
      inspectable: true,
      futureOwnable: true,
      marker: { x: 17, y: 52 },
      futureHooks: ['leasing', 'garrison', 'house grant', 'road building']
    },
    {
      id: 'old_grey_bridge',
      name: 'Old Grey Bridge',
      areaId: 'greyford',
      type: 'bridge',
      status: 'usable but watched',
      reward: 'safer trade and road-control hook',
      risk: 'toll disputes',
      strategicValue: 'Road chokepoint.',
      inspectable: true,
      futureOwnable: false,
      marker: { x: 80, y: 37 },
      futureHooks: ['restoration', 'patrol', 'trade route upgrade']
    },
    {
      id: 'redcap_watch',
      name: 'Redcap Watchfire',
      areaId: 'redcap_hollow',
      type: 'camp',
      status: 'hidden threat',
      reward: 'future patrol target',
      risk: 'raiders may watch roads before they are revealed',
      strategicValue: 'Threat source and event-chain anchor.',
      inspectable: true,
      futureOwnable: false,
      marker: { x: 87, y: 61 },
      hidden: true,
      futureHooks: ['patrol', 'negotiation', 'warfront', 'occupation']
    }
  ]
};


// ---- realmMap.js ----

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

function getRealmMapMode(id) {
  return REALM_MAP_MODES.find(mode => mode.id === id) || REALM_MAP_MODES[0];
}

function createRealmMapState(seed = REALM_MAP_BLUEPRINT.seed) {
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

function hydrateRealmMapState(existing = {}, options = {}) {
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

function getRealmMapAreas(state = createRealmMapState()) {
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

function getRealmMapRoads() {
  return REALM_MAP_BLUEPRINT.roads.map(cloneRealmMapValue);
}

function getRealmMapLocalPowers() {
  return REALM_MAP_BLUEPRINT.localPowers.map(cloneRealmMapValue);
}

function getRealmMapPois(state = createRealmMapState()) {
  const safe = hydrateRealmMapState(state);
  const areaReveal = safe.reveal || {};
  return REALM_MAP_BLUEPRINT.pointsOfInterest.map(poi => {
    const reveal = normalizeReveal(areaReveal[poi.areaId], 'hidden');
    return Object.assign({}, cloneRealmMapValue(poi), { reveal });
  });
}

function getRealmMapArea(state, id) {
  return getRealmMapAreas(state).find(area => area.id === id) || null;
}

function getRealmMapRoute(id) {
  return REALM_MAP_BLUEPRINT.roads.find(road => road.id === id) || null;
}

function getRealmMapLocalPower(id) {
  return REALM_MAP_BLUEPRINT.localPowers.find(power => power.id === id) || null;
}

function getRealmMapPoi(state, id) {
  return getRealmMapPois(state).find(poi => poi.id === id) || null;
}

function getRealmMapAreaRoutes(areaId) {
  return REALM_MAP_BLUEPRINT.roads.filter(road => road.from === areaId || road.to === areaId);
}

function getRealmMapAreaLocalPowers(areaId) {
  return REALM_MAP_BLUEPRINT.localPowers.filter(power => power.areaId === areaId);
}

function getRealmMapAreaPois(areaId, state = createRealmMapState()) {
  return getRealmMapPois(state).filter(poi => poi.areaId === areaId);
}

function getRealmMapControlLabel(control = {}) {
  const type = REALM_CONTROL_TYPES[control.type] || REALM_CONTROL_TYPES.local_independent_polity;
  const layers = Array.isArray(control.sovereignty)
    ? control.sovereignty.map(key => REALM_CONTROL_TYPES[key]?.label).filter(Boolean)
    : [];
  return layers.length ? layers.join(' + ') : type.label;
}

function getRealmMapStageKey(stageKey = 'thorp') {
  if (['smallCity', 'mediumCity', 'bigCity'].includes(stageKey)) return 'city';
  if (['smallTown', 'mediumTown', 'bigTown', 'fortifiedTown'].includes(stageKey)) return 'town';
  if (['village', 'mediumVillage', 'bigVillage'].includes(stageKey)) return 'village';
  if (stageKey === 'hamlet') return 'hamlet';
  return 'thorp';
}

function getRealmMapCounts(state = createRealmMapState()) {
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

function exportRealmMapSnapshot(state = createRealmMapState()) {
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


// ---- realmMapRenderer.js ----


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

function renderRealmMapHtml({ state, stageKey, season, selection } = {}) {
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


// ---- registry.js ----









const SYSTEM_MODULES = {
  state: stateSystem,
  buildings: buildingsSystem,
  population: populationSystem,
  military: militarySystem,
  trade: tradeSystem,
  religion: religionSystem,
  ui: uiSystem,
  simulation: simulationSystem,
  realmMap: realmMapSystem
};


// ---- villageTheme.js ----
/*
  Village Theme test track
  BPM: 90
  Key: D major
  Loop length: 16 bars, 4/4, 64 beats, about 42.67 seconds
  Mood: warm, peaceful, humble, and lightly hopeful early medieval village
  Instruments: soft square lead, triangle bass, soft pulse arpeggio, quiet noise percussion
  How to change notes later: edit MELODY_NOTES, HARMONY_BARS, BASS_NOTES,
  ARPEGGIO_NOTES, or PERCUSSION_HITS below. Keep beats inside 0-64 for the loop.
*/

const VILLAGE_THEME_BPM = 90;
const VILLAGE_THEME_BEATS_PER_BAR = 4;
const VILLAGE_THEME_BAR_COUNT = 16;
const VILLAGE_THEME_LOOP_BEATS = VILLAGE_THEME_BEATS_PER_BAR * VILLAGE_THEME_BAR_COUNT;
const VILLAGE_THEME_LOOP_SECONDS = (60 / VILLAGE_THEME_BPM) * VILLAGE_THEME_LOOP_BEATS;
const VILLAGE_THEME_DEFAULT_VOLUME = 0.62;
const VILLAGE_THEME_LOOKAHEAD_MS = 45;
const VILLAGE_THEME_SCHEDULE_AHEAD_SECONDS = 0.38;

let villageAudioContext = null;
let villageTrackGain = null;
let villageVolumeGain = null;
let villageCompressor = null;
let villagePulseWave = null;
let villageNoiseBuffer = null;
let villageScheduler = null;
let villageLoopStart = 0;
let villageNextEventIndex = 0;
let villageIsPlaying = false;
let villageWantsPlayback = false;
let villageHiddenSuspended = false;
let villageVisibilityInstalled = false;
let villageFadeTimer = null;
let villageVolume = VILLAGE_THEME_DEFAULT_VOLUME;
const villageSources = new Set();

// Harmony: one chord per bar, following a calm D-major village progression.
const HARMONY_BARS = [
  { name: 'D', root: 'D2', arp: { root: 'D4', third: 'F#4', fifth: 'A4', rootHigh: 'D5' } },
  { name: 'D', root: 'D2', arp: { root: 'D4', third: 'F#4', fifth: 'A4', rootHigh: 'D5' } },
  { name: 'G', root: 'G2', arp: { root: 'G3', third: 'B3', fifth: 'D4', rootHigh: 'G4' } },
  { name: 'G', root: 'G2', arp: { root: 'G3', third: 'B3', fifth: 'D4', rootHigh: 'G4' } },
  { name: 'Bm', root: 'B1', arp: { root: 'B3', third: 'D4', fifth: 'F#4', rootHigh: 'B4' } },
  { name: 'Bm', root: 'B1', arp: { root: 'B3', third: 'D4', fifth: 'F#4', rootHigh: 'B4' } },
  { name: 'A', root: 'A1', arp: { root: 'A3', third: 'C#4', fifth: 'E4', rootHigh: 'A4' } },
  { name: 'A', root: 'A1', arp: { root: 'A3', third: 'C#4', fifth: 'E4', rootHigh: 'A4' } },
  { name: 'D', root: 'D2', arp: { root: 'D4', third: 'F#4', fifth: 'A4', rootHigh: 'D5' } },
  { name: 'D', root: 'D2', arp: { root: 'D4', third: 'F#4', fifth: 'A4', rootHigh: 'D5' } },
  { name: 'G', root: 'G2', arp: { root: 'G3', third: 'B3', fifth: 'D4', rootHigh: 'G4' } },
  { name: 'G', root: 'G2', arp: { root: 'G3', third: 'B3', fifth: 'D4', rootHigh: 'G4' } },
  { name: 'Em', root: 'E2', arp: { root: 'E3', third: 'G3', fifth: 'B3', rootHigh: 'E4' } },
  { name: 'Em', root: 'E2', arp: { root: 'E3', third: 'G3', fifth: 'B3', rootHigh: 'E4' } },
  { name: 'A', root: 'A1', arp: { root: 'A3', third: 'C#4', fifth: 'E4', rootHigh: 'A4' } },
  { name: 'A', root: 'A1', arp: { root: 'A3', third: 'C#4', fifth: 'E4', rootHigh: 'A4' } }
];

// Melody notes: small original D-major phrases with rests so the loop can breathe.
const MELODY_NOTES = [
  { beat: 14, note: 'A4', duration: 0.45, velocity: 0.55 },
  { beat: 14.75, note: 'B4', duration: 0.45, velocity: 0.55 },
  { beat: 15.5, note: 'A4', duration: 0.38, velocity: 0.5 },

  { beat: 16, note: 'F#4', duration: 0.75, velocity: 0.85 },
  { beat: 17, note: 'A4', duration: 0.6, velocity: 0.78 },
  { beat: 18, note: 'B4', duration: 0.75, velocity: 0.9 },
  { beat: 19, note: 'A4', duration: 0.6, velocity: 0.76 },
  { beat: 20, note: 'F#4', duration: 0.7, velocity: 0.76 },
  { beat: 21.5, note: 'E4', duration: 0.55, velocity: 0.65 },
  { beat: 22.5, note: 'F#4', duration: 0.6, velocity: 0.74 },
  { beat: 24, note: 'E4', duration: 0.65, velocity: 0.72 },
  { beat: 25, note: 'F#4', duration: 0.6, velocity: 0.72 },
  { beat: 26, note: 'A4', duration: 0.75, velocity: 0.85 },
  { beat: 27, note: 'B4', duration: 0.55, velocity: 0.78 },
  { beat: 28, note: 'A4', duration: 0.7, velocity: 0.74 },
  { beat: 29, note: 'F#4', duration: 0.6, velocity: 0.68 },
  { beat: 30, note: 'E4', duration: 0.6, velocity: 0.62 },
  { beat: 31.25, note: 'C#4', duration: 0.5, velocity: 0.5 },

  { beat: 32, note: 'A4', duration: 0.65, velocity: 0.78 },
  { beat: 33, note: 'B4', duration: 0.6, velocity: 0.8 },
  { beat: 34, note: 'A4', duration: 0.6, velocity: 0.72 },
  { beat: 35.25, note: 'F#4', duration: 0.5, velocity: 0.6 },
  { beat: 36, note: 'D5', duration: 0.65, velocity: 0.82 },
  { beat: 37, note: 'C#5', duration: 0.55, velocity: 0.74 },
  { beat: 38, note: 'B4', duration: 0.6, velocity: 0.72 },
  { beat: 39.25, note: 'A4', duration: 0.5, velocity: 0.62 },
  { beat: 40, note: 'G4', duration: 0.65, velocity: 0.72 },
  { beat: 41, note: 'A4', duration: 0.6, velocity: 0.74 },
  { beat: 42, note: 'B4', duration: 0.7, velocity: 0.78 },
  { beat: 43, note: 'D5', duration: 0.55, velocity: 0.8 },
  { beat: 44, note: 'B4', duration: 0.6, velocity: 0.7 },
  { beat: 45, note: 'A4', duration: 0.55, velocity: 0.66 },
  { beat: 46.25, note: 'G4', duration: 0.55, velocity: 0.58 },
  { beat: 47.25, note: 'F#4', duration: 0.45, velocity: 0.52 },

  { beat: 48, note: 'G4', duration: 0.7, velocity: 0.68 },
  { beat: 49.25, note: 'F#4', duration: 0.55, velocity: 0.58 },
  { beat: 50.5, note: 'E4', duration: 0.65, velocity: 0.56 },
  { beat: 52, note: 'B3', duration: 0.55, velocity: 0.5 },
  { beat: 53, note: 'D4', duration: 0.6, velocity: 0.55 },
  { beat: 54.25, note: 'E4', duration: 0.55, velocity: 0.58 },
  { beat: 55.25, note: 'F#4', duration: 0.5, velocity: 0.58 },
  { beat: 56, note: 'E4', duration: 0.6, velocity: 0.62 },
  { beat: 57, note: 'F#4', duration: 0.55, velocity: 0.64 },
  { beat: 58.25, note: 'A4', duration: 0.6, velocity: 0.7 },
  { beat: 59.25, note: 'C#5', duration: 0.5, velocity: 0.64 },
  { beat: 60, note: 'B4', duration: 0.6, velocity: 0.58 },
  { beat: 61, note: 'A4', duration: 0.55, velocity: 0.54 },
  { beat: 62, note: 'E4', duration: 0.55, velocity: 0.48 },
  { beat: 63, note: 'C#4', duration: 0.45, velocity: 0.42 }
];

// Bass notes: simple roots on beats 1 and 3 for a warm foundation.
const BASS_NOTES = HARMONY_BARS.flatMap((bar, index) => {
  const beat = index * VILLAGE_THEME_BEATS_PER_BAR;
  const lastBar = index === HARMONY_BARS.length - 1;
  return [
    { beat, note: bar.root, duration: 1.55, velocity: 0.72 },
    { beat: beat + 2, note: bar.root, duration: lastBar ? 1.15 : 1.4, velocity: lastBar ? 0.58 : 0.62 }
  ];
});

// Arpeggio notes: steady eighth-note pulse chords, softened to feel like a small lute pattern.
const ARPEGGIO_PATTERNS = [
  ['root', 'fifth', 'third', 'fifth', 'rootHigh', 'fifth', 'third', 'fifth'],
  ['root', 'third', 'fifth', 'third', 'rootHigh', 'fifth', 'third', 'root'],
  ['fifth', 'rootHigh', 'third', 'fifth', 'root', 'third', 'fifth', 'third'],
  ['root', 'fifth', 'third', 'fifth', 'third', 'fifth', 'root', 'fifth']
];

const ARPEGGIO_NOTES = HARMONY_BARS.flatMap((bar, index) => {
  const section = index < 4 ? 0 : index < 8 ? 1 : index < 12 ? 2 : 3;
  const pattern = ARPEGGIO_PATTERNS[section];
  const start = index * VILLAGE_THEME_BEATS_PER_BAR;
  return pattern.map((role, step) => ({
    beat: start + step * 0.5,
    note: bar.arp[role],
    duration: index === 15 && step >= 6 ? 0.25 : 0.34,
    velocity: step % 2 === 0 ? 0.62 : 0.5
  }));
});

// Percussion hits: restrained noise-channel kick, snare, and occasional high ticks.
const PERCUSSION_HITS = HARMONY_BARS.flatMap((_, index) => {
  const beat = index * VILLAGE_THEME_BEATS_PER_BAR;
  const soft = index < 4 ? 0.75 : 1;
  const hits = [
    { beat, kind: 'kick', velocity: 0.44 * soft },
    { beat: beat + 1, kind: 'snare', velocity: 0.32 * soft },
    { beat: beat + 2, kind: 'kick', velocity: 0.36 * soft },
    { beat: beat + 3, kind: 'snare', velocity: 0.28 * soft }
  ];
  if ([3, 7, 11, 15].includes(index)) {
    hits.push({ beat: beat + 1.5, kind: 'hat', velocity: 0.18 });
    hits.push({ beat: beat + 3.5, kind: 'hat', velocity: 0.15 });
  } else if ([5, 9, 13].includes(index)) {
    hits.push({ beat: beat + 2.5, kind: 'hat', velocity: 0.13 });
  }
  return hits;
});

const VILLAGE_THEME_EVENTS = [
  ...MELODY_NOTES.map(event => ({ type: 'melody', ...event })),
  ...BASS_NOTES.map(event => ({ type: 'bass', ...event })),
  ...ARPEGGIO_NOTES.map(event => ({ type: 'arpeggio', ...event })),
  ...PERCUSSION_HITS.map(event => ({ type: 'percussion', ...event }))
].sort((a, b) => a.beat - b.beat || eventSortOrder(a.type) - eventSortOrder(b.type));

function eventSortOrder(type) {
  return { bass: 0, percussion: 1, arpeggio: 2, melody: 3 }[type] || 4;
}

function beatToSeconds(beat) {
  return (60 / VILLAGE_THEME_BPM) * beat;
}

function clamp01(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(1, number));
}

function getAudioContextConstructor() {
  return window.AudioContext || window.webkitAudioContext;
}

function ensureVillageAudio() {
  if (villageAudioContext) return villageAudioContext;
  const AudioContextConstructor = getAudioContextConstructor();
  if (!AudioContextConstructor) throw new Error('Web Audio API is not available in this browser.');
  villageAudioContext = new AudioContextConstructor();
  villageTrackGain = villageAudioContext.createGain();
  villageVolumeGain = villageAudioContext.createGain();
  villageCompressor = villageAudioContext.createDynamicsCompressor();
  villageTrackGain.gain.value = 0.0001;
  villageVolumeGain.gain.value = villageVolume;
  villageCompressor.threshold.value = -18;
  villageCompressor.knee.value = 16;
  villageCompressor.ratio.value = 3;
  villageCompressor.attack.value = 0.004;
  villageCompressor.release.value = 0.18;
  villageTrackGain.connect(villageVolumeGain);
  villageVolumeGain.connect(villageCompressor);
  villageCompressor.connect(villageAudioContext.destination);
  villagePulseWave = createPulseWave(villageAudioContext, 0.34);
  villageNoiseBuffer = createNoiseBuffer(villageAudioContext);
  installVillageVisibilityHandler();
  return villageAudioContext;
}

function createPulseWave(context, duty) {
  const harmonics = 32;
  const real = new Float32Array(harmonics);
  const imag = new Float32Array(harmonics);
  for (let n = 1; n < harmonics; n++) {
    imag[n] = (2 / (n * Math.PI)) * Math.sin(2 * Math.PI * n * duty);
  }
  return context.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createNoiseBuffer(context) {
  const seconds = 1;
  const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

function noteToFrequency(note) {
  const match = String(note).match(/^([A-G]#?)(-?\d)$/);
  if (!match) throw new Error('Invalid note name: ' + note);
  const pitchClass = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 }[match[1]];
  const octave = Number(match[2]);
  const midi = (octave + 1) * 12 + pitchClass;
  return 440 * 2 ** ((midi - 69) / 12);
}

function trackVillageSource(source) {
  villageSources.add(source);
  source.addEventListener('ended', () => villageSources.delete(source), { once: true });
}

function scheduleEnvelope(gain, start, end, peak, attack, release, sustain) {
  const safePeak = Math.max(0.0001, peak);
  const attackEnd = Math.min(end - 0.01, start + attack);
  const releaseStart = Math.max(attackEnd + 0.01, end - release);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(safePeak, attackEnd);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, safePeak * sustain), releaseStart);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
}

function scheduleOscillatorNote(event, start, settings) {
  const context = villageAudioContext;
  const oscillator = context.createOscillator();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  const duration = beatToSeconds(event.duration);
  const end = start + duration;
  const peak = settings.gain * (event.velocity ?? 1);
  oscillator.frequency.setValueAtTime(noteToFrequency(event.note), start);
  if (settings.wave === 'pulse') oscillator.setPeriodicWave(villagePulseWave);
  else oscillator.type = settings.wave;
  filter.type = settings.filterType || 'lowpass';
  filter.frequency.setValueAtTime(settings.filterFrequency, start);
  filter.Q.value = settings.q ?? 0.7;
  scheduleEnvelope(gain, start, end, peak, settings.attack, settings.release, settings.sustain);
  oscillator.connect(filter);
  filter.connect(gain);
  gain.connect(villageTrackGain);
  trackVillageSource(oscillator);
  oscillator.start(start);
  oscillator.stop(end + 0.04);
}

function schedulePercussionHit(event, start) {
  const context = villageAudioContext;
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  const settings = {
    kick: { duration: 0.13, gain: 0.045, filter: 'lowpass', frequency: 135, endFrequency: 55, q: 0.7 },
    snare: { duration: 0.095, gain: 0.026, filter: 'bandpass', frequency: 950, q: 0.85 },
    hat: { duration: 0.045, gain: 0.013, filter: 'highpass', frequency: 5200, q: 0.5 }
  }[event.kind];
  const velocity = event.velocity ?? 1;
  const end = start + settings.duration;
  source.buffer = villageNoiseBuffer;
  source.loop = true;
  filter.type = settings.filter;
  filter.frequency.setValueAtTime(settings.frequency, start);
  if (settings.endFrequency) {
    filter.frequency.exponentialRampToValueAtTime(settings.endFrequency, end);
  }
  filter.Q.value = settings.q;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, settings.gain * velocity), start + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(villageTrackGain);
  trackVillageSource(source);
  source.start(start, Math.random() * 0.25);
  source.stop(end + 0.03);
}

function scheduleVillageEvent(event, start) {
  if (event.type === 'melody') {
    scheduleOscillatorNote(event, start, {
      wave: 'square',
      gain: 0.043,
      filterFrequency: 2200,
      attack: 0.018,
      release: 0.08,
      sustain: 0.55
    });
    return;
  }
  if (event.type === 'bass') {
    scheduleOscillatorNote(event, start, {
      wave: 'triangle',
      gain: 0.036,
      filterFrequency: 520,
      attack: 0.025,
      release: 0.18,
      sustain: 0.72
    });
    return;
  }
  if (event.type === 'arpeggio') {
    scheduleOscillatorNote(event, start, {
      wave: 'pulse',
      gain: 0.021,
      filterFrequency: 1500,
      attack: 0.006,
      release: 0.075,
      sustain: 0.34
    });
    return;
  }
  if (event.type === 'percussion') {
    schedulePercussionHit(event, start);
  }
}

function scheduleVillageEvents() {
  if (!villageIsPlaying || !villageAudioContext) return;
  const context = villageAudioContext;
  while (villageLoopStart + VILLAGE_THEME_LOOP_SECONDS < context.currentTime - 0.05) {
    villageLoopStart += VILLAGE_THEME_LOOP_SECONDS;
    villageNextEventIndex = 0;
  }
  let guard = 0;
  const scheduleUntil = context.currentTime + VILLAGE_THEME_SCHEDULE_AHEAD_SECONDS;
  while (villageIsPlaying && guard < VILLAGE_THEME_EVENTS.length * 2) {
    guard++;
    if (villageNextEventIndex >= VILLAGE_THEME_EVENTS.length) {
      villageNextEventIndex = 0;
      villageLoopStart += VILLAGE_THEME_LOOP_SECONDS;
    }
    const event = VILLAGE_THEME_EVENTS[villageNextEventIndex];
    const eventTime = villageLoopStart + beatToSeconds(event.beat);
    if (eventTime > scheduleUntil) break;
    if (eventTime >= context.currentTime - 0.02) {
      scheduleVillageEvent(event, eventTime);
    }
    villageNextEventIndex++;
  }
}

function startVillageScheduler() {
  if (villageScheduler) return;
  villageScheduler = window.setInterval(scheduleVillageEvents, VILLAGE_THEME_LOOKAHEAD_MS);
  scheduleVillageEvents();
}

function clearVillageScheduler() {
  if (!villageScheduler) return;
  window.clearInterval(villageScheduler);
  villageScheduler = null;
}

function installVillageVisibilityHandler() {
  if (villageVisibilityInstalled || typeof document === 'undefined') return;
  villageVisibilityInstalled = true;
  document.addEventListener('visibilitychange', () => {
    if (!villageAudioContext) {
      if (!document.hidden && villageWantsPlayback) startVillageTheme();
      return;
    }
    if (document.hidden) {
      villageHiddenSuspended = villageWantsPlayback && villageAudioContext.state === 'running';
      if (villageWantsPlayback) villageAudioContext.suspend();
      return;
    }
    if (villageWantsPlayback && !villageIsPlaying) {
      startVillageTheme();
      return;
    }
    if (villageWantsPlayback && villageHiddenSuspended) {
      villageAudioContext.resume().finally(() => {
        villageHiddenSuspended = false;
      });
    }
  });
}

async function startVillageTheme() {
  villageWantsPlayback = true;
  installVillageVisibilityHandler();
  if (typeof document !== 'undefined' && document.hidden) return;
  const context = ensureVillageAudio();
  if (villageFadeTimer) {
    window.clearTimeout(villageFadeTimer);
    villageFadeTimer = null;
  }
  if (villageIsPlaying) {
    if (context.state === 'suspended') await context.resume();
    return;
  }
  if (context.state === 'suspended') await context.resume();
  villageIsPlaying = true;
  villageLoopStart = context.currentTime + 0.08;
  villageNextEventIndex = 0;
  villageTrackGain.gain.cancelScheduledValues(context.currentTime);
  villageTrackGain.gain.setValueAtTime(0.0001, context.currentTime);
  villageTrackGain.gain.exponentialRampToValueAtTime(1, context.currentTime + 0.8);
  startVillageScheduler();
}

function stopVillageTheme() {
  villageWantsPlayback = false;
  villageHiddenSuspended = false;
  clearVillageScheduler();
  if (!villageAudioContext || !villageTrackGain) {
    villageIsPlaying = false;
    return;
  }
  const context = villageAudioContext;
  const now = context.currentTime;
  villageIsPlaying = false;
  villageTrackGain.gain.cancelScheduledValues(now);
  villageTrackGain.gain.setValueAtTime(Math.max(0.0001, villageTrackGain.gain.value), now);
  villageTrackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
  if (villageFadeTimer) window.clearTimeout(villageFadeTimer);
  villageFadeTimer = window.setTimeout(() => {
    villageSources.forEach(source => {
      try {
        source.stop(0);
      } catch (_) {
        // Already stopped sources are removed by their ended event.
      }
    });
    villageSources.clear();
    if (villageTrackGain) villageTrackGain.gain.value = 0.0001;
    villageFadeTimer = null;
  }, 850);
}

function setMusicVolume(value) {
  villageVolume = clamp01(value);
  if (villageVolumeGain && villageAudioContext) {
    const now = villageAudioContext.currentTime;
    villageVolumeGain.gain.cancelScheduledValues(now);
    villageVolumeGain.gain.linearRampToValueAtTime(villageVolume, now + 0.05);
  }
  return villageVolume;
}

function getVillageThemeVolume() {
  return villageVolume;
}

if (typeof window !== 'undefined') {
  window.startVillageTheme = startVillageTheme;
  window.stopVillageTheme = stopVillageTheme;
  window.setMusicVolume = setMusicVolume;
  window.getVillageThemeVolume = getVillageThemeVolume;
}


// ---- game.js ----









(function(){
'use strict';
/*
  System boundaries for the current single-file build:
  - Data/balance/progression definitions
  - Population, class, age, and labor accounting
  - Buildings, land, and construction queue
  - Resources, trade, and progression resources
  - Religion, deities, doctrines, rituals
  - Military, raid defense, conquest, and tactical matchups
  - UI rendering, layout compaction, accessibility, save/load, dev tools

  These boundaries are kept explicit here so the file can be split into
  dedicated modules later without changing gameplay behavior.
*/
const TICK_MS=1000,MONTH_LENGTHS=[31,28,31,30,31,30,31,31,30,31,30,31],DAYS_PER_SECOND=365/240;
const $=id=>document.getElementById(id);
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const formatNum=v=>Number.isFinite(v)?(Math.abs(v-Math.round(v))<.001?String(Math.round(v)):v.toFixed(1)):'0';
const formatClock=sec=>{sec=Math.max(0,Math.floor(sec||0));const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60,p=n=>String(n).padStart(2,'0');return `${p(h)}:${p(m)}:${p(s)}`};
const eventStamp=()=>{const sec=Math.max(0,Math.floor(game?.time||0)),m=Math.floor(sec/60),s=sec%60;return String(m).padStart(2,'0')+':'+String(s).padStart(2,'0')};
const splitEventLog=e=>{const text=String(e||''),match=text.match(/^(\d+:\d{2})\s+(.*)$/);return match?{time:match[1],body:match[2]}:{time:'--:--',body:text.replace(/^00:00\s*/,'')}};
const BALANCE={resourceClick:{base:1,buildingBonus:.1},construction:{costScale:1,baseResourcePerBuilder:1,baseParallelProjects:1,baseSpeedMultiplier:1},population:{birthBase:.006,mortalityStarvation:.012,housingMortality:.0008,adultFoodUse:.22,childFoodRatio:.5,elderFoodRatio:.5,childSupportPerAdult:2},trade:{baseCaravanDelay:58,minCaravanDelay:18,routeDelayReduction:2,tradePostDelayReduction:3,roadDelayReduction:1,mercenaryCost:18},raid:{minimumThreat:.01}};
const PROGRESSION_STAGES=[
  {key:'thorp',label:'Thorp',min:0,focus:'Survival',foodUse:1.18,foodWeight:.48,passiveFood:0,storage:1},
  {key:'hamlet',label:'Hamlet',min:50,focus:'Stability',foodUse:1.05,foodWeight:.38,passiveFood:.01,storage:1.1},
  {key:'village',label:'Small Village',min:101,focus:'Organization',foodUse:.9,foodWeight:.28,passiveFood:.025,storage:1.25},
  {key:'mediumVillage',label:'Medium Village',min:500,focus:'Civic Order',foodUse:.82,foodWeight:.22,passiveFood:.04,storage:1.35},
  {key:'bigVillage',label:'Big Village',min:1500,focus:'Administration',foodUse:.74,foodWeight:.18,passiveFood:.055,storage:1.45},
  {key:'smallTown',label:'Small Town',min:2000,focus:'Society',foodUse:.62,foodWeight:.16,passiveFood:.075,storage:1.55},
  {key:'mediumTown',label:'Medium Town',min:5000,focus:'Society',foodUse:.52,foodWeight:.12,passiveFood:.12,storage:1.8},
  {key:'bigTown',label:'Big Town',min:20000,focus:'Society',foodUse:.42,foodWeight:.09,passiveFood:.2,storage:2.2},
  {key:'smallCity',label:'Small City',min:50000,focus:'Expansion',foodUse:.32,foodWeight:.06,passiveFood:.34,storage:2.8},
  {key:'mediumCity',label:'Medium City',min:350000,focus:'Expansion',foodUse:.24,foodWeight:.04,passiveFood:.6,storage:3.6},
  {key:'bigCity',label:'Big City',min:1000000,focus:'Expansion',foodUse:.18,foodWeight:.03,passiveFood:1,storage:4.5},
  {key:'smallKingdom',label:'Small Kingdom',min:2500000,focus:'Governance',foodUse:.14,foodWeight:.02,passiveFood:1.4,storage:5.5},
  {key:'mediumKingdom',label:'Medium Kingdom',min:10000000,focus:'Governance',foodUse:.1,foodWeight:.015,passiveFood:2.2,storage:7},
  {key:'largeKingdom',label:'Empire',min:20000000,focus:'Governance',foodUse:.08,foodWeight:.01,passiveFood:3.2,storage:9}
];
const FORTIFIED_STAGE={key:'fortifiedTown',label:'Fortified Town',focus:'Defense',foodUse:.68,foodWeight:.1,passiveFood:.12,storage:1.9};
const game={time:0,year:1,month:6,day:1,calendarProgress:0,resources:{food:0,wood:0,stone:0,gold:0,faith:0},storage:{food:25,wood:20,stone:20,gold:120,faith:80},gather:{food:BALANCE.resourceClick.base,wood:BALANCE.resourceClick.base,stone:BALANCE.resourceClick.base},population:0,housing:0,happiness:100,fear:0,jobs:{idle:0,farmer:0,woodcutter:0,miner:0,builder:0,priest:0,guard:0,soldier:0,archer:0,scout:0,medic:0,sapper:0},buildings:{hut:0,house:0,workshop:0,granary:0,warehouse:0,lumberyard:0,quarry:0,farm:0,market:0,tavern:0,shrine:0,temple:0,barracks:0,armory:0,trainingGround:0,fortress:0,wall:0,watchtower:0},classes:{peasants:0,skilled:0,elites:0},fatigue:0,efficiency:1,policies:{labor:'balanced'},logs:['00:00 You have a few salvaged supplies. Build your first hut to attract settlers.'],crime:6,disorder:4,ages:{adults:0},divineBuffs:{divineProtection:0},rituals:{harvestRitual:0},threat:0,raidIncoming:false,currentRaid:null,injuries:0,veterans:0,patrols:0,devUnlockTabs:false,hasMarket:false,modifiers:{farmEfficiency:1,woodEfficiency:1,storageBonus:1,fallFarmBonus:0,winterFarmBonus:0,granarySpoilageReduction:0,marketStorageBonus:1,marketGold:.02,priestFaithBonus:0,soldierStrengthBonus:0,archerStrengthBonus:0,guardStrengthBonus:0,militaryTrainingBonus:0,defenseMultiplier:1,faithToGold:0,scoutingLevel:0,buildResourcePerBuilder:BALANCE.construction.baseResourcePerBuilder,buildParallelProjects:BALANCE.construction.baseParallelProjects,buildSpeedMultiplier:BALANCE.construction.baseSpeedMultiplier}};
Object.assign(game,{nationName:'Reach',progression:{buildingsUnlocked:false,populationUnlocked:false},options:{autosave:true,tickSpeed:1000,compact:true,extendedInfo:false,guidance:false},timeControl:{paused:false,speed:1,allowedSpeeds:[.5,1,2,5]},raidStats:{victories:0,defeats:0,loot:0,buildingsDamaged:0},injuryQueue:[],raidAwakened:false,land:{base:100,bonus:0,conquered:0},society:{loyalty:70,obedience:45,education:0,health:75},world:{hostileFactions:0,selectedSector:null,target:null,sectors:{},currentConquest:null},identity:'balanced'});
Object.assign(game,{workers:[],workerSeq:0});
game.realmMap=hydrateRealmMapState(game.realmMap);
Object.assign(game,{disasters:{active:{},cooldown:75,history:[]}});
Object.assign(game.resources,{tools:0,influence:0,steel:0,knowledge:0,authority:0});
Object.assign(game.storage,{tools:0,influence:0,steel:0,knowledge:0,authority:0});
game.recruitOptions={amount:'1',customAmount:1,job:'idle',classType:'peasants',openMenu:null};
game.jobAssignStep={};
game.buildQueue=[];
Object.assign(game.modifiers,{buildResourcePerBuilder:BALANCE.construction.baseResourcePerBuilder,buildParallelProjects:BALANCE.construction.baseParallelProjects,buildSpeedMultiplier:BALANCE.construction.baseSpeedMultiplier});
game.childJobQueue={};
game.builderAutoReplace=false;
Object.assign(game.ages,{children:0,elders:0});
game.jobs.grunt=game.jobs.grunt||0;
const buildingPrereqs={house:{hut:1},mansion:{house:2,market:1},workshop:{population:50},temple:{shrine:1},armory:{barracks:1},trainingGround:{barracks:1},fortress:{wall:2,barracks:1},market:{workshop:1,population:2000},warehouse:{workshop:1},barracks:{market:1},watchtower:{barracks:1}};
const buildingConversions={
hut:{to:'house',label:'Convert to House',discount:.6,requires:()=>progressionAtLeast('hamlet')},
house:{to:'cottage',label:'Convert to Cottage',discount:.65,requires:()=>progressionAtLeast('village')},
footpath:{to:'roads',label:'Convert to Roads',discount:.5,requires:()=>progressionAtLeast('smallTown')},
palisade:{to:'wall',label:'Convert to Wall',discount:.55,requires:()=>progressionAtLeast('village')},
watchPost:{to:'watchtower',label:'Convert to Watchtower',discount:.55,requires:()=>buildingCount('barracks')>0||progressionAtLeast('smallTown')},
storehouse:{to:'warehouse',label:'Convert to Warehouse',discount:.6,requires:()=>progressionAtLeast('bigVillage')},
carpenter:{to:'blacksmith',label:'Convert to Blacksmith',discount:.65,requires:()=>progressionAtLeast('village')},
meetingHall:{to:'townHall',label:'Convert to Town Hall',discount:.65,requires:()=>progressionAtLeast('smallTown')}
};
const buildingDefs={hut:{name:'Hut',category:'Housing',baseCost:{wood:10},removeCost:{wood:3},desc:'Basic shelter for villagers.',effects:'+4 housing'},gatheringCenter:{name:'Gathering Center',category:'Storage',baseCost:{wood:12,stone:4},removeCost:{wood:3},desc:'A shared place to sort early supplies.',effects:'+10 food, wood, and stone storage'},house:{name:'House',category:'Housing',baseCost:{wood:25,stone:10},removeCost:{wood:8},desc:'Improved housing.',effects:'+8 housing'},workshop:{name:'Workshop',category:'Infrastructure',baseCost:{wood:18,stone:10},removeCost:{wood:6,stone:3},desc:'Unlocks upgrades.',effects:'Unlocks Upgrades'},granary:{name:'Granary',category:'Storage',baseCost:{wood:18,stone:6},removeCost:{wood:5},desc:'Stores food.',effects:'+30 food storage'},warehouse:{name:'Warehouse',category:'Storage',baseCost:{wood:30,stone:20},removeCost:{wood:10},desc:'Large storage.',effects:'+50 all storage'},lumberyard:{name:'Lumberyard',category:'Storage',baseCost:{wood:12,stone:8},removeCost:{wood:4},desc:'Organizes timber.',effects:'+wood storage'},quarry:{name:'Quarry',category:'Storage',baseCost:{wood:15,stone:12},removeCost:{wood:5,stone:3},desc:'Improves stone access.',effects:'+stone storage'},farm:{name:'Farm',category:'Commerce',baseCost:{wood:20,food:10},removeCost:{wood:6},desc:'Improves farming.',effects:'+farmer output'},market:{name:'Market',category:'Commerce',baseCost:{wood:30,stone:15,food:10},removeCost:{wood:8,stone:5},desc:'Unlocks trade.',effects:'Unlocks Trade'},tavern:{name:'Tavern',category:'Commerce',baseCost:{wood:25,food:15},removeCost:{wood:8},desc:'Boosts happiness.',effects:'+happiness'},shrine:{name:'Shrine',category:'Faith',baseCost:{wood:25,stone:25},removeCost:{stone:8},desc:'Place of worship.',effects:'Unlocks Priests/Deities'},temple:{name:'Temple',category:'Faith',baseCost:{wood:40,stone:40,faith:20},removeCost:{stone:12},desc:'Major religious structure.',effects:'+faith'},barracks:{name:'Barracks',category:'Military',baseCost:{wood:35,stone:25},removeCost:{wood:10,stone:8},desc:'Unlocks military jobs.',effects:'Unlocks military'},armory:{name:'Armory',category:'Military',baseCost:{wood:45,stone:35,gold:20},removeCost:{wood:12,stone:10},desc:'Improves weapons.',effects:'+unit strength'},trainingGround:{name:'Training Grounds',category:'Military',baseCost:{wood:30,food:15},removeCost:{wood:8},desc:'Improves unit effectiveness.',effects:'+military efficiency'},fortress:{name:'Fortress',category:'Military',baseCost:{wood:100,stone:120,gold:80},removeCost:{stone:30,wood:20},desc:'Strong defensive keep.',effects:'+defense and morale'},wall:{name:'Wall',category:'Defense',baseCost:{wood:20,stone:30},removeCost:{stone:8},desc:'Defensive barrier.',effects:'+5 defense'},watchtower:{name:'Watchtower',category:'Defense',baseCost:{wood:25,stone:15},removeCost:{wood:6},desc:'Early warning system.',effects:'+3 defense, slower threat'}};
Object.assign(buildingDefs,{mansion:{name:'Mansion',category:'Housing',baseCost:{wood:90,stone:70,gold:40},removeCost:{wood:20,stone:15},desc:'Prestigious housing for wealthy families.',effects:'+20 housing, unlocks Elites'}});
Object.assign(buildingDefs,{
foodWorkshop:{name:'Food Workshop',category:'Infrastructure',baseCost:{wood:30,stone:15,food:20},removeCost:{wood:8,stone:4},desc:'Specialized workshop for crop improvements.',effects:'+0.5% food upgrade effectiveness'},
woodWorkshop:{name:'Wood Workshop',category:'Infrastructure',baseCost:{wood:35,stone:15},removeCost:{wood:9,stone:4},desc:'Specialized workshop for timber improvements.',effects:'+0.5% wood upgrade effectiveness'},
stoneWorkshop:{name:'Stone Workshop',category:'Infrastructure',baseCost:{wood:28,stone:24},removeCost:{wood:7,stone:6},desc:'Specialized workshop for quarry improvements.',effects:'+0.5% stone upgrade effectiveness'},
goldWorkshop:{name:'Gold Workshop',category:'Infrastructure',baseCost:{wood:45,stone:30,gold:20},removeCost:{wood:10,stone:8},desc:'Specialized workshop for trade improvements.',effects:'+0.5% gold upgrade effectiveness'},
faithWorkshop:{name:'Faith Workshop',category:'Infrastructure',baseCost:{wood:35,stone:35,faith:20},removeCost:{wood:8,stone:8},desc:'Specialized workshop for religious improvements.',effects:'+0.5% faith upgrade effectiveness'}
});
Object.assign(buildingPrereqs,{foodWorkshop:{workshop:1},woodWorkshop:{workshop:1},stoneWorkshop:{workshop:1},goldWorkshop:{workshop:1,market:1},faithWorkshop:{workshop:1,shrine:1}});
const buildingLand={hut:1,gatheringCenter:1,house:1,mansion:1,workshop:1,foodWorkshop:1,woodWorkshop:1,stoneWorkshop:1,goldWorkshop:1,faithWorkshop:1,granary:1,warehouse:1,lumberyard:1,quarry:1,farm:1,market:1,tavern:1,shrine:1,temple:1,barracks:1,armory:1,trainingGround:1,fortress:1,wall:0,watchtower:0};
Object.assign(buildingDefs,{
cottage:{name:'Cottage',category:'Housing',baseCost:{wood:45,stone:18,food:15},removeCost:{wood:12,stone:5},desc:'Roomier family housing.',effects:'+12 housing, slightly better stability'},
school:{name:'School',category:'Infrastructure',baseCost:{wood:55,stone:35,food:20},removeCost:{wood:14,stone:8},desc:'Educates children and skilled workers.',effects:'+education, unlocks learning upgrades'},
clinic:{name:'Clinic',category:'Infrastructure',baseCost:{wood:60,stone:45,faith:15},removeCost:{wood:15,stone:10},desc:'Treats injuries and disease.',effects:'+health, faster injury recovery'},
roads:{name:'Roads',category:'Infrastructure',baseCost:{stone:55,wood:25},removeCost:{stone:12},desc:'Connects buildings and trade traffic.',effects:'+trade value, better migration'},
bakery:{name:'Bakery',category:'Commerce',baseCost:{wood:45,stone:30,food:35},removeCost:{wood:10,stone:8},desc:'Turns stores into efficient meals.',effects:'-food use, +happiness'},
tradePost:{name:'Trade Post',category:'Commerce',baseCost:{wood:70,stone:40,gold:25},removeCost:{wood:16,stone:10},desc:'Coordinates caravans and contracts.',effects:'+gold income, better caravans'},
chapel:{name:'Chapel',category:'Faith',baseCost:{wood:55,stone:45,faith:25},removeCost:{wood:12,stone:10},desc:'Local worship site for converted families.',effects:'+faith, +conversion'},
militiaYard:{name:'Militia Yard',category:'Military',baseCost:{wood:65,stone:35,food:35},removeCost:{wood:15,stone:8},desc:'A local yard for drilling civilian defenders.',effects:'+guards and conscript effectiveness'}
});
Object.assign(buildingPrereqs,{cottage:{house:1},school:{workshop:1,population:10},clinic:{workshop:1,population:15},roads:{market:1},bakery:{granary:1,market:1},tradePost:{market:1,roads:1},chapel:{shrine:1},militiaYard:{barracks:1}});
Object.assign(buildingLand,{cottage:1,school:1,clinic:1,roads:1,bakery:1,tradePost:1,chapel:1,militiaYard:1});
Object.assign(buildingDefs,{
townHall:{name:'Town Hall',category:'Infrastructure',baseCost:{wood:140,stone:110,gold:45},removeCost:{wood:30,stone:25},desc:'Administrative center for a true town.',effects:'+civic order, +construction coordination'},
guildHall:{name:'Guild Hall',category:'Infrastructure',baseCost:{wood:260,stone:220,gold:120,tools:20},removeCost:{wood:60,stone:50},desc:'Coordinates skilled labor across city districts.',effects:'+skilled productivity, +trade value'},
imperialPalace:{name:'Imperial Palace',category:'Governance',baseCost:{stone:900,gold:600,influence:120,authority:80},removeCost:{stone:200,gold:120},desc:'Seat of empire-scale rule.',effects:'+authority, +loyalty, +vassal control'}
});
Object.assign(buildingDefs,{
well:{name:'Well',category:'Infrastructure',baseCost:{wood:16,stone:10},removeCost:{stone:3},desc:'Clean water for early families.',effects:'+health, +small food storage'},
woodPile:{name:'Wood Pile',category:'Storage',baseCost:{wood:14},removeCost:{wood:3},desc:'A dry stack for construction timber.',effects:'+15 wood storage'},
foragerCamp:{name:'Forager Camp',category:'Food',baseCost:{wood:18,food:6},removeCost:{wood:4},desc:'Organizes berry, root, and wild-food gathering.',effects:'+passive food'},
huntingLodge:{name:'Hunting Lodge',category:'Food',baseCost:{wood:35,food:12},removeCost:{wood:8},desc:'Seasonal meat and hides for a growing hamlet.',effects:'+food, winter resilience'},
carpenter:{name:'Carpenter',category:'Infrastructure',baseCost:{wood:42,stone:8},removeCost:{wood:10},desc:'Turns raw timber into better shelters and work sites.',effects:'+builder speed, less fatigue'},
palisade:{name:'Palisade',category:'Military',baseCost:{wood:55},removeCost:{wood:12},desc:'A rough timber defense before proper stone walls.',effects:'+early defense, lower threat'},
blacksmith:{name:'Blacksmith',category:'Infrastructure',baseCost:{wood:70,stone:55,tools:8},removeCost:{wood:16,stone:12},desc:'Produces tools and prepares the settlement for metalwork.',effects:'+tools, +builder output'},
herbalist:{name:'Herbalist',category:'Happiness & Society',baseCost:{wood:45,food:25,faith:8},removeCost:{wood:10},desc:'Treats everyday sickness before a full clinic exists.',effects:'+health, faster recovery'},
meetingHall:{name:'Meeting Hall',category:'Happiness & Society',baseCost:{wood:80,stone:35},removeCost:{wood:18,stone:8},desc:'A civic room for local decisions and disputes.',effects:'+loyalty, unlocks stronger policy play'},
courthouse:{name:'Courthouse',category:'Governance',baseCost:{wood:150,stone:160,gold:60},removeCost:{wood:35,stone:35},desc:'Formal courts for crime, disorder, and contracts.',effects:'-crime, -disorder'},
bank:{name:'Bank',category:'Trade & Gold',baseCost:{wood:150,stone:130,gold:120},removeCost:{wood:35,stone:30},desc:'Stores credit and turns gold into growth.',effects:'+gold income'},
customsHouse:{name:'Customs House',category:'Trade & Gold',baseCost:{wood:170,stone:145,gold:90},removeCost:{wood:40,stone:32},desc:'Collects duties from caravans and trade routes.',effects:'+trade route value'},
university:{name:'University',category:'Infrastructure',baseCost:{wood:420,stone:520,gold:260,knowledge:80},removeCost:{wood:90,stone:120},desc:'Advanced learning for city-scale specialization.',effects:'+knowledge, +education'},
foundry:{name:'Foundry',category:'Infrastructure',baseCost:{wood:320,stone:440,gold:220,tools:60},removeCost:{stone:100,wood:70},desc:'Heavy industry for steel and advanced equipment.',effects:'+steel, +stone/metal output'},
foodDistrict:{name:'Food District',category:'Food',baseCost:{wood:360,stone:260,gold:180},removeCost:{wood:80,stone:60},desc:'A city district dedicated to food logistics.',effects:'+food economy'},
tradeDistrict:{name:'Trade District',category:'Trade & Gold',baseCost:{wood:340,stone:300,gold:240},removeCost:{wood:80,stone:70},desc:'A city district for markets, contracts, and caravans.',effects:'+gold and influence'},
militaryDistrict:{name:'Military District',category:'Military',baseCost:{wood:360,stone:380,gold:220,steel:40},removeCost:{wood:80,stone:90},desc:'A city district for mustering, drilling, and equipment.',effects:'+defense, +conquest strength'},
senate:{name:'Senate',category:'Governance',baseCost:{stone:700,gold:420,influence:100,knowledge:80},removeCost:{stone:160,gold:90},desc:'A high council for empire-scale factions.',effects:'+loyalty, +civic order'},
vassalOffice:{name:'Vassal Office',category:'Governance',baseCost:{wood:420,stone:520,gold:360,influence:140},removeCost:{wood:100,stone:120},desc:'Turns conquered territory into tribute and obligations.',effects:'+tribute from held land'},
grandRoadNetwork:{name:'Grand Road Network',category:'Infrastructure',baseCost:{stone:850,gold:520,steel:120,authority:50},removeCost:{stone:200,gold:120},desc:'Empire-wide logistics for trade and armies.',effects:'+trade, +conquest logistics'}
});
Object.assign(buildingLand,{townHall:1,guildHall:1,imperialPalace:1});
Object.assign(buildingLand,{well:1,woodPile:1,foragerCamp:1,huntingLodge:1,carpenter:1,palisade:0,blacksmith:1,herbalist:1,meetingHall:1,courthouse:1,bank:1,customsHouse:1,university:1,foundry:1,foodDistrict:1,tradeDistrict:1,militaryDistrict:1,senate:1,vassalOffice:1,grandRoadNetwork:1});
Object.assign(buildingPrereqs,{
house:{population:50},
farm:{population:101},
workshop:Object.assign({},buildingPrereqs.workshop,{population:50}),
wall:{population:101},
well:{population:50},
woodPile:{population:50},
foragerCamp:{population:50},
huntingLodge:{population:50},
carpenter:{workshop:1,population:50},
palisade:{population:50},
cottage:Object.assign({},buildingPrereqs.cottage,{population:101}),
granary:{population:101},
lumberyard:{population:101},
quarry:{population:101},
tavern:{population:101},
blacksmith:{workshop:1,population:101},
herbalist:{population:101},
meetingHall:{population:101},
school:Object.assign({},buildingPrereqs.school,{population:500}),
clinic:Object.assign({},buildingPrereqs.clinic,{population:500}),
warehouse:Object.assign({},buildingPrereqs.warehouse,{population:1500}),
market:Object.assign({},buildingPrereqs.market,{population:2000}),
townHall:{market:1,population:2000},
roads:{townHall:1},
tradePost:{market:1,roads:1},
courthouse:{townHall:1},
bank:{market:1,townHall:1},
customsHouse:{market:1,townHall:1},
guildHall:{townHall:1,population:50000},
university:{school:1,guildHall:1,population:50000},
foundry:{blacksmith:1,guildHall:1,population:50000},
foodDistrict:{guildHall:1,population:50000},
tradeDistrict:{guildHall:1,market:1,population:50000},
militaryDistrict:{guildHall:1,barracks:1,population:50000},
senate:{guildHall:1,population:20000000},
vassalOffice:{senate:1,population:20000000},
grandRoadNetwork:{senate:1,roads:1,population:20000000},
imperialPalace:{guildHall:1,fortress:1,temple:1,population:20000000}
});
Object.assign(buildingPrereqs,{
house:{population:50},
farm:{population:101}
});
Object.assign(buildingDefs,{
smokehouse:{name:'Smokehouse',category:'Food',baseCost:{wood:18,food:8},removeCost:{wood:4},desc:'Preserves early food stores.',effects:'+food storage, less spoilage'},
footpath:{name:'Footpath',category:'Infrastructure',baseCost:{wood:10,stone:2},removeCost:{wood:2},desc:'Clears paths between shelters and work sites.',effects:'+small build speed'},
familyPlot:{name:'Family Plot',category:'Housing',baseCost:{wood:16,food:12},removeCost:{wood:3},desc:'A small household garden and family space.',effects:'+birth support, +happiness'},
charcoalPit:{name:'Charcoal Pit',category:'Infrastructure',baseCost:{wood:42,stone:8},removeCost:{wood:10},desc:'Turns timber into hotter fuel for later metalwork.',effects:'+tools and future steel support'},
watchPost:{name:'Watch Post',category:'Military',baseCost:{wood:40,food:10},removeCost:{wood:9},desc:'A raised lookout before proper towers.',effects:'+early warning, small defense'},
storehouse:{name:'Storehouse',category:'Storage',baseCost:{wood:55,stone:18},removeCost:{wood:12,stone:4},desc:'A larger shared store before warehouses.',effects:'+basic storage'},
mill:{name:'Mill',category:'Food',baseCost:{wood:95,stone:70,food:50},removeCost:{wood:22,stone:16},desc:'Processes grain at village scale.',effects:'+food production'},
commons:{name:'Commons',category:'Happiness & Society',baseCost:{wood:90,stone:45,food:35},removeCost:{wood:20,stone:10},desc:'Shared civic ground for disputes and gatherings.',effects:'+loyalty, -disorder'},
fishery:{name:'Fishery',category:'Food',baseCost:{wood:75,stone:30,food:25},removeCost:{wood:18,stone:8},desc:'A second food source that does not rely on fields.',effects:'+passive food'},
jail:{name:'Jail',category:'Governance',baseCost:{wood:120,stone:130,gold:45},removeCost:{wood:28,stone:30},desc:'Harsher crime control for wealthy towns.',effects:'-crime, +obedience'},
taxOffice:{name:'Tax Office',category:'Trade & Gold',baseCost:{wood:125,stone:95,gold:70},removeCost:{wood:28,stone:22},desc:'Formal tax collection for town wealth.',effects:'+gold, slight happiness pressure'},
merchantGuild:{name:'Merchant Guild',category:'Trade & Gold',baseCost:{wood:180,stone:130,gold:160},removeCost:{wood:42,stone:30},desc:'Coordinates merchants, contracts, and price signals.',effects:'+trade value, +gold'},
sewer:{name:'Sewer',category:'Infrastructure',baseCost:{stone:420,gold:220,tools:45},removeCost:{stone:100,gold:45},desc:'City sanitation for dense populations.',effects:'+health, -death, -disorder'},
theater:{name:'Theater',category:'Happiness & Society',baseCost:{wood:260,stone:220,gold:180,influence:35},removeCost:{wood:60,stone:50},desc:'Public performance and civic culture.',effects:'+happiness, +loyalty, +influence'},
arsenal:{name:'Arsenal',category:'Military',baseCost:{wood:280,stone:330,gold:220,steel:55},removeCost:{wood:65,stone:75},desc:'Large-scale arms storage and siege preparation.',effects:'+defense, +sapper strength'},
embassy:{name:'Embassy',category:'Governance',baseCost:{stone:520,gold:360,influence:160,knowledge:80},removeCost:{stone:120,gold:80},desc:'Manages diplomacy with rivals and vassals.',effects:'-threat, +authority'},
censusBureau:{name:'Census Bureau',category:'Governance',baseCost:{wood:360,stone:480,gold:300,knowledge:120},removeCost:{wood:80,stone:110},desc:'Tracks population, taxes, migration, and labor.',effects:'+governance, +knowledge'},
imperialMint:{name:'Imperial Mint',category:'Trade & Gold',baseCost:{stone:760,gold:700,authority:120,steel:90},removeCost:{stone:180,gold:150},desc:'Turns imperial authority into reliable currency.',effects:'+gold, +authority'}
});
Object.assign(buildingLand,{smokehouse:1,footpath:1,familyPlot:1,charcoalPit:1,watchPost:0,storehouse:1,mill:1,commons:1,fishery:1,jail:1,taxOffice:1,merchantGuild:1,sewer:1,theater:1,arsenal:1,embassy:1,censusBureau:1,imperialMint:1});
Object.assign(buildingPrereqs,{
charcoalPit:{population:50},
watchPost:{population:50},
storehouse:{population:50},
mill:{farm:1,population:101},
commons:{meetingHall:1,population:101},
fishery:{population:101},
jail:{townHall:1,population:2000},
taxOffice:{townHall:1,market:1,population:2000},
merchantGuild:{tradePost:1,market:1,population:2000},
sewer:{guildHall:1,population:50000},
theater:{guildHall:1,population:50000},
arsenal:{foundry:1,barracks:1,population:50000},
embassy:{senate:1,population:20000000},
censusBureau:{senate:1,population:20000000},
imperialMint:{imperialPalace:1,population:20000000}
});
const upgrades={farmingEfficiency:{name:'Improved Farming',seasonRelevant:true,desc:'Farmers produce significantly more food.',cost:{food:50,wood:30},purchased:false,apply:()=>game.modifiers.farmEfficiency=1.5},betterTools:{name:'Better Tools',seasonRelevant:false,desc:'+15% wood production.',cost:{wood:40,stone:20},purchased:false,apply:()=>game.modifiers.woodEfficiency=1.15},storageUpgrade:{name:'Reinforced Storage',seasonRelevant:false,desc:'+25% storage capacity.',cost:{wood:60,stone:40},purchased:false,apply:()=>game.modifiers.storageBonus=1.25},organizedLabor:{name:'Organized Labor',seasonRelevant:false,desc:'-10% fatigue gain.',cost:{wood:45,stone:20,food:25},purchased:false,apply:()=>game.modifiers.fatigueReduction=.9},fallSurplus:{name:'Fall Surplus',seasonRelevant:true,desc:'+35% farmer food in Autumn.',cost:{food:75,wood:40,stone:10},purchased:false,apply:()=>game.modifiers.fallFarmBonus=.35},winterStores:{name:'Winter Stores',seasonRelevant:true,desc:'+25% farmer food in Winter.',cost:{food:100,wood:50,stone:20},purchased:false,apply:()=>game.modifiers.winterFarmBonus=.25},weaponQuality:{name:'Weapon Quality',seasonRelevant:false,desc:'+25% soldiers and archers.',cost:{wood:80,stone:60,gold:40},purchased:false,apply:()=>{game.modifiers.soldierStrengthBonus+=.25;game.modifiers.archerStrengthBonus+=.25}},armorTraining:{name:'Armor Training',seasonRelevant:false,desc:'+20% guards and soldiers.',cost:{wood:90,stone:80,gold:50},purchased:false,apply:()=>{game.modifiers.guardStrengthBonus+=.2;game.modifiers.soldierStrengthBonus+=.2}},battlefieldTactics:{name:'Battlefield Tactics',seasonRelevant:false,desc:'+20% military training effectiveness.',cost:{food:80,wood:90,gold:65},purchased:false,apply:()=>game.modifiers.militaryTrainingBonus+=.2},logistics:{name:'Logistics',seasonRelevant:false,desc:'+15% defense multiplier.',cost:{wood:120,stone:90,gold:80},purchased:false,apply:()=>game.modifiers.defenseMultiplier+=.15}};
Object.assign(upgrades,{
granaryFarms:{name:'Granary-Farm Rotation',group:'Synergy',seasonRelevant:true,desc:'Farms and granaries together add +12% food and reduce spoilage.',cost:{food:120,wood:80,stone:40},purchased:false,requires:()=>buildingCount('farm')>0&&buildingCount('granary')>0,apply:()=>{game.modifiers.farmEfficiency+=.12;game.modifiers.granarySpoilageReduction=.35}},
marketWarehouse:{name:'Market Warehousing',group:'Synergy',seasonRelevant:false,desc:'Market + Warehouse doubles market storage and improves gold income.',cost:{wood:140,stone:90,gold:60},purchased:false,requires:()=>buildingCount('market')>0&&buildingCount('warehouse')>0,apply:()=>{game.modifiers.marketStorageBonus=1.5;game.modifiers.marketGold+=.04}},
fortifiedWalls:{name:'Fortified Watch',group:'Synergy',seasonRelevant:false,desc:'Walls, watchtowers, and barracks reduce threat and increase defense.',cost:{wood:120,stone:150,gold:50},purchased:false,requires:()=>buildingCount('wall')>0&&buildingCount('watchtower')>0&&buildingCount('barracks')>0,apply:()=>{game.modifiers.defenseMultiplier+=.2;game.modifiers.threatReductionBonus=(game.modifiers.threatReductionBonus||0)+.15}},
apprenticeships:{name:'Apprenticeships',group:'Permanent',seasonRelevant:false,desc:'Children mature faster and skilled workers add more productivity.',cost:{food:120,wood:90,faith:30},purchased:false,apply:()=>{game.modifiers.childGrowthBonus=.35;game.modifiers.skilledBonusBoost=.1}},
fieldMedicine:{name:'Field Medicine',group:'Permanent',seasonRelevant:false,desc:'Medics heal injuries faster and raids cause fewer long injuries.',cost:{food:100,wood:75,faith:45},purchased:false,requires:()=>buildingCount('barracks')>0,apply:()=>game.modifiers.medicBonus=.35},
stoneRoads:{name:'Stone Roads',group:'Permanent',seasonRelevant:false,desc:'Trade, builders, and migration improve.',cost:{stone:160,wood:80,gold:50},purchased:false,requires:()=>buildingCount('market')>0,apply:()=>{game.modifiers.marketGold+=.03;game.modifiers.migrationBonus=1}}
});
Object.assign(upgrades,{
comfortableHomes:{name:'Comfortable Homes',group:'Labor & Population',seasonRelevant:false,desc:'Each House, Cottage, and Mansion holds +2 more people.',cost:{wood:90,stone:45,food:60},purchased:false,requires:()=>buildingCount('house')>0,unlockText:'Requires House',apply:()=>game.modifiers.peoplePerHouseBonus=(game.modifiers.peoplePerHouseBonus||0)+2},
builderHauling:{name:'Builder Hauling',group:'Labor & Population',seasonRelevant:false,desc:'Builders can input 2 construction resources per builder each second.',cost:{wood:80,stone:35,food:40},purchased:false,requires:()=>buildingCount('workshop')>0&&game.jobs.builder>=1,unlockText:'Requires Workshop and 1 Builder',apply:()=>game.modifiers.buildResourcePerBuilder=2},
parallelCrews:{name:'Parallel Crews',group:'Labor & Population',seasonRelevant:false,desc:'Builders can automatically work on 2 queued buildings at once.',cost:{wood:140,stone:80,gold:25},purchased:false,requires:()=>upgrades.builderHauling.purchased&&buildingCount('workshop')>0,unlockText:'Requires Builder Hauling and Workshop',apply:()=>game.modifiers.buildParallelProjects=2},
foremanPlanning:{name:'Foreman Planning',group:'Labor & Population',seasonRelevant:false,desc:'Construction work speed improves by 50%.',cost:{wood:180,stone:120,gold:60},purchased:false,requires:()=>upgrades.parallelCrews.purchased&&buildingCount('trainingGround')>0,unlockText:'Requires Parallel Crews and Training Grounds',apply:()=>game.modifiers.buildSpeedMultiplier=1.5},
cropRotation:{name:'Crop Rotation',group:'Permanent',seasonRelevant:false,desc:'+10% food production; unlocks advanced seasonal farming.',cost:{food:80,wood:55},purchased:false,requires:()=>buildingCount('farm')>0&&upgrades.farmingEfficiency.purchased,unlockText:'Requires Farm and Improved Farming',apply:()=>game.modifiers.farmEfficiency+=.1},
childhoodApprenticeship:{name:'Childhood Apprenticeship',group:'Labor & Population',seasonRelevant:false,desc:'Children are taught earlier and grow into adults 50% faster.',cost:{food:140,wood:100},purchased:false,requires:()=>buildingCount('workshop')>0&&upgrades.apprenticeships.purchased,unlockText:'Requires Workshop and Apprenticeships',apply:()=>game.modifiers.childGrowthBonus=(game.modifiers.childGrowthBonus||0)+.5},
irrigationDitches:{name:'Irrigation Ditches',group:'Seasonal',seasonRelevant:true,desc:'Spring and Summer farming becomes more reliable.',cost:{food:100,wood:80,stone:35},purchased:false,requires:()=>upgrades.cropRotation.purchased&&buildingCount('quarry')>0,unlockText:'Requires Crop Rotation and Quarry',apply:()=>{game.modifiers.farmEfficiency+=.06;game.modifiers.summerFarmBonus=(game.modifiers.summerFarmBonus||0)+.08}},
seedVaults:{name:'Seed Vaults',group:'Seasonal',seasonRelevant:true,desc:'Winter stores work better and spoilage drops further.',cost:{food:140,wood:90,stone:55},purchased:false,requires:()=>upgrades.winterStores.purchased&&buildingCount('granary')>0,unlockText:'Requires Winter Stores and Granary',apply:()=>{game.modifiers.winterFarmBonus+=.12;game.modifiers.granarySpoilageReduction=Math.max(game.modifiers.granarySpoilageReduction||0,.2)}},
carpenterGuild:{name:'Carpenter Guild',group:'Permanent',seasonRelevant:false,desc:'+10% wood production; unlocks efficient construction.',cost:{wood:110,stone:45,gold:20},purchased:false,requires:()=>buildingCount('lumberyard')>0&&upgrades.betterTools.purchased,unlockText:'Requires Lumberyard and Better Tools',apply:()=>game.modifiers.woodEfficiency+=.1},
masonGuild:{name:'Mason Guild',group:'Permanent',seasonRelevant:false,desc:'+10% stone production and stronger building logistics.',cost:{wood:85,stone:120,gold:25},purchased:false,requires:()=>buildingCount('quarry')>0&&upgrades.betterTools.purchased,unlockText:'Requires Quarry and Better Tools',apply:()=>game.modifiers.stoneEfficiency=(game.modifiers.stoneEfficiency||1)+.1},
efficientConstruction:{name:'Efficient Construction',group:'Synergy',seasonRelevant:false,desc:'Builders gain +15% output when Workshop and guilds are active.',cost:{wood:150,stone:95,gold:40},purchased:false,requires:()=>buildingCount('workshop')>0&&upgrades.carpenterGuild.purchased&&upgrades.masonGuild.purchased,unlockText:'Requires Workshop, Carpenter Guild, and Mason Guild',apply:()=>game.modifiers.builderEfficiency=(game.modifiers.builderEfficiency||1)+.15},
sealedStorehouses:{name:'Sealed Storehouses',group:'Synergy',seasonRelevant:false,desc:'Storage bonuses improve and food spoilage drops.',cost:{wood:130,stone:130,gold:40},purchased:false,requires:()=>buildingCount('warehouse')>0&&upgrades.storageUpgrade.purchased,unlockText:'Requires Warehouse and Reinforced Storage',apply:()=>{game.modifiers.storageBonus+=.1;game.modifiers.granarySpoilageReduction=Math.max(game.modifiers.granarySpoilageReduction||0,.45)}},
militiaStandards:{name:'Militia Standards',group:'Permanent',seasonRelevant:false,desc:'Guards and soldiers gain +10%; unlocks advanced war upgrades.',cost:{food:100,wood:100,stone:70},purchased:false,requires:()=>buildingCount('barracks')>0,unlockText:'Requires Barracks',apply:()=>{game.modifiers.guardStrengthBonus+=.1;game.modifiers.soldierStrengthBonus+=.1}},
archeryRanges:{name:'Archery Ranges',group:'Permanent',seasonRelevant:false,desc:'Archers gain +15% and watchtowers slow threat more.',cost:{wood:130,stone:80,gold:35},purchased:false,requires:()=>buildingCount('watchtower')>0&&upgrades.militiaStandards.purchased,unlockText:'Requires Watchtower and Militia Standards',apply:()=>{game.modifiers.archerStrengthBonus+=.15;game.modifiers.threatReductionBonus=(game.modifiers.threatReductionBonus||0)+.05}},
armoredCompanies:{name:'Armored Companies',group:'Permanent',seasonRelevant:false,desc:'Soldiers and guards gain another +12%.',cost:{wood:140,stone:140,gold:70},purchased:false,requires:()=>buildingCount('armory')>0&&upgrades.armorTraining.purchased&&upgrades.militiaStandards.purchased,unlockText:'Requires Armory, Armor Training, and Militia Standards',apply:()=>{game.modifiers.guardStrengthBonus+=.12;game.modifiers.soldierStrengthBonus+=.12}},
healersHall:{name:'Healers Hall',group:'Synergy',seasonRelevant:false,desc:'Medics heal faster and elders cause less workforce drag.',cost:{food:120,wood:95,faith:65},purchased:false,requires:()=>upgrades.fieldMedicine.purchased&&buildingCount('temple')>0,unlockText:'Requires Field Medicine and Temple',apply:()=>{game.modifiers.medicBonus=(game.modifiers.medicBonus||0)+.25;game.modifiers.elderWorkReduction=.08}},
scribeSchools:{name:'Scribe Schools',group:'Permanent',seasonRelevant:false,desc:'Skilled workers improve productivity and children mature faster.',cost:{food:150,wood:120,faith:50,gold:35},purchased:false,requires:()=>upgrades.apprenticeships.purchased&&buildingCount('workshop')>0,unlockText:'Requires Apprenticeships and Workshop',apply:()=>{game.modifiers.skilledBonusBoost=(game.modifiers.skilledBonusBoost||0)+.08;game.modifiers.childGrowthBonus=(game.modifiers.childGrowthBonus||0)+.2}},
merchantCharters:{name:'Merchant Charters',group:'Permanent',seasonRelevant:false,desc:'Trade routes produce more gold and caravans arrive sooner.',cost:{wood:160,stone:90,gold:120},purchased:false,requires:()=>upgrades.stoneRoads.purchased&&buildingCount('market')>0,unlockText:'Requires Stone Roads and Market',apply:()=>{game.modifiers.marketGold+=.04;game.modifiers.caravanSpeedBonus=.2}},
pilgrimRoads:{name:'Pilgrim Roads',group:'Synergy',seasonRelevant:false,desc:'Shrines, markets, and trade reinforce faith and gold.',cost:{wood:130,faith:100,gold:60},purchased:false,requires:()=>buildingCount('market')>0&&buildingCount('shrine')>0&&upgrades.merchantCharters.purchased,unlockText:'Requires Market, Shrine, and Merchant Charters',apply:()=>{game.modifiers.marketGold+=.02;game.modifiers.priestFaithBonus+=.12}},
fortressLogistics:{name:'Fortress Logistics',group:'Synergy',seasonRelevant:false,desc:'Fortresses protect buildings from raid damage and improve defense.',cost:{food:180,wood:180,stone:220,gold:120},purchased:false,requires:()=>buildingCount('fortress')>0&&upgrades.logistics.purchased&&upgrades.fortifiedWalls.purchased,unlockText:'Requires Fortress, Logistics, and Fortified Watch',apply:()=>{game.modifiers.defenseMultiplier+=.12;game.modifiers.buildingDamageReduction=.45}},
villagePlanning:{name:'Village Planning',group:'Permanent',seasonRelevant:false,desc:'Housing pressure hurts less and migration improves.',cost:{wood:160,stone:110,gold:50},purchased:false,requires:()=>buildingCount('house')>0&&upgrades.organizedLabor.purchased,unlockText:'Requires House and Organized Labor',apply:()=>{game.modifiers.housingPressureReduction=.25;game.modifiers.migrationBonus=(game.modifiers.migrationBonus||0)+.5}},
expandedFields:{name:'Expanded Fields',group:'Scaling',seasonRelevant:false,desc:'Infinite: +3% food production per level. Cost scales sharply.',cost:{food:220,wood:160},level:0,infinite:true,scaling:1.78,requires:()=>upgrades.cropRotation.purchased&&buildingCount('farm')>0,unlockText:'Requires Crop Rotation and Farm',apply:()=>game.modifiers.farmEfficiency+=.03},
deepMines:{name:'Deep Mines',group:'Scaling',seasonRelevant:false,desc:'Infinite: +3% stone production per level. Cost scales sharply.',cost:{wood:190,stone:160,gold:45},level:0,infinite:true,scaling:1.78,requires:()=>upgrades.masonGuild.purchased&&buildingCount('quarry')>0,unlockText:'Requires Mason Guild and Quarry',apply:()=>game.modifiers.stoneEfficiency=(game.modifiers.stoneEfficiency||1)+.03},
tradeGuilds:{name:'Trade Guilds',group:'Scaling',seasonRelevant:false,desc:'Infinite: +0.01 gold/s from markets per level. Cost scales sharply.',cost:{wood:180,stone:130,gold:140},level:0,infinite:true,scaling:1.9,requires:()=>upgrades.merchantCharters.purchased&&game.hasMarket,unlockText:'Requires Merchant Charters and Market',apply:()=>game.modifiers.marketGold+=.01},
veteranCadres:{name:'Veteran Cadres',group:'Scaling',seasonRelevant:false,desc:'Infinite: +3% defense multiplier per level. Cost scales sharply.',cost:{food:170,wood:150,stone:150,gold:90},level:0,infinite:true,scaling:1.9,requires:()=>upgrades.battlefieldTactics.purchased&&game.veterans>=1,unlockText:'Requires Battlefield Tactics and 1 veteran',apply:()=>game.modifiers.defenseMultiplier+=.03},
monasticLedgers:{name:'Monastic Ledgers',group:'Scaling',seasonRelevant:false,desc:'Infinite: +4% priest faith output per level. Cost scales sharply.',cost:{faith:180,wood:120,gold:70},level:0,infinite:true,scaling:1.85,requires:()=>game.doctrine.efficientWorship&&buildingCount('temple')>0,unlockText:'Requires Efficient Worship doctrine and Temple',apply:()=>game.modifiers.priestFaithBonus+=.04},
rootCellars:{name:'Root Cellars',group:'Food',seasonRelevant:false,desc:'Food stores last longer and spoilage drops.',cost:{wood:70,stone:45,food:45},purchased:false,requires:()=>buildingCount('granary')>0,unlockText:'Requires Granary',apply:()=>game.modifiers.granarySpoilageReduction=Math.max(game.modifiers.granarySpoilageReduction||0,.18)},
communalPlows:{name:'Communal Plows',group:'Food',seasonRelevant:false,desc:'+12% farmer food production.',cost:{wood:90,stone:35,food:70},purchased:false,requires:()=>buildingCount('farm')>0&&upgrades.farmingEfficiency.purchased,unlockText:'Requires Farm and Improved Farming',apply:()=>game.modifiers.farmEfficiency+=.12},
irrigationChannels:{name:'Irrigation Channels',group:'Food',seasonRelevant:true,desc:'+10% food production, with extra reliability in summer.',cost:{wood:110,stone:80,food:90},purchased:false,requires:()=>upgrades.cropRotation.purchased&&buildingCount('quarry')>0,unlockText:'Requires Crop Rotation and Quarry',apply:()=>{game.modifiers.farmEfficiency+=.1;game.modifiers.summerFarmBonus=(game.modifiers.summerFarmBonus||0)+.05}},
seedSelection:{name:'Seed Selection',group:'Food',seasonRelevant:true,desc:'+8% food production and stronger fall harvests.',cost:{food:130,wood:70,faith:25},purchased:false,requires:()=>upgrades.fallSurplus.purchased&&buildingCount('farm')>0,unlockText:'Requires Fall Surplus and Farm',apply:()=>{game.modifiers.farmEfficiency+=.08;game.modifiers.fallFarmBonus+=.08}},
villageBakery:{name:'Village Bakery',group:'Food',seasonRelevant:false,desc:'People waste less food; total food use drops by 8%.',cost:{food:160,wood:80,stone:55},purchased:false,requires:()=>buildingCount('market')>0&&buildingCount('granary')>0,unlockText:'Requires Market and Granary',apply:()=>game.modifiers.foodUseReduction=(game.modifiers.foodUseReduction||0)+.08},
fishPonds:{name:'Fish Ponds',group:'Food',seasonRelevant:false,desc:'+0.04 food/s baseline and +5% food production.',cost:{food:120,wood:95,stone:70},purchased:false,requires:()=>buildingCount('farm')>0&&buildingCount('quarry')>0,unlockText:'Requires Farm and Quarry',apply:()=>{game.modifiers.farmEfficiency+=.05;game.modifiers.flatFood=(game.modifiers.flatFood||0)+.04}},
orchards:{name:'Orchards',group:'Food',seasonRelevant:true,desc:'+9% food production and a small happiness bonus.',cost:{food:180,wood:140,stone:50},purchased:false,requires:()=>upgrades.seedSelection.purchased&&buildingCount('farm')>0,unlockText:'Requires Seed Selection and Farm',apply:()=>{game.modifiers.farmEfficiency+=.09;game.happiness=clamp(game.happiness+2,0,100)}},
preservationSalt:{name:'Preservation Salt',group:'Food',seasonRelevant:false,desc:'Food spoilage drops further and winter stores improve.',cost:{food:220,stone:110,gold:35},purchased:false,requires:()=>upgrades.rootCellars.purchased&&buildingCount('market')>0,unlockText:'Requires Root Cellars and Market',apply:()=>{game.modifiers.granarySpoilageReduction=Math.max(game.modifiers.granarySpoilageReduction||0,.55);game.modifiers.winterFarmBonus+=.08}},
trailSigns:{name:'Trail Signs',group:'Permanent',seasonRelevant:false,desc:'Scouting reports show tighter enemy power estimates and wall counts.',cost:{wood:80,stone:30},purchased:false,requires:()=>buildingCount('barracks')>0,unlockText:'Requires Barracks',apply:()=>game.modifiers.scoutingLevel=Math.max(game.modifiers.scoutingLevel||0,1)},
fieldSpies:{name:'Field Spies',group:'Permanent',seasonRelevant:false,desc:'Scouting reveals rough enemy unit counts.',cost:{food:90,gold:40},purchased:false,requires:()=>upgrades.trailSigns.purchased&&game.jobs.scout>=1,unlockText:'Requires Trail Signs and 1 Scout',apply:()=>game.modifiers.scoutingLevel=Math.max(game.modifiers.scoutingLevel||0,2)},
warRoom:{name:'War Room',group:'Permanent',seasonRelevant:false,desc:'Scouting reveals specific enemy power, walls, and unit estimates.',cost:{wood:140,stone:120,gold:80},purchased:false,requires:()=>upgrades.fieldSpies.purchased&&buildingCount('trainingGround')>0,unlockText:'Requires Field Spies and Training Grounds',apply:()=>game.modifiers.scoutingLevel=Math.max(game.modifiers.scoutingLevel||0,3)}
});
Object.assign(upgrades,{
windmill:{name:'Windmill',group:'Food',seasonRelevant:false,desc:'+14% food production and +0.04 flat food/s.',cost:{wood:170,stone:90,food:150},purchased:false,requires:()=>buildingCount('farm')>0&&buildingCount('roads')>0&&upgrades.communalPlows.purchased,unlockText:'Requires Farm, Roads, and Communal Plows',apply:()=>{game.modifiers.farmEfficiency+=.14;game.modifiers.flatFood=(game.modifiers.flatFood||0)+.04}},
cropCalendar:{name:'Crop Calendar',group:'Food',seasonRelevant:true,desc:'Season penalties are softened and autumn improves further.',cost:{food:190,wood:80,faith:45},purchased:false,requires:()=>buildingCount('school')>0&&upgrades.seedSelection.purchased,unlockText:'Requires School and Seed Selection',apply:()=>{game.modifiers.fallFarmBonus+=.08;game.modifiers.winterFarmBonus+=.06;game.modifiers.summerFarmBonus=(game.modifiers.summerFarmBonus||0)+.04}},
communalOvens:{name:'Communal Ovens',group:'Food',seasonRelevant:false,desc:'Bakeries reduce food use more and add happiness.',cost:{food:210,wood:120,stone:80},purchased:false,requires:()=>buildingCount('bakery')>0&&upgrades.villageBakery.purchased,unlockText:'Requires Bakery and Village Bakery',apply:()=>{game.modifiers.foodUseReduction=(game.modifiers.foodUseReduction||0)+.06;game.happiness=clamp(game.happiness+3,0,100)}},
soilSurvey:{name:'Soil Survey',group:'Food',seasonRelevant:false,desc:'Farms gain +6% food for each quarry, capped at +24%.',cost:{food:160,wood:90,stone:120},purchased:false,requires:()=>buildingCount('school')>0&&buildingCount('quarry')>0,unlockText:'Requires School and Quarry',apply:()=>game.modifiers.farmEfficiency+=Math.min(.24,buildingCount('quarry')*.06)},
beekeeping:{name:'Beekeeping',group:'Food',seasonRelevant:false,desc:'+5% food production and +2 happiness.',cost:{food:140,wood:120,faith:25},purchased:false,requires:()=>buildingCount('farm')>0&&buildingCount('chapel')>0,unlockText:'Requires Farm and Chapel',apply:()=>{game.modifiers.farmEfficiency+=.05;game.happiness=clamp(game.happiness+2,0,100)}},
tradeScales:{name:'Trade Scales',group:'Trade & Gold',seasonRelevant:false,desc:'+12% trade route value.',cost:{wood:95,stone:70,gold:60},purchased:false,requires:()=>buildingCount('tradePost')>0,unlockText:'Requires Trade Post',apply:()=>game.modifiers.tradeRouteBonus=(game.modifiers.tradeRouteBonus||0)+.12},
caravanGuards:{name:'Caravan Guards',group:'Trade & Gold',seasonRelevant:false,desc:'Caravans arrive a little sooner and cause less threat.',cost:{food:90,wood:90,gold:85},purchased:false,requires:()=>buildingCount('militiaYard')>0&&buildingCount('tradePost')>0,unlockText:'Requires Militia Yard and Trade Post',apply:()=>{game.modifiers.caravanSpeedBonus=(game.modifiers.caravanSpeedBonus||0)+.12;game.modifiers.caravanThreatReduction=.5}},
lettersOfCredit:{name:'Letters of Credit',group:'Trade & Gold',seasonRelevant:false,desc:'Trade deals and routes generate more gold.',cost:{wood:120,stone:80,gold:160},purchased:false,requires:()=>upgrades.tradeScales.purchased&&buildingCount('school')>0,unlockText:'Requires Trade Scales and School',apply:()=>{game.modifiers.marketGold+=.03;game.modifiers.tradeRouteBonus=(game.modifiers.tradeRouteBonus||0)+.08}},
publicHygiene:{name:'Public Hygiene',group:'Labor & Population',seasonRelevant:false,desc:'Clinics improve health and reduce mortality.',cost:{food:120,wood:80,stone:100},purchased:false,requires:()=>buildingCount('clinic')>0,unlockText:'Requires Clinic',apply:()=>game.modifiers.mortalityReduction=(game.modifiers.mortalityReduction||0)+.2},
townCharter:{name:'Town Charter',group:'Labor & Population',seasonRelevant:false,desc:'Roads, cottages, and schools reduce overcrowding pressure.',cost:{wood:190,stone:150,gold:80},purchased:false,requires:()=>buildingCount('roads')>0&&buildingCount('cottage')>0&&buildingCount('school')>0,unlockText:'Requires Roads, Cottage, and School',apply:()=>game.modifiers.housingPressureReduction=(game.modifiers.housingPressureReduction||0)+.15},
toolStandardization:{name:'Tool Standardization',group:'General',seasonRelevant:false,desc:'Tools improve builders, woodcutters, and miners.',cost:{tools:30,wood:120,stone:80},purchased:false,requires:()=>unlockedProgressionResources().includes('tools')&&buildingCount('workshop')>0,unlockText:'Requires Tools and Workshop',apply:()=>{game.modifiers.builderEfficiency=(game.modifiers.builderEfficiency||1)+.08;game.modifiers.woodEfficiency+=.05;game.modifiers.stoneEfficiency=(game.modifiers.stoneEfficiency||1)+.05}},
civicOffices:{name:'Civic Offices',group:'Labor & Population',seasonRelevant:false,desc:'Influence reduces crime/disorder scaling and improves migration.',cost:{influence:35,gold:120,wood:140},purchased:false,requires:()=>unlockedProgressionResources().includes('influence')&&buildingCount('market')>0,unlockText:'Requires Influence and Market',apply:()=>{game.modifiers.civicOrderBonus=.18;game.modifiers.migrationBonus=(game.modifiers.migrationBonus||0)+.5}},
steelFoundry:{name:'Steel Foundry',group:'Military',seasonRelevant:false,desc:'Steel improves soldiers, sappers, and armory upgrades.',cost:{steel:28,stone:180,gold:120},purchased:false,requires:()=>unlockedProgressionResources().includes('steel')&&buildingCount('armory')>0,unlockText:'Requires Steel and Armory',apply:()=>{game.modifiers.soldierStrengthBonus+=.1;game.modifiers.guardStrengthBonus+=.08;game.modifiers.sapperBonus=.2}},
scholarlyPlanning:{name:'Scholarly Planning',group:'Labor & Population',seasonRelevant:false,desc:'Knowledge improves construction planning and lowers food attention in cities.',cost:{knowledge:40,tools:35,gold:160},purchased:false,requires:()=>unlockedProgressionResources().includes('knowledge')&&buildingCount('school')>0,unlockText:'Requires Knowledge and School',apply:()=>{game.modifiers.buildSpeedMultiplier=(game.modifiers.buildSpeedMultiplier||1)+.15;game.modifiers.foodUseReduction=(game.modifiers.foodUseReduction||0)+.04}},
royalAdministration:{name:'Royal Administration',group:'Faith & Religion',seasonRelevant:false,desc:'Authority improves governance, stability, and late-game resource production.',cost:{authority:50,influence:80,knowledge:60,gold:300},purchased:false,requires:()=>unlockedProgressionResources().includes('authority'),unlockText:'Requires Authority',apply:()=>{game.modifiers.civicOrderBonus=(game.modifiers.civicOrderBonus||0)+.2;game.modifiers.tradeRouteBonus=(game.modifiers.tradeRouteBonus||0)+.08}}
});
Object.assign(upgrades,{
handBaskets:{name:'Hand Baskets',group:'Thorp',seasonRelevant:false,desc:'+2% resource click yield and small storage flexibility.',cost:{food:12,wood:18},purchased:false,requires:()=>buildingCount('gatheringCenter')>0,unlockText:'Requires Gathering Center',apply:()=>{game.modifiers.clickYieldBonus=(game.modifiers.clickYieldBonus||0)+.02;game.modifiers.storageBonus+=.02}},
fireKeptStores:{name:'Fire-Kept Stores',group:'Thorp',seasonRelevant:false,desc:'Smokehouses reduce spoilage and improve early food storage.',cost:{food:30,wood:25},purchased:false,requires:()=>buildingCount('smokehouse')>0,unlockText:'Requires Smokehouse',apply:()=>{game.modifiers.granarySpoilageReduction=Math.max(game.modifiers.granarySpoilageReduction||0,.12);game.modifiers.storageBonus+=.03}},
kinshipLabor:{name:'Kinship Labor',group:'Thorp',seasonRelevant:false,desc:'Footpaths and shared labor make builders 5% more effective.',cost:{food:28,wood:35},purchased:false,requires:()=>buildingCount('footpath')>0,unlockText:'Requires Footpath',apply:()=>game.modifiers.builderEfficiency=(game.modifiers.builderEfficiency||1)+.05},
cropRows:{name:'Crop Rows',group:'Hamlet',seasonRelevant:false,desc:'+8% farm output from organized planting.',cost:{food:70,wood:55},purchased:false,requires:()=>buildingCount('farm')>0&&progressionAtLeast('hamlet'),unlockText:'Requires Farm and Hamlet',apply:()=>game.modifiers.farmEfficiency+=.08},
timberFraming:{name:'Timber Framing',group:'Hamlet',seasonRelevant:false,desc:'Houses and cottages hold +1 more person.',cost:{wood:90,stone:35},purchased:false,requires:()=>buildingCount('house')>0&&buildingCount('carpenter')>0,unlockText:'Requires House and Carpenter',apply:()=>game.modifiers.peoplePerHouseBonus=(game.modifiers.peoplePerHouseBonus||0)+1},
communalDefense:{name:'Communal Defense',group:'Hamlet',seasonRelevant:false,desc:'Watch posts and palisades reduce threat and improve defense.',cost:{wood:100,food:45},purchased:false,requires:()=>buildingCount('watchPost')>0||buildingCount('palisade')>0,unlockText:'Requires Watch Post or Palisade',apply:()=>{game.modifiers.threatReductionBonus=(game.modifiers.threatReductionBonus||0)+.04;game.modifiers.defenseMultiplier+=.04}},
millstones:{name:'Millstones',group:'Village',seasonRelevant:false,desc:'Mills add +12% food and make farms scale better.',cost:{food:140,wood:80,stone:120},purchased:false,requires:()=>buildingCount('mill')>0,unlockText:'Requires Mill',apply:()=>game.modifiers.farmEfficiency+=.12},
apprenticeshipCharters:{name:'Apprenticeship Charters',group:'Village',seasonRelevant:false,desc:'Skilled workers add +6% more productivity.',cost:{food:110,wood:95,tools:20},purchased:false,requires:()=>buildingCount('blacksmith')>0&&buildingCount('workshop')>0,unlockText:'Requires Blacksmith and Workshop',apply:()=>game.modifiers.skilledBonusBoost=(game.modifiers.skilledBonusBoost||0)+.06},
localHealers:{name:'Local Healers',group:'Village',seasonRelevant:false,desc:'Herbalists and medics lower mortality and injury recovery time.',cost:{food:100,wood:70,faith:25},purchased:false,requires:()=>buildingCount('herbalist')>0,unlockText:'Requires Herbalist',apply:()=>{game.modifiers.mortalityReduction=(game.modifiers.mortalityReduction||0)+.08;game.modifiers.medicBonus=(game.modifiers.medicBonus||0)+.1}},
civilRegistry:{name:'Civil Registry',group:'Town',seasonRelevant:false,desc:'Town halls improve migration control and civic order.',cost:{wood:150,stone:120,gold:70},purchased:false,requires:()=>buildingCount('townHall')>0,unlockText:'Requires Town Hall',apply:()=>{game.modifiers.migrationBonus=(game.modifiers.migrationBonus||0)+.5;game.modifiers.civicOrderBonus=(game.modifiers.civicOrderBonus||0)+.08}},
paidWatch:{name:'Paid Watch',group:'Town',seasonRelevant:false,desc:'Jails and guards reduce crime pressure and threat.',cost:{food:100,wood:120,gold:90},purchased:false,requires:()=>buildingCount('jail')>0&&game.jobs.guard>=1,unlockText:'Requires Jail and 1 Guard',apply:()=>{game.modifiers.civicOrderBonus=(game.modifiers.civicOrderBonus||0)+.06;game.modifiers.threatReductionBonus=(game.modifiers.threatReductionBonus||0)+.05}},
coinStandards:{name:'Coin Standards',group:'Town',seasonRelevant:false,desc:'Tax offices and markets generate steadier gold.',cost:{stone:100,gold:140,tools:20},purchased:false,requires:()=>buildingCount('taxOffice')>0,unlockText:'Requires Tax Office',apply:()=>game.modifiers.marketGold+=.05},
sanitationNetwork:{name:'Sanitation Network',group:'City',seasonRelevant:false,desc:'Sewers sharply improve health and reduce mortality.',cost:{stone:320,gold:180,knowledge:45},purchased:false,requires:()=>buildingCount('sewer')>0,unlockText:'Requires Sewer',apply:()=>{game.modifiers.mortalityReduction=(game.modifiers.mortalityReduction||0)+.18;game.modifiers.civicOrderBonus=(game.modifiers.civicOrderBonus||0)+.05}},
districtPlanning:{name:'District Planning',group:'City',seasonRelevant:false,desc:'Districts and guilds improve construction speed and parallel work.',cost:{wood:260,stone:260,gold:160,knowledge:55},purchased:false,requires:()=>buildingCount('guildHall')>0&&(buildingCount('foodDistrict')>0||buildingCount('tradeDistrict')>0||buildingCount('militaryDistrict')>0),unlockText:'Requires Guild Hall and a District',apply:()=>{game.modifiers.buildSpeedMultiplier=(game.modifiers.buildSpeedMultiplier||1)+.15;game.modifiers.buildParallelProjects=Math.max(game.modifiers.buildParallelProjects||1,3)}},
professionalArmy:{name:'Professional Army',group:'City',seasonRelevant:false,desc:'Arsenals and districts make military units 15% stronger.',cost:{food:250,stone:260,gold:220,steel:70},purchased:false,requires:()=>buildingCount('arsenal')>0,unlockText:'Requires Arsenal',apply:()=>{game.modifiers.soldierStrengthBonus+=.15;game.modifiers.archerStrengthBonus+=.12;game.modifiers.sapperBonus=(game.modifiers.sapperBonus||0)+.2}},
imperialLaw:{name:'Imperial Law',group:'Empire',seasonRelevant:false,desc:'Senates and courts reduce crime, disorder, and faction pressure.',cost:{authority:90,influence:120,knowledge:90,gold:260},purchased:false,requires:()=>buildingCount('senate')>0,unlockText:'Requires Senate',apply:()=>game.modifiers.civicOrderBonus=(game.modifiers.civicOrderBonus||0)+.2},
vassalTaxation:{name:'Vassal Taxation',group:'Empire',seasonRelevant:false,desc:'Vassal offices produce more tribute from conquered land.',cost:{authority:80,influence:140,gold:320},purchased:false,requires:()=>buildingCount('vassalOffice')>0,unlockText:'Requires Vassal Office',apply:()=>game.modifiers.tradeRouteBonus=(game.modifiers.tradeRouteBonus||0)+.1},
grandLogistics:{name:'Grand Logistics',group:'Empire',seasonRelevant:false,desc:'Grand roads improve trade, conquest movement, and threat control.',cost:{authority:120,steel:140,gold:420,knowledge:100},purchased:false,requires:()=>buildingCount('grandRoadNetwork')>0,unlockText:'Requires Grand Road Network',apply:()=>{game.modifiers.tradeRouteBonus=(game.modifiers.tradeRouteBonus||0)+.12;game.modifiers.threatReductionBonus=(game.modifiers.threatReductionBonus||0)+.08}},
diplomaticCorps:{name:'Diplomatic Corps',group:'Empire',seasonRelevant:false,desc:'Embassies reduce raid pressure and improve authority generation.',cost:{authority:110,influence:180,knowledge:140,gold:380},purchased:false,requires:()=>buildingCount('embassy')>0,unlockText:'Requires Embassy',apply:()=>{game.modifiers.threatReductionBonus=(game.modifiers.threatReductionBonus||0)+.1;game.modifiers.authorityBonus=(game.modifiers.authorityBonus||0)+.12}}
});
Object.assign(upgrades.farmingEfficiency,{requires:()=>buildingCount('farm')>0,unlockText:'Requires Farm'});
Object.assign(upgrades.betterTools,{requires:()=>buildingCount('workshop')>0,unlockText:'Requires Workshop'});
Object.assign(upgrades.storageUpgrade,{requires:()=>buildingCount('warehouse')>0||buildingCount('granary')>0,unlockText:'Requires Granary or Warehouse'});
Object.assign(upgrades.organizedLabor,{requires:()=>buildingCount('workshop')>0&&game.jobs.builder>=1,unlockText:'Requires Workshop and 1 Builder'});
Object.assign(upgrades.fallSurplus,{requires:()=>upgrades.farmingEfficiency.purchased&&buildingCount('granary')>0,unlockText:'Requires Improved Farming and Granary'});
Object.assign(upgrades.winterStores,{requires:()=>upgrades.fallSurplus.purchased&&buildingCount('granary')>0,unlockText:'Requires Fall Surplus and Granary'});
Object.assign(upgrades.weaponQuality,{requires:()=>buildingCount('armory')>0&&upgrades.militiaStandards.purchased,unlockText:'Requires Armory and Militia Standards'});
Object.assign(upgrades.armorTraining,{requires:()=>buildingCount('armory')>0&&upgrades.weaponQuality.purchased,unlockText:'Requires Armory and Weapon Quality'});
Object.assign(upgrades.battlefieldTactics,{requires:()=>buildingCount('trainingGround')>0&&upgrades.militiaStandards.purchased,unlockText:'Requires Training Grounds and Militia Standards'});
Object.assign(upgrades.logistics,{requires:()=>buildingCount('market')>0&&buildingCount('barracks')>0&&upgrades.battlefieldTactics.purchased,unlockText:'Requires Market, Barracks, and Battlefield Tactics'});
Object.assign(upgrades.granaryFarms,{requires:()=>buildingCount('farm')>0&&buildingCount('granary')>0&&upgrades.cropRotation.purchased,unlockText:'Requires Farm, Granary, and Crop Rotation'});
Object.assign(upgrades.marketWarehouse,{requires:()=>buildingCount('market')>0&&buildingCount('warehouse')>0&&upgrades.merchantCharters.purchased,unlockText:'Requires Market, Warehouse, and Merchant Charters'});
Object.assign(upgrades.fortifiedWalls,{requires:()=>buildingCount('wall')>0&&buildingCount('watchtower')>0&&buildingCount('barracks')>0&&upgrades.militiaStandards.purchased,unlockText:'Requires Wall, Watchtower, Barracks, and Militia Standards'});
Object.assign(upgrades.apprenticeships,{requires:()=>buildingCount('workshop')>0&&game.population>=5,unlockText:'Requires Workshop and 5 Population'});
Object.assign(upgrades.fieldMedicine,{requires:()=>buildingCount('barracks')>0&&buildingCount('shrine')>0,unlockText:'Requires Barracks and Shrine'});
Object.assign(upgrades.stoneRoads,{requires:()=>buildingCount('market')>0&&buildingCount('quarry')>0,unlockText:'Requires Market and Quarry'});
Object.assign(upgrades,{
grainReserves:{name:'Grain Reserves',group:'Disaster',seasonRelevant:false,desc:'Improves famine and drought counters by stockpiling emergency food.',cost:{food:180,wood:80,stone:45},purchased:false,requires:()=>buildingCount('granary')>0,unlockText:'Requires Granary',apply:()=>game.modifiers.grainReserves=(game.modifiers.grainReserves||0)+.18},
fireBrigade:{name:'Fire Brigade',group:'Disaster',seasonRelevant:false,desc:'Improves fire counters and reduces building damage during fires.',cost:{wood:150,stone:90,tools:20},purchased:false,requires:()=>buildingCount('well')>0&&buildingCount('workshop')>0,unlockText:'Requires Well and Workshop',apply:()=>game.modifiers.fireBrigade=(game.modifiers.fireBrigade||0)+.22},
floodworks:{name:'Floodworks',group:'Disaster',seasonRelevant:false,desc:'Improves flood counters and protects construction from flood delays.',cost:{wood:190,stone:180,tools:30},purchased:false,requires:()=>buildingCount('roads')>0||buildingCount('sewer')>0,unlockText:'Requires Roads or Sewer',apply:()=>game.modifiers.floodworks=(game.modifiers.floodworks||0)+.22},
quarantineWards:{name:'Quarantine Wards',group:'Disaster',seasonRelevant:false,desc:'Improves plague counters and lowers disaster mortality pressure.',cost:{food:150,wood:120,faith:60},purchased:false,requires:()=>buildingCount('herbalist')>0||buildingCount('clinic')>0,unlockText:'Requires Herbalist or Clinic',apply:()=>game.modifiers.quarantineWards=(game.modifiers.quarantineWards||0)+.2},
dragonWatch:{name:'Dragon Watch',group:'Disaster',seasonRelevant:false,desc:'Improves dragon counters with watch rotations, tribute stores, and warning signals.',cost:{wood:260,stone:220,gold:160,steel:35},purchased:false,requires:()=>buildingCount('watchtower')>0&&buildingCount('barracks')>0,unlockText:'Requires Watchtower and Barracks',apply:()=>game.modifiers.dragonWatch=(game.modifiers.dragonWatch||0)+.25}
});
const deityDefs={harvest:{name:'God of Harvest',desc:'+food, weaker military',foodProd:.2,military:-.1,fear:0,happiness:0,birth:0,efficiency:0,crime:0,disorder:0},war:{name:'God of War',desc:'+military, +fear, -happiness',foodProd:0,military:.2,fear:8,happiness:-6,birth:0,efficiency:0,crime:0,disorder:0},order:{name:'God of Order',desc:'-crime, -disorder, slower growth',foodProd:0,military:0,fear:3,happiness:0,birth:-.1,efficiency:0,crime:-10,disorder:-10},joy:{name:'God of Joy',desc:'+happiness, +birth, less efficiency',foodProd:0,military:0,fear:-3,happiness:10,birth:.15,efficiency:-.1,crime:0,disorder:0}};
const deityUpgradeDefs={harvest:{bountifulFields:{name:'Bountiful Fields',desc:'+15% food production while following Harvest.',cost:{faith:80,food:60},effects:{foodProd:.15}},granaryBlessing:{name:'Granary Blessing',desc:'Less food spoilage and steadier stores.',cost:{faith:110,wood:40},effects:{spoilageReduction:.25}}},war:{sacredDrills:{name:'Sacred Drills',desc:'+15% military strength while following War.',cost:{faith:90,wood:60},effects:{military:.15}},fearsomeIcons:{name:'Fearsome Icons',desc:'+5 fear and stronger obedience.',cost:{faith:100,stone:35},effects:{fear:5,crime:-3}}},order:{magistratePriests:{name:'Magistrate Priests',desc:'Priests suppress crime and disorder better.',cost:{faith:90,stone:50},effects:{crime:-6,disorder:-6}},codifiedDoctrine:{name:'Codified Doctrine',desc:'+10% faith production and +5 stability.',cost:{faith:120,gold:20},effects:{faithProd:.1,happiness:3,fear:2}}},joy:{sacredFestivals:{name:'Sacred Festivals',desc:'+6 happiness and stronger festivals.',cost:{faith:85,food:50},effects:{happiness:6}},fertileHomes:{name:'Fertile Homes',desc:'+10% birth rate while following Joy.',cost:{faith:110,wood:45},effects:{birth:.1}}}};
Object.assign(deityUpgradeDefs.harvest,{sacredGranaries:{name:'Sacred Granaries',desc:'Harvest followers get another +10% food and lower spoilage.',cost:{faith:150,food:120,wood:80},effects:{foodProd:.1,spoilageReduction:.15}},greenProcessions:{name:'Green Processions',desc:'+5 happiness and +8% birth from harvest festivals.',cost:{faith:130,food:100},effects:{happiness:5,birth:.08}}});
Object.assign(deityUpgradeDefs.war,{oathboundGuard:{name:'Oathbound Guard',desc:'+10% military and -4 crime.',cost:{faith:130,wood:90,stone:60},effects:{military:.1,crime:-4}},martialTithes:{name:'Martial Tithes',desc:'+8 fear and +8% faith production.',cost:{faith:150,gold:50},effects:{fear:8,faithProd:.08}}});
Object.assign(deityUpgradeDefs.order,{civicRites:{name:'Civic Rites',desc:'+8 obedience stability and -8 disorder.',cost:{faith:130,stone:90},effects:{disorder:-8,fear:3,happiness:2}},quietCourts:{name:'Quiet Courts',desc:'Crime and disorder fall further, but growth slows slightly.',cost:{faith:160,gold:45},effects:{crime:-8,disorder:-6,birth:-.04}}});
Object.assign(deityUpgradeDefs.joy,{publicRevels:{name:'Public Revels',desc:'+8 happiness and +5% productivity through morale.',cost:{faith:130,food:100,gold:25},effects:{happiness:8,foodProd:.05}},mothersBlessing:{name:'Mother\'s Blessing',desc:'+12% birth and +4 loyalty through household rites.',cost:{faith:160,wood:80},effects:{birth:.12,happiness:4}}});
const tradeRouteDefs={grainRoad:{name:'Grain Road',desc:'Exports surplus food for steady gold.',cost:{food:30,wood:20},gold:.04,requires:()=>buildingCount('market')>0},timberExchange:{name:'Timber Exchange',desc:'Organized lumber contracts increase gold income.',cost:{wood:45,stone:10},gold:.05,requires:()=>buildingCount('market')>0&&buildingCount('lumberyard')>0},stoneCaravan:{name:'Stone Caravan',desc:'Quarry caravans trade stone at distant keeps.',cost:{stone:45,wood:25},gold:.06,requires:()=>buildingCount('market')>0&&buildingCount('quarry')>0},pilgrimMarket:{name:'Pilgrim Market',desc:'Faith traffic creates donations and commerce.',cost:{faith:40,wood:20},gold:.05,requires:()=>buildingCount('market')>0&&buildingCount('shrine')>0},roadTolls:{name:'Road Tolls',desc:'Road traffic produces reliable gold.',cost:{wood:35,stone:45},gold:.045,requires:()=>buildingCount('roads')>0},bakeryStalls:{name:'Bakery Stalls',desc:'Prepared food sells well in nearby settlements.',cost:{food:50,wood:30,gold:15},gold:.055,requires:()=>buildingCount('bakery')>0&&buildingCount('market')>0},healerCircuit:{name:'Healer Circuit',desc:'Clinics and medics sell services to caravans.',cost:{faith:25,food:45,gold:25},gold:.05,requires:()=>buildingCount('clinic')>0&&game.jobs.medic>0},scribeCourier:{name:'Scribe Courier',desc:'Schools and roads create paid courier contracts.',cost:{wood:60,stone:35,gold:35},gold:.065,requires:()=>buildingCount('school')>0&&buildingCount('roads')>0},charteredCaravans:{name:'Chartered Caravans',desc:'Trade posts coordinate high-value regional routes.',cost:{wood:90,stone:70,gold:85},gold:.09,requires:()=>buildingCount('tradePost')>0&&upgrades.tradeScales?.purchased}};
const achievementDefs={firstShelter:{name:'First Shelter',group:'Thorp',desc:'Build your first Hut.',check:()=>buildingCount('hut')>=1,progress:()=>buildingCount('hut')+'/1'},smallHamlet:{name:'Early Hands',group:'Thorp',desc:'Reach 10 population.',check:()=>game.population>=10,progress:()=>game.population+'/10'},fullHouse:{name:'Sheltered Start',group:'Thorp',desc:'Reach 25 housing.',check:()=>game.housing>=25,progress:()=>game.housing+'/25'},firstWorkshop:{name:'Workshop Age',group:'Hamlet',desc:'Build a Workshop.',check:()=>buildingCount('workshop')>=1,progress:()=>buildingCount('workshop')+'/1'},marketDay:{name:'Market Day',group:'Town',desc:'Build a Market.',check:()=>buildingCount('market')>=1,progress:()=>buildingCount('market')+'/1'},tradeNetwork:{name:'Trade Network',group:'Town',desc:'Open 2 trade routes.',check:()=>Object.values(game.trade.routes).filter(Boolean).length>=2,progress:()=>Object.values(game.trade.routes).filter(Boolean).length+'/2'},goldHoard:{name:'Gold Hoard',group:'Town',desc:'Store 100 gold.',check:()=>game.resources.gold>=100,progress:()=>Math.floor(game.resources.gold)+'/100'},chosenFaith:{name:'Chosen Faith',group:'Kingdom',desc:'Choose a religious law.',check:()=>game.policies.religion!=='neutral',progress:()=>game.policies.religion==='neutral'?'0/1':'1/1'},patronDeity:{name:'Patron Deity',group:'Kingdom',desc:'Choose a deity.',check:()=>!!game.deity,progress:()=>game.deity?'1/1':'0/1'},doctrineKeeper:{name:'Doctrine Keeper',group:'Kingdom',desc:'Buy any doctrine.',check:()=>Object.values(game.doctrine).some(Boolean),progress:()=>Object.values(game.doctrine).filter(Boolean).length+'/1'},raidReady:{name:'Raid Ready',group:'Fortified Town',desc:'Build a Barracks.',check:()=>buildingCount('barracks')>=1,progress:()=>buildingCount('barracks')+'/1'},veteranGuard:{name:'Veteran Guard',group:'Fortified Town',desc:'Win a raid and gain a veteran.',check:()=>game.veterans>=1,progress:()=>game.veterans+'/1'},stableTown:{name:'Stable Town',group:'Village',desc:'Reach 70 overall stability with at least 10 people.',check:()=>game.population>=10&&getNeedMetrics().overall>=70,progress:()=>getNeedMetrics().overall+'/70'},busyHands:{name:'Busy Hands',group:'Village',desc:'Assign 10 workers to jobs.',check:()=>Object.entries(game.jobs).filter(([k])=>k!=='idle').reduce((a,[,v])=>a+v,0)>=10,progress:()=>Object.entries(game.jobs).filter(([k])=>k!=='idle').reduce((a,[,v])=>a+v,0)+'/10'}};
Object.assign(achievementDefs,{firstWinter:{name:'First Winter',group:'Thorp',desc:'Survive into the spring after your first winter.',check:()=>game.year>1&&game.month>=3,progress:()=>game.year>1&&game.month>=3?'1/1':'0/1'},hamletBreakthrough:{name:'Hamlet Breakthrough',group:'Hamlet',desc:'Reach 50 population.',check:()=>game.population>=50,progress:()=>game.population+'/50'},smallVillageRise:{name:'Small Village',group:'Village',desc:'Reach 101 population.',check:()=>game.population>=101,progress:()=>game.population+'/101'},organizedVillage:{name:'Organized Labor',group:'Village',desc:'Have 2 farmers and a workshop.',check:()=>game.jobs.farmer>=2&&buildingCount('workshop')>0,progress:()=>Math.min(game.jobs.farmer,2)+'/2 farmers'},fortifiedFirst:{name:'First Fortification',group:'Fortified Town',desc:'Build a barracks and any fortification.',check:()=>buildingCount('barracks')>0&&(buildingCount('wall')>0||buildingCount('watchtower')>0||buildingCount('palisade')>0),progress:()=>buildingCount('barracks')>0?'1/2':'0/2'},firstConquest:{name:'First Conquest',group:'City',desc:'Hold one outside area.',check:()=>ownedConquestCells().length>=1,progress:()=>ownedConquestCells().length+'/1'},sectorHolder:{name:'Sector Holder',group:'City',desc:'Secure an entire conquest sector.',check:()=>completedConquestSectors()>=1,progress:()=>completedConquestSectors()+'/1'},kingdomAuthority:{name:'Royal Authority',group:'Kingdom',desc:'Reach 100 authority.',check:()=>game.resources.authority>=100,progress:()=>formatWhole(game.resources.authority||0)+'/100'}});
Object.assign(game,{deity:null,deityFavor:{harvest:50,war:50,order:50,joy:50},doctrine:{efficientWorship:false,holyDiscipline:false,divineEconomy:false},religiousPopulation:{converted:0,conversionProgress:0},religiousLaw:'none'});
game.deityUpgrades={harvest:{},war:{},order:{},joy:{}};
Object.assign(game.policies,{focus:'balanced',growth:'balanced',birthPolicy:'normal',labor:'balanced',workAge:'onlyAdults',migration:'controlled',religion:'neutral'});
game.laws={curfew:false,policing:false,taxRelief:false,publicWorks:false};
game.edicts={rationing:0,festival:0,forcedLabor:0};
game.trade={routes:Object.fromEntries(Object.keys(tradeRouteDefs).map(k=>[k,false])),deals:0,caravanTimer:45,lastEvent:'No caravans yet.',standing:50,tariff:'balanced'};
game.achievements={};
game.legacy={primary:null,primaryLocked:false,runComplete:false,pendingChoices:[],earned:{trade:false,conquest:false,size:false},bonuses:{trade:{caravanDiscipline:0,trustedBrokers:0,safeRoads:0},conquest:{veteranMuster:0,cartographerCorps:0,ironGarrisons:0},size:{foundingFamilies:0,efficientHomesteads:0,crisisMemory:0}},projects:{trade:{active:false,completed:0},conquest:{active:false,completed:0},size:{active:false,completed:0}}};
game.crisis={active:false,recovery:0,stableTicks:0,meters:{starvation:0,housing:0,unrest:0,raid:0,disaster:0,trade:0,land:0},cooldowns:{},history:[]};
game.advisorSeen={};
Object.assign(game.divineBuffs,{blessCrops:0,calmPeople:0,inspireWorkers:0});
Object.assign(game.rituals,{harvestRitual:0,warChant:0,purification:0});
function earlyRaidConditionMet(){return buildingCount('barracks')>0||game.raidIncoming||(game.raidAwakened&&getThreatBreakdown().net>0)}
const tabRequirements={Upgrades:{label:'Workshop',check:()=>buildingCount('workshop')>0},Deities:{label:'Village + Shrine',check:()=>progressionAtLeast('village')&&buildingCount('shrine')>0},Buildings:{label:'1 Builder',check:()=>game.jobs.builder>=1},Population:{label:'1 Villager',check:()=>game.population>=1},RealmMap:{label:'Small Village',check:()=>isRealmMapUnlocked()},Military:{label:'Active raid threat or Barracks',check:()=>earlyRaidConditionMet()},Trade:{label:'Town + Market',check:()=>progressionAtLeast('smallTown')&&game.hasMarket},Achievements:{label:'More progression',check:()=>true}};
const LEGACY_PATHS=['trade','conquest','size'];
const legacyBonusDefs={
trade:{caravanDiscipline:{name:'Caravan Discipline',desc:'Caravans arrive faster every future run.'},trustedBrokers:{name:'Trusted Brokers',desc:'Trade prices and route value improve every future run.'},safeRoads:{name:'Safe Roads',desc:'Caravans and wealthy towns attract less danger.'}},
conquest:{veteranMuster:{name:'Veteran Muster',desc:'Future runs start with stronger militia and defense.'},cartographerCorps:{name:'Cartographer Corps',desc:'Future runs scout enemies and regions more accurately.'},ironGarrisons:{name:'Iron Garrisons',desc:'Conquered regions begin with better control.'}},
size:{foundingFamilies:{name:'Founding Families',desc:'Future runs begin with extra families.'},efficientHomesteads:{name:'Efficient Homesteads',desc:'Early homes hold more people.'},crisisMemory:{name:'Crisis Memory',desc:'Crisis meters build more slowly and recovery is easier.'}}
};
const legacyProjectDefs={
trade:{name:'Grand Exchange',theme:'Trade legacy',stages:[
{name:'Foundation',cost:{wood:600,stone:450,gold:250,tools:40},requires:()=>game.hasMarket&&Object.values(game.trade.routes||{}).filter(Boolean).length>=3,text:'Requires a market and 3 trade routes.'},
{name:'Ascension',cost:{wood:1200,stone:900,gold:1000,influence:120},requires:()=>getTradeGoldIncome()>=.75&&buildingCount('tradeDistrict')>0,text:'Requires 0.75 gold/s and a Trade District.'},
{name:'Dedication',cost:{gold:3000,influence:300,knowledge:120,authority:80},requires:()=>progressionAtLeast('smallKingdom')||buildingCount('imperialPalace')>0,text:'Requires Kingdom-scale governance or an Imperial Palace.'}
]},
conquest:{name:'Imperial War Banner',theme:'Conquest legacy',stages:[
{name:'Foundation',cost:{wood:700,stone:700,steel:60,gold:250},requires:()=>buildingCount('barracks')>0&&ownedConquestCells().length>=5,text:'Requires Barracks and 5 held areas.'},
{name:'Ascension',cost:{food:1200,stone:1400,steel:180,authority:100},requires:()=>completedConquestSectors()>=1&&game.veterans>=3,text:'Requires 1 secured sector and 3 veterans.'},
{name:'Dedication',cost:{gold:1800,steel:450,authority:300,influence:180},requires:()=>ownedConquestCells().length>=25||buildingCount('imperialPalace')>0,text:'Requires 25 held areas or an Imperial Palace.'}
]},
size:{name:'Great Founding Monument',theme:'Size legacy',stages:[
{name:'Foundation',cost:{wood:900,stone:900,food:1200,tools:80},requires:()=>game.population>=500&&getNeedMetrics().overall>=65,text:'Requires 500 population and 65% stability.'},
{name:'Ascension',cost:{wood:2000,stone:2200,gold:800,knowledge:150},requires:()=>game.population>=5000&&game.housing>=game.population,text:'Requires 5,000 population and enough housing.'},
{name:'Dedication',cost:{stone:5000,gold:2500,influence:300,authority:200},requires:()=>game.population>=50000||progressionAtLeast('smallCity'),text:'Requires City-scale population or Small City era.'}
]}
};
const resourceDefs={
tools:{name:'Tools',klass:'stone-card',unlock:()=>buildingCount('workshop')>0,desc:'Organization resource from workshops, builders, charcoal pits, and arsenals.',rate:()=>buildingCount('workshop')*.03+buildingCount('charcoalPit')*.008+buildingCount('blacksmith')*.025+buildingCount('arsenal')*.04+game.jobs.builder*.01},
influence:{name:'Influence',klass:'gold-card',unlock:()=>game.hasMarket||buildingCount('tavern')>0,desc:'Society resource from trade, taverns, public culture, and legitimacy.',rate:()=>buildingCount('market')*.02+buildingCount('tavern')*.015+buildingCount('commons')*.015+buildingCount('theater')*.05+buildingCount('embassy')*.06+(game.trade?.standing||50)*.0004},
steel:{name:'Steel',klass:'stone-card',unlock:()=>getProgressionStage().key==='fortifiedTown'||buildingCount('armory')>0||buildingCount('foundry')>0,desc:'Defense resource from armories, foundries, charcoal, and sappers.',rate:()=>buildingCount('armory')*.025+buildingCount('foundry')*.065+buildingCount('arsenal')*.045+buildingCount('charcoalPit')*.006+game.jobs.miner*.002+game.jobs.sapper*.006},
knowledge:{name:'Knowledge',klass:'faith-card',unlock:()=>buildingCount('school')>0,desc:'Expansion resource from schools, universities, census work, and scouts.',rate:()=>buildingCount('school')*.035+buildingCount('university')*.08+buildingCount('censusBureau')*.065+buildingCount('workshop')*.006+game.jobs.scout*.004},
authority:{name:'Authority',klass:'gold-card',unlock:()=>progressionAtLeast('smallKingdom')||(buildingCount('fortress')>0&&buildingCount('temple')>0)||buildingCount('imperialPalace')>0,desc:'Governance resource from fortresses, temples, diplomacy, mints, palaces, and conquered land.',rate:()=> (buildingCount('fortress')*.03+buildingCount('temple')*.02+buildingCount('embassy')*.055+buildingCount('censusBureau')*.045+buildingCount('imperialMint')*.075+buildingCount('imperialPalace')*.18+(game.land?.conquered||0)*.002)*(1+(game.modifiers.authorityBonus||0))}
};
const disasterDefs={
famine:{name:'Famine',duration:75,desc:'Food production falls, food use rises, and starvation risk returns.',requires:()=>game.population>=25||progressionAtLeast('hamlet'),effects:{foodProd:-.35,foodUse:.25,mortality:.35},counter:'Counter with granaries, farms, rationing, food trade, Harvest Ritual, and Bless Crops.',start:()=>{game.resources.food=Math.max(0,game.resources.food-Math.ceil(game.population*.8));}},
fire:{name:'Fire',duration:55,desc:'Wood, storage, and construction become urgent while repairs slow the village.',requires:()=>buildingCount('hut')+buildingCount('house')+buildingCount('workshop')>=4,effects:{woodProd:-.25,buildProd:-.18,happiness:-4},counter:'Counter with wells, storehouses, builders, public works, and spare wood.',start:()=>{game.resources.wood=Math.max(0,game.resources.wood-Math.ceil(10+game.population*.12));if(Math.random()<.35)damageRandomBuilding();}},
plague:{name:'Plague',duration:90,desc:'Health collapses; faith, medics, and food reserves matter again.',requires:()=>game.population>=75||buildingCount('clinic')>0,effects:{foodUse:.08,buildProd:-.12,mortality:.55,happiness:-6},counter:'Counter with herbalists, clinics, sewers, medics, high health, and divine healing.',start:()=>addInjuries(Math.max(1,Math.ceil(game.population*.04)),70)},
embargo:{name:'Trade Embargo',duration:80,desc:'Gold and routes stall, forcing basic resources back into focus.',requires:()=>game.hasMarket,effects:{goldProd:-.65,woodProd:-.05,stoneProd:-.05,happiness:-3},counter:'Counter with stored gold, merchant guilds, customs houses, multiple routes, low tariffs, and self-sufficient basics.',start:()=>{game.trade.standing=clamp((game.trade.standing||50)-12,0,100);}},
religiousUnrest:{name:'Religious Unrest',duration:70,desc:'Faith politics raise disorder and make soft control important.',requires:()=>buildingCount('shrine')>0||buildingCount('temple')>0,effects:{faithProd:-.25,disorder:10,crime:4,happiness:-5},counter:'Counter with priests, freedom or state religion, purification, festivals, high happiness, and doctrine.',start:()=>{game.disorder=clamp(game.disorder+8,0,100);}},
drought:{name:'Drought',duration:80,desc:'Water scarcity weakens farms and raises food attention again.',requires:()=>buildingCount('farm')>0&&progressionAtLeast('hamlet'),effects:{foodProd:-.28,foodUse:.12,happiness:-3},counter:'Counter with wells, irrigation upgrades, fishery, stored food, and trade purchases.',start:()=>{game.resources.food=Math.max(0,game.resources.food-Math.ceil(game.population*.35));}},
locusts:{name:'Locust Swarm',duration:45,desc:'A fast crop disaster that punishes farm dependence.',requires:()=>buildingCount('farm')>=2||progressionAtLeast('village'),effects:{foodProd:-.45,happiness:-2},counter:'Counter with diversified food: fishery, hunting lodge, bakery, granary stores, and Bless Crops.',start:()=>{game.resources.food=Math.max(0,game.resources.food-Math.ceil(8+buildingCount('farm')*6));}},
flood:{name:'Flood',duration:65,desc:'Flooded ground slows construction and strains health.',requires:()=>progressionAtLeast('village')||buildingCount('roads')>0,effects:{buildProd:-.3,stoneProd:-.12,mortality:.18,happiness:-3},counter:'Counter with roads, sewers, builders, stone reserves, public works, and high health.',start:()=>{if(Math.random()<.3)damageRandomBuilding();}},
dragonAttack:{name:'Dragon Attack',duration:95,desc:'A dragon terrorizes the settlement, burns supplies, and tests late defense.',requires:()=>progressionAtLeast('fortifiedTown')||buildingCount('fortress')>0||game.resources.gold>=250,effects:{foodProd:-.18,woodProd:-.22,goldProd:-.18,buildProd:-.12,happiness:-10,fear:18,mortality:.25},counter:'Counter with archers, soldiers, watchtowers, fortress, arsenal, divine protection, high gold tribute, and low stored wealth.',start:()=>{game.resources.food=Math.max(0,game.resources.food-Math.ceil(15+game.population*.12));game.resources.wood=Math.max(0,game.resources.wood-Math.ceil(20+buildingCount('house')*3));game.fear=clamp(game.fear+12,0,100);if(Math.random()<.55)damageRandomBuilding();}},
successionCrisis:{name:'Succession Crisis',duration:90,desc:'Late governance fractures loyalty, trade, and obedience.',requires:()=>progressionAtLeast('smallKingdom')||buildingCount('senate')>0,effects:{goldProd:-.25,faithProd:-.1,crime:8,disorder:14,happiness:-8},counter:'Counter with senate, embassy, census bureau, authority, high loyalty, and religious stability.',start:()=>{game.disorder=clamp(game.disorder+12,0,100);game.trade.standing=clamp((game.trade.standing||50)-8,0,100);}}
};
Object.assign(disasterDefs,{blight:{name:'Crop Blight',duration:50,desc:'A rare blight drags food back into focus even after farms are automated.',requires:()=>buildingCount('farm')>0||progressionAtLeast('village'),effects:{foodProd:-.32,happiness:-2},counter:'Counter with granaries, crop rotation upgrades, Harvest rituals, and food imports.',start:()=>{game.resources.food=Math.max(0,game.resources.food-Math.ceil(12+game.population*.18));}},quarryCollapse:{name:'Quarry Collapse',duration:60,desc:'Stone extraction drops and builders need stored material to keep projects moving.',requires:()=>buildingCount('quarry')>0,effects:{stoneProd:-.42,buildProd:-.08},counter:'Counter with multiple quarries, miners, public works, and stored stone.',start:()=>{game.resources.stone=Math.max(0,game.resources.stone-Math.ceil(12+buildingCount('quarry')*8));}},goldRush:{name:'Gold Rush',duration:55,desc:'A positive shock: traders flood in, but wealth raises social pressure.',requires:()=>game.hasMarket,effects:{goldProd:.55,happiness:3,crime:5},counter:'Use the windfall to rush construction, hire mercenaries, or open routes before crime catches up.',start:()=>{addResource('gold',Math.ceil(25+game.population*.04));game.trade.standing=clamp((game.trade.standing||50)+8,0,100);}},pilgrimage:{name:'Pilgrimage',duration:65,desc:'Pilgrims increase faith and migration while stressing food and housing.',requires:()=>buildingCount('shrine')>0||buildingCount('temple')>0,effects:{faithProd:.45,foodUse:.08,happiness:4},counter:'Keep food/housing ready or guide the crowd through priests and policies.',start:()=>{addResource('faith',25);game.popProgress=game.popProgress||{birth:0,migration:0,death:0};game.popProgress.migration+=1;}},refugeeWave:{name:'Refugee Wave',duration:70,desc:'Refugees arrive after distant wars, helping growth but pressuring shelter.',requires:()=>progressionAtLeast('hamlet'),effects:{foodUse:.12,happiness:-2},counter:'Counter with housing, farms, open migration planning, and extra builders.',start:()=>{const n=Math.max(2,Math.ceil(Math.sqrt(Math.max(1,game.population))));for(let i=0;i<n;i++)addAdultToJob(selectedHireJob(),'peasants');game.logs.unshift(eventStamp()+' Refugees arrived seeking shelter: '+n+' people.');}}});
const tabs=Array.from(document.querySelectorAll('.tab'));
let activeTab='Main',tabLockTimer=null;
let realmMapSelection={kind:'area',id:'reachfold'};
const renderScheduler=createRenderScheduler();
function buildingCount(k){return game.buildings[k]||0}
function spendableResource(k){return game.resources[k]||0}
function hasInfiniteStorage(r){return r==='gold'||r==='faith'||!!resourceDefs[r]}
function addResource(r,a){game.resources[r]=hasInfiniteStorage(r)?Math.max(0,spendableResource(r)+a):clamp(spendableResource(r)+a,0,game.storage[r])}
function eliteUnlocked(){return buildingCount('mansion')>0}
function selectedHireJob(){const job=game.recruitOptions?.job||'idle';return canHireJob(job)?job:'idle'}
function parentJobForChild(){const order=Object.entries(game.jobs).filter(([k,v])=>k!=='idle'&&v>0).sort((a,b)=>b[1]-a[1]);return order.length?order[0][0]:selectedHireJob()}
function queueChildJob(job){if(!game.childJobQueue)game.childJobQueue={};game.childJobQueue[job]=(game.childJobQueue[job]||0)+1}
function takeQueuedChildJob(){if(!game.childJobQueue)game.childJobQueue={};const preferred=Object.keys(game.childJobQueue).find(k=>(game.childJobQueue[k]||0)>0&&canHireJob(k))||'idle';if(game.childJobQueue[preferred]>0)game.childJobQueue[preferred]--;return preferred}
function canAfford(cost){return Object.entries(cost).every(([r,a])=>spendableResource(r)>=a)}
function payCost(cost){Object.entries(cost).forEach(([r,a])=>game.resources[r]=Math.max(0,spendableResource(r)-a))}
function formatWhole(v){return String(Math.floor(Math.max(0,Number(v)||0)))}
function formatCost(cost){return Object.entries(cost).map(([r,a])=>`${formatWhole(a)} ${r}`).join(', ')||'Free'}
function formatRate(v){v=Number(v)||0;return Math.abs(v)>0&&Math.abs(v)<.1?v.toFixed(2):v.toFixed(1)}
function missingCost(cost){const m={};Object.entries(cost).forEach(([r,a])=>{const v=Math.max(0,a-spendableResource(r));if(v)m[r]=Math.ceil(v)});return m}
function recruitCost(){return Math.max(1,1+Math.floor((game.jobs.farmer||0)*.09))}
function recruitClassCost(classType=game.recruitOptions.classType){const base=recruitCost(),cost={food:base};if(classType==='skilled'){cost.food=Math.ceil(base*1.5);cost.wood=5}if(classType==='elites'){cost.food=Math.ceil(base*2);cost.gold=5}return applyCostMultiplier(cost)}
function scaledCost(cost,n){const out={};Object.entries(cost).forEach(([r,a])=>out[r]=a*n);return out}
function selectedRecruitCount(){if(game.recruitOptions.amount==='max')return Math.max(1,Math.floor(game.resources.food/Math.max(1,recruitClassCost().food)));if(game.recruitOptions.amount==='custom')return Math.max(1,Math.floor(Number(game.recruitOptions.customAmount)||1));return Math.max(1,Number(game.recruitOptions.amount)||1)}
function canHireJob(job){if(job==='idle')return true;if(['farmer','woodcutter','miner','builder'].includes(job))return true;if(job==='priest')return buildingCount('shrine')>0;if(job==='grunt')return buildingCount('barracks')<=0&&earlyRaidConditionMet();if(['guard','soldier','archer','scout','medic','sapper'].includes(job))return buildingCount('barracks')>0;return false}
function recruitAmountValue(){const a=game.recruitOptions.amount;if(a==='max')return 1000;if(a==='custom')return Math.max(0,Math.floor(Number(game.recruitOptions.customAmount)||0));return Number(a)||1}
function detectDevice(){const w=window.innerWidth||document.documentElement.clientWidth||1024,touch=('ontouchstart'in window)||(navigator.maxTouchPoints||0)>0;const type=w<=700||touch&&w<=820?'mobile':w<=1100||touch?'tablet':'desktop';game.device={type,width:w,touch};document.body.classList.toggle('device-mobile',type==='mobile');document.body.classList.toggle('device-tablet',type==='tablet');document.body.classList.toggle('device-desktop',type==='desktop');document.body.dataset.device=type;return type}
function syncPopulationAccounting(){ensureWorkerRecords(game);applyWorkerRecordsToGame(game)}
function baseProgressionStage(){let stage=PROGRESSION_STAGES[0];for(const s of PROGRESSION_STAGES){if(game.population>=s.min)stage=s}return stage}
function isFortifiedStage(){const base=baseProgressionStage();return ['smallTown','mediumTown','bigTown'].includes(base.key)&&buildingCount('barracks')>0&&(buildingCount('wall')>0||buildingCount('watchtower')>0||buildingCount('fortress')>0)}
function getProgressionStage(){return isFortifiedStage()?FORTIFIED_STAGE:baseProgressionStage()}
function progressionRank(key){const all=['thorp','hamlet','village','mediumVillage','bigVillage','smallTown','mediumTown','bigTown','fortifiedTown','smallCity','mediumCity','bigCity','smallKingdom','mediumKingdom','largeKingdom'];const i=all.indexOf(key);return i<0?0:i}
function progressionAtLeast(key){return progressionRank(getProgressionStage().key)>=progressionRank(key)||progressionRank(baseProgressionStage().key)>=progressionRank(key)}
function isRealmMapUnlocked(){return progressionAtLeast('village')||game.devUnlockTabs===true}
function ensureRealmMapState(){game.realmMap=hydrateRealmMapState(game.realmMap,{stageKey:getProgressionStage().key});return game.realmMap}
function realmMapRow(label,value,kind=''){return'<div class="storage-row"><span>'+escapeHtml(label)+'</span><span class="'+kind+'">'+escapeHtml(value)+'</span></div>'}
function realmMapList(title,items){return items&&items.length?'<div class="box-sub always-info"><b>'+escapeHtml(title)+':</b> '+items.map(escapeHtml).join(', ')+'</div>':''}
function realmMapPlannedActions(actions=['Scout','Send Envoy','Trade','Patrol','Build Road']){return'<div class="controls realm-map-panel-actions">'+actions.map(label=>'<button class="mini-btn" type="button" disabled>'+escapeHtml(label)+' - planned</button>').join('')+'</div>'}
function realmMapRevealText(reveal){return{revealed:'Revealed details',known:'Known terrain, incomplete local detail',rumored:'Rumored outline only',hidden:'Hidden'}[reveal]||'Unknown'}
function openRealmMapTab(){setActiveTab('RealmMap');switchTab('RealmMap')}
function realmMapAreaInspector(area){
  const routes=getRealmMapAreaRoutes(area.id),powers=getRealmMapAreaLocalPowers(area.id),pois=getRealmMapAreaPois(area.id,game.realmMap),control=getRealmMapControlLabel(area.control);
  const routeNames=routes.map(r=>r.name),powerNames=powers.map(p=>p.name),poiNames=pois.filter(p=>!p.hidden||p.reveal==='revealed').map(p=>p.name);
  let html=realmMapRow('Province',area.provinceName)+realmMapRow('Terrain',area.terrain)+realmMapRow('Known Status',realmMapRevealText(area.reveal),area.reveal==='rumored'?'gold':area.reveal==='revealed'?'good':'')+realmMapRow('Control',control)+realmMapRow('Roads / Routes',routeNames.length?routeNames.join(', '):'None known')+realmMapRow('Local Powers',String(powers.length))+realmMapRow('Known POIs',String(poiNames.length));
  html+='<div class="rule"></div>'+realmMapList('Threat notes',area.threatNotes)+realmMapList('Opportunity notes',area.opportunityNotes);
  html+='<div class="rule"></div>'+realmMapRow('Claims Hook',(area.futureHooks?.claims||[]).join(', ')||'None')+realmMapRow('Culture Hook',area.futureHooks?.culture||'Unassigned')+realmMapRow('Faith Hook',area.futureHooks?.faith||'Unassigned')+realmMapRow('Unrest Hook',String(area.futureHooks?.unrest??0))+realmMapRow('Prosperity Hook',String(area.futureHooks?.prosperity??0))+realmMapRow('Devastation Hook',String(area.futureHooks?.devastation??0))+realmMapRow('Occupation Hook',area.futureHooks?.occupation||'None');
  if(area.reveal==='rumored')html+='<div class="box-sub always-info">Rumored areas intentionally withhold details until future scouting, travel, or contact systems reveal more.</div>';
  html+='<div class="rule"></div>'+realmMapPlannedActions(['Scout','Send Envoy','Patrol','Build Road','Negotiate']);
  return html;
}
function realmMapPowerInspector(power){
  const area=getRealmMapArea(game.realmMap,power.areaId),traits=(power.traits||[]).join(', '),hooks=(power.futureHooks||[]).join(', ');
  let html=realmMapRow('Type',power.type)+realmMapRow('Area',area?.name||power.areaId)+realmMapRow('Stance',power.stance,power.stance==='hostile'?'bad':power.stance==='open'?'good':'gold')+realmMapRow('Traits',traits||'None recorded')+realmMapRow('Relationship',power.influence?'Reach '+(power.influence.reach??0)+' / local '+(power.influence.local??0):'Unmeasured')+realmMapRow('Agenda',power.agenda||'Unknown')+realmMapRow('Depth',power.depth||'shallow')+realmMapRow('Future Hooks',hooks||'leaders, houses, grievances, diplomacy');
  html+='<div class="rule"></div>'+realmMapPlannedActions(power.threat?['Scout','Patrol','Threaten','Negotiate','Demand Tribute']:['Send Envoy','Trade','Aid','Negotiate','Demand Tribute']);
  return html;
}
function realmMapPoiInspector(poi){
  const area=getRealmMapArea(game.realmMap,poi.areaId),obscured=poi.hidden&&poi.reveal!=='revealed';
  if(obscured){
    return realmMapRow('Area',area?.name||poi.areaId)+realmMapRow('Known Status','Rumored hidden site','gold')+'<div class="box-sub always-info">Scouting, travel, or contact can reveal whether this rumor is a threat, opportunity, or false report later.</div><div class="rule"></div>'+realmMapPlannedActions(['Scout','Patrol']);
  }
  let html=realmMapRow('Type',poi.type)+realmMapRow('Area',area?.name||poi.areaId)+realmMapRow('Status',poi.status)+realmMapRow('Reward / Value',poi.reward)+realmMapRow('Risk',poi.risk)+realmMapRow('Strategic Value',poi.strategicValue)+realmMapRow('Future Ownership',poi.futureOwnable?'Future-ownable / controllable':'Inspectable only for now')+realmMapRow('Future Hooks',(poi.futureHooks||[]).join(', ')||'None');
  html+='<div class="rule"></div>'+realmMapPlannedActions(['Scout','Aid','Patrol','Restore','Grant']);
  return html;
}
function realmMapRouteInspector(route){
  const from=getRealmMapArea(game.realmMap,route.from),to=getRealmMapArea(game.realmMap,route.to),risk=route.safety>=66?'good':route.safety>=45?'gold':'bad';
  let html=realmMapRow('Type',route.type)+realmMapRow('Connects',(from?.name||route.from)+' to '+(to?.name||route.to))+realmMapRow('Status',route.status)+realmMapRow('Safety',String(route.safety)+'%',risk)+realmMapRow('Trade Hook','Future route value, safety, disruption, and patrol target')+realmMapRow('Warfront Hook','Future supply and movement pressure, not tactical unit movement');
  html+='<div class="rule"></div>'+realmMapPlannedActions(['Scout','Patrol','Build Road','Trade']);
  return html;
}
function showRealmMapObject(kind,id){
  ensureRealmMapState();
  realmMapSelection={kind,id};
  if(activeTab==='RealmMap')renderRealmMapTab();
  if(kind==='area'){const area=getRealmMapArea(game.realmMap,id);if(area)return openInspector(area.name,realmMapAreaInspector(area),'Realm Map')}
  if(kind==='power'){const power=getRealmMapLocalPower(id);if(power)return openInspector(power.name,realmMapPowerInspector(power),'Local Power')}
  if(kind==='poi'){const poi=getRealmMapPoi(game.realmMap,id);if(poi)return openInspector(poi.hidden&&poi.reveal!=='revealed'?'Rumored Site':poi.name,realmMapPoiInspector(poi),'Point of Interest')}
  if(kind==='route'){const route=getRealmMapRoute(id);if(route)return openInspector(route.name,realmMapRouteInspector(route),'Route')}
}
function bindRealmMapInteractions(root=document){
  root.querySelectorAll('[data-realm-kind][data-realm-id]').forEach(el=>{
    if(el.dataset.realmBound)return;
    el.dataset.realmBound='1';
    el.addEventListener('click',e=>{e.stopPropagation();showRealmMapObject(el.dataset.realmKind,el.dataset.realmId)});
    el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showRealmMapObject(el.dataset.realmKind,el.dataset.realmId)}});
  });
  root.querySelectorAll('[data-realm-mode]').forEach(btn=>{
    btn.onclick=e=>{
      e.stopPropagation();
      const mode=REALM_MAP_MODES.find(m=>m.id===btn.dataset.realmMode);
      if(!mode)return;
      ensureRealmMapState().mapMode=mode.id;
      renderRealmMapTab();
      saveGame(false);
    };
  });
}
function renderRealmMapTab(){
  activeTab='RealmMap';
  ensureRealmMapState();
  $('mainArea').classList.remove('population-mode','buildings-mode','masonry-mode','main-one-screen','dashboard-main');
  $('mainArea').classList.add('realm-map-mode');
  const stage=getProgressionStage(),counts=getRealmMapCounts(game.realmMap),snapshot=exportRealmMapSnapshot(game.realmMap);
  $('mainArea').innerHTML=renderRealmMapHtml({state:game.realmMap,stageKey:stage.key,season:currentSeason(),selection:realmMapSelection})+
    '<div class="panel realm-map-hooks-panel"><h3><span class="panel-title">Framework Hooks</span></h3><div class="content">'+
    realmMapRow('Save Schema','Realm Map v'+snapshot.version)+
    realmMapRow('Reveal State',counts.revealed+' revealed / '+counts.known+' known / '+counts.rumored+' rumored')+
    realmMapRow('Future Modes',REALM_MAP_FUTURE_MODES.join(', '))+
    '<div class="box-sub always-info">This slice stores map IDs, reveal, control, sovereignty layers, routes, powers, POIs, and future event targets. Existing simulation systems remain authoritative.</div>'+
    '</div></div>';
  bindRealmMapInteractions($('mainArea'));
  applyGameUiPass($('mainArea')||document);
}
function getStageBalance(){return getProgressionStage()}
function getSettlementAge(){return getProgressionStage().label}
function settlementTitle(){const stage=getProgressionStage();return stage?.label||'Thorp'}
function updateBrandTitle(){const name=(game.nationName||'Reach').trim()||'Reach',stage=getProgressionStage(),era=settlementTitle(),title='The '+era+' of '+name;if($('nationTitle')){$('nationTitle').textContent=title;let badge=$('eraBadge');if(!badge){$('nationTitle').insertAdjacentHTML('afterend','<div class="era-badge" id="eraBadge"></div>');badge=$('eraBadge')}badge.textContent=stage.label+' · '+stage.focus}const icon=document.querySelector('.brand-icon');if(icon)icon.textContent=era.charAt(0).toUpperCase();document.title=title}
function promptNationName(){let raw;try{raw=prompt('Name your nation:',game.nationName||'Reach')}catch(err){raw=game.nationName||'Reach'}const name=(raw||'Reach').trim().slice(0,32)||'Reach';game.nationName=name;game.logs.unshift(eventStamp()+' '+settlementTitle()+' of '+name+' is founded.');updateBrandTitle();saveGame(false)}
function getLandStats(){const used=Object.entries(game.buildings).reduce((a,[k,n])=>a+((buildingLand[k]??1)*(n||0)),0),cap=(game.land?.base||100)+(game.land?.bonus||0)+(game.land?.conquered||0),over=Math.max(0,used-cap);return{used,cap,over,pressure:cap>0?over/cap:0}}
function getLandPressure(){return getLandStats().over}
function getSocietyMetrics(){const health=clamp(80-(game.injuries||0)*2-getHousingPressure()*1.5-getLandPressure()*2+(game.jobs.medic||0)*3+buildingCount('well')*4+buildingCount('herbalist')*7+buildingCount('clinic')*8+buildingCount('sewer')*14,0,100),education=clamp((buildingCount('workshop')*8+buildingCount('school')*12+buildingCount('university')*24+buildingCount('censusBureau')*10+buildingCount('temple')*6+(upgrades.scribeSchools?.purchased?25:0)+(game.classes.skilled||0)*1.5),0,100),obedience=clamp(35+getEffectiveFear()*.55+(game.resources.faith>40?8:0)+buildingCount('chapel')*2+buildingCount('courthouse')*4+buildingCount('jail')*5+buildingCount('censusBureau')*4+buildingCount('senate')*6-game.disorder*.25,0,100),loyalty=clamp(45+getEffectiveHappiness()*.45+health*.2+buildingCount('familyPlot')+buildingCount('cottage')*1.5+buildingCount('bakery')*2+buildingCount('commons')*4+buildingCount('meetingHall')*3+buildingCount('theater')*7+buildingCount('embassy')*4+buildingCount('senate')*5+buildingCount('imperialPalace')*8-getEffectiveFear()*.18-game.disorder*.3,0,100);game.society={loyalty,obedience,education,health};return game.society}
function currentSeason(){if(game.month>=3&&game.month<=5)return 'Spring';if(game.month>=6&&game.month<=8)return 'Summer';if(game.month>=9&&game.month<=11)return 'Autumn';return 'Winter'}
function seasonModifiers(){const s=currentSeason();if(s==='Spring')return{production:.08,foodUse:0,label:'Spring growth',desc:'+8% food production, normal food use'};if(s==='Summer')return{production:.2,foodUse:.1,label:'Summer abundance',desc:'+20% food production, +10% food use'};if(s==='Autumn')return{production:.05,foodUse:0,label:'Autumn harvest',desc:'+5% food production, normal food use'};return{production:-.15,foodUse:.2,label:'Winter hardship',desc:'-15% food production, +20% food use'}}
function getClassEffects(){return{skilledBonus:Math.min(.35,game.classes.skilled*.03),eliteHappiness:Math.min(18,game.classes.elites*2),eliteFoodUse:game.classes.elites*.08}}
function getDeity(){return game.deity?deityDefs[game.deity]:null}
function getDeityUpgradeEffects(){const out={foodProd:0,military:0,fear:0,happiness:0,birth:0,faithProd:0,crime:0,disorder:0,spoilageReduction:0};if(!game.deity)return out;Object.entries(game.deityUpgrades[game.deity]||{}).forEach(([key,owned])=>{if(!owned)return;const fx=deityUpgradeDefs[game.deity]?.[key]?.effects||{};Object.entries(fx).forEach(([k,v])=>out[k]=(out[k]||0)+v)});return out}
function getPolicyEffects(){const sm=seasonModifiers(),fx={foodProd:1+sm.production,woodProd:1,stoneProd:1,buildProd:1,foodUse:1+sm.foodUse,birth:1,happiness:0,fear:0,faithProd:1,goldProd:1};fx.foodProd+=buildingCount('farm')*.08+buildingCount('mill')*.16+buildingCount('fishery')*.08+buildingCount('foodDistrict')*.12;fx.woodProd+=buildingCount('lumberyard')*.04+buildingCount('carpenter')*.04+buildingCount('charcoalPit')*.03;fx.stoneProd+=buildingCount('quarry')*.04+buildingCount('foundry')*.06;fx.buildProd+=buildingCount('workshop')*.08+buildingCount('footpath')*.02+buildingCount('carpenter')*.06+buildingCount('blacksmith')*.06+buildingCount('roads')*.02+buildingCount('townHall')*.05+buildingCount('guildHall')*.08+buildingCount('grandRoadNetwork')*.08;fx.foodUse+=buildingCount('familyPlot')*.02;fx.happiness+=buildingCount('familyPlot')+buildingCount('tavern')*2+buildingCount('bakery')*1.5+buildingCount('commons')*4+buildingCount('meetingHall')*2+buildingCount('townHall')*2+buildingCount('guildHall')*3+buildingCount('theater')*8+buildingCount('senate')*5+buildingCount('imperialPalace')*12+buildingCount('shrine')+buildingCount('chapel')*1.5+buildingCount('temple')*3+buildingCount('fortress')*8+getClassEffects().eliteHappiness;if(buildingCount('taxOffice')>0)fx.happiness-=buildingCount('taxOffice')*.5;if(game.policies.focus==='agrarian')fx.foodProd+=.2;if(game.policies.focus==='industrial'){fx.woodProd+=.15;fx.stoneProd+=.15;fx.foodProd-=.1;fx.happiness-=5}if(game.policies.focus==='spiritual'){fx.happiness+=5;fx.foodProd-=.05;fx.faithProd+=.1}if(game.policies.labor==='hard'){fx.foodProd+=.1;fx.woodProd+=.1;fx.stoneProd+=.1;fx.buildProd+=.1;fx.happiness-=8;fx.fear+=6}if(game.policies.labor==='relaxed'){fx.foodProd-=.1;fx.woodProd-=.1;fx.stoneProd-=.1;fx.buildProd-=.1;fx.happiness+=8}if(game.policies.growth==='encourage'){fx.birth+=.2;fx.foodUse+=.1;fx.happiness+=2}if(game.policies.growth==='restrict'){fx.birth-=.2;fx.foodUse-=.05;fx.happiness-=3}if(game.policies.migration==='open'){fx.happiness+=3;fx.fear-=2}if(game.policies.migration==='closed'){fx.happiness-=4;fx.fear+=5}const religionPolicy=game.policies.religion!=='neutral'?game.policies.religion:game.religiousLaw;if(religionPolicy==='mandatory'){fx.faithProd+=.35;fx.fear+=7;fx.happiness-=8}if(religionPolicy==='freedom'){fx.faithProd-=.25;fx.happiness+=8;fx.fear-=3}if(religionPolicy==='state'){fx.faithProd+=.18;fx.fear+=4}if(game.laws.curfew){fx.fear+=6;fx.happiness-=5;fx.birth-=.04}if(game.laws.policing){fx.fear+=4;fx.happiness-=2;fx.goldProd-=.03}if(game.laws.taxRelief){fx.happiness+=7;fx.birth+=.04;fx.goldProd-=.12;fx.buildProd-=.03}if(game.laws.publicWorks){fx.buildProd+=.2;fx.happiness+=2;fx.goldProd-=.08;fx.foodUse+=.02}if(game.edicts.rationing>0){fx.foodUse-=.15;fx.happiness-=10}if(game.edicts.festival>0)fx.happiness+=game.deityUpgrades.joy?.sacredFestivals?18:12;if(game.edicts.forcedLabor>0){fx.foodProd+=.15;fx.woodProd+=.15;fx.stoneProd+=.15;fx.buildProd+=.15;fx.fear+=15;fx.happiness-=12}const deity=getDeity(),dfx=getDeityUpgradeEffects();if(deity){fx.foodProd+=deity.foodProd||0;fx.happiness+=deity.happiness||0;fx.fear+=deity.fear||0;fx.birth+=deity.birth||0}fx.foodProd+=dfx.foodProd||0;fx.happiness+=dfx.happiness||0;fx.fear+=dfx.fear||0;fx.birth+=dfx.birth||0;fx.faithProd+=dfx.faithProd||0;if(game.divineBuffs.blessCrops>0)fx.foodProd+=.5;if(game.rituals.harvestRitual>0)fx.foodProd+=.3;if(game.rituals.warChant>0)fx.fear+=8;if(game.rituals.purification>0)fx.fear-=2;if(religionPolicy==='state'&&deity){fx.foodProd+=(deity.foodProd||0)*.35;fx.birth+=(deity.birth||0)*.35}return fx}
const getPolicyEffectsCore=getPolicyEffects;
getPolicyEffects=function(){const fx=getPolicyEffectsCore();if(game.policies.birthPolicy==='encourage'){fx.birth+=.25;fx.foodUse+=.08;fx.happiness+=1}if(game.policies.birthPolicy==='families'){fx.birth+=.12;fx.foodUse+=.04;fx.happiness+=4}if(game.policies.birthPolicy==='restrict'){fx.birth-=.35;fx.foodUse-=.04;fx.happiness-=2}return fx};
function activeDisasterEntries(){game.disasters=game.disasters||{active:{},cooldown:75,history:[]};return Object.entries(game.disasters.active||{}).filter(([k,t])=>t>0&&disasterDefs[k])}
function hasDisaster(k){return !!(game.disasters?.active?.[k]>0)}
function disasterCounterScore(k){
  const s=game.society||{health:75,loyalty:70},food=Math.min(.18,(game.resources.food||0)/Math.max(1,game.population*18)),routes=Object.values(game.trade?.routes||{}).filter(Boolean).length;
  const basic={
    famine:buildingCount('granary')*.08+buildingCount('farm')*.04+(game.modifiers.grainReserves||0)+(game.edicts.rationing>0 ? .12 : 0)+(game.divineBuffs.blessCrops>0 ? .18 : 0)+(game.rituals.harvestRitual>0 ? .12 : 0)+food,
    fire:buildingCount('well')*.12+buildingCount('storehouse')*.05+(game.modifiers.fireBrigade||0)+game.jobs.builder*.015+(game.laws.publicWorks ? .08 : 0),
    plague:buildingCount('herbalist')*.08+buildingCount('clinic')*.12+buildingCount('sewer')*.16+(game.modifiers.quarantineWards||0)+game.jobs.medic*.025+s.health*.002,
    embargo:buildingCount('merchantGuild')*.1+buildingCount('customsHouse')*.07+routes*.03+(game.trade?.tariff==='low' ? .08 : 0)+(game.resources.gold>100 ? .08 : 0),
    religiousUnrest:game.jobs.priest*.025+buildingCount('temple')*.08+buildingCount('commons')*.05+(game.rituals.purification>0 ? .15 : 0)+(game.edicts.festival>0 ? .08 : 0)+getEffectiveHappiness()*.001,
    drought:buildingCount('well')*.12+buildingCount('fishery')*.08+(game.modifiers.grainReserves||0)*.5+(upgrades.irrigationDitches?.purchased ? .1 : 0)+(upgrades.irrigationChannels?.purchased ? .12 : 0)+food,
    locusts:buildingCount('fishery')*.08+buildingCount('huntingLodge')*.06+buildingCount('granary')*.05+buildingCount('bakery')*.04+(game.divineBuffs.blessCrops>0 ? .15 : 0),
    flood:buildingCount('roads')*.07+buildingCount('sewer')*.18+(game.modifiers.floodworks||0)+game.jobs.builder*.012+buildingCount('storehouse')*.04+s.health*.001,
    dragonAttack:game.jobs.archer*.025+game.jobs.soldier*.018+buildingCount('watchtower')*.08+buildingCount('fortress')*.2+buildingCount('arsenal')*.16+(game.modifiers.dragonWatch||0)+(game.divineBuffs.divineProtection>0 ? .18 : 0)+(game.resources.gold>200 ? .08 : 0),
    successionCrisis:buildingCount('senate')*.12+buildingCount('embassy')*.12+buildingCount('censusBureau')*.1+(game.resources.authority||0)*.001+s.loyalty*.002+(game.policies.religion==='state' ? .05 : 0)
  };
  return clamp(basic[k]||0,0,.72);
}
function disasterCounterText(k){const def=disasterDefs[k];return def?.counter||'Build reserves and use policies that directly offset this disaster.'}
function getDisasterEffects(){const fx={foodProd:0,woodProd:0,stoneProd:0,buildProd:0,foodUse:0,goldProd:0,faithProd:0,mortality:0,happiness:0,fear:0,crime:0,disorder:0};Object.entries(game.disasters?.active||{}).forEach(([k,t])=>{if(t<=0||!disasterDefs[k])return;const factor=1-disasterCounterScore(k);Object.entries(disasterDefs[k].effects||{}).forEach(([n,v])=>fx[n]=(fx[n]||0)+v*factor)});return fx}
const getPolicyEffectsBeforeDisasters=getPolicyEffects;
getPolicyEffects=function(){const fx=getPolicyEffectsBeforeDisasters(),d=getDisasterEffects();fx.foodProd+=d.foodProd||0;fx.woodProd+=d.woodProd||0;fx.stoneProd+=d.stoneProd||0;fx.buildProd+=d.buildProd||0;fx.foodUse+=d.foodUse||0;fx.happiness+=d.happiness||0;fx.fear+=d.fear||0;fx.faithProd+=d.faithProd||0;fx.goldProd+=d.goldProd||0;return fx};
function startDisaster(key){const def=disasterDefs[key];if(!def||game.disasters?.active?.[key]>0)return;game.disasters=game.disasters||{active:{},cooldown:75,history:[]};game.disasters.active[key]=def.duration;game.disasters.cooldown=120+Math.floor(Math.random()*90);game.disasters.history.unshift({key,year:game.year,month:game.month,day:game.day});game.disasters.history=game.disasters.history.slice(0,12);if(def.start)def.start();game.logs.unshift(eventStamp()+' Disaster: '+def.name+' begins. '+def.desc)}
function eligibleDisasters(){return Object.entries(disasterDefs).filter(([k,d])=>!(game.disasters?.active?.[k]>0)&&(!d.requires||d.requires())).map(([k])=>k)}
function processDisasters(){game.disasters=game.disasters||{active:{},cooldown:75,history:[]};Object.keys(game.disasters.active).forEach(k=>{if(game.disasters.active[k]>0){game.disasters.active[k]-=1+Math.floor(disasterCounterScore(k)*2);if(game.disasters.active[k]<=0){game.disasters.active[k]=0;game.logs.unshift(eventStamp()+' Disaster ended: '+disasterDefs[k].name+'.')}}});if(Object.values(game.disasters.active).some(v=>v>0))return;game.disasters.cooldown=Math.max(0,(game.disasters.cooldown||90)-1);if(game.disasters.cooldown>0)return;const eligible=eligibleDisasters();if(!eligible.length){game.disasters.cooldown=90;return}let chance=.018+Math.min(.04,game.population/1000000);if(game.resources.food<game.population*1.5)chance+=.015;if(game.disorder>35)chance+=.012;if(game.resources.gold>250)chance+=.006;if(Math.random()<chance)startDisaster(eligible[Math.floor(Math.random()*eligible.length)]);else game.disasters.cooldown=20+Math.floor(Math.random()*25)}
function disasterForecastEntries(){if(!progressionAtLeast('village')&&!game.hasMarket&&!buildingCount('barracks'))return[];return eligibleDisasters().map(k=>{let risk=8;if(k==='famine')risk+=game.resources.food<game.population*2?35:game.resources.food<game.population*5?15:0;if(k==='fire')risk+=Math.min(28,(buildingCount('hut')+buildingCount('house')+buildingCount('workshop'))*3);if(k==='plague')risk+=game.population>=500?22:game.injuries>0?12:0;if(k==='embargo')risk+=game.hasMarket?18:0;if(k==='religiousUnrest')risk+=buildingCount('temple')>0?18:buildingCount('shrine')>0?10:0;if(k==='drought')risk+=buildingCount('farm')*5;if(k==='locusts')risk+=buildingCount('farm')*7;if(k==='flood')risk+=buildingCount('roads')>0?16:8;if(k==='dragonAttack')risk+=(progressionAtLeast('fortifiedTown')?22:0)+(game.resources.gold>250?16:0);if(k==='successionCrisis')risk+=progressionAtLeast('smallKingdom')?30:0;risk-=Math.round(disasterCounterScore(k)*55);return{k,risk:clamp(risk,1,95)}}).sort((a,b)=>b.risk-a.risk).slice(0,3)}
function renderDisasterForecast(){const rows=disasterForecastEntries();if(!rows.length)return'';return'<div class="rule"></div><div class="effect-row guidance-row"><span>Disaster Forecast</span><span>'+Math.ceil(game.disasters?.cooldown||0)+'s check</span></div>'+rows.map(x=>'<div class="effect-row" title="'+disasterCounterText(x.k).replace(/"/g,'&quot;')+'"><span>'+disasterDefs[x.k].name+'</span><span class="'+(x.risk>50?'bad':x.risk>25?'gold':'muted')+'">'+x.risk+'% risk · '+Math.round(disasterCounterScore(x.k)*100)+'% counter</span></div>').join('')}
function canDisasterChoice(key,id){if(id==='openGranaries')return game.resources.food>=25;if(id==='burnFields')return canAfford({food:20,wood:15});if(id==='bucketLine')return game.resources.wood>=20&&game.jobs.builder>=1;if(id==='quarantine')return canAfford({food:15,faith:10});if(id==='sandbags')return canAfford({stone:25,wood:15});if(id==='blackMarket')return game.resources.gold>=35;if(id==='publicSermon')return game.resources.faith>=25;if(id==='dragonTribute')return game.resources.gold>=120;if(id==='dragonHunt')return(game.jobs.soldier||0)+(game.jobs.archer||0)>0;if(id==='emergencyCouncil')return game.resources.authority>=20||game.resources.influence>=40||game.resources.gold>=80;return true}
function disasterChoiceHtml(k){const active=game.disasters?.active?.[k]>0;if(!active)return'';const choices={famine:[['openGranaries','Open Granaries']],drought:[['openGranaries','Open Granaries']],locusts:[['burnFields','Burn Infested Fields']],fire:[['bucketLine','Form Bucket Line']],plague:[['quarantine','Quarantine District']],flood:[['sandbags','Raise Sandbags']],embargo:[['blackMarket','Use Black Market']],religiousUnrest:[['publicSermon','Hold Public Sermon']],dragonAttack:[['dragonTribute','Pay Tribute'],['dragonHunt','Organize Dragon Hunt']],successionCrisis:[['emergencyCouncil','Emergency Council']]};const list=choices[k]||[];if(!list.length)return'';return'<div class="controls disaster-actions">'+list.map(([id,label])=>'<button class="mini-btn" data-disaster-choice="'+id+'" data-disaster-key="'+k+'" '+(canDisasterChoice(k,id)?'':'disabled')+' title="'+disasterChoiceTip(id)+'">'+label+'</button>').join('')+'</div>'}
function disasterChoiceTip(id){const tips={openGranaries:'Spend 25 stored food to cut famine or drought time and soften food pressure.',burnFields:'Spend 20 food and 15 wood to shorten a locust swarm.',bucketLine:'Use builders and 20 wood to reduce fire time and damage.',quarantine:'Spend 15 food and 10 faith to cut plague time and add injuries instead of deaths.',sandbags:'Spend 25 stone and 15 wood to reduce flood time.',blackMarket:'Spend 35 gold to reduce embargo time and restore trade standing.',publicSermon:'Use 25 faith to calm religious unrest.',dragonTribute:'Spend 120 gold to sharply reduce dragon time and fear.',dragonHunt:'Use soldiers and archers to reduce dragon time, with injury risk.',emergencyCouncil:'Spend authority, influence, or gold to shorten a succession crisis.'};return tips[id]||'Respond to this disaster.'}
function chooseDisasterResponse(key,choice){if(!(game.disasters?.active?.[key]>0))return;const shorten=n=>game.disasters.active[key]=Math.max(0,game.disasters.active[key]-n);if(choice==='openGranaries'){if(game.resources.food<25)return;game.resources.food-=25;shorten(25);game.logs.unshift(eventStamp()+' Opened emergency granaries to blunt '+disasterDefs[key].name+'.')}else if(choice==='burnFields'){if(!canAfford({food:20,wood:15}))return;payCost({food:20,wood:15});shorten(22);game.logs.unshift(eventStamp()+' Burned infested fields to contain the locust swarm.')}else if(choice==='bucketLine'){if(game.resources.wood<20||game.jobs.builder<1)return;game.resources.wood-=20;shorten(24+game.jobs.builder*2);game.logs.unshift(eventStamp()+' Builders formed a bucket line against the fire.')}else if(choice==='quarantine'){if(!canAfford({food:15,faith:10}))return;payCost({food:15,faith:10});addInjuries(Math.max(1,Math.ceil(game.population*.01)),35);shorten(28);game.logs.unshift(eventStamp()+' Quarantine slowed the plague, but some people are isolated and injured.')}else if(choice==='sandbags'){if(!canAfford({stone:25,wood:15}))return;payCost({stone:25,wood:15});shorten(26);game.logs.unshift(eventStamp()+' Sandbags and temporary channels reduced the flood.')}else if(choice==='blackMarket'){if(game.resources.gold<35)return;game.resources.gold-=35;game.trade.standing=clamp((game.trade.standing||50)+5,0,100);shorten(22);game.logs.unshift(eventStamp()+' Black market routes kept trade moving during the embargo.')}else if(choice==='publicSermon'){if(game.resources.faith<25)return;game.resources.faith-=25;game.disorder=clamp(game.disorder-10,0,100);shorten(24);game.logs.unshift(eventStamp()+' Public sermons calmed religious unrest.')}else if(choice==='dragonTribute'){if(game.resources.gold<120)return;game.resources.gold-=120;game.fear=clamp(game.fear-8,0,100);shorten(42);game.logs.unshift(eventStamp()+' A heavy tribute bought time against the dragon.')}else if(choice==='dragonHunt'){const fighters=(game.jobs.soldier||0)+(game.jobs.archer||0);if(fighters<1)return;addInjuries(Math.ceil(Math.max(1,fighters*.08)),45);shorten(18+fighters);game.logs.unshift(eventStamp()+' Hunters and archers struck back at the dragon.')}else if(choice==='emergencyCouncil'){const paid=game.resources.authority>=20?'authority':game.resources.influence>=40?'influence':game.resources.gold>=80?'gold':null;if(!paid)return;game.resources[paid]-=paid==='authority'?20:paid==='influence'?40:80;game.disorder=clamp(game.disorder-8,0,100);shorten(30);game.logs.unshift(eventStamp()+' Emergency council stabilized the succession crisis.')}refreshAll()}
const canDisasterChoiceBase=canDisasterChoice;
canDisasterChoice=function(key,id){if(id==='buyImports')return game.resources.gold>=30;if(id==='firebreak')return canAfford({wood:25,stone:10});if(id==='callHealers')return game.resources.gold>=20||game.resources.faith>=20;if(id==='selfSufficiencyDrive')return canAfford({tools:5,wood:20});if(id==='religiousCompromise')return game.resources.faith>=15||game.resources.influence>=15;if(id==='evacuateStores')return game.resources.food>=20||game.resources.wood>=20||game.resources.stone>=20;return canDisasterChoiceBase(key,id)};
const disasterChoiceTipBase=disasterChoiceTip;
disasterChoiceTip=function(id){const tips={buyImports:'Spend 30 gold on emergency imports to shorten famine or drought without using local food.',firebreak:'Spend 25 wood and 10 stone to create firebreaks and reduce future fire damage.',callHealers:'Spend gold or faith to bring healers and sharply reduce plague pressure.',selfSufficiencyDrive:'Spend 5 tools and 20 wood to keep production moving during an embargo.',religiousCompromise:'Spend faith or influence to calm unrest without forcing obedience.',evacuateStores:'Move stored goods away from the dragon, reducing losses but costing supplies.'};return tips[id]||disasterChoiceTipBase(id)};
const disasterChoiceHtmlBase=disasterChoiceHtml;
disasterChoiceHtml=function(k){let html=disasterChoiceHtmlBase(k);if(!(game.disasters?.active?.[k]>0))return html;const extra={famine:[['buyImports','Buy Imports']],drought:[['buyImports','Buy Imports']],fire:[['firebreak','Cut Firebreaks']],plague:[['callHealers','Call Healers']],embargo:[['selfSufficiencyDrive','Self-Sufficiency Drive']],religiousUnrest:[['religiousCompromise','Religious Compromise']],dragonAttack:[['evacuateStores','Evacuate Stores']]};const list=extra[k]||[];if(!list.length)return html;return html+'<div class="controls disaster-actions">'+list.map(([id,label])=>'<button class="mini-btn" data-disaster-choice="'+id+'" data-disaster-key="'+k+'" '+(canDisasterChoice(k,id)?'':'disabled')+' title="'+disasterChoiceTip(id)+'">'+label+'</button>').join('')+'</div>'};
const chooseDisasterResponseBase=chooseDisasterResponse;
chooseDisasterResponse=function(key,choice){if(!(game.disasters?.active?.[key]>0))return;const shorten=n=>game.disasters.active[key]=Math.max(0,game.disasters.active[key]-n);if(choice==='buyImports'){if(game.resources.gold<30)return;game.resources.gold-=30;addResource('food',Math.max(20,Math.ceil(game.population*.15)));shorten(24);game.logs.unshift(eventStamp()+' Emergency imports bought time against '+disasterDefs[key].name+'.');refreshAll();return}if(choice==='firebreak'){if(!canAfford({wood:25,stone:10}))return;payCost({wood:25,stone:10});game.modifiers.buildingDamageReduction=clamp((game.modifiers.buildingDamageReduction||0)+.04,0,.45);shorten(28);game.logs.unshift(eventStamp()+' Firebreaks contained the blaze and improved future fire response.');refreshAll();return}if(choice==='callHealers'){const paid=game.resources.faith>=20?'faith':game.resources.gold>=20?'gold':null;if(!paid)return;game.resources[paid]-=20;game.society.health=clamp((game.society.health||75)+4,0,100);shorten(32);game.logs.unshift(eventStamp()+' Healers reduced the worst of the plague.');refreshAll();return}if(choice==='selfSufficiencyDrive'){if(!canAfford({tools:5,wood:20}))return;payCost({tools:5,wood:20});game.trade.standing=clamp((game.trade.standing||50)+2,0,100);shorten(26);game.logs.unshift(eventStamp()+' Local workshops kept goods moving during the embargo.');refreshAll();return}if(choice==='religiousCompromise'){const paid=game.resources.faith>=15?'faith':game.resources.influence>=15?'influence':null;if(!paid)return;game.resources[paid]-=15;game.disorder=clamp(game.disorder-12,0,100);game.happiness=clamp(game.happiness+2,0,100);shorten(25);game.logs.unshift(eventStamp()+' Religious compromise cooled the unrest.');refreshAll();return}if(choice==='evacuateStores'){const res=['food','wood','stone'].find(r=>(game.resources[r]||0)>=20);if(!res)return;game.resources[res]-=20;shorten(30);game.fear=clamp(game.fear+2,0,100);game.logs.unshift(eventStamp()+' Stores were evacuated before the dragon could burn them.');refreshAll();return}chooseDisasterResponseBase(key,choice)}
function getWorkAgePolicyEffects(){const p=getWorkAgePolicy();if(p==='everyone')return{prod:.06,happiness:-6,fear:3,birth:0,foodUse:0};if(p==='noElders')return{prod:0,happiness:3,fear:0,birth:0,foodUse:.03};if(p==='noKids')return{prod:-.03,happiness:4,fear:0,birth:.05,foodUse:0};return{prod:0,happiness:0,fear:0,birth:0,foodUse:0}}
function starvationActive(){return game.population>0&&(game.resources.food||0)<=0}
function crisisMoralePenalty(){const meters=game.crisis?.meters||{},cooldowns=game.crisis?.cooldowns||{},meterPressure=Math.max(0,...Object.values(meters).map(v=>Number(v)||0))/100,cooldownPressure=Object.values(cooldowns).some(v=>v>0)?0.18:0,active=game.crisis?.active?0.28:0;return Math.round(clamp(meterPressure+cooldownPressure+active,0,1)*24)}
function crisisFearPenalty(){const meters=game.crisis?.meters||{},cooldowns=game.crisis?.cooldowns||{},meterPressure=Math.max(0,...Object.values(meters).map(v=>Number(v)||0))/100,cooldownPressure=Object.values(cooldowns).some(v=>v>0)?0.12:0,active=game.crisis?.active?0.22:0;return Math.round(clamp(meterPressure+cooldownPressure+active,0,1)*18)}
function getEffectiveHappiness(){return clamp(game.happiness+getPolicyEffects().happiness+getWorkAgePolicyEffects().happiness-crisisMoralePenalty(),0,100)}
function getEffectiveFear(){return clamp(game.fear+getPolicyEffects().fear+getWorkAgePolicyEffects().fear+crisisFearPenalty(),0,100)}
function getHousingPressure(){return (Math.max(0,game.population-game.housing)+getLandPressure()*1.5)*(1-clamp(game.modifiers.housingPressureReduction||0,0,.85))}
function getNeedMetrics(){if(game.population<=0)return{food:100,housing:100,land:100,morale:50,overall:83};const stage=getStageBalance(),land=getLandStats(),food=clamp(Math.round(game.resources.food/Math.max(1,game.population*(stage.key==='thorp'?8:5))*100),0,100),housing=clamp(Math.round(game.housing/Math.max(1,game.population)*100),0,100),landNeed=clamp(Math.round((land.cap/Math.max(1,land.used))*100),0,100),morale=Math.round((getEffectiveHappiness()+Math.max(0,100-getEffectiveFear()))/2),wf=stage.foodWeight,other=(housing+landNeed+morale)/3;return{food,housing,land:landNeed,morale,overall:Math.round(food*wf+other*(1-wf))}}
function getSocialStage(){if(!progressionAtLeast('mediumVillage'))return 'early';if(!progressionAtLeast('smallTown'))return 'mid';return 'late'}
function isSocialPressureActive(){return getSocialStage()!=='early'}
function getCrimeDisorderMetrics(){const stage=getSocialStage();if(stage==='early')return{stage,crimePressure:0,disorderPressure:0,securityNeed:0};let crime=22-getEffectiveFear()*.25+(game.jobs.idle/Math.max(1,game.population))*30+Math.max(0,45-getEffectiveHappiness())*.25,disorder=getEffectiveFear()*.45+Math.max(0,40-getEffectiveHappiness())*.8+getHousingPressure()*2;const priestDiscipline=game.doctrine.holyDiscipline?1.5:.75,civic=1-clamp(game.modifiers.civicOrderBonus||0,0,.55),disaster=getDisasterEffects();crime+=disaster.crime||0;disorder+=disaster.disorder||0;crime-=game.jobs.priest*priestDiscipline+game.patrols*.8;disorder-=game.jobs.priest*priestDiscipline+game.patrols*.25;const deity=getDeity(),dfx=getDeityUpgradeEffects();if(deity){crime+=deity.crime||0;disorder+=deity.disorder||0}crime+=dfx.crime||0;disorder+=dfx.disorder||0;if(game.laws.curfew){crime-=10;disorder+=5}if(game.laws.policing){crime-=14;disorder-=2}if(game.laws.taxRelief){crime-=2;disorder-=6}if(game.laws.publicWorks){disorder-=4;crime+=2}if(game.rituals.purification>0){crime-=8;disorder-=8}if(game.resources.faith>40)disorder-=4;if(stage==='mid'){const t=clamp((game.population-500)/1500,0,1);crime=crime*(.18+.32*t)+getHousingPressure()*.18;disorder=disorder*(.14+.28*t)+getHousingPressure()*.25}crime*=civic;disorder*=civic;return{stage,crimePressure:clamp(Math.round(crime),0,100),disorderPressure:clamp(Math.round(disorder),0,100),securityNeed:clamp(Math.round((crime+disorder)/2),0,100)}}
function getPopulationMetrics(){const c=getCrimeDisorderMetrics(),n=getNeedMetrics(),raw=clamp(Math.round(((getEffectiveHappiness()+n.overall)-getEffectiveFear()-c.securityNeed*.3)/14)-Math.ceil(getHousingPressure()*.55),-6,8),out=!progressionAtLeast('smallTown')?0:Math.max(0,-raw);return{needs:n,migrationToTown:Math.max(0,raw),migrationFromTown:out,crimePressure:c.crimePressure,disorderPressure:c.disorderPressure,securityNeed:c.securityNeed}}
getPopulationMetrics=function(){const c=getCrimeDisorderMetrics(),n=getNeedMetrics(),stage=getProgressionStage();let raw=clamp(Math.round(((getEffectiveHappiness()+n.overall)-getEffectiveFear()-c.securityNeed*.3)/14)-Math.ceil(getHousingPressure()*.28),-6,8);if(game.policies.migration==='open')raw+=2;if(game.policies.migration==='closed')raw=Math.min(raw-5,0);const spareHousing=Math.max(0,game.housing-game.population),foodNet=getJobProduction().food-getFoodConsumption()-getFoodSpoilage(),foodReserve=(game.resources.food||0)/Math.max(1,game.population),stageScale={thorp:.12,hamlet:.22,village:.38,mediumVillage:.5,bigVillage:.58,smallTown:.7,mediumTown:.78,bigTown:.85,fortifiedTown:.72,smallCity:.9,mediumCity:1,bigCity:1,smallKingdom:1,mediumKingdom:1,largeKingdom:1}[stage.key]||.25,housingScale=spareHousing>0?clamp(spareHousing/Math.max(4,game.population*.08),.2,1):0,foodScale=foodNet<0?.25:clamp(foodReserve/5,.2,1),bonus=1+clamp(game.modifiers.migrationBonus||0,0,2)*.08;raw=clamp(raw,-8,10);let incoming=game.policies.migration==='closed'||starvationActive()?0:Math.max(0,raw)*stageScale*housingScale*foodScale*bonus;const out=!progressionAtLeast('smallTown')?0:Math.max(0,-raw)+(starvationActive()?2:0);return{needs:n,migrationToTown:incoming,migrationFromTown:out,crimePressure:c.crimePressure,disorderPressure:c.disorderPressure,securityNeed:c.securityNeed}};
function getBirthRate(){if(starvationActive())return 0;return game.population>=2?Math.max(0,BALANCE.population.birthBase*(getPolicyEffects().birth+getWorkAgePolicyEffects().birth)*(.6+getEffectiveHappiness()/100)):0}
function getMortalityRate(){const starvation=starvationActive()?BALANCE.population.mortalityStarvation+Math.min(.18,game.population*.0005):0;return Math.max(0,(starvation+getHousingPressure()*BALANCE.population.housingMortality)*(1-clamp(game.modifiers.mortalityReduction||0,0,.7))*(1+(getDisasterEffects().mortality||0)))}
function getFoodConsumption(){const stage=getStageBalance(),adults=game.ages.adults||0,children=game.ages.children||0,elders=game.ages.elders||0,untracked=Math.max(0,game.population-adults-children-elders),adultUse=BALANCE.population.adultFoodUse,childUse=adultUse*BALANCE.population.childFoodRatio,elderUse=adultUse*BALANCE.population.elderFoodRatio,reduction=clamp((game.modifiers.foodUseReduction||0)+buildingCount('bakery')*.035,0,.55);return((adults*adultUse+children*childUse+elders*elderUse+untracked*adultUse)*(getPolicyEffects().foodUse+getWorkAgePolicyEffects().foodUse)*stage.foodUse+getClassEffects().eliteFoodUse)*(1-reduction)}
function getFoodSpoilage(){const dfx=getDeityUpgradeEffects();return game.resources.food>game.storage.food*.85?game.resources.food*.004*(1-game.modifiers.granarySpoilageReduction-(dfx.spoilageReduction||0)):0}
function getBreakRatio(){return game.policies.labor==='relaxed'?.16:game.policies.labor==='hard'?.05:.1}
function getWorkAgePolicy(){return game.policies.workAge||'onlyAdults'}
function getWorkAgeEligibility(){const p=getWorkAgePolicy();return{adults:true,children:p==='everyone'||p==='noElders',elders:p==='everyone'||p==='noKids'}}
function getAssignedWorkers(){return Object.entries(game.jobs).filter(([k])=>k!=='idle').reduce((a,[,v])=>a+(v||0),0)}
function getWorkforceCapacity(){const e=getWorkAgeEligibility(),adults=e.adults?Math.max(0,(game.ages.adults||0)-(game.injuries||0)):0,children=e.children?(game.ages.children||0):0,elders=e.elders?(game.ages.elders||0):0;return{adults,children,elders,total:adults+children+elders}}
function getIdleAgeCounts(){const e=getWorkAgeEligibility(),cap=getWorkforceCapacity(),counts={adults:cap.adults,children:e.children?cap.children:(game.ages.children||0),elders:e.elders?cap.elders:(game.ages.elders||0)};let assigned=getAssignedWorkers();['adults','elders','children'].forEach(k=>{if(!e[k])return;const used=Math.min(counts[k],assigned);counts[k]-=used;assigned-=used});return counts}
function getProductionMultiplier(){const deity=getDeity(),inspire=game.divineBuffs.inspireWorkers>0?.08:0,workFx=getWorkAgePolicyEffects(),s=getSocietyMetrics(),housingPenalty=Math.sqrt(Math.max(0,getHousingPressure()))*.006;return clamp((game.efficiency+(deity?.efficiency||0)+inspire+workFx.prod+s.education*.0015+(s.health-70)*.002)*(1-getBreakRatio())-housingPenalty,.2,1.45)}
function getFaithIncome(){let priestFaith=game.jobs.priest*.05;if(game.doctrine.efficientWorship)priestFaith*=1.5;return priestFaith+buildingCount('temple')*.08+buildingCount('shrine')*.03+buildingCount('chapel')*.04}
function resourceWorkshopBonus(type){const map={food:'foodWorkshop',wood:'woodWorkshop',stone:'stoneWorkshop',gold:'goldWorkshop',faith:'faithWorkshop'};return 1+((buildingCount(map[type])||0)*.005)}
function getFaithProduction(){return getFaithIncome()*getPolicyEffects().faithProd*resourceWorkshopBonus('faith')}
function getAgeWorkModifier(){const e=getWorkAgeEligibility(),cap=getWorkforceCapacity(),assigned=getAssignedWorkers(),adultWorkers=Math.min(cap.adults,assigned),elderWorkers=e.elders?Math.min(cap.elders,Math.max(0,assigned-adultWorkers)):0,childWorkers=e.children?Math.min(cap.children,Math.max(0,assigned-adultWorkers-elderWorkers)):0,total=Math.max(1,assigned),elderDrag=Math.max(.04,.18-(game.modifiers.elderWorkReduction||0)),childDrag=.28;return clamp(1-(elderWorkers/total)*elderDrag-(childWorkers/total)*childDrag,.68,1.05)}
function ownedConquestCells(){initWorldMap();return Object.values(game.world.sectors||{}).flatMap(sec=>sec.cells||[]).filter(c=>c.owner==='player')}
function completedConquestSectors(){initWorldMap();return Object.values(game.world.sectors||{}).filter(sec=>(sec.cells||[]).length&&sec.cells.every(c=>c.owner==='player')).length}
function getExpansionProductionMultiplier(){const owned=ownedConquestCells().length,complete=completedConquestSectors();return 1+owned*.05+complete*.25}
function getWorkerSynergyEffects(){const synergy={food:1,wood:1,stone:1,build:1,faith:1,notes:[],jobs:{}};const add=(key,amount,label,job)=>{if(amount<=0)return;synergy[key]+=amount;synergy.notes.push(label+' +'+Math.round(amount*100)+'% '+key);if(job)synergy.jobs[job]=(synergy.jobs[job]||[]).concat(label+' +'+Math.round(amount*100)+'%')};add('food',Math.min(.45,buildingCount('granary')*.025+buildingCount('mill')*.06+buildingCount('bakery')*.035+buildingCount('fishery')*.035+buildingCount('foodDistrict')*.08),'Food logistics','farmer');add('wood',Math.min(.35,buildingCount('lumberyard')*.035+buildingCount('carpenter')*.05+buildingCount('woodWorkshop')*.015),'Timber chain','woodcutter');add('stone',Math.min(.35,buildingCount('quarry')*.035+buildingCount('blacksmith')*.035+buildingCount('foundry')*.06+buildingCount('stoneWorkshop')*.015),'Masonry chain','miner');add('build',Math.min(.45,buildingCount('workshop')*.05+buildingCount('carpenter')*.06+buildingCount('roads')*.025+buildingCount('guildHall')*.08+buildingCount('grandRoadNetwork')*.08),'Builder logistics','builder');add('faith',Math.min(.4,buildingCount('shrine')*.025+buildingCount('chapel')*.045+buildingCount('temple')*.07+buildingCount('faithWorkshop')*.015),'Religious network','priest');return synergy}
function getJobProduction(){const fx=getPolicyEffects(),stage=getStageBalance(),expansion=getExpansionProductionMultiplier(),synergy=getWorkerSynergyEffects(),mult=getProductionMultiplier()*getAgeWorkModifier(),cb=1+getClassEffects().skilledBonus+(game.modifiers.skilledBonusBoost||0);let farmBase=.35*game.modifiers.farmEfficiency;if(currentSeason()==='Summer')farmBase*=1+(game.modifiers.summerFarmBonus||0);if(currentSeason()==='Autumn')farmBase*=1+game.modifiers.fallFarmBonus;if(currentSeason()==='Winter')farmBase*=1+game.modifiers.winterFarmBonus;const routes=Math.max(0,Object.values(game.trade?.routes||{}).filter(Boolean).length),infrastructureFood=stage.passiveFood*(buildingCount('farm')+buildingCount('granary')+buildingCount('bakery')+buildingCount('market')+routes)+buildingCount('smokehouse')*.018+buildingCount('foragerCamp')*.025+buildingCount('huntingLodge')*.045+buildingCount('fishery')*.06+buildingCount('mill')*.12+buildingCount('foodDistrict')*.18;return{food:(((game.jobs.farmer*farmBase*fx.foodProd*mult*cb*resourceWorkshopBonus('food'))+(game.modifiers.flatFood||0)+infrastructureFood)*expansion)*synergy.food,wood:(game.jobs.woodcutter*.28*game.modifiers.woodEfficiency*fx.woodProd*mult*cb*resourceWorkshopBonus('wood')*expansion)*synergy.wood,stone:(game.jobs.miner*.22*(game.modifiers.stoneEfficiency||1)*fx.stoneProd*mult*cb*resourceWorkshopBonus('stone')*expansion)*synergy.stone,build:(game.jobs.builder*.1*(game.modifiers.builderEfficiency||1)*fx.buildProd*mult*cb*expansion)*synergy.build,faith:(getFaithProduction()*expansion)*synergy.faith}}
function jobSynergyDetails(job){const s=getWorkerSynergyEffects(),rows=(s.jobs[job]||[]).map(n=>'<div class="storage-row"><span>Synergy</span><span class="good">'+n+'</span></div>').join('');return rows||'<div class="storage-row"><span>Synergy</span><span class="muted">No active building synergy for this job yet.</span></div>'}
function renderSynergyEffectsPanel(){const s=getWorkerSynergyEffects(),shown=s.notes.slice(0,4).map(n=>'<div class="effect-row"><span>Synergy</span><span class="good">'+n+'</span></div>').join('');return shown?'<div class="rule"></div>'+shown:''}
function getTradeGoldBreakdown(){const market=game.hasMarket?0.02:0,warehouse=game.hasMarket&&buildingCount('warehouse')>0?game.modifiers.marketGold||0:0,buildings=buildingCount('tradePost')*.035+buildingCount('roads')*.012+buildingCount('bank')*.08+buildingCount('customsHouse')*.06+buildingCount('taxOffice')*.07+buildingCount('merchantGuild')*.12+buildingCount('theater')*.025+buildingCount('tradeDistrict')*.14+buildingCount('imperialMint')*.22+buildingCount('vassalOffice')*.04,tribute=buildingCount('vassalOffice')*(game.land?.conquered||0)*.0008,routes=Object.entries(tradeRouteDefs).reduce((a,[k,r])=>a+(game.trade.routes[k]?r.gold:0),0),faith=(game.modifiers.faithToGold||game.doctrine.divineEconomy)?game.resources.faith*.002:0,total=(market+warehouse+buildings+tribute+routes+faith)*resourceWorkshopBonus('gold')*(1+(game.modifiers.tradeRouteBonus||0)+buildingCount('customsHouse')*.03+buildingCount('merchantGuild')*.04+buildingCount('grandRoadNetwork')*.08);return{market,warehouse,buildings,routes,faith,total}}
function getTradeGoldIncome(){return getTradeGoldBreakdown().total*getExpansionProductionMultiplier()*Math.max(0,getPolicyEffects().goldProd||1)}
function applyBuildingEffects(){const b=(game.modifiers.storageBonus||1)*(getStageBalance().storage||1),homeBonus=game.modifiers.peoplePerHouseBonus||0,gather=buildingCount('gatheringCenter')*10,store=buildingCount('storehouse')*20;game.housing=buildingCount('hut')*4+buildingCount('house')*(8+homeBonus)+buildingCount('cottage')*(12+homeBonus)+buildingCount('mansion')*(20+homeBonus);game.storage.food=Math.round((25+gather+store+buildingCount('well')*5+buildingCount('smokehouse')*10+buildingCount('granary')*30+buildingCount('warehouse')*50)*b);game.storage.wood=Math.round((20+gather+store+buildingCount('woodPile')*15+buildingCount('lumberyard')*25+buildingCount('warehouse')*50)*b);game.storage.stone=Math.round((20+gather+store+buildingCount('quarry')*25+buildingCount('warehouse')*50)*b);game.storage.gold=0;game.storage.faith=0;Object.keys(resourceDefs).forEach(r=>game.storage[r]=0);game.hasMarket=buildingCount('market')>0;Object.keys(game.resources).forEach(r=>game.resources[r]=hasInfiniteStorage(r)?Math.max(0,game.resources[r]):clamp(game.resources[r],0,game.storage[r]))}
function getQueuedBuildingCount(k){return(game.buildQueue||[]).filter(p=>p.key===k&&p.type!=='remove').length}
function getBuildingCost(k){const c={};Object.entries(buildingDefs[k].baseCost).forEach(([r,a])=>c[r]=Math.ceil(a*Math.pow(BALANCE.construction.costScale,buildingCount(k))));return applyCostMultiplier(c)}
function getQueuedBuildingCost(k){const c={};Object.entries(buildingDefs[k].baseCost).forEach(([r,a])=>c[r]=Math.ceil(a*Math.pow(BALANCE.construction.costScale,buildingCount(k)+getQueuedBuildingCount(k))));return applyCostMultiplier(c)}
function missingPrereqs(k){if(k==='barracks'&&earlyRaidConditionMet())return[];const req=buildingPrereqs[k]||{};return Object.entries(req).filter(([b,n])=>b==='population'?game.population<n:buildingCount(b)<n).map(([b,n])=>b==='population'?'Population '+formatWhole(game.population)+'/'+formatWhole(n):buildingDefs[b].name+' '+formatWhole(buildingCount(b))+'/'+formatWhole(n))}
function canBuildBuilding(k){return game.jobs.builder>=1&&missingPrereqs(k).length===0}
function buildBuilding(k,count=1){if(game.jobs.builder<1){game.logs.unshift(eventStamp()+' You need at least 1 active builder to queue construction.');renderEvents();if(activeTab==='Buildings')renderBuildingsTab();return}const prereqs=missingPrereqs(k);if(prereqs.length){game.logs.unshift(eventStamp()+' Building locked. Requires: '+prereqs.join(', ')+'.');renderEvents();return}count=count==='max'?maxQueueableBuildings(k):Math.max(1,Math.min(100,Math.floor(Number(count)||1)));if(count<=0){game.logs.unshift(eventStamp()+' Not enough current resources to queue '+buildingDefs[k].name+'.');renderEvents();if(activeTab==='Buildings')renderBuildingsTab();return}game.buildQueue=game.buildQueue||[];for(let i=0;i<count;i++){const cost=getQueuedBuildingCost(k);game.buildQueue.push({id:Date.now()+Math.random()+i,key:k,cost,paid:Object.fromEntries(Object.keys(cost).map(r=>[r,0]))})}game.logs.unshift(eventStamp()+' Queued '+count+' construction project'+(count>1?'s':'')+': '+buildingDefs[k].name+'.');refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function conversionCost(from){const def=buildingConversions[from],target=def?.to;if(!target||!buildingDefs[target])return null;const base=getQueuedBuildingCost(target),discount=def.discount??.6,cost={};Object.entries(base).forEach(([r,a])=>cost[r]=Math.max(1,Math.ceil(a*discount)));return cost}
function queuedConversionsFrom(from){return(game.buildQueue||[]).filter(p=>p.type==='convert'&&p.from===from).length}
function conversionVisible(from){const def=buildingConversions[from];return !!(def&&buildingCount(from)>0&&(!def.requires||def.requires())&&missingPrereqs(def.to).length===0)}
function canConvertBuilding(from){const def=buildingConversions[from];return !!(def&&buildingCount(from)>queuedConversionsFrom(from)&&game.jobs.builder>=1&&(!def.requires||def.requires())&&missingPrereqs(def.to).length===0)}
function convertBuilding(from){const def=buildingConversions[from];if(!def)return;if(!canConvertBuilding(from)){game.logs.unshift(eventStamp()+' Conversion locked: '+(buildingDefs[from]?.name||from)+' cannot convert yet.');renderEvents();if(activeTab==='Buildings')renderBuildingsTab();return}const cost=conversionCost(from);game.buildQueue=game.buildQueue||[];game.buildQueue.push({id:Date.now()+Math.random(),type:'convert',from,key:def.to,cost,paid:Object.fromEntries(Object.keys(cost).map(r=>[r,0]))});game.logs.unshift(eventStamp()+' Queued conversion: '+buildingDefs[from].name+' -> '+buildingDefs[def.to].name+'.');refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function maxQueueableBuildings(k){const temp=Object.assign({},game.resources),startQueued=getQueuedBuildingCount(k);let count=0;for(let i=0;i<100;i++){const c={};Object.entries(buildingDefs[k].baseCost).forEach(([r,a])=>c[r]=Math.ceil(a*Math.pow(BALANCE.construction.costScale,buildingCount(k)+startQueued+i)));const cost=applyCostMultiplier(c);if(!Object.entries(cost).every(([r,a])=>(temp[r]||0)>=a))break;Object.entries(cost).forEach(([r,a])=>temp[r]-=a);count++}return count}
function removeBuilding(k){destroyBuilding(k)}
function raidPrereqMet(){return progressionAtLeast('smallTown')&&(buildingCount('barracks')>0||game.population>=2000||['food','wood','stone','gold'].some(r=>(game.resources[r]||0)>=1000))}
function updateRaidAwareness(){if(!raidPrereqMet()){if(!game.raidIncoming)game.threat=0;return false}if(game.raidAwakened)return true;game.raidAwakened=true;game.logs.unshift(eventStamp()+' Word has spread: other people are now interested in your resources and may raid.');renderEvents();return true}
function getResourceRaidRisk(){const r=game.resources,common=(Math.max(0,r.food-80)+Math.max(0,r.wood-80)+Math.max(0,r.stone-80))*.00025,gold=Math.max(0,r.gold-20)*.0012,faith=-Math.min(.08,r.faith*.00025);return{common,gold,faith,total:common+gold+faith}}
function getThreatBreakdown(){const wealth=getResourceRaidRisk(),items=[['Minimum Tension',BALANCE.raid.minimumThreat],['Village Size',Math.sqrt(Math.max(0,game.population))*.018],['Crime',game.crime*.004],['Disorder',game.disorder*.0025],['Hostile Nations',(game.world?.hostileFactions||0)*.025],['Overcrowding',getHousingPressure()*.018],['Land Pressure',getLandPressure()*.015],['Stored Supplies',wealth.common],['Gold Temptation',wealth.gold],['Faith Reputation',wealth.faith],['Scouts',-game.jobs.scout*.055],['Watch Posts',-buildingCount('watchPost')*.025],['Palisades',-buildingCount('palisade')*.018],['Watchtowers',-buildingCount('watchtower')*.045],['Walls',-buildingCount('wall')*.035],['Fortress',-buildingCount('fortress')*.28],['Diplomacy',-buildingCount('embassy')*.04],['Defensive Upgrades',-(game.modifiers.threatReductionBonus||0)],['Divine Protection',game.divineBuffs.divineProtection>0?-.22:0]];const net=Math.max(BALANCE.raid.minimumThreat,items.reduce((a,[,v])=>a+v,0));return{items,net}}
function getThreatBuildupRate(){if(game.raidIncoming||!game.raidAwakened)return 0;return getThreatBreakdown().net}
function chooseRaidTargetResource(){if((game.resources.gold||0)>0)return 'gold';const weights={food:1,wood:1.1,stone:1.2,faith:.35},choices=['food','wood','stone','faith'].map(r=>({r,score:Math.floor(game.resources[r]||0)*(weights[r]||1)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);return choices[0]?.r||'food'}
function raidStolenAmount(raid,res){const value={gold:1,food:.45,wood:.65,stone:.8,faith:.3}[res]||.6,available=Math.floor(game.resources[res]||0);return Math.max(1,Math.min(available,Math.ceil((raid.enemyPower||1)*.04/value)))}
function raidEnemyUnits(type,power){const base=Math.max(1,Math.round(power/7)),mix={Bandits:{infantry:base,archers:Math.ceil(base*.4),cavalry:Math.ceil(base*.15),sappers:0},Rebels:{infantry:Math.ceil(base*1.2),archers:Math.ceil(base*.25),cavalry:0,sappers:Math.ceil(base*.1)},Army:{infantry:Math.ceil(base*1.4),archers:Math.ceil(base*.5),cavalry:Math.ceil(base*.45),sappers:Math.ceil(base*.25)},Marauders:{infantry:base,archers:Math.ceil(base*.25),cavalry:Math.ceil(base*.55),sappers:Math.ceil(base*.1)},Cultists:{infantry:Math.ceil(base*.8),archers:Math.ceil(base*.35),cavalry:0,sappers:Math.ceil(base*.2)}};return mix[type]||mix.Bandits}
const raidFactionTraits={Bandits:['greedy','fast raiders','poor discipline'],Rebels:['vengeful','disorder-fed','population raiders'],Army:['organized','siege-trained','resource hungry'],Marauders:['brutal','injury focused','wood raiders'],Cultists:['fearful','faith obsessed','morale attackers']};
function ensureFactionMemory(name,type){game.world.factions=game.world.factions||{};const traits=raidFactionTraits[type]||['unknown'];game.world.factions[name]=Object.assign({type,trait:traits[Math.floor(Math.random()*traits.length)],heat:0,raids:0,victories:0,defeats:0,respect:0},game.world.factions[name]||{});return game.world.factions[name]}
function namedEnemyFaction(type){const names={Bandits:['Blackfen Knives','Red Moor Cutters','Ash Road Bandits'],Rebels:['Splinter Banner','Hollow Crown Rebels','Grainfield Separatists'],Army:['Iron March Host','Crownhold Levy','Salt Coast Legion'],Marauders:['Wolf Road Marauders','Broken Spear Clan','Northpine Reavers'],Cultists:['Veiled Candle Cult','Moonwell Choir','Ashen Pilgrims']},list=names[type]||['Unknown Raiders'],name=list[Math.floor(Math.random()*list.length)],memory=ensureFactionMemory(name,type);memory.heat++;memory.raids++;return name}
function raidFactionLabel(raid){return(raid?.faction?raid.faction+' ':'')+(raid?.type||'Raiders')}
function raidFactionMemoryText(raid){const f=raid?.faction&&game.world?.factions?.[raid.faction];return f?'Trait: '+f.trait+' | Raids: '+f.raids+' | Heat: '+f.heat+' | Respect: '+f.respect:'Trait: unknown'}
function updateFactionAfterRaid(raid,victory){if(!raid?.faction)return;const f=ensureFactionMemory(raid.faction,raid.type);if(victory){f.defeats++;f.respect=clamp((f.respect||0)+8,0,100);f.heat=clamp((f.heat||0)-1,0,999)}else{f.victories++;f.respect=clamp((f.respect||0)-5,0,100);f.heat=clamp((f.heat||0)+2,0,999)}}
function triggerRaid(){if(game.raidIncoming||!game.raidAwakened)return;const defs={Bandits:{power:.34,timer:24,loot:'gold',effect:'steal'},Rebels:{power:.48,timer:22,loot:'food',effect:'disorder'},Army:{power:.72,timer:28,loot:'stone',effect:'damage'},Marauders:{power:.55,timer:18,loot:'wood',effect:'injure'},Cultists:{power:.42,timer:26,loot:'faith',effect:'fear'}},keys=Object.keys(defs),type=keys[Math.floor(Math.random()*keys.length)],d=defs[type],wealth=getResourceRaidRisk(),target=chooseRaidTargetResource(),faction=namedEnemyFaction(type);let power=Math.random()*18+6+Math.sqrt(Math.max(1,game.population))*4*d.power+wealth.total*65;if(type==='Rebels')power+=game.disorder*.35;if(type==='Army')power+=buildingCount('fortress')?8:14;if(type==='Cultists')power+=Math.max(0,60-getEffectiveHappiness())*.18;power=Math.round(Math.max(6,power));game.raidIncoming=true;game.currentRaid={enemyPower:power,enemyMax:power,enemyUnits:raidEnemyUnits(type,power),type,faction,timer:d.timer,effect:d.effect,loot:d.loot,conscriptOrigins:{},conscripts:0,round:0,stance:'fight',engaged:false,targetResource:target,stolenResources:{food:0,wood:0,stone:0,gold:0,faith:0},resourceDepleted:false,goldStolen:0,goldDepleted:false};game.logs.unshift(eventStamp()+' Raid Incoming: '+faction+' '+type+' are approaching! Raiders are targeting '+target+'.');renderEvents();if(activeTab==='Military')renderMilitaryTab()}
function loseRandomConqueredArea(reason='Raiders seized an outlying area'){initWorldMap();const owned=[];Object.entries(game.world.sectors||{}).forEach(([sectorKey,sec])=>(sec.cells||[]).forEach((cell,index)=>{if(cell.owner==='player')owned.push({sectorKey,cell,index})}));if(!owned.length)return null;const pick=owned[Math.floor(Math.random()*owned.length)];pick.cell.owner='neutral';pick.cell.scout=null;pick.cell.lastLossMonth=currentMonthIndex();recalcConqueredLand();game.world.hostileFactions=(game.world.hostileFactions||0)+1;game.logs.unshift(eventStamp()+' '+reason+': '+pick.cell.name+' was lost, reducing land by '+formatWhole(pick.cell.land)+'.');return pick.cell}
function processRaidTheft(){const raid=game.currentRaid;if(!game.raidIncoming||!raid||raid.engaged||raid.resourceDepleted)return;const res=raid.targetResource||chooseRaidTargetResource(),available=Math.floor(game.resources[res]||0);raid.targetResource=res;raid.stolenResources=raid.stolenResources||{food:0,wood:0,stone:0,gold:0,faith:0};if(available<=0){const lost=loseRandomConqueredArea('Raiders found no '+res+' and seized land instead');raid.resourceDepleted=true;if(res==='gold')raid.goldDepleted=true;game.logs.unshift(eventStamp()+' Raiders have exhausted the village '+res+'. '+(lost?'They took territory instead.':'Open the raid response to resolve the attack.'));renderEvents();return}const steal=raidStolenAmount(raid,res);game.resources[res]=Math.max(0,game.resources[res]-steal);raid.stolenResources[res]=(raid.stolenResources[res]||0)+steal;if(res==='gold')raid.goldStolen=(raid.goldStolen||0)+steal;if(game.resources[res]<=0){const lost=Math.random()<.45?loseRandomConqueredArea('Raiders pressed the attack beyond the stores'):null;raid.resourceDepleted=true;if(res==='gold')raid.goldDepleted=true;game.logs.unshift(eventStamp()+' Raiders have taken all available '+res+'. '+(lost?'An outlying area was lost.':'Open the raid response to resolve the attack.'));renderEvents()}}
function hasRaidFighters(){const military=(game.jobs.guard||0)+(game.jobs.soldier||0)+(game.jobs.archer||0)+(game.jobs.sapper||0)+(game.currentRaid?.conscripts||0),civilians=['idle','farmer','woodcutter','miner','builder','priest'].reduce((a,j)=>a+(game.jobs[j]||0),0);return{military,civilians,canFight:military>0||civilians>0}}
function updateThreat(){if(!updateRaidAwareness())return;if(game.raidIncoming){processRaidTheft();return}game.threat=clamp(game.threat+getThreatBuildupRate(),0,100);if(game.threat>=100){game.threat=0;triggerRaid()}}
function militaryComposition(){return{guards:game.jobs.guard||0,soldiers:game.jobs.soldier||0,archers:game.jobs.archer||0,sappers:game.jobs.sapper||0,grunts:game.jobs.grunt||0,conscripts:game.currentRaid?.conscripts||0,walls:buildingCount('wall'),watchtowers:buildingCount('watchtower'),fortress:buildingCount('fortress')}}
function getCombinedArmsBonus(c=militaryComposition()){let bonus=0;if(c.soldiers>0&&c.archers>0)bonus+=.12;if(c.guards>0&&c.soldiers>0)bonus+=.07;if(c.sappers>0&&(c.soldiers>0||c.grunts>0))bonus+=.06;if(c.watchtowers>0&&c.archers>0)bonus+=.08;if(c.walls>0&&c.guards>0)bonus+=.06;return bonus}
function getMatchupModifier(enemy={},c=militaryComposition()){let mod=1,notes=[];const frontline=c.soldiers+c.guards,trained=frontline+c.archers+c.sappers;if((enemy.cavalry||0)>0){if(frontline<=0){mod-=.18;notes.push('No front line: cavalry pressure hurts archers.')}else{mod+=.08;notes.push('Front line blunts cavalry.')}if(c.archers>frontline+Math.max(1,c.grunts)){mod-=.12;notes.push('Archer-heavy force is exposed to cavalry.')}if(frontline>=c.archers&&c.archers>0){mod+=.06;notes.push('Front line screens ranged units.')}}if((enemy.archers||0)>0){if(c.guards+c.walls+c.watchtowers>0){mod+=.06;notes.push('Guards, towers, and walls reduce enemy arrows.')}else{mod-=.08;notes.push('No cover: enemy archers punish exposed troops.')}}if((enemy.sappers||0)>0){if(c.sappers>0){mod+=.05;notes.push('Sappers counter enemy wall-breakers.')}else if(c.walls>0){mod-=.08;notes.push('Enemy sappers threaten walls.')}}if((enemy.infantry||0)>0&&c.archers>0&&frontline>0){mod+=.06;notes.push('Archers work behind infantry.')}if((enemy.infantry||0)>0&&c.archers>(enemy.archers||0)){mod+=.05;notes.push('Ranged superiority thins enemy infantry.')}if(c.grunts>trained&&((enemy.cavalry||0)+(enemy.archers||0)>0)){mod-=.08;notes.push('Untrained grunts struggle against organized units.')}return{mod:clamp(mod,.5,1.45),notes}}
function getDefensePower(enemyUnits=null){const seasonMod=currentSeason()==='Winter'?.85:1,deity=getDeity(),dfx=getDeityUpgradeEffects(),warRitual=game.rituals.warChant>0?.25:0,training=1+buildingCount('trainingGround')*.15+buildingCount('militaryDistrict')*.12+(game.modifiers.militaryTrainingBonus||0),veteranBonus=1+(game.veterans||0)*.01,c=militaryComposition(),grunt=c.grunts*1,soldier=c.soldiers*2*(1+buildingCount('armory')*.2+game.modifiers.soldierStrengthBonus),archer=c.archers*1.5*(1+buildingCount('armory')*.1+game.modifiers.archerStrengthBonus),guard=c.guards*(1+buildingCount('armory')*.1+game.modifiers.guardStrengthBonus),conscripts=c.conscripts*.8,buildings=buildingCount('watchPost')+buildingCount('palisade')*2+c.walls*5+c.watchtowers*3+c.fortress*35+buildingCount('arsenal')*25+buildingCount('militaryDistrict')*18,arms=1+getCombinedArmsBonus(c),match=enemyUnits?getMatchupModifier(enemyUnits,c).mod:1;return((grunt+soldier+archer+guard+conscripts)*training*veteranBonus*seasonMod*(game.modifiers.defenseMultiplier||1)*(1+(deity?.military||0)+(dfx.military||0)+warRitual)*arms*match)+buildings}
function chooseRaidOption(option){if(!game.raidIncoming||!game.currentRaid)return;if(option==='acceptLoss')return finishRaid(false,0,1);if(option==='bribe'){const cost=Math.min(Math.floor(game.resources.gold||0),Math.max(5,Math.round(game.currentRaid.enemyPower*.75)));if(cost<=0){game.logs.unshift(eventStamp()+' No gold remains for tribute.');renderEvents();showRaidPanel();return}game.resources.gold-=cost;game.currentRaid.goldStolen=(game.currentRaid.goldStolen||0)+cost;game.currentRaid.stolenResources=game.currentRaid.stolenResources||{food:0,wood:0,stone:0,gold:0,faith:0};game.currentRaid.stolenResources.gold=(game.currentRaid.stolenResources.gold||0)+cost;game.currentRaid.enemyPower=Math.max(0,game.currentRaid.enemyPower-Math.max(1,Math.round(cost*.35)));game.logs.unshift(eventStamp()+' Paid '+cost+' gold as tribute, weakening the raiders.');if(game.currentRaid.enemyPower<=0)return finishRaid(true,.25,1);if((game.currentRaid.targetResource||'gold')==='gold'&&game.resources.gold<=0){game.currentRaid.goldDepleted=true;game.currentRaid.resourceDepleted=true}refreshAll();showRaidPanel();return}raidBattleRound(option)}
function conscriptVillagers(amount){if(!game.raidIncoming||!game.currentRaid)return;ensureClassJobs();const civilianJobs=['idle','farmer','woodcutter','miner','builder','priest'],available=civilianJobs.reduce((a,j)=>a+(game.jobs[j]||0),0);amount=amount==='max'?available:Number(amount);if(!Number.isFinite(amount)||amount<=0)return;let left=Math.min(amount,available),moved=0;game.currentRaid.conscriptOrigins=game.currentRaid.conscriptOrigins||{};for(const job of civilianJobs){if(left<=0)break;for(const c of classKeys()){if(left<=0)break;const take=Math.min(left,game.classJobs[job]?.[c]||0);if(take>0){game.classJobs[job][c]-=take;game.jobs[job]=Math.max(0,(game.jobs[job]||0)-take);if(!game.currentRaid.conscriptOrigins[job])game.currentRaid.conscriptOrigins[job]={peasants:0,skilled:0,elites:0};game.currentRaid.conscriptOrigins[job][c]+=take;left-=take;moved+=take}}}if(moved<=0)return;game.currentRaid.conscripts=(game.currentRaid.conscripts||0)+moved;game.logs.unshift(eventStamp()+' Conscripted '+moved+' adults for emergency defense.');refreshAll();showRaidPanel()}
function returnRaidConscripts(survivors){if(survivors<=0)return;ensureClassJobs();const origins=game.currentRaid?.conscriptOrigins||{},totals={};let total=0;Object.entries(origins).forEach(([job,byClass])=>{if(typeof byClass==='number'){totals.idle=(totals.idle||0)+byClass;total+=byClass}else Object.entries(byClass||{}).forEach(([c,n])=>{total+=n})});let returned=0;Object.entries(origins).forEach(([job,byClass])=>{if(returned>=survivors)return;if(typeof byClass==='number'){const n=Math.min(survivors-returned,Math.round(survivors*(byClass/Math.max(1,total))));game.classJobs.idle.peasants+=n;game.jobs.idle+=n;returned+=n;return}classKeys().forEach(c=>{if(returned>=survivors)return;const n=Math.min(survivors-returned,Math.round(survivors*((byClass[c]||0)/Math.max(1,total))));if(n>0){game.classJobs[job][c]=(game.classJobs[job][c]||0)+n;game.jobs[job]=(game.jobs[job]||0)+n;returned+=n}})});if(returned<survivors){game.classJobs.idle.peasants+=survivors-returned;game.jobs.idle+=survivors-returned}}
function addInjuries(n,duration=45){if(n<=0)return;game.injuries+=n;game.injuryQueue.push({count:n,timer:duration})}
function damageRandomBuilding(){if(Math.random()<(game.modifiers.buildingDamageReduction||0))return null;const built=Object.keys(game.buildings).filter(k=>game.buildings[k]>0&&k!=='hut');if(!built.length)return null;const k=built[Math.floor(Math.random()*built.length)];game.buildings[k]=Math.max(0,game.buildings[k]-1);game.raidStats.buildingsDamaged++;applyBuildingEffects();return buildingDefs[k].name}
function promoteRaidSurvivors(n){if(n<=0||buildingCount('workshop')<=0)return;ensureClassJobs();const promote=Math.min(game.classes.peasants||0,Math.max(0,Math.floor(Math.random()*Math.max(2,Math.ceil(n*.18)))));if(promote<=0)return;game.classes.peasants-=promote;game.classes.skilled=(game.classes.skilled||0)+promote;let left=promote;Object.keys(game.classJobs||{}).forEach(job=>{if(left<=0)return;const take=Math.min(left,game.classJobs[job].peasants||0);game.classJobs[job].peasants-=take;game.classJobs[job].skilled=(game.classJobs[job].skilled||0)+take;left-=take});game.logs.unshift(eventStamp()+' '+promote+' raid survivors became skilled workers.')}
function raidLossText(raid){const stolen=Object.entries(raid.stolenResources||{}).filter(([,v])=>v>0).map(([r,v])=>formatWhole(v)+' '+r).join(', ');return stolen||'nothing'}
function returnStolenRaidMaterials(raid){const returned={};Object.entries(raid.stolenResources||{}).forEach(([res,amt])=>{if(amt>0){const n=Math.floor(amt*(.75+Math.random()*.25));if(n>0){addResource(res,n);returned[res]=n}}});return Object.entries(returned).map(([r,n])=>formatWhole(n)+' '+r).join(', ')}
function finishRaid(victory,lootMult=1,resMult=1){const raid=game.currentRaid;if(!raid)return;const enemyName=raidFactionLabel(raid),survivors=Math.max(0,raid.conscripts||0);updateFactionAfterRaid(raid,victory);if(victory){game.raidStats.victories++;game.veterans++;const lootRes=raid.loot||'gold',spoils=Math.max(0,Math.floor((raid.enemyMax||raid.enemyPower||8)/3*lootMult)),returned=returnStolenRaidMaterials(raid);if(spoils>0){addResource(lootRes,spoils);game.raidStats.loot+=spoils}game.logs.unshift(eventStamp()+' Victory! '+enemyName+' repelled. Loot gained: '+spoils+' '+lootRes+(returned?'. Recovered: '+returned+'.':'.'));game.happiness=clamp(game.happiness+3,0,100);game.fear=clamp(game.fear-2,0,100)}else{game.raidStats.defeats++;let damage='',landLoss='',deaths=Math.min(game.population,Math.max(1,Math.ceil((raid.enemyPower||raid.enemyMax||6)/18)+Math.floor(Math.random()*2)));if(raid.effect==='damage'||Math.random()<.35){const damaged=damageRandomBuilding();if(damaged)damage=' Damaged: '+damaged+'.'}if(deaths>0)losePopulation(deaths);if((raid.enemyPower||0)>Math.max(10,(raid.enemyMax||0)*.35)||Math.random()<.5){const lost=loseRandomConqueredArea('Raid defeat exposed the border');if(lost)landLoss=' Lost area: '+lost.name+'.'}if(raid.effect==='disorder')game.disorder=clamp(game.disorder+10,0,100);if(raid.effect==='fear')game.fear=clamp(game.fear+12,0,100);game.logs.unshift(eventStamp()+' Defeat! '+enemyName+' escaped after taking '+raidLossText(raid)+'. '+deaths+' villagers died.'+damage+landLoss);game.fear=clamp(game.fear+8,0,100);game.happiness=clamp(game.happiness-5,0,100)}returnRaidConscripts(survivors);if(victory)promoteRaidSurvivors(survivors);game.raidIncoming=false;game.currentRaid=null;ensureBuilderStaffing();refreshAll();if($('resourceDetailOverlay'))$('resourceDetailOverlay').classList.remove('show');if(activeTab==='Military')renderMilitaryTab()}
function raidBattleRound(choice='fight'){if(!game.raidIncoming||!game.currentRaid)return;const raid=game.currentRaid;raid.engaged=true;raid.round=(raid.round||0)+1;raid.stance=choice;const match=getMatchupModifier(raid.enemyUnits||{});let defense=getDefensePower(raid.enemyUnits||{}),lossMult=1,lootMult=1;if(choice==='defend'){defense*=1.25;lossMult=.55;lootMult=.35}if(choice==='flee'){const res=raid.targetResource||'gold',stolen=Math.floor(game.resources[res]||0);raid.stolenResources=raid.stolenResources||{food:0,wood:0,stone:0,gold:0,faith:0};raid.stolenResources[res]=(raid.stolenResources[res]||0)+stolen;if(res==='gold')raid.goldStolen=(raid.goldStolen||0)+stolen;game.resources[res]=0;raid.resourceDepleted=true;raid.goldDepleted=res==='gold';game.logs.unshift(eventStamp()+' The village retreated and raiders took the remaining '+stolen+' '+res+'.');return finishRaid(false,0,1)}if(game.divineBuffs.divineProtection>0){defense*=1.12;lossMult*=.75}const enemyStart=raid.enemyPower,enemyDamage=Math.max(1,Math.round(defense*(choice==='defend'?.22:.34)+Math.random()*4)),friendlyPressure=Math.max(0,enemyStart-defense),loss=Math.min(game.population,Math.ceil((friendlyPressure/16+Math.random()*1.5)*lossMult));raid.enemyPower=Math.max(0,raid.enemyPower-enemyDamage);if(loss>0){const conscriptLoss=Math.min(raid.conscripts||0,Math.ceil(loss*.6));raid.conscripts=Math.max(0,(raid.conscripts||0)-conscriptLoss);losePopulation(loss);addInjuries(Math.ceil(loss*.8),Math.round((raid.effect==='injure'?70:48)*(1-(game.modifiers.medicBonus||0))))}raid.timer=Math.max(0,raid.timer-3);game.logs.unshift(eventStamp()+' Raid round '+raid.round+': dealt '+enemyDamage+' damage, lost '+loss+' defenders'+(match.notes.length?' ('+match.notes[0]+')':'')+'.');if(raid.enemyPower<=0)return finishRaid(true,lootMult,1);refreshAll();showRaidPanel()}
function resolveRaid(choice='fight'){raidBattleRound(choice)}
function updateResourceCard(id){if(!$(id+'Amount'))return;const shown=spendableResource(id),storage=game.storage[id],queue=buildQueueResourceTotals()[id];$(id+'Amount').textContent=formatWhole(shown);if(queue)$(id+'Amount').title=formatWhole(queue.needed||0)+' needed by build queue, '+formatWhole(queue.paid||0)+' already used';if(hasInfiniteStorage(id))return;const pct=storage>0?Math.floor(shown/storage*100):0;if($(id+'StoragePercent'))$(''+id+'StoragePercent').textContent=pct+'% ';if($(id+'Fill'))$(id+'Fill').style.width=clamp(pct,0,100)+'%'}
function getBuildQueueDrainRates(){const out={food:0,wood:0,stone:0,gold:0,faith:0};if(!game.buildQueue?.length||!game.jobs.builder)return out;const active=activeBuildProjects();if(!active.length)return out;const rate=(game.jobs.builder||0)*(game.modifiers.buildResourcePerBuilder||1)*(game.modifiers.buildSpeedMultiplier||1),perProject=rate/active.length;active.forEach(p=>{if(p.type==='remove')return;const needs=Object.entries(p.cost||{}).filter(([r,c])=>(p.paid?.[r]||0)<c&&(game.resources[r]||0)>0);if(!needs.length)return;needs.sort((a,b)=>(a[1]-(p.paid?.[a[0]]||0))-(b[1]-(p.paid?.[b[0]]||0)));out[needs[0][0]]=(out[needs[0][0]]||0)+perProject});return out}
function getProgressionResourceIncome(r){const def=resourceDefs[r];return def?Math.max(0,def.rate()||0)*getExpansionProductionMultiplier():0}
function unlockedProgressionResources(){return Object.entries(resourceDefs).filter(([,d])=>d.unlock()).map(([k])=>k)}
function ensureSecondaryResourceGroup(){const wrap=document.querySelector('.resources');if(!wrap)return null;let group=$('secondaryResourceGroup');if(!group){group=document.createElement('div');group.id='secondaryResourceGroup';group.className='secondary-resource-group';wrap.appendChild(group)}return group}
function renderProgressionResourceCards(){const wrap=document.querySelector('.resources'),group=ensureSecondaryResourceGroup();if(!wrap||!group)return;group.querySelectorAll('[data-progress-resource]').forEach(el=>el.remove());unlockedProgressionResources().forEach(r=>{const def=resourceDefs[r],rate=getProgressionResourceIncome(r),card=document.createElement('div');card.className='resource-card progression-resource-card '+(def.klass||'');card.dataset.progressResource=r;card.title=def.desc;card.innerHTML='<div class="inner"><div class="resource-top"><div class="resource-title"><span>'+def.name.toUpperCase()+'</span></div></div><div class="amount" id="'+r+'Amount">'+formatWhole(game.resources[r]||0)+'</div><div class="rate good" id="'+r+'Rate">+'+formatRate(rate)+' /s</div><div class="resource-sub">'+def.desc+'</div><div class="rule"></div></div>';group.appendChild(card)});group.style.display=group.children.length?'grid':'none';wrap.classList.toggle('secondary-active',group.children.length>0)}
function renderResources(){applyBuildingEffects();const showGold=game.hasMarket,showFaith=buildingCount('shrine')>0||buildingCount('temple')>0;if($('goldCard'))$('goldCard').style.display=showGold?'':'none';if($('goldPlaceholder'))$('goldPlaceholder').style.display=showGold?'none':'';if($('faithCard'))$('faithCard').style.display=showFaith?'':'none';if($('faithPlaceholder'))$('faithPlaceholder').style.display=showFaith?'none':'';renderProgressionResourceCards();['food','wood','stone','gold','faith'].concat(Object.keys(resourceDefs)).forEach(updateResourceCard);const p=getJobProduction(),drain=getBuildQueueDrainRates(),use=getFoodConsumption(),spoil=getFoodSpoilage(),foodUse=use+spoil+(drain.food||0),woodUse=drain.wood||0,stoneUse=drain.stone||0,foodNet=p.food-foodUse,woodNet=p.wood-woodUse,stoneNet=p.stone-stoneUse,gold=getTradeGoldBreakdown();if($('foodBtn'))$('foodBtn').textContent='HARVEST +'+formatNum(getClickYield('food'));if($('woodBtn'))$('woodBtn').textContent='CUT +'+formatNum(getClickYield('wood'));if($('stoneBtn'))$('stoneBtn').textContent='MINE +'+formatNum(getClickYield('stone'));if($('foodRate'))$('foodRate').textContent=(foodNet>=0?'+':'')+foodNet.toFixed(1)+' /s';if($('foodBreakdown'))$('foodBreakdown').innerHTML='<span class="good">+'+p.food.toFixed(1)+' /s</span> - <span class="bad">-'+foodUse.toFixed(1)+' /s</span>';if($('woodRate'))$('woodRate').textContent=(woodNet>=0?'+':'')+woodNet.toFixed(1)+' /s';if($('woodBreakdown'))$('woodBreakdown').innerHTML='<span class="good">+'+p.wood.toFixed(1)+' /s</span> - <span class="bad">-'+woodUse.toFixed(1)+' /s</span>';if($('stoneRate'))$('stoneRate').textContent=(stoneNet>=0?'+':'')+stoneNet.toFixed(1)+' /s';if($('stoneBreakdown'))$('stoneBreakdown').innerHTML='<span class="good">+'+p.stone.toFixed(1)+' /s</span> - <span class="bad">-'+stoneUse.toFixed(1)+' /s</span>';if($('faithRate'))$('faithRate').textContent='+'+p.faith.toFixed(1)+' /s';if($('faithBreakdown'))$('faithBreakdown').innerHTML='<span class="good">+'+p.faith.toFixed(1)+' /s</span> - <span class="bad">-0.0 /s</span>';if($('goldRate'))$('goldRate').textContent='+'+formatRate(gold.total)+' /s';if($('goldBreakdown'))$('goldBreakdown').innerHTML='<span class="good">+'+formatRate(gold.total)+' /s</span> market '+formatRate(gold.market)+' / warehouse '+formatRate(gold.warehouse)+' / routes '+formatRate(gold.routes)+' / faith '+formatRate(gold.faith)}
function showRaidPanel(){if(!game.raidAwakened&&!game.raidIncoming){openInspector('Raid Threat','<div class="box-sub">Raid threat is dormant until the settlement reaches the Town/Defense stage: a small town with barracks, 2,000 population, or large visible stores.</div>','Military');return}if(game.raidIncoming&&game.currentRaid){const r=game.currentRaid,rf=hasRaidFighters(),match=getMatchupModifier(r.enemyUnits||{});r.engaged=true;r.stolenResources=r.stolenResources||{food:0,wood:0,stone:0,gold:0,faith:0};const target=r.targetResource||'gold',tribute=Math.min(Math.floor(game.resources.gold||0),Math.max(5,Math.round(r.enemyPower*.75))),pct=Math.max(0,Math.min(100,Math.round((r.enemyPower/Math.max(1,r.enemyMax||r.enemyPower))*100))),units=r.enemyUnits||{},factionRow='<div class="storage-row"><span>Enemy</span><span>'+raidFactionLabel(r)+'</span></div><div class="storage-row"><span>Faction Memory</span><span>'+raidFactionMemoryText(r)+'</span></div>',unitRow='<div class="storage-row"><span>Enemy Units</span><span>I '+(units.infantry||0)+' / A '+(units.archers||0)+' / C '+(units.cavalry||0)+' / Sap '+(units.sappers||0)+'</span></div>',matchRows='<div class="storage-row"><span>Tactical Matchup</span><span class="'+(match.mod>=1?'good':'bad')+'">'+Math.round(match.mod*100)+'%</span></div>'+(match.notes.length?'<div class="box-sub always-info">'+match.notes.join(' ')+'</div>':''),stolenRows=Object.entries(r.stolenResources).filter(([,v])=>v>0).map(([res,v])=>'<div class="storage-row"><span>'+res.charAt(0).toUpperCase()+res.slice(1)+' Taken</span><span class="bad">'+formatWhole(v)+'</span></div>').join('')||'<div class="storage-row"><span>Resources Taken</span><span>0</span></div>',lossMsg=r.resourceDepleted?'<div class="box-sub bad">Raiders have exhausted '+target+'. Choose Resolve Loss to end the raid.</div>':'',conscriptControls=rf.civilians>0?'<div class="controls"><button class="mini-btn" data-conscript="1">Conscript 1 Adult</button><button class="mini-btn" data-conscript="5">Conscript 5 Adults</button><button class="mini-btn" data-conscript="max">Conscript Max Adults</button></div>':'',fightControls=rf.canFight?'<button class="mini-btn" data-raid="fight">Attack Round</button><button class="mini-btn" data-raid="defend">Defensive Round</button><button class="mini-btn" data-raid="flee">Retreat</button>':'';showModal('Raid Battle',factionRow+unitRow+'<div class="storage-row"><span>Target</span><span class="bad">'+target+'</span></div><div class="storage-row"><span>Enemy Force</span><span class="bad">'+formatWhole(r.enemyPower)+' / '+formatWhole(r.enemyMax||r.enemyPower)+' ('+pct+'%)</span></div><div class="bar"><div class="fill bad" style="width:'+pct+'%;background:linear-gradient(90deg,#d55959,#ff8585)"></div></div><div class="storage-row"><span>Your Defense</span><span class="good">'+Math.round(getDefensePower(r.enemyUnits||{}))+'</span></div>'+matchRows+stolenRows+'<div class="storage-row"><span>Battle Rounds</span><span>'+(r.round||0)+'</span></div><div class="storage-row"><span>Available Fighters</span><span>'+(rf.military+rf.civilians)+'</span></div>'+lossMsg+'<div class="box-sub">Opening this response pauses further theft.</div>'+conscriptControls+'<div class="rule"></div><div class="controls">'+fightControls+'<button class="mini-btn" data-raid="bribe" '+(tribute<=0?'disabled':'')+'>Pay Tribute ('+tribute+' Gold)</button><button class="mini-btn" data-raid="acceptLoss">Resolve Loss</button></div>');document.querySelectorAll('[data-conscript]').forEach(b=>b.onclick=()=>conscriptVillagers(b.dataset.conscript));document.querySelectorAll('[data-raid]').forEach(b=>b.onclick=()=>chooseRaidOption(b.dataset.raid));return}const b=getThreatBreakdown(),rows=b.items.filter(([,v])=>Math.abs(v)>.001).map(([name,v])=>'<div class="storage-row"><span>'+name+'</span><span class="'+(v>=0?'bad':'good')+'">'+(v>=0?'+':'')+v.toFixed(3)+'/s</span></div>').join('');openInspector('Raid Threat','<div class="storage-row"><span>Threat</span><span>'+Math.round(game.threat)+'%</span></div><div class="storage-row"><span>Net Change</span><span class="'+(b.net>0?'bad':'good')+'">+'+b.net.toFixed(3)+'/s</span></div><div class="rule"></div>'+rows+'<div class="box-sub">Threat now balances village size, stored supplies, gold desirability, defenses, and faith reputation.</div>','Military')}
function renderThreat(){const active=raidPrereqMet()&&game.raidAwakened,relevant=active||game.raidIncoming;if($('overviewThreatMain'))$('overviewThreatMain').textContent=game.raidIncoming?'RESPOND':active?Math.round(game.threat)+'%':'Dormant';const el=$('overviewThreatBox');if(el){el.style.display=relevant?'':'none';el.classList.toggle('raid-flash',!!game.raidIncoming);el.onclick=showRaidPanel}}
function setRecruitOption(type,value){if(type==='amount'&&value==='custom'){const n=Math.max(0,Math.floor(Number(prompt('How many villagers do you want to hire at a time?',game.recruitOptions.customAmount||1))));if(!Number.isFinite(n)||n<=0)return;game.recruitOptions.customAmount=n}game.recruitOptions[type]=value;game.recruitOptions.openMenu=null;if(type==='job'&&!canHireJob(value))game.recruitOptions.job='idle';renderOverview()}
function toggleRecruitMenu(type){game.recruitOptions.openMenu=game.recruitOptions.openMenu===type?null:type;renderRecruitControls()}
function renderOverview(){syncPopulationAccounting();const m=getPopulationMetrics();if($('populationMain'))$('populationMain').textContent=game.population+' / '+game.housing;if($('happinessMain'))$('happinessMain').textContent=Math.round(getEffectiveHappiness())+'%';if($('fearMain'))$('fearMain').textContent=Math.round(getEffectiveFear())+'%';if($('villagerCost')){const n=selectedRecruitCount();$('villagerCost').textContent='Cost for '+(game.recruitOptions.amount==='max'?'Max':n)+': '+formatCost(scaledCost(recruitClassCost(),n))}if($('birthMain'))$('birthMain').textContent='+'+(getBirthRate()+m.migrationToTown/100).toFixed(2)+' /s';if($('lossMain'))$('lossMain').textContent='-'+(getMortalityRate()+m.migrationFromTown/100).toFixed(2)+' /s';renderRecruitControls();bindInfoButtons();renderThreat()}
function renderSeason(){const stage=getProgressionStage();if($('seasonMainTop'))$('seasonMainTop').textContent='Season: '+currentSeason();if($('seasonLinesTop'))$('seasonLinesTop').innerHTML='<div>Year '+game.year+' - Month '+game.month+' - Day '+game.day+'</div><div>'+stage.label+' - '+stage.focus+'</div>';if($('onlineTime'))$('onlineTime').textContent='Online Time: '+formatClock(game.time);if($('seasonEye'))$('seasonEye').onclick=e=>{e.stopPropagation();showSeasonDetails()}}
function renderEvents(){if($('eventsContent'))$('eventsContent').innerHTML=game.logs.map(e=>{const p=splitEventLog(e);return'<div class="event-item"><div class="event-time">'+escapeHtml(p.time)+'</div><div class="event-text">'+escapeHtml(p.body)+'</div></div>'}).join('')}
function renderStorage(){if(!$('storageContent'))return;applyBuildingEffects();$('storageContent').innerHTML=['food','wood','stone'].map(r=>'<div class="storage-row"><span>'+r.charAt(0).toUpperCase()+r.slice(1)+' Storage</span><span>'+formatWhole(game.resources[r])+'/'+formatWhole(game.storage[r])+'</span></div>').join('')}
function nextActionSuggestions(){const out=[],active=activeDisasterEntries();if(active.length){active.forEach(([k])=>out.push(disasterDefs[k].name+': '+disasterCounterText(k)));return out.slice(0,3)}if(game.population<50){out.push('Reach 50 population: keep food positive, build early storage, and assign a builder.');if(buildingCount('gatheringCenter')<1)out.push('Build a Gathering Center so early storage does not cap your clicks.')}else if(!buildingCount('workshop'))out.push('Build a Workshop to unlock upgrades and skilled progression.');else if(progressionAtLeast('hamlet')&&!buildingCount('farm'))out.push('Build Farms so food shifts from clicking into worker production.');else if(progressionAtLeast('village')&&!buildingCount('granary'))out.push('Build Granaries before pushing population harder.');else if(progressionAtLeast('smallTown')&&!game.hasMarket)out.push('Build a Market to unlock gold, trade, caravans, and mercenaries.');else if(raidPrereqMet()&&!buildingCount('barracks'))out.push('Raid risk is awakening. Build Barracks or prepare grunts and watch posts.');else if(game.hasMarket&&!Object.values(game.trade.routes||{}).some(Boolean))out.push('Open a trade route so gold income is not only local market trickle.');else out.push('Push the next era: expand housing, stabilize food, and convert obsolete buildings.');if(game.resources.food<game.population*3)out.push('Food reserve is thin. Buy food, add farmers, or use rationing before disaster hits.');if(getLandPressure()>0)out.push('Land is overcrowded. Conquer land or remove/convert old structures.');return out.slice(0,3)}
function renderEffects(){if(!$('effectsContent'))return;const labor=isTabUnlocked('Population')?'<div class="effect-row"><span>Labor Policy</span><span>'+game.policies.labor+'</span></div><div class="effect-row"><span>Who Works</span><span>'+workAgePolicyLabel(game.policies.workAge)+'</span></div>':'',stage=getSocialStage(),social=stage==='early'?'':'<div class="effect-row"><span>Crime</span><span class="bad">'+Math.round(game.crime)+'%</span></div><div class="effect-row"><span>Disorder</span><span class="bad">'+Math.round(game.disorder)+'%</span></div>',months=breakthroughMonthsLeft(),breakthrough=months>0?'<div class="effect-row"><span>Breakthrough</span><span class="good">-10% costs · '+months+' mo</span></div>':'',disasters=activeDisasterEntries().map(([k,t])=>'<div class="effect-row" title="'+disasterCounterText(k).replace(/"/g,'&quot;')+'"><span>'+disasterDefs[k].name+'</span><span class="bad">'+t+'s · '+Math.round(disasterCounterScore(k)*100)+'% counter</span></div><div class="box-sub always-info">'+disasterCounterText(k)+'</div>').join(''),suggestions='<div class="rule"></div>'+nextActionSuggestions().map(s=>'<div class="effect-row"><span>Next</span><span>'+s+'</span></div>').join(''),owned=ownedConquestCells().length,complete=completedConquestSectors(),expansion=owned?'<div class="effect-row"><span>Expansion</span><span class="good">+'+Math.round((getExpansionProductionMultiplier()-1)*100)+'% ('+owned+' areas, '+complete+' sectors)</span></div>':'';$('effectsContent').innerHTML=labor+breakthrough+disasters+expansion+'<div class="effect-row"><span>Fatigue</span><span class="bad">'+Math.round(game.fatigue)+'%</span></div>'+social+'<div class="effect-row"><span>Injuries</span><span class="bad">'+game.injuries+'</span></div>'+suggestions}
function getGrowthGuidance(){const m=getPopulationMetrics(),p=getJobProduction(),foodNet=p.food-getFoodConsumption()-getFoodSpoilage();if(activeDisasterEntries().length){const [k]=activeDisasterEntries()[0];return{label:'Counter '+disasterDefs[k].name,detail:disasterCounterText(k),target:'effectsContent'}}if(game.population<1)return{label:'Hire first villager',detail:'Gather food until you can hire one adult, then assign a builder.',target:'populationMain'};if(game.housing<=game.population)return{label:'Build housing',detail:'Queue shelter before hiring more people. Housing pressure blocks clean growth.',target:'populationMain'};if(foodNet<0)return{label:'Fix food income',detail:'Assign farmers or build food infrastructure before hiring more people.',target:'foodCard'};if(game.resources.food<game.population*5)return{label:'Raise food reserve',detail:'Keep at least five food per person so growth does not collapse during winter or disaster.',target:'foodCard'};if(!buildingCount('gatheringCenter')&&getProgressionStage().key==='thorp')return{label:'Build Gathering Center',detail:'This removes the early storage pinch and makes every click matter longer.',target:'landUsePanel'};if(game.jobs.builder<1)return{label:'Assign one builder',detail:'Builders unlock and fuel construction. Growth stalls without one active builder.',target:'workersContent'};if(progressionAtLeast('hamlet')&&!buildingCount('farm'))return{label:'Build a Farm',detail:'Farms shift food from clicking into scalable worker production.',target:'landUsePanel'};if(buildingCount('workshop')<1&&game.population>=50)return{label:'Build Workshop',detail:'Workshop unlocks upgrades, tools, skilled progression, and better labor growth.',target:'landUsePanel'};if(progressionAtLeast('village')&&!buildingCount('granary'))return{label:'Build Granary',detail:'Granaries protect food growth and unlock disaster resilience.',target:'landUsePanel'};if(game.hasMarket&&Object.values(game.trade.routes||{}).filter(Boolean).length<1)return{label:'Open a trade route',detail:'Trade routes convert progress into stable gold income.',target:'mainArea'};if(raidPrereqMet()&&!buildingCount('barracks'))return{label:'Prepare defense',detail:'Raid risk is awake. Build barracks or keep enough grunts and supplies ready.',target:'overviewThreatBox'};if(getLandPressure()>0)return{label:'Solve land pressure',detail:'Conquer land or convert/remove old buildings to restore growth efficiency.',target:'mainArea'};return{label:'Grow population',detail:'Food, housing, and builder capacity are stable. Hire toward the next era.',target:'populationMain'}}
function renderGrowthGuidance(){if(game.options.guidance===false)return'';const g=getGrowthGuidance();return'<div class="guidance-card" data-highlight-target="'+g.target+'" title="'+g.detail.replace(/"/g,'&quot;')+'"><div><b>Best Growth Move</b><span>'+g.label+'</span></div><div class="box-sub always-info">'+g.detail+'</div></div>'}
function applyGrowthHighlight(){document.querySelectorAll('.growth-highlight').forEach(el=>el.classList.remove('growth-highlight'));if(game.options.guidance===false)return;const g=getGrowthGuidance(),el=$(g.target);if(el)el.classList.add('growth-highlight')}
function eraRewardInfo(key=getProgressionStage().key){const map={thorp:{crisis:'Starvation',reward:'Reach Hamlet to unlock houses, workshops, wells, wood piles, paths, and early automation.',unlocks:['Hut','Gathering Center'],problem:'Can I feed and house everyone?',primary:'Food, wood, stone'},hamlet:{crisis:'Housing pressure',reward:'Reach Small Village to unlock farms, storage chains, taverns, and the first society layer.',unlocks:['House','Workshop','Well','Wood Pile','Forager Camp','Carpenter'],problem:'Can I grow without starving?',primary:'Food plus builder capacity'},village:{crisis:'Labor specialization',reward:'Medium Village deepens classes, storage chains, and policy choices.',unlocks:['Cottage','Farm','Granary','Lumberyard','Quarry','Tavern','Wall'],problem:'How do I specialize?',primary:'Food, storage, tools'},mediumVillage:{crisis:'Labor specialization',reward:'Big Village prepares the jump into markets, wealth, and administration.',unlocks:['School','Clinic','Bakery','Meeting Hall'],problem:'Can society stay organized?',primary:'Tools and knowledge'},bigVillage:{crisis:'Administration',reward:'Town unlocks market trade, gold, wealth pressure, and light crime.',unlocks:['Market','Roads','Trade Post','Town Hall'],problem:'Wealth creates social pressure.',primary:'Gold and trade routes'},smallTown:{crisis:'Crime and wealth',reward:'Fortified Town turns success into visible raid risk and defense planning.',unlocks:['Bank','Customs House','Courthouse'],problem:'Can wealth stay stable?',primary:'Gold, loyalty, order'},mediumTown:{crisis:'Crime and wealth',reward:'Big Town expands trade pressure before fortification.',unlocks:['Guild Hall','Merchant Guild'],problem:'Can specialization scale?',primary:'Gold and skilled labor'},bigTown:{crisis:'Crime and wealth',reward:'Fortified Town brings scouts, walls, raids, and military response.',unlocks:['Barracks','Watchtower','Armory'],problem:'Can the town defend success?',primary:'Defense and gold'},fortifiedTown:{crisis:'Raids',reward:'City unlocks conquest logistics, sappers, map expansion, and land pressure.',unlocks:['Training Grounds','Fortress','Arsenal'],problem:'Can I survive attention?',primary:'Military and land'},smallCity:{crisis:'Conquest logistics',reward:'Larger cities scale conquest and logistics rewards.',unlocks:['University','Foundry','Districts','Sappers'],problem:'Can expansion pay for itself?',primary:'Steel, knowledge, land'},mediumCity:{crisis:'Conquest logistics',reward:'Big City pushes toward governance complexity.',unlocks:['Sewer','Theater','Military District'],problem:'Can logistics keep up?',primary:'Steel and influence'},bigCity:{crisis:'Conquest logistics',reward:'Kingdom unlocks factions, doctrines, diplomacy, vassals, and advanced laws.',unlocks:['Senate','Embassy','Vassal Office'],problem:'Can expansion become rule?',primary:'Influence and authority'},smallKingdom:{crisis:'Governance complexity',reward:'Kingdom growth adds factions, religion, vassals, and diplomacy strain.',unlocks:['Doctrine depth','Vassals','Advanced laws'],problem:'Can I rule complexity?',primary:'Authority and faith'},mediumKingdom:{crisis:'Governance complexity',reward:'Large Kingdom tests whether your systems can rule at scale.',unlocks:['Grand Road Network','Imperial Mint'],problem:'Can empire-scale systems hold?',primary:'Authority, influence, gold'},largeKingdom:{crisis:'Governance complexity',reward:'Endgame: sustain authority, religion, diplomacy, and disaster resilience.',unlocks:['Imperial Palace','Empire governance'],problem:'Can the empire endure?',primary:'All advanced resources'}};return map[key]||map.thorp}
function renderWhatChangedPanel(key=getProgressionStage().key){const info=eraRewardInfo(key),unlocks=(info.unlocks||[]).map(x=>'<span class="mini-goal done">'+x+'</span>').join('');return'<div class="what-changed-panel"><div class="storage-row"><span>New Pressure</span><span>'+info.problem+'</span></div><div class="storage-row"><span>Resource Focus</span><span>'+info.primary+'</span></div><div class="storage-row"><span>Reward</span><span>'+info.reward+'</span></div><div class="controls">'+unlocks+'</div></div>'}
function showEraRewardPopup(oldKey,newStage){if(!$('resourceDetailOverlay'))return;const oldLabel=(PROGRESSION_STAGES.find(s=>s.key===oldKey)||FORTIFIED_STAGE||{}).label||oldKey;showModal('Milestone: '+newStage.label,'<div class="box-sub">Progress advanced from '+oldLabel+' to '+newStage.label+'. Costs are reduced by 10% for 2 in-game years.</div>'+renderWhatChangedPanel(newStage.key))}
function foodBackgrounded(){return progressionAtLeast('smallTown')&&!activeDisasterEntries().length}
function renderEraRewardBanner(){const stage=getProgressionStage(),info=eraRewardInfo(stage.key);return'<div class="era-reward-banner" data-ui-tip="'+info.reward.replace(/"/g,'&quot;')+'"><b>'+stage.label+' Crisis: '+info.crisis+'</b><span>'+info.reward+'</span>'+renderWhatChangedPanel(stage.key)+'</div>'}
function renderResourceEraPanel(){const stage=getProgressionStage(),info=eraRewardInfo(stage.key),background=foodBackgrounded()?'Food is backgrounded unless disaster hits.':'Food still matters every day.';return'<div class="effect-row"><span>Resource Era</span><span>'+info.primary+'</span></div><div class="effect-row"><span>Food Role</span><span class="'+(foodBackgrounded()?'good':'gold')+'">'+background+'</span></div>'}
function renderCrisisStrip(){const items=[];const p=getJobProduction(),foodNet=p.food-getFoodConsumption()-getFoodSpoilage();if(!foodBackgrounded()&&foodNet<0)items.push(['Food','bad','Losing '+formatRate(Math.abs(foodNet))+'/s']);if(game.housing<game.population)items.push(['Housing','bad',game.population-game.housing+' over']);if(game.raidIncoming)items.push(['Raid','bad','Respond now']);else if(game.raidAwakened&&game.threat>70)items.push(['Raid','bad',Math.round(game.threat)+'%']);activeDisasterEntries().forEach(([k,t])=>items.push([disasterDefs[k].name,'bad',t+'s']));if(!items.length)return'';return'<div class="crisis-strip">'+items.map(([l,k,v])=>'<span class="crisis-chip '+k+'"><b>'+l+'</b> '+v+'</span>').join('')+'</div>'}
function renderMiniGoals(){if(game.options.guidance===false||progressionAtLeast('village'))return'';const goals=[['Build 3 huts',buildingCount('hut')>=3,buildingCount('hut')+'/3'],['Assign 2 farmers',game.jobs.farmer>=2,game.jobs.farmer+'/2'],['Survive first winter',game.year>1&&game.month>=3,(game.year>1&&game.month>=3)?'1/1':'0/1'],['Reach 50 population',game.population>=50,game.population+'/50']];if(goals.every(([,done])=>done))return'';return'<div class="mini-goals">'+goals.map(([label,done,prog])=>'<span class="mini-goal '+(done?'done':'')+'">'+(done?'Done ':'')+label+' <b>'+prog+'</b></span>').join('')+'</div>'}
function renderEffectsEnhanced(){if(!$('effectsContent'))return;const labor=isTabUnlocked('Population')?'<div class="effect-row"><span>Labor Policy</span><span>'+game.policies.labor+'</span></div><div class="effect-row"><span>Who Works</span><span>'+workAgePolicyLabel(game.policies.workAge)+'</span></div>':'',stage=getSocialStage(),social=stage==='early'?'':'<div class="effect-row"><span>Crime</span><span class="bad">'+Math.round(game.crime)+'%</span></div><div class="effect-row"><span>Disorder</span><span class="bad">'+Math.round(game.disorder)+'%</span></div>',months=breakthroughMonthsLeft(),breakthrough=months>0?'<div class="effect-row"><span>Breakthrough</span><span class="good">-10% costs · '+months+' mo</span></div>':'',disasters=activeDisasterEntries().map(([k,t])=>'<div class="effect-row" title="'+disasterCounterText(k).replace(/"/g,'&quot;')+'"><span>'+disasterDefs[k].name+'</span><span class="bad">'+t+'s · '+Math.round(disasterCounterScore(k)*100)+'% counter</span></div><div class="box-sub always-info">'+disasterCounterText(k)+'</div>'+disasterChoiceHtml(k)).join(''),suggestions='<div class="rule"></div>'+nextActionSuggestions().map(s=>'<div class="effect-row"><span>Next</span><span>'+s+'</span></div>').join(''),owned=ownedConquestCells().length,complete=completedConquestSectors(),expansion=owned?'<div class="effect-row"><span>Expansion</span><span class="good">+'+Math.round((getExpansionProductionMultiplier()-1)*100)+'% ('+owned+' areas, '+complete+' sectors)</span></div>':'',forecast=renderDisasterForecast();$('effectsContent').innerHTML=renderCrisisStrip()+renderGrowthGuidance()+renderEraRewardBanner()+renderMiniGoals()+renderResourceEraPanel()+renderSynergyEffectsPanel()+labor+breakthrough+disasters+forecast+expansion+'<div class="effect-row"><span>Fatigue</span><span class="bad">'+Math.round(game.fatigue)+'%</span></div>'+social+'<div class="effect-row"><span>Injuries</span><span class="bad">'+game.injuries+'</span></div>'+suggestions;document.querySelectorAll('[data-disaster-choice]').forEach(b=>b.onclick=()=>chooseDisasterResponse(b.dataset.disasterKey,b.dataset.disasterChoice));applyGrowthHighlight()}
renderEffects=renderEffectsEnhanced;
function summaryRow(label,value,kind=''){return'<div class="storage-row"><span>'+label+'</span><span class="'+kind+'">'+value+'</span></div>'}
function renderSettlementSummary(){if(!$('summaryContent'))return;const m=getPopulationMetrics(),land=getLandStats(),p=getJobProduction(),foodNet=p.food-getFoodConsumption()-getFoodSpoilage(),queue=(game.buildQueue||[]).length,stage=getProgressionStage(),workers=getAssignedWorkers(),soc=getSocietyMetrics(),activeDisasters=activeDisasterEntries().length,tradeRoutes=Object.values(game.trade?.routes||{}).filter(Boolean).length,activeLaws=Object.values(game.laws||{}).filter(Boolean).length,owned=ownedConquestCells().length,complete=completedConquestSectors(),rows=[];rows.push(summaryRow('Era',stage.label+' - '+stage.focus));rows.push(summaryRow('Population',game.population+' / '+game.housing,game.population>game.housing?'bad':''));rows.push(summaryRow('Food Net',(foodNet>=0?'+':'')+formatRate(foodNet)+'/s',foodNet>=0?'good':'bad'));rows.push(summaryRow('Workers Assigned',workers));rows.push(summaryRow('Build Queue',queue+' project'+(queue===1?'':'s'),queue?'gold':'muted'));rows.push(summaryRow('Injuries',game.injuries,game.injuries?'bad':'good'));if(progressionAtLeast('hamlet')){rows.push(summaryRow('Stability',m.needs.overall+'%',m.needs.overall>=70?'good':m.needs.overall>=45?'gold':'bad'));rows.push(summaryRow('Land',formatWhole(land.used)+' / '+formatWhole(land.cap)+(land.over?' +'+formatWhole(land.over)+' over':''),land.over?'bad':''));if(game.population>=25||game.fatigue>0)rows.push(summaryRow('Fatigue',Math.round(game.fatigue)+'%',game.fatigue>40?'bad':game.fatigue>15?'gold':'muted'))}if(progressionAtLeast('village')){rows.push(summaryRow('Health',Math.round(soc.health)+'%',soc.health>=70?'good':soc.health>=45?'gold':'bad'));rows.push(summaryRow('Loyalty',Math.round(soc.loyalty)+'%',soc.loyalty>=65?'good':soc.loyalty>=40?'gold':'bad'));if(buildingCount('workshop')>0||buildingCount('school')>0)rows.push(summaryRow('Education',Math.round(soc.education)+'%',soc.education>=55?'good':'muted'));rows.push(summaryRow('Disasters',activeDisasters,activeDisasters?'bad':'muted'))}if(progressionAtLeast('mediumVillage')){rows.push(summaryRow('Crime',Math.round(game.crime)+'%',game.crime>45?'bad':game.crime>18?'gold':'muted'));rows.push(summaryRow('Disorder',Math.round(game.disorder)+'%',game.disorder>45?'bad':game.disorder>18?'gold':'muted'))}if(progressionAtLeast('smallTown')||game.hasMarket){rows.push(summaryRow('Gold Income','+'+formatRate(getTradeGoldIncome())+'/s','gold'));rows.push(summaryRow('Trade Routes',tradeRoutes));rows.push(summaryRow('Active Laws',activeLaws,activeLaws?'gold':'muted'))}if(getProgressionStage().key==='fortifiedTown'||game.raidAwakened||buildingCount('barracks')>0){rows.push(summaryRow('Raid Threat',game.raidIncoming?'RESPOND':(game.raidAwakened?Math.round(game.threat)+'%':'Dormant'),game.raidIncoming||game.threat>70?'bad':game.threat>35?'gold':'muted'));rows.push(summaryRow('Defense',Math.round(getDefensePower()),getDefensePower()>0?'good':'muted'))}if(progressionAtLeast('smallCity')||owned>0){rows.push(summaryRow('Held Areas',owned+' / sectors '+complete,owned?'good':'muted'));rows.push(summaryRow('Expansion Bonus','+'+Math.round((getExpansionProductionMultiplier()-1)*100)+'%',owned?'good':'muted'))}if(progressionAtLeast('smallKingdom')||buildingCount('temple')>0||buildingCount('shrine')>0){rows.push(summaryRow('Faith Income','+'+formatRate(getFaithProduction())+'/s','faith'));rows.push(summaryRow('Obedience',Math.round(soc.obedience)+'%',soc.obedience>=65?'good':soc.obedience>=40?'gold':'bad'));rows.push(summaryRow('Religion',game.policies.religion||game.religiousLaw||'neutral'))}let html=renderCrisisStrip()+renderGrowthGuidance()+rows.join('')+renderMiniGoals();$('summaryContent').innerHTML=html;applyGrowthHighlight()}
function lawEffectSummary(k){return{curfew:'-10 crime, +5 disorder, +6 fear, -5 happiness, slower births',policing:'-14 crime, -2 disorder, +4 fear, -2 happiness, -3% gold',taxRelief:'+7 happiness, +4% births, -6 disorder, -12% gold, -3% build speed',publicWorks:'+20% build speed, +2 happiness, -4 disorder, +2 crime, -8% gold'}[k]||k}
function renderActiveEffectsOnly(){if(!$('effectsContent'))return;const labor=isTabUnlocked('Population')?'<div class="effect-row"><span>Labor Policy</span><span>'+game.policies.labor+'</span></div><div class="effect-row"><span>Who Works</span><span>'+workAgePolicyLabel(game.policies.workAge)+'</span></div>':'',stage=getSocialStage(),social=stage==='early'?'':'<div class="effect-row"><span>Crime</span><span class="bad">'+Math.round(game.crime)+'%</span></div><div class="effect-row"><span>Disorder</span><span class="bad">'+Math.round(game.disorder)+'%</span></div>',months=breakthroughMonthsLeft(),breakthrough=months>0?'<div class="effect-row"><span>Breakthrough</span><span class="good">-10% costs - '+months+' mo</span></div>':'',disasters=activeDisasterEntries().map(([k,t])=>'<div class="effect-row" title="'+disasterCounterText(k).replace(/"/g,'&quot;')+'"><span>'+disasterDefs[k].name+'</span><span class="bad">'+t+'s - '+Math.round(disasterCounterScore(k)*100)+'% counter</span></div><div class="box-sub always-info">'+disasterCounterText(k)+'</div>'+disasterChoiceHtml(k)).join(''),owned=ownedConquestCells().length,complete=completedConquestSectors(),expansion=owned?'<div class="effect-row"><span>Expansion</span><span class="good">+'+Math.round((getExpansionProductionMultiplier()-1)*100)+'% ('+owned+' areas, '+complete+' sectors)</span></div>':'',forecast=renderDisasterForecast(),laws=Object.entries(game.laws||{}).filter(([,v])=>v).map(([k])=>'<div class="effect-row" title="'+lawEffectSummary(k)+'"><span>Law</span><span>'+k+' - '+lawEffectSummary(k)+'</span></div>').join('');$('effectsContent').innerHTML=breakthrough+disasters+forecast+expansion+renderResourceEraPanel()+renderSynergyEffectsPanel()+labor+laws+'<div class="effect-row"><span>Fatigue</span><span class="'+(game.fatigue?'bad':'muted')+'">'+Math.round(game.fatigue)+'%</span></div>'+social;document.querySelectorAll('[data-disaster-choice]').forEach(b=>b.onclick=()=>chooseDisasterResponse(b.dataset.disasterKey,b.dataset.disasterChoice))}
renderEffects=renderActiveEffectsOnly;
function getJobRows(){const p=getJobProduction(),b=buildingCount('barracks')>0;return[{key:'farmer',name:'Farmers',note:'+'+formatNum(p.food)+' food/s',show:true},{key:'woodcutter',name:'Woodcutters',note:'+'+formatNum(p.wood)+' wood/s',show:true},{key:'miner',name:'Miners',note:'+'+formatNum(p.stone)+' stone/s',show:true},{key:'builder',name:'Builders',note:'Build speed +'+Math.round(p.build*100)+'%',show:true},{key:'priest',name:'Priests',note:'+'+formatNum(p.faith)+' faith/s',show:buildingCount('shrine')>0},{key:'grunt',name:'Grunts',note:'Emergency fighters, half as strong as soldiers',show:!b&&earlyRaidConditionMet()},{key:'guard',name:'Guards',note:'Security, crime control, defense',show:b},{key:'soldier',name:'Soldiers',note:'Frontline defense power',show:b},{key:'archer',name:'Archers',note:'Ranged defense power',show:b},{key:'scout',name:'Scouts',note:'Scout targets and reduce threat',show:b},{key:'sapper',name:'Sappers',note:'Break enemy walls during conquest',show:b},{key:'medic',name:'Medics',note:'Heal injuries faster',show:b}]}
function getJobAgeBreakdown(job){ensureJobAges();if(game.jobAges?.[job])return Object.assign({adults:0,children:0,elders:0},game.jobAges[job]);const e=getWorkAgeEligibility(),pool=getWorkforceCapacity(),out={adults:0,children:0,elders:0},order=['medic','sapper','scout','archer','soldier','guard','grunt','priest','builder','miner','woodcutter','farmer'];let adults=pool.adults,elders=e.elders?pool.elders:0,children=e.children?pool.children:0;for(const k of order){let need=game.jobs[k]||0,used={adults:0,elders:0,children:0},take=Math.min(adults,need);used.adults=take;adults-=take;need-=take;take=Math.min(elders,need);used.elders=take;elders-=take;need-=take;take=Math.min(children,need);used.children=take;children-=take;need-=take;if(k===job)return used}return out}
function classKeys(){return['peasants','skilled','elites']}
function ensureClassJobs(){const keys=Object.keys(game.jobs);if(!game.classJobs)game.classJobs={};keys.forEach(job=>{if(!game.classJobs[job])game.classJobs[job]={};classKeys().forEach(c=>{if(!Number.isFinite(game.classJobs[job][c]))game.classJobs[job][c]=0})});const hasTracked=keys.some(j=>classKeys().some(c=>(game.classJobs[j]?.[c]||0)>0));if(!hasTracked&&keys.some(j=>(game.jobs[j]||0)>0)){const total=Math.max(1,Object.values(game.classes).reduce((a,v)=>a+(v||0),0));keys.forEach(job=>{let count=game.jobs[job]||0,skilled=Math.min(count,Math.round(count*((game.classes.skilled||0)/total))),elites=Math.min(count-skilled,Math.round(count*((game.classes.elites||0)/total)));game.classJobs[job].skilled=skilled;game.classJobs[job].elites=elites;game.classJobs[job].peasants=Math.max(0,count-skilled-elites)})}keys.forEach(job=>{const sum=classKeys().reduce((a,c)=>a+(game.classJobs[job][c]||0),0),target=game.jobs[job]||0;if(sum<target)game.classJobs[job].peasants+=target-sum;if(sum>target){let over=sum-target;['elites','skilled','peasants'].forEach(c=>{const take=Math.min(over,game.classJobs[job][c]||0);game.classJobs[job][c]-=take;over-=take})}});return game.classJobs}
function ensureJobAges(){const keys=Object.keys(game.jobs);game.jobAges=game.jobAges||{};keys.forEach(job=>{game.jobAges[job]=Object.assign({adults:0,children:0,elders:0},game.jobAges[job]||{})});const hasTracked=keys.some(j=>['adults','children','elders'].some(a=>(game.jobAges[j]?.[a]||0)>0));if(!hasTracked){keys.forEach(job=>{game.jobAges[job].adults=game.jobs[job]||0})}keys.forEach(job=>{const sum=(game.jobAges[job].adults||0)+(game.jobAges[job].children||0)+(game.jobAges[job].elders||0),target=game.jobs[job]||0;if(sum<target)game.jobAges[job].adults+=target-sum;if(sum>target){let over=sum-target;['children','elders','adults'].forEach(a=>{const take=Math.min(over,game.jobAges[job][a]||0);game.jobAges[job][a]-=take;over-=take})}});return game.jobAges}
function getJobClassBreakdown(job){ensureClassJobs();return{peasants:game.classJobs[job]?.peasants||0,skilled:game.classJobs[job]?.skilled||0,elites:game.classJobs[job]?.elites||0}}
function canUseClass(c){return c==='peasants'||c==='skilled'&&buildingCount('workshop')>0||c==='elites'&&eliteUnlocked()}
function moveClassBetweenJobs(from,to,c,amount){ensureClassJobs();if(!canUseClass(c)||!game.classJobs[from]||!game.classJobs[to])return 0;const moved=Math.min(Math.max(0,amount),game.classJobs[from][c]||0);if(moved<=0)return 0;game.classJobs[from][c]-=moved;game.classJobs[to][c]+=moved;game.jobs[from]=Math.max(0,(game.jobs[from]||0)-moved);game.jobs[to]=(game.jobs[to]||0)+moved;return moved}
function moveAnyClasses(from,to,amount){ensureClassJobs();let left=Math.max(0,amount),moved=0;for(const c of classKeys()){if(left<=0)break;const n=moveClassBetweenJobs(from,to,c,left);moved+=n;left-=n}return moved}
function assignJobClass(job,c,amount){syncPopulationAccounting();if(!Object.prototype.hasOwnProperty.call(game.jobs,job)||job==='idle')return;if(amount==='max')amount=game.classJobs?.idle?.[c]||0;if(amount==='-max')amount=-(game.classJobs?.[job]?.[c]||0);amount=Number(amount);if(!Number.isFinite(amount)||amount===0)return;if(job==='builder'&&amount<0)game.builderAutoReplace=false;if(job==='builder'&&amount>0)game.builderAutoReplace=true;let moved=0;if(amount>0){const age=game.jobAssignAge||'adults',idle=getIdleAgeCounts();moved=assignWorkerRecords(game,{from:'idle',to:job,age,classType:c,count:Math.min(amount,idle[age]||0)})}else{moved=assignWorkerRecords(game,{from:job,to:'idle',classType:c,count:Math.abs(amount)})}if(moved>0)game.logs.unshift(eventStamp()+' Moved '+moved+' '+c+' '+(amount>0?'to ':'from ')+job+'.');game.patrols=clamp(game.patrols,0,game.jobs.guard+game.jobs.scout);refreshAll();showJobDetails(job)}
function classControlRows(job){const cls=getJobClassBreakdown(job),idle=getJobClassBreakdown('idle'),row=(c,label,unlocked,lock)=>unlocked?'<div class="storage-row"><span>'+label+'</span><span>'+cls[c]+' assigned / '+idle[c]+' idle</span></div><div class="controls"><button class="mini-btn" data-job-class="'+c+'" data-class-amount="-1">-1</button><button class="mini-btn" data-job-class="'+c+'" data-class-amount="-max">-Max</button><button class="mini-btn" data-job-class="'+c+'" data-class-amount="1">+1</button><button class="mini-btn" data-job-class="'+c+'" data-class-amount="5">+5</button><button class="mini-btn" data-job-class="'+c+'" data-class-amount="max">+Max</button></div>':'<div class="storage-row"><span>Undiscovered Class</span><span class="muted">'+lock+'</span></div>';return row('peasants','Peasants',true,'')+row('skilled','Skilled Workers',buildingCount('workshop')>0,'Build Workshop')+row('elites','Elites',eliteUnlocked(),'Build Mansion')}
function showJobDetails(job){ensureClassJobs();const row=getJobRows().find(j=>j.key===job),age=getJobAgeBreakdown(job),count=game.jobs[job]||0,eligible=getWorkAgeEligibility();if(!row)return;showModal(row.name+' Details','<div class="storage-row"><span>Assigned</span><span>'+count+'</span></div><div class="storage-row"><span>Current Output</span><span class="good">'+row.note+'</span></div><div class="storage-row"><span>Who Works Policy</span><span>'+workAgePolicyLabel(game.policies.workAge)+'</span></div><div class="rule"></div><div class="storage-row"><span>Adults Working</span><span>'+age.adults+'</span></div><div class="storage-row"><span>Children Working</span><span>'+age.children+(eligible.children?'':' (not eligible)')+'</span></div><div class="storage-row"><span>Elders Working</span><span>'+age.elders+(eligible.elders?'':' (not eligible)')+'</span></div><div class="rule"></div>'+jobSynergyDetails(job)+'<div class="rule"></div>'+classControlRows(job)+'<div class="box-sub">Use these controls to move specific classes between idle labor and this job.</div>');document.querySelectorAll('[data-job-class][data-class-amount]').forEach(btn=>btn.onclick=()=>assignJobClass(job,btn.dataset.jobClass,btn.dataset.classAmount))}
let lastModalFocus=null;
function closeModal(){const overlay=$('resourceDetailOverlay');if(!overlay)return;overlay.classList.remove('show');if(lastModalFocus&&document.contains(lastModalFocus))lastModalFocus.focus();lastModalFocus=null}
function showModal(title,html){const overlay=$('resourceDetailOverlay'),modal=overlay?.querySelector('.detail-modal');lastModalFocus=document.activeElement;$('resourceDetailTitle').textContent=title;$('resourceDetailBody').innerHTML=html;overlay.classList.add('show');setTimeout(()=>{const first=modal?.querySelector('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])');(first||modal)?.focus()},0)}
function trapModalFocus(e){const overlay=$('resourceDetailOverlay');if(!overlay?.classList.contains('show'))return;if(e.key==='Escape'){e.preventDefault();closeModal();return}if(e.key!=='Tab')return;const modal=overlay.querySelector('.detail-modal'),items=Array.from(modal.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')).filter(el=>!el.disabled&&el.offsetParent!==null);if(!items.length){e.preventDefault();modal.focus();return}const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}
function showResourceDetails(type){const names=Object.assign({food:'Food',wood:'Wood',stone:'Stone',gold:'Gold',faith:'Faith'},Object.fromEntries(Object.entries(resourceDefs).map(([k,d])=>[k,d.name]))),p=getJobProduction(),use=getFoodConsumption(),spoil=getFoodSpoilage(),goldRate=getTradeGoldIncome(),extraRate=resourceDefs[type]?getProgressionResourceIncome(type):0,rates={food:p.food-use-spoil,wood:p.wood,stone:p.stone,gold:goldRate,faith:p.faith},prod={food:p.food,wood:p.wood,stone:p.stone,gold:goldRate,faith:p.faith},rateText=v=>type==='gold'||resourceDefs[type]?formatRate(v):formatNum(v),queue=buildQueueResourceTotals()[type]||{needed:0,paid:0,demolish:0};if(resourceDefs[type]){rates[type]=extraRate;prod[type]=extraRate}let extra='';if(type==='food')extra='<div class="storage-row"><span>Produced</span><span class="good">+'+formatNum(p.food)+'/s</span></div><div class="storage-row"><span>Consumed</span><span class="bad">-'+formatNum(use)+'/s</span></div><div class="storage-row"><span>Spoilage</span><span class="bad">-'+formatNum(spoil)+'/s</span></div><div class="box-sub">Food is the main pressure early, then infrastructure and trade reduce its importance. Disasters can still make it matter.</div>';else extra='<div class="storage-row"><span>Produced</span><span class="good">+'+rateText(prod[type]||0)+'/s</span></div>'+(resourceDefs[type]?'<div class="box-sub">'+resourceDefs[type].desc+'</div>':'');const cap=hasInfiniteStorage(type)?'Infinite':formatWhole(game.storage[type]),full=hasInfiniteStorage(type)?'':'<div class="storage-row"><span>Storage Full</span><span>'+Math.floor((game.resources[type]||0)/Math.max(1,game.storage[type]||1)*100)+'%</span></div>',queueRows='<div class="rule"></div><div class="storage-row"><span>Queued Build Need</span><span>'+formatWhole(queue.needed||0)+'</span></div><div class="storage-row"><span>Already Used In Queue</span><span>'+formatWhole(queue.paid||0)+'</span></div>'+(queue.demolish?'<div class="storage-row"><span>Demolition Left</span><span>'+formatWhole(queue.demolish)+'</span></div>':'');showModal((names[type]||type)+' Details','<div class="storage-row"><span>Stored</span><span>'+formatWhole(game.resources[type])+'/'+cap+'</span></div><div class="storage-row"><span>Net Rate</span><span class="'+((rates[type]||0)>=0?'good':'bad')+'">'+((rates[type]||0)>=0?'+':'')+rateText(rates[type]||0)+'/s</span></div>'+extra+full+queueRows)}
function detailSection(title,html,open=true){return'<details '+(open?'open':'')+'><summary>'+title+'</summary><div class="detail-body">'+html+'</div></details>'}
function foodConsumptionBreakdown(){const adultUse=BALANCE.population.adultFoodUse,childUse=adultUse*BALANCE.population.childFoodRatio,elderUse=adultUse*BALANCE.population.elderFoodRatio,adults=game.ages.adults||0,children=game.ages.children||0,elders=game.ages.elders||0,untracked=Math.max(0,game.population-adults-children-elders),ageBase=adults*adultUse+children*childUse+elders*elderUse+untracked*adultUse,policy=getPolicyEffects().foodUse+getWorkAgePolicyEffects().foodUse,stage=getStageBalance().foodUse,elite=getClassEffects().eliteFoodUse,reduction=clamp((game.modifiers.foodUseReduction||0)+buildingCount('bakery')*.035,0,.55);return'<div class="storage-row"><span>Overall Consumption</span><span class="bad">'+formatNum(getFoodConsumption())+'/s</span></div><div class="rule"></div><div class="storage-row"><span>Adults</span><span>'+adults+' x '+formatNum(adultUse)+' = '+formatNum(adults*adultUse)+'/s</span></div><div class="storage-row"><span>Children</span><span>'+children+' x '+formatNum(childUse)+' = '+formatNum(children*childUse)+'/s</span></div><div class="storage-row"><span>Elders</span><span>'+elders+' x '+formatNum(elderUse)+' = '+formatNum(elders*elderUse)+'/s</span></div><div class="storage-row"><span>Untracked Adults</span><span>'+untracked+' x '+formatNum(adultUse)+' = '+formatNum(untracked*adultUse)+'/s</span></div><div class="rule"></div><div class="storage-row"><span>Age Base</span><span>'+formatNum(ageBase)+'/s</span></div><div class="storage-row"><span>Policy Multiplier</span><span>'+formatNum(policy)+'x</span></div><div class="storage-row"><span>Stage Multiplier</span><span>'+formatNum(stage)+'x</span></div><div class="storage-row"><span>Elite Extra Use</span><span>'+formatNum(elite)+'/s</span></div><div class="storage-row"><span>Bakery/Upgrade Reduction</span><span class="good">-'+Math.round(reduction*100)+'%</span></div>'}
showResourceDetails=function(type){const names=Object.assign({food:'Food',wood:'Wood',stone:'Stone',gold:'Gold',faith:'Faith'},Object.fromEntries(Object.entries(resourceDefs).map(([k,d])=>[k,d.name]))),p=getJobProduction(),gold=getTradeGoldBreakdown(),queue=buildQueueResourceTotals()[type]||{needed:0,paid:0,demolish:0},cap=hasInfiniteStorage(type)?'Infinite':formatWhole(game.storage[type]),stored='<div class="storage-row"><span>Stored</span><span>'+formatWhole(game.resources[type])+'/'+cap+'</span></div>'+(hasInfiniteStorage(type)?'':'<div class="storage-row"><span>Storage Full</span><span>'+Math.floor((game.resources[type]||0)/Math.max(1,game.storage[type]||1)*100)+'%</span></div>'),queueRows='<div class="storage-row"><span>Queued Build Need</span><span>'+formatWhole(queue.needed||0)+'</span></div><div class="storage-row"><span>Already Used In Queue</span><span>'+formatWhole(queue.paid||0)+'</span></div>'+(queue.demolish?'<div class="storage-row"><span>Demolition Left</span><span>'+formatWhole(queue.demolish)+'</span></div>':''),prodRows=type==='food'?'<div class="storage-row"><span>Farmer + Infrastructure</span><span class="good">+'+formatNum(p.food)+'/s</span></div><div class="storage-row"><span>Spoilage</span><span class="bad">-'+formatNum(getFoodSpoilage())+'/s</span></div>':type==='wood'?'<div class="storage-row"><span>Woodcutters</span><span class="good">+'+formatNum(p.wood)+'/s</span></div>':type==='stone'?'<div class="storage-row"><span>Miners</span><span class="good">+'+formatNum(p.stone)+'/s</span></div>':type==='faith'?'<div class="storage-row"><span>Priests, Shrines, Temples</span><span class="good">+'+formatNum(p.faith)+'/s</span></div>':type==='gold'?'<div class="storage-row"><span>Market</span><span>'+formatRate(gold.market)+'/s</span></div><div class="storage-row"><span>Warehouse</span><span>'+formatRate(gold.warehouse)+'/s</span></div><div class="storage-row"><span>Routes</span><span>'+formatRate(gold.routes)+'/s</span></div><div class="storage-row"><span>Faith Economy</span><span>'+formatRate(gold.faith)+'/s</span></div>':resourceDefs[type]?'<div class="storage-row"><span>'+resourceDefs[type].desc+'</span><span class="good">+'+formatRate(getProgressionResourceIncome(type))+'/s</span></div>':'';let html=detailSection('Storage',stored,true)+detailSection('Production',prodRows,true);if(type==='food')html+=detailSection('Consumption Breakdown',foodConsumptionBreakdown(),true);html+=detailSection('Build Queue Use',queueRows,true);openInspector((names[type]||type)+' Details',html,'Resource')}
function showPopulationDetails(){const m=getPopulationMetrics();openInspector('Population Details','<div class="storage-row"><span>Total Population</span><span>'+game.population+'</span></div><div class="storage-row"><span>Housing</span><span>'+game.population+'/'+game.housing+'</span></div><div class="storage-row"><span>Idle Adults</span><span>'+game.jobs.idle+'</span></div><div class="storage-row"><span>Idle Children</span><span>'+(game.ages.children||0)+'</span></div><div class="storage-row"><span>Idle Elders</span><span>'+(game.ages.elders||0)+'</span></div><div class="storage-row"><span>Birth / Migration In</span><span class="good">+'+(getBirthRate()+m.migrationToTown/100).toFixed(2)+'/s</span></div><div class="storage-row"><span>Mortality / Migration Out</span><span class="bad">-'+(getMortalityRate()+m.migrationFromTown/100).toFixed(2)+'/s</span></div><div class="storage-row"><span>Food Need</span><span>'+m.needs.food+'%</span></div><div class="storage-row"><span>Housing Need</span><span>'+m.needs.housing+'%</span></div><div class="storage-row"><span>Overall Stability</span><span>'+m.needs.overall+'%</span></div>','Settlement')}
function bindInfoButtons(){document.querySelectorAll('[data-resource-eye]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();showResourceDetails(btn.dataset.resourceEye)});if($('populationEye'))$('populationEye').onclick=e=>{e.stopPropagation();showPopulationDetails()};if($('seasonEye'))$('seasonEye').onclick=e=>{e.stopPropagation();showSeasonDetails()};if($('happinessEye'))$('happinessEye').onclick=e=>{e.stopPropagation();showHappinessDetails()};if($('fearEye'))$('fearEye').onclick=e=>{e.stopPropagation();showFearDetails()}}
function showSeasonDetails(){const s=currentSeason(),sm=seasonModifiers();openInspector('Season Effects: '+s,'<div class="storage-row"><span>Current Season</span><span>'+s+'</span></div><div class="storage-row"><span>Season Type</span><span>'+sm.label+'</span></div><div class="storage-row"><span>Base Food Production</span><span class="'+(sm.production>=0?'good':'bad')+'">'+(sm.production>=0?'+':'')+(sm.production*100).toFixed(0)+'%</span></div><div class="storage-row"><span>Food Use Modifier</span><span class="'+(sm.foodUse<=0?'good':'bad')+'">'+(sm.foodUse>=0?'+':'')+(sm.foodUse*100).toFixed(0)+'%</span></div><div class="box-sub">'+sm.desc+'</div>','Calendar')}
function showHappinessDetails(){const m=getPopulationMetrics();openInspector('Happiness Effects','<div class="storage-row"><span>Base Happiness</span><span>'+game.happiness+'%</span></div><div class="storage-row"><span>Effective Happiness</span><span>'+Math.round(getEffectiveHappiness())+'%</span></div><div class="storage-row"><span>Growth Impact</span><span class="good">+'+(getBirthRate()+m.migrationToTown/100).toFixed(2)+'/s</span></div><div class="box-sub">Higher happiness improves growth, migration, and stability.</div>','Well-Being')}
function showFearDetails(){const m=getPopulationMetrics(),stage=getSocialStage(),note=stage==='early'?'<div class="box-sub">Crime and disorder are hidden until 50 population. The full social system unlocks at 100 population.</div>':stage==='mid'?'<div class="box-sub">Crime and disorder are emerging lightly. The full system unlocks at 100 population.</div>':'<div class="box-sub">Late game social pressure is fully dynamic and reacts to fear, religion, military, and laws.</div>',rows=stage==='early'?'':'<div class="storage-row"><span>Crime Pressure</span><span class="bad">'+m.crimePressure+'%</span></div><div class="storage-row"><span>Disorder Pressure</span><span class="bad">'+m.disorderPressure+'%</span></div>';openInspector('Fear Effects','<div class="storage-row"><span>Base Fear</span><span>'+game.fear+'%</span></div><div class="storage-row"><span>Effective Fear</span><span>'+Math.round(getEffectiveFear())+'%</span></div><div class="storage-row"><span>Social Stage</span><span>'+stage+'</span></div>'+rows+note,'Well-Being')}
function buildingCategory(k){const map={hut:'Housing & Population',house:'Housing & Population',cottage:'Housing & Population',mansion:'Housing & Population',familyPlot:'Housing & Population',gatheringCenter:'Storage',woodPile:'Storage',storehouse:'Storage',smokehouse:'Food',well:'Infrastructure',footpath:'Infrastructure',foragerCamp:'Food',huntingLodge:'Food',fishery:'Food',mill:'Food',farm:'Food',granary:'Storage',lumberyard:'Storage',quarry:'Storage',warehouse:'Storage',market:'Trade & Gold',tradePost:'Trade & Gold',bank:'Trade & Gold',customsHouse:'Trade & Gold',taxOffice:'Trade & Gold',merchantGuild:'Trade & Gold',tradeDistrict:'Trade & Gold',imperialMint:'Trade & Gold',roads:'Trade & Gold',tavern:'Happiness & Society',bakery:'Happiness & Society',commons:'Happiness & Society',theater:'Happiness & Society',herbalist:'Happiness & Society',meetingHall:'Happiness & Society',shrine:'Faith & Religion',chapel:'Faith & Religion',temple:'Faith & Religion',barracks:'Military & Defense',militiaYard:'Military & Defense',watchPost:'Military & Defense',palisade:'Military & Defense',militaryDistrict:'Military & Defense',arsenal:'Military & Defense',armory:'Military & Defense',trainingGround:'Military & Defense',fortress:'Military & Defense',wall:'Military & Defense',watchtower:'Military & Defense',workshop:'Infrastructure',carpenter:'Infrastructure',charcoalPit:'Infrastructure',blacksmith:'Infrastructure',school:'Infrastructure',clinic:'Infrastructure',sewer:'Infrastructure',townHall:'Infrastructure',guildHall:'Infrastructure',university:'Infrastructure',foundry:'Infrastructure',foodWorkshop:'Infrastructure',woodWorkshop:'Infrastructure',stoneWorkshop:'Infrastructure',goldWorkshop:'Infrastructure',faithWorkshop:'Infrastructure',grandRoadNetwork:'Infrastructure',courthouse:'Governance',jail:'Governance',senate:'Governance',vassalOffice:'Governance',embassy:'Governance',censusBureau:'Governance',imperialPalace:'Governance'};return map[k]||'Infrastructure'}
function buildingObsolete(k){return(k==='hut'&&progressionAtLeast('village'))||(k==='palisade'&&progressionAtLeast('village'))||(['gatheringCenter','woodPile','foragerCamp','smokehouse','familyPlot'].includes(k)&&progressionAtLeast('mediumVillage'))||(['well','huntingLodge','watchPost','footpath'].includes(k)&&progressionAtLeast('smallTown'))||(['storehouse'].includes(k)&&progressionAtLeast('bigVillage'))||(['charcoalPit','house','carpenter'].includes(k)&&progressionAtLeast('smallCity'))}
function destroyBuilding(k){if(!buildingDefs[k]||buildingCount(k)<=0)return;const cost=buildingDefs[k].removeCost||{wood:1};game.buildQueue=game.buildQueue||[];game.buildQueue.push({id:Date.now()+Math.random(),key:k,type:'remove',cost,paid:Object.fromEntries(Object.entries(cost).map(([r,a])=>[r,a]))});game.logs.unshift(eventStamp()+' Queued demolition: '+buildingDefs[k].name+'. Builders will dismantle it over time.');refreshAll();showLandUseDetails();if(activeTab==='Buildings')renderBuildingsTab()}
function showLandUseDetails(){const land=getLandStats(),built=Object.entries(buildingDefs).filter(([k])=>buildingCount(k)>0);const rows=built.map(([k,d])=>'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+d.name+'</span></div><div>'+buildingCount(k)+' built</div></div><div class="box-sub">'+d.desc+' '+d.effects+'</div><div class="storage-row"><span>Land Each</span><span>'+(buildingLand[k]??1)+'</span></div><div class="controls"><button class="mini-btn" data-destroy-building="'+k+'" title="Queue demolition for this building. Builders reduce the demolition bar until it reaches zero.">Destroy 1</button></div></div>').join('')||'<div class="box-sub">No buildings have been built yet.</div>';showModal('Land Use','<div class="storage-row"><span>Land Used</span><span>'+land.used+' / '+land.cap+'</span></div><div class="storage-row"><span>Overcrowding</span><span class="'+(land.over?'bad':'good')+'">'+land.over+'</span></div><div class="box-sub">Destroying a building now goes through the build queue. The bar drains down as builders dismantle it.</div><div class="rule"></div>'+rows);document.querySelectorAll('[data-destroy-building]').forEach(b=>b.onclick=()=>destroyBuilding(b.dataset.destroyBuilding))}
function ensureUiState(){game.ui=game.ui||{};game.ui.collapsed=game.ui.collapsed||{};game.ui.collapsed.buildings=game.ui.collapsed.buildings||{};game.ui.collapsed.upgrades=game.ui.collapsed.upgrades||{};game.ui.collapsed.population=game.ui.collapsed.population||{}}
function isPanelCollapsed(scope,key){ensureUiState();return !!game.ui.collapsed[scope]?.[key]}
function togglePanelCollapsed(scope,key){ensureUiState();game.ui.collapsed[scope][key]=!game.ui.collapsed[scope][key];if(activeTab==='Buildings')renderBuildingsTab();else if(activeTab==='Upgrades')renderUpgradesTab();else if(activeTab==='Population')renderPopulationTab()}
function panelHtml(scope,key,title,content,extraClass=''){const collapsed=isPanelCollapsed(scope,key),safeTitle=String(title).replace(/"/g,'&quot;');return'<div class="panel '+extraClass+(collapsed?' collapsed-panel':'')+'"><h3><button class="panel-toggle" data-collapse-scope="'+scope+'" data-collapse-key="'+key+'" aria-label="Toggle '+safeTitle+'" title="Collapse or expand this box">'+(collapsed?'+':'-')+'</button><span class="panel-title">'+title+'</span></h3><div class="content" '+(collapsed?'style="display:none"':'')+'>'+content+'</div></div>'}
function bindCollapseToggles(root=document){root.querySelectorAll('[data-collapse-scope][data-collapse-key]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();togglePanelCollapsed(btn.dataset.collapseScope,btn.dataset.collapseKey)})}
function renderBuildingsTab(){activeTab='Buildings';game.progression.buildingsUnlocked=true;$('mainArea').classList.remove('population-mode');$('mainArea').classList.add('buildings-mode','masonry-mode');const land=getLandStats(),hasBuilder=game.jobs.builder>=1,landPanel='<div class="panel raid-threat-clickable" id="landUsePanel"><h3><span class="panel-title">Land Use</span></h3><div class="content"><div class="storage-row"><span>Settlement Age</span><span>'+getSettlementAge()+'</span></div><div class="storage-row"><span>Active Builders</span><span class="'+(hasBuilder?'good':'bad')+'">'+game.jobs.builder+'</span></div><div class="storage-row"><span>Land Used</span><span>'+land.used+' / '+land.cap+'</span></div><div class="storage-row"><span>Land Overcrowding</span><span class="'+(land.over?'bad':'good')+'">'+land.over+'</span></div><div class="box-sub always-info">Click this panel to inspect built structures or queue demolition.</div>'+renderBuildQueuePanel()+'</div></div>';const cats=['Housing & Population','Storage','Food','Trade & Gold','Faith & Religion','Military & Defense','Happiness & Society','Infrastructure','Governance'],filter=game.ui?.buildingFilter||'all';const visible=Object.entries(buildingDefs).filter(([k])=>(!buildingObsolete(k)||buildingCount(k)>0)&&(k!=='workshop'||buildingCount('workshop')<1)&&(buildingCategory(k)!=='Faith & Religion'||progressionAtLeast('village')||buildingCount(k)>0)&&(missingPrereqs(k).length===0||buildingCount(k)>0));const sections=cats.filter(cat=>filter==='all'||filter===cat).map(cat=>{const rows=visible.filter(([k])=>buildingCategory(k)===cat).map(([k,d])=>{const cost=getQueuedBuildingCost(k),pr=missingPrereqs(k),canBuild=hasBuilder&&pr.length===0&&!buildingObsolete(k),label=!hasBuilder?'Need Builder':buildingObsolete(k)?'Obsolete':pr.length?'Locked':'Queue',deep=buildingDeepDescription(k),conv=buildingConversions[k],convOk=canConvertBuilding(k),convCost=conv?conversionCost(k):null,showConv=conv&&conversionVisible(k),convertButton=showConv?'<button class="mini-btn" data-convert-building="'+k+'" '+(convOk?'':'disabled')+' title="Queue conversion into '+(buildingDefs[conv.to]?.name||conv.to)+'. Cost: '+formatCost(convCost||{})+'">'+conv.label+'</button>':'';return'<div class="building-card" title="'+deep.replace(/"/g,'&quot;')+'"><div class="building-title"><span>'+d.name+'</span><span>'+buildingCount(k)+(getQueuedBuildingCount(k)?' +'+getQueuedBuildingCount(k)+' queued':'')+'</span></div><div class="building-desc">'+d.desc+'</div><div class="building-effects">'+d.effects+'</div><div class="building-cost">Cost to complete: '+formatCost(cost)+' - Land '+(buildingLand[k]??1)+'</div>'+(buildingObsolete(k)?'<div class="building-cost muted">Obsolete in the current era. Existing copies still function, but new copies cannot be built.</div>':'')+(showConv?'<div class="building-cost good">Conversion: '+(buildingDefs[k]?.name||k)+' -> '+(buildingDefs[conv.to]?.name||conv.to)+' for '+formatCost(convCost||{})+'</div>':'')+(pr.length?'<div class="building-cost bad">Requires: '+pr.join(', ')+'</div>':'')+'<div class="building-actions"><button class="mini-btn" data-build="'+k+'" data-build-count="1" '+(canBuild?'':'disabled')+' title="Queue 1 '+d.name+'.">'+label+'</button><button class="mini-btn" data-build="'+k+'" data-build-count="10" '+(canBuild?'':'disabled')+' title="Queue 10 copies.">10x</button><button class="mini-btn" data-build="'+k+'" data-build-count="100" '+(canBuild?'':'disabled')+' title="Queue 100 copies.">100x</button><button class="mini-btn" data-build="'+k+'" data-build-count="max" '+(canBuild?'':'disabled')+' title="Queue as many as current resources can fully fund, capped at 100.">Max</button>'+convertButton+'</div></div>'}).join('');return rows?panelHtml('buildings',cat,cat,rows):''}).join('')||panelHtml('buildings','buildings-empty','Buildings','<div class="box-sub">No buildings in this category are currently visible.</div>');$('mainArea').innerHTML=landPanel+sections;applyMasonryLayout($('mainArea'));bindCollapseToggles($('mainArea'));document.querySelectorAll('[data-build]').forEach(b=>b.onclick=e=>{e.stopPropagation();buildBuilding(b.dataset.build,b.dataset.buildCount)});document.querySelectorAll('[data-convert-building]').forEach(b=>b.onclick=e=>{e.stopPropagation();convertBuilding(b.dataset.convertBuilding)});document.querySelectorAll('[data-cancel-build]').forEach(b=>b.onclick=e=>{e.stopPropagation();cancelBuildProject(b.dataset.cancelBuild)});document.querySelectorAll('[data-cancel-all-builds]').forEach(b=>b.onclick=e=>{e.stopPropagation();cancelAllBuildProjects()});document.querySelectorAll('[data-rush-build]').forEach(b=>b.onclick=e=>{e.stopPropagation();rushBuildProject(b.dataset.rushBuild,b.dataset.rushMode)});if($('landUsePanel'))$('landUsePanel').onclick=showLandUseDetails}
function buildingDeepDescription(k){const d=buildingDefs[k]||{};const details={hut:'+4 housing. Low land use. Best first shelter.',gatheringCenter:'+10 food, wood, and stone storage. Core thorp supply building.',smokehouse:'+10 food storage, passive food preservation, and less early spoilage through upgrades.',footpath:'+2% build production per path. Phases out once roads matter.',familyPlot:'+happiness and family growth support, but slightly increases food use.',house:'+8 housing. Houses reduce fatigue slightly once fatigue exists.',cottage:'+12 housing. Stronger family housing and stability.',mansion:'+20 housing. Unlocks elites and gold-tier society pressure.',well:'+health and +5 food storage. Helps early settlement health.',woodPile:'+15 wood storage for early construction pushes.',storehouse:'+20 food, wood, and stone storage before warehouse logistics.',foragerCamp:'+passive food. Useful before farms dominate food.',huntingLodge:'+passive food and early resilience.',fishery:'+passive food from water sources and a food production bonus.',mill:'+food production and passive grain processing. A key village food milestone.',carpenter:'+builder speed and wood economy.',charcoalPit:'+tools support and future steel chain support.',watchPost:'+1 defense and early raid warning without using land.',palisade:'+2 defense each, no land use, early threat reduction.',blacksmith:'+tools and construction output.',herbalist:'+health before clinics.',commons:'+loyalty, happiness, and civic stability.',meetingHall:'+loyalty and civic stability.',townHall:'+civic order and construction coordination for towns.',courthouse:'Reduces crime and disorder through formal justice.',jail:'Sharper crime control and obedience, but socially harsher than civic policies.',bank:'+gold income and better town wealth handling.',taxOffice:'+gold income from taxation with a small happiness cost.',customsHouse:'+trade route value and caravan economy.',merchantGuild:'+trade route value, gold, and market identity.',guildHall:'+skilled productivity and city specialization.',university:'+knowledge and education.',sewer:'+health, lower death pressure, and less city disorder.',theater:'+happiness, loyalty, culture, and influence.',foundry:'+steel and industrial output.',arsenal:'+defense, steel/tool output, and stronger sappers.',foodDistrict:'+city food logistics.',tradeDistrict:'+gold and influence from dense trade.',militaryDistrict:'+defense and conquest strength.',senate:'+loyalty and governance for empire factions.',vassalOffice:'+tribute from conquered land.',embassy:'+diplomacy, authority, and lower raid pressure.',censusBureau:'+knowledge, obedience, and governance efficiency.',grandRoadNetwork:'+trade and conquest logistics.',imperialMint:'+gold and imperial authority.',imperialPalace:'+authority, loyalty, and empire-scale control.',workshop:'Unlocks upgrades, tools income, skilled workers, and specialized workshops.',farm:'Improves farmer value and pushes food away from clicking.',granary:'+30 food storage and +0.1 food per harvest click.',lumberyard:'+25 wood storage and +0.1 wood per chop click.',quarry:'+25 stone storage and +0.1 stone per mine click.',market:'Unlocks gold, trade routes, caravans, exchange, and mercenaries.',barracks:'Unlocks trained military roles. Before this, only Grunts are available during threat.',shrine:'Unlocks faith and priests after Village stage.',temple:'Improves faith, doctrine, and religious stability.',wall:'+5 passive defense and no land use.',watchtower:'+3 defense, reduces threat, no land use.'};return (d.name||k)+': '+(details[k]||((d.desc||'')+' '+(d.effects||'')))}
function upgradeCost(u){if(!u.level)return applyCostMultiplier(u.cost);const c={};Object.entries(u.cost).forEach(([r,a])=>c[r]=Math.ceil(a*Math.pow(u.scaling||1.4,u.level)));return applyCostMultiplier(c)}
function upgradeCategory(k,u){const map={farmingEfficiency:'Food',fallSurplus:'Food',winterStores:'Food',granaryFarms:'Food',cropRotation:'Food',irrigationDitches:'Food',irrigationChannels:'Food',seedVaults:'Food',rootCellars:'Food',communalPlows:'Food',seedSelection:'Food',villageBakery:'Food',fishPonds:'Food',orchards:'Food',preservationSalt:'Food',windmill:'Food',cropCalendar:'Food',communalOvens:'Food',soilSurvey:'Food',beekeeping:'Food',expandedFields:'Food',cropRows:'Food',millstones:'Food',betterTools:'Wood',carpenterGuild:'Wood',masonGuild:'Stone',deepMines:'Stone',storageUpgrade:'Storage',sealedStorehouses:'Storage',marketWarehouse:'Storage',handBaskets:'Storage',fireKeptStores:'Storage',organizedLabor:'Labor & Population',comfortableHomes:'Labor & Population',apprenticeships:'Labor & Population',childhoodApprenticeship:'Labor & Population',fieldMedicine:'Labor & Population',healersHall:'Labor & Population',scribeSchools:'Labor & Population',villagePlanning:'Labor & Population',publicHygiene:'Labor & Population',townCharter:'Labor & Population',builderHauling:'Labor & Population',parallelCrews:'Labor & Population',foremanPlanning:'Labor & Population',kinshipLabor:'Labor & Population',timberFraming:'Labor & Population',apprenticeshipCharters:'Labor & Population',localHealers:'Labor & Population',civilRegistry:'Labor & Population',sanitationNetwork:'Labor & Population',districtPlanning:'Labor & Population',weaponQuality:'Military',armorTraining:'Military',battlefieldTactics:'Military',logistics:'Military',fortifiedWalls:'Military',militiaStandards:'Military',archeryRanges:'Military',armoredCompanies:'Military',fortressLogistics:'Military',veteranCadres:'Military',communalDefense:'Military',paidWatch:'Military',professionalArmy:'Military',stoneRoads:'Trade & Gold',merchantCharters:'Trade & Gold',pilgrimRoads:'Trade & Gold',tradeGuilds:'Trade & Gold',tradeScales:'Trade & Gold',caravanGuards:'Trade & Gold',lettersOfCredit:'Trade & Gold',coinStandards:'Trade & Gold',vassalTaxation:'Trade & Gold',grandLogistics:'Trade & Gold',monasticLedgers:'Faith & Religion',imperialLaw:'Faith & Religion',diplomaticCorps:'Faith & Religion'};return map[k]||(/faith|priest|monastic/i.test(k+u.name+u.desc)?'Faith & Religion':'General')}
const upgradeCategoryCore=upgradeCategory;
upgradeCategory=function(k,u){if(['grainReserves','fireBrigade','floodworks','quarantineWards','dragonWatch'].includes(k))return'Disaster';return upgradeCategoryCore(k,u)}
function isUpgradeOwned(u){return u.infinite?false:u.maxLevel?u.level>=u.maxLevel:!!u.purchased}
function renderUpgradeCard(k,u,ownedView=false){const cost=upgradeCost(u),owned=isUpgradeOwned(u),canBuy=!owned&&canAfford(cost),levelText=u.infinite?'Lv '+(u.level||0):u.maxLevel?'Lv '+(u.level||0)+'/'+u.maxLevel:owned?'Owned':formatCost(cost),state=owned?'Owned':canBuy?'Buy':'Need '+formatCost(missingCost(cost)),tip=(u.name+': '+u.desc+' Cost: '+formatCost(cost)+(u.unlockText?' Unlock: '+u.unlockText:'')).replace(/"/g,'&quot;');return'<div class="upgrade-row" title="'+tip+'"><div class="upgrade-top"><div class="upgrade-name"><span>'+u.name+'</span></div><div>'+levelText+'</div></div><div class="box-sub">'+u.desc+'</div>'+(ownedView?'<div class="muted">Purchased</div>':'<div class="controls"><button class="mini-btn" data-upgrade="'+k+'" '+(canBuy?'':'disabled')+' title="'+tip+'">'+state+'</button><span>'+formatCost(cost)+'</span></div>')+'</div>'}
function renderUpgradesList(){const el=$('upgradesContent');if(!el)return;const cats=['Food','Wood','Stone','Storage','Disaster','Labor & Population','Military','Trade & Gold','Faith & Religion','General'],visible=Object.entries(upgrades).filter(([,u])=>!(u.requires&&!u.requires())),available=visible.filter(([,u])=>!isUpgradeOwned(u)),purchased=visible.filter(([,u])=>isUpgradeOwned(u));const availableSection=available.length?cats.map(cat=>{const rows=available.filter(([k,u])=>upgradeCategory(k,u)===cat).map(([k,u])=>renderUpgradeCard(k,u,false)).join('');return rows?panelHtml('upgrades','available-'+cat,'Available Upgrades - '+cat,rows):''}).join(''):panelHtml('upgrades','available-empty','Available Upgrades','<div class="box-sub">None.</div>');const purchasedRows=purchased.map(([k,u])=>renderUpgradeCard(k,u,true)).join('');const purchasedSection=panelHtml('upgrades','purchased','Purchased Upgrades',purchasedRows||'<div class="box-sub">None.</div>');el.innerHTML=availableSection+purchasedSection;applyMasonryLayout(el);bindCollapseToggles(el);el.querySelectorAll('[data-upgrade]').forEach(b=>b.onclick=()=>buyUpgrade(b.dataset.upgrade))}
function renderUpgradesTab(){activeTab='Upgrades';$('mainArea').classList.remove('population-mode','buildings-mode');$('mainArea').classList.add('masonry-mode');$('mainArea').innerHTML='<div id="upgradesContent"></div>';renderUpgradesList()}
function renderInfinite(){renderUpgradesList()}
function buyUpgrade(k){const u=upgrades[k],cost=u?upgradeCost(u):null;if(!u||(u.requires&&!u.requires())||(!u.infinite&&u.maxLevel&&u.level>=u.maxLevel)||(!u.infinite&&!u.maxLevel&&u.purchased)||!canAfford(cost))return;payCost(cost);if(u.infinite||u.maxLevel)u.level=(u.level||0)+1;else u.purchased=true;u.apply();refreshAll();if(activeTab==='Upgrades')renderUpgradesTab()}
function setVillageIdentity(id){game.identity=id;game.logs.unshift(eventStamp()+' Village identity set: '+id+'.');refreshAll();if(activeTab==='Trade')renderTradeTab()}
function getTradePrice(resource,mode){const season=currentSeason();let buy={food:8,wood:10,stone:12,faith:15,tools:18,influence:24,steel:32,knowledge:28,authority:42}[resource]||10,sell={food:5,wood:6,stone:7,tools:10,influence:14,steel:18,knowledge:16,authority:24}[resource]||0;const stored=game.resources[resource]||0,cap=hasInfiniteStorage(resource)?100:Math.max(1,game.storage[resource]||100),scarcity=stored/cap;if(resource==='food'){if(season==='Summer'){buy*=.75;sell*=.75}if(season==='Winter'){buy*=1.55;sell*=1.35}}if(resource==='stone'&&scarcity<.25){buy*=1.45;sell*=1.25}if(resource==='wood'&&scarcity<.25){buy*=1.25;sell*=1.15}if(game.identity==='agrarian'&&resource==='food'){buy*=.85;sell*=1.2}if(game.identity==='industrial'&&(resource==='wood'||resource==='stone'||resource==='tools'||resource==='steel')){buy*=.9;sell*=1.18}if(game.identity==='spiritual'&&(resource==='faith'||resource==='authority'))buy*=.8;return{buy:Math.max(1,Math.round(buy)),sell:Math.max(0,Math.round(sell))}}
function tradeExchange(resource,mode){const amounts={food:20,wood:15,stone:12,faith:10,tools:5,influence:4,steel:3,knowledge:4,authority:2},amount=amounts[resource]||10,price=getTradePrice(resource,mode);if(mode==='sell'&&resource==='faith')return;if(mode==='buy'){if(game.resources.gold<price.buy)return;game.resources.gold-=price.buy;addResource(resource,amount);game.logs.unshift(eventStamp()+' Trade: bought '+amount+' '+resource+' for '+price.buy+' gold.')}else{if(game.resources[resource]<amount)return;game.resources[resource]-=amount;addResource('gold',price.sell);game.logs.unshift(eventStamp()+' Trade: sold '+amount+' '+resource+' for '+price.sell+' gold.')}game.trade.deals++;refreshAll();if(activeTab==='Trade')renderTradeTab()}
function sellPeople(amount){ensureClassJobs();amount=Math.min(Number(amount)||0,game.jobs.idle||0,game.ages.adults||0);if(amount<=0)return;game.jobs.idle-=amount;game.ages.adults-=amount;game.population=Math.max(0,game.population-amount);let left=amount;['peasants','skilled','elites'].forEach(c=>{const take=Math.min(left,game.classJobs.idle?.[c]||0);if(take>0){game.classJobs.idle[c]-=take;game.classes[c]=Math.max(0,(game.classes[c]||0)-take);left-=take}});if(left>0)game.classes.peasants=Math.max(0,(game.classes.peasants||0)-left);addResource('gold',amount*12);game.trade.deals++;game.logs.unshift(eventStamp()+' Trade: '+amount+' idle adults left with a labor caravan.');refreshAll();if(activeTab==='Trade')renderTradeTab()}
function activateTradeRoute(key){const r=tradeRouteDefs[key];if(!r||game.trade.routes[key]||!r.requires()||!canAfford(r.cost))return;payCost(r.cost);game.trade.routes[key]=true;game.trade.lastEvent='Opened route: '+r.name;game.logs.unshift(eventStamp()+' Trade route opened: '+r.name+'.');refreshAll();if(activeTab==='Trade')renderTradeTab()}
function nextCaravanDelay(){const routeCount=Object.values(game.trade.routes||{}).filter(Boolean).length,base=BALANCE.trade.baseCaravanDelay-routeCount*BALANCE.trade.routeDelayReduction-buildingCount('tradePost')*BALANCE.trade.tradePostDelayReduction-buildingCount('roads')*BALANCE.trade.roadDelayReduction,speed=1-clamp(game.modifiers.caravanSpeedBonus||0,0,.5);return Math.max(BALANCE.trade.minCaravanDelay,Math.round(base*speed))}
function setTradeTariff(mode){if(!['low','balanced','high'].includes(mode))return;game.trade.tariff=mode;game.logs.unshift(eventStamp()+' Trade tariff set: '+mode+'.');refreshAll();if(activeTab==='Trade')renderTradeTab()}
function tariffEffects(){if(game.trade.tariff==='low')return{gold:.9,standing:.04,threat:-.015,label:'Low tariffs: less gold, better standing, lower threat.'};if(game.trade.tariff==='high')return{gold:1.2,standing:-.05,threat:.025,label:'High tariffs: more gold, worse standing, more threat.'};return{gold:1,standing:.01,threat:0,label:'Balanced tariffs: steady trade standing.'}}
function triggerCaravan(){if(!game.hasMarket)return;const rolls=['merchant','surplus','shortage','toll','specialist','festival'],roll=rolls[Math.floor(Math.random()*rolls.length)],tariff=tariffEffects();if(roll==='merchant'){const gold=(8+buildingCount('market')*4+Object.values(game.trade.routes).filter(Boolean).length*3+buildingCount('tradePost')*5)*tariff.gold;addResource('gold',gold);game.trade.lastEvent='Merchant caravan paid '+Math.round(gold)+' gold.'}else if(roll==='surplus'){addResource('food',12+buildingCount('bakery')*4);addResource('wood',8);game.trade.lastEvent='Caravan brought food and wood.'}else if(roll==='shortage'){const loss=game.trade.standing>65?2:5;game.resources.gold=Math.max(0,game.resources.gold-loss);game.trade.lastEvent='Market shortage cost '+loss+' gold.'}else if(roll==='specialist'){if(buildingCount('school')>0&&game.resources.gold>=8){game.resources.gold-=8;addAdultToJob('idle','skilled');game.trade.lastEvent='A skilled specialist settled for 8 gold.'}else{addResource('stone',10);game.trade.lastEvent='A specialist caravan traded useful stone.'}}else if(roll==='festival'){game.happiness=clamp(game.happiness+2,0,100);addResource('gold',3);game.trade.lastEvent='A festive caravan raised happiness and paid small tolls.'}else{const gold=4*tariff.gold;addResource('gold',gold);if(raidPrereqMet()&&game.raidAwakened)game.threat=clamp(game.threat+Math.max(0,2+(tariff.threat*100)-(game.modifiers.caravanThreatReduction?1:0)),0,100);game.trade.lastEvent=raidPrereqMet()&&game.raidAwakened?'Collected caravan tolls, but threat rose.':'Collected caravan tolls.'}game.trade.standing=clamp((game.trade.standing||50)+tariff.standing*100,0,100);game.logs.unshift(eventStamp()+' '+game.trade.lastEvent);game.trade.caravanTimer=nextCaravanDelay()}
function updateTrade(){if(!game.hasMarket)return;game.trade.caravanTimer=Math.max(0,Math.ceil(game.trade.caravanTimer||nextCaravanDelay())-1);if(game.trade.caravanTimer<=0)triggerCaravan()}
function hireMercenary(job='random',amount=1){if(!game.hasMarket)return;ensureClassJobs();const jobs=['guard','soldier','archer','scout','sapper','medic'],n=Math.max(1,Number(amount)||1),cost=BALANCE.trade.mercenaryCost*n;if((game.resources.gold||0)<cost){game.logs.unshift(eventStamp()+' Not enough gold to hire mercenaries.');renderEvents();return}game.resources.gold-=cost;for(let i=0;i<n;i++){const target=jobs.includes(job)?job:jobs[Math.floor(Math.random()*jobs.length)];addAdultToJob(target,'peasants')}game.logs.unshift(eventStamp()+' Hired '+n+' mercenar'+(n===1?'y':'ies')+' for '+cost+' gold.');refreshAll();if(activeTab==='Trade')renderTradeTab()}
function renderTradeTab(){
  activeTab='Trade';
  $('mainArea').classList.remove('population-mode','buildings-mode');
  $('mainArea').classList.add('masonry-mode');
  const routeRows=Object.entries(tradeRouteDefs).filter(([k,r])=>game.trade.routes[k]||r.requires()).map(([k,r])=>{const open=!!game.trade.routes[k],ready=r.requires(),afford=canAfford(r.cost);return `<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>${r.name}</span></div><div>${open?'Active':'+'+formatRate(r.gold)+' gold/s'}</div></div><div class="box-sub">${r.desc}</div><div class="controls"><span>${formatCost(r.cost)}</span><button class="mini-btn" data-trade-route="${k}" ${open||!ready||!afford?'disabled':''}>${open?'Active':ready?'Open Route':'Missing building'}</button></div></div>`}).join('')||'<div class="box-sub">Build trade infrastructure to reveal routes.</div>';
  const exchangeList=['food','wood','stone','faith'].concat(unlockedProgressionResources());
  const exchangeRows=exchangeList.map(r=>{const price=getTradePrice(r),amount={food:20,wood:15,stone:12,faith:10,tools:5,influence:4,steel:3,knowledge:4,authority:2}[r]||10,sellable=r!=='faith',sellButton=sellable?`<button class="mini-btn" data-trade-sell="${r}" ${(game.resources[r]||0)<amount?'disabled':''}>Sell ${amount}</button>`:'<span class="muted">Cannot sell faith</span>';return `<div class="storage-row"><span>${r.charAt(0).toUpperCase()+r.slice(1)}</span><span>${formatWhole(game.resources[r])}${hasInfiniteStorage(r)?'':'/'+formatWhole(game.storage[r])}</span></div><div class="storage-row"><span>Price</span><span>Buy ${price.buy}${sellable?' / Sell '+price.sell:''}</span></div><div class="controls"><button class="mini-btn" data-trade-buy="${r}" ${(game.resources.gold||0)<price.buy?'disabled':''}>Buy ${amount}</button>${sellButton}</div>`}).join('<div class="rule"></div>');
  const identityPanel=`<div class="panel"><h3>Village Identity</h3><div class="content"><div class="storage-row"><span>Current</span><span>${game.identity}</span></div><div class="controls"><button class="mini-btn" data-identity="balanced">Balanced</button><button class="mini-btn" data-identity="agrarian">Agrarian</button><button class="mini-btn" data-identity="industrial">Industrial</button><button class="mini-btn" data-identity="spiritual">Spiritual</button></div><div class="box-sub">Identity adjusts market prices and nudges the village toward a specialty.</div></div></div>`;
  const mercJobs=['random','guard','soldier','archer','scout','sapper','medic'],mercRows=mercJobs.map(j=>'<button class="mini-btn" data-merc-job="'+j+'">'+(j==='random'?'Random Military Job':j.charAt(0).toUpperCase()+j.slice(1))+'</button>').join('');
  const tariffPanel=`<div class="panel"><h3>Tariffs</h3><div class="content"><div class="storage-row"><span>Policy</span><span>${game.trade.tariff||'balanced'}</span></div><div class="storage-row"><span>Standing</span><span>${Math.round(game.trade.standing||50)}%</span></div><div class="box-sub">${tariffEffects().label}</div><div class="controls"><button class="mini-btn" data-tariff="low">Low</button><button class="mini-btn" data-tariff="balanced">Balanced</button><button class="mini-btn" data-tariff="high">High</button></div></div></div>`;
  $('mainArea').innerHTML=`<div class="panel"><h3>Market Ledger</h3><div class="content"><div class="storage-row"><span>Gold Income</span><span class="gold">+${formatRate(getTradeGoldIncome())}/s</span></div><div class="storage-row"><span>Trade Deals</span><span>${game.trade.deals}</span></div><div class="storage-row"><span>Trade Standing</span><span>${Math.round(game.trade.standing||50)}%</span></div><div class="storage-row"><span>Next Caravan</span><span>${Math.ceil(game.trade.caravanTimer||0)}s</span></div><div class="box-sub">${game.trade.lastEvent}</div></div></div>${identityPanel}${tariffPanel}<div class="panel"><h3>Resource Exchange</h3><div class="content">${exchangeRows}</div></div><div class="panel"><h3>Mercenary Contracts</h3><div class="content"><div class="storage-row"><span>Cost</span><span>${BALANCE.trade.mercenaryCost} Gold each</span></div><div class="box-sub">Mercenaries are hired with gold and immediately join military jobs. Choose a role or hire randomly.</div><div class="controls">${mercRows}</div><div class="controls"><button class="mini-btn" data-merc-random="5" ${(game.resources.gold||0)<BALANCE.trade.mercenaryCost*5?'disabled':''}>Hire 5 Random</button></div></div></div><div class="panel"><h3>Labor Contracts</h3><div class="content"><div class="storage-row"><span>Idle Adults</span><span>${game.jobs.idle}</span></div><div class="box-sub">Selling people removes idle adults from the hamlet and pays 12 gold each.</div><div class="controls"><button class="mini-btn" data-sell-people="1" ${game.jobs.idle<1?'disabled':''}>Sell 1</button><button class="mini-btn" data-sell-people="5" ${game.jobs.idle<5?'disabled':''}>Sell 5</button></div></div></div><div class="panel"><h3>Trade Routes</h3><div class="content">${routeRows}</div></div><div class="panel"><h3>Caravans</h3><div class="content"><div class="box-sub">Caravans tick down once per second. Routes and trade posts shorten the interval after each caravan arrives.</div><button class="mini-btn" id="callCaravanBtn" ${(game.resources.gold||0)<10?'disabled':''}>Call Caravan - 10 Gold</button></div></div>`;
  document.querySelectorAll('[data-identity]').forEach(b=>b.onclick=()=>setVillageIdentity(b.dataset.identity));
  document.querySelectorAll('[data-tariff]').forEach(b=>b.onclick=()=>setTradeTariff(b.dataset.tariff));
  document.querySelectorAll('[data-trade-buy]').forEach(b=>b.onclick=()=>tradeExchange(b.dataset.tradeBuy,'buy'));
  document.querySelectorAll('[data-trade-sell]').forEach(b=>b.onclick=()=>tradeExchange(b.dataset.tradeSell,'sell'));
  document.querySelectorAll('[data-trade-route]').forEach(b=>b.onclick=()=>activateTradeRoute(b.dataset.tradeRoute));
  document.querySelectorAll('[data-sell-people]').forEach(b=>b.onclick=()=>sellPeople(b.dataset.sellPeople));
  document.querySelectorAll('[data-merc-job]').forEach(b=>b.onclick=()=>hireMercenary(b.dataset.mercJob,1));
  document.querySelectorAll('[data-merc-random]').forEach(b=>b.onclick=()=>hireMercenary('random',b.dataset.mercRandom));
  if($('callCaravanBtn'))$('callCaravanBtn').onclick=()=>{if((game.resources.gold||0)<10)return;game.resources.gold-=10;triggerCaravan();refreshAll();renderTradeTab()};
  applyMasonryLayout($('mainArea'));
}
function updateAchievements(){Object.entries(achievementDefs).forEach(([k,a])=>{if(!game.achievements[k]&&a.check()){game.achievements[k]=true;game.logs.unshift(eventStamp()+' Achievement unlocked: '+a.name+'.')}})}
function renderAchievementsTab(){activeTab='Achievements';$('mainArea').classList.remove('population-mode','buildings-mode');updateAchievements();const entries=Object.entries(achievementDefs),unlocked=entries.filter(([k])=>game.achievements[k]),locked=entries.filter(([k])=>!game.achievements[k]),groups=[...new Set(entries.map(([,a])=>a.group))];const summary='<div class="panel"><h3>Achievement Summary</h3><div class="content"><div class="storage-row"><span>Unlocked</span><span>'+unlocked.length+'/'+entries.length+'</span></div><div class="storage-row"><span>Completion</span><span>'+Math.round(unlocked.length/entries.length*100)+'%</span></div><div class="box-sub">Achievements unlock automatically as your hamlet reaches milestones.</div></div></div>';const groupRows=groups.map(g=>{const total=entries.filter(([,a])=>a.group===g).length,done=entries.filter(([k,a])=>a.group===g&&game.achievements[k]).length;return'<div class="storage-row"><span>'+g+'</span><span>'+done+'/'+total+'</span></div>'}).join('');const groupsPanel='<div class="panel"><h3>Categories</h3><div class="content">'+groupRows+'</div></div>';const card=([k,a])=>'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+a.name+'</span></div><div>'+(game.achievements[k]?'Unlocked':a.progress())+'</div></div><div class="box-sub">'+a.desc+'</div></div>';const unlockedPanel='<div class="panel"><h3>Unlocked</h3><div class="content">'+(unlocked.length?unlocked.map(card).join(''):'<div class="box-sub">No achievements unlocked yet.</div>')+'</div></div>';const lockedPanel='<div class="panel"><h3>In Progress</h3><div class="content">'+(locked.length?locked.map(card).join(''):'<div class="box-sub">All achievements complete.</div>')+'</div></div>';$('mainArea').innerHTML=summary+groupsPanel+unlockedPanel+lockedPanel}
function chooseDeity(key){if(!deityDefs[key])return;if(game.deity&&game.deity!==key){game.deityFavor[game.deity]=Math.max(0,game.deityFavor[game.deity]-20);game.resources.faith=Math.max(0,game.resources.faith-25);game.logs.unshift(eventStamp()+' Changing deities cost 25 faith and favor.')}game.deity=key;game.logs.unshift(eventStamp()+' Chosen deity: '+deityDefs[key].name);refreshAll();if(activeTab==='Deities')renderDeityTab()}
function spendFaith(cost){if(game.resources.faith<cost){game.logs.unshift(eventStamp()+' Not enough faith. Need '+cost+'.');renderEvents();return false}game.resources.faith-=cost;return true}
function divineAction(type){let used=false;if(type==='bless'&&spendFaith(25)){game.divineBuffs.blessCrops=30;used=true;game.logs.unshift(eventStamp()+' Divine power: crops are blessed.')}if(type==='calm'&&spendFaith(20)){game.disorder=Math.max(0,game.disorder-20);used=true;game.logs.unshift(eventStamp()+' Divine power: the people are calmed.')}if(type==='protect'&&spendFaith(30)){game.divineBuffs.divineProtection=45;game.threat=Math.max(0,game.threat-20);used=true;game.logs.unshift(eventStamp()+' Divine power: protection surrounds the hamlet.')}if(type==='inspire'&&spendFaith(20)){game.divineBuffs.inspireWorkers=30;game.fatigue=Math.max(0,game.fatigue-20);used=true;game.logs.unshift(eventStamp()+' Divine power: workers are inspired.')}if(type==='convert'&&spendFaith(35)){game.religiousPopulation.conversionProgress+=55;used=true;game.logs.unshift(eventStamp()+' Divine power: missionaries converted more villagers.')}if(type==='heal'&&spendFaith(30)){const healed=Math.min(game.injuries||0,Math.max(1,Math.ceil(game.population*.08)));game.injuries=Math.max(0,(game.injuries||0)-healed);game.injuryQueue=(game.injuryQueue||[]).map(q=>Object.assign(q,{count:Math.max(0,q.count-healed)})).filter(q=>q.count>0);used=true;game.logs.unshift(eventStamp()+' Divine power: '+healed+' injuries were healed.')}if(type==='tithe'&&spendFaith(45)){addResource('gold',Math.max(8,Math.round(game.population*.8)));used=true;game.logs.unshift(eventStamp()+' Divine power: offerings filled the treasury.')}if(used){refreshAll();if(activeTab==='Deities')renderDeityTab()}}
function startRitual(type){let used=false;if(type==='harvest'&&spendFaith(60)){game.rituals.harvestRitual=90;used=true;game.logs.unshift(eventStamp()+' Ritual begun: Harvest Ritual.')}if(type==='war'&&spendFaith(60)){game.rituals.warChant=90;used=true;game.logs.unshift(eventStamp()+' Ritual begun: War Chant.')}if(type==='purify'&&spendFaith(50)){game.rituals.purification=90;used=true;game.logs.unshift(eventStamp()+' Ritual begun: Purification.')}if(used){refreshAll();if(activeTab==='Deities')renderDeityTab()}}
function buyDoctrine(key){const costs={efficientWorship:{faith:100,wood:40},holyDiscipline:{faith:120,stone:50},divineEconomy:{faith:150,gold:50},missionaryOrders:{faith:130,food:60},sacredArchives:{faith:160,wood:90,stone:70},charitableHospices:{faith:140,food:90,gold:30}};if(!costs[key]||game.doctrine[key]||!canAfford(costs[key]))return;payCost(costs[key]);game.doctrine[key]=true;if(key==='divineEconomy')game.modifiers.faithToGold=1;if(key==='missionaryOrders')game.modifiers.conversionBonus=.45;if(key==='sacredArchives')game.modifiers.priestFaithBonus=(game.modifiers.priestFaithBonus||0)+.15;if(key==='charitableHospices')game.modifiers.mortalityReduction=(game.modifiers.mortalityReduction||0)+.15;game.logs.unshift(eventStamp()+' Doctrine purchased: '+key+'.');refreshAll();if(activeTab==='Deities')renderDeityTab()}
function buyDeityUpgrade(key){if(!game.deity)return;const def=deityUpgradeDefs[game.deity]?.[key];if(!def||game.deityUpgrades[game.deity]?.[key]||!canAfford(def.cost))return;payCost(def.cost);game.deityUpgrades[game.deity][key]=true;game.logs.unshift(eventStamp()+' Deity upgrade purchased: '+def.name+'.');refreshAll();if(activeTab==='Deities')renderDeityTab()}
function setPolicy(type,value){if(!Object.prototype.hasOwnProperty.call(game.policies,type))return;game.policies[type]=value;if(type==='religion')game.religiousLaw=value==='neutral'?'none':value;if(type==='workAge')rebalanceWorkforce();game.logs.unshift(eventStamp()+' Policy changed: '+type+' -> '+value);refreshAll();if(activeTab==='Population')renderPopulationTab();if(activeTab==='Deities')renderDeityTab()}
function toggleLaw(law){if(!Object.prototype.hasOwnProperty.call(game.laws,law))return;game.laws[law]=!game.laws[law];game.logs.unshift(eventStamp()+' Law '+(game.laws[law]?'enabled: ':'disabled: ')+law);refreshAll();if(activeTab==='Population')renderPopulationTab()}
function startEdict(edict){const costs={rationing:{food:0},festival:{food:40,gold:10},forcedLabor:{faith:10}},durations={rationing:60,festival:90,forcedLabor:60};if(!durations[edict])return;if(costs[edict]&&!canAfford(costs[edict])){game.logs.unshift(eventStamp()+' Not enough resources for edict: '+edict+'.');renderEvents();return}if(costs[edict])payCost(costs[edict]);game.edicts[edict]=durations[edict];game.logs.unshift(eventStamp()+' Edict started: '+edict);refreshAll();if(activeTab==='Population')renderPopulationTab()}
function addPolicyTooltips(){const tips={focus:{balanced:'No major production changes.',agrarian:'+20% food production.',industrial:'+15% wood and stone, -10% food, -5 happiness.',spiritual:'+5 happiness, +10% faith, -5% food.'},labor:{balanced:'Normal work and fatigue.',hard:'+10% production/building, -8 happiness, +6 fear.',relaxed:'-10% production/building, +8 happiness.'},growth:{balanced:'Normal birth and food use.',encourage:'+20% birth, +10% food use, +2 happiness.',restrict:'-20% birth, -5% food use, -3 happiness.'},migration:{controlled:'Normal migration.',open:'+3 happiness, -2 fear.',closed:'-4 happiness, +5 fear.'},religion:{neutral:'No religious policy modifiers.',mandatory:'+35% faith, +7 fear, -8 happiness.',freedom:'-25% faith, +8 happiness, -3 fear.',state:'+18% faith, +4 fear.'},workAge:{everyone:'Adults, children, and elders can work.',noElders:'Adults and children can work; elders rest.',noKids:'Adults and elders can work; children rest.',onlyAdults:'Only adults work.'},law:{curfew:'-10 crime, +5 disorder, +6 fear, -5 happiness, slight birth penalty.',policing:'-14 crime, -2 disorder, +4 fear, -2 happiness, -3% gold income.',taxRelief:'+7 happiness, +4% birth, -6 disorder, -12% gold income, -3% build speed.',publicWorks:'+20% build speed, +2 happiness, -4 disorder, +2 crime, -8% gold income, +2% food use.'},edict:{rationing:'60s: -15% food use, -10 happiness.',festival:'90s: +12 happiness.',forcedLabor:'60s: +15% production/building, +15 fear, -12 happiness.'}};document.querySelectorAll('[data-policy]').forEach(b=>{const t=tips[b.dataset.policy]?.[b.dataset.value];if(t)b.title=t});document.querySelectorAll('[data-law]').forEach(b=>{const t=tips.law[b.dataset.law];if(t)b.title=t});document.querySelectorAll('[data-edict]').forEach(b=>{const t=tips.edict[b.dataset.edict];if(t)b.title=t})}
function setReligiousLaw(law){game.religiousLaw=law;game.policies.religion=law==='none'?'neutral':law;game.logs.unshift(eventStamp()+' Religious law changed: '+law+'.');refreshAll();if(activeTab==='Deities')renderDeityTab();if(activeTab==='Population')renderPopulationTab()}
function updateReligion(){const income=getFaithIncome();if(game.population>0&&buildingCount('shrine')+buildingCount('temple')+buildingCount('chapel')>0){game.religiousPopulation.conversionProgress+=(income*8+buildingCount('temple')*.25+buildingCount('chapel')*.18)*(1+(game.modifiers.conversionBonus||0));while(game.religiousPopulation.conversionProgress>=100&&game.religiousPopulation.converted<game.population){game.religiousPopulation.conversionProgress-=100;game.religiousPopulation.converted++}}if(game.religiousPopulation.converted>game.population)game.religiousPopulation.converted=game.population;Object.keys(game.deityFavor).forEach(key=>{let delta=-.005;if(game.deity===key){delta=.02+game.jobs.priest*.005+income*.01;if(key==='harvest'&&game.jobs.farmer>=game.jobs.soldier+game.jobs.archer)delta+=.015;if(key==='war'&&game.jobs.guard+game.jobs.soldier+game.jobs.archer>=Math.max(1,game.population*.2))delta+=.015;if(key==='order'&&game.crime<20&&game.disorder<20)delta+=.015;if(key==='joy'&&getEffectiveHappiness()>70)delta+=.015;if(game.resources.faith<5)delta-=.04}game.deityFavor[key]=clamp(game.deityFavor[key]+delta,0,100)});const favor=game.deity?game.deityFavor[game.deity]:50;if(game.deity&&favor>85&&Math.random()<.002){const roll=Math.random();if(roll<.45){game.resources.food=clamp(game.resources.food+Math.max(8,game.population*3),0,game.storage.food);game.logs.unshift(eventStamp()+' Divine Event: Blessed Harvest filled the stores.')}else if(roll<.75){addAdultToJob('idle','peasants');game.logs.unshift(eventStamp()+' Divine Event: Pilgrims arrived.')}else{game.happiness=clamp(game.happiness+4,0,100);game.logs.unshift(eventStamp()+' Divine Event: The people feel blessed.')}}if(game.deity&&favor<15&&Math.random()<.002){game.disorder=clamp(game.disorder+8,0,100);game.happiness=clamp(game.happiness-3,0,100);game.logs.unshift(eventStamp()+' Divine Event: Divine Anger unsettles the hamlet.')}}
function renderPopulationTab(){activeTab='Population';$('mainArea').classList.remove('buildings-mode');$('mainArea').classList.add('population-mode');const m=getPopulationMetrics();$('mainArea').innerHTML='<div class="panel"><h3>Population Overview</h3><div class="content"><div class="storage-row"><span>Total Population</span><span>'+game.population+'</span></div><div class="storage-row"><span>Housing</span><span>'+game.population+'/'+game.housing+'</span></div><div class="storage-row"><span>Idle Adults</span><span>'+game.jobs.idle+'</span></div><div class="storage-row"><span>Idle Children</span><span>'+(game.ages.children||0)+'</span></div><div class="storage-row"><span>Idle Elders</span><span>'+(game.ages.elders||0)+'</span></div><div class="storage-row"><span>Total Adults</span><span>'+(game.ages.adults||0)+'</span></div><div class="storage-row"><span>Injured Adults</span><span class="bad">'+game.injuries+'</span></div></div></div><div class="panel"><h3>Needs & Stability</h3><div class="content"><div class="storage-row"><span>Food Need</span><span>'+m.needs.food+'%</span></div><div class="storage-row"><span>Housing Need</span><span>'+m.needs.housing+'%</span></div><div class="storage-row"><span>Morale</span><span>'+m.needs.morale+'%</span></div><div class="storage-row"><span>Overall Stability</span><span>'+m.needs.overall+'%</span></div><div class="storage-row"><span>Crime Pressure</span><span class="bad">'+m.crimePressure+'%</span></div><div class="storage-row"><span>Disorder Pressure</span><span class="bad">'+m.disorderPressure+'%</span></div><div class="storage-row"><span>Security Need</span><span>'+m.securityNeed+'%</span></div></div></div><div class="panel"><h3>Policies</h3><div class="content"><div class="storage-row"><span>Economic Focus</span><span>'+game.policies.focus+'</span></div><div class="controls"><button class="mini-btn" data-policy="focus" data-value="balanced">Balanced</button><button class="mini-btn" data-policy="focus" data-value="agrarian">Agrarian</button><button class="mini-btn" data-policy="focus" data-value="industrial">Industrial</button><button class="mini-btn" data-policy="focus" data-value="spiritual">Spiritual</button></div><div class="rule"></div><div class="storage-row"><span>Labor Policy</span><span>'+game.policies.labor+'</span></div><div class="controls"><button class="mini-btn" data-policy="labor" data-value="balanced">Balanced</button><button class="mini-btn" data-policy="labor" data-value="hard">Hard Labor</button><button class="mini-btn" data-policy="labor" data-value="relaxed">Relaxed</button></div><div class="rule"></div><div class="storage-row"><span>Growth Policy</span><span>'+game.policies.growth+'</span></div><div class="controls"><button class="mini-btn" data-policy="growth" data-value="balanced">Balanced</button><button class="mini-btn" data-policy="growth" data-value="encourage">Encourage</button><button class="mini-btn" data-policy="growth" data-value="restrict">Restrict</button></div><div class="rule"></div><div class="storage-row"><span>Migration Policy</span><span>'+game.policies.migration+'</span></div><div class="controls"><button class="mini-btn" data-policy="migration" data-value="controlled">Controlled</button><button class="mini-btn" data-policy="migration" data-value="open">Open</button><button class="mini-btn" data-policy="migration" data-value="closed">Closed</button></div><div class="rule"></div><div class="storage-row"><span>Religion Policy</span><span>'+game.policies.religion+'</span></div><div class="controls"><button class="mini-btn" data-policy="religion" data-value="neutral">Neutral</button><button class="mini-btn" data-policy="religion" data-value="mandatory">Mandatory Worship</button><button class="mini-btn" data-policy="religion" data-value="freedom">Religious Freedom</button><button class="mini-btn" data-policy="religion" data-value="state">State Religion</button></div></div></div><div class="panel"><h3>Laws</h3><div class="content"><div class="controls"><button class="mini-btn" data-law="curfew">Curfew: '+(game.laws.curfew?'ON':'OFF')+'</button><button class="mini-btn" data-law="policing">Policing: '+(game.laws.policing?'ON':'OFF')+'</button><button class="mini-btn" data-law="taxRelief">Tax Relief: '+(game.laws.taxRelief?'ON':'OFF')+'</button><button class="mini-btn" data-law="publicWorks">Public Works: '+(game.laws.publicWorks?'ON':'OFF')+'</button></div></div></div><div class="panel"><h3>Edicts</h3><div class="content"><div class="storage-row"><span>Rationing</span><span>'+game.edicts.rationing+'s</span></div><button class="mini-btn" data-edict="rationing">Start Rationing</button><div class="storage-row"><span>Festival</span><span>'+game.edicts.festival+'s</span></div><button class="mini-btn" data-edict="festival" '+(!canAfford({food:40,gold:10})?'disabled':'')+'>Hold Festival</button><div class="storage-row"><span>Forced Labor</span><span>'+game.edicts.forcedLabor+'s</span></div><button class="mini-btn" data-edict="forcedLabor" '+(!canAfford({faith:10})?'disabled':'')+'>Enforce Forced Labor</button></div></div><div class="panel"><h3>Social Classes</h3><div class="content"><div class="storage-row"><span>Peasants</span><span>'+(game.classes.peasants||0)+'</span></div><div class="storage-row"><span>Skilled Workers</span><span>'+(game.classes.skilled||0)+'</span></div><div class="storage-row"><span>Elites</span><span>'+(game.classes.elites||0)+'</span></div><div class="box-sub">Skilled workers increase productivity. Elites increase happiness but consume more food.</div></div></div>';document.querySelectorAll('[data-policy]').forEach(btn=>btn.onclick=()=>setPolicy(btn.dataset.policy,btn.dataset.value));document.querySelectorAll('[data-law]').forEach(btn=>btn.onclick=()=>toggleLaw(btn.dataset.law));document.querySelectorAll('[data-edict]').forEach(btn=>btn.onclick=()=>startEdict(btn.dataset.edict))}
function workAgePolicyLabel(v){return{everyone:'Everyone Works',noElders:'Respect Your Elders',noKids:'Let Them Be Kids',onlyAdults:'Only Adults Work'}[v]||'Only Adults Work'}
function beginReligiousLawChange(){game.policies.religion='neutral';game.religiousLaw='none';game.deity=null;game.logs.unshift(eventStamp()+' Religious law opened for change.');refreshAll();if(activeTab==='Deities')renderDeityTab();if(activeTab==='Population')renderPopulationTab()}
function chooseReligiousLaw(law){if(!['mandatory','state','freedom'].includes(law))return;game.policies.religion=law;game.religiousLaw=law;if(law==='freedom')game.deity=null;game.logs.unshift(eventStamp()+' Religious law chosen: '+law+'.');refreshAll();if(activeTab==='Deities')renderDeityTab();if(activeTab==='Population')renderPopulationTab()}
function renderDeityTab(){
  activeTab='Deities';
  $('mainArea').classList.remove('population-mode','buildings-mode');
  const law=game.policies.religion||'neutral';
  const needsDeity=law==='mandatory'||law==='state';
  const current=getDeity();
  const favor=game.deity?game.deityFavor[game.deity]:0;
  const converted=game.religiousPopulation.converted;
  const convPct=game.population?Math.round(converted/game.population*100):0;

  if(law==='neutral'){
    $('mainArea').innerHTML='<div class="panel"><h3>Choose Religious Law</h3><div class="content"><div class="box-sub">Choose how religion is organized before assigning divine authority.</div><div class="controls"><button class="mini-btn" data-religion-law="mandatory">Mandatory Worship</button><button class="mini-btn" data-religion-law="state">State Worship</button><button class="mini-btn" data-religion-law="freedom">Free Worship</button></div></div></div>';
    document.querySelectorAll('[data-religion-law]').forEach(b=>b.onclick=()=>chooseReligiousLaw(b.dataset.religionLaw));
    return;
  }

  const lawName=law==='freedom'?'Free Worship':law==='state'?'State Worship':'Mandatory Worship';
  const lawPanel='<div class="panel"><h3>Religious Law</h3><div class="content"><div class="storage-row"><span>Current Law</span><span>'+lawName+'</span></div><div class="storage-row"><span>Chosen Deity</span><span>'+(current?current.name:'None')+'</span></div><div class="storage-row"><span>Favor</span><span>'+Math.round(favor)+'/100</span></div><button class="mini-btn" id="changeReligiousLawBtn">Change Religious Law</button></div></div>';
  const deityCards=Object.entries(deityDefs).map(([key,d])=>'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+d.name+'</span></div><div>'+(game.deity===key?'Chosen':'Favor: '+Math.round(game.deityFavor[key]))+'</div></div><div class="box-sub">'+d.desc+'</div><button class="mini-btn" data-deity="'+key+'" '+(game.deity===key?'disabled':'')+'>'+(game.deity===key?'Chosen':'Choose')+'</button></div>').join('');
  const choosePanel=needsDeity?'<div class="panel"><h3>Choose Deity</h3><div class="content">'+deityCards+'</div></div>':'';

  if(needsDeity&&!game.deity){
    $('mainArea').innerHTML=lawPanel+choosePanel;
    if($('changeReligiousLawBtn'))$('changeReligiousLawBtn').onclick=beginReligiousLawChange;
    document.querySelectorAll('[data-deity]').forEach(b=>b.onclick=()=>chooseDeity(b.dataset.deity));
    return;
  }

  const divineActions=[
    ['bless','Bless Crops','25','+50% food production for 30s'],
    ['calm','Calm People','20','Instantly reduces disorder'],
    ['protect','Divine Protection','30','Reduces raid threat and danger'],
    ['inspire','Inspire Workers','20','Reduces fatigue and boosts work'],
    ['convert','Send Missionaries','35','Adds conversion progress'],
    ['heal','Healing Prayer','30','Heals a portion of current injuries'],
    ['tithe','Call for Offerings','45','Turns faith into a burst of gold']
  ].map(([key,name,cost,desc])=>'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+name+'</span></div><div>'+cost+' Faith</div></div><div class="box-sub">'+desc+'</div><button class="mini-btn" data-divine="'+key+'" '+(game.resources.faith<Number(cost)?'disabled':'')+'>Invoke</button></div>').join('');
  const divinePanel='<div class="panel"><h3>Divine Power</h3><div class="content"><div class="storage-row"><span>Faith</span><span>'+formatNum(game.resources.faith)+'</span></div>'+divineActions+'</div></div>';

  const ritualDefs=[['harvest','Harvest Ritual','60',game.rituals.harvestRitual,'+30% food production for 90s'],['war','War Chant','60',game.rituals.warChant,'+military strength and fear for 90s'],['purify','Purification','50',game.rituals.purification,'-crime and -disorder for 90s']];
  const ritualRows=ritualDefs.map(([key,name,cost,time,desc])=>'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+name+'</span></div><div>'+(time>0?time+'s active':cost+' Faith')+'</div></div><div class="box-sub">'+desc+'</div><button class="mini-btn" data-ritual="'+key+'" '+(time>0||game.resources.faith<Number(cost)?'disabled':'')+'>'+(time>0?'Active':'Begin')+'</button></div>').join('');
  const ritualPanel='<div class="panel"><h3>Rituals</h3><div class="content">'+ritualRows+'</div></div>';

  const doctrineDefs=[['efficientWorship','Efficient Worship',{faith:100,wood:40},'Priests produce 50% more faith'],['holyDiscipline','Holy Discipline',{faith:120,stone:50},'Priests suppress crime and disorder better'],['divineEconomy','Divine Economy',{faith:150,gold:50},'Faith generates gold over time'],['missionaryOrders','Missionary Orders',{faith:130,food:60},'Conversion progresses faster'],['sacredArchives','Sacred Archives',{faith:160,wood:90,stone:70},'Priests produce more faith and support education'],['charitableHospices','Charitable Hospices',{faith:140,food:90,gold:30},'Reduces mortality and supports the sick']];
  const doctrineRows=doctrineDefs.map(([key,name,cost,desc])=>'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+name+'</span></div><div>'+(game.doctrine[key]?'Owned':formatCost(cost))+'</div></div><div class="box-sub">'+desc+'</div><button class="mini-btn" data-doctrine="'+key+'" '+(game.doctrine[key]||!canAfford(cost)?'disabled':'')+'>'+(game.doctrine[key]?'Owned':'Buy')+'</button></div>').join('');
  const doctrinePanel='<div class="panel"><h3>Doctrine</h3><div class="content"><div class="storage-row"><span>Converted</span><span>'+converted+'/'+game.population+' ('+convPct+'%)</span></div><div class="storage-row"><span>Conversion Progress</span><span>'+Math.floor(game.religiousPopulation.conversionProgress)+'%</span></div>'+doctrineRows+'</div></div>';

  const deityUpgradeRows=current?Object.entries(deityUpgradeDefs[game.deity]||{}).map(([key,u])=>'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+u.name+'</span></div><div>'+(game.deityUpgrades[game.deity][key]?'Owned':formatCost(u.cost))+'</div></div><div class="box-sub">'+u.desc+'</div><button class="mini-btn" data-deity-upgrade="'+key+'" '+(game.deityUpgrades[game.deity][key]||!canAfford(u.cost)?'disabled':'')+'>'+(game.deityUpgrades[game.deity][key]?'Owned':'Buy')+'</button></div>').join(''):'<div class="box-sub">Free worship does not require a patron deity, so deity upgrades are unavailable.</div>';
  const deityUpgradePanel='<div class="panel"><h3>Deity Upgrades</h3><div class="content">'+deityUpgradeRows+'</div></div>';

  $('mainArea').innerHTML=lawPanel+choosePanel+divinePanel+ritualPanel+doctrinePanel+deityUpgradePanel;
  if($('changeReligiousLawBtn'))$('changeReligiousLawBtn').onclick=beginReligiousLawChange;
  document.querySelectorAll('[data-deity]').forEach(b=>b.onclick=()=>chooseDeity(b.dataset.deity));
  document.querySelectorAll('[data-divine]').forEach(b=>b.onclick=()=>divineAction(b.dataset.divine));
  document.querySelectorAll('[data-ritual]').forEach(b=>b.onclick=()=>startRitual(b.dataset.ritual));
  document.querySelectorAll('[data-doctrine]').forEach(b=>b.onclick=()=>buyDoctrine(b.dataset.doctrine));
  document.querySelectorAll('[data-deity-upgrade]').forEach(b=>b.onclick=()=>buyDeityUpgrade(b.dataset.deityUpgrade));
}
function renderPopulationClassRows(){return'<div class="storage-row"><span>Peasants</span><span>'+(game.classes.peasants||0)+'</span></div>'+(buildingCount('workshop')>0?'<div class="storage-row"><span>Skilled Workers</span><span>'+(game.classes.skilled||0)+'</span></div>':'<div class="storage-row"><span>Undiscovered Class</span><span class="muted">Build Workshop</span></div>')+(eliteUnlocked()?'<div class="storage-row"><span>Elites</span><span>'+(game.classes.elites||0)+'</span></div>':'<div class="storage-row"><span>Undiscovered Class</span><span class="muted">Build Mansion</span></div>')+'<div class="box-sub">Skilled workers increase productivity. Elites increase happiness but consume more food.</div>'}
function renderAgeControlsPanel(){const ratio=BALANCE.population.childSupportPerAdult,maxKids=Math.max(0,(game.ages.adults||0)*ratio),excess=Math.max(0,(game.ages.children||0)-maxKids),s=getSocietyMetrics(),land=getLandStats(),opts=['peasants','skilled','elites'].filter(c=>c==='peasants'||(c==='skilled'&&buildingCount('workshop')>0)||(c==='elites'&&eliteUnlocked())).map(c=>'<option value="'+c+'">'+c+'</option>').join(''),buttons=age=>['1','5','10','100','custom'].map(a=>'<button class="mini-btn" data-remove-age="'+age+'" data-age-amount="'+a+'">Remove '+a+'</button>').join('');return'<div class="panel"><h3>Age Controls</h3><div class="content"><div class="storage-row"><span>Remove Class</span><span><select class="select-control" id="ageRemoveClass">'+opts+'</select></span></div><div class="storage-row"><span>Adults</span><span>'+(game.ages.adults||0)+'</span></div><div class="controls">'+buttons('adults')+'</div><div class="storage-row"><span>Children</span><span>'+(game.ages.children||0)+' / supported '+maxKids+'</span></div><div class="controls">'+buttons('children')+'</div><div class="storage-row"><span>Elders</span><span>'+(game.ages.elders||0)+'</span></div><div class="controls">'+buttons('elders')+'</div><div class="box-sub">'+(excess>0?'Too many children for the adult population. Excess children will come of age early or be lost automatically.':'Children are within the 1 adult per '+ratio+' children support ratio.')+'</div></div></div><div class="panel"><h3>Society</h3><div class="content"><div class="storage-row society-metric" data-society-tip="loyalty"><span>Loyalty</span><span>'+Math.round(s.loyalty)+'%</span></div><div class="storage-row society-metric" data-society-tip="obedience"><span>Obedience</span><span>'+Math.round(s.obedience)+'%</span></div><div class="storage-row society-metric" data-society-tip="education"><span>Education</span><span>'+Math.round(s.education)+'%</span></div><div class="storage-row society-metric" data-society-tip="health"><span>Health</span><span>'+Math.round(s.health)+'%</span></div><div class="storage-row"><span>Land</span><span>'+land.used+'/'+land.cap+'</span></div><div class="storage-row"><span>Age</span><span>'+getSettlementAge()+'</span></div><div class="box-sub">High fear raises obedience but can lower loyalty. Education improves productivity but can increase social tension.</div></div></div>'}
const renderPopulationTabCore=renderPopulationTab;
renderPopulationTab=function(){renderPopulationTabCore();$('mainArea').classList.add('masonry-mode');const panels=Array.from(document.querySelectorAll('#mainArea .panel')),social=panels.find(p=>p.querySelector('h3')?.textContent==='Social Classes');if(social&&social.querySelector('.content'))social.querySelector('.content').innerHTML=renderPopulationClassRows();$('mainArea').insertAdjacentHTML('beforeend',renderAgeControlsPanel());document.querySelectorAll('[data-remove-age]').forEach(btn=>btn.onclick=()=>removeSpecificAge(btn.dataset.removeAge,btn.dataset.ageAmount,$('ageRemoveClass')?.value||'peasants'));makePopulationPanelsCollapsible();applyMasonryLayout($('mainArea'))}
const worldSectorDefs={north:{name:'Northern Pines',base:16,theme:'wood'},east:{name:'River March',base:22,theme:'food'},south:{name:'Sunken Fields',base:28,theme:'food'},west:{name:'Stone Marches',base:34,theme:'stone'},ridge:{name:'Iron Ridge',base:46,theme:'stone'},coast:{name:'Salt Coast',base:54,theme:'gold'},moor:{name:'Red Moor',base:64,theme:'gold'},crown:{name:'Crownhold Border',base:78,theme:'mixed'},wilds:{name:'Outer Wilds',base:92,theme:'mixed'}};
function currentMonthIndex(){return (game.year-1)*12+game.month}
function ensureBreakthroughState(){game.breakthrough=game.breakthrough||{};if(!game.breakthrough.stageKey)game.breakthrough.stageKey=getProgressionStage().key;if(!Number.isFinite(game.breakthrough.discountUntilMonth))game.breakthrough.discountUntilMonth=0}
function breakthroughMonthsLeft(){ensureBreakthroughState();return Math.max(0,game.breakthrough.discountUntilMonth-currentMonthIndex())}
function getBreakthroughCostMultiplier(){return breakthroughMonthsLeft()>0?.9:1}
function applyCostMultiplier(cost,mult=getBreakthroughCostMultiplier()){const out={};Object.entries(cost||{}).forEach(([r,a])=>out[r]=Math.max(1,Math.ceil(a*mult)));return out}
function checkProgressionBreakthrough(){ensureBreakthroughState();const stage=getProgressionStage();if(stage.key===game.breakthrough.stageKey)return;const old=game.breakthrough.stageKey;game.breakthrough.stageKey=stage.key;game.breakthrough.discountUntilMonth=currentMonthIndex()+24;const reward=eraRewardInfo(stage.key).reward;game.logs.unshift(eventStamp()+' Breakthrough: '+stage.label+' reached. All major costs are reduced by 10% for 2 in-game years.');game.logs.unshift(eventStamp()+' Milestone Reward: '+reward);game.logs.unshift(eventStamp()+' Progression advanced from '+old+' to '+stage.key+'.');showEraRewardPopup(old,stage)}
function validWorldSectorKey(k){return Object.prototype.hasOwnProperty.call(worldSectorDefs,k)}
function safeWorldSectorKey(k){return validWorldSectorKey(k)?k:'north'}
function normalizeCellIndex(i){i=Number(i);return Number.isInteger(i)&&i>=0&&i<25?i:null}
function parseConquestKeyRaw(key){const parts=String(key||'').split(':'),sectorKey=safeWorldSectorKey(parts[0]),index=normalizeCellIndex(parts[1]);return index==null?null:{sectorKey,index,key:sectorKey+':'+index}}
function parseConquestKey(key){initWorldMap();const parsed=parseConquestKeyRaw(key);if(!parsed)return null;const sector=game.world.sectors?.[parsed.sectorKey],cell=sector?.cells?.[parsed.index];return sector&&cell?Object.assign(parsed,{sector,cell}):null}
function conquestRankForCell(sectorKey,i){const s=worldSectorDefs[safeWorldSectorKey(sectorKey)],score=s.base+i*3;if(i===24)return'Empire';if(score>=140)return'Empire';if(score>=112)return'Kingdom';if(score>=88)return'City';if(score>=64)return'Town';if(i%7===0||score>=44)return'Fortified Town';if(i%5===0||score>=28)return'Village';return'Thorp'}
function conquestLandForRank(rank){return{Thorp:100,Village:250,'Fortified Town':400,Town:650,City:1200,Kingdom:2500,Empire:5000}[rank]||100}
function conquestRewardForRank(rank,resource,boss){const mult={Thorp:1,Village:2.2,'Fortified Town':3.4,Town:5.5,City:9,Kingdom:16,Empire:28}[rank]||1,reward={};reward[resource]=Math.round(45*mult);if(['Town','City','Kingdom','Empire'].includes(rank)||boss)reward.gold=Math.round(18*mult);if(rank==='Kingdom'||rank==='Empire')reward.influence=Math.round(6*mult);return reward}
function createNationCell(sectorKey,i){sectorKey=safeWorldSectorKey(sectorKey);const s=worldSectorDefs[sectorKey],boss=i===24,row=Math.floor(i/5)+1,col=i%5+1,rank=conquestRankForCell(sectorKey,i),theme=s.theme,resource=theme==='mixed'?['food','wood','stone','gold'][i%4]:theme,land=conquestLandForRank(rank),reward=conquestRewardForRank(rank,resource,boss);return{name:(boss?'Seat of ':'')+s.name+' '+row+'-'+col,rank,land,reward,owner:'neutral',boss,scout:null,lastLossMonth:-999,mapVersion:2}}
function recalcConqueredLand(){game.land=game.land||{base:100,bonus:0,conquered:0};game.land.conquered=Object.values(game.world?.sectors||{}).flatMap(sec=>sec.cells||[]).filter(c=>c.owner==='player').reduce((a,c)=>a+(c.land||0),0);return game.land.conquered}
function initWorldMap(){game.world=game.world&&typeof game.world==='object'?game.world:{};game.world.sectors=game.world.sectors&&typeof game.world.sectors==='object'&&!Array.isArray(game.world.sectors)?game.world.sectors:{};Object.keys(game.world.sectors).forEach(k=>{if(!validWorldSectorKey(k))delete game.world.sectors[k]});Object.keys(worldSectorDefs).forEach(k=>{const existing=game.world.sectors[k]&&typeof game.world.sectors[k]==='object'?game.world.sectors[k]:{},source=existing.cells&&typeof existing.cells==='object'?existing.cells:{},cells=Array.from({length:25},(_,i)=>{const prior=(Array.isArray(source)?source[i]:source[i])||{},base=createNationCell(k,i),owner=['player','neutral','enemy'].includes(prior.owner)?prior.owner:'neutral';Object.assign(base,{owner,scout:prior.scout&&typeof prior.scout==='object'?prior.scout:null,lastLossMonth:Number.isFinite(prior.lastLossMonth)?prior.lastLossMonth:-999});['control','loyalty','garrison','output','rebellionRisk'].forEach(prop=>{if(Number.isFinite(prior[prop]))base[prop]=prior[prop]});return base});game.world.sectors[k]=Object.assign({},existing,{opened:!!existing.opened,cells})});if(!validWorldSectorKey(game.world.selectedSector))game.world.selectedSector='north';if(!['world','sector'].includes(game.world.view))game.world.view='world';const target=parseConquestKeyRaw(game.world.target);game.world.target=target?target.key:null;if(game.world.currentConquest){const c=game.world.currentConquest;if(!validWorldSectorKey(c.sectorKey)||normalizeCellIndex(c.index)==null)game.world.currentConquest=null}game.land=game.land||{base:100,bonus:0,conquered:0};recalcConqueredLand()}
function selectConquestSector(k){initWorldMap();k=safeWorldSectorKey(k);if(!game.world.sectors[k])return;game.world.selectedSector=k;game.world.view='sector';game.world.sectors[k].opened=true;renderMilitaryTab()}
function showWorldMap(){game.world.view='world';game.world.target=null;renderMilitaryTab()}
function targetConquestCell(key){const parsed=parseConquestKey(key);game.world.target=parsed?parsed.key:null;renderMilitaryTab()}
function getScoutingLevel(){return Math.max(0,game.modifiers.scoutingLevel||0)+(game.jobs.scout>0?1:0)+(buildingCount('watchtower')>0?1:0)}
function generateEnemyStats(sectorKey,index){const parsed=parseConquestKey(sectorKey+':'+index);if(!parsed)return{power:1,walls:0,units:{guards:0,soldiers:0,archers:0,cavalry:0,sappers:0},rank:'Thorp',lockedMonth:currentMonthIndex()};sectorKey=parsed.sectorKey;index=parsed.index;const s=worldSectorDefs[sectorKey],cell=parsed.cell,seed=(game.year*97+game.month*31+index*17+s.base)%23,rankMult={Thorp:.65,Village:1,'Fortified Town':1.35,Town:1.8,City:2.6,Kingdom:3.8,Empire:5.4}[cell.rank]||1,walls=Math.max(0,Math.round((s.base/22+seed%4+(cell.boss?5:0))*rankMult)),units={guards:Math.max(0,Math.round((s.base/18+seed%3)*rankMult)),soldiers:Math.max(0,Math.round((s.base/22+seed%4+(cell.boss?7:0))*rankMult)),archers:Math.max(0,Math.round((s.base/26+(seed+2)%4+(cell.boss?4:0))*rankMult)),cavalry:Math.max(0,Math.round(((seed+1)%3+(['Empire','Kingdom','City'].includes(cell.rank)?5:cell.rank==='Fortified Town'?2:0))*rankMult)),sappers:Math.max(0,Math.round((seed%2+(cell.boss?2:0)+(['Kingdom','Empire'].includes(cell.rank)?2:0))*rankMult))},power=Math.round(s.base*rankMult+walls*3+units.guards*1.2+units.soldiers*2+units.archers*1.5+units.cavalry*2.4+units.sappers*1.1);return{power,walls,units,rank:cell.rank,lockedMonth:currentMonthIndex()}}
function validScout(cell){return cell?.scout&&currentMonthIndex()-cell.scout.lockedMonth<24}
function getEnemyStats(sectorKey,index,lock=false){const parsed=parseConquestKey(sectorKey+':'+index);if(!parsed)return generateEnemyStats('north',0);const cell=parsed.cell;if(validScout(cell))return cell.scout;if(lock||!cell.scout){cell.scout=generateEnemyStats(parsed.sectorKey,parsed.index);return cell.scout}return cell.scout}
function scoutConquestTarget(){initWorldMap();const parsed=parseConquestKey(game.world.target);if(!parsed||parsed.cell.owner==='player')return;parsed.cell.scout=generateEnemyStats(parsed.sectorKey,parsed.index);game.logs.unshift(eventStamp()+' Scouts returned from '+parsed.cell.name+'. Report is reliable for 2 years unless battle changes it.');refreshAll();if(activeTab==='Military')renderMilitaryTab()}
function scoutReport(cell){if(!validScout(cell))return'<div class="box-sub">Unscouted: select this target and scout it to lock enemy stats.</div>';const level=getScoutingLevel(),s=cell.scout,rough=n=>Math.max(5,Math.round(n/(level>=1?10:25))*(level>=1?10:25)),unitTotal=Object.values(s.units).reduce((a,v)=>a+v,0);let html='<div class="storage-row"><span>Rank</span><span>'+s.rank+'</span></div><div class="storage-row"><span>Enemy Power</span><span>'+(level>=3?s.power:'about '+rough(s.power))+'</span></div><div class="storage-row"><span>Walls</span><span>'+(level>=1?s.walls:'about '+rough(s.walls))+'</span></div>';if(level>=2)html+='<div class="storage-row"><span>Units</span><span>'+(level>=3?'G '+s.units.guards+' / S '+s.units.soldiers+' / A '+s.units.archers+' / Cav '+(s.units.cavalry||0)+' / Sap '+s.units.sappers:'about '+rough(unitTotal)+' total')+'</span></div>';return html}
function conquestEnemyUnits(stats){const u=stats?.units||{};return{infantry:(u.guards||0)+(u.soldiers||0),archers:u.archers||0,cavalry:u.cavalry||0,sappers:u.sappers||0}}
function startConquest(){initWorldMap();if(!game.world.target)return;beginConquest(game.world.target)}
function beginConquest(key){initWorldMap();if(game.world.currentConquest){showConquestPanel();return}const parsed=parseConquestKey(key);if(!parsed||parsed.cell.owner==='player')return;const stats=getEnemyStats(parsed.sectorKey,parsed.index,true),enemyUnits=conquestEnemyUnits(stats),cell=parsed.cell;game.world.currentConquest={key:parsed.key,sectorKey:parsed.sectorKey,index:parsed.index,enemyPower:stats.power,enemyMax:stats.power,enemyUnits,walls:stats.walls,wallMax:stats.walls,round:0,loot:Object.assign({},cell.reward||{}),land:cell.land,name:cell.name,rank:cell.rank,boss:!!cell.boss};game.logs.unshift(eventStamp()+' Conquest started against '+cell.name+'.');refreshAll();showConquestPanel()}
function conquestRegion(key){beginConquest(key)}
function finishConquest(victory){initWorldMap();const c=game.world.currentConquest;if(!c)return;const sector=game.world.sectors?.[c.sectorKey],cell=sector?.cells?.[c.index];if(victory&&cell){cell.owner='player';cell.scout=null;cell.control=clamp(58+legacyTier('conquest','ironGarrisons')*8,0,100);cell.loyalty=48;cell.garrison=0;cell.output=100;cell.rebellionRisk=0;Object.entries(c.loot||{}).forEach(([res,a])=>addResource(res,a));recalcConqueredLand();if(cell.boss)game.world.hostileFactions=Math.max(0,(game.world.hostileFactions||0)-1);const completed=Array.isArray(sector?.cells)&&sector.cells.every(x=>x.owner==='player');game.logs.unshift(eventStamp()+' Conquered '+cell.name+', gaining '+formatWhole(cell.land)+' land and '+formatCost(c.loot)+'.'+(completed?' Sector secured: all production gets another +25%.':''))}else if(cell){cell.lastLossMonth=currentMonthIndex();cell.scout=null;game.threat=clamp(game.threat+(cell.boss?18:9),0,100);game.world.hostileFactions=(game.world.hostileFactions||0)+(cell.boss?2:1);game.logs.unshift(eventStamp()+' Conquest failed against '+cell.name+'. Border enemies are emboldened.')}game.world.currentConquest=null;if(typeof closeModal==='function'&&$('resourceDetailOverlay')?.classList.contains('show'))closeModal();else if($('resourceDetailOverlay'))$('resourceDetailOverlay').classList.remove('show');refreshAll();if(activeTab==='Military')renderMilitaryTab()}
function conquestBattleRound(choice='attack'){const c=game.world.currentConquest;if(!c)return;const enemyStats={units:{guards:0,soldiers:c.enemyUnits.infantry||0,archers:c.enemyUnits.archers||0,cavalry:c.enemyUnits.cavalry||0,sappers:c.enemyUnits.sappers||0}},match=getMatchupModifier(c.enemyUnits||{});let attack=getDefensePower(c.enemyUnits||{}),lossMod=1;if(choice==='cautious'){attack*=.72;lossMod=.55}if(choice==='breach'){attack*=.45+(game.jobs.sapper||0)*.14;lossMod=1.2;c.walls=Math.max(0,c.walls-Math.max(1,Math.round((game.jobs.sapper||0)*3+attack*.05)))}if(c.walls>0)attack*=clamp(1-c.walls*.012,.35,1);const damage=Math.max(1,Math.round(attack*(choice==='cautious'?.22:.34)+Math.random()*5)),counter=Math.max(0,c.enemyPower-attack),loss=Math.min(game.population,Math.ceil((counter/22+Math.random()*1.2)*lossMod));c.round=(c.round||0)+1;c.enemyPower=Math.max(0,c.enemyPower-damage);if(loss>0){losePopulation(loss);addInjuries(Math.ceil(loss*.55),54)}game.logs.unshift(eventStamp()+' Conquest round '+c.round+': dealt '+damage+' damage, lost '+loss+' attackers'+(match.notes.length?' ('+match.notes[0]+')':'')+'.');if(c.enemyPower<=0)return finishConquest(true);if(loss>0&&game.population<=0)return finishConquest(false);refreshAll();showConquestPanel()}
function showConquestPanel(){const c=game.world.currentConquest;if(!c){showModal('Conquest','<div class="box-sub">Select a target on the military map, scout it, then start conquest.</div>');return}const pct=Math.max(0,Math.min(100,Math.round(c.enemyPower/Math.max(1,c.enemyMax)*100))),wallPct=Math.max(0,Math.min(100,Math.round(c.walls/Math.max(1,c.wallMax||c.walls||1)*100))),match=getMatchupModifier(c.enemyUnits||{}),loot=formatCost(c.loot||{});showModal('Conquest Battle','<div class="storage-row"><span>Target</span><span>'+c.name+'</span></div><div class="storage-row"><span>Rank</span><span>'+c.rank+'</span></div><div class="storage-row"><span>Land Reward</span><span class="good">'+formatWhole(c.land)+'</span></div><div class="storage-row"><span>Resource Spoils</span><span class="good">'+loot+'</span></div><div class="storage-row"><span>Enemy Force</span><span class="bad">'+formatWhole(c.enemyPower)+' / '+formatWhole(c.enemyMax)+' ('+pct+'%)</span></div><div class="bar"><div class="fill bad" style="width:'+pct+'%;background:linear-gradient(90deg,#d55959,#ff8585)"></div></div><div class="storage-row"><span>Walls</span><span>'+formatWhole(c.walls)+' / '+formatWhole(c.wallMax||c.walls)+'</span></div><div class="bar"><div class="fill stone" style="width:'+wallPct+'%"></div></div><div class="storage-row"><span>Your Attack</span><span class="good">'+Math.round(getDefensePower(c.enemyUnits||{}))+'</span></div><div class="storage-row"><span>Sappers</span><span>'+(game.jobs.sapper||0)+'</span></div><div class="storage-row"><span>Matchup</span><span class="'+(match.mod>=1?'good':'bad')+'">'+Math.round(match.mod*100)+'%</span></div>'+(match.notes.length?'<div class="box-sub always-info">'+match.notes.join(' ')+'</div>':'')+'<div class="storage-row"><span>Rounds</span><span>'+(c.round||0)+'</span></div><div class="rule"></div><div class="controls"><button class="mini-btn" data-conquest-round="attack">Attack Round</button><button class="mini-btn" data-conquest-round="cautious">Cautious Advance</button><button class="mini-btn" data-conquest-round="breach" '+((game.jobs.sapper||0)<=0?'disabled':'')+'>Breach Walls</button><button class="mini-btn" data-conquest-end="retreat">Retreat</button></div>');document.querySelectorAll('[data-conquest-round]').forEach(b=>b.onclick=()=>conquestBattleRound(b.dataset.conquestRound));document.querySelectorAll('[data-conquest-end]').forEach(b=>b.onclick=()=>finishConquest(false))}
function fortifyTown(){if(!canAfford({wood:25,stone:15}))return;payCost({wood:25,stone:15});game.divineBuffs.divineProtection=Math.max(game.divineBuffs.divineProtection||0,30);game.threat=Math.max(0,game.threat-8);game.logs.unshift(eventStamp()+' The town was fortified for the next raid.');refreshAll();if(activeTab==='Military')renderMilitaryTab()}
function mobilizeCivilians(){if(!game.raidIncoming)return;conscriptVillagers('max')}
function sacrificeDefenseResource(){const opts=['wood','stone','food'].filter(r=>game.resources[r]>=20),r=opts[0];if(!r)return;game.resources[r]-=20;game.threat=Math.max(0,game.threat-12);game.logs.unshift(eventStamp()+' Sacrificed 20 '+r+' to strengthen defenses and lower threat.');refreshAll();if(activeTab==='Military')renderMilitaryTab()}
function militaryQuickRow(job,label,note){const tip={grunt:'Grunts are emergency fighters available before Barracks. They count as half-strength soldiers.',guard:'Guards reduce crime and add steady defensive power.',soldier:'Soldiers are the main frontline defense and conquest force.',archer:'Archers add ranged defense with good efficiency.',scout:'Scouts slow raid threat and improve conquest reports.',sapper:'Sappers break enemy walls during conquest.',medic:'Medics heal injuries and reduce raid losses.'}[job]||note;return'<div class="worker-row" title="'+tip+'"><div class="worker-top"><span>'+label+'</span><span>'+(game.jobs[job]||0)+'</span></div><div class="controls"><button class="mini-btn" data-mil-job="'+job+'" data-mil-amount="-1" title="Remove one '+label.toLowerCase()+' from this role.">-1</button><button class="mini-btn" data-mil-job="'+job+'" data-mil-amount="1" title="Assign one idle adult to '+label.toLowerCase()+'.">+1</button><button class="mini-btn" data-mil-job="'+job+'" data-mil-amount="max" title="Assign all idle adults to '+label.toLowerCase()+'.">+Max</button><span class="muted">'+note+'</span></div></div>'}
function renderMilitaryTab(){activeTab='Military';initWorldMap();$('mainArea').classList.remove('population-mode','buildings-mode');const threatText=game.raidIncoming?'Respond in Raid Box':game.raidAwakened?Math.round(game.threat)+'%':'Dormant',defense=Math.round(getDefensePower()),target=game.world.target,view=game.world.view||'world',selected=game.world.selectedSector||'north',owned=ownedConquestCells().length,complete=completedConquestSectors(),units=militaryQuickRow('guard','Guards','crime control')+militaryQuickRow('soldier','Soldiers','frontline')+militaryQuickRow('archer','Archers','ranged')+militaryQuickRow('scout','Scouts','scouting and threat')+militaryQuickRow('sapper','Sappers','break enemy walls')+militaryQuickRow('medic','Medics','heal injuries'),planning='<div class="panel"><h3>Military Planning</h3><div class="content"><div class="storage-row"><span>Total Defense Power</span><span class="good">'+defense+'</span></div><div class="storage-row"><span>Sappers</span><span>'+(game.jobs.sapper||0)+'</span></div><div class="storage-row"><span>Raid Status</span><span class="bad">'+threatText+'</span></div><div class="storage-row"><span>Expansion Bonus</span><span class="good">+'+Math.round((getExpansionProductionMultiplier()-1)*100)+'%</span></div><div class="storage-row"><span>Held Areas</span><span>'+owned+' / Sectors '+complete+'</span></div><div class="storage-row"><span>Hostile Nations</span><span class="bad">'+(game.world.hostileFactions||0)+'</span></div><div class="storage-row"><span>Victories / Defeats</span><span>'+game.raidStats.victories+' / '+game.raidStats.defeats+'</span></div>'+(game.world.currentConquest?'<div class="controls"><button class="mini-btn save" id="openConquestBtn">Open Conquest Battle</button></div>':'')+'<div class="box-sub">Each held area grants +5% all production. A completed sector grants another +25%.</div></div></div>',assign='<div class="panel"><h3>Assign Units</h3><div class="content"><div class="storage-row"><span>Idle Adults Available</span><span>'+game.jobs.idle+'</span></div>'+units+'</div></div>',emergency='<div class="panel"><h3>Emergency Defense</h3><div class="content"><div class="controls"><button class="mini-btn" id="fortifyTownBtn" '+(!canAfford({wood:25,stone:15})?'disabled':'')+'>Fortify Town</button><button class="mini-btn" id="mobilizeCiviliansBtn" '+(!game.raidIncoming?'disabled':'')+'>Mobilize Civilians</button><button class="mini-btn" id="sacrificeDefenseBtn">Sacrifice Supplies</button></div></div></div>';let mapPanel='';if(view==='world'){const sectorRows=Object.entries(worldSectorDefs).map(([k,s])=>{const sec=game.world.sectors[k],held=sec.cells.filter(c=>c.owner==='player').length,land=sec.cells.filter(c=>c.owner==='player').reduce((a,c)=>a+(c.land||0),0);return'<button class="world-sector" data-sector="'+k+'"><b>'+s.name+'</b><br><span class="muted">'+held+'/25 held - '+formatWhole(land)+' land</span></button>'}).join('');mapPanel='<div class="panel"><h3>World Map</h3><div class="content"><div class="world-map">'+sectorRows+'</div><div class="box-sub">Click a region to zoom into its local 5x5 conquest map.</div></div></div>'}else{const cells=game.world.sectors[selected].cells.map((c,i)=>'<button class="nation-cell '+(c.owner==='player'?'held ':'')+(c.boss?'boss ':'')+(target===selected+':'+i?'active':'')+'" data-target-conquest="'+selected+':'+i+'"><b>'+c.rank+'</b><br>'+c.name.split(' ').slice(-1)[0]+'<br>Land '+formatWhole(c.land)+'</button>').join(''),targetCell=target?game.world.sectors[target.split(':')[0]]?.cells[Number(target.split(':')[1])]:null,targetPanel=targetCell?'<div class="panel"><h3>Target: '+targetCell.name+'</h3><div class="content"><div class="storage-row"><span>Status</span><span>'+(targetCell.owner==='player'?'Held':'Hostile')+'</span></div><div class="storage-row"><span>Land Reward</span><span class="good">'+formatWhole(targetCell.land)+'</span></div><div class="storage-row"><span>Spoils</span><span>'+formatCost(targetCell.reward||{})+'</span></div><div class="storage-row"><span>Scouting</span><span>Level '+getScoutingLevel()+'</span></div>'+scoutReport(targetCell)+'<div class="controls"><button class="mini-btn" id="scoutTargetBtn" '+(targetCell.owner==='player'?'disabled':'')+'>Scout Area</button><button class="mini-btn save" id="startConquestBtn" '+(targetCell.owner==='player'||game.world.currentConquest?'disabled':'')+'>Start Conquest</button></div><div class="box-sub">Scouted stats remain locked for 2 in-game years, or until victory/defeat changes the enemy.</div></div></div>':'<div class="panel"><h3>Target</h3><div class="content"><div class="box-sub">Select a nation, then scout or start conquest.</div></div></div>';mapPanel='<div class="panel"><h3>'+worldSectorDefs[selected].name+'</h3><div class="content"><button class="mini-btn" id="backWorldBtn">Back to World Map</button><div class="rule"></div><div class="nation-grid">'+cells+'</div></div></div>'+targetPanel}$('mainArea').innerHTML=planning+emergency+assign+mapPanel;document.querySelectorAll('[data-sector]').forEach(b=>b.onclick=()=>selectConquestSector(b.dataset.sector));document.querySelectorAll('[data-target-conquest]').forEach(b=>b.onclick=()=>targetConquestCell(b.dataset.targetConquest));if($('openConquestBtn'))$('openConquestBtn').onclick=showConquestPanel;if($('backWorldBtn'))$('backWorldBtn').onclick=showWorldMap;if($('scoutTargetBtn'))$('scoutTargetBtn').onclick=scoutConquestTarget;if($('startConquestBtn'))$('startConquestBtn').onclick=startConquest;if($('fortifyTownBtn'))$('fortifyTownBtn').onclick=fortifyTown;if($('mobilizeCiviliansBtn'))$('mobilizeCiviliansBtn').onclick=mobilizeCivilians;if($('sacrificeDefenseBtn'))$('sacrificeDefenseBtn').onclick=sacrificeDefenseResource;document.querySelectorAll('[data-mil-job][data-mil-amount]').forEach(b=>b.onclick=()=>{assignJob(b.dataset.milJob,b.dataset.milAmount);renderMilitaryTab()});applyMasonryLayout($('mainArea'))}
function masonryColumnCount(){const w=$('mainArea')?.clientWidth||window.innerWidth||1200;if(w<700)return 1;if(w<900)return 2;if(w<1200)return 3;return 4}
function estimatePanelHeight(panel){return 80+panel.textContent.length*.45+panel.querySelectorAll('.upgrade-row,.building-card,.storage-row,.controls').length*26}
function applyMasonryLayout(target){target=target||$('mainArea');if(!target||Array.from(target.children).some(el=>el.classList?.contains('masonry-layout')))return;const items=Array.from(target.children).filter(el=>el.classList?.contains('panel'));if(items.length<2)return;const count=Math.min(masonryColumnCount(),items.length),layout=document.createElement('div'),heights=Array(count).fill(0),cols=heights.map(()=>{const c=document.createElement('div');c.className='masonry-col';layout.appendChild(c);return c});layout.className='masonry-layout left-fill-layout';items.forEach((panel,idx)=>{const i=idx<count?idx:heights.indexOf(Math.min(...heights));cols[i].appendChild(panel);heights[i]+=estimatePanelHeight(panel)});target.appendChild(layout)}
function normalizeHeavyTabLayout(target){target=target||$('mainArea');if(!target)return;$('mainArea')?.classList.add('masonry-mode');applyMasonryLayout(target)}
function useMasonryAfter(renderFn){return function(){renderFn();normalizeHeavyTabLayout($('upgradesContent')||$('mainArea'))}}
renderAchievementsTab=useMasonryAfter(renderAchievementsTab);
renderDeityTab=useMasonryAfter(renderDeityTab);
renderMilitaryTab=useMasonryAfter(renderMilitaryTab);
function setActiveTab(name){tabs.forEach(t=>t.classList.toggle('active',(t.dataset.tab||t.textContent.trim())===name))}
function isTabUnlocked(name){if(name==='Main'||game.devUnlockTabs)return true;if(name==='Buildings'&&game.progression?.buildingsUnlocked)return true;if(name==='Population'&&game.progression?.populationUnlocked)return true;const r=tabRequirements[name];if(name==='Buildings'&&r?.check()){game.progression.buildingsUnlocked=true;return true}if(name==='Population'&&r?.check()){game.progression.populationUnlocked=true;return true}return r?!!r.check():true}
function showLockedBanner(req){const b=$('tabLockBanner');if(!b)return;b.setAttribute('role','status');b.setAttribute('aria-live','polite');b.textContent='LOCKED: You require '+req+' to unlock this.';b.classList.add('show');if(tabLockTimer)clearTimeout(tabLockTimer);tabLockTimer=setTimeout(()=>b.classList.remove('show'),5000)}
function updateTabStates(){tabs.forEach(tab=>{const n=tab.dataset.tab||tab.textContent.trim();tab.classList.toggle('locked',!isTabUnlocked(n))})}
function ensureActiveTabAllowed(){if(activeTab==='Main'||isTabUnlocked(activeTab))return false;activeTab='Main';setActiveTab('Main');if($('mainArea'))$('mainArea').innerHTML=defaultMainAreaHtml;bindMainAreaEvents();return true}
function switchTab(name){if(!isTabUnlocked(name))return showLockedBanner(tabRequirements[name]?.label||'progression');activeTab=name;$('tabLockBanner')?.classList.remove('show');$('mainArea').classList.remove('population-mode','buildings-mode','masonry-mode','main-one-screen','dashboard-main','realm-map-mode');if(name==='Main')renderMainArea();else if(name==='Population')renderPopulationTab();else if(name==='Buildings')renderBuildingsTab();else if(name==='Upgrades')renderUpgradesTab();else if(name==='RealmMap')renderRealmMapTab();else if(name==='Military')renderMilitaryTab();else if(name==='Trade')renderTradeTab();else if(name==='Deities')renderDeityTab();else $('mainArea').innerHTML='<div class="panel"><div class="content">Not implemented</div></div>'}
function renderMainArea(){activeTab='Main';$('mainArea').classList.remove('population-mode','buildings-mode','masonry-mode','realm-map-mode');$('mainArea').classList.add('main-one-screen','dashboard-main');$('mainArea').innerHTML=defaultMainAreaHtml;refreshAll();makeMainPanelsCompact();bindMainAreaEvents()}
function getClickYield(type){const bonus={food:buildingCount('granary'),wood:buildingCount('lumberyard'),stone:buildingCount('quarry')}[type]||0;return(game.gather[type]||BALANCE.resourceClick.base)+bonus*BALANCE.resourceClick.buildingBonus+(game.modifiers.clickYieldBonus||0)}
function projectPaidTotal(p){return Object.entries(p.cost||{}).reduce((a,[r,c])=>a+Math.min(c,(p.paid||{})[r]||0),0)}
function projectCostTotal(p){return Object.values(p.cost||{}).reduce((a,v)=>a+v,0)}
function projectProgressPct(p){return Math.floor(projectPaidTotal(p)/Math.max(1,projectCostTotal(p))*100)}
function projectComplete(p){return p.type==='remove'?projectPaidTotal(p)<=0:projectPaidTotal(p)>=projectCostTotal(p)}
function buildQueueResourceTotals(){const totals={};(game.buildQueue||[]).forEach(p=>{Object.entries(p.cost||{}).forEach(([r,c])=>{if(!totals[r])totals[r]={paid:0,needed:0,demolish:0};if(p.type==='remove')totals[r].demolish+=Math.ceil(Math.max(0,(p.paid||{})[r]||0));else{totals[r].paid+=Math.floor(Math.max(0,(p.paid||{})[r]||0));totals[r].needed+=Math.ceil(Math.max(0,c-((p.paid||{})[r]||0)))}})});return totals}
function buildQueueResourceSummary(){const totals=buildQueueResourceTotals(),rows=Object.entries(totals).filter(([,v])=>v.paid||v.needed||v.demolish).map(([r,v])=>r+': '+(v.needed?formatWhole(v.needed)+' needed':'')+(v.paid?(v.needed?', ':'')+formatWhole(v.paid)+' used':'')+(v.demolish?(v.needed||v.paid?', ':'')+formatWhole(v.demolish)+' demolition':'')).join(' | ');return rows||'No queued resource use'}
function projectCanReceiveInput(p){if(!p||projectComplete(p))return false;p.paid=p.paid||{};if(p.type==='remove')return Object.values(p.paid||{}).some(v=>v>0);return Object.entries(p.cost||{}).some(([r,c])=>(p.paid[r]||0)<c&&(game.resources[r]||0)>0)}
function activeBuildProjects(){const q=game.buildQueue||[],activeLimit=Math.max(1,game.modifiers.buildParallelProjects||1);return q.filter(projectCanReceiveInput).slice(0,activeLimit)}
function renderBuildQueuePanel(){const q=game.buildQueue||[],activeLimit=Math.max(1,game.modifiers.buildParallelProjects||1),activeIds=new Set(activeBuildProjects().map(p=>p.id)),rate=(game.jobs.builder||0)*(game.modifiers.buildResourcePerBuilder||1)*(game.modifiers.buildSpeedMultiplier||1);if(!q.length)return'<div class="rule"></div><div class="storage-row"><span>Build Queue</span><span>Empty</span></div><div class="box-sub always-info">Queued buildings receive resources from active builders over time.</div>';return'<div class="rule"></div><div class="storage-row"><span>Build Queue</span><span>'+q.length+' queued</span></div><div class="controls"><button class="mini-btn" data-cancel-all-builds="1" title="Cancel every queued construction and demolition project. Paid construction resources are refunded.">Cancel All</button></div><div class="storage-row"><span>Builder Input</span><span>'+formatNum(rate)+'/s across '+formatWhole(Math.min(activeLimit,activeIds.size))+' active</span></div><div class="box-sub always-info">'+buildQueueResourceSummary()+'</div>'+q.slice(0,4).map(p=>{const pct=projectProgressPct(p),active=activeIds.has(p.id),blocked=!active&&!projectComplete(p)&&!projectCanReceiveInput(p),name=buildingDefs[p.key]?.name||p.key,isRemove=p.type==='remove',isConvert=p.type==='convert',fromName=buildingDefs[p.from]?.name||p.from,actionLabel=isRemove?'Removing ':isConvert?'Converting '+fromName+' -> ':'Building ',remaining=Object.entries(p.cost).map(([r,c])=>isRemove?formatWhole(Math.max(0,(p.paid?.[r]||0)))+' '+r:formatWhole(Math.ceil(Math.max(0,c-(p.paid?.[r]||0))))+' '+r).join(', '),used=!isRemove?Object.entries(p.paid||{}).filter(([,a])=>a>0).map(([r,a])=>formatWhole(a)+' '+r).join(', '):'',last=p.lastInput?'<div class="building-cost bad">'+(isRemove?'Demolished ':'-')+formatWhole(p.lastInput.amount)+' '+p.lastInput.resource+'</div>':'',rush=game.hasMarket&&!isRemove?'<button class="mini-btn" data-rush-build="'+p.id+'" data-rush-mode="boost" '+((game.resources.gold||0)<5?'disabled':'')+' title="Spend 5 gold to add 5 construction input to this project.">Rush +5</button><button class="mini-btn" data-rush-build="'+p.id+'" data-rush-mode="finish" '+((game.resources.gold||0)<rushFinishCost(p)?'disabled':'')+' title="Spend gold to complete all remaining resource input.">Finish ('+rushFinishCost(p)+'g)</button>':'';return'<div class="building-card"><div class="building-title"><span>'+(active?'Active: ':blocked?'Waiting Resources: ':'Queued: ')+actionLabel+name+'</span><span>'+formatWhole(pct)+'%</span></div><div class="bar"><div class="fill '+(isRemove?'stone':isConvert?'gold':p.key==='farm'?'':'wood')+'" style="width:'+clamp(pct,0,100)+'%"></div></div><div class="building-cost">'+(isRemove?(active?'Demolition left: ':'Waiting demolition: '):blocked?'Needs resources: ':(active?'Needs: ':'Waiting: '))+remaining+'</div>'+(used?'<div class="building-cost good">Used: '+used+'</div>':'')+last+'<div class="building-actions"><button class="mini-btn" data-cancel-build="'+p.id+'" title="Cancel this queued project. Construction resources already paid are refunded.">Cancel</button>'+rush+'</div></div>'}).join('')+(q.length>4?'<div class="box-sub always-info">+'+(q.length-4)+' more queued.</div>':'')}
function defaultLegacyState(){return{primary:null,primaryLocked:false,runComplete:false,pendingChoices:[],earned:{trade:false,conquest:false,size:false},bonuses:{trade:{caravanDiscipline:0,trustedBrokers:0,safeRoads:0},conquest:{veteranMuster:0,cartographerCorps:0,ironGarrisons:0},size:{foundingFamilies:0,efficientHomesteads:0,crisisMemory:0}},projects:{trade:{active:false,completed:0},conquest:{active:false,completed:0},size:{active:false,completed:0}},startApplied:false}}
function defaultCrisisState(){return{active:false,recovery:0,stableTicks:0,meters:{starvation:0,housing:0,unrest:0,raid:0,disaster:0,trade:0,land:0},cooldowns:{starvation:0,housing:0,unrest:0,raid:0,disaster:0,trade:0,land:0},history:[]}}
function mergeDefaults(target,defs){Object.entries(defs).forEach(([k,v])=>{if(v&&typeof v==='object'&&!Array.isArray(v)){if(!target[k]||typeof target[k]!=='object'||Array.isArray(target[k]))target[k]={};mergeDefaults(target[k],v)}else if(target[k]===undefined)target[k]=v});return target}
function ensureLegacyState(){game.legacy=mergeDefaults(game.legacy||{},defaultLegacyState());game.crisis=mergeDefaults(game.crisis||{},defaultCrisisState());LEGACY_PATHS.forEach(p=>{game.legacy.projects[p]=mergeDefaults(game.legacy.projects[p]||{active:false,completed:0},{active:false,completed:0});game.legacy.earned[p]=!!game.legacy.earned[p];game.legacy.bonuses[p]=mergeDefaults(game.legacy.bonuses[p]||{},defaultLegacyState().bonuses[p])});game.legacy.pendingChoices=(game.legacy.pendingChoices||[]).filter(p=>LEGACY_PATHS.includes(p)&&game.legacy.earned[p])}
function legacyTier(path,key){ensureLegacyState();return Number(game.legacy.bonuses?.[path]?.[key]||0)}
function legacyRole(path){ensureLegacyState();return game.legacy.primary===path?'Primary':game.legacy.earned[path]?'Secondary':'Available'}
function legacyMultiplier(path){ensureLegacyState();return game.legacy.primary===path?1:.5}
function legacyActiveProjectCount(){ensureLegacyState();return LEGACY_PATHS.filter(p=>game.legacy.projects[p]?.active&&!game.legacy.earned[p]).length}
function legacyVisible(){ensureLegacyState();return progressionAtLeast('smallCity')||legacyActiveProjectCount()>0||LEGACY_PATHS.some(p=>game.legacy.earned[p])}
function legacyStage(path){ensureLegacyState();const p=game.legacy.projects[path];return legacyProjectDefs[path]?.stages[p.completed]||null}
function legacyStageReady(path){const s=legacyStage(path);return !!(s&&(!s.requires||s.requires()))}
function startLegacyProject(path){ensureLegacyState();const p=game.legacy.projects[path],def=legacyProjectDefs[path];if(!def||game.legacy.earned[path])return;if(!game.legacy.primary){game.legacy.primary=path;game.logs.unshift(eventStamp()+' Legacy direction declared: '+def.name+' will be your Primary Legacy unless abandoned before Stage 2.')}else if(game.legacy.primary!==path&&!game.legacy.primaryLocked){const old=game.legacy.projects[game.legacy.primary];if(old&&old.completed===0)game.legacy.primary=path}p.active=true;game.logs.unshift(eventStamp()+' Legacy project started: '+def.name+'.');refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function abandonLegacyProject(path){ensureLegacyState();const p=game.legacy.projects[path],def=legacyProjectDefs[path];if(!p?.active||p.completed>0||game.legacy.primaryLocked&&game.legacy.primary===path){game.logs.unshift(eventStamp()+' This legacy can no longer be abandoned. Stage 2 has begun.');renderEvents();return}p.active=false;if(game.legacy.primary===path)game.legacy.primary=null;game.logs.unshift(eventStamp()+' Legacy project abandoned: '+def.name+'.');refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function completeLegacyStage(path){ensureLegacyState();const p=game.legacy.projects[path],def=legacyProjectDefs[path],stage=legacyStage(path);if(!def||!stage||game.legacy.earned[path])return;if(!p.active)startLegacyProject(path);if(!legacyStageReady(path)){game.logs.unshift(eventStamp()+' Legacy stage locked: '+stage.text);renderEvents();return}if(!canAfford(stage.cost)){game.logs.unshift(eventStamp()+' Legacy stage needs: '+formatCost(missingCost(stage.cost))+'.');renderEvents();return}payCost(stage.cost);p.completed++;if(p.completed>=1&&game.legacy.primary===path)game.legacy.primaryLocked=true;if(p.completed>=def.stages.length){game.legacy.earned[path]=true;p.active=false;if(!game.legacy.pendingChoices.includes(path))game.legacy.pendingChoices.push(path);game.logs.unshift(eventStamp()+' Legacy earned: '+def.name+'. Choose a permanent '+legacyRole(path)+' bonus.');saveLegacyArchive();refreshAll();showLegacyBonusChoice(path);return}game.logs.unshift(eventStamp()+' Legacy stage complete: '+def.name+' - '+stage.name+'.');refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function showLegacyBonusChoice(path){ensureLegacyState();const defs=legacyBonusDefs[path],role=legacyRole(path),mult=legacyMultiplier(path);if(!defs)return;showModal('Choose '+role+' Legacy Bonus','<div class="box-sub">This bonus applies to future runs. '+role+' legacies gain '+(mult===1?'full':'half')+' strength, and tiers stack without diminishing returns.</div>'+Object.entries(defs).map(([k,b])=>'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+b.name+'</span></div><div>Tier '+formatNum(legacyTier(path,k))+'</div></div><div class="box-sub">'+b.desc+'</div><button class="mini-btn save" data-legacy-bonus-path="'+path+'" data-legacy-bonus="'+k+'">Choose</button></div>').join(''));document.querySelectorAll('[data-legacy-bonus]').forEach(b=>b.onclick=()=>chooseLegacyBonus(b.dataset.legacyBonusPath,b.dataset.legacyBonus))}
function chooseLegacyBonus(path,key){ensureLegacyState();if(!legacyBonusDefs[path]?.[key])return;game.legacy.bonuses[path][key]=Number(game.legacy.bonuses[path][key]||0)+legacyMultiplier(path);game.legacy.pendingChoices=game.legacy.pendingChoices.filter(p=>p!==path);game.logs.unshift(eventStamp()+' Permanent legacy bonus chosen: '+legacyBonusDefs[path][key].name+' tier '+formatNum(game.legacy.bonuses[path][key])+'.');saveLegacyArchive();closeModal();refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function legacyArchivePayload(){ensureLegacyState();initWorldMap();return{version:1,savedAt:new Date().toISOString(),legacy:{earned:game.legacy.earned,bonuses:game.legacy.bonuses},world:{hostileFactions:game.world.hostileFactions||0,sectors:game.world.sectors||{},selectedSector:game.world.selectedSector||null,target:null}}}
function saveLegacyArchive(){try{localStorage.setItem(LEGACY_SAVE_KEY,JSON.stringify(legacyArchivePayload()))}catch(err){}}
function loadLegacyArchive(){try{return JSON.parse(localStorage.getItem(LEGACY_SAVE_KEY)||'null')}catch(err){return null}}
function applyLegacyArchiveToGame(){ensureLegacyState();const a=loadLegacyArchive();if(!a?.legacy)return;deepMerge(game.legacy.earned,a.legacy.earned||{});deepMerge(game.legacy.bonuses,a.legacy.bonuses||{});if(a.world){game.world=Object.assign(game.world||{},a.world);initWorldMap();recalcConqueredLand()}applyLegacyStartFeatures()}
function mergeLegacyBonusesFromArchive(){ensureLegacyState();const a=loadLegacyArchive();if(!a?.legacy)return;deepMerge(game.legacy.earned,a.legacy.earned||{});deepMerge(game.legacy.bonuses,a.legacy.bonuses||{})}
function applyLegacyStartFeatures(){ensureLegacyState();if(game.legacy.startApplied)return;const families=Math.floor(legacyTier('size','foundingFamilies')*5),militia=Math.floor(legacyTier('conquest','veteranMuster')),tradeGold=Math.floor((legacyTier('trade','trustedBrokers')+legacyTier('trade','caravanDiscipline'))*8);for(let i=0;i<families;i++)addAdultToJob('idle','peasants');for(let i=0;i<militia;i++)addAdultToJob('grunt','peasants');if(tradeGold>0)addResource('gold',tradeGold);game.legacy.startApplied=true;if(families||militia||tradeGold)game.logs.unshift(eventStamp()+' Legacy inheritance applied: '+families+' founding family members, '+militia+' militia, '+tradeGold+' gold credit.')}
function renderLegacyStageRow(path){const def=legacyProjectDefs[path],p=game.legacy.projects[path],stage=legacyStage(path),role=legacyRole(path),pending=game.legacy.pendingChoices.includes(path),earned=game.legacy.earned[path];if(earned)return'<div class="upgrade-row"><div class="upgrade-top"><div class="upgrade-name"><span>'+def.name+'</span></div><div class="good">'+role+' earned</div></div><div class="box-sub">'+def.theme+'. Permanent bonus pending: '+(pending?'yes':'no')+'.</div><div class="controls">'+(pending?'<button class="mini-btn save" data-legacy-action="bonus" data-legacy-path="'+path+'">Choose Bonus</button>':'')+'</div></div>';const label=stage?stage.name:'Complete',req=stage?stage.text:'All stages complete',ready=stage&&legacyStageReady(path),afford=stage&&canAfford(stage.cost),btnText=!p.active?'Start':ready&&afford?'Complete '+stage.name:ready?'Needs '+formatCost(missingCost(stage.cost)):'Locked';return'<div class="upgrade-row" title="'+req.replace(/"/g,'&quot;')+'"><div class="upgrade-top"><div class="upgrade-name"><span>'+def.name+'</span></div><div>'+role+' - Stage '+(p.completed+1)+'/3</div></div><div class="box-sub">'+def.theme+': '+req+'</div><div class="building-cost">Cost: '+formatCost(stage?.cost||{})+'</div><div class="controls"><button class="mini-btn save" data-legacy-action="'+(p.active?'stage':'start')+'" data-legacy-path="'+path+'" '+(p.active&&(!ready||!afford)?'disabled':'')+'>'+btnText+'</button>'+(p.active&&p.completed===0?'<button class="mini-btn" data-legacy-action="abandon" data-legacy-path="'+path+'">Abandon</button>':'')+'</div></div>'}
function renderLegacyProjectsPanel(){if(!legacyVisible())return'';ensureLegacyState();const summary='<div class="storage-row"><span>Primary Legacy</span><span>'+(game.legacy.primary?legacyProjectDefs[game.legacy.primary].name+(game.legacy.primaryLocked?' locked':' flexible'):'Not chosen')+'</span></div><div class="storage-row"><span>Earned</span><span>'+LEGACY_PATHS.filter(p=>game.legacy.earned[p]).length+'/3</span></div><div class="box-sub always-info">First project becomes Primary. You may abandon only before Stage 2. Other completed paths become Secondary and grant half-strength permanent bonuses.</div>';const wonder=LEGACY_PATHS.some(p=>game.legacy.earned[p])&&(progressionAtLeast('largeKingdom')||buildingCount('imperialPalace')>0)?'<div class="rule"></div><div class="storage-row"><span>Empire Wonder</span><span class="gold">Ready</span></div><div class="controls"><button class="mini-btn save" data-legacy-action="empire">Complete Empire Wonder</button></div>':'';return panelHtml('buildings','legacy_projects','Legacy Projects',summary+LEGACY_PATHS.map(renderLegacyStageRow).join('')+wonder,'summary-panel legacy-projects-panel')}
function attachLegacyProjectsToBuildings(){const html=renderLegacyProjectsPanel(),land=$('landUsePanel');if(!html||!land||document.querySelector('.legacy-projects-panel'))return;land.insertAdjacentHTML('afterend',html);bindCollapseToggles($('mainArea'));document.querySelectorAll('[data-legacy-action]').forEach(b=>b.onclick=e=>{e.stopPropagation();handleLegacyAction(b.dataset.legacyAction,b.dataset.legacyPath)})}
function handleLegacyAction(action,path){if(action==='start')startLegacyProject(path);else if(action==='stage')completeLegacyStage(path);else if(action==='abandon')abandonLegacyProject(path);else if(action==='bonus')showLegacyBonusChoice(path);else if(action==='empire')showRunCompletionScreen()}
function renderLegacyMainPanel(){if(!legacyVisible())return'';ensureLegacyState();const earned=LEGACY_PATHS.filter(p=>game.legacy.earned[p]).map(p=>legacyProjectDefs[p].name).join(', ')||'None',active=LEGACY_PATHS.filter(p=>game.legacy.projects[p]?.active&&!game.legacy.earned[p]).map(p=>legacyProjectDefs[p].name+' '+game.legacy.projects[p].completed+'/3').join(', ')||'None';return'<div class="rule"></div><div class="storage-row"><span>Primary Legacy</span><span>'+(game.legacy.primary?legacyProjectDefs[game.legacy.primary].name:'Not chosen')+'</span></div><div class="storage-row"><span>Active Legacy</span><span>'+active+'</span></div><div class="storage-row"><span>Earned Legacy</span><span>'+earned+'</span></div>'}
function renderLegacyActiveEffects(){if(!legacyVisible())return'';const pressure=legacyPressureScore();return'<div class="effect-row"><span>Legacy Pressure</span><span class="'+(pressure>45?'bad':pressure>15?'gold':'muted')+'">'+Math.round(pressure)+'%</span></div>'}
function legacyPressureScore(){ensureLegacyState();return LEGACY_PATHS.reduce((a,p)=>{const pr=game.legacy.projects[p];return a+(pr?.active&&!game.legacy.earned[p]?(pr.completed<=0?8:pr.completed===1?28:50):0)},0)}
function renderCollapseRecoveryPanel(){ensureLegacyState();const meters=game.crisis.meters||{},cooldowns=game.crisis.cooldowns||{},top=Object.entries(meters).sort((a,b)=>b[1]-a[1]).slice(0,3).filter(([,v])=>v>10),cooling=Object.entries(cooldowns).filter(([,v])=>v>0).slice(0,2);if(!game.crisis.active&&!top.length&&!cooling.length)return'';return'<div class="crisis-strip">'+(game.crisis.active?'<span class="crisis-chip bad"><b>Collapse</b> recovery '+game.crisis.recovery+'s</span>':'')+top.map(([k,v])=>'<span class="crisis-chip '+(v>70?'bad':'')+'"><b>'+k+'</b> '+Math.round(v)+'%</span>').join('')+cooling.map(([k,v])=>'<span class="crisis-chip"><b>'+k+'</b> cooldown '+formatClock(v).slice(3)+'</span>').join('')+'</div>'}
function showRunCompletionScreen(){ensureLegacyState();game.legacy.runComplete=true;saveLegacyArchive();showModal('Empire Wonder Complete','<div class="box-sub">The empire can end as a dynasty milestone. Earned legacy bonuses apply to the next run; continuing keeps this sandbox alive.</div><div class="storage-row"><span>Primary</span><span>'+(game.legacy.primary?legacyProjectDefs[game.legacy.primary].name:'None')+'</span></div><div class="storage-row"><span>Earned Paths</span><span>'+LEGACY_PATHS.filter(p=>game.legacy.earned[p]).length+'/3</span></div><div class="controls"><button class="mini-btn save" data-run-end="new">Found New World</button><button class="mini-btn" data-run-end="continue">Continue Empire</button><button class="mini-btn" data-run-end="abdicate">Abdicate</button></div>');document.querySelectorAll('[data-run-end]').forEach(b=>b.onclick=()=>handleRunEndChoice(b.dataset.runEnd))}
function handleRunEndChoice(choice){if(choice==='continue'){closeModal();game.logs.unshift(eventStamp()+' The empire continues. Legacy bonuses remain pending for a future restart.');refreshAll();return}saveLegacyArchive();localStorage.removeItem(SAVE_KEY);location.reload()}
function crisisLabel(k){return{starvation:'Starvation',housing:'Housing Pressure',unrest:'Unrest',raid:'Raid Panic',disaster:'Disaster Spiral',trade:'Trade Breakdown',land:'Land Overcrowding'}[k]||k}
function ensureCrisisCooldowns(){ensureLegacyState();game.crisis.cooldowns=Object.assign(defaultCrisisState().cooldowns,game.crisis.cooldowns||{});return game.crisis.cooldowns}
function crisisConditionScores(){const p=getJobProduction(),foodNet=p.food-getFoodConsumption()-getFoodSpoilage(),land=getLandStats(),disasters=activeDisasterEntries().length,tradeBad=game.hasMarket?Math.max(0,45-(game.trade?.standing||50)):0;return{starvation:starvationActive()?Math.min(16,5+Math.abs(Math.min(0,foodNet))*1.2+Math.min(8,game.population*.03)):0,housing:game.population>game.housing?Math.min(8,1.2+(game.population-game.housing)*.06):0,unrest:isSocialPressureActive()&&Math.max(game.crime,game.disorder)>35?Math.max(game.crime,game.disorder)*.055:0,raid:game.raidIncoming?9:game.raidAwakened&&game.threat>80?4:0,disaster:disasters?4+disasters*2:0,trade:tradeBad*.05,land:land.over?Math.min(7,1.5+land.over*.04):0}}
function crisisReliefScores(){const foodRelief=(game.resources.food||0)>0?Math.min(20,getFoodConsumption()):0,openHousing=Math.max(0,game.housing-game.population),land=getLandStats();return{starvation:foodRelief,housing:openHousing,unrest:Math.max(0,45-Math.max(game.crime,game.disorder))*.06,raid:game.raidIncoming?0:Math.max(0,55-game.threat)*.04,disaster:activeDisasterEntries().length?0:1.2,trade:game.hasMarket?Math.max(0,(game.trade?.standing||50)-45)*.05:1,land:land.over?0:Math.max(1,land.cap>0?(land.cap-land.used)/Math.max(25,land.cap)*3:1)}}
function triggerCrisisFactor(k){const label=crisisLabel(k);game.crisis.meters[k]=0;ensureCrisisCooldowns()[k]=300;game.crisis.history.unshift({reason:k,year:game.year,month:game.month,day:game.day});game.crisis.history=game.crisis.history.slice(0,10);if(k==='starvation'){const deaths=Math.min(game.population,Math.max(1,Math.ceil(game.population*.04)));if(deaths>0)losePopulation(deaths);game.popProgress=Object.assign({birth:0,migration:0,death:0},game.popProgress||{});game.popProgress.birth=0;game.popProgress.migration=Math.min(0,game.popProgress.migration);game.happiness=clamp(game.happiness-12,0,100);game.fear=clamp(game.fear+8,0,100);game.disorder=clamp(game.disorder+4,0,100);game.logs.unshift(eventStamp()+' Starvation crisis: '+deaths+' people died before emergency order returned. Births and migration are suppressed until food exists, and starvation is on a 5 minute cooldown.');return}if(k==='housing'){const over=Math.max(0,game.population-game.housing);if(over>0&&game.population>5)losePopulation(Math.max(1,Math.ceil(over*.08)));game.happiness=clamp(game.happiness-8,0,100);game.disorder=clamp(game.disorder+7,0,100)}else if(k==='unrest'){game.happiness=clamp(game.happiness-10,0,100);game.fear=clamp(game.fear+6,0,100);game.disorder=clamp(game.disorder+12,0,100);if(game.population>25)processDissentFactions()}else if(k==='raid'){game.fear=clamp(game.fear+10,0,100);game.happiness=clamp(game.happiness-5,0,100);if(updateRaidAwareness()){game.threat=100;triggerRaid()}}else if(k==='disaster'){const eligible=eligibleDisasters();if(eligible.length)startDisaster(eligible[Math.floor(Math.random()*eligible.length)]);else if(Math.random()<.5)damageRandomBuilding();game.happiness=clamp(game.happiness-5,0,100)}else if(k==='trade'){game.trade.standing=clamp((game.trade?.standing||50)-15,0,100);game.resources.gold=Math.max(0,(game.resources.gold||0)-Math.ceil(10+game.population*.02));game.happiness=clamp(game.happiness-5,0,100)}else if(k==='land'){damageRandomBuilding();game.happiness=clamp(game.happiness-6,0,100);game.disorder=clamp(game.disorder+5,0,100)}game.logs.unshift(eventStamp()+' Crisis triggered: '+label+'. The immediate damage landed, and this crisis is on a 5 minute cooldown.')}
function processCrisisMeters(){ensureLegacyState();const cooldowns=ensureCrisisCooldowns(),scores=crisisConditionScores(),relief=crisisReliefScores(),memory=1-clamp(legacyTier('size','crisisMemory')*.06,0,.65),pressure=legacyPressureScore()*.012;Object.keys(game.crisis.meters).forEach(k=>{if(cooldowns[k]>0){cooldowns[k]=Math.max(0,cooldowns[k]-1);game.crisis.meters[k]=clamp((game.crisis.meters[k]||0)-(relief[k]||1)-1,0,100);return}const score=scores[k]||0,linkedPressure=k==='starvation'&&!starvationActive()?0:pressure,inc=score*memory+linkedPressure,dec=inc?relief[k]||0:Math.max(1,relief[k]||0);game.crisis.meters[k]=clamp((game.crisis.meters[k]||0)+inc-dec,0,100);if(game.crisis.meters[k]>=100)triggerCrisisFactor(k)});if(!game.crisis.active){const vals=Object.values(game.crisis.meters),high=vals.filter(v=>v>=70).length;if(high>=3)beginCollapse('multiple connected crises')}processCollapseState()}
function beginCollapse(reason){game.crisis.active=true;game.crisis.recovery=180;game.crisis.stableTicks=0;game.crisis.history.unshift({reason,year:game.year,month:game.month,day:game.day});game.crisis.history=game.crisis.history.slice(0,10);game.happiness=clamp(game.happiness-10,0,100);game.fear=clamp(game.fear+8,0,100);game.disorder=clamp(game.disorder+10,0,100);game.logs.unshift(eventStamp()+' Collapse state begins: '+reason+' has gone unmanaged too long. Happiness, fear, and disorder now reflect the crisis.')}
function processCollapseState(){if(!game.crisis.active)return;const vals=Object.values(game.crisis.meters),avg=vals.reduce((a,v)=>a+v,0)/Math.max(1,vals.length),stable=vals.every(v=>v<35);game.crisis.recovery=Math.max(0,(game.crisis.recovery||180)-1);game.crisis.stableTicks=stable?(game.crisis.stableTicks||0)+1:0;if(game.time%10===0){game.happiness=clamp(game.happiness-1,0,100);game.fear=clamp(game.fear+1,0,100)}if(game.time%25===0&&avg>55){if(Math.random()<.45)damageRandomBuilding();if(game.population>5)losePopulation(Math.max(1,Math.ceil(game.population*.015)));game.happiness=clamp(game.happiness-2,0,100);game.disorder=clamp(game.disorder+3,0,100)}if(game.crisis.stableTicks>=30){game.crisis.active=false;game.crisis.recovery=0;Object.keys(game.crisis.meters).forEach(k=>game.crisis.meters[k]*=.35);game.logs.unshift(eventStamp()+' Collapse recovery succeeded. The settlement survives with scars.')}else if(game.crisis.recovery<=0||game.population<=0){failCollapseRecovery()}}
function failCollapseRecovery(){game.logs.unshift(eventStamp()+' Collapse recovery failed. The settlement falls back into a damaged thorp, but the world remembers.');Object.keys(game.crisis.meters).forEach(k=>game.crisis.meters[k]=0);game.crisis.active=false;game.crisis.recovery=0;['house','cottage','mansion','market','barracks','wall','watchtower','workshop','granary','lumberyard','quarry','farm'].forEach(k=>{if(game.buildings[k]>0)game.buildings[k]=Math.floor(game.buildings[k]*.65)});game.resources.food=Math.min(game.resources.food,25);game.resources.wood=Math.min(game.resources.wood,25);game.resources.stone=Math.min(game.resources.stone,25);if(game.population<5){for(let i=0;i<5;i++)addAdultToJob('idle','peasants')}game.population=Math.max(5,Math.min(game.population,50));syncPopulationAccounting();applyBuildingEffects();rebalanceWorkforce();saveLegacyArchive()}
function ensureRegionControl(){initWorldMap();const base=55+legacyTier('conquest','ironGarrisons')*8;ownedConquestCells().forEach(c=>{if(c.control==null)c.control=clamp(base,0,100);if(c.loyalty==null)c.loyalty=45;if(c.garrison==null)c.garrison=0;if(c.output==null)c.output=100;if(c.rebellionRisk==null)c.rebellionRisk=0})}
function processRegionControl(){if(game.time%30!==0)return;ensureRegionControl();ownedConquestCells().forEach(c=>{const support=(game.jobs.guard||0)+(game.jobs.soldier||0)+(game.jobs.priest||0)*.6,pressure=Math.max(0,game.disorder-35)*.04+Math.max(0,game.fear-65)*.025;c.control=clamp((c.control||55)+support*.015-pressure,0,100);c.loyalty=clamp((c.loyalty||45)+((c.control||0)>60?.6:-.8)-pressure*.2,0,100);c.rebellionRisk=clamp(100-c.control+(game.disorder||0)*.3-(c.loyalty||0)*.25,0,100);if(c.rebellionRisk>85&&Math.random()<.08){c.owner='enemy';game.world.hostileFactions=(game.world.hostileFactions||0)+1;game.logs.unshift(eventStamp()+' Rebellion: '+c.name+' broke away from your control.');recalcConqueredLand()}})}
function rushFinishCost(p){return Math.max(10,projectCostTotal(p)-projectPaidTotal(p))}
function rushBuildProject(id,mode){const p=(game.buildQueue||[]).find(x=>String(x.id)===String(id));if(!p||p.type==='remove')return;let cost=mode==='finish'?rushFinishCost(p):5;if((game.resources.gold||0)<cost)return;game.resources.gold-=cost;if(mode==='finish'){Object.entries(p.cost||{}).forEach(([r,c])=>p.paid[r]=c);completeBuildProject(p);game.buildQueue=(game.buildQueue||[]).filter(x=>!projectComplete(x));game.logs.unshift(eventStamp()+' Gold rushed completion: '+(buildingDefs[p.key]?.name||p.key)+'.')}else{let left=5;for(const r of Object.keys(p.cost||{})){if(left<=0)break;const need=Math.max(0,p.cost[r]-(p.paid[r]||0)),add=Math.min(left,need);p.paid[r]=(p.paid[r]||0)+add;left-=add}if(projectComplete(p)){completeBuildProject(p);game.buildQueue=(game.buildQueue||[]).filter(x=>!projectComplete(x))}game.logs.unshift(eventStamp()+' Spent 5 gold to rush '+(buildingDefs[p.key]?.name||p.key)+'.')}refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function inputResourceToProject(p){p.paid=p.paid||{};if(p.type==='remove'){const needs=Object.entries(p.cost||{}).filter(([r])=>(p.paid[r]||0)>0);if(!needs.length)return false;const r=needs[0][0],take=Math.min(1,p.paid[r]||0);p.paid[r]=Math.max(0,(p.paid[r]||0)-take);p.lastInput={resource:r,amount:take,timer:2};return true}const needs=Object.entries(p.cost||{}).filter(([r,c])=>(p.paid[r]||0)<c&&(game.resources[r]||0)>0);if(!needs.length)return false;needs.sort((a,b)=>(a[1]-(p.paid[a[0]]||0))-(b[1]-(p.paid[b[0]]||0)));const r=needs[0][0],take=Math.min(1,game.resources[r],p.cost[r]-(p.paid[r]||0));if(take<=0)return false;game.resources[r]-=take;p.paid[r]=(p.paid[r]||0)+take;p.lastInput={resource:r,amount:take,timer:2};return true}
function cancelBuildProject(id){const q=game.buildQueue||[],idx=q.findIndex(p=>String(p.id)===String(id));if(idx<0)return;const p=q[idx],name=buildingDefs[p.key]?.name||p.key;if(p.type!=='remove')Object.entries(p.paid||{}).forEach(([r,a])=>{if(a>0)addResource(r,a)});q.splice(idx,1);game.buildQueue=q;game.logs.unshift(eventStamp()+' Canceled queued '+(p.type==='remove'?'demolition':'construction')+': '+name+'.');refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function cancelAllBuildProjects(){const q=game.buildQueue||[];if(!q.length)return;let refunded=0;q.forEach(p=>{if(p.type!=='remove')Object.entries(p.paid||{}).forEach(([r,a])=>{if(a>0){addResource(r,a);refunded+=a}})});game.buildQueue=[];game.logs.unshift(eventStamp()+' Canceled all queued building work'+(refunded?' and refunded '+formatWhole(refunded)+' paid resources.':'.'));refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function completeBuildProject(p){if(p.type==='remove'){game.buildings[p.key]=Math.max(0,buildingCount(p.key)-1);applyBuildingEffects();game.logs.unshift(eventStamp()+' Demolition complete: '+buildingDefs[p.key].name+'.');return}if(p.type==='convert'){game.buildings[p.from]=Math.max(0,buildingCount(p.from)-1);game.buildings[p.key]=buildingCount(p.key)+1;applyBuildingEffects();game.logs.unshift(eventStamp()+' Conversion complete: '+buildingDefs[p.from].name+' -> '+buildingDefs[p.key].name+'.');return}game.buildings[p.key]=buildingCount(p.key)+1;applyBuildingEffects();game.logs.unshift(eventStamp()+' Construction complete: '+buildingDefs[p.key].name+'.')}
function processBuildQueue(){const q=game.buildQueue||[];q.forEach(p=>{if(p.lastInput&&p.lastInput.timer>0)p.lastInput.timer--;if(p.lastInput&&p.lastInput.timer<=0)delete p.lastInput});if(!q.length||game.jobs.builder<1)return;const totalRate=(game.jobs.builder||0)*(game.modifiers.buildResourcePerBuilder||1)*(game.modifiers.buildSpeedMultiplier||1);let work=Math.max(0,totalRate);while(work>=1){const active=activeBuildProjects();if(!active.length)break;let moved=false;for(const p of active){if(work<1)break;if(inputResourceToProject(p)){work--;moved=true;if(projectComplete(p))completeBuildProject(p)}}game.buildQueue=(game.buildQueue||q).filter(p=>!projectComplete(p));if(!moved)break}if(work>0&&Math.random()<work){const active=activeBuildProjects();for(const p of active){if(inputResourceToProject(p)){if(projectComplete(p))completeBuildProject(p);break}}game.buildQueue=(game.buildQueue||[]).filter(p=>!projectComplete(p))}}
function resourceFlingIcon(type,e){if(!e||!document.body)return;const icons={food:'🍎',wood:'🪵',stone:'🪨'};const el=document.createElement('div');el.className='resource-pop';el.textContent=icons[type]||'+';el.style.left=e.clientX+'px';el.style.top=e.clientY+'px';el.style.setProperty('--dx',(Math.random()*80-40)+'px');el.style.setProperty('--dy',(-70-Math.random()*55)+'px');el.style.setProperty('--rot',(Math.random()*90-45)+'deg');document.body.appendChild(el);el.addEventListener('animationend',()=>el.remove())}
function gatherResource(type,e){if(!(type in game.gather))return;resourceFlingIcon(type,e);game.resources[type]=clamp(game.resources[type]+getClickYield(type),0,game.storage[type]);refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function addAdultToJob(job,classType='peasants'){job=canHireJob(job)?job:'idle';addWorkerRecord(game,{age:'adults',classType,job});if(job==='builder')game.builderAutoReplace=true}
function moveExistingAdultToJob(job,classType='peasants'){job=canHireJob(job)?job:'idle';const changed=ageWorkerRecords(game,{from:'children',to:'adults',job,count:1});if(!changed)addWorkerRecord(game,{age:'adults',classType,job});if(job==='builder')game.builderAutoReplace=true}
function recruitVillagers(amount){ensureClassJobs();game.recruitOptions.amount=amount||game.recruitOptions.amount;amount=recruitAmountValue();if(!Number.isFinite(amount)||amount<=0)return;let job=canHireJob(game.recruitOptions.job)?game.recruitOptions.job:'idle',classType=game.recruitOptions.classType||'peasants',hired=0;if(classType==='elites'&&!eliteUnlocked())classType='peasants';for(let i=0;i<amount;i++){const cost=recruitClassCost(classType);if(!canAfford(cost))break;payCost(cost);addAdultToJob(job,classType);hired++}if(hired>0)game.logs.unshift(eventStamp()+' Hired '+hired+' '+classType+' as '+job+'.');refreshAll()}
function assignJob(job,amount){syncPopulationAccounting();if(!Object.prototype.hasOwnProperty.call(game.jobs,job))return;const age=game.jobAssignAge||'adults',elig=getWorkAgeEligibility(),idleAges=getIdleAgeCounts();if(amount==='max')amount=age&&idleAges[age]!=null?idleAges[age]:game.jobs.idle;if(amount==='-max')amount=-game.jobs[job];amount=Number(amount);if(!Number.isFinite(amount)||amount===0)return;if(amount>0){if(age==='children'&&!elig.children){game.logs.unshift(eventStamp()+' Policy prevents children from working.');refreshAll();return}if(age==='elders'&&!elig.elders&&job!=='priest'){game.logs.unshift(eventStamp()+' Policy prevents elder labor; elders may only serve as priests.');refreshAll();return}amount=Math.min(amount,idleAges[age]||0);if(amount<=0){game.logs.unshift(eventStamp()+' No idle '+age+' are available.');refreshAll();return}const moved=assignWorkerRecords(game,{from:'idle',to:job,age,count:amount});if(job==='builder'&&moved>0)game.builderAutoReplace=true}else{const remove=Math.abs(amount);const moved=assignWorkerRecords(game,{from:job,to:'idle',count:remove});if(job==='builder'&&moved>0)game.builderAutoReplace=false}game.patrols=clamp(game.patrols,0,game.jobs.guard+game.jobs.scout);refreshAll()}
function removeSpecificAge(age,amount,classType='peasants'){if(amount==='custom')amount=prompt('Remove how many '+age+'?','1');amount=Math.max(0,Number(amount)||0);if(amount<=0||!['children','adults','elders'].includes(age))return;classType=game.classes[classType]!=null?classType:'peasants';const removed=removeWorkerRecords(game,{age,classType,count:amount}).length;if(removed<=0){game.logs.unshift(eventStamp()+' No matching '+classType+' '+age+' to remove.');renderEvents();return}rebalanceWorkforce();game.logs.unshift(eventStamp()+' Removed '+removed+' '+classType+' '+age+'.');refreshAll();if(activeTab==='Population')renderPopulationTab()}
function enforceChildAdultRatio(){syncPopulationAccounting();let children=game.ages.children||0,adults=game.ages.adults||0;if(children<=0)return;if(adults<=0){moveExistingAdultToJob(game.builderAutoReplace&&game.jobs.builder<1?'builder':'idle','peasants');children--;adults++;game.logs.unshift(eventStamp()+' An older child came of age early to keep the hamlet functioning.')}const maxChildren=Math.max(0,(game.ages.adults||0)*BALANCE.population.childSupportPerAdult),excess=Math.max(0,(game.ages.children||0)-maxChildren);if(excess<=0)return;const promote=Math.ceil(excess*.75),lost=excess-promote;for(let i=0;i<promote;i++){if((game.ages.children||0)<=0)break;moveExistingAdultToJob(game.builderAutoReplace&&game.jobs.builder<1?'builder':takeQueuedChildJob(),'peasants')}if(lost>0)removeWorkerRecords(game,{age:'children',count:lost});game.logs.unshift(eventStamp()+' Child ratio corrected: '+promote+' became adults'+(lost?'; '+lost+' children were lost.':'.'))}
function bindMainAreaEvents(){['food','wood','stone'].forEach(type=>{const btn=$(type+'Btn'),card=$(type+'Card');if(btn)btn.onclick=e=>{e.stopPropagation();gatherResource(type,e)};if(card)card.onclick=e=>{if(e.target.tagName!=='BUTTON')gatherResource(type,e)}});document.querySelectorAll('[data-villager]').forEach(btn=>btn.onclick=()=>recruitVillagers(btn.dataset.villager));if($('clearEventsBtn'))$('clearEventsBtn').onclick=()=>{game.logs=[];renderEvents()}}
function bindResourceInputGuards(){document.querySelectorAll('.resource-card,.resource-card button').forEach(el=>{el.oncontextmenu=e=>e.preventDefault();el.ondblclick=e=>e.preventDefault()})}
function bindButtonFirstClickGuards(root=document){root.querySelectorAll('button').forEach(btn=>{btn.type='button';btn.style.pointerEvents='auto';if(btn.dataset.firstClickReady)return;btn.dataset.firstClickReady='1';btn.addEventListener('pointerdown',()=>{if(!btn.disabled)btn.classList.add('button-pressed')},{passive:true});btn.addEventListener('pointerup',()=>btn.classList.remove('button-pressed'),{passive:true});btn.addEventListener('pointerleave',()=>btn.classList.remove('button-pressed'),{passive:true})})}
function rebalanceWorkforce(){syncPopulationAccounting();const available=getWorkforceCapacity().total,order=['medic','sapper','scout','archer','soldier','guard','grunt','priest','builder','miner','woodcutter','farmer'];let assigned=order.reduce((a,k)=>a+(game.jobs[k]||0),0);for(const k of order){while(assigned>available&&game.jobs[k]>0){assignWorkerRecords(game,{from:k,to:'idle',count:1});assigned--}}syncPopulationAccounting();game.patrols=clamp(game.patrols,0,game.jobs.guard+game.jobs.scout)}
function losePopulation(c){let left=Math.max(0,Math.floor(c||0));for(const age of ['adults','elders','children']){if(left<=0)break;const removed=removeWorkerRecords(game,{age,count:left}).length;left-=removed}rebalanceWorkforce()}
function advanceCalendarDay(){game.day++;const len=MONTH_LENGTHS[game.month-1];if(game.day>len){game.day=1;game.month++;if(game.month>12){game.month=1;game.year++}}}
function isDropdownActive(){const el=document.activeElement;return !!(el&&el.matches&&el.matches('select,.select-control'))}
function refreshAll(){try{const holdDropdown=isDropdownActive();syncPopulationAccounting();ensureClassJobs();ensureJobAges();updateBrandTitle();getSocietyMetrics();updateAchievements();game.logs=game.logs.slice(0,120);renderResources();renderStorage();if(!holdDropdown){renderOverview();renderWorkers();if(activeTab==='Main')makeMainPanelsCompact()}renderEvents();renderSeason();renderSettlementSummary();renderEffects();renderThreat();iconifyActionButtons(document);bindInfoButtons();bindResourceInputGuards();bindButtonFirstClickGuards(document);applyGlobalTooltips(document);updateTabStates()}catch(err){console.error('Render failed:',err);const el=$('workersContent');if(el)el.innerHTML='<div class="bad">Render error: '+err.message+'</div>'}}
const SAVE_KEY='hamletOfWoodstockSaveV2';
const LEGACY_SAVE_KEY='hamletOfWoodstockLegacyV1';
function deepMerge(target,src){if(!src||typeof src!=='object')return target;Object.entries(src).forEach(([k,v])=>{if(v&&typeof v==='object'&&!Array.isArray(v)){if(!target[k]||typeof target[k]!=='object'||Array.isArray(target[k]))target[k]={};deepMerge(target[k],v)}else target[k]=v});return target}
function serializeGame(){const gameState=JSON.parse(JSON.stringify(game));gameState.devUnlockTabs=false;return JSON.stringify({version:2,savedAt:new Date().toISOString(),game:gameState,upgrades:Object.fromEntries(Object.entries(upgrades).map(([k,u])=>[k,{purchased:!!u.purchased,level:u.level||0}]))})}
function applyCompactUI(){document.body.classList.toggle('compact-ui',game.options.compact!==false)}
function applyExtendedInfo(){document.body.classList.toggle('extended-info',!!game.options.extendedInfo)}
function applyDisplayOptions(){applyCompactUI();applyExtendedInfo();document.body.classList.toggle('guidance-off',game.options.guidance===false)}
function saveGame(manual=true){try{localStorage.setItem(SAVE_KEY,serializeGame());if(manual){game.logs.unshift(eventStamp()+' Game saved.');refreshAll()}}catch(err){game.logs.unshift(eventStamp()+' Save failed: '+err.message);renderEvents()}}
function restoreUpgradeState(saved){Object.entries(saved||{}).forEach(([k,v])=>{if(upgrades[k]){if('purchased'in v)upgrades[k].purchased=!!v.purchased;if('level'in v)upgrades[k].level=Number(v.level)||0}})}
function loadGame(silent=false,text){try{const raw=text||localStorage.getItem(SAVE_KEY);if(!raw){if(!silent){game.logs.unshift(eventStamp()+' No saved game found.');renderEvents()}return false}const data=JSON.parse(raw);deepMerge(game,data.game||{});game.options=Object.assign({autosave:true,tickSpeed:1000,compact:true,extendedInfo:false,guidance:false},game.options||{});ensureTimeControl();game.realmMap=hydrateRealmMapState(game.realmMap,{stageKey:getProgressionStage().key});game.policies=Object.assign({focus:'balanced',growth:'balanced',birthPolicy:'normal',labor:'balanced',workAge:'onlyAdults',migration:'controlled',religion:'neutral'},game.policies||{});game.land=Object.assign({base:100,bonus:0,conquered:0},game.land||{});if(game.land.base<100)game.land.base=100;game.trade=Object.assign({routes:{},deals:0,caravanTimer:45,lastEvent:'No caravans yet.',standing:50,tariff:'balanced'},game.trade||{});game.trade.routes=Object.assign(Object.fromEntries(Object.keys(tradeRouteDefs).map(k=>[k,false])),game.trade.routes||{});game.disasters=Object.assign({active:{},cooldown:75,history:[]},game.disasters||{});game.disasters.active=Object.assign({},game.disasters.active||{});game.advisorSeen=Object.assign({},game.advisorSeen||{});game.jobAssignStep=Object.assign({global:'1'},game.jobAssignStep||{});game.jobAssignAge=game.jobAssignAge||'adults';game.buildQueue=Array.isArray(game.buildQueue)?game.buildQueue:[];game.ui=Object.assign({collapsed:{buildings:{},upgrades:{},population:{}}},game.ui||{});ensureUiState();game.modifiers=Object.assign({buildResourcePerBuilder:BALANCE.construction.baseResourcePerBuilder,buildParallelProjects:BALANCE.construction.baseParallelProjects,buildSpeedMultiplier:BALANCE.construction.baseSpeedMultiplier},game.modifiers||{});game.gather.food=BALANCE.resourceClick.base;game.gather.wood=BALANCE.resourceClick.base;game.gather.stone=BALANCE.resourceClick.base;if(!Object.prototype.hasOwnProperty.call(game.jobs,'sapper'))game.jobs.sapper=0;if(!Object.prototype.hasOwnProperty.call(game.jobs,'grunt'))game.jobs.grunt=0;game.devUnlockTabs=false;game.progression=Object.assign({buildingsUnlocked:false,populationUnlocked:false},game.progression||{});restoreUpgradeState(data.upgrades);if((game.injuries||0)>0&&(!game.injuryQueue||!game.injuryQueue.length))game.injuryQueue=[{count:game.injuries,timer:45}];syncPopulationAccounting();ensureBreakthroughState();initWorldMap();applyBuildingEffects();rebalanceWorkforce();applyDisplayOptions();applyTheme();updateBrandTitle();renderTimeControls();if(!silent)game.logs.unshift(eventStamp()+' Game loaded.');refreshAll();if(activeTab==='Main')bindMainAreaEvents();return true}catch(err){game.logs.unshift(eventStamp()+' Load failed: '+err.message);renderEvents();return false}}
const loadGameLegacyBase=loadGame;
loadGame=function(silent=false,text){const ok=loadGameLegacyBase(silent,text);if(ok){ensureLegacyState();mergeLegacyBonusesFromArchive();saveLegacyArchive();refreshAll()}return ok}
function exportSave(){const data=serializeGame();showModal('Export Save','<div class="box-sub">Copy this save text to keep a backup or move it to another browser.</div><textarea class="modal-textarea" readonly>'+data.replace(/</g,'&lt;')+'</textarea>')}
function importSave(){const raw=prompt('Paste exported save data:');if(!raw)return;if(loadGame(false,raw)){saveGame(false);game.logs.unshift(eventStamp()+' Imported save data.');refreshAll()}}
function resetSave(){if(!confirm('Reset the current village and delete the local saved game? This cannot be undone.'))return;localStorage.removeItem(SAVE_KEY);location.reload()}
function setTickSpeed(ms){game.options.tickSpeed=Number(ms)||1000;restartTick();saveGame(false);renderOptionsMenu()}
function toggleAutosave(){game.options.autosave=!game.options.autosave;saveGame(false);renderOptionsMenu()}
function toggleCompact(){game.options.compact=game.options.compact===false;applyDisplayOptions();saveGame(false);refreshAll();renderOptionsMenu()}
function toggleExtendedInfo(){game.options.extendedInfo=!game.options.extendedInfo;applyDisplayOptions();saveGame(false);refreshAll();renderOptionsMenu()}
function toggleGuidance(){game.options.guidance=game.options.guidance===false;applyDisplayOptions();saveGame(false);refreshAll();renderOptionsMenu()}
function themeOptions(){return[['classic','Classic'],['forest','Forest'],['ocean','Ocean'],['dusk','Dusk'],['ember','Ember'],['slate','Slate'],['parchment','Parchment'],['highcontrast','High Contrast']]}
function applyTheme(){const theme=game.options.theme||'classic';document.body.classList.remove('theme-classic','theme-forest','theme-ocean','theme-dusk','theme-ember','theme-slate','theme-parchment','theme-highcontrast');document.body.classList.add('theme-'+theme)}
function setTheme(theme){game.options.theme=theme;applyTheme();saveGame(false);renderOptionsMenu()}
function renderOptionsMenu(){showModal('Options','<div class="option-grid"><div class="storage-row"><span>Autosave</span><span>'+(game.options.autosave?'On':'Off')+'</span></div><div class="controls"><button class="mini-btn" id="toggleAutosaveBtn">Toggle Autosave</button></div><div class="storage-row"><span>Tick Speed</span><span>'+game.options.tickSpeed+' ms</span></div><div class="controls"><button class="mini-btn" data-speed="500">Fast</button><button class="mini-btn" data-speed="1000">Normal</button><button class="mini-btn" data-speed="2000">Slow</button></div><div class="storage-row"><span>Compact UI</span><span>'+(game.options.compact!==false?'On':'Off')+'</span></div><div class="controls"><button class="mini-btn" id="toggleCompactBtn">Toggle Compact UI</button></div><div class="storage-row"><span>Extended Info</span><span>'+(game.options.extendedInfo?'On':'Off')+'</span></div><div class="controls"><button class="mini-btn" id="toggleExtendedInfoBtn">Toggle Extended Info</button></div><div class="storage-row"><span>Color Scheme</span><span>'+(game.options.theme||'classic')+'</span></div><div class="controls">'+themeOptions().map(([v,t])=>'<button class="mini-btn" data-theme="'+v+'">'+t+'</button>').join('')+'</div><div class="rule"></div><div class="controls"><button class="mini-btn save" id="optionsSaveBtn">Save</button><button class="mini-btn" id="loadGameBtn">Load</button><button class="mini-btn" id="exportSaveBtn">Export</button><button class="mini-btn" id="importSaveBtn">Import</button><button class="mini-btn" id="resetSaveBtn">Reset</button></div></div>');if($('toggleAutosaveBtn'))$('toggleAutosaveBtn').onclick=toggleAutosave;if($('toggleCompactBtn'))$('toggleCompactBtn').onclick=toggleCompact;if($('toggleExtendedInfoBtn'))$('toggleExtendedInfoBtn').onclick=toggleExtendedInfo;document.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>setTickSpeed(b.dataset.speed));document.querySelectorAll('[data-theme]').forEach(b=>b.onclick=()=>setTheme(b.dataset.theme));if($('optionsSaveBtn'))$('optionsSaveBtn').onclick=()=>saveGame(true);if($('loadGameBtn'))$('loadGameBtn').onclick=()=>loadGame(false);if($('exportSaveBtn'))$('exportSaveBtn').onclick=exportSave;if($('importSaveBtn'))$('importSaveBtn').onclick=importSave;if($('resetSaveBtn'))$('resetSaveBtn').onclick=resetSave}
function optionHtml(items,current){return items.map(([v,t])=>'<option value="'+v+'" '+(v===current?'selected':'')+'>'+t+'</option>').join('')}
function policyOptionTip(type,value){const tips={focus:{balanced:'No modifiers.',agrarian:'+20% food production.',industrial:'+15% wood, +15% stone, -10% food, -5 happiness.',spiritual:'+5 happiness, +10% faith production, -5% food production.'},labor:{balanced:'No modifiers.',hard:'+10% food, wood, stone, and build production; -8 happiness; +6 fear.',relaxed:'-10% food, wood, stone, and build production; +8 happiness.'},growth:{balanced:'No modifiers.',encourage:'+20% birth, +10% food use, +2 happiness.',restrict:'-20% birth, -5% food use, -3 happiness.'},birthPolicy:{normal:'No modifiers.',encourage:'+25% birth, +8% food use, +1 happiness.',families:'+12% birth, +4% food use, +4 happiness.',restrict:'-35% birth, -4% food use, -2 happiness.'},migration:{controlled:'Normal migration.',open:'+2 immigration score, +3 happiness, -2 fear.',closed:'Blocks immigration, -4 happiness, +5 fear.'},religion:{neutral:'No religious policy modifiers.',mandatory:'+35% faith production, +7 fear, -8 happiness.',freedom:'-25% faith production, +8 happiness, -3 fear.',state:'+18% faith production, +4 fear.'},workAge:{everyone:'Adults, children, and elders can work. Children/elders are less efficient.',noElders:'Adults and children work; elders rest.',noKids:'Adults and elders work; children rest.',onlyAdults:'Only adults work.'},law:{curfew:'-10 crime, +5 disorder, +6 fear, -5 happiness, slight birth penalty.',policing:'-14 crime, -2 disorder, +4 fear, -2 happiness, -3% gold income.',taxRelief:'+7 happiness, +4% birth, -6 disorder, -12% gold income, -3% build speed.',publicWorks:'+20% build speed, +2 happiness, -4 disorder, +2 crime, -8% gold income, +2% food use.'}};return tips[type]?.[value]||''}
function policyOptionHtml(type,items,current){return items.map(([v,t])=>'<option value="'+v+'" title="'+policyOptionTip(type,v).replace(/"/g,'&quot;')+'" '+(v===current?'selected':'')+'>'+t+'</option>').join('')}
function panelByTitle(title){return Array.from(document.querySelectorAll('#mainArea .panel')).find(p=>p.querySelector('h3')?.textContent===title)}
function prependSummaryPanel(title,html){const panel=document.createElement('div');panel.className='panel summary-panel';panel.innerHTML='<h3>'+title+'</h3><div class="content">'+html+'</div>';const masonry=$('mainArea')?.querySelector('.masonry-layout'),col=masonry?.querySelector('.masonry-col');if(col)col.insertBefore(panel,col.firstChild);else $('mainArea')?.insertBefore(panel,$('mainArea').firstChild)}
function policySelectRow(type,label,items,current){const tip=policyOptionTip(type,current);return'<div class="policy-control"><label class="storage-row"><span>'+label+'</span><select class="select-control" data-policy-select="'+type+'" aria-label="'+label+'" title="'+tip.replace(/"/g,'&quot;')+'">'+policyOptionHtml(type,items,current)+'</select></label><div class="box-sub always-info policy-preview" data-policy-preview="'+type+'">'+tip+'</div></div>'}
function applyPolicySelectTooltips(){document.querySelectorAll('[data-policy-select]').forEach(sel=>{const update=()=>{const tip=policyOptionTip(sel.dataset.policySelect,sel.value);sel.title=tip;sel.dataset.uiTip=tip;const preview=document.querySelector('[data-policy-preview="'+sel.dataset.policySelect+'"]');if(preview)preview.textContent=tip};sel.oninput=update;sel.onchange=()=>{setPolicy(sel.dataset.policySelect,sel.value);update()};update()})}
function replacePolicyControlsWithSelects(){const panel=panelByTitle('Policies'),content=panel?.querySelector('.content');if(!content)return;content.innerHTML=policySelectRow('focus','Economic Focus',[['balanced','Balanced'],['agrarian','Agrarian'],['industrial','Industrial'],['spiritual','Spiritual']],game.policies.focus)+'<div class="rule"></div>'+policySelectRow('labor','Labor Policy',[['balanced','Balanced'],['hard','Hard Labor'],['relaxed','Relaxed']],game.policies.labor)+'<div class="rule"></div>'+policySelectRow('growth','Growth Policy',[['balanced','Balanced'],['encourage','Encourage'],['restrict','Restrict']],game.policies.growth)+'<div class="rule"></div>'+policySelectRow('birthPolicy','Birth Rate Policy',[['normal','Normal'],['encourage','Encourage Births'],['families','Support Families'],['restrict','Restrict Births']],game.policies.birthPolicy||'normal')+'<div class="rule"></div>'+policySelectRow('migration','Migration Policy',[['controlled','Controlled'],['open','Open'],['closed','Closed']],game.policies.migration)+'<div class="rule"></div>'+policySelectRow('religion','Religion Policy',[['neutral','Neutral'],['mandatory','Mandatory Worship'],['freedom','Religious Freedom'],['state','State Religion']],game.policies.religion)+'<div class="rule"></div>'+policySelectRow('workAge','Who Works',[['everyone','Everyone Works'],['noElders','Respect Your Elders'],['noKids','Let Them Be Kids'],['onlyAdults','Only Adults Work']],game.policies.workAge);addPolicyTooltips();applyPolicySelectTooltips()}
function enhanceTradeTab(){prependSummaryPanel('Trade Summary','<div class="storage-row"><span>Gold Income</span><span class="gold">+'+formatRate(getTradeGoldIncome())+'/s</span></div><div class="storage-row"><span>Deals</span><span>'+game.trade.deals+'</span></div><div class="storage-row"><span>Open Routes</span><span>'+Object.values(game.trade.routes||{}).filter(Boolean).length+'</span></div><div class="box-sub extra-info">Use exchange for resources, contracts for labor, and mercenaries for gold-based defense. Prices respond to season and stored scarcity.</div>');const identity=panelByTitle('Village Identity')?.querySelector('.content');if(identity){identity.innerHTML='<label class="storage-row"><span>Current</span><select class="select-control" id="identitySelect" aria-label="Village identity">'+optionHtml([['balanced','Balanced'],['agrarian','Agrarian'],['industrial','Industrial'],['spiritual','Spiritual']],game.identity)+'</select></label><div class="box-sub">Identity adjusts market prices and nudges the village toward a specialty.</div>';$('identitySelect').onchange=e=>setVillageIdentity(e.target.value)}const merc=panelByTitle('Mercenary Contracts')?.querySelector('.content');if(merc){merc.innerHTML='<div class="storage-row"><span>Cost</span><span>'+BALANCE.trade.mercenaryCost+' Gold each</span></div><label class="storage-row"><span>Hire Role</span><select class="select-control" id="mercJobSelect" aria-label="Mercenary role">'+optionHtml([['random','Random Military Job'],['guard','Guard'],['soldier','Soldier'],['archer','Archer'],['scout','Scout'],['sapper','Sapper'],['medic','Medic']],'random')+'</select></label><div class="controls"><button class="mini-btn" id="hireMercOne" '+((game.resources.gold||0)<BALANCE.trade.mercenaryCost?'disabled':'')+'>Hire 1</button><button class="mini-btn" id="hireMercFive" '+((game.resources.gold||0)<BALANCE.trade.mercenaryCost*5?'disabled':'')+'>Hire 5</button></div><div class="box-sub">Mercenaries are hired with gold and immediately join military jobs.</div>';$('hireMercOne').onclick=()=>hireMercenary($('mercJobSelect').value,1);$('hireMercFive').onclick=()=>hireMercenary($('mercJobSelect').value,5)}}
function applySocietyTooltips(){const tips={loyalty:'Loyalty measures willingness to stay and support the settlement. High happiness and health raise it; fear and disorder lower it.',obedience:'Obedience measures how strongly people follow rules. Fear and faith raise it, but disorder can weaken it.',education:'Education increases productivity over time, but an educated population can create more social tension if stability is poor.',health:'Health reduces mortality and injury pressure. Housing pressure, land overcrowding, and injuries lower it; medics raise it.'};document.querySelectorAll('[data-society-tip]').forEach(el=>{el.title=tips[el.dataset.societyTip]||''})}
function populationEraProgressPanel(){const stage=getProgressionStage(),rows=[['Thorp','0','Food, huts, gathering center, raw survival.',progressionAtLeast('thorp')],['Hamlet','50','Houses, farms, workshop, well, foragers, carpenter, palisade.',progressionAtLeast('hamlet')],['Small Village','101','Cottages, storage economy, tavern, blacksmith, herbalist, meeting hall, walls.',progressionAtLeast('village')],['Medium Village','500','Light crime appears, school/clinic governance pressure begins.',progressionAtLeast('mediumVillage')],['Big Village','1500','Large storage and administration pressure before town wealth.',progressionAtLeast('bigVillage')],['Town','2000','Market, gold, trade, town hall, courts, banking, customs, full society problems.',progressionAtLeast('smallTown')],['City','50k','Guild hall, university, foundry, districts, specialization.',progressionAtLeast('smallCity')],['Empire','20m','Senate, vassals, grand roads, palace, authority.',progressionAtLeast('largeKingdom')]],next=rows.find(r=>!r[3]);return'<div class="panel summary-panel"><h3>Era Progression</h3><div class="content"><div class="storage-row"><span>Current Era</span><span>'+stage.label+' - '+stage.focus+'</span></div>'+(next?'<div class="storage-row"><span>Next Era</span><span>'+next[0]+' at '+next[1]+' pop</span></div>':'<div class="storage-row"><span>Next Era</span><span>All listed eras reached</span></div>')+'<div class="rule"></div>'+rows.map(([name,pop,desc,done])=>'<div class="storage-row"><span>'+name+' <span class="muted">'+pop+'</span></span><span class="'+(done?'good':'muted')+'">'+(done?'Active':'Locked')+'</span></div><div class="box-sub always-info">'+desc+'</div>').join('')+'</div></div>'}
function enhancePopulationTab(){const m=getPopulationMetrics(),overview=panelByTitle('Population Overview'),needs=panelByTitle('Needs & Stability'),society=panelByTitle('Society');if(!panelByTitle('Era Progression'))$('mainArea')?.insertAdjacentHTML('afterbegin',populationEraProgressPanel());if(overview){overview.classList.add('summary-panel');overview.querySelector('h3').textContent='Population Summary';const c=overview.querySelector('.content');if(c&&!c.querySelector('[data-pop-summary="1"]'))c.insertAdjacentHTML('afterbegin','<div data-pop-summary="1"><div class="storage-row"><span>Population Cap</span><span>'+game.population+'/'+game.housing+'</span></div><div class="storage-row"><span>Stability</span><span>'+m.needs.overall+'%</span></div><div class="box-sub extra-info">Migrants and children can exceed housing, creating pressure to build more space.</div><div class="rule"></div></div>')}if(needs&&society){needs.querySelector('h3').textContent='Needs & Society';const nc=needs.querySelector('.content'),sc=society.querySelector('.content');if(nc&&sc&&!nc.querySelector('[data-merged-society="1"]'))nc.insertAdjacentHTML('beforeend','<div class="rule" data-merged-society="1"></div>'+sc.innerHTML);society.remove()}replacePolicyControlsWithSelects();applySocietyTooltips()}
function enhanceDeityTab(){const law=game.policies.religion||'neutral';prependSummaryPanel('Religion Summary','<div class="storage-row"><span>Law</span><span>'+law+'</span></div><div class="storage-row"><span>Deity</span><span>'+(getDeity()?.name||'None')+'</span></div><div class="storage-row"><span>Faith</span><span>'+formatWhole(game.resources.faith)+'</span></div><div class="box-sub extra-info">Choose law first, then deity only when worship is mandatory or state-run. Favor, rituals, doctrine, and deity upgrades shape long-term society.</div>');const chooser=panelByTitle('Choose Religious Law')?.querySelector('.content');if(chooser){chooser.innerHTML='<label class="storage-row"><span>Religious Law</span><select class="select-control" id="religionLawSelect" aria-label="Religious law"><option value="">Choose...</option>'+optionHtml([['mandatory','Mandatory Worship'],['state','State Worship'],['freedom','Free Worship']],'')+'</select></label><div class="box-sub">Free worship removes the deity requirement.</div>';$('religionLawSelect').onchange=e=>{if(e.target.value)chooseReligiousLaw(e.target.value)}}}
function applyMilitaryTooltips(){const tips={fortifyTownBtn:'Spend 25 wood and 15 stone to temporarily strengthen defenses and lower raid threat.',mobilizeCiviliansBtn:'During an active raid, conscript available civilians as weaker temporary soldiers.',sacrificeDefenseBtn:'Spend 20 food, wood, or stone to lower raid threat and reinforce defenses.',scoutTargetBtn:'Scout the selected conquest target. Better scouting upgrades reveal more exact enemy strength, walls, and units.',startConquestBtn:'Start an offensive raid against the selected target using your current military.',backWorldBtn:'Return from the local 5x5 area map to the world map.'};Object.entries(tips).forEach(([id,tip])=>{if($(id))$(id).title=tip});document.querySelectorAll('.nation-cell').forEach(b=>{b.title='Select this nation as a conquest target.'});document.querySelectorAll('.world-sector').forEach(b=>{b.title='Open this region and view its nearby conquest targets.'})}
function enhanceMilitaryTab(){const arms=Math.round(getCombinedArmsBonus()*100),enemy=game.currentRaid?.enemyUnits||null,match=enemy?getMatchupModifier(enemy):null;prependSummaryPanel('Military Summary','<div class="storage-row"><span>Defense</span><span class="good">'+Math.round(getDefensePower(enemy))+'</span></div><div class="storage-row"><span>Combined Arms</span><span class="good">+'+arms+'%</span></div>'+(match?'<div class="storage-row"><span>Matchup</span><span class="'+(match.mod>=1?'good':'bad')+'">'+Math.round(match.mod*100)+'%</span></div>':'')+'<div class="storage-row"><span>Raid</span><span>'+(game.raidIncoming?'Respond':game.raidAwakened?Math.round(game.threat)+'%':'Dormant')+'</span></div><div class="storage-row"><span>Target</span><span>'+(game.world.target||'None')+'</span></div><div class="box-sub extra-info">Use balanced lines: guards/soldiers protect archers, sappers counter walls, scouts reveal threats, and cavalry-heavy enemies punish archer-only defenses.</div>');applyMilitaryTooltips()}
function wrapRender(fn,after){return function(){const result=fn.apply(this,arguments);after&&after.apply(this,arguments);return result}}
const getTradeGoldIncomeLegacyBase=getTradeGoldIncome;
getTradeGoldIncome=function(){return getTradeGoldIncomeLegacyBase()*(1+legacyTier('trade','trustedBrokers')*.06)}
const nextCaravanDelayLegacyBase=nextCaravanDelay;
nextCaravanDelay=function(){return Math.max(BALANCE.trade.minCaravanDelay,Math.round(nextCaravanDelayLegacyBase()*(1-clamp(legacyTier('trade','caravanDiscipline')*.04,0,.8))))}
const getDefensePowerLegacyBase=getDefensePower;
getDefensePower=function(enemyUnits=null){return getDefensePowerLegacyBase(enemyUnits)*(1+legacyTier('conquest','veteranMuster')*.06)}
const getScoutingLevelLegacyBase=getScoutingLevel;
getScoutingLevel=function(){return getScoutingLevelLegacyBase()+Math.floor(legacyTier('conquest','cartographerCorps'))}
const getHousingPressureLegacyBase=getHousingPressure;
getHousingPressure=function(){return getHousingPressureLegacyBase()*(1-clamp(legacyTier('size','crisisMemory')*.05,0,.6))}
const applyBuildingEffectsLegacyBase=applyBuildingEffects;
applyBuildingEffects=function(){applyBuildingEffectsLegacyBase();const extra=legacyTier('size','efficientHomesteads');if(extra>0)game.housing+=Math.floor((buildingCount('hut')+buildingCount('house')+buildingCount('cottage')+buildingCount('mansion'))*extra)}
renderSettlementSummary=wrapRender(renderSettlementSummary,()=>{const el=$('summaryContent');if(!el)return;const extra=renderCollapseRecoveryPanel()+renderLegacyMainPanel();if(extra)el.insertAdjacentHTML('beforeend','<div data-summary-extra="legacy">'+extra+'</div>')});
renderEffects=wrapRender(renderEffects,()=>{const el=$('effectsContent');if(!el)return;const extra=renderCollapseRecoveryPanel()+renderLegacyActiveEffects();if(extra)el.insertAdjacentHTML('afterbegin','<div data-effects-extra="legacy">'+extra+'</div>')});
function showPreBarracksGrunts(){if(buildingCount('barracks')>0)return;const panel=panelByTitle('Assign Units'),content=panel?.querySelector('.content');if(!content)return;content.innerHTML='<div class="storage-row"><span>Idle Adults Available</span><span>'+game.jobs.idle+'</span></div>'+militaryQuickRow('grunt','Grunts','half-strength emergency infantry')+'<div class="box-sub always-info">Build a Barracks to unlock guards, soldiers, archers, scouts, sappers, and medics.</div>';content.querySelectorAll('[data-mil-job][data-mil-amount]').forEach(b=>b.onclick=()=>{assignJob(b.dataset.milJob,b.dataset.milAmount);renderMilitaryTab()})}
renderMilitaryTab=wrapRender(renderMilitaryTab,()=>{showPreBarracksGrunts();applyMilitaryTooltips();applyGlobalTooltips($('mainArea')||document)});
function applyAccessibilityLabels(){const labels={food:'Food resource. Click card to harvest food.',wood:'Wood resource. Click card to cut wood.',stone:'Stone resource. Click card to mine stone.',gold:'Gold resource details.',faith:'Faith resource details.'};['food','wood','stone','gold','faith'].forEach(r=>{const card=$(r+'Card'),eye=document.querySelector('[data-resource-eye="'+r+'"]'),btn=$(r+'Btn');if(card){card.setAttribute('role',r==='food'||r==='wood'||r==='stone'?'button':'group');card.setAttribute('aria-label',labels[r]||r)}if(eye)eye.setAttribute('aria-label','View '+r+' details');if(btn)btn.setAttribute('aria-label',btn.textContent)});[['populationEye','View population details'],['seasonEye','View season details'],['happinessEye','View happiness details'],['fearEye','View fear details']].forEach(([id,label])=>{if($(id))$(id).setAttribute('aria-label',label)});if($('overviewThreatBox')){$('overviewThreatBox').setAttribute('role','button');$('overviewThreatBox').setAttribute('tabindex','0');$('overviewThreatBox').setAttribute('aria-label','View raid threat or respond to raid');$('overviewThreatBox').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showRaidPanel()}}}document.querySelectorAll('.mini-btn,.top-btn,.tab,.nation-cell,.world-sector,.panel-toggle,.idle-tile,.action-btn,.select-control').forEach(el=>{if(!el.getAttribute('aria-label'))el.setAttribute('aria-label',(el.textContent||el.value||el.id||'Control').trim().replace(/\\s+/g,' '))});bindButtonFirstClickGuards(document)}
function applyGlobalTooltips(root=document){const tips={'Total Population':'All children, adults, and elders currently counted in the settlement.','Population Cap':'Housing capacity. Migrants and children can exceed it, causing pressure to build more homes.','Housing':'Available housing from huts, houses, cottages, and mansions.','Idle Adults':'Adults available for assignment under the current age-work policy.','Idle Children':'Children not working. Children consume half food and can work only under permissive age policy.','Idle Elders':'Elders not working. Elders consume half food and can always be assigned as priests when available.','Injured':'People temporarily removed from useful work until healed.','Children':'Young population; grows into adults over time and consumes half as much food.','Adults':'Primary workforce and military pool.','Elders':'Older population; consume half food and can serve as priests.','Food Need':'How secure the food supply is for the current population.','Housing Need':'How well current housing covers the population.','Morale':'A blend of happiness and low fear.','Overall Stability':'A combined score from food, housing, morale, and land pressure.','Crime Pressure':'Hidden early. Later, wealth and population create crime unless controlled by guards, laws, and priests.','Disorder Pressure':'Hidden early. Later, fear, overcrowding, and low morale create unrest.','Security Need':'How urgently the settlement needs guards, patrols, laws, or priests.','Land Used':'Buildings consume land unless noted. Going over cap creates land overcrowding.','Land Overcrowding':'Pressure from using more land than the current cap supports.','Active Builders':'Builders required to add resources to the construction queue.','Settlement Age':'Progression stage based on population and systems unlocked.','Labor Policy':'Adjusts production, fatigue, happiness, and fear.','Economic Focus':'Specializes the settlement economy.','Growth Policy':'Broad population-growth posture.','Birth Rate Policy':'Directly changes birth rate and family pressure.','Migration Policy':'Controls immigration and emigration behavior.','Religion Policy':'Sets how religion shapes faith, fear, and happiness.','Who Works':'Controls which ages are allowed to work.','Rationing':'Temporary lower food use at the cost of happiness.','Festival':'Temporary happiness boost.','Forced Labor':'Temporary production boost with higher fear and lower happiness.','Peasants':'Basic class. Cheap and flexible.','Skilled Workers':'Workshop-unlocked class with better productivity.','Elites':'Mansion-unlocked class that improves happiness but consumes more food.','Loyalty':'Willingness to stay and support the settlement.','Obedience':'Willingness to follow rules. Fear and faith increase it; disorder weakens it.','Education':'Raises productivity but can increase social tension if stability is poor.','Health':'Reduces mortality, injury pressure, and migration loss.'};root.querySelectorAll('.storage-row span:first-child,.effect-row span:first-child,label.storage-row span:first-child').forEach(el=>{const key=el.textContent.trim().replace(/\\s+/g,' ');if(!el.title&&tips[key])el.title=tips[key]});root.querySelectorAll('[data-law]').forEach(el=>{if(!el.title)el.title='Toggle this law. Laws alter fear, happiness, stability, or construction.'});root.querySelectorAll('[data-edict]').forEach(el=>{if(!el.title)el.title='Start this temporary edict. Edicts expire after their timer runs out.'});root.querySelectorAll('[data-upgrade]').forEach(el=>{if(!el.title)el.title='Buy this upgrade. Hover the upgrade row for exact effects and requirements.'});root.querySelectorAll('[data-build]').forEach(el=>{if(!el.title)el.title='Queue this building. Builders add resources over time instead of instantly completing it.'});root.querySelectorAll('.select-control').forEach(el=>{if(!el.title&&el.getAttribute('aria-label'))el.title='Choose '+el.getAttribute('aria-label')+'. The selected option changes gameplay immediately.'});root.querySelectorAll('.building-card,.upgrade-row,.worker-row').forEach(el=>{if(!el.title){const desc=el.querySelector('.building-effects,.building-desc,.box-sub')?.textContent?.trim();if(desc)el.title=desc}})}
renderBuildingsTab=wrapRender(renderBuildingsTab,()=>{showFundedBuildCounts($('mainArea')||document);iconifyActionButtons($('mainArea')||document);applyGlobalTooltips($('mainArea')||document)});
renderUpgradesList=wrapRender(renderUpgradesList,()=>applyGlobalTooltips($('upgradesContent')||document));
function renderRecruitControls(){const el=$('recruitControls');if(!el)return;const opts=game.recruitOptions,amounts=[['1','+1'],['10','+10'],['100','+100'],['max','+Max'],['custom','Custom: '+(opts.customAmount||1)]],jobs=[['idle','Idle'],['farmer','Farmer'],['woodcutter','Woodcutter'],['miner','Miner'],['builder','Builder'],['priest','Priest'],['guard','Guard'],['soldier','Soldier'],['archer','Archer'],['scout','Scout'],['medic','Medic'],['sapper','Sapper']].filter(([j])=>canHireJob(j));if(opts.classType==='skilled'&&buildingCount('workshop')<=0)opts.classType='peasants';if(opts.classType==='elites'&&!eliteUnlocked())opts.classType='peasants';const classes=[['peasants','Peasant']];if(buildingCount('workshop')>0)classes.push(['skilled','Skilled']);else classes.push(['peasants','Undiscovered: Workshop required']);if(eliteUnlocked())classes.push(['elites','Elite']);else classes.push(['peasants','Undiscovered: Mansion required']);el.innerHTML='<select class="select-control" id="recruitAmountSelect" aria-label="Villagers to hire">'+optionHtml(amounts,opts.amount)+'</select><select class="select-control" id="recruitJobSelect" aria-label="Hiring job">'+optionHtml(jobs,opts.job)+'</select><select class="select-control" id="recruitClassSelect" aria-label="Hiring class">'+optionHtml(classes,opts.classType)+'</select><button class="mini-btn save" id="hireVillagerBtn">Hire</button>';$('recruitAmountSelect').onchange=e=>setRecruitOption('amount',e.target.value);$('recruitJobSelect').onchange=e=>setRecruitOption('job',e.target.value);$('recruitClassSelect').onchange=e=>setRecruitOption('classType',e.target.value);$('hireVillagerBtn').onclick=()=>recruitVillagers(opts.amount)}
renderTradeTab=wrapRender(renderTradeTab,()=>{enhanceTradeTab();applyAccessibilityLabels();applyGlobalTooltips($('mainArea')||document)});
renderPopulationTab=wrapRender(renderPopulationTab,()=>{enhancePopulationTab();applyAccessibilityLabels();applyGlobalTooltips($('mainArea')||document)});
renderDeityTab=wrapRender(renderDeityTab,()=>{enhanceDeityTab();applyAccessibilityLabels();applyGlobalTooltips($('mainArea')||document)});
renderMilitaryTab=wrapRender(renderMilitaryTab,()=>{enhanceMilitaryTab();applyAccessibilityLabels();applyGlobalTooltips($('mainArea')||document)});
renderOptionsMenu=wrapRender(renderOptionsMenu,()=>{const body=$('resourceDetailBody');if(!body)return;const themeRow=Array.from(body.querySelectorAll('.storage-row')).find(r=>r.textContent.includes('Color Scheme'));const themeControls=Array.from(body.querySelectorAll('.controls')).find(c=>c.querySelector('[data-theme]'));if(themeRow&&themeControls){themeControls.innerHTML='<select class="select-control" id="themeSelect" aria-label="Color scheme">'+optionHtml(themeOptions(),game.options.theme||'classic')+'</select>';$('themeSelect').onchange=e=>setTheme(e.target.value)}const rule=body.querySelector('.rule');if(rule&&!$('toggleGuidanceBtn')){const row=document.createElement('div');row.innerHTML='<div class="storage-row"><span>Tips & Guidance</span><span>'+(game.options.guidance===false?'Off':'On')+'</span></div><div class="controls"><button class="mini-btn" id="toggleGuidanceBtn">Toggle Tips</button></div><div class="box-sub always-info">Controls the Best Move card, early mini-goals, advisor hints, and growth highlights.</div>';rule.parentNode.insertBefore(row,rule);$('toggleGuidanceBtn').onclick=toggleGuidance}applyGlobalTooltips(body)});
function renderHelpMenu(){showModal('Help','<div class="help-list"><div><b>Tabs</b><div class="box-sub">Tabs unlock through buildings, population, market access, and military infrastructure. Achievements moved to the top button beside Help.</div></div><div><b>Seasons</b><div class="box-sub">Spring and Summer help food. Winter raises food use and weakens combat unless you invest in seasonal upgrades.</div></div><div><b>Jobs</b><div class="box-sub">Idle adults can become farmers, woodcutters, miners, builders, priests, guards, soldiers, archers, scouts, or medics. Injuries and elders reduce available labor.</div></div><div><b>Raids</b><div class="box-sub">Threat rises from population, crime, disorder, and overcrowding. Scouts, walls, watchtowers, fortresses, patrols, and divine protection reduce danger.</div></div><div><b>Disasters</b><div class="box-sub">Famine, fire, plague, embargoes, unrest, drought, locusts, floods, dragons, and succession crises can appear as the settlement grows. Active Effects shows the current counter percent and the next practical response.</div></div><div><b>Religion</b><div class="box-sub">Choose a religious law first. Free worship skips deity selection; mandatory and state worship require a deity and unlock deity upgrades.</div></div><div><b>Trade</b><div class="box-sub">Markets unlock exchange, routes, caravans, and gold income. Warehouses and roads improve trade value.</div></div><div><b>Saving</b><div class="box-sub">Use Save for localStorage. Options can load, reset, export, import, toggle autosave, change tick speed, or enable compact UI.</div></div></div>')}
function devAddPopulation(n){n=Number(n)||0;if(n<=0)return;for(let i=0;i<n;i++)addWorkerRecord(game,{age:'adults',classType:'peasants',job:'idle'});refreshAll()}
function devAddBuilding(k,n=1){if(!buildingDefs[k])return;game.buildings[k]=Math.max(0,buildingCount(k)+Number(n||1));applyBuildingEffects();refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function devSetThreat(v){game.raidAwakened=true;game.threat=clamp(Number(v)||0,0,100);if(game.threat>=100)triggerRaid();refreshAll()}
function devForceRaid(){game.raidAwakened=true;game.threat=100;triggerRaid();refreshAll();showRaidPanel()}
function devClearRaid(){game.raidIncoming=false;game.currentRaid=null;game.threat=0;refreshAll()}
function devUnlockAllBuildings(){Object.keys(buildingDefs).forEach(k=>game.buildings[k]=(game.buildings[k]||0)+1);game.logs.unshift(eventStamp()+' Dev: added +1 to every building.');applyBuildingEffects();refreshAll();if(activeTab==='Buildings')renderBuildingsTab()}
function devBuyAllUpgrades(){Object.values(upgrades).forEach(u=>{if(u.scaling)u.level=Math.max(1,u.level||0);else u.purchased=true;if(typeof u.apply==='function')u.apply()});refreshAll();if(activeTab==='Upgrades')renderUpgradesTab()}
function debugSection(title,rows){return'<div><b>'+title+'</b><div class="debug-unlocks">'+(rows.length?rows.join(''):'<div class="box-sub">None hidden.</div>')+'</div></div>'}
function showDebugUnlocks(){const hiddenBuildings=Object.entries(buildingDefs).filter(([k])=>missingPrereqs(k).length>0&&buildingCount(k)<=0).map(([k,d])=>'<div class="storage-row"><span>'+d.name+'</span><span>'+missingPrereqs(k).join(', ')+'</span></div>'),hiddenUpgrades=Object.entries(upgrades).filter(([,u])=>u.requires&&!u.requires()&&!isUpgradeOwned(u)).map(([k,u])=>'<div class="storage-row"><span>'+u.name+'</span><span>'+(u.unlockText||'Prerequisite not met')+'</span></div>'),hiddenTabs=Object.entries(tabRequirements).filter(([name])=>!isTabUnlocked(name)).map(([name,r])=>'<div class="storage-row"><span>'+name+'</span><span>'+r.label+'</span></div>'),hiddenRoutes=Object.entries(tradeRouteDefs||{}).filter(([k,r])=>!game.trade.routes[k]&&r.requires&&!r.requires()).map(([k,r])=>'<div class="storage-row"><span>'+r.name+'</span><span>Route prerequisite unmet</span></div>');showModal('Debug Unlock Requirements','<div class="box-sub">Testing-only view. This does not unlock anything.</div>'+debugSection('Tabs',hiddenTabs)+debugSection('Buildings',hiddenBuildings)+debugSection('Upgrades',hiddenUpgrades)+debugSection('Trade Routes',hiddenRoutes))}
function renderDevMenu(){const el=$('devMenu');if(!el)return;el.innerHTML='<div class="dev-menu-title" id="devDragHandle"><span>Developer Menu</span><button class="mini-btn" id="devCloseBtn">Close</button></div><div class="dev-section"><div class="dev-section-title">Progression</div><button class="mini-btn" id="devToggleTabsBtn">'+(game.devUnlockTabs?'Lock Tabs':'Unlock Tabs')+'</button><div class="dev-row"><button class="mini-btn" id="devUnlockBuildingsBtn">+1 Each Building</button><button class="mini-btn" id="devBuyUpgradesBtn">Buy All Upgrades</button></div><button class="mini-btn" id="devDebugUnlocksBtn">Debug Unlock Requirements</button></div><div class="dev-section"><div class="dev-section-title">Resources</div><div class="dev-row three">'+['food','wood','stone'].map(r=>'<button class="mini-btn" data-dev-resource="'+r+'" data-dev-amount="100">+100 '+r+'</button>').join('')+'</div><div class="dev-row three">'+['food','wood','stone'].map(r=>'<button class="mini-btn" data-dev-resource="'+r+'" data-dev-amount="1000">+1000 '+r+'</button>').join('')+'</div><div class="dev-row"><button class="mini-btn" data-dev-resource="gold" data-dev-amount="500">+500 Gold</button><button class="mini-btn" data-dev-resource="faith" data-dev-amount="500">+500 Faith</button></div><div class="dev-row"><button class="mini-btn" data-dev-resource="gold" data-dev-amount="-500">-500 Gold</button><button class="mini-btn" data-dev-resource="faith" data-dev-amount="-500">-500 Faith</button></div></div><div class="dev-section"><div class="dev-section-title">Population & Society</div><div class="dev-row three"><button class="mini-btn" data-dev-pop="1">+1 Pop</button><button class="mini-btn" data-dev-pop="10">+10 Pop</button><button class="mini-btn" data-dev-pop="100">+100 Pop</button></div><div class="dev-row"><button class="mini-btn" id="devKillPopBtn">Kill 5</button><button class="mini-btn" id="devInjurePopBtn">Injure 5</button></div><div class="dev-row"><button class="mini-btn" id="devHappyBtn">+10 Happiness</button><button class="mini-btn" id="devFearBtn">+10 Fear</button></div><div class="dev-row"><button class="mini-btn" id="devCrimeBtn">+25 Crime</button><button class="mini-btn" id="devDisorderBtn">+25 Disorder</button></div></div><div class="dev-section"><div class="dev-section-title">Raids</div><div class="dev-row"><button class="mini-btn" id="devThreat50Btn">Threat 50%</button><button class="mini-btn" id="devThreat99Btn">Threat 99%</button></div><div class="dev-row"><button class="mini-btn" id="devForceRaidBtn">Trigger Raid</button><button class="mini-btn" id="devOpenRaidBtn">Open Raid Box</button></div><div class="dev-row"><button class="mini-btn" id="devWinRaidBtn">Win Raid</button><button class="mini-btn" id="devClearRaidBtn">Clear Raid</button></div></div><div class="dev-section"><div class="dev-section-title">Buildings</div><div class="dev-row"><button class="mini-btn" data-dev-building="hut">+Hut</button><button class="mini-btn" data-dev-building="workshop">+Workshop</button></div><div class="dev-row"><button class="mini-btn" data-dev-building="market">+Market</button><button class="mini-btn" data-dev-building="shrine">+Shrine</button></div><div class="dev-row"><button class="mini-btn" data-dev-building="barracks">+Barracks</button><button class="mini-btn" data-dev-building="wall">+Wall</button></div></div>';delete el.dataset.dragReady;bindDevMenuEvents();initDevMenuDrag()}
function bindDevMenuEvents(){const el=$('devMenu');if(!el)return;if($('devCloseBtn'))$('devCloseBtn').onclick=()=>el.classList.remove('show');if($('devToggleTabsBtn'))$('devToggleTabsBtn').onclick=()=>{game.devUnlockTabs=!game.devUnlockTabs;renderDevMenu();refreshAll()};el.querySelectorAll('[data-dev-resource]').forEach(btn=>btn.onclick=()=>{const r=btn.dataset.devResource,a=Number(btn.dataset.devAmount)||0;game.resources[r]=Math.max(0,(game.resources[r]||0)+a);refreshAll()});el.querySelectorAll('[data-dev-pop]').forEach(btn=>btn.onclick=()=>devAddPopulation(btn.dataset.devPop));el.querySelectorAll('[data-dev-building]').forEach(btn=>btn.onclick=()=>devAddBuilding(btn.dataset.devBuilding,1));if($('devUnlockBuildingsBtn'))$('devUnlockBuildingsBtn').onclick=devUnlockAllBuildings;if($('devBuyUpgradesBtn'))$('devBuyUpgradesBtn').onclick=devBuyAllUpgrades;if($('devDebugUnlocksBtn'))$('devDebugUnlocksBtn').onclick=showDebugUnlocks;if($('devKillPopBtn'))$('devKillPopBtn').onclick=()=>{losePopulation(Math.min(5,game.population));refreshAll()};if($('devInjurePopBtn'))$('devInjurePopBtn').onclick=()=>{addInjuries(Math.min(5,game.population||5),90);refreshAll()};if($('devHappyBtn'))$('devHappyBtn').onclick=()=>{game.happiness=clamp(game.happiness+10,0,100);refreshAll()};if($('devFearBtn'))$('devFearBtn').onclick=()=>{game.fear=clamp(game.fear+10,0,100);refreshAll()};if($('devCrimeBtn'))$('devCrimeBtn').onclick=()=>{game.crime=clamp(game.crime+25,0,100);refreshAll()};if($('devDisorderBtn'))$('devDisorderBtn').onclick=()=>{game.disorder=clamp(game.disorder+25,0,100);refreshAll()};if($('devThreat50Btn'))$('devThreat50Btn').onclick=()=>devSetThreat(50);if($('devThreat99Btn'))$('devThreat99Btn').onclick=()=>devSetThreat(99);if($('devForceRaidBtn'))$('devForceRaidBtn').onclick=devForceRaid;if($('devOpenRaidBtn'))$('devOpenRaidBtn').onclick=showRaidPanel;if($('devWinRaidBtn'))$('devWinRaidBtn').onclick=()=>{if(game.currentRaid){game.currentRaid.enemyPower=0;finishRaid(true,1,1)}};if($('devClearRaidBtn'))$('devClearRaidBtn').onclick=devClearRaid}
function bindVillageThemeDevControls(){if($('devStartVillageThemeBtn'))$('devStartVillageThemeBtn').onclick=()=>startVillageTheme();if($('devStopVillageThemeBtn'))$('devStopVillageThemeBtn').onclick=()=>stopVillageTheme();const volume=$('devVillageThemeVolume');if(volume){volume.value=String(getVillageThemeVolume());volume.oninput=e=>setMusicVolume(e.target.value)}}
function renderVillageThemeDevSection(){const el=$('devMenu');if(!el||$('devVillageThemeSection'))return;const section=document.createElement('div');section.className='dev-section';section.id='devVillageThemeSection';section.innerHTML='<div class="dev-section-title">Village Theme Test</div><div class="dev-row"><button class="mini-btn" id="devStartVillageThemeBtn">Start Theme</button><button class="mini-btn" id="devStopVillageThemeBtn">Stop Theme</button></div><label class="storage-row"><span>Volume</span><input id="devVillageThemeVolume" type="range" min="0" max="1" step="0.01" aria-label="Village theme volume" style="width:100%"></label><div class="box-sub always-info">16-bar D major Web Audio test loop.</div>';const buildings=Array.from(el.querySelectorAll('.dev-section-title')).find(title=>title.textContent.trim()==='Buildings')?.closest('.dev-section');el.insertBefore(section,buildings||null);bindVillageThemeDevControls()}
const renderDevMenuVillageThemeBase=renderDevMenu;
renderDevMenu=function(){renderDevMenuVillageThemeBase();renderVillageThemeDevSection()}
const bindDevMenuEventsVillageThemeBase=bindDevMenuEvents;
bindDevMenuEvents=function(){bindDevMenuEventsVillageThemeBase();bindVillageThemeDevControls()}
function initDevMenuDrag(){const el=$('devMenu'),handle=$('devDragHandle');if(!el||!handle||el.dataset.dragReady)return;el.dataset.dragReady='1';let dragging=false,dx=0,dy=0;handle.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;dragging=true;const rect=el.getBoundingClientRect();dx=e.clientX-rect.left;dy=e.clientY-rect.top;el.classList.add('dragging');handle.setPointerCapture?.(e.pointerId)});handle.addEventListener('pointermove',e=>{if(!dragging)return;const x=clamp(e.clientX-dx,4,window.innerWidth-el.offsetWidth-4),y=clamp(e.clientY-dy,4,window.innerHeight-el.offsetHeight-4);el.style.left=x+'px';el.style.top=y+'px';el.style.right='auto'});handle.addEventListener('pointerup',e=>{dragging=false;el.classList.remove('dragging');handle.releasePointerCapture?.(e.pointerId)})}
function makePopulationPanelsCollapsible(){ensureUiState();document.querySelectorAll('#mainArea .panel').forEach((panel,i)=>{const h=panel.querySelector('h3'),content=panel.querySelector('.content');if(!h||!content)return;const title=h.textContent.trim(),key=title.toLowerCase().replace(/[^a-z0-9]+/g,'_')+'_'+i,collapsed=!!game.ui.collapsed.population[key];if(!h.querySelector('.panel-toggle'))h.innerHTML='<button class="panel-toggle" data-collapse-scope="population" data-collapse-key="'+key+'" aria-label="Toggle '+title+'">'+(collapsed?'+':'-')+'</button><span>'+title+'</span>';content.style.display=collapsed?'none':''});bindCollapseToggles($('mainArea'))}
function makeMainPanelsCompact(){document.querySelectorAll('#mainArea .panel').forEach(panel=>panel.classList.add('compact-details'));const storage=Array.from(document.querySelectorAll('#mainArea .panel')).find(p=>p.querySelector('h3')?.textContent.includes('Resource Storage'));if(storage){const h=storage.querySelector('h3'),content=storage.querySelector('.content');storage.classList.add('detail-panel','storage-popover-panel');if(h&&content&&!h.querySelector('.resource-eye'))h.innerHTML='<span>Storage</span><button class="resource-eye" id="mainStorageInfo" title="View storage details">i</button>';if(content)content.style.display='none';if($('mainStorageInfo'))$('mainStorageInfo').onclick=e=>{e.stopPropagation();openInspector('Resource Storage',$('storageContent')?.innerHTML||'<div class="box-sub">No storage details.</div>','Resource')}}}
function iconifyActionButtons(root=document){root.querySelectorAll('[data-build]').forEach(btn=>{const c=btn.dataset.buildCount;if(c==='1'){btn.textContent='+';btn.classList.add('icon-btn');btn.title=btn.title||'Queue 1 building'}else{if(c!=='max'||!btn.textContent.startsWith('Max '))btn.textContent=c==='max'?'Max':'x'+c;btn.classList.add('icon-btn-wide')}});root.querySelectorAll('[data-cancel-build]').forEach(btn=>{btn.textContent='x';btn.classList.add('icon-btn');btn.title=btn.title||'Cancel project'});root.querySelectorAll('[data-cancel-all-builds]').forEach(btn=>{btn.textContent='Cancel All';btn.classList.add('icon-btn-wide')});root.querySelectorAll('[data-rush-build][data-rush-mode="boost"]').forEach(btn=>{btn.textContent='?';btn.classList.add('icon-btn')});root.querySelectorAll('[data-rush-build][data-rush-mode="finish"]').forEach(btn=>{btn.textContent='?';btn.classList.add('icon-btn')});root.querySelectorAll('[data-job-compact][data-dir="+"]').forEach(btn=>{btn.textContent='+';btn.classList.add('icon-btn')});root.querySelectorAll('[data-job-compact][data-dir="-"]').forEach(btn=>{btn.textContent='-';btn.classList.add('icon-btn')});root.querySelectorAll('.resource-eye').forEach(btn=>{if(btn.textContent.trim().toLowerCase()==='i')btn.title=btn.title||'Details'})}
function showFundedBuildCounts(root=document){root.querySelectorAll('[data-build][data-build-count="max"]').forEach(btn=>{const k=btn.dataset.build,n=maxQueueableBuildings(k);btn.textContent='Max '+n;btn.title='Queue up to '+n+' with current stored resources.'})}
function renderWorkers(){
  const el=$('workersContent');
  if(!el)return;
  const idle=getIdleAgeCounts(),elig=getWorkAgeEligibility(),jobs=getJobRows().filter(j=>j.show);
  game.jobAssignStep=game.jobAssignStep||{};
  game.jobAssignAge=game.jobAssignAge||'adults';
  const step=game.jobAssignStep.global||'1';
  const ageNote={adults:'Assignable adults. Injured adults are excluded from idle labor. Current who-works policy: '+workAgePolicyLabel(game.policies.workAge)+'.',children:(elig.children?'Children can currently work. ':'Policy prevents work for children. ')+'Current who-works policy: '+workAgePolicyLabel(game.policies.workAge)+'.',elders:(elig.elders?'Elders can currently work. ':'Policy prevents elder labor; elders can only be priests. ')+'Current who-works policy: '+workAgePolicyLabel(game.policies.workAge)+'.'};
  const idleTile=(age,label,value)=>'<button class="idle-tile clickable '+(game.jobAssignAge===age?'selected':'')+'" data-assign-age="'+age+'" title="'+ageNote[age]+'"><b>'+label+'</b><span>'+value+'</span><span class="muted">'+(game.jobAssignAge===age?'Selected':'Click to assign')+'</span></button>';
  el.innerHTML=
    '<div class="idle-strip">'+
      idleTile('adults','Idle Adults',idle.adults)+
      idleTile('children','Idle Children',idle.children)+
      idleTile('elders','Idle Elders',idle.elders)+
      '<div class="idle-tile"><b>Assign Amount</b><select class="select-control worker-step" id="globalJobStep" aria-label="Assignment amount"><option value="1" '+(step==='1'?'selected':'')+'>1</option><option value="5" '+(step==='5'?'selected':'')+'>5</option><option value="10" '+(step==='10'?'selected':'')+'>10</option><option value="100" '+(step==='100'?'selected':'')+'>100</option><option value="custom" '+(step==='custom'?'selected':'')+'>Custom</option><option value="max" '+(step==='max'?'selected':'')+'>Max</option></select><span class="muted">Used by all job buttons</span></div>'+
    '</div><div class="worker-grid">'+
    jobs.map(j=>'<div class="worker-compact-row"><button class="resource-eye" data-job-info="'+j.key+'" aria-label="View '+j.name+' details">i</button><div class="worker-compact-name"><b>'+j.name+'</b><span class="muted extra-info">'+j.note+'</span></div><div class="worker-count">'+(game.jobs[j.key]||0)+'</div><button class="mini-btn" data-job-compact="'+j.key+'" data-dir="-">-</button><button class="mini-btn" data-job-compact="'+j.key+'" data-dir="+">+</button></div>').join('')+
    '</div>';
  el.querySelectorAll('[data-assign-age]').forEach(btn=>btn.onclick=()=>{game.jobAssignAge=btn.dataset.assignAge;renderWorkers()});
  if($('globalJobStep'))$('globalJobStep').onchange=()=>{game.jobAssignStep.global=$('globalJobStep').value;if(game.jobAssignStep.global==='custom'){const n=Math.max(1,Math.floor(Number(prompt('Assign/remove how many workers?','1'))||1));game.jobAssignCustomAmount=n}};
  el.querySelectorAll('[data-job-compact]').forEach(btn=>btn.onclick=()=>{
    const key=btn.dataset.jobCompact,raw=game.jobAssignStep.global||'1',value=raw==='custom'?String(game.jobAssignCustomAmount||1):raw;
    assignJob(key,btn.dataset.dir==='+'?value:(value==='max'?'-max':-Number(value)));
  });
  el.querySelectorAll('[data-job-info]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();showJobDetails(btn.dataset.jobInfo)});
}
function uiSlug(v){return String(v||'panel').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'')||'panel'}
function uiBadge(text,kind='muted'){return'<span class="ui-badge '+kind+'">'+text+'</span>'}
function statChip(label,value,kind=''){return'<div class="stat-chip"><b>'+label+'</b><span class="'+kind+'">'+value+'</span></div>'}
function ensureLiveRegions(){if($('eventsContent')){$('eventsContent').setAttribute('aria-live','polite');$('eventsContent').setAttribute('aria-relevant','additions text')}if($('tabLockBanner')){$('tabLockBanner').setAttribute('role','status');$('tabLockBanner').setAttribute('aria-live','assertive')}let live=$('uiAssertiveLive');if(!live){live=document.createElement('div');live.id='uiAssertiveLive';live.className='sr-only';live.setAttribute('aria-live','assertive');live.setAttribute('aria-atomic','true');document.body.appendChild(live)}}
function announceUrgent(msg){ensureLiveRegions();if($('uiAssertiveLive'))$('uiAssertiveLive').textContent=msg}
function tooltipEl(){let el=$('uiTooltip');if(!el){el=document.createElement('div');el.id='uiTooltip';el.className='ui-tooltip';el.setAttribute('role','tooltip');document.body.appendChild(el)}return el}
function showUiTooltip(target,text){if(!text)return;const tip=tooltipEl();tip.textContent=text;tip.classList.add('show');const rect=target.getBoundingClientRect(),pad=10;let x=Math.min(window.innerWidth-tip.offsetWidth-pad,Math.max(pad,rect.left+rect.width/2-tip.offsetWidth/2)),y=rect.bottom+8;if(y+tip.offsetHeight>window.innerHeight-pad)y=Math.max(pad,rect.top-tip.offsetHeight-8);tip.style.left=x+'px';tip.style.top=y+'px'}
function hideUiTooltip(){const tip=$('uiTooltip');if(tip)tip.classList.remove('show')}
function bindRealTooltips(root=document){normalizeNativeTooltips(root);root.querySelectorAll('[data-ui-tip]').forEach(el=>{const txt=el.dataset.uiTip;if(!txt)return;if(!el.getAttribute('aria-describedby'))el.setAttribute('aria-describedby','uiTooltip');if(!el.getAttribute('aria-label')&&['BUTTON','SELECT'].includes(el.tagName))el.setAttribute('aria-label',el.textContent.trim().replace(/\s+/g,' ')||txt);if(el.dataset.tipBound)return;el.dataset.tipBound='1';el.addEventListener('mouseenter',()=>showUiTooltip(el,el.dataset.uiTip));el.addEventListener('mouseleave',hideUiTooltip);el.addEventListener('focus',()=>showUiTooltip(el,el.dataset.uiTip));el.addEventListener('blur',hideUiTooltip);el.addEventListener('pointerdown',()=>{if(matchMedia('(hover: none)').matches){showUiTooltip(el,el.dataset.uiTip);clearTimeout(el._tipTimer);el._tipTimer=setTimeout(hideUiTooltip,2400)}})})}
let inspectorController=null;
function ensureInspector(){
  if(inspectorController)return inspectorController;
  inspectorController=createInspectorHost({
    documentRef:document,
    onOpen:body=>{applyGameUiPass(body);bindDashboardDetails(body);bindRealTooltips(body);},
    onClose:()=>hideUiTooltip()
  });
  return inspectorController;
}
function openInspector(title,html,subtitle=''){
  const inspector=ensureInspector();
  inspector.open({title,html,subtitle});
  announceUrgent(String(title||'Details')+' opened in inspector');
}
function closeInspector(options){if(inspectorController)inspectorController.close(options)}
function applyDynamicOverviewCards(){
  const map=[
    [/settlement summary/i,'settlement-summary-card'],
    [/world overview|realm tableau/i,'world-overview-card'],
    [/population|labor/i,'population-labor-card'],
    [/well-being|happiness|fear/i,'wellbeing-card'],
    [/active effects/i,'active-effects-card'],
    [/recent events/i,'chronicle-card']
  ];
  document.querySelectorAll('#mainArea .panel').forEach(panel=>{
    const title=panel.querySelector('h3')?.textContent||'';
    const hit=map.find(([pattern])=>pattern.test(title));
    if(!hit)return;
    panel.classList.add('overview-card','dynamic-overview-card',hit[1]);
  });
  const events=document.querySelector('.events-panel');
  if(events){
    events.classList.add('chronicle-region');
    events.setAttribute('role','region');
    events.setAttribute('aria-label','Recent event chronicle');
  }
}
function applyAppShellFoundation(){
  const shell=document.querySelector('.wrap');
  if(shell){shell.classList.add('app-shell');shell.setAttribute('aria-label','Kingdom management interface')}
  const header=document.querySelector('.header');
  if(header){header.classList.add('app-header');header.setAttribute('role','banner')}
  const tabsEl=document.querySelector('.tabs');
  if(tabsEl){tabsEl.classList.add('progressive-nav');tabsEl.setAttribute('aria-label','Progression tabs')}
  const strip=document.querySelector('.resource-time-strip');
  if(strip){strip.setAttribute('role','region');strip.setAttribute('aria-label','Resources, time, and settlement status')}
  const resources=document.querySelector('.resources');
  if(resources){resources.setAttribute('role','region');resources.setAttribute('aria-label','Resource gathering and stores')}
  const overview=document.querySelector('.overview');
  if(overview){overview.setAttribute('role','region');overview.setAttribute('aria-label','Population, season, raid threat, and well-being')}
  if($('mainArea')){$('mainArea').classList.add('app-workspace');$('mainArea').setAttribute('role','main')}
  applyDynamicOverviewCards();
}
function enhanceModalState(open){const wrap=document.querySelector('.wrap');if(open)closeInspector({restoreFocus:false});document.body.classList.toggle('modal-open',!!open);if(wrap){try{wrap.inert=!!open}catch(_){}if(open)wrap.setAttribute('aria-hidden','true');else wrap.removeAttribute('aria-hidden')}if(!open)hideUiTooltip()}
const showModalUiBase=showModal;showModal=function(title,html){showModalUiBase(title,html);enhanceModalState(true);applyGameUiPass($('resourceDetailBody')||document);announceUrgent(String(title||'Dialog opened'))}
const closeModalUiBase=closeModal;closeModal=function(){enhanceModalState(false);closeModalUiBase()}
function defaultCollapsed(scope,key,shouldCollapse){ensureUiState();game.ui.collapsed[scope]=game.ui.collapsed[scope]||{};if(game.ui.collapsed[scope][key]===undefined)game.ui.collapsed[scope][key]=!!shouldCollapse}
function makePanelsDisclosure(scope,openTitles=[]){ensureUiState();game.ui.collapsed[scope]=game.ui.collapsed[scope]||{};const open=openTitles.map(uiSlug);document.querySelectorAll('#mainArea .panel').forEach(panel=>{const h=panel.querySelector('h3'),content=panel.querySelector('.content');if(!h||!content)return;const title=h.textContent.trim().replace(/^[+-]\s*/,'').trim(),key=uiSlug(title),shouldCollapse=!open.includes(key)&&!panel.classList.contains('summary-panel')&&!panel.classList.contains('primary-panel');defaultCollapsed(scope,key,shouldCollapse);let collapsed=!!game.ui.collapsed[scope][key];if(!h.querySelector('[data-stable-collapse]'))h.innerHTML='<button class="panel-toggle" data-stable-collapse="'+scope+'" data-stable-key="'+key+'" aria-label="Toggle '+title.replace(/"/g,'&quot;')+'">'+(collapsed?'+':'-')+'</button><span class="panel-title">'+title+'</span>';else h.querySelector('[data-stable-collapse]').textContent=collapsed?'+':'-';content.style.display=collapsed?'none':'';panel.classList.toggle('collapsed-panel',collapsed)});document.querySelectorAll('[data-stable-collapse]').forEach(btn=>{btn.onclick=e=>{e.stopPropagation();const scope=btn.dataset.stableCollapse,key=btn.dataset.stableKey;game.ui.collapsed[scope]=game.ui.collapsed[scope]||{};game.ui.collapsed[scope][key]=!game.ui.collapsed[scope][key];const panel=btn.closest('.panel'),content=panel?.querySelector('.content'),collapsed=!!game.ui.collapsed[scope][key];btn.textContent=collapsed?'+':'-';if(content)content.style.display=collapsed?'none':'';panel?.classList.toggle('collapsed-panel',collapsed)}})}
function labelPanelRoles(root=document){root.querySelectorAll('.panel').forEach(panel=>{const title=panel.querySelector('h3')?.textContent.trim()||'';if(/summary/i.test(title))panel.classList.add('summary-panel');if(/planning|policies|exchange|choose|market ledger|land use/i.test(title))panel.classList.add('primary-panel');if(/actions|defense|contracts|divine power|ritual/i.test(title))panel.classList.add('action-panel');if(/details|classes|routes|doctrine|upgrades|caravans|laws|edicts/i.test(title))panel.classList.add('detail-panel')})}
function addPanelCounts(root=document){root.querySelectorAll('.panel h3').forEach(h=>{if(h.querySelector('.category-count'))return;const panel=h.closest('.panel'),n=panel?.querySelectorAll('.upgrade-row,.building-card,.worker-compact-row,.nation-cell').length||0;if(n>1)h.insertAdjacentHTML('beforeend','<span class="category-count">'+uiBadge(n,'muted')+'</span>')})}
function buildingFilterOptions(){return [['all','All Buildings'],['Housing & Population','Housing'],['Storage','Storage'],['Food','Food'],['Trade & Gold','Trade'],['Faith & Religion','Faith'],['Military & Defense','Military'],['Happiness & Society','Society'],['Infrastructure','Infrastructure'],['Governance','Governance']]}
function populationSectionOptions(){return[['all','All'],['summary','Summary'],['policies','Policies'],['ages','Ages'],['society','Society']]}
function populationPanelSection(panel){const title=(panel.querySelector('h3')?.textContent||'').toLowerCase();if(/policy|law|edict/.test(title))return'policies';if(/age|class/.test(title))return'ages';if(/society|need|stability|crime|disorder/.test(title))return'society';return'summary'}
function addPopulationSectionNav(){if(activeTab!=='Population'||!$('mainArea'))return;ensureUiState();const current=game.ui.populationSection||'all';if(!$('populationSectionNav'))$('mainArea').insertAdjacentHTML('afterbegin','<div class="panel primary-panel" id="populationSectionNav"><h3>Population Sections</h3><div class="content"><div class="building-filter-chips">'+populationSectionOptions().map(([v,t])=>'<button class="mini-btn filter-chip '+(v===current?'active':'')+'" data-pop-section="'+v+'">'+t+'</button>').join('')+'</div></div></div>');document.querySelectorAll('[data-pop-section]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();ensureUiState();game.ui.populationSection=btn.dataset.popSection;renderPopulationTab()});document.querySelectorAll('#mainArea .panel').forEach(panel=>{if(panel.id==='populationSectionNav')return;const sec=populationPanelSection(panel);panel.style.display=current==='all'||current===sec?'':'none'})}
function simplifyBuildingActions(){const land=$('landUsePanel')?.querySelector('.content'),current=game.ui?.buildingFilter||'all';if(land&&!$('buildAmountSelect'))land.insertAdjacentHTML('afterbegin','<label class="storage-row"><span>Build Amount</span><select class="select-control" id="buildAmountSelect" aria-label="Build queue amount"><option value="1">1</option><option value="10">10</option><option value="100">100</option><option value="max">Max funded</option></select></label><label class="storage-row mobile-filter-row"><span>Category</span><select class="select-control" id="buildingFilterSelect" aria-label="Building category filter">'+optionHtml(buildingFilterOptions(),current)+'</select></label><div class="building-filter-chips" aria-label="Building filters">'+buildingFilterOptions().map(([v,t])=>'<button class="mini-btn filter-chip '+(v===current?'active':'')+'" data-building-filter="'+v+'">'+t+'</button>').join('')+'</div>');if($('buildingFilterSelect'))$('buildingFilterSelect').onchange=e=>{ensureUiState();game.ui.buildingFilter=e.target.value;renderBuildingsTab()};document.querySelectorAll('[data-building-filter]').forEach(b=>b.onclick=e=>{e.stopPropagation();ensureUiState();game.ui.buildingFilter=b.dataset.buildingFilter;renderBuildingsTab()});document.querySelectorAll('.building-card').forEach(card=>{const buttons=Array.from(card.querySelectorAll('[data-build]'));if(!buttons.length)return;const first=buttons.find(b=>b.dataset.buildCount==='1')||buttons[0];buttons.forEach(b=>{if(b!==first)b.remove()});first.textContent='+';first.classList.add('icon-btn');first.dataset.buildCount='ui';first.setAttribute('aria-label','Queue building with selected amount');first.onclick=e=>{e.stopPropagation();buildBuilding(first.dataset.build,$('buildAmountSelect')?.value||'1')}})}
function enhanceUpgradePanels(){defaultCollapsed('upgrades','purchased',true);addPanelCounts($('upgradesContent')||document);const purchased=Array.from(document.querySelectorAll('#upgradesContent .panel')).find(p=>/purchased/i.test(p.querySelector('h3')?.textContent||''));if(purchased){const key='purchased';game.ui.collapsed.upgrades[key]=game.ui.collapsed.upgrades[key]!==false;purchased.querySelector('.content').style.display=game.ui.collapsed.upgrades[key]?'none':'';purchased.classList.toggle('collapsed-panel',game.ui.collapsed.upgrades[key])}document.querySelectorAll('#upgradesContent .upgrade-row').forEach(row=>{const desc=row.querySelector('.box-sub')?.textContent.trim();if(desc)row.dataset.uiTip=desc})}
function enhanceTradeExchangeTable(){const panel=panelByTitle('Resource Exchange'),content=panel?.querySelector('.content');if(!content)return;const resources=['food','wood','stone','faith'].concat(unlockedProgressionResources()),amounts={food:20,wood:15,stone:12,faith:10,tools:5,influence:4,steel:3,knowledge:4,authority:2};content.innerHTML='<table class="table-compact"><thead><tr><th>Resource</th><th>Stock</th><th>Buy</th><th>Sell</th></tr></thead><tbody>'+resources.map(r=>{const price=getTradePrice(r),amount=amounts[r]||10,sellable=r!=='faith',stock=formatWhole(game.resources[r]||0)+(hasInfiniteStorage(r)?'':'/'+formatWhole(game.storage[r]||0));return'<tr><td><b>'+r.charAt(0).toUpperCase()+r.slice(1)+'</b></td><td>'+stock+'</td><td><button class="mini-btn" data-trade-buy="'+r+'" '+((game.resources.gold||0)<price.buy?'disabled':'')+' aria-label="Buy '+amount+' '+r+'">Buy '+amount+' <span class="ui-badge gold">'+price.buy+'g</span></button></td><td>'+(sellable?'<button class="mini-btn" data-trade-sell="'+r+'" '+((game.resources[r]||0)<amount?'disabled':'')+' aria-label="Sell '+amount+' '+r+'">Sell '+amount+' <span class="ui-badge gold">'+price.sell+'g</span></button>':'<span class="ui-badge muted">No Sale</span>')+'</td></tr>'}).join('')+'</tbody></table>';content.querySelectorAll('[data-trade-buy]').forEach(b=>b.onclick=()=>tradeExchange(b.dataset.tradeBuy,'buy'));content.querySelectorAll('[data-trade-sell]').forEach(b=>b.onclick=()=>tradeExchange(b.dataset.tradeSell,'sell'))}
function renderCommandWorkers(){
  const el=$('workersContent');if(!el)return;const idle=getIdleAgeCounts(),elig=getWorkAgeEligibility(),jobs=getJobRows().filter(j=>j.show);game.jobAssignStep=game.jobAssignStep||{};game.jobAssignAge=game.jobAssignAge||'adults';const step=game.jobAssignStep.global||'1',groupFor=j=>j.key==='builder'?'Build':j.key==='priest'?'Faith':['guard','soldier','archer','scout','sapper','medic','grunt'].includes(j.key)?'Military':'Gather',groups=['Gather','Build','Military','Faith'],ageNote={adults:'Assignable adults. Injured adults are excluded. Policy: '+workAgePolicyLabel(game.policies.workAge)+'.',children:(elig.children?'Children can work. ':'Policy prevents work for children. ')+'Policy: '+workAgePolicyLabel(game.policies.workAge)+'.',elders:(elig.elders?'Elders can work. ':'Policy prevents elder labor; elders can only be priests. ')+'Policy: '+workAgePolicyLabel(game.policies.workAge)+'.'},idleTile=(age,label,value)=>'<button class="idle-tile clickable '+(game.jobAssignAge===age?'selected':'')+'" data-assign-age="'+age+'" data-ui-tip="'+ageNote[age].replace(/"/g,'&quot;')+'"><b>'+label+'</b><span>'+value+'</span><span class="muted">'+(game.jobAssignAge===age?'Selected':'Click to assign')+'</span></button>',row=j=>'<div class="worker-compact-row" data-ui-tip="'+String(j.note||'').replace(/"/g,'&quot;')+'"><button class="resource-eye" data-job-info="'+j.key+'" aria-label="View '+j.name+' details">i</button><div class="worker-compact-name"><b>'+j.name+'</b><span class="muted extra-info">'+j.note+'</span></div><div class="worker-count">'+(game.jobs[j.key]||0)+'</div><button class="mini-btn icon-btn" data-job-compact="'+j.key+'" data-dir="-" aria-label="Remove '+j.name+'">-</button><button class="mini-btn icon-btn" data-job-compact="'+j.key+'" data-dir="+" aria-label="Assign '+j.name+'">+</button></div>';
  el.innerHTML='<div class="idle-strip">'+idleTile('adults','Idle Adults',idle.adults)+idleTile('children','Idle Children',idle.children)+idleTile('elders','Idle Elders',idle.elders)+'<div class="idle-tile"><b>Assign Amount</b><select class="select-control worker-step" id="globalJobStep" aria-label="Assignment amount">'+optionHtml([['1','1'],['5','5'],['10','10'],['100','100'],['custom','Custom'],['max','Max']],step)+'</select><span class="muted">Used by job buttons</span></div></div>'+groups.map(g=>{const rows=jobs.filter(j=>groupFor(j)===g);return rows.length?'<div class="worker-group"><div class="worker-group-title"><span>'+g+'</span>'+uiBadge(rows.length,'muted')+'</div><div class="worker-grid">'+rows.map(row).join('')+'</div></div>':''}).join('');
  el.querySelectorAll('[data-assign-age]').forEach(btn=>btn.onclick=()=>{game.jobAssignAge=btn.dataset.assignAge;renderWorkers()});if($('globalJobStep'))$('globalJobStep').onchange=()=>{game.jobAssignStep.global=$('globalJobStep').value;if(game.jobAssignStep.global==='custom'){const n=Math.max(1,Math.floor(Number(prompt('Assign/remove how many workers?','1'))||1));game.jobAssignCustomAmount=n}};el.querySelectorAll('[data-job-compact]').forEach(btn=>btn.onclick=()=>{const key=btn.dataset.jobCompact,raw=game.jobAssignStep.global||'1',value=raw==='custom'?String(game.jobAssignCustomAmount||1):raw;assignJob(key,btn.dataset.dir==='+'?value:(value==='max'?'-max':-Number(value)))});el.querySelectorAll('[data-job-info]').forEach(btn=>btn.onclick=e=>{e.stopPropagation();showJobDetails(btn.dataset.jobInfo)});bindRealTooltips(el)}
renderWorkers=renderCommandWorkers;
function keyboardClick(el,e){if(e.key==='Enter'||e.key===' '){e.preventDefault();el.click();return true}return false}
function applyKeyboardNavigation(root=document){
  const tabList=document.querySelector('.tabs');
  if(tabList)tabList.setAttribute('role','tablist');
  tabs.forEach((tab,i)=>{
    const name=tab.dataset.tab||tab.textContent.trim(),active=tab.classList.contains('active'),locked=!isTabUnlocked(name);
    tab.setAttribute('role','tab');
    tab.setAttribute('aria-selected',active?'true':'false');
    tab.setAttribute('aria-disabled','false');
    tab.setAttribute('aria-label',locked?name+' locked. Click to see unlock requirement.':name);
    tab.setAttribute('tabindex','0');
    if(!tab.dataset.keyboardReady){
      tab.dataset.keyboardReady='1';
      tab.addEventListener('keydown',e=>{
        if(keyboardClick(tab,e))return;
        const visible=tabs.filter(t=>t.offsetParent!==null),current=visible.indexOf(tab);
        if(current<0)return;
        if(e.key==='ArrowRight'||e.key==='ArrowDown'){e.preventDefault();visible[(current+1)%visible.length].focus()}
        if(e.key==='ArrowLeft'||e.key==='ArrowUp'){e.preventDefault();visible[(current-1+visible.length)%visible.length].focus()}
        if(e.key==='Home'){e.preventDefault();visible[0]?.focus()}
        if(e.key==='End'){e.preventDefault();visible[visible.length-1]?.focus()}
      });
    }
  });
  root.querySelectorAll('.resource-card.gatherable').forEach(card=>{
    card.setAttribute('tabindex','0');
    if(!card.getAttribute('aria-label'))card.setAttribute('aria-label','Gather '+(card.id||'resource').replace(/Card$/,''));
    if(!card.dataset.keyboardReady){
      card.dataset.keyboardReady='1';
      card.addEventListener('keydown',e=>{
        if(e.key!=='Enter'&&e.key!==' ')return;
        const type=(card.id||'').replace(/Card$/,'');
        if(type&&game.gather&&Object.prototype.hasOwnProperty.call(game.gather,type)){
          e.preventDefault();
          gatherResource(type,e);
        }
      });
    }
  });
  root.querySelectorAll('.idle-tile.clickable,.world-sector,.nation-cell,.raid-threat-clickable,.panel-toggle,[data-panel-toggle],[data-stable-collapse]').forEach(el=>{
    if(!el.getAttribute('tabindex'))el.setAttribute('tabindex','0');
    if(!el.dataset.keyboardReady){
      el.dataset.keyboardReady='1';
      el.addEventListener('keydown',e=>keyboardClick(el,e));
    }
  });
}
function applyModalA11y(){const overlay=$('resourceDetailOverlay'),wrap=document.querySelector('.wrap');if(!overlay||!wrap)return;if(overlay.classList.contains('show'))wrap.setAttribute('aria-hidden','true');else wrap.removeAttribute('aria-hidden')}
function applyChromeDensity(){document.body.classList.toggle('tab-main',activeTab==='Main');document.body.classList.toggle('tab-non-main',activeTab!=='Main')}
function addMobileSummaryToggle(){if(activeTab==='Main'||!$('mainArea')){document.body.classList.remove('mobile-summary-mode');return}const mobile=window.matchMedia('(max-width: 700px)').matches;document.body.classList.toggle('mobile-summary-mode',mobile&&game.options.mobileDetails!==true);if(!mobile)return;if(!$('mobileDetailToggle')){$('mainArea').insertAdjacentHTML('afterbegin','<div class="panel mobile-detail-toggle-panel"><div class="content"><button class="mini-btn" id="mobileDetailToggle">'+(game.options.mobileDetails===true?'Summary View':'Show Details')+'</button><span class="muted">Condenses heavy tabs on phone screens.</span></div></div>')}$('mobileDetailToggle').onclick=()=>{game.options.mobileDetails=game.options.mobileDetails!==true;refreshAll();if(activeTab!=='Main')switchTab(activeTab)}}
function applyGameUiPass(root=document){applyChromeDensity();addMobileSummaryToggle();ensureLiveRegions();applyAppShellFoundation();labelPanelRoles(root);addPanelCounts(root);applyAccessibilityLabels();applyKeyboardNavigation(root);applyModalA11y();if($('overviewThreatBox'))$('overviewThreatBox').setAttribute('aria-live','assertive');bindRealTooltips(root);root.querySelectorAll('.icon-btn,.icon-btn-wide').forEach(btn=>{const label=btn.dataset.uiTip||btn.getAttribute('title')||btn.textContent.trim();if(!btn.getAttribute('aria-label')||btn.getAttribute('aria-label').length<=2)btn.setAttribute('aria-label',label||'Action')});if(game.raidIncoming)announceUrgent('Raid response required')}
renderBuildingsTab=wrapRender(renderBuildingsTab,()=>{simplifyBuildingActions();makePanelsDisclosure('buildings',['land_use','housing_population','storage','food']);applyGameUiPass($('mainArea')||document)});
renderBuildingsTab=wrapRender(renderBuildingsTab,()=>{attachLegacyProjectsToBuildings();applyGameUiPass($('mainArea')||document)});
renderUpgradesTab=wrapRender(renderUpgradesTab,()=>{defaultCollapsed('upgrades','purchased',true);enhanceUpgradePanels();makePanelsDisclosure('upgrades',['available_upgrades_food','available_upgrades_wood','available_upgrades_stone','available_upgrades_storage','available_upgrades_labor_population','available_upgrades_military','available_upgrades_trade_gold','available_upgrades_faith_religion','available_upgrades_general']);applyGameUiPass($('mainArea')||document)});
renderPopulationTab=wrapRender(renderPopulationTab,()=>{addPopulationSectionNav();makePanelsDisclosure('population',['population_sections','population_overview','needs_stability','policies']);applyGameUiPass($('mainArea')||document)});
renderTradeTab=wrapRender(renderTradeTab,()=>{enhanceTradeExchangeTable();makePanelsDisclosure('trade',['trade_summary','market_ledger','resource_exchange']);applyGameUiPass($('mainArea')||document)});
renderDeityTab=wrapRender(renderDeityTab,()=>{makePanelsDisclosure('deities',['religion_summary','choose_religious_law','religious_law','choose_deity','divine_power']);applyGameUiPass($('mainArea')||document)});
renderMilitaryTab=wrapRender(renderMilitaryTab,()=>{makePanelsDisclosure('military',['military_summary','military_planning','world_map','target',uiSlug(worldSectorDefs[game.world?.selectedSector]?.name||'')]);applyGameUiPass($('mainArea')||document)});
renderAchievementsTab=wrapRender(renderAchievementsTab,()=>{makePanelsDisclosure('achievements',['achievement_summary','categories']);applyGameUiPass($('mainArea')||document)});
refreshAll=wrapRender(refreshAll,()=>applyGameUiPass(document));
function earlyFocusActive(){return !progressionAtLeast('hamlet')&&!game.crisis?.active&&!game.raidIncoming}
function earlyFoodNet(){const p=getJobProduction();return p.food-getFoodConsumption()-getFoodSpoilage()-(getBuildQueueDrainRates().food||0)}
function renderEarlyFocusSummary(){if(!$('summaryContent'))return;const foodNet=earlyFoodNet(),housingRoom=game.housing-game.population,queue=(game.buildQueue||[]).length,rows=[summaryRow('Food',formatWhole(game.resources.food)+' stored · '+(foodNet>=0?'+':'')+formatRate(foodNet)+'/s',foodNet>=0?'good':'bad'),summaryRow('Housing',game.population+' / '+game.housing,housingRoom>=0?'good':'bad'),summaryRow('Basic Materials','Wood '+formatWhole(game.resources.wood)+' · Stone '+formatWhole(game.resources.stone),'gold')];if(queue)rows.push(summaryRow('Building',queue+' queued',queue?'gold':'muted'));let html=renderCrisisStrip()+renderGrowthGuidance()+rows.join('');if(game.options.guidance!==false)html+=renderMiniGoals();$('summaryContent').innerHTML=html;applyGrowthHighlight()}
function renderEarlyFocusEffects(){if(!$('effectsContent'))return;const foodNet=earlyFoodNet(),housingRoom=game.housing-game.population,drain=getBuildQueueDrainRates(),queue=(game.buildQueue||[]).length,materialNote=(drain.wood||drain.stone)?'Builders using '+formatRate(drain.wood||0)+' wood/s, '+formatRate(drain.stone||0)+' stone/s':'No builder drain';$('effectsContent').innerHTML='<div class="effect-row"><span>Food</span><span class="'+(foodNet>=0?'good':'bad')+'">'+(foodNet>=0?'+':'')+formatRate(foodNet)+'/s</span></div><div class="effect-row"><span>Housing Room</span><span class="'+(housingRoom>=0?'good':'bad')+'">'+(housingRoom>=0?housingRoom+' open':Math.abs(housingRoom)+' over')+'</span></div><div class="effect-row"><span>Materials</span><span>Wood '+formatWhole(game.resources.wood)+' · Stone '+formatWhole(game.resources.stone)+'</span></div>'+(queue?'<div class="effect-row"><span>Build Queue</span><span class="gold">'+queue+' queued</span></div><div class="box-sub always-info">'+materialNote+'</div>':'')}
function renderEarlyPopulationTab(){activeTab='Population';$('mainArea').classList.remove('buildings-mode','masonry-mode');$('mainArea').classList.add('population-mode');const p=getJobProduction(),foodUse=getFoodConsumption()+getFoodSpoilage(),foodNet=p.food-foodUse,room=game.housing-game.population;$('mainArea').innerHTML='<div class="panel summary-panel"><h3>Population & Housing</h3><div class="content"><div class="storage-row"><span>Total Population</span><span>'+game.population+'</span></div><div class="storage-row"><span>Housing</span><span class="'+(room>=0?'good':'bad')+'">'+game.population+'/'+game.housing+'</span></div><div class="storage-row"><span>Room Left</span><span class="'+(room>=0?'good':'bad')+'">'+room+'</span></div><div class="storage-row"><span>Idle Adults</span><span>'+game.jobs.idle+'</span></div></div></div><div class="panel"><h3>Food Pressure</h3><div class="content"><div class="storage-row"><span>Food Stored</span><span>'+formatWhole(game.resources.food)+'/'+formatWhole(game.storage.food)+'</span></div><div class="storage-row"><span>Food Produced</span><span class="good">+'+formatRate(p.food)+'/s</span></div><div class="storage-row"><span>Food Used</span><span class="bad">-'+formatRate(foodUse)+'/s</span></div><div class="storage-row"><span>Food Net</span><span class="'+(foodNet>=0?'good':'bad')+'">'+(foodNet>=0?'+':'')+formatRate(foodNet)+'/s</span></div></div></div><div class="panel"><h3>Basic Materials</h3><div class="content"><div class="storage-row"><span>Wood</span><span>'+formatWhole(game.resources.wood)+'/'+formatWhole(game.storage.wood)+'</span></div><div class="storage-row"><span>Stone</span><span>'+formatWhole(game.resources.stone)+'/'+formatWhole(game.storage.stone)+'</span></div><div class="box-sub always-info">Early growth is only food, shelter, and enough material to keep building.</div></div></div>';applyGameUiPass($('mainArea')||document)}
const renderSettlementSummaryEarlyBase=renderSettlementSummary;
renderSettlementSummary=function(){return earlyFocusActive()?renderEarlyFocusSummary():renderSettlementSummaryEarlyBase()}
const renderEffectsEarlyBase=renderEffects;
renderEffects=function(){return earlyFocusActive()?renderEarlyFocusEffects():renderEffectsEarlyBase()}
const renderPopulationTabEarlyBase=renderPopulationTab;
renderPopulationTab=function(){return earlyFocusActive()?renderEarlyPopulationTab():renderPopulationTabEarlyBase()}
const renderOverviewEarlyBase=renderOverview;
renderOverview=function(){renderOverviewEarlyBase();const boxes=document.querySelectorAll('.overview .box');if(boxes[3])boxes[3].style.display=earlyFocusActive()?'none':''}
const updateTabStatesEarlyBase=updateTabStates;
updateTabStates=function(){updateTabStatesEarlyBase();tabs.forEach(tab=>{const n=tab.dataset.tab||tab.textContent.trim(),future=!['Main','RealmMap','Population','Buildings'].includes(n);tab.style.display=earlyFocusActive()&&!isTabUnlocked(n)&&future?'none':''})}
function crestForStage(key){return{thorp:'?',hamlet:'¦',village:'?',mediumVillage:'?',bigVillage:'?',smallTown:'?',mediumTown:'?',bigTown:'?',fortifiedTown:'?',smallCity:'?',mediumCity:'?',bigCity:'?',smallKingdom:'?',mediumKingdom:'?',largeKingdom:'?'}[key]||'?'}
function eraAssetKey(key){
  if(key==='largeKingdom')return'empire';
  if(['smallKingdom','mediumKingdom'].includes(key))return'kingdom';
  if(['smallCity','mediumCity','bigCity'].includes(key))return'city';
  if(['smallTown','mediumTown','bigTown','fortifiedTown'].includes(key))return'town';
  if(['village','mediumVillage','bigVillage'].includes(key))return'village';
  if(key==='hamlet')return'hamlet';
  return'thorp';
}
function eraIconPath(key){return'assets/era-icons/'+eraAssetKey(key)+'.png'}
function dynamicSubtitleText(){const stage=getProgressionStage(),happy=getEffectiveHappiness(),fear=getEffectiveFear(),foodNet=earlyFoodNet?earlyFoodNet():getJobProduction().food-getFoodConsumption()-getFoodSpoilage();if(game.crisis?.active)return'A battered '+stage.label.toLowerCase()+' fighting its way back from collapse.';if(game.raidIncoming)return'A threatened '+stage.label.toLowerCase()+' rallying beneath the alarm bells.';if(foodNet<0&&!progressionAtLeast('hamlet'))return'A hungry thorp counting every loaf.';if(fear>=75&&happy<45)return'An oppressive '+stage.label.toLowerCase()+' facing constant turmoil.';if(happy>=75&&buildingCount('workshop')+buildingCount('market')+buildingCount('tavern')>=3)return'A flourishing '+stage.label.toLowerCase()+' with grand ambitions.';if(progressionAtLeast('smallKingdom'))return'An ambitious realm balancing rule, faith, and unrest.';if(progressionAtLeast('smallCity'))return'A growing city looking beyond its walls.';if(progressionAtLeast('smallTown'))return'A prosperous town discovering the cost of wealth.';if(progressionAtLeast('village'))return'A humble village with grand ambitions.';if(progressionAtLeast('hamlet'))return'A young hamlet learning to stand on its own.';return'A small thorp fighting for food and shelter.'}
const updateBrandTitleDashboardBase=updateBrandTitle;
updateBrandTitle=function(){updateBrandTitleDashboardBase();const stage=getProgressionStage(),crest=$('eraCrest')||document.querySelector('.brand-icon'),subtitle=$('dynamicSubtitle')||document.querySelector('.subtitle');if(crest){crest.textContent='';crest.dataset.era=stage.key;const img=document.createElement('img');img.className='crest-icon';img.alt='';img.src=eraIconPath(stage.key);img.onerror=()=>{crest.innerHTML='<span class="crest-mark">'+crestForStage(stage.key)+'</span>'};crest.appendChild(img)}if(subtitle)subtitle.textContent=dynamicSubtitleText()}
function optionList(options,selected){return options.map(([v,t,disabled])=>'<option value="'+v+'" '+(v===selected?'selected':'')+' '+(disabled?'disabled':'')+'>'+t+'</option>').join('')}
const JOB_ROLE_OPTIONS=[['idle','Idle'],['farmer','Farmer'],['woodcutter','Woodcutter'],['miner','Miner'],['builder','Builder'],['priest','Priest'],['grunt','Grunt'],['guard','Guard'],['soldier','Soldier'],['archer','Archer'],['scout','Scout'],['medic','Medic'],['sapper','Sapper']];
function jobRequirementText(job){if(['idle','farmer','woodcutter','miner','builder'].includes(job))return'Available from the start.';if(job==='priest')return'Requires a Shrine.';if(job==='grunt')return'Requires visible raid risk before a Barracks exists.';if(['guard','soldier','archer','scout','medic','sapper'].includes(job))return'Requires a Barracks.';return'Unknown requirement.'}
function dashboardClassOptions(){const opts=[['peasants','Peasant',false]];opts.push(['skilled',buildingCount('workshop')>0?'Skilled':'Undiscovered: Workshop required',buildingCount('workshop')<=0]);opts.push(['elites',eliteUnlocked()?'Elite':'Undiscovered: Mansion required',!eliteUnlocked()]);return opts}
function dashboardJobOptions(){return JOB_ROLE_OPTIONS.map(([j,label])=>canHireJob(j)?[j,label,false]:[j,'Unknown',true])}
function renderDashboardPopulation(){const el=$('dashboardPopulationContent');if(!el)return;const opts=game.recruitOptions;if(opts.classType==='skilled'&&buildingCount('workshop')<=0)opts.classType='peasants';if(opts.classType==='elites'&&!eliteUnlocked())opts.classType='peasants';const amountOptions=[['1','+1'],['10','+10'],['100','+100'],['max','+Max'],['custom','Custom: '+(opts.customAmount||1)]],count=selectedRecruitCount(),cost=scaledCost(recruitClassCost(opts.classType),count);el.innerHTML='<div class="population-hero-number">'+game.population+' / '+game.housing+'</div><div class="hire-grid"><select class="select-control" id="dashRecruitAmount" aria-label="Hire amount">'+optionList(amountOptions,opts.amount)+'</select><select class="select-control" id="dashRecruitJob" aria-label="Hire role">'+optionList(dashboardJobOptions(),opts.job)+'</select><select class="select-control hire-wide" id="dashRecruitClass" aria-label="Hire requirement">'+optionList(dashboardClassOptions(),opts.classType)+'</select><button class="mini-btn save hire-wide" id="dashHireBtn">Hire</button></div><div class="cost-lines"><div>Cost for '+(opts.amount==='max'?'Max':count)+': '+formatCost(cost)+'</div><div>Gain: <span class="good">+'+(getBirthRate()+getPopulationMetrics().migrationToTown/100).toFixed(2)+'/s</span></div><div>Loss: <span class="bad">-'+(getMortalityRate()+getPopulationMetrics().migrationFromTown/100).toFixed(2)+'/s</span></div></div>';$('dashRecruitAmount').onchange=e=>{setRecruitOption('amount',e.target.value);renderDashboardPopulation();renderSettlementSummary()};$('dashRecruitJob').onchange=e=>{setRecruitOption('job',e.target.value);renderDashboardPopulation()};$('dashRecruitClass').onchange=e=>{setRecruitOption('classType',e.target.value);renderDashboardPopulation();renderSettlementSummary()};$('dashHireBtn').onclick=()=>{recruitVillagers(game.recruitOptions.amount);renderDashboardPopulation();renderSettlementSummary()}}
function renderWorldOverviewPanel(){const el=$('worldOverviewContent');if(!el)return;const stage=getProgressionStage(),season=currentSeason(),foodNet=getJobProduction().food-getFoodConsumption()-getFoodSpoilage();el.innerHTML='<div class="world-scene" role="img" aria-label="Medieval valley settlement overview"><div class="world-scene-content"><div class="world-kicker">Season</div><div class="world-season">'+season+'</div><div>Year '+game.year+' · Month '+game.month+' · Day '+game.day+'</div><div>'+stage.label+' · '+stage.focus+'</div></div></div><div class="storage-row"><span>Food Trend</span><span class="'+(foodNet<0?'bad':foodNet>.05?'good':'muted')+'">'+(foodNet<-.05?'Food Trend: Falling':foodNet>.05?'Food Trend: Rising':'Food Trend: Stable')+'</span></div><div class="storage-row"><span>Online Time</span><span>'+formatClock(game.time)+'</span></div>'}
function renderWellBeingPanel(){const el=$('wellBeingContent');if(!el)return;const happy=Math.round(getEffectiveHappiness()),fear=Math.round(getEffectiveFear()),fearColor=fear>=65?'var(--red)':fear>=30?'var(--gold-bright)':'#6f879f';el.innerHTML='<div class="wellbeing-grid"><div class="meter-card" title="Affects growth and migration."><div class="meter-label">Happiness</div><div class="meter-ring" style="--value:'+happy+';--meter-color:var(--green)"><span>'+happy+'%</span></div><div class="meter-desc">Affects growth and migration.</div></div><div class="meter-card" title="Controls crime but can raise disorder."><div class="meter-label">Fear</div><div class="meter-ring" style="--value:'+fear+';--meter-color:'+fearColor+'"><span>'+fear+'%</span></div><div class="meter-desc">Controls crime but can raise disorder.</div></div></div>'}
function tuneDashboardWorkerControls(){const idle=getIdleAgeCounts(),selected=game.jobAssignAge||'adults';document.querySelectorAll('[data-job-compact][data-dir="+"]').forEach(btn=>btn.disabled=(idle[selected]||0)<=0);document.querySelectorAll('[data-job-compact][data-dir="-"]').forEach(btn=>btn.disabled=(game.jobs[btn.dataset.jobCompact]||0)<=0);if($('workerCountBubble'))$('workerCountBubble').textContent=getAssignedWorkers()}
function renderDashboardMain(){if(activeTab!=='Main')return;renderDashboardPopulation();renderWorldOverviewPanel();renderWellBeingPanel();tuneDashboardWorkerControls()}
const renderSettlementSummaryDashboardBase=renderSettlementSummary;
renderSettlementSummary=function(){const out=renderSettlementSummaryDashboardBase();renderDashboardMain();return out}
const renderWorkersDashboardBase=renderWorkers;
renderWorkers=function(){renderWorkersDashboardBase();tuneDashboardWorkerControls()}
const renderEventsDashboardBase=renderEvents;
renderEvents=function(){renderEventsDashboardBase();if($('clearEventsBtn'))$('clearEventsBtn').onclick=()=>{game.logs=[];renderEvents()}}
function ensureTimeControl(){
  const defaults={paused:false,speed:1,allowedSpeeds:[.5,1,2,5]};
  game.timeControl=Object.assign(defaults,game.timeControl||{});
  game.timeControl.allowedSpeeds=defaults.allowedSpeeds.slice();
  game.timeControl.speed=Number(game.timeControl.speed)||1;
  if(!game.timeControl.allowedSpeeds.includes(game.timeControl.speed))game.timeControl.speed=1;
  game.timeControl.paused=!!game.timeControl.paused;
}
function renderTimeControls(){
  ensureTimeControl();
  if($('pauseBtn')){
    $('pauseBtn').textContent=game.timeControl.paused?'Resume':'Pause';
    $('pauseBtn').setAttribute('aria-pressed',game.timeControl.paused?'true':'false');
    $('pauseBtn').onclick=toggleGamePause;
  }
  document.querySelectorAll('[data-game-speed]').forEach(btn=>{
    const active=Number(btn.dataset.gameSpeed)===game.timeControl.speed;
    btn.classList.toggle('active',active);
    btn.setAttribute('aria-pressed',active?'true':'false');
    btn.onclick=()=>setGameSpeed(Number(btn.dataset.gameSpeed));
  });
  if($('pausedBadge'))$('pausedBadge').style.display=game.timeControl.paused?'inline-flex':'';
  document.body.classList.toggle('game-paused',game.timeControl.paused);
}
function toggleGamePause(){
  ensureTimeControl();
  game.timeControl.paused=!game.timeControl.paused;
  renderTimeControls();
  restartTick();
  saveGame(false);
}
function setGameSpeed(speed){
  ensureTimeControl();
  if(!game.timeControl.allowedSpeeds.includes(speed))return;
  game.timeControl.speed=speed;
  renderTimeControls();
  restartTick();
  saveGame(false);
}
function dashboardSelectors(){
  syncPopulationAccounting();
  const p=getJobProduction(),foodUse=getFoodConsumption()+getFoodSpoilage(),foodNet=p.food-foodUse,idle=getIdleAgeCounts(),stage=getProgressionStage(),housingOver=Math.max(0,game.population-game.housing),housingPct=game.housing>0?Math.min(100,Math.round(game.population/game.housing*100)):0,workers=getAssignedWorkers(),queue=(game.buildQueue||[]).length;
  return{p,foodUse,foodNet,idle,stage,housingOver,housingPct,workers,queue,total:game.population,housing:game.housing,adults:game.ages.adults||0,children:game.ages.children||0,elders:game.ages.elders||0};
}
function clickableLabel(text,key,extra=''){
  return'<button class="click-label '+extra+'" type="button" data-detail-key="'+key+'">'+text+'</button>';
}
function summaryStat(label,value,key,kind=''){
  return'<div class="summary-stat-row"><span>'+clickableLabel(label,key)+'</span><span class="'+kind+'">'+value+'</span></div>';
}
function renderDashboardPopulation(){
  const el=$('dashboardPopulationContent');
  if(!el)return;
  const d=dashboardSelectors(),opts=game.recruitOptions;
  if(!canHireJob(opts.job))opts.job='idle';
  if(opts.classType==='skilled'&&buildingCount('workshop')<=0)opts.classType='peasants';
  if(opts.classType==='elites'&&!eliteUnlocked())opts.classType='peasants';
  const amountOptions=[['1','+1'],['10','+10'],['100','+100'],['max','+Max'],['custom','Custom: '+(opts.customAmount||1)]],count=selectedRecruitCount(),cost=scaledCost(recruitClassCost(opts.classType),count),over=d.housingOver>0;
  el.innerHTML='<div class="labor-stat-grid">'+
    '<div class="stat-chip"><span class="stat-chip-label">'+clickableLabel('Population','stat:population')+'</span><span class="stat-chip-value '+(over?'bad':'')+'">'+d.total+' / '+d.housing+'</span></div>'+
    '<div class="stat-chip"><span class="stat-chip-label">'+clickableLabel('Adults','stat:adults')+'</span><span class="stat-chip-value">'+d.adults+'</span></div>'+
    '<div class="stat-chip"><span class="stat-chip-label">'+clickableLabel('Children','stat:children')+'</span><span class="stat-chip-value">'+d.children+'</span></div>'+
    '<div class="stat-chip"><span class="stat-chip-label">'+clickableLabel('Elders','stat:elders')+'</span><span class="stat-chip-value">'+d.elders+'</span></div>'+
    '<div class="stat-chip"><span class="stat-chip-label">'+clickableLabel('Idle Adults','stat:idleAdults')+'</span><span class="stat-chip-value">'+d.idle.adults+'</span></div>'+
    '<div class="stat-chip"><span class="stat-chip-label">'+clickableLabel('Workers Assigned','stat:workersAssigned')+'</span><span class="stat-chip-value">'+d.workers+'</span></div>'+
  '</div>'+
  '<div class="compact-hire-row"><select class="select-control" id="dashRecruitAmount" aria-label="Hire amount">'+optionList(amountOptions,opts.amount)+'</select><select class="select-control" id="dashRecruitJob" aria-label="Hire role">'+optionList(dashboardJobOptions(),opts.job)+'</select><select class="select-control" id="dashRecruitClass" aria-label="Hire requirement">'+optionList(dashboardClassOptions(),opts.classType)+'</select><button class="mini-btn save" id="dashHireBtn">Hire</button></div>'+
  '<div class="cost-lines"><span>Cost for '+(opts.amount==='max'?'Max':count)+': '+formatCost(cost)+'</span><span class="extra-info"> · Growth <span class="good">+'+(getBirthRate()+getPopulationMetrics().migrationToTown/100).toFixed(2)+'/s</span> · Loss <span class="bad">-'+(getMortalityRate()+getPopulationMetrics().migrationFromTown/100).toFixed(2)+'/s</span></span></div>';
  $('dashRecruitAmount').onchange=e=>{setRecruitOption('amount',e.target.value);renderDashboardPopulation();renderSettlementSummary()};
  $('dashRecruitJob').onchange=e=>{setRecruitOption('job',e.target.value);renderDashboardPopulation()};
  $('dashRecruitClass').onchange=e=>{setRecruitOption('classType',e.target.value);renderDashboardPopulation();renderSettlementSummary()};
  $('dashHireBtn').onclick=()=>{recruitVillagers(game.recruitOptions.amount);renderDashboardPopulation();renderWorkers();renderSettlementSummary()};
  bindDashboardDetails(el);
}
function renderCompactWorkers(){
  const el=$('workersContent');
  if(!el)return;
  const d=dashboardSelectors(),step=(game.jobAssignStep?.global||'1'),known=Object.fromEntries(getJobRows().map(j=>[j.key,j])),jobs=JOB_ROLE_OPTIONS.filter(([key])=>key!=='idle').map(([key,label])=>known[key]||{key,name:label+'s',note:jobRequirementText(key)});
  const stepOptions=[['1','1'],['5','5'],['10','10'],['100','100'],['custom','Custom'],['max','Max']];
  el.innerHTML='<div class="labor-toolbar"><label class="muted" for="globalJobStep">Assign Amount</label><select class="select-control worker-step" id="globalJobStep" aria-label="Assignment amount">'+optionHtml(stepOptions,step)+'</select></div><div class="worker-grid">'+jobs.map(j=>{
    const unlocked=canHireJob(j.key),count=unlocked?(game.jobs[j.key]||0):'?',name=unlocked?j.name:'Unknown',tip=unlocked?String(j.note||''):jobRequirementText(j.key),disabled=!unlocked,detail=unlocked?clickableLabel(name,'worker:'+j.key):'<span class="locked-job-label">Unknown</span>';
    return'<div class="worker-compact-row '+(unlocked?'':'locked-job-row')+'" data-ui-tip="'+tip.replace(/"/g,'&quot;')+'"><div class="worker-compact-name">'+detail+'<span class="muted extra-info">'+tip+'</span></div><div class="worker-count">'+count+'</div><button class="mini-btn icon-btn" data-job-compact="'+j.key+'" data-dir="-" '+(disabled||count<=0?'disabled':'')+' aria-label="Remove '+name+'">-</button><button class="mini-btn icon-btn" data-job-compact="'+j.key+'" data-dir="+" '+(disabled||d.idle.adults<=0?'disabled':'')+' aria-label="Assign '+name+'">+</button></div>';
  }).join('')+'</div>';
  if($('globalJobStep'))$('globalJobStep').onchange=()=>{game.jobAssignStep=game.jobAssignStep||{};game.jobAssignStep.global=$('globalJobStep').value;if(game.jobAssignStep.global==='custom'){const n=Math.max(1,Math.floor(Number(prompt('Assign/remove how many workers?','1'))||1));game.jobAssignCustomAmount=n}};
  el.querySelectorAll('[data-job-compact]').forEach(btn=>btn.onclick=()=>{
    const key=btn.dataset.jobCompact,raw=game.jobAssignStep.global||'1',value=raw==='custom'?String(game.jobAssignCustomAmount||1):raw;
    game.jobAssignAge='adults';
    assignJob(key,btn.dataset.dir==='+'?value:(value==='max'?'-max':-Number(value)));
  });
  bindDashboardDetails(el);
  bindRealTooltips(el);
}
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))}
function seasonArtEraKey(){
  const key=getProgressionStage().key;
  if(key==='largeKingdom')return'empire';
  if(['smallKingdom','mediumKingdom'].includes(key))return'kingdom';
  if(['smallCity','mediumCity','bigCity'].includes(key))return'city';
  if(['smallTown','mediumTown','bigTown','fortifiedTown'].includes(key))return'town';
  if(['hamlet','village','mediumVillage','bigVillage'].includes(key))return'hamlet';
  return'thorp';
}
function seasonArtPath(){
  return'assets/seasons/'+seasonArtEraKey()+'-'+currentSeason().toLowerCase()+'.png';
}
function signedPercent(value){return(value>=0?'+':'')+Math.round(value*100)+'%'}
function seasonEffectDashboardText(sm){
  const parts=[];
  if(sm.production)parts.push(signedPercent(sm.production)+' food production');
  if(sm.foodUse)parts.push(signedPercent(sm.foodUse)+' food use');
  return sm.label+': '+(parts.length?parts.join(', '):'no active modifier');
}
function foodTrendText(foodNet){return foodNet<-.05?'Food Trend: Falling':foodNet>.05?'Food Trend: Rising':'Food Trend: Stable'}
function renderEventLogModal(){
  const rows=(game.logs&&game.logs.length?game.logs:['00:00 No events recorded.']).map(e=>{
    const p=splitEventLog(e);
    return'<div class="full-log-row"><div class="event-time">'+escapeHtml(p.time)+'</div><div class="event-text">'+escapeHtml(p.body)+'</div></div>';
  }).join('');
  showModal('Full Event History','<div class="box-sub always-info">Newest events are listed first. This log uses the same event state as Recent Events.</div><div class="rule"></div><div class="full-log-list">'+rows+'</div>');
}
function renderActiveEffectsModal(){
  const entries=activeEffectEntries();
  const rows=entries.length?entries.map(e=>{
    const detailList=e.details.length?'<ul class="detail-list">'+e.details.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul>':'';
    const fixes=e.fixes.length?'<div class="box-sub always-info"><b>How to reduce:</b></div><ul class="detail-list">'+e.fixes.map(x=>'<li>'+escapeHtml(x)+'</li>').join('')+'</ul>':'';
    return'<div class="full-effect-row"><h4>'+escapeHtml(e.title)+(e.value?' <span class="'+e.kind+'">'+escapeHtml(e.value)+'</span>':'')+'</h4><div class="box-sub always-info">'+escapeHtml(e.short)+'</div>'+detailList+fixes+'</div>';
  }).join(''):'<div class="full-effect-row"><h4>No Active Effects</h4><div class="box-sub always-info">No active gameplay modifiers are currently changing resources, people, happiness, fear, growth, labor, production, death, birth, migration, fatigue, or construction.</div></div>';
  showModal('Active Effects - Full Detail','<div class="box-sub always-info">This list intentionally excludes plain settings unless they currently modify gameplay.</div><div class="rule"></div><div class="full-effect-list">'+rows+'</div>');
}
function renderGrowthGuidance(){
  if(game.options.guidance===false)return'';
  const g=getGrowthGuidance();
  return'<button class="guidance-card compact-guidance" type="button" data-highlight-target="'+g.target+'" data-detail-key="guidance" title="'+g.detail.replace(/"/g,'&quot;')+'"><div><b>Best Move</b><span>'+g.label+'</span><span class="extra-info">'+g.detail+'</span></div></button>';
}
function renderWorldOverviewPanel(){
  const el=$('worldOverviewContent');
  if(!el)return;
  const season=currentSeason(),sm=seasonModifiers(),foodNet=getJobProduction().food-getFoodConsumption()-getFoodSpoilage(),path=seasonArtPath(),mapUnlocked=isRealmMapUnlocked(),counts=getRealmMapCounts(ensureRealmMapState());
  el.innerHTML='<button class="world-scene season-'+season.toLowerCase()+' era-art-'+seasonArtEraKey()+'" type="button" data-detail-key="season" aria-label="Open season details" style="--season-art:url(&quot;'+path+'&quot;)"><div class="world-scene-content"><div class="world-kicker">Season</div><div class="world-season">'+season+'</div><div class="world-meta"><span>Year '+game.year+'</span><span>Month '+game.month+'</span><span>Day '+game.day+'</span></div></div></button><div class="storage-row"><span>'+clickableLabel('Season Effect','season')+'</span><span class="'+(sm.production<0||sm.foodUse>0?'gold':'good')+'">'+seasonEffectDashboardText(sm)+'</span></div><div class="storage-row"><span>'+clickableLabel('Food Trend','stat:foodNet')+'</span><span class="'+(foodNet<0?'bad':foodNet>.05?'good':'muted')+'">'+foodTrendText(foodNet)+'</span></div><div class="storage-row realm-map-dashboard-row"><span>Realm Map</span><span><button class="mini-btn '+(mapUnlocked?'save':'')+'" id="openRealmMapBtn" '+(mapUnlocked?'':'disabled')+'>'+(mapUnlocked?'Open':'Small Village')+'</button></span></div><div class="box-sub always-info realm-map-dashboard-note">'+counts.areas+' nearby areas, '+counts.roads+' routes, '+counts.localPowers+' local powers, '+counts.pointsOfInterest+' points of interest.</div>';
  if($('openRealmMapBtn'))$('openRealmMapBtn').onclick=openRealmMapTab;
  bindDashboardDetails(el);
}
function showSeasonDetails(){
  const s=currentSeason(),sm=seasonModifiers(),stage=getProgressionStage(),p=getJobProduction(),use=getFoodConsumption()+getFoodSpoilage();
  openInspector('Season Details: '+s,'<div class="storage-row"><span>Current Season</span><span>'+s+'</span></div><div class="storage-row"><span>Season Type</span><span>'+sm.label+'</span></div><div class="storage-row"><span>Year</span><span>'+game.year+'</span></div><div class="storage-row"><span>Month</span><span>'+game.month+'</span></div><div class="storage-row"><span>Day</span><span>'+game.day+'</span></div><div class="storage-row"><span>Era</span><span>'+stage.label+' - '+stage.focus+'</span></div><div class="rule"></div><div class="storage-row"><span>Food Production Modifier</span><span class="'+(sm.production>=0?'good':'bad')+'">'+(sm.production>=0?'+':'')+Math.round(sm.production*100)+'%</span></div><div class="storage-row"><span>Food Use Modifier</span><span class="'+(sm.foodUse<=0?'good':'bad')+'">'+(sm.foodUse>=0?'+':'')+Math.round(sm.foodUse*100)+'%</span></div><div class="storage-row"><span>Current Food Produced</span><span class="good">+'+formatRate(p.food)+'/s</span></div><div class="storage-row"><span>Current Food Used</span><span class="bad">-'+formatRate(use)+'/s</span></div><div class="box-sub always-info">'+sm.desc+'</div><div class="rule"></div><div class="box-sub always-info">Season art source: '+seasonArtPath()+'. If the matching image file is present, the World Overview uses it automatically.</div>','Calendar');
}
function renderDashboardMilestones(){
  const goals=[['Build 3 huts',buildingCount('hut'),3,'milestone:huts'],['Assign 2 farmers',game.jobs.farmer||0,2,'milestone:farmers'],['Survive first winter',(game.year>1&&game.month>=3)?1:0,1,'milestone:winter'],['Reach 50 population',Math.min(game.population,50),50,'milestone:population50']];
  return'<div class="mini-goals">'+goals.map(([label,now,max,key])=>'<button class="mini-goal '+(now>=max?'done':'')+'" type="button" data-detail-key="'+key+'">'+(now>=max?'Done: ':'')+label+' <b>'+now+'/'+max+'</b></button>').join('')+'</div>';
}
function renderCompactSettlementSummary(){
  const el=$('summaryContent');
  if(!el)return;
  const d=dashboardSelectors(),housingText=d.housingOver?d.housingOver+' over':Math.max(0,d.housing-d.total)+' open';
  let html=(game.options.guidance!==false?renderGrowthGuidance():'')+'<div class="summary-grid">'+
    summaryStat('Era',d.stage.label+' - '+d.stage.focus,'stat:era')+
    summaryStat('Population',d.total+' / '+d.housing,'stat:population',d.housingOver?'bad':'')+
    summaryStat('Housing',housingText,'stat:housing',d.housingOver?'bad':'good')+
    summaryStat('Workers Assigned',d.workers,'stat:workersAssigned')+
    summaryStat('Build Queue',d.queue+' project'+(d.queue===1?'':'s'),'stat:buildQueue',d.queue?'gold':'muted')+
    summaryStat('Injuries',game.injuries,'stat:injuries',game.injuries?'bad':'good')+
  '</div>'+renderDashboardMilestones();
  el.innerHTML=html;
  applyGrowthHighlight();
  bindDashboardDetails(el);
}
function activeEffectEntries(){
  const out=[],sm=seasonModifiers(),season=currentSeason(),d=dashboardSelectors(),crisis=game.crisis||{},meters=crisis.meters||{},cooldowns=crisis.cooldowns||{};
  const add=e=>out.push(Object.assign({kind:'',value:'',short:'',details:[],fixes:[]},e));
  if(crisis.active||crisis.recovery>0)add({key:'collapse',title:'Collapse Recovery',value:(crisis.recovery||0)+'s',kind:'bad',short:'Settlement is recovering from crisis.',details:['Recovery timer: '+(crisis.recovery||0)+'s','Stable ticks: '+(crisis.stableTicks||0)],fixes:['Keep food, housing, unrest, and disasters under control.']});
  if((meters.starvation||0)>0||cooldowns.starvation>0||(game.resources.food<=0&&game.population>0))add({key:'starvation',title:'Starvation',value:cooldowns.starvation>0?'cooldown '+formatClock(cooldowns.starvation).slice(3):Math.round(meters.starvation||100)+'%',kind:'bad',short:'Food shortage is harming population stability.',details:['Food stored: '+formatWhole(game.resources.food),'Food net: '+(d.foodNet>=0?'+':'')+formatRate(d.foodNet)+'/s','Mortality rate: '+getMortalityRate().toFixed(3)+'/s'],fixes:['Assign farmers.','Build food production or storage.','Stabilize food above 0. Each food consumed reduces the starvation meter by 1%.']});
  if(d.housingOver>0||(meters.housing||0)>0||cooldowns.housing>0)add({key:'housing',title:'Housing Pressure',value:cooldowns.housing>0?'cooldown '+formatClock(cooldowns.housing).slice(3):Math.round(meters.housing||((d.total/Math.max(1,d.housing))*100))+'%',kind:'bad',short:'Overcrowding is blocking clean growth.',details:['Population: '+d.total,'Housing: '+d.housing,'Over capacity: '+d.housingOver,'Empty slots reduce this crisis by 1% per slot each second.'],fixes:['Queue housing.','Pause hiring until housing catches up.']});
  Object.entries(cooldowns).filter(([k,v])=>v>0&&!['starvation','housing'].includes(k)).forEach(([k,v])=>add({key:'crisisCooldown:'+k,title:crisisLabel(k),value:'cooldown '+formatClock(v).slice(3),kind:'bad',short:'This crisis recently triggered and cannot trigger again until the cooldown ends.',details:['Cooldown left: '+formatClock(v).slice(3),'Meter: '+Math.round(meters[k]||0)+'%'],fixes:['Keep the requirement solved so the meter stays low after cooldown.']}));
  if(sm.production!==0||sm.foodUse!==0)add({key:'season',title:sm.label,value:seasonEffectDashboardText(sm).replace(sm.label+': ',''),kind:sm.production<0||sm.foodUse>0?'bad':'good',short:sm.desc,details:['Food production modifier: '+(sm.production>=0?'+':'')+Math.round(sm.production*100)+'%','Food use modifier: '+(sm.foodUse>=0?'+':'')+Math.round(sm.foodUse*100)+'%','Calendar: Year '+game.year+', Month '+game.month+', Day '+game.day],fixes:['Use seasonal upgrades and food storage before winter.']});
  const months=breakthroughMonthsLeft();if(months>0)add({key:'breakthrough',title:'Breakthrough',value:months+' mo',kind:'good',short:'New era momentum lowers costs temporarily.',details:['Building and upgrade costs are reduced for '+months+' more months.'],fixes:['Queue key infrastructure while the discount lasts.']});
  activeDisasterEntries().forEach(([k,t])=>add({key:'disaster:'+k,title:disasterDefs[k].name,value:t+'s',kind:'bad',short:disasterDefs[k].desc,details:[disasterCounterText(k),'Counter progress: '+Math.round(disasterCounterScore(k)*100)+'%'],fixes:['Use disaster response buttons or build dedicated counters.']}));
  Object.entries(game.edicts||{}).filter(([,v])=>v>0).forEach(([k,v])=>add({key:'edict:'+k,title:k.replace(/([A-Z])/g,' $1'),value:v+'s',kind:k==='festival'?'good':'bad',short:'Temporary edict is modifying society.',details:['Duration left: '+v+'s',policyOptionTip('law',k)||'Edicts alter production, happiness, fear, or food use.'],fixes:['Wait for the edict timer or offset its downside.']}));
  Object.entries(game.divineBuffs||{}).filter(([,v])=>v>0).forEach(([k,v])=>add({key:'divine:'+k,title:k.replace(/([A-Z])/g,' $1'),value:v+'s',kind:'good',short:'Divine power is modifying the settlement.',details:['Duration left: '+v+'s'],fixes:['Spend faith again after it expires.']}));
  Object.entries(game.rituals||{}).filter(([,v])=>v>0).forEach(([k,v])=>add({key:'ritual:'+k,title:k.replace(/([A-Z])/g,' $1'),value:v+'s',kind:'good',short:'Ritual is providing a stronger temporary modifier.',details:['Duration left: '+v+'s'],fixes:['Keep priests and faith income ready for future rituals.']}));
  if(game.policies.labor==='hard')add({key:'labor',title:'Hard Labor',value:'+10% output',kind:'bad',short:'+10% production, -8 happiness, +6 fear.',details:['Food, wood, stone, and building production are boosted.','Happiness falls and fear rises.'],fixes:['Switch to Balanced or Relaxed when stability drops.']});
  if(game.policies.labor==='relaxed')add({key:'labor',title:'Relaxed Labor',value:'-10% output',kind:'good',short:'Lower output, higher happiness.',details:['Food, wood, stone, and building production fall by 10%.','Happiness rises by 8.'],fixes:['Switch to Balanced or Hard Labor when output matters more.']});
  if(game.fatigue>0&&game.population>=25)add({key:'fatigue',title:'Fatigue',value:Math.round(game.fatigue)+'%',kind:game.fatigue>35?'bad':'',short:'Fatigue reduces clean labor output as the settlement grows.',details:['Current fatigue: '+Math.round(game.fatigue)+'%','Taverns and houses reduce fatigue pressure.'],fixes:['Build taverns or better homes.','Use relaxed labor if happiness can support it.']});
  const owned=ownedConquestCells().length;if(owned)add({key:'expansion',title:'Expansion Bonus',value:'+'+Math.round((getExpansionProductionMultiplier()-1)*100)+'%',kind:'good',short:'Held territories boost production.',details:['Held areas: '+owned,'Completed sectors: '+completedConquestSectors()],fixes:['Defend held areas during raids.']});
  return out;
}
function renderEffects(){
  const el=$('effectsContent');
  if(!el)return;
  const entries=activeEffectEntries();
  el.innerHTML=entries.length?'<div class="effect-chip-list">'+entries.map(e=>'<button type="button" class="effect-chip '+e.kind+'" data-detail-key="effect:'+e.key+'"><b>'+e.title+'</b> '+(e.value?'<span>'+e.value+'</span>':'')+'</button>').join('')+'</div>':'<div class="box-sub always-info">No active gameplay modifiers right now.</div>';
  bindDashboardDetails(el);
}
function dashboardDetailContent(key){
  const d=dashboardSelectors(),m=getPopulationMetrics(),stage=getProgressionStage(),effect=activeEffectEntries().find(e=>'effect:'+e.key===key);
  if(effect)return{title:effect.title,html:'<div class="box-sub always-info">'+effect.short+'</div><div class="rule"></div>'+(effect.value?'<div class="storage-row"><span>Current Value</span><span>'+effect.value+'</span></div>':'')+'<div class="rule"></div>'+effect.details.map(x=>'<div class="storage-row"><span>Effect</span><span>'+x+'</span></div>').join('')+(effect.fixes.length?'<div class="rule"></div>'+effect.fixes.map(x=>'<div class="storage-row"><span>How to reduce</span><span>'+x+'</span></div>').join(''):'')};
  const panels={settlementSummary:['Settlement Summary','High-level settlement status, milestones, and optional guidance. Crisis modifiers live only in Active Effects.'],worldOverview:['World Overview','Season, calendar, era, and world condition. Season modifiers appear in Active Effects.'],populationLabor:['Population & Labor','Population status, hiring, housing pressure, and core worker assignment. Main assignment uses idle adults.'],wellbeing:['Well-Being','Happiness affects growth and migration. Fear controls crime but can increase disorder.'],activeEffects:['Active Effects','Only real gameplay modifiers are shown here, with details hidden until clicked.'],recentEvents:['Recent Events','Chronological settlement history. Clear removes the current visible event log.']};
  if(key.startsWith('panel:')){const p=panels[key.slice(6)]||['Panel','Compact dashboard panel.'];return{title:p[0],html:'<div class="box-sub always-info">'+p[1]+'</div>'}};
  const statHtml={
    population:['Population','<div class="storage-row"><span>Total</span><span>'+d.total+'</span></div><div class="storage-row"><span>Housing</span><span>'+d.housing+'</span></div><div class="storage-row"><span>Over Capacity</span><span>'+d.housingOver+'</span></div>'],
    adults:['Adults','<div class="storage-row"><span>Adults</span><span>'+d.adults+'</span></div><div class="storage-row"><span>Idle Adults</span><span>'+d.idle.adults+'</span></div><div class="box-sub">Adults are the main workforce and military pool.</div>'],
    children:['Children','<div class="storage-row"><span>Children</span><span>'+d.children+'</span></div><div class="box-sub">Children consume half food and grow into adults over time.</div>'],
    elders:['Elders','<div class="storage-row"><span>Elders</span><span>'+d.elders+'</span></div><div class="box-sub">Elders consume half food and can serve as priests when eligible.</div>'],
    idleAdults:['Idle Adults','<div class="storage-row"><span>Available</span><span>'+d.idle.adults+'</span></div><div class="storage-row"><span>Work Policy</span><span>'+workAgePolicyLabel(game.policies.workAge)+'</span></div>'],
    workersAssigned:['Workers Assigned','<div class="storage-row"><span>Assigned</span><span>'+d.workers+'</span></div><div class="storage-row"><span>Farmers</span><span>'+game.jobs.farmer+'</span></div><div class="storage-row"><span>Woodcutters</span><span>'+game.jobs.woodcutter+'</span></div><div class="storage-row"><span>Miners</span><span>'+game.jobs.miner+'</span></div><div class="storage-row"><span>Builders</span><span>'+game.jobs.builder+'</span></div>'],
    era:['Era','<div class="storage-row"><span>Current</span><span>'+stage.label+' - '+stage.focus+'</span></div><div class="box-sub">Era changes unlock systems, buildings, resources, and new problems.</div>'],
    foodNet:['Food Net','<div class="storage-row"><span>Produced</span><span class="good">+'+formatRate(d.p.food)+'/s</span></div><div class="storage-row"><span>Consumed + Spoilage</span><span class="bad">-'+formatRate(d.foodUse)+'/s</span></div><div class="storage-row"><span>Net</span><span class="'+(d.foodNet>=0?'good':'bad')+'">'+(d.foodNet>=0?'+':'')+formatRate(d.foodNet)+'/s</span></div>'],
    housing:['Housing','<div class="storage-row"><span>Population</span><span>'+d.total+'</span></div><div class="storage-row"><span>Capacity</span><span>'+d.housing+'</span></div><div class="storage-row"><span>Pressure</span><span>'+Math.round(d.total/Math.max(1,d.housing)*100)+'%</span></div>'],
    buildQueue:['Build Queue','<div class="storage-row"><span>Projects</span><span>'+d.queue+'</span></div><div class="storage-row"><span>Builder Drain</span><span>Wood '+formatRate(getBuildQueueDrainRates().wood||0)+'/s · Stone '+formatRate(getBuildQueueDrainRates().stone||0)+'/s</span></div>'],
    injuries:['Injuries','<div class="storage-row"><span>Injured</span><span>'+game.injuries+'</span></div><div class="box-sub">Injured people are temporarily removed from useful work until healed.</div>']
  };
  if(key.startsWith('stat:')){const s=statHtml[key.slice(5)]||['Detail','No detail available.'];return{title:s[0],html:s[1]}};
  if(key.startsWith('milestone:'))return{title:'Milestone',html:'<div class="box-sub always-info">Milestones mark early survival progress without duplicating active gameplay modifiers.</div>'};
  if(key==='guidance'){const g=getGrowthGuidance();return{title:'Best Growth Move',html:'<div class="storage-row"><span>Recommended Action</span><span>'+g.label+'</span></div><div class="box-sub always-info">'+g.detail+'</div><div class="rule"></div><div class="box-sub always-info">Turn this off from Options with Tips & Guidance.</div>'}};
  if(key.startsWith('locked:'))return{title:'Undiscovered Resource',html:'<div class="box-sub always-info">This resource is hidden until the relevant building or era makes it useful.</div>'};
  return{title:'Details',html:'<div class="box-sub always-info">No detail available.</div>'};
}
function showDashboardDetail(key){
  if(!key)return;
  if(key==='season'){showSeasonDetails();return}
  if(key==='panel:recentEvents'){renderEventLogModal();return}
  if(key.startsWith('resource:')){showResourceDetails(key.slice(9));return}
  if(key.startsWith('worker:')){showJobDetails(key.slice(7));return}
  const d=dashboardDetailContent(key);
  openInspector(d.title,d.html,'Dashboard');
}
function bindDashboardDetails(root=document){
  root.querySelectorAll('[data-detail-key]').forEach(btn=>{btn.onclick=e=>{e.stopPropagation();showDashboardDetail(btn.dataset.detailKey)}});
  document.querySelectorAll('.resource-card').forEach(card=>{
    const title=card.querySelector('.resource-title');
    if(!title)return;
    const id=(card.id||'').replace('Card','').replace('Placeholder','');
    title.setAttribute('role','button');
    title.setAttribute('tabindex','0');
    title.onclick=e=>{e.stopPropagation();if(card.classList.contains('locked-resource'))showDashboardDetail('locked:'+id);else showDashboardDetail('resource:'+id)};
    title.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();title.click()}};
  });
}
function renderDashboardMain(){
  if(activeTab!=='Main')return;
  renderDashboardPopulation();
  renderWorldOverviewPanel();
  renderWellBeingPanel();
  renderCompactWorkers();
  tuneDashboardWorkerControls();
  bindDashboardDetails(document);
  renderTimeControls();
}
renderSettlementSummary=function(){renderCompactSettlementSummary();if(!isDropdownActive())renderDashboardMain()}
renderWorkers=function(){activeTab==='Main'?renderCompactWorkers():renderCommandWorkers();tuneDashboardWorkerControls()}
renderEffects=function(){const el=$('effectsContent');if(!el)return;const entries=activeEffectEntries();el.innerHTML=entries.length?'<div class="effect-chip-list">'+entries.map(e=>'<button type="button" class="effect-chip '+e.kind+'" data-detail-key="effect:'+e.key+'"><b>'+e.title+'</b> '+(e.value?'<span>'+e.value+'</span>':'')+'</button>').join('')+'</div>':'<div class="box-sub always-info">No active gameplay modifiers right now.</div>';bindDashboardDetails(el)}
const renderEventsCompactBase=renderEvents;
renderEvents=function(){renderEventsCompactBase();if($('clearEventsBtn'))$('clearEventsBtn').onclick=()=>{game.logs=[];renderEvents()};if($('eventsContent')){$('eventsContent').setAttribute('role','button');$('eventsContent').setAttribute('tabindex','0');$('eventsContent').setAttribute('aria-label','Open full event history');$('eventsContent').onclick=()=>renderEventLogModal();$('eventsContent').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();renderEventLogModal()}}}bindDashboardDetails(document)}
ensureTimeControl();
const INITIAL_GAME_JSON=JSON.stringify(game);
function applyDashboardPanelOrder(){const main=$('mainArea'),left=main?.querySelector('.dashboard-left'),center=main?.querySelector('.dashboard-center'),pop=main?.querySelector('.population-labor-panel'),summary=main?.querySelector('.summary-panel'),world=main?.querySelector('.world-overview-panel');if(left&&center&&pop&&summary){left.appendChild(pop);if(world?.parentElement===center)world.insertAdjacentElement('afterend',summary);else center.insertBefore(summary,center.firstChild)}}
applyDashboardPanelOrder();
const defaultMainAreaHtml=$('mainArea').innerHTML;
if($('resourceDetailClose'))$('resourceDetailClose').onclick=closeModal;
if($('resourceDetailOverlay'))$('resourceDetailOverlay').onclick=e=>{if(e.target.id==='resourceDetailOverlay')closeModal()};
document.addEventListener('keydown',trapModalFocus);
window.addEventListener('resize',()=>{const prev=game.device?.type;detectDevice();if(prev&&prev!==game.device.type)refreshAll()});
window.addEventListener('orientationchange',()=>setTimeout(()=>{detectDevice();refreshAll()},150));
renderDevMenu();
if($('devBtn'))$('devBtn').onclick=e=>{e.stopPropagation();$('devMenu').classList.toggle('show')};
if($('optionsBtn'))$('optionsBtn').onclick=renderOptionsMenu;
if($('helpBtn'))$('helpBtn').onclick=renderHelpMenu;
if($('achievementsBtn'))$('achievementsBtn').onclick=()=>{setActiveTab('');renderAchievementsTab();applyAccessibilityLabels()};
tabs.forEach(tab=>tab.addEventListener('click',()=>{const name=tab.dataset.tab||tab.textContent.trim();if(!isTabUnlocked(name))return showLockedBanner(tabRequirements[name]?.label||'progression');setActiveTab(name);switchTab(name)}));
detectDevice();
const hadSave=loadGame(true);
if(!hadSave){ensureLegacyState();applyLegacyArchiveToGame();promptNationName();}
applyDisplayOptions();
applyTheme();
applyBuildingEffects();
ensureBreakthroughState();
processSocialPressure();
refreshAll();
bindMainAreaEvents();
bindInfoButtons();
bindResourceInputGuards();
applyAccessibilityLabels();
let tickHandle=null;
function ensureBuilderStaffing(){if(!game.builderAutoReplace||game.jobs.builder>=1||game.raidIncoming)return false;syncPopulationAccounting();if(game.jobs.idle>0){assignWorkerRecords(game,{from:'idle',to:'builder',count:1});game.logs.unshift(eventStamp()+' A spare worker returned to builder duty.');refreshAll();return true}const fallback=['farmer','woodcutter','miner','priest','guard','scout','medic','archer','soldier'].find(j=>(game.jobs[j]||0)>0);if(fallback){assignWorkerRecords(game,{from:fallback,to:'builder',count:1});game.logs.unshift(eventStamp()+' A worker was reassigned from '+fallback+' to restore builder duty.');refreshAll();return true}if((game.ages.children||0)>0){moveExistingAdultToJob('builder','peasants');game.logs.unshift(eventStamp()+' A child was apprenticed early to restore builder duty.');refreshAll();return true}return false}
function processAging(){if(game.time%30!==0)return;const childRate=.04*(1+(game.modifiers.childGrowthBonus||0)),elderRate=.01;let grown=Math.min(game.ages.children||0,Math.random()<childRate?1:0);if(grown){const job=game.builderAutoReplace&&game.jobs.builder<1?'builder':takeQueuedChildJob();moveExistingAdultToJob(job,'peasants');game.logs.unshift(eventStamp()+' A child came of age as '+job+'.')}let retired=Math.min(game.ages.adults||0,Math.random()<elderRate?1:0);if(retired){ageWorkerRecords(game,{from:'adults',to:'elders',count:retired});rebalanceWorkforce();game.logs.unshift(eventStamp()+' An adult became an elder.')}if((game.ages.elders||0)>0&&Math.random()<.006){removeWorkerRecords(game,{age:'elders',count:1});game.logs.unshift(eventStamp()+' An elder passed away.')}}
function processPopulationChange(){if(!game.popProgress)game.popProgress={birth:0,migration:0,death:0};const m=getPopulationMetrics();game.popProgress.birth+=getBirthRate();game.popProgress.migration+=(m.migrationToTown-m.migrationFromTown)/100;game.popProgress.death+=getMortalityRate();while(game.popProgress.birth>=1){game.popProgress.birth--;addWorkerRecord(game,{age:'children',classType:'peasants',job:'idle'});queueChildJob(parentJobForChild());game.logs.unshift(eventStamp()+' A child was born.')}while(game.popProgress.migration>=1){game.popProgress.migration--;const job=game.builderAutoReplace&&game.jobs.builder<1?'builder':selectedHireJob();addAdultToJob(job,'peasants');game.logs.unshift(eventStamp()+' A migrant joined the hamlet as '+job+'.')}while(game.popProgress.migration<=-1&&game.population>0){game.popProgress.migration++;losePopulation(1);game.logs.unshift(eventStamp()+' A villager left the hamlet.')}while(game.popProgress.death>=1&&game.population>0){game.popProgress.death--;losePopulation(1);game.logs.unshift(eventStamp()+' Hardship claimed a villager.')}enforceChildAdultRatio()}
function processInjuries(){if(!game.injuryQueue)game.injuryQueue=[];const medicHeal=Math.ceil(game.jobs.medic*(.45+(game.modifiers.medicBonus||0)));if(medicHeal>0&&game.injuryQueue.length){let remaining=medicHeal;for(const q of game.injuryQueue){const heal=Math.min(q.count,remaining);q.count-=heal;remaining-=heal;game.injuries=Math.max(0,game.injuries-heal);if(remaining<=0)break}}game.injuryQueue.forEach(q=>q.timer--);game.injuryQueue=game.injuryQueue.filter(q=>{if(q.timer<=0){game.injuries=Math.max(0,game.injuries-q.count);return false}return q.count>0})}
function processSocialPressure(){const stage=getSocialStage();if(stage==='early'){game.crime=0;game.disorder=0;return}if(game.patrols>0)game.crime=clamp(game.crime-game.patrols*.05,0,100);const cd=getCrimeDisorderMetrics(),crimeRate=stage==='mid'?.025:.06,disorderRate=stage==='mid'?.018:.05;game.crime=clamp(game.crime+(cd.crimePressure-game.crime)*crimeRate,0,100);game.disorder=clamp(game.disorder+(cd.disorderPressure-game.disorder)*disorderRate,0,100)}
function processDissentFactions(){if(game.population<20||game.time%15!==0)return;const s=getSocietyMetrics(),risk=Math.max(0,(game.disorder-35)*.0008+(game.fear-55)*.00045-(s.loyalty-50)*.00035);if(Math.random()<risk){const split=Math.min(game.ages.adults||0,Math.max(2,Math.ceil(game.population*.04)));if(split>0){game.ages.adults=Math.max(0,(game.ages.adults||0)-split);game.population=Math.max(0,game.population-split);game.classes.peasants=Math.max(0,(game.classes.peasants||0)-split);game.world.hostileFactions=(game.world.hostileFactions||0)+1;game.threat=clamp(game.threat+12,0,100);rebalanceWorkforce();game.logs.unshift(eventStamp()+' Dissenters split off and formed a hostile faction. Raid threat increased.')}}}
function getFatigueDelta(){if(game.population<25)return -game.fatigue;const housingRelief=buildingCount('house')*.006,tavernRelief=buildingCount('tavern')*.01;return .05*(game.modifiers.fatigueReduction||1)-.02-housingRelief-tavernRelief}
function advisorEvent(key,msg,condition){game.advisorSeen=game.advisorSeen||{};if(game.advisorSeen[key]||!condition)return;game.advisorSeen[key]=true;game.logs.unshift(eventStamp()+' Advisor: '+msg)}
function processAdvisorEvents(){if(game.options.guidance===false)return;advisorEvent('thorp_start','Start by securing food and shelter. Mini goals help the thorp reach Hamlet safely.',game.population>=1);advisorEvent('first_winter','Winter is the first survival test. Keep food reserves above five per person or shift more workers to food.',game.year===1&&currentSeason()==='Winter');advisorEvent('hamlet_50','Hamlet reached. Workshop and housing pressure now matter more than raw clicking.',game.population>=50);advisorEvent('village_101','Small Village reached. Labor specialization, farms, and storage begin to define growth.',game.population>=101);advisorEvent('medium_village_500','Medium Village reached. Light social pressure starts soon; policies and health now matter more.',game.population>=500);advisorEvent('big_village_1500','Big Village reached. Prepare market infrastructure before the Town era wakes up crime and gold pressure.',game.population>=1500);advisorEvent('town_market','Town systems are awake: food should fade into the background unless disaster strikes.',progressionAtLeast('smallTown')&&game.hasMarket);advisorEvent('first_trade_route','First trade route opened. Gold can now fund building rushes, mercenaries, and disaster choices.',Object.values(game.trade?.routes||{}).some(Boolean));advisorEvent('first_disaster','Disasters are active problems, not just penalties. Use the response buttons or build counters.',activeDisasterEntries().length>0);advisorEvent('raid_awake','Your success is visible now. Named factions can raid, steal resources, or seize land.',game.raidAwakened);advisorEvent('fortified_ready','Fortified Town reached. Defense, scouts, and unit matchups now matter more than raw resources.',progressionAtLeast('fortifiedTown'));advisorEvent('conquest_ready','City expansion uses the world map: scout targets, then start conquest for land and production boosts.',progressionAtLeast('smallCity'));advisorEvent('first_conquest_win','First conquest secured. Each held area boosts production, but raids can steal territory back.',ownedConquestCells().length>0);advisorEvent('religion_ready','Governance and religion are late complexity systems. Choose laws carefully because faith is soft control.',progressionAtLeast('smallKingdom')||buildingCount('temple')>0)}
function gameTick(){syncPopulationAccounting();game.time++;processDisasters();updateThreat();updateTrade();game.calendarProgress+=DAYS_PER_SECOND;while(game.calendarProgress>=1){game.calendarProgress-=1;advanceCalendarDay()}Object.keys(game.edicts).forEach(k=>{if(game.edicts[k]>0)game.edicts[k]--});Object.keys(game.divineBuffs).forEach(k=>{if(game.divineBuffs[k]>0)game.divineBuffs[k]--});Object.keys(game.rituals).forEach(k=>{if(game.rituals[k]>0)game.rituals[k]--});updateReligion();processPopulationChange();processAging();processInjuries();checkProgressionBreakthrough();processAdvisorEvents();game.fatigue=clamp(game.fatigue+getFatigueDelta(),0,100);processSocialPressure();processDissentFactions();syncPopulationAccounting();applyBuildingEffects();rebalanceWorkforce();ensureBuilderStaffing();const p=getJobProduction();addResource('food',p.food-getFoodConsumption()-getFoodSpoilage());addResource('wood',p.wood);addResource('stone',p.stone);addResource('faith',p.faith);addResource('gold',getTradeGoldIncome());unlockedProgressionResources().forEach(r=>addResource(r,getProgressionResourceIncome(r)));processBuildQueue();if(game.time%20===0&&game.options.autosave)saveGame(false);syncPopulationAccounting();rebalanceWorkforce();ensureBuilderStaffing();updateAchievements();if(ensureActiveTabAllowed()){refreshAll();return}const dropdown=isDropdownActive(),plan=renderScheduler({activeTab,time:game.time,dropdownActive:dropdown});if(!dropdown&&plan.fullTab){if(activeTab==='Buildings')renderBuildingsTab();else if(activeTab==='Population')renderPopulationTab();else if(activeTab==='Deities')renderDeityTab();else if(activeTab==='Military')renderMilitaryTab();else if(activeTab==='Upgrades')renderUpgradesTab();else if(activeTab==='Trade')renderTradeTab();else if(activeTab==='RealmMap')renderRealmMapTab();else if(activeTab==='Achievements')renderAchievementsTab();else if(activeTab==='Main')refreshAll()}renderResources();if(!dropdown)renderOverview();renderStorage();renderEvents();renderSeason();renderSettlementSummary();renderEffects();renderThreat();updateTabStates()}
window.WOODSTOCK_SYSTEMS=SYSTEM_MODULES;
window.WOODSTOCK_RUN_PACING_TEST=()=>createPacingHarness({game,tick:gameTick,snapshot:()=>makePacingSnapshot(game,{getProgressionStage,getPopulationMetrics,getJobProduction,getFoodConsumption}),prepareMilestone:(target)=>{if(game.population<target&&game.resources.food<target*2)game.resources.food=target*2}}).run();
const gameTickLegacyBase=gameTick;
gameTick=function(){try{gameTickLegacyBase();processRegionControl();processCrisisMeters();if(game.time%20===0)saveLegacyArchive();game.lastTickError=null}catch(err){console.error('Game tick failed:',err);initWorldMap();const msg=err?.message||'unknown simulation error';if(game.lastTickError!==msg){game.lastTickError=msg;game.logs.unshift(eventStamp()+' Simulation recovered from a state issue: '+msg+'.')}refreshAll()}}
function restartTick(){
  if(tickHandle)clearInterval(tickHandle);
  tickHandle=null;
  ensureTimeControl();
  renderTimeControls();
  if(game.timeControl.paused)return;
  const base=Math.max(100,Number(game.options.tickSpeed)||TICK_MS),speed=Math.max(.1,Number(game.timeControl.speed)||1);
  tickHandle=setInterval(gameTick,Math.max(100,base/speed));
}
restartTick();
})();



