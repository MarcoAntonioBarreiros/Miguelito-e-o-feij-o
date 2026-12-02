import { narrate } from './narrator.js';
import { persistCampaign } from './campaign-progression.js';
import { renderRhizobiumNodulation } from '../render/systems/rhizobium-nodulation-canvas.js';

// Primeiro nodulo da campanha: a camera se aproxima e acompanha as cinco
// etapas no tempo normal (app.js, updateNodulationShowcase). Os seguintes
// formam sem zoom e com as etapas NODULATION_REPEAT_SPEED vezes mais rapidas.
// Fica registrado junto com as narracoes de campanha: recarregar a pagina nao
// repete; campanha nova mostra de novo.
const SHOWCASE_ID = 'rhizobium.showcase';
export const NODULATION_REPEAT_SPEED = 2;

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const STAGES = [
  'recognition',
  'root-hair-curl',
  'infection-thread',
  'primordium',
  'young-nodule',
  'mature-nodule',
];

const STAGE_DURATION = {
  recognition: 1.8,
  'root-hair-curl': 2.3,
  'infection-thread': 4.7,
  primordium: 3.8,
  'young-nodule': 4.4,
};

function hostCompatible(colony) {
  return Boolean(
    colony?.platform
    && colony.platform.type === 'root'
    && !colony.platform.mycorrhizaStructure,
  );
}

function stageIndex(stage) {
  return Math.max(0, STAGES.indexOf(stage));
}

function stageLabel(site, activity = 0) {
  if (!site.compatible) return 'sem raiz hospedeira';
  if (site.paused) return site.mature ? 'nódulo inativo — pouco carbono' : 'nodulação pausada — pouco carbono';
  if (site.stage === 'recognition') return 'reconhecimento do hospedeiro';
  if (site.stage === 'root-hair-curl') return 'curvatura do pelo radicular';
  if (site.stage === 'infection-thread') return 'fio de infecção';
  if (site.stage === 'primordium') return 'primórdio do nódulo';
  if (site.stage === 'young-nodule') return 'nódulo jovem';
  if (activity > .55) return 'fixação ativa de N₂';
  if (activity > .16) return 'fixação limitada de N₂';
  return 'nódulo inativo — pouco carbono';
}

export function createRhizobiumNodulation({ state, entities, inoculants }) {
  const sites = new Map();
  let totalFixation = 0;
  let localShowcaseSeen = false;

  function showcaseSeen() {
    const list = state?.campaign?.narrationSeen;
    return Array.isArray(list) ? list.includes(SHOWCASE_ID) : localShowcaseSeen;
  }

  function markShowcaseSeen() {
    localShowcaseSeen = true;
    const campaign = state?.campaign;
    if (!campaign) return;
    if (!Array.isArray(campaign.narrationSeen)) campaign.narrationSeen = [];
    if (!campaign.narrationSeen.includes(SHOWCASE_ID)) {
      campaign.narrationSeen.push(SHOWCASE_ID);
      persistCampaign(campaign);
    }
  }

  function clear() {
    // Os fios de infecção e a FBN pertencem a esta fase: nenhum atravessa.
    entities?.audio?.stopGroup('rhizobium-thread');
    entities?.audio?.stopLoop('nitrogen-fixation:nearest');
    sites.clear();
    totalFixation = 0;
    state.level.rhizobiumNodules = [];
  }

  function reset() {
    clear();
  }

  function createSite(colony) {
    const compatible = hostCompatible(colony);
    const site = {
      id: `nodule-${colony.id}`,
      colony,
      platform: colony.platform,
      x: colony.x,
      surfaceY: colony.platform?.y ?? colony.y,
      depth: clamp((colony.platform?.h || 56) * .34, 16, 34),
      compatible,
      stage: compatible ? 'recognition' : 'incompatible',
      progress: 0,
      maturity: 0,
      mature: false,
      paused: false,
      activity: 0,
      fixationRate: 0,
      phase: Math.random() * TAU,
      lobes: clamp(colony.sourceCount || 1, 1, 3),
      announced: new Set(),
    };
    // So a colonia inoculada pelo jogador (nao a que ja vem com a fase).
    if (compatible && !colony.authored && !showcaseSeen()) {
      site.showcase = true;
      markShowcaseSeen();
      if (state.level) state.level.nodulationShowcase = site;
    }
    site.speed = site.showcase ? 1 : NODULATION_REPEAT_SPEED;
    sites.set(colony.id, site);
    // Reconhecimento hospedeiro–Rhizobium: o sítio nasce JÁ nesse estágio, então
    // a criação é a transição. Uma vez por sítio, nunca por quadro.
    if (compatible) {
      entities?.audio?.play('rhizobiumRecognition', { x: site.x, y: site.surfaceY });
    }
    if (!compatible) narrate(state, 'rhizobium.no-host');
    return site;
  }

  function syncSites() {
    const rhizobiumColonies = (inoculants.colonies || []).filter(colony => colony.type === 'rhizobium');
    const activeIds = new Set(rhizobiumColonies.map(colony => colony.id));

    for (const colony of rhizobiumColonies) {
      let site = sites.get(colony.id);
      if (!site) site = createSite(colony);
      site.colony = colony;
      site.platform = colony.platform;
      site.x = colony.x;
      site.surfaceY = colony.platform?.y ?? colony.y;
    }
    for (const id of sites.keys()) {
      if (!activeIds.has(id)) sites.delete(id);
    }
    state.level.rhizobiumNodules = [...sites.values()];
  }

  // Áudio e toast respondem à MESMA transição, mas um não depende do outro: o
  // narrador pode segurar ou dispensar o toast (escopo de campanha: as cinco
  // etapas só aparecem no primeiro nódulo), e o som toca sempre.
  function advanceStage(site) {
    const index = stageIndex(site.stage);
    const next = STAGES[Math.min(STAGES.length - 1, index + 1)];
    site.stage = next;
    site.progress = 0;
    const audio = entities?.audio;
    const threadKey = `rhizobium-thread:${site.id}`;

    if (next === 'root-hair-curl') {
      audio?.play('rhizobiumRootHairCurl', { x: site.x, y: site.surfaceY });
      narrate(state, 'rhizobium.curl');
    } else if (next === 'infection-thread') {
      audio?.startLoop(threadKey, 'rhizobiumInfectionThread', {
        x: site.x, y: site.surfaceY, gain: .55,
      });
      narrate(state, 'rhizobium.thread');
    } else if (next === 'primordium') {
      // O fio terminou: o loop sai antes de o primórdio soar.
      audio?.stopLoop(threadKey);
      audio?.play('rhizobiumPrimordium', { x: site.x, y: site.surfaceY + site.depth });
      narrate(state, 'rhizobium.primordium');
    } else if (next === 'young-nodule') {
      audio?.play('rhizobiumYoungNodule', { x: site.x, y: site.surfaceY + site.depth });
      narrate(state, 'rhizobium.young');
    } else if (next === 'mature-nodule') {
      site.mature = true;
      site.maturity = 1;
      // Única transição mature false → true de um sítio. Um nódulo restaurado já
      // maduro não passa por aqui e por isso não toca conclusão.
      audio?.play('rhizobiumMatureNodule', { x: site.x, y: site.surfaceY + site.depth });
      narrate(state, 'rhizobium.mature');
      entities.burst(site.x, site.surfaceY + site.depth, '#ff9db5', 36, 145);
    }
  }

  function updateDevelopingSite(site, dt) {
    const colony = site.colony;
    const carbon = clamp(
      .18 + colony.vigor * .72 + (colony.rechargeIntensity || 0) * .32,
      .12,
      1.22,
    );
    const sourceBoost = 1 + Math.max(0, (colony.sourceCount || 1) - 1) * .13;
    site.paused = colony.dormant || colony.vigor < .055;
    site.activity = 0;
    site.fixationRate = 0;

    const audio = entities?.audio;
    const threadKey = `rhizobium-thread:${site.id}`;

    if (site.paused) {
      // Sem carbono o fio para de avançar: o loop recua, mas não é destruído.
      if (site.stage === 'infection-thread') audio?.pauseLoop(threadKey);
      colony.stage = stageLabel(site);
      return;
    }

    const duration = STAGE_DURATION[site.stage] || 1;
    site.progress = clamp(site.progress + dt * carbon * sourceBoost * (site.speed || 1) / duration, 0, 1);
    colony.stage = stageLabel(site);

    // Sustenta o loop do fio: posição acompanha a profundidade atual, ganho e
    // rate sobem com o avanço. `startLoop` é idempotente — não cria segundo
    // source nem reinicia a faixa.
    if (site.stage === 'infection-thread') {
      audio?.startLoop(threadKey, 'rhizobiumInfectionThread', {
        x: site.x,
        y: site.surfaceY + site.depth * site.progress,
        gain: .55 + site.progress * .45,
        rate: .94 + site.progress * .12,
      });
    }

    if (site.progress >= 1) advanceStage(site);
  }

  function updateMatureSite(site, dt) {
    const colony = site.colony;
    const carbon = clamp(
      colony.vigor * .82 + (colony.rechargeIntensity || 0) * .36,
      0,
      1,
    );
    const bacteroidCapacity = .58 + Math.min(3, colony.sourceCount || 1) * .24;
    const activity = clamp(carbon * bacteroidCapacity, 0, 1.35);
    site.paused = colony.dormant || colony.vigor < .045;
    site.activity = site.paused ? 0 : activity;
    site.fixationRate = site.activity * (colony.sourceCount || 1);
    totalFixation += site.fixationRate;
    colony.stage = stageLabel(site, site.activity);

    if (site.activity <= 0) return;

    colony.vigor = clamp(colony.vigor - dt * .00165 * site.fixationRate, 0, 1);
    state.player.soil += dt * .022 * site.fixationRate;
    state.player.hope += dt * .013 * site.fixationRate;

    if (Math.random() < dt * .45 * site.activity) {
      const angle = site.phase + state.time * .7;
      entities.burst(
        site.x + Math.cos(angle) * 12,
        site.surfaceY + site.depth + Math.sin(angle) * 7,
        '#ffd783',
        2,
        28,
      );
    }
  }

  // Um loop de FBN por nódulo viraria zumbido: numa raiz com três nódulos
  // maduros seriam três cópias da mesma textura somadas. Toca no máximo UM, o do
  // nódulo funcional mais próximo, e a posição acompanha esse nódulo.
  const FIXATION_AUDIBLE_ACTIVITY = .16;
  const FIXATION_KEY = 'nitrogen-fixation:nearest';

  function updateFixationLoop() {
    const audio = entities?.audio;
    if (!audio) return;
    const player = state.player;
    const playerCenterX = player ? player.x + player.w / 2 : 0;

    let nearest = null;
    let nearestDistance = Infinity;
    for (const site of sites.values()) {
      if (!site.mature || site.activity <= FIXATION_AUDIBLE_ACTIVITY) continue;
      const distance = Math.abs(site.x - playerCenterX);
      if (distance < nearestDistance) {
        nearest = site;
        nearestDistance = distance;
      }
    }

    if (!nearest) {
      audio.stopLoop(FIXATION_KEY);
      return;
    }
    audio.startLoop(FIXATION_KEY, 'nitrogenFixationActive', {
      x: nearest.x,
      y: nearest.surfaceY + nearest.depth,
      // Proporcional à atividade real do nódulo, e sempre discreto.
      gain: clamp(nearest.activity, 0, 1),
      rate: .96 + clamp(nearest.activity, 0, 1) * .08,
    });
  }

  function update(dt) {
    if (state.gameState !== 'play') return;
    syncSites();
    totalFixation = 0;

    for (const site of sites.values()) {
      const colony = site.colony;
      if (!site.compatible) {
        colony.stage = 'rizosfera sem hospedeiro';
        site.activity = 0;
        site.fixationRate = 0;
        continue;
      }
      if (!site.mature) updateDevelopingSite(site, dt);
      else updateMatureSite(site, dt);
    }

    updateFixationLoop();
  }

  // Desenho em src/render/systems: quem desenha so ve o que esta em `view`.
  const view = Object.freeze({ get sites() { return sites; }, get state() { return state; }, get stageIndex() { return stageIndex; } });
  function render(ctx) {
    return renderRhizobiumNodulation(ctx, view);
  }

  return {
    get siteCount() { return sites.size; },
    get matureCount() { return [...sites.values()].filter(site => site.mature).length; },
    get activeCount() { return [...sites.values()].filter(site => site.mature && site.activity > .16).length; },
    get incompatibleCount() { return [...sites.values()].filter(site => !site.compatible).length; },
    get fixationRate() { return totalFixation; },
    clear,
    reset,
    update,
    render,
    view,
  };
}
