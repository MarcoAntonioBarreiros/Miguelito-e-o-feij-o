import { createRandom } from './random.js';
import { getOrganismDebutPhase } from './campaign-manifest.js';
import { externalControlPressure } from './biological-audio-signals.js';
import { narrate } from './narrator.js';
import { renderPseudomonasSiderophores, renderPseudomonasDeposits } from '../render/systems/pseudomonas-siderophores-canvas.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function hashPlatform(platform, salt = 0) {
  const x = Math.round(platform.x || 0);
  const y = Math.round(platform.y || 0);
  const w = Math.round(platform.w || 0);
  const value = Math.sin((x * 12.9898 + y * 78.233 + w * 37.719 + salt * 19.19) * .001) * 43758.5453;
  return value - Math.floor(value);
}

function closestPointOnPlatform(platform, x) {
  return clamp(x, platform.x + 18, platform.x + platform.w - 18);
}

function depositRange(colony) {
  return 360 + (colony.sourceCount || 1) * 45 + colony.vigor * 110;
}

export function createPseudomonasSiderophores({ state, entities, ecology, inoculants }) {
  const siderophores = [];
  const colonyStates = new Map();
  let nextSiderophoreId = 1;
  let totalIronRecovered = 0;
  let fungiLimitedCount = 0;
  let random = createRandom(`${state.campaign?.seed || 'pseudomonas'}:siderophores`);

  function resetRandom() {
    random = createRandom(`${state.campaign?.seed || 'pseudomonas'}:siderophores`);
  }

  function deposits() {
    return state.level.ironDeposits || (state.level.ironDeposits = []);
  }

  function colonies() {
    return (inoculants.colonies || []).filter(colony => colony.type === 'pseudomonas');
  }

  function ensureDeposits() {
    const list = deposits();
    // Depósitos AUTORAIS (o Fe³⁺ da lição de contenção da fase 9, por exemplo)
    // já estão na lista quando o nível nasce. Eles não substituem os
    // procedurais: sem este filtro a fase 9 (e a 10) ficava com UM depósito
    // de ferro na rota inteira, e a Pseudomonas sem o que capturar.
    if (list.some(deposit => !deposit.authored)) return;
    const before = list.length;
    const candidates = (state.level.platforms || []).filter(platform => (
      !platform.recovery
      && !platform.final
      && (
        platform.routeScope !== 'optional'
        || platform.allowOptionalRoutePopulation
      )
      && !platform.mycorrhizaStructure
      && !platform.azospirillumStructure
      && (platform.logicIndex ?? -1) >= 1
      && platform.w >= 105
    ));

    candidates.forEach((platform, index) => {
      const abundance = hashPlatform(platform, 11);
      const scheduled = index % 3 === 1 || abundance > .69;
      if (!scheduled) return;
      const lateral = hashPlatform(platform, 23);
      const depth = hashPlatform(platform, 37);
      const stock = 2.8 + hashPlatform(platform, 53) * 3.8;
      list.push({
        id: `iron-${index}-${Math.round(platform.x)}`,
        platform,
        x: closestPointOnPlatform(platform, platform.x + 22 + lateral * Math.max(1, platform.w - 44)),
        y: platform.y + clamp(15 + depth * Math.max(12, platform.h * .42), 15, platform.h - 12),
        stock,
        maxStock: stock,
        radius: 9 + hashPlatform(platform, 67) * 5,
        phase: hashPlatform(platform, 79) * TAU,
        exposed: platform.type !== 'root' || abundance > .43,
      });
    });

    if (list.length === before && candidates.length) {
      const platform = candidates[Math.floor(candidates.length / 2)];
      list.push({
        id: `iron-fallback-${Math.round(platform.x)}`,
        platform,
        x: platform.x + platform.w * .58,
        y: platform.y + Math.min(platform.h - 14, 28),
        stock: 5,
        maxStock: 5,
        radius: 12,
        phase: .7,
        exposed: true,
      });
    }
  }

  function createColonyState(colony) {
    const entry = {
      colony,
      ironReserve: 0,
      launchCooldown: .5 + random() * .8,
      recovered: 0,
      delivered: 0,
      noIronToast: false,
      activePressure: 0,
    };
    colonyStates.set(colony.id, entry);
    colony.siderophoreState = entry;
    return entry;
  }

  function syncColonyStates() {
    const current = colonies();
    const ids = new Set(current.map(colony => colony.id));
    for (const colony of current) {
      let entry = colonyStates.get(colony.id);
      if (!entry) entry = createColonyState(colony);
      entry.colony = colony;
      colony.siderophoreState = entry;
    }
    for (const [id, entry] of colonyStates) {
      if (ids.has(id)) continue;
      for (let i = siderophores.length - 1; i >= 0; i--) {
        if (siderophores[i].colonyId === id) siderophores.splice(i, 1);
      }
      if (entry.colony) entry.colony.siderophoreState = null;
      colonyStates.delete(id);
    }
  }

  function clear() {
    entities?.audio?.stopGroup('pseudomonas-suppression');
    siderophores.length = 0;
    for (const entry of colonyStates.values()) {
      if (entry.colony) entry.colony.siderophoreState = null;
    }
    colonyStates.clear();
    state.level.ironDeposits = [];
    state.level.siderophores = siderophores;
    nextSiderophoreId = 1;
    totalIronRecovered = 0;
    fungiLimitedCount = 0;
    resetRandom();
  }

  function reset() {
    entities?.audio?.stopGroup('pseudomonas-suppression');
    siderophores.length = 0;
    colonyStates.clear();
    state.level.ironDeposits = (state.level.ironDeposits || []).filter(deposit => deposit.authored);
    state.level.siderophores = siderophores;
    nextSiderophoreId = 1;
    totalIronRecovered = 0;
    fungiLimitedCount = 0;
    resetRandom();
    ensureDeposits();
  }

  function nearbyAvailableDeposit(colony, fromX = colony.x, fromY = colony.y) {
    const range = depositRange(colony);
    let best = null;
    let bestScore = Infinity;
    for (const deposit of deposits()) {
      if (deposit.stock <= .08) continue;
      const distance = Math.hypot(deposit.x - fromX, deposit.y - fromY);
      if (distance > range) continue;
      const score = distance / (.35 + deposit.stock / Math.max(.1, deposit.maxStock));
      if (score < bestScore) {
        best = deposit;
        bestScore = score;
      }
    }
    return best;
  }

  function activeCountFor(colonyId) {
    return siderophores.filter(item => item.colonyId === colonyId && item.state !== 'expired').length;
  }

  function launch(entry) {
    const colony = entry.colony;
    const target = nearbyAvailableDeposit(colony);
    const angle = random() * TAU;
    const particle = {
      id: `sid-${nextSiderophoreId++}`,
      colonyId: colony.id,
      colony,
      x: colony.x + Math.cos(angle) * 8,
      y: colony.y - 8 + Math.sin(angle) * 4,
      vx: Math.cos(angle) * 24,
      vy: Math.sin(angle) * 18,
      state: 'free',
      target,
      age: 0,
      life: 10.5,
      boundIron: 0,
      phase: random() * TAU,
    };
    siderophores.push(particle);
    entry.launchCooldown = .75 + random() * .75;
    colony.vigor = clamp(colony.vigor - .0045, 0, 1);
    // Cooldown por colônia (0,40 s) + global (0,12 s) vive no manifesto: dez
    // partículas no mesmo instante não podem virar dez disparos.
    //
    // A variação de rate é DERIVADA de `particle.phase`, que já foi sorteado
    // acima — puxar um número novo de `random()` aqui deslocaria a sequência do
    // módulo e mudaria ângulos e cooldowns das partículas seguintes. Áudio não
    // pode consumir RNG de gameplay.
    entities?.audio?.play('pseudomonasSiderophoreLaunch', {
      x: particle.x,
      y: particle.y,
      instanceId: colony.id,
      rate: .97 + (particle.phase / TAU) * .06,
    });
    entities.burst(particle.x, particle.y, '#d5ff6d', 5, 42);

    if (!target && !entry.noIronToast) {
      entry.noIronToast = true;
      narrate(state, 'pseudo.no-iron');
    }
  }

  function steer(particle, targetX, targetY, dt, speed, response = 4.8) {
    const dx = targetX - particle.x;
    const dy = targetY - particle.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const desiredVX = dx / distance * speed;
    const desiredVY = dy / distance * speed;
    const blend = clamp(dt * response, 0, 1);
    particle.vx += (desiredVX - particle.vx) * blend;
    particle.vy += (desiredVY - particle.vy) * blend;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    return distance;
  }

  function bindIron(particle, deposit) {
    const amount = Math.min(deposit.stock, .34 + random() * .18);
    if (amount <= .02) {
      particle.target = null;
      return;
    }
    deposit.stock = clamp(deposit.stock - amount, 0, deposit.maxStock);
    particle.boundIron = amount;
    particle.state = 'loaded';
    particle.target = null;
    // Só com ferro real: o retorno acima já descartou amount <= .02.
    entities?.audio?.play('pseudomonasIronBind', { x: deposit.x, y: deposit.y });
    entities.burst(deposit.x, deposit.y, '#ffad5f', 10, 66);
    narrate(state, 'pseudo.chelate');
  }

  function deliverIron(particle, entry) {
    const amount = particle.boundIron;
    entry.ironReserve = clamp(entry.ironReserve + amount * .42, 0, 1.5);
    entry.recovered += amount;
    entry.delivered++;
    totalIronRecovered += amount;
    particle.state = 'expired';
    // Uma vez por partícula entregue. Uma partícula que expirou no caminho não
    // passa por aqui.
    entities?.audio?.play('pseudomonasIronDelivery', {
      x: entry.colony.x,
      y: entry.colony.y,
    });
    entities.burst(entry.colony.x, entry.colony.y, '#b8ff77', 12, 78);
  }

  function updateParticle(particle, dt) {
    particle.age += dt;
    particle.life -= dt;
    const entry = colonyStates.get(particle.colonyId);
    if (!entry || !entry.colony || particle.life <= 0) {
      particle.state = 'expired';
      return;
    }
    particle.colony = entry.colony;

    if (particle.state === 'free') {
      if (!particle.target || particle.target.stock <= .08) {
        particle.target = nearbyAvailableDeposit(entry.colony, particle.x, particle.y);
      }
      if (particle.target) {
        const distance = steer(particle, particle.target.x, particle.target.y, dt, 82 + entry.colony.sourceCount * 7, 4.6);
        if (distance < particle.target.radius + 5) bindIron(particle, particle.target);
      } else {
        const radius = 28 + Math.sin(particle.age * .7 + particle.phase) * 11;
        const angle = particle.age * 1.25 + particle.phase;
        const targetX = entry.colony.x + Math.cos(angle) * radius;
        const targetY = entry.colony.y - 14 + Math.sin(angle * .8) * radius * .52;
        steer(particle, targetX, targetY, dt, 42, 2.7);
        if (particle.age > 4.8) particle.state = 'expired';
      }
    } else if (particle.state === 'loaded') {
      const distance = steer(particle, entry.colony.x, entry.colony.y - 6, dt, 118, 6.2);
      if (distance < 12) deliverIron(particle, entry);
    }
  }

  function applyIronLimitation(entry, dt, limitedSet) {
    const colony = entry.colony;
    entry.activePressure = 0;
    if (entry.ironReserve <= .025 || colony.dormant || colony.vigor <= .03) return;

    const radius = colony.radius * (1.05 + clamp(entry.ironReserve, 0, 1) * .65);
    let demand = 0;
    for (const agent of ecology.agents) {
      if (agent.type !== 'oportunista') continue;
      const dx = agent.x - colony.x;
      const dy = agent.y - colony.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      if (distance >= radius) continue;
      const spatialPressure = clamp(1 - distance / radius, 0, 1);
      const reservePressure = clamp(entry.ironReserve, 0, 1);
      const pressure = clamp(spatialPressure * .72 + reservePressure * .68, 0, 1);
      if (pressure <= .03) continue;
      agent.ironLimitation = Math.max(agent.ironLimitation || 0, pressure);
      agent.vx *= Math.pow(.32, dt * pressure);
      agent.vy *= Math.pow(.42, dt * pressure);
      agent.vx += dx / distance * 18 * pressure * dt;
      agent.vy += dy / distance * 10 * pressure * dt;
      demand += pressure;
      entry.activePressure += pressure;
      limitedSet.add(agent.id ?? agent);
    }

    if (demand > 0) {
      const use = dt * (.006 + demand * .0075);
      entry.ironReserve = clamp(entry.ironReserve - use, 0, 1.5);
      colony.vigor = clamp(colony.vigor - dt * .0018 * demand, 0, 1);
      state.player.soil += dt * .004 * Math.min(3, demand);
      state.player.hope += dt * .006 * Math.min(3, demand);
    }
  }

  function updateColony(entry, dt) {
    const colony = entry.colony;
    entry.launchCooldown = Math.max(0, entry.launchCooldown - dt);
    const capacity = 1 + Math.min(4, colony.sourceCount || 1);
    const available = nearbyAvailableDeposit(colony);
    if (available) entry.noIronToast = false;

    if (!colony.dormant && colony.growth >= .65 && colony.vigor > .09) {
      const active = activeCountFor(colony.id);
      const needsIron = entry.ironReserve < .92 || entry.activePressure > .08;
      if (entry.launchCooldown <= 0 && active < capacity && needsIron) launch(entry);
    }

    const free = siderophores.filter(item => item.colonyId === colony.id && item.state === 'free').length;
    const loaded = siderophores.filter(item => item.colonyId === colony.id && item.state === 'loaded').length;
    if (colony.dormant) colony.stage = 'sideróforos inativos — pouco carbono';
    else if (loaded) colony.stage = 'complexos Fe³⁺ retornando';
    else if (entry.activePressure > .08) colony.stage = 'limitação de ferro ativa';
    else if (entry.ironReserve > .18) colony.stage = 'reserva férrica disponível';
    else if (free && available) colony.stage = 'sideróforos buscando Fe³⁺';
    else if (free && !available) colony.stage = 'sideróforos sem Fe³⁺ disponível';
    else colony.stage = 'colonização da rizosfera';
  }

  // A zona supressiva só soa quando SUPRIME: pressão real, reserva de ferro e ao
  // menos um fungo limitado. Ter sideróforos livres na tela não é supressão.
  const SUPPRESSION_MINIMUM_PRESSURE = .05;
  const SUPPRESSION_MINIMUM_RESERVE = .025;
  const SUPPRESSION_REFERENCE_PRESSURE = .35;
  const SUPPRESSION_KEY_PREFIX = 'pseudomonas-suppression';

  function updateSuppressionLoop(limitedSet) {
    const audio = entities?.audio;
    if (!audio) return;

    // O gatilho antigo era `limitedSet`, que só conta FUNGO OPORTUNISTA
    // limitado. A mesma colônia suprime Rhizoctonia e Ralstonia, e nesses casos
    // o loop nunca começava. Agora cada colônia é avaliada pelo seu próprio
    // alvo real: o oportunista (via `activePressure`) ou o sinal publicado
    // pelos outros sistemas de controle.
    let best = null;
    const player = state.player;
    const playerCenterX = player ? player.x + player.w / 2 : 0;
    for (const entry of colonyStates.values()) {
      const colony = entry.colony;
      if (colony.dormant) continue;
      if (entry.ironReserve <= SUPPRESSION_MINIMUM_RESERVE) continue;

      const pressaoExterna = externalControlPressure(state, 'pseudomonasSuppression', colony.id);
      // `activePressure` só vale como alvo real quando há fungo limitado neste
      // quadro; sozinha ela pode ser resíduo de um alvo que já saiu.
      const pressaoOportunista = limitedSet.size ? entry.activePressure : 0;
      const combinedPressure = Math.max(pressaoOportunista, pressaoExterna);
      if (combinedPressure <= SUPPRESSION_MINIMUM_PRESSURE) continue;

      const distance = Math.abs(colony.x - playerCenterX);
      // Mais próxima vence; empate real resolve pela pressão maior.
      if (!best
        || distance < best.distance - 1
        || (Math.abs(distance - best.distance) <= 1 && combinedPressure > best.pressure)) {
        best = { entry, colony, distance, pressure: combinedPressure };
      }
    }

    // Um único loop de supressão audível: as demais colônias somariam a mesma
    // textura sem acrescentar informação.
    for (const [id] of colonyStates) {
      const key = `${SUPPRESSION_KEY_PREFIX}:${id}`;
      if (!best || best.colony.id !== id) audio.stopLoop(key);
    }
    if (!best) return;
    audio.startLoop(`${SUPPRESSION_KEY_PREFIX}:${best.colony.id}`, 'pseudomonasSuppression', {
      x: best.colony.x,
      y: best.colony.y,
      gain: clamp(best.pressure / SUPPRESSION_REFERENCE_PRESSURE, 0, 1),
    });
  }

  function update(dt) {
    // A camada de luz lê este sinal para não acender depósito que não é desenhado.
    if (state.level) state.level.ironDepositsHidden = !depositsVisible();
    if (state.gameState !== 'play') return;
    ensureDeposits();
    syncColonyStates();

    for (const agent of ecology.agents) {
      if (agent.type !== 'oportunista') continue;
      agent.ironLimitation = Math.max(0, (agent.ironLimitation || 0) - dt * .7);
    }

    for (const deposit of deposits()) {
      if (deposit.platform) {
        deposit.y = deposit.platform.y + Math.min(24, Math.max(12, (deposit.platform.h || 54) * .45));
      }
      if (deposit.stock < deposit.maxStock) {
        deposit.stock = Math.min(deposit.maxStock, deposit.stock + dt * .0015);
      }
    }

    for (const particle of siderophores) updateParticle(particle, dt);
    for (let i = siderophores.length - 1; i >= 0; i--) {
      if (siderophores[i].state === 'expired') siderophores.splice(i, 1);
    }

    const limitedSet = new Set();
    for (const entry of colonyStates.values()) applyIronLimitation(entry, dt, limitedSet);
    fungiLimitedCount = limitedSet.size;
    for (const entry of colonyStates.values()) updateColony(entry, dt);
    updateSuppressionLoop(limitedSet);
  }

  function depositsVisible() {
    const phase = state.campaign?.phase;
    if (!Number.isInteger(phase)) return true;
    const debut = getOrganismDebutPhase('pseudomonas');
    return debut === null || phase >= debut;
  }

  // Desenho em src/render/systems: quem desenha so ve o que esta em `view`.
  const view = Object.freeze({ get state() { return state; }, get siderophores() { return siderophores; }, get colonyStates() { return colonyStates; }, get deposits() { return deposits; }, get depositsVisible() { return depositsVisible; }, get ecology() { return ecology; } });
  function render(ctx) {
    return renderPseudomonasSiderophores(ctx, view);
  }
  function renderDeposits(ctx) {
    return renderPseudomonasDeposits(ctx, view);
  }

  return {
    get depositCount() { return deposits().length; },
    get activeDepositCount() { return deposits().filter(deposit => deposit.stock > .08).length; },
    get freeCount() { return siderophores.filter(item => item.state === 'free').length; },
    get loadedCount() { return siderophores.filter(item => item.state === 'loaded').length; },
    get ironRecovered() { return totalIronRecovered; },
    get ironReserve() {
      return [...colonyStates.values()].reduce((sum, entry) => sum + entry.ironReserve, 0);
    },
    get fungiLimitedCount() { return fungiLimitedCount; },
    get activeColonyCount() { return [...colonyStates.values()].filter(entry => entry.ironReserve > .03).length; },
    get colonyStates() { return colonyStates; },
    clear,
    reset,
    update,
    renderDeposits,
    render,
    view,
  };
}
