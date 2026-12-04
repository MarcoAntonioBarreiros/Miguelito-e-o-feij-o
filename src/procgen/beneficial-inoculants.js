import { organismVerticalBounds } from './world-bounds.js';
import { W } from '../core/constants.js';
import { COLONY_ESTABLISHMENT_GROWTH } from '../audio-manifest.js';
import { narrate } from './narrator.js';
import { renderBeneficialInoculants } from '../render/systems/beneficial-inoculants-canvas.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const PROFILES = {
  rhizobium: {
    label: 'Rhizobium',
    short: 'Rhizobium',
    color: '#c7a5ff',
    pale: '#f0e4ff',
    role: 'pré-nódulo',
    drain: .0014,
  },
  azospirillum: {
    label: 'Azospirillum',
    short: 'Azospirillum',
    color: '#72e8dd',
    pale: '#ddfffb',
    role: 'rizoplano ativo',
    drain: .0012,
  },
  bacillus: {
    label: 'Bacillus',
    short: 'Bacillus',
    color: '#70e5d6',
    pale: '#e3fff5',
    role: 'biofilme',
    drain: .0005,
  },
  pseudomonas: {
    label: 'Pseudomonas',
    short: 'Pseudomonas',
    color: '#8db8ff',
    pale: '#e2edff',
    role: 'zona supressiva',
    drain: .002,
  },
  // A micorriza e fungo e nao vagueia, mas o inoculo se captura e se carrega
  // como o das bacterias. Entrar aqui basta para valer todo o pipeline de
  // captura, transporte e inoculacao, que e generico sobre PROFILES.
  myco: {
    label: 'Micorriza',
    short: 'Micorriza',
    color: '#d6afff',
    pale: '#f0e4ff',
    role: 'rede hifal',
    drain: .0016,
  },
};

const BENEFICIAL_TYPES = Object.keys(PROFILES);

function nearestSupport(state, x, y, maxDistance = 190) {
  let best = null;
  let bestDistance = maxDistance;
  for (const platform of state.level.platforms || []) {
    if (platform.final || platform.recovery || platform.mycorrhizaStructure) continue;
    const pointX = clamp(x, platform.x + 18, platform.x + platform.w - 18);
    const pointY = platform.y - 7;
    const distance = Math.hypot(pointX - x, pointY - y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = { platform, x: pointX, y: pointY, distance };
    }
  }
  return best;
}

export function createBeneficialInoculants({ state, input, ecology, entities }) {
  const colonies = [];
  // 30 s nao davam para levar um organismo de uma raiz a outra com saltos no
  // meio (fase 7: da micorriza ate a raiz transportadora). 45 s e tempo de
  // percurso, nao de estoque: o limite continua em maxFollowers/maxPerSpecies.
  const followDuration = 45;
  const maxFollowers = 8;
  const maxPerSpecies = 3;
  let nextColonyId = 1;
  let eHeldLast = false;
  let suppressEUntilRelease = false;
  // Quando existe seletor, so o organismo escolhido responde ao E. Sem seletor
  // o comportamento antigo continua valendo, para os testes existentes.
  let activeSelection = null;

  function isBeneficial(agent) {
    return Boolean(agent && PROFILES[agent.type]);
  }

  function followers() {
    return ecology.agents.filter(agent => (
      isBeneficial(agent)
      && (agent.beneficialRecruitedUntil || 0) > state.time
    ));
  }

  function followerGroups() {
    const groups = new Map();
    for (const agent of followers()) {
      if (!groups.has(agent.type)) groups.set(agent.type, []);
      groups.get(agent.type).push(agent);
    }
    return groups;
  }

  function releaseAgent(agent) {
    agent.beneficialRecruitedUntil = 0;
    agent.beneficialFollowSlot = null;
    agent.beneficialRecruitSource = null;
  }

  function removeAgent(agent) {
    const index = ecology.agents.indexOf(agent);
    if (index >= 0) ecology.agents.splice(index, 1);
  }

  function clear() {
    for (const agent of ecology.agents) {
      if (isBeneficial(agent)) releaseAgent(agent);
    }
    colonies.length = 0;
    nextColonyId = 1;
    eHeldLast = false;
    suppressEUntilRelease = false;
    state.level.beneficialColonies = colonies;
  }

  function reset() {
    clear();
    state.level.beneficialColonies = colonies;
    for (const spec of state.level.authoredBeneficialColonies || []) createAuthoredColony(spec);
  }

  function recruitFromClouds() {
    const clouds = state.level.exudateClouds || [];
    let currentFollowers = followers();

    for (const cloud of clouds) {
      if (!cloud.recruitedBeneficials) cloud.recruitedBeneficials = new Set();
      const perSpecies = new Map();
      for (const agent of currentFollowers) {
        perSpecies.set(agent.type, (perSpecies.get(agent.type) || 0) + 1);
      }

      const candidates = ecology.agents
        .filter(agent => (
          isBeneficial(agent)
          && Math.hypot(agent.x - cloud.x, agent.y - cloud.y) < Math.max(66, cloud.radius * .82)
        ))
        .sort((a, b) => (
          Math.hypot(a.x - cloud.x, a.y - cloud.y)
          - Math.hypot(b.x - cloud.x, b.y - cloud.y)
        ));

      for (const agent of candidates) {
        const alreadyFollowing = (agent.beneficialRecruitedUntil || 0) > state.time;
        const speciesCount = perSpecies.get(agent.type) || 0;
        if (!alreadyFollowing && currentFollowers.length >= maxFollowers) break;
        if (!alreadyFollowing && speciesCount >= maxPerSpecies) continue;

        agent.beneficialRecruitedUntil = Math.max(
          agent.beneficialRecruitedUntil || 0,
          state.time + followDuration,
        );
        agent.beneficialRecruitSource = cloud.id;
        if (agent.beneficialFollowSlot == null) agent.beneficialFollowSlot = currentFollowers.length;
        if (!currentFollowers.includes(agent)) {
          currentFollowers.push(agent);
          perSpecies.set(agent.type, speciesCount + 1);
        }

        if (!cloud.recruitedBeneficials.has(agent.id)) {
          cloud.recruitedBeneficials.add(agent.id);
          const profile = PROFILES[agent.type];
          entities.burst(agent.x, agent.y, profile.color, 12, 92);
          entities.event?.('recruit', cloud.x, cloud.y, { color: profile.color, type: agent.type, agentId: agent.id });
          // UMA confirmação por nuvem. Uma nuvem recruta vários agentes no mesmo
          // quadro; um som por célula viraria seis cópias sobrepostas do mesmo
          // arquivo. `alreadyFollowing` acima já garante que renovar o tempo de
          // seguimento não passa por aqui.
          if (!alreadyFollowing && !cloud.interactionRecruitmentAudioPlayed) {
            cloud.interactionRecruitmentAudioPlayed = true;
            entities.interactionFx?.('microbeRecruitment', {
              gain: 1, rate: 1, instanceId: `cloud:${cloud.id}`,
            });
          }
          // Descoberta silenciosa: o recrutamento já é o feedback deste quadro.
          entities.discoverMicrobe?.(agent.type, false, { sound: false });
          narrate(state, 'inoculum.recruited');
        }
      }
    }
  }

  function followPlayer(dt) {
    const recruited = followers().sort((a, b) => (
      BENEFICIAL_TYPES.indexOf(a.type) - BENEFICIAL_TYPES.indexOf(b.type)
      || String(a.id).localeCompare(String(b.id))
    ));
    const playerX = state.player.x + state.player.w / 2;
    const playerY = state.player.y + state.player.h / 2;

    recruited.forEach((agent, index) => {
      agent.beneficialFollowSlot = index;
      const row = Math.floor(index / 3);
      const column = index % 3;
      const lateral = (column - 1) * (34 + row * 4);
      const targetX = playerX - state.player.facing * (80 + row * 28) + lateral;
      const escortLift = agent.type === 'bacillus' ? 74 : 0;
      // A escolta tem de ficar ACIMA de Miguelito. Com o teto fixo em 62 ela
      // aparecia ABAIXO dele sempre que a rota subia para Y negativo — o
      // alvo caía fora do clamp e virava o chão da tela antiga.
      const escortBounds = organismVerticalBounds(state.level);
      const targetY = clamp(
        playerY - 42 - row * 27 - escortLift + Math.sin(state.time * 2.25 + index * .8) * 10,
        escortBounds.minY,
        escortBounds.maxY,
      );
      const dx = targetX - agent.x;
      const dy = targetY - agent.y;
      const distance = Math.max(1, Math.hypot(dx, dy));

      if (distance > 760) {
        agent.x = targetX;
        agent.y = targetY;
        agent.vx = 0;
        agent.vy = 0;
        entities.burst(agent.x, agent.y, PROFILES[agent.type].color, 8, 62);
      } else {
        const desiredSpeed = Math.min(225, 56 + distance * 1.5);
        const response = clamp(dt * 6.8, 0, 1);
        const desiredVX = dx / distance * desiredSpeed;
        const desiredVY = dy / distance * desiredSpeed;
        agent.vx += (desiredVX - agent.vx) * response;
        agent.vy += (desiredVY - agent.vy) * response;
        agent.x += dx * clamp(dt * 2.5, 0, .17);
        agent.y += dy * clamp(dt * 2.25, 0, .15);
      }

      agent.homeX = targetX;
      agent.homeY = targetY;
      agent.radius = Math.max(agent.radius || 0, 275);
      agent.angle = Math.atan2(agent.vy, agent.vx);
    });

    for (const agent of ecology.agents) {
      if (!isBeneficial(agent)) continue;
      if ((agent.beneficialRecruitedUntil || 0) <= state.time) releaseAgent(agent);
    }
  }

  function createBacillusBiofilm(colony) {
    const films = state.level.biofilms || (state.level.biofilms = []);
    const existing = films.find(film => Math.hypot(film.x - colony.x, film.y - colony.y) < 120);
    if (existing) {
      existing.targetRadius = Math.max(existing.targetRadius || 78, 84 + colony.sourceCount * 5);
      return existing;
    }
    const film = {
      x: colony.x,
      y: colony.y,
      radius: 18,
      targetRadius: 84 + colony.sourceCount * 5,
      growth: 0,
      age: 0,
      activated: false,
      platform: colony.platform,
      natural: false,
      inoculated: true,
    };
    films.push(film);
    return film;
  }

  function createColony(type, agents, support, offsetIndex, totalGroups) {
    const profile = PROFILES[type];
    const count = Math.max(1, agents.length);
    const spread = totalGroups > 1 ? 54 : 0;
    const x = clamp(
      support.x + (offsetIndex - (totalGroups - 1) / 2) * spread,
      support.platform.x + 24,
      support.platform.x + support.platform.w - 24,
    );
    const colony = {
      id: `beneficial-colony-${nextColonyId++}`,
      type,
      x,
      y: support.y,
      platform: support.platform,
      sourceCount: count,
      vigor: clamp(.48 + count * .14, 0, 1),
      growth: .06,
      age: 0,
      stage: 'estabelecendo',
      dormant: false,
      // Colônia do jogador: ainda vai aderir, então pode soar ao cruzar o limiar.
      audioEstablished: false,
      rechargeIntensity: 0,
      radius: 58 + count * 8,
      phase: Math.random() * TAU,
      linkedBiofilm: null,
    };
    colonies.push(colony);
    for (const agent of agents) removeAgent(agent);
    state.discoveredMicrobes.add(type);

    if (type === 'bacillus') {
      colony.linkedBiofilm = createBacillusBiofilm(colony);
      colony.stage = 'biofilme';
    }
    // Efeito de inoculacao (physics-vfx-director): o exsudato pinga na raiz e
    // o inoculo chega e assenta. Acontece uma vez e some (nao ha halo permanente).
    // Os tres organismos da colonia chegam nadando (o desenho so mostra cada um
    // quando ele chega: arrivedCells); sem efeito nenhum, aparecem direto.
    if (entities.event && (type === 'rhizobium' || type === 'azospirillum' || type === 'pseudomonas')) colony.arrivedCells = 0;
    entities.event?.('inoculate', colony.x, colony.y, { type, color: profile.color, pale: profile.pale, colony });
    return colony;
  }

  function createAuthoredColony(spec) {
    const platform = spec.platform || state.level.platforms?.[spec.platformIndex];
    if (!platform) return null;
    const colony = {
      id: spec.id || `beneficial-colony-${nextColonyId++}`,
      type: spec.type || 'bacillus',
      x: Number.isFinite(spec.x) ? spec.x : platform.x + platform.w / 2,
      y: Number.isFinite(spec.y) ? spec.y : platform.y - 8,
      platform,
      sourceCount: spec.sourceCount || 4,
      vigor: clamp(spec.vigor ?? 1, 0, 1),
      growth: clamp(spec.growth ?? 1, 0, 1),
      age: spec.age || 30,
      stage: spec.stage || 'biofilme maduro',
      dormant: Boolean(spec.dormant),
      rechargeIntensity: clamp(spec.rechargeIntensity ?? .35, 0, 1),
      radius: spec.radius || 82,
      phase: Number.isFinite(spec.phase) ? spec.phase : 0,
      linkedBiofilm: null,
      authored: true,
      optionalDetourId: spec.optionalDetourId || null,
      detourModuleId: spec.detourModuleId || null,
      routeScope: spec.routeScope || null,
      routeOwned: Boolean(spec.routeOwned),
      allowOptionalRoutePopulation: Boolean(spec.allowOptionalRoutePopulation),
      // Colônia autoral já vem aderida com o cenário: nunca toca estabelecimento.
      audioEstablished: true,
    };
    colonies.push(colony);
    if (colony.type === 'bacillus') colony.linkedBiofilm = createBacillusBiofilm(colony);
    state.discoveredMicrobes.add(colony.type);
    return colony;
  }

  function depositFollowers() {
    let groups = followerGroups();
    if (!groups.size) return false;

    // Com seletor ativo, deposita somente o organismo escolhido — e nao responde
    // ao E quando o escolhido pertence a outro sistema (exsudato, Trichoderma).
    if (activeSelection) {
      const chosen = activeSelection.current;
      if (!chosen || chosen.kind !== 'organism') return false;
      const agents = groups.get(chosen.type);
      if (!agents) return false;
      groups = new Map([[chosen.type, agents]]);
    }
    const player = state.player;
    const support = nearestSupport(
      state,
      player.x + player.w / 2 + player.facing * 36,
      player.y + player.h,
      210,
    );
    if (!support) {
      narrate(state, 'inoculum.no-root');
      return true;
    }

    const entries = [...groups.entries()];
    const createdColonies = [];
    entries.forEach(([type, agents], index) => {
      createdColonies.push(createColony(type, agents, support, index, entries.length));
    });
    // UMA vez por ação, não uma por espécie. Sem seletor os testes depositam
    // vários grupos de uma vez, e o jogador executou um comando só.
    // Os retornos antecipados acima já cobriram "sem seguidores" e "sem suporte".
    if (createdColonies.length) {
      entities.interactionFx?.('inoculationPlace', {
        gain: 1,
        rate: 1,
        instanceId: createdColonies.map(colony => colony.id).join('|'),
      });
    }
    return true;
  }

  function prepare() {
    const pressed = Boolean(input.keys.KeyE);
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
      const range = Math.max(130, cloud.radius * 2.05);
      if (distance >= range) continue;
      const life = clamp(cloud.life / Math.max(.1, cloud.maxLife || 10), 0, 1);
      best = Math.max(best, (1 - distance / range) * (.45 + life * .55));
    }
    return best;
  }

  function updateRhizobium(colony, dt) {
    colony.stage = colony.growth < .72 ? 'colonizando a raiz' : 'pré-nódulo';
    if (colony.growth < .72) return;
    const factor = colony.sourceCount * colony.vigor;
    state.player.soil += dt * .009 * factor;
    state.player.hope += dt * .013 * factor;
  }

  function updateAzospirillum(colony, dt) {
    colony.stage = colony.growth < .68 ? 'aderindo ao rizoplano' : 'rizoplano ativo';
    if (colony.growth < .68) return;
    const factor = colony.sourceCount * colony.vigor;
    state.player.soil += dt * .007 * factor;
    state.player.hope += dt * .011 * factor;
  }

  function updatePseudomonas(colony, dt) {
    colony.stage = colony.growth < .65 ? 'ocupando o nicho' : 'liberando sideróforos';
    if (colony.growth < .65) return;
    // A supressão depende da reserva real de Fe do sistema de sideróforos.
    // Um halo visual sem ferro capturado não controla o fungo.
  }

  // A colonia micorrizica precisa colonizar a raiz antes de emitir hifa. O
  // limiar espelha o do Azospirillum: so depois dele a estrutura pode nascer.
  function updateMycorrhiza(colony, dt) {
    colony.stage = colony.growth < .68 ? 'colonizando o cortex' : 'micélio ativo';
    if (colony.growth < .68) return;
    const factor = colony.sourceCount * colony.vigor;
    state.player.soil += dt * .008 * factor;
    state.player.hope += dt * .012 * factor;
  }

  // O vigor deixou de morar num halo permanente: colonia bem nao mostra nada;
  // enfraquecendo solta de tempos em tempos um pulso curto de particulas
  // ambar, e vermelhas quando esta perto de dormir (ou dormente).
  function pulseLowVigor(colony) {
    if (colony.vigor > .55 && !colony.dormant) return;
    const viewCenter = (state.cameraX || 0) + W / 2;
    if (Math.abs(colony.x - viewCenter) > W) return;
    if ((colony.nextVigorPulseAt ?? 0) > state.time) return;
    const weak = colony.dormant || colony.vigor <= .24;
    colony.nextVigorPulseAt = state.time + (colony.dormant ? 3.2 : weak ? 1.6 : 2.4);
    entities.event?.('vigor', colony.x, colony.y, { color: weak ? '#ff8297' : '#ffd36f' });
  }

  function updateColony(colony, dt) {
    colony.age += dt;
    const previousGrowth = colony.growth;
    colony.growth = clamp(colony.growth + dt * .3, 0, 1);
    // Só a PASSAGEM pelo limiar de aderência, uma vez por colônia. Permanecer
    // acima dele nos quadros seguintes não repete.
    if (
      !colony.audioEstablished
      && previousGrowth < COLONY_ESTABLISHMENT_GROWTH
      && colony.growth >= COLONY_ESTABLISHMENT_GROWTH
    ) {
      const result = entities.interactionFx?.('colonyEstablished', {
        gain: 1, rate: 1, instanceId: colony.id,
      });
      // `rejected` significa que o pedido não foi aceito (faixa inexistente ou
      // arquivo com falha definitiva). Marcar aqui apagaria o evento para sempre.
      if (result?.state !== 'rejected') colony.audioEstablished = true;
    }
    // A recarga e derivada do combustivel-base vezes os multiplicadores que os
    // patogenos publicam. Antes a Ralstonia fazia `rechargeIntensity *= ...`
    // direto no campo: o valor-base era destruido e tirar a pressao nao
    // devolvia nada (e o resultado dependia da ordem de update dos sistemas).
    const fuel = cloudIntensity(colony);
    colony.rechargeIntensity = clamp(fuel * clamp(colony.vascularEfficiencyMultiplier ?? 1, 0, 1), 0, 1);
    if (fuel > .02) {
      colony.vigor = clamp(colony.vigor + dt * (.025 + fuel * .105), 0, 1);
    }

    pulseLowVigor(colony);
    if (colony.vigor <= .025) {
      colony.vigor = 0;
      colony.dormant = true;
      colony.stage = 'dormente';
      return;
    }
    if (colony.dormant && colony.vigor > .1) colony.dormant = false;
    if (colony.dormant) return;

    const profile = PROFILES[colony.type];
    colony.vigor = clamp(colony.vigor - dt * profile.drain * (1 + colony.sourceCount * .18), 0, 1);
    if (colony.type === 'rhizobium') updateRhizobium(colony, dt);
    else if (colony.type === 'azospirillum') updateAzospirillum(colony, dt);
    else if (colony.type === 'pseudomonas') updatePseudomonas(colony, dt);
    else if (colony.type === 'bacillus') colony.stage = 'biofilme';
    else if (colony.type === 'myco') updateMycorrhiza(colony, dt);
  }

  function update(dt) {
    if (state.gameState !== 'play') return;
    recruitFromClouds();
    followPlayer(dt);
    for (const colony of colonies) updateColony(colony, dt);
  }

  // Linguagem visual unica de "organismo capturado/recrutado": tracejado ligando
  // o agente a Miguelito e um anel pulsante em volta dele. Reutilizada por todos
  // os recrutados — beneficos E Trichoderma — para que o feedback seja o mesmo.
  // Desenho em src/render/systems: quem desenha so ve o que esta em `view`.
  const view = Object.freeze({ get state() { return state; }, get colonies() { return colonies; }, get followers() { return followers; }, get ecology() { return ecology; }, get pulseLowVigor() { return pulseLowVigor; }, get PROFILES() { return PROFILES; } });
  function render(ctx) {
    return renderBeneficialInoculants(ctx, view);
  }

  function summaryFromCounts(items) {
    return BENEFICIAL_TYPES
      .map(type => {
        const count = items.filter(item => item.type === type).length;
        return count ? `${PROFILES[type].short} ${count}` : null;
      })
      .filter(Boolean)
      .join(', ');
  }

  return {
    followerGroups,
    setSelection(selection) { activeSelection = selection; },
    get followerCount() { return followers().length; },
    get followerSummary() { return summaryFromCounts(followers()); },
    get colonyCount() { return colonies.length; },
    get bacillusColonyCount() { return colonies.filter(colony => colony.type === 'bacillus').length; },
    get colonySummary() { return summaryFromCounts(colonies); },
    get vigorAverage() {
      if (!colonies.length) return 0;
      return colonies.reduce((sum, colony) => sum + colony.vigor, 0) / colonies.length;
    },
    get colonies() { return colonies; },
    createAuthoredColony,
    clear,
    reset,
    prepare,
    update,
    render,
    view,
  };
}
