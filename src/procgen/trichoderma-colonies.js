import { hyphalWorldBounds } from './world-bounds.js';
import { COLONY_ESTABLISHMENT_GROWTH } from '../audio-manifest.js';
import { renderTrichodermaColonies } from '../render/systems/trichoderma-colonies-canvas.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function nearestSubstrate(state, x, y, maxDistance = 150) {
  let best = null;
  let bestDistance = maxDistance;
  for (const platform of state.level.platforms || []) {
    if (platform.final) continue;
    const pointX = clamp(x, platform.x + 16, platform.x + platform.w - 16);
    const pointY = platform.y - 7;
    const distance = Math.hypot(pointX - x, pointY - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { x: pointX, y: pointY, platform };
    }
  }
  return best;
}

export function createTrichodermaColonies({ state, input, ecology, entities }) {
  const colonies = [];
  let nextColonyId = 1;
  let eHeldLast = false;
  let suppressEUntilRelease = false;
  let activeSelection = null;

  function recruitedFollowers() {
    return ecology.agents.filter(agent => (
      agent.type === 'trichoderma'
      && !agent.hyphalAttack
      && (agent.recruitedUntil || 0) > state.time
    ));
  }

  function removeAgent(agent) {
    const index = ecology.agents.indexOf(agent);
    if (index >= 0) ecology.agents.splice(index, 1);
  }

  function createColony({ x, y, agents = [], natural = false }) {
    const support = nearestSubstrate(state, x, y);
    const colonyBounds = hyphalWorldBounds(state.level, { topMargin: 72, bottomMargin: 72 });
    const count = Math.max(1, agents.length || 1);
    const colony = {
      id: `tricho-colony-${nextColonyId++}`,
      x: support?.x ?? x,
      // Sem substrato por perto a colonia ainda precisa caber onde o mundo
      // realmente vai; um teto de 72 a puxaria para baixo em rota alta, e a
      // hifa nasceria longe de onde o jogador inoculou.
      y: support?.y ?? clamp(y, colonyBounds.minY, colonyBounds.maxY),
      platform: support?.platform || null,
      vigor: natural ? .62 : clamp(.48 + count * .13, 0, 1),
      growth: .08,
      age: 0,
      sourceCount: count,
      natural,
      activeTargetId: null,
      cooldownUntil: 0,
      kills: 0,
      stage: 'inoculated',
      exhausted: false,
      // Germinação natural não é ação do jogador: nasce já "estabelecida" para
      // não imitar o feedback de uma inoculação manual.
      audioEstablished: natural,
      rechargeIntensity: 0,
      phase: Math.random() * TAU,
    };
    colonies.push(colony);
    for (const agent of agents) removeAgent(agent);
    entities.discoverMicrobe?.('trichoderma', false, { sound: false });
    entities.burst(colony.x, colony.y, '#8df0a8', 28 + count * 4, 145);
    return colony;
  }

  function depositFollowers() {
    const followers = recruitedFollowers();
    if (!followers.length) return false;
    const player = state.player;
    const x = player.x + player.w / 2 + player.facing * 42;
    const y = player.y + player.h - 2;
    const colony = createColony({ x, y, agents: followers, natural: false });
    // Depois da colônia existir e dos agentes saírem da lista móvel. Uma vez por
    // ação — `inoculateNaturalAgent` não passa por aqui, e não deve: germinação
    // natural não é uso do inoculante carregado.
    entities.interactionFx?.('inoculationPlace', { gain: 1, rate: 1, instanceId: colony.id });
    colony.stage = 'ready';
    return true;
  }

  function inoculateNaturalAgent(agent) {
    if (!agent || agent.type !== 'trichoderma') return null;
    if ((agent.recruitedUntil || 0) > state.time || agent.hyphalAttack) return null;
    return createColony({ x: agent.x, y: agent.y, agents: [agent], natural: true });
  }

  function prepare() {
    const pressed = Boolean(input.keys.KeyE);
    // Com seletor ativo, o Trichoderma so responde ao E quando ele e o escolhido.
    if (activeSelection && !activeSelection.isSelected('trichoderma')) {
      eHeldLast = pressed;
      return;
    }
    if (pressed && !eHeldLast && state.gameState === 'play' && depositFollowers()) {
      suppressEUntilRelease = true;
    }
    if (suppressEUntilRelease && pressed) input.keys.KeyE = false;
    if (!pressed) suppressEUntilRelease = false;
    eHeldLast = pressed;
  }

  function cloudIntensity(colony) {
    let best = 0;
    for (const cloud of state.level.exudateClouds || []) {
      const distance = Math.hypot(cloud.x - colony.x, cloud.y - colony.y);
      const range = Math.max(135, cloud.radius * 2.1);
      if (distance >= range) continue;
      const life = clamp(cloud.life / Math.max(.1, cloud.maxLife || 10), 0, 1);
      best = Math.max(best, (1 - distance / range) * (.48 + life * .52));
    }
    return best;
  }

  function update(dt) {
    if (state.gameState !== 'play') return;
    for (const colony of colonies) {
      colony.age += dt;
      const previousGrowth = colony.growth;
      colony.growth = clamp(colony.growth + dt * .34, 0, 1);
      // Primeira passagem pelo limiar de aderência, só para colônia inoculada
      // pelo jogador. Reativação, ataque e crescimento contínuo não tocam.
      if (
        !colony.audioEstablished
        && previousGrowth < COLONY_ESTABLISHMENT_GROWTH
        && colony.growth >= COLONY_ESTABLISHMENT_GROWTH
      ) {
        const result = entities.interactionFx?.('colonyEstablished', {
          gain: 1, rate: 1, instanceId: colony.id,
        });
        if (result?.state !== 'rejected') colony.audioEstablished = true;
      }
      const fuel = cloudIntensity(colony);
      colony.rechargeIntensity = fuel;
      if (fuel > .02) {
        colony.vigor = clamp(colony.vigor + dt * (.035 + fuel * .13), 0, 1);
        // Transicao exhausted true -> false por exsudato. O combustivel continuo
        // mantem `exhausted` em false depois disso, entao nao repete.
        if (colony.vigor > .1 && colony.exhausted) {
          colony.exhausted = false;
          colony.stage = 'ready';
          entities?.audio?.play('trichodermaReactivation', { x: colony.x, y: colony.y });
          entities.burst(colony.x, colony.y, '#d6ff94', 14, 85);
        }
      }
      if (!colony.activeTargetId && !colony.exhausted && state.time >= colony.cooldownUntil) {
        colony.stage = 'ready';
      }
    }
  }

  // Desenho em src/render/systems: quem desenha so ve o que esta em `view`.
  const view = Object.freeze({ get state() { return state; }, get colonies() { return colonies; } });
  function render(ctx) {
    return renderTrichodermaColonies(ctx, view);
  }

  function clear() {
    entities?.audio?.stopGroup('trichoderma-attack');
    colonies.length = 0;
    nextColonyId = 1;
    eHeldLast = false;
    suppressEUntilRelease = false;
  }

  function reset() { clear(); }

  function byId(id) {
    return colonies.find(colony => colony.id === id) || null;
  }

  return {
    setSelection(selection) { activeSelection = selection; },
    get colonies() { return colonies; },
    get followerCount() { return recruitedFollowers().length; },
    get colonyCount() { return colonies.length; },
    get vigorAverage() {
      if (!colonies.length) return 0;
      return colonies.reduce((sum, colony) => sum + colony.vigor, 0) / colonies.length;
    },
    byId,
    inoculateNaturalAgent,
    clear,
    reset,
    prepare,
    update,
    render,
    view,
  };
}
