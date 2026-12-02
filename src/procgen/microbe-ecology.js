import { organismVerticalBounds } from './world-bounds.js';
import { MICROBE_MOTION_PROFILES, myceliumPoint } from './microbe-shared.js';
import { H, W } from '../core/constants.js';
import { renderMicrobeEcology } from '../render/systems/microbe-ecology-canvas.js';

const TAU = Math.PI * 2;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;


function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nearestPointOnRect(x, y, rect) {
  return {
    x: clamp(x, rect.x, rect.x + rect.w),
    y: clamp(y, rect.y, rect.y + rect.h),
  };
}

// Propagulo micorrizico: fragmento de hifa com septo e ponta viva, nao esporo
// nem bacteria. Mantem a leitura filamentosa da micorriza tambem quando ela
// ainda esta solta no solo, esperando ser capturada.
// Micelio extrarradicular: a trama de hifas que explora o solo e sobre a qual
// os esporos se formam. E o organismo estabelecido; o esporo flutuando acima e
// so o propagulo. Deterministico pela posicao da zona, para nao tremer.
// O micelio e o organismo fixo: escolhe um ponto de raiz uma unica vez e fica
// nele. Antes eu recalculava a cada quadro a partir da zona, e como a zona
// acompanha os esporos o micelio deslizava pela raiz e ate pulava de bloco.
function ensureMyceliumAnchor(state, zone) {
  if (zone.myceliumAnchor?.root && (state.level.platforms || []).includes(zone.myceliumAnchor.root)) {
    return zone.myceliumAnchor;
  }
  const root = rootUnderZone(state, zone);
  if (!root) return null;
  zone.myceliumAnchor = {
    root,
    // Guarda a posicao relativa a raiz: se a raiz se mover, o micelio vai junto,
    // que e o correto — ele esta colonizando aquela raiz.
    offset: clamp(zone.x - root.x, 16, Math.max(16, root.w - 16)),
  };
  return zone.myceliumAnchor;
}

function rootUnderZone(state, zone) {
  let best = null;
  let bestDistance = 240;
  for (const platform of state.level.platforms || []) {
    if (platform.type !== 'root' || platform.mycorrhizaStructure) continue;
    if (zone.x < platform.x - 60 || zone.x > platform.x + platform.w + 60) continue;
    const distance = Math.abs(platform.y - zone.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = platform;
    }
  }
  return best;
}

export function createMicrobeEcology({ state, entities }) {
  const ecology = {
    active: false,
    agents: [],
    encounters: [],
  };
  let trailTick = 0;

  function clear() {
    ecology.active = false;
    ecology.agents.length = 0;
    ecology.encounters.length = 0;
  }

  function spawnZone(zone) {
    const maxAgents = 156;
    const profile = MICROBE_MOTION_PROFILES[zone.id];
    if (!profile || ecology.agents.length >= maxAgents) return;
    // O fungo oportunista representa um foco radicular, não um enxame móvel.
    // A rede hifal dedicada cuida das ramificações e dos esporos desse foco.
    const requestedCount = zone.id === 'oportunista' ? 1 : profile.count;
    const count = Math.min(requestedCount, maxAgents - ecology.agents.length);
    const rnd = seededRandom(hashSeed(`${zone.id}:${Math.round(zone.x)}:${Math.round(zone.y)}:${zone.index}`));
    // Ver `organismVerticalBounds`: o teto vem da geometria, não da tela.
    const vertical = organismVerticalBounds(state.level, { topMargin: 95, bottomMargin: 100 });
    // Para a micorriza a casa espacial e a raiz colonizada (via myceliumAnchor),
    // nao a coordenada da zona: o propagulo ja nasce perto do micelio, em vez de
    // nascer longe e migrar lentamente ate a hifa. Sem raiz valida, mantem o
    // comportamento padrao em torno de zone.y.
    let spawnX = zone.x;
    let homeY = clamp(zone.y - 32, vertical.minY, vertical.maxY);
    if (zone.id === 'myco') {
      const anchor = ensureMyceliumAnchor(state, zone);
      if (anchor) {
        const point = myceliumPoint(anchor);
        spawnX = point.x;
        homeY = point.y - 34;
      }
    }

    for (let i = 0; i < count; i++) {
      const angle = rnd() * TAU;
      const radius = profile.radius * (.18 + rnd() * .62);
      const direction = rnd() * TAU;
      ecology.agents.push({
        id: `${zone.index}:${i}`,
        type: zone.id,
        zoneIndex: zone.index,
        homeX: spawnX,
        homeY,
        radius: zone.r || profile.radius,
        x: spawnX + Math.cos(angle) * radius,
        y: clamp(homeY + Math.sin(angle) * radius * .62, Math.min(70, vertical.minY), H - 70),
        vx: Math.cos(direction) * profile.speed * (.45 + rnd() * .35),
        vy: Math.sin(direction) * profile.speed * (.35 + rnd() * .25),
        targetVX: 0,
        targetVY: 0,
        angle: direction,
        phase: rnd() * TAU,
        size: .78 + rnd() * .48,
        tumble: .3 + rnd() * 1.2,
        trail: [],
      });
    }
    ecology.active = ecology.agents.length > 0;
  }

  function addEncounter(encounter) {
    const zone = { ...encounter, index: ecology.encounters.length };
    ecology.encounters.push(zone);
    spawnZone(zone);
    return zone;
  }

  function reset(encounters) {
    clear();
    for (const encounter of encounters) addEncounter(encounter);
    ecology.active = ecology.agents.length > 0;
  }

  function obstacleForce(agent) {
    let fx = 0;
    let fy = 0;
    const margin = 58;
    const level = state.level;

    for (const rect of level.platforms) {
      if (agent.x < rect.x - margin || agent.x > rect.x + rect.w + margin || agent.y < rect.y - margin || agent.y > rect.y + rect.h + margin) continue;
      const point = nearestPointOnRect(agent.x, agent.y, rect);
      let dx = agent.x - point.x;
      let dy = agent.y - point.y;
      let d = Math.hypot(dx, dy);
      const inside = agent.x >= rect.x && agent.x <= rect.x + rect.w && agent.y >= rect.y && agent.y <= rect.y + rect.h;
      if (inside) {
        dx = 0;
        dy = -1;
        d = 1;
      }
      if (d < margin) {
        const f = (margin - d) / margin;
        fx += dx / Math.max(1, d) * f * 180;
        fy += dy / Math.max(1, d) * f * 180;
      }
    }

    for (const hazard of level.hazards) {
      if (agent.x < hazard.x - 70 || agent.x > hazard.x + hazard.w + 70 || agent.y < hazard.y - 85) continue;
      const point = nearestPointOnRect(agent.x, agent.y, hazard);
      const dx = agent.x - point.x;
      const dy = agent.y - point.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      if (d < 85) {
        const f = (85 - d) / 85;
        fx += dx / d * f * 210;
        fy += dy / d * f * 240 - f * 90;
      }
    }
    return { x: fx, y: fy };
  }

  function update(dt) {
    if (!ecology.active || state.gameState !== 'play') return;
    trailTick -= dt;
    const addTrail = trailTick <= 0;
    if (addTrail) trailTick = .065;

    const playerX = state.player.x + state.player.w / 2;
    const playerY = state.player.y + state.player.h / 2;
    const cameraCenter = state.cameraX + W / 2;

    for (const zone of ecology.encounters) {
      if (!state.discoveredMicrobes.has(zone.id) && Math.hypot(zone.x - playerX, zone.y - playerY) < (zone.r || 135)) {
        entities.discoverMicrobe(zone.id, true);
      }
      // O organismo carrega o desbloqueio da propria mecanica.
      //
      // Antes isso vinha de um item de coleta separado — o ally — com arte
      // propria e raio de 54px, resto da versao anterior da micorriza. Ele
      // desenhava a morfologia velha por cima do organismo novo e era o UNICO
      // gatilho da habilidade: sem encostar nele, mycorrhizaStructures nunca
      // ligava e NENHUMA ponte se formava, com inoculo ou sem.
      //
      // Quem ensina a micorriza tem que ser a micorriza. O desbloqueio agora
      // mora no encontro, e a area e a que o jogador enxerga como o organismo.
      if (zone.unlockFeature && !zone.unlockApplied) {
        if (Math.hypot(zone.x - playerX, zone.y - playerY) < (zone.r || 135)) {
          zone.unlockApplied = true;
          entities.unlockCampaignFeature?.(zone.unlockFeature, zone);
        }
      }
    }

    for (const agent of ecology.agents) {
      const profile = MICROBE_MOTION_PROFILES[agent.type];
      if (!profile) continue;
      if (agent.rootedFungus) {
        agent.x = agent.rootAnchorX;
        agent.y = agent.rootAnchorY;
        agent.homeX = agent.rootAnchorX;
        agent.homeY = agent.rootAnchorY;
        agent.vx = 0;
        agent.vy = 0;
        agent.targetVX = 0;
        agent.targetVY = 0;
        continue;
      }
      // Esporo de micorriza pertence ao micelio, nao o contrario: a casa dele e
      // o ponto de raiz onde o micelio esta, e ele so flutua em volta disso.
      // Antes o micelio e que seguia os esporos e deslizava pela raiz.
      const myceliumZone = agent.type === 'myco' && !agent.beneficialRecruitedUntil
        ? ecology.encounters[agent.zoneIndex]
        : null;
      if (myceliumZone) {
        const anchor = ensureMyceliumAnchor(state, myceliumZone);
        if (anchor) {
          const point = myceliumPoint(anchor);
          agent.homeX = point.x;
          agent.homeY = point.y - 34;
        }
      }

      const distanceFromCamera = Math.abs(agent.x - cameraCenter);
      if (distanceFromCamera > W * 1.35) continue;

      let fx = 0;
      let fy = 0;
      let centerX = 0;
      let centerY = 0;
      let alignX = 0;
      let alignY = 0;
      let neighbours = 0;

      for (const other of ecology.agents) {
        if (other === agent || other.zoneIndex !== agent.zoneIndex) continue;
        const dx = other.x - agent.x;
        const dy = other.y - agent.y;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < 52) {
          const strength = (52 - d) / 52;
          fx -= dx / d * strength * profile.speed * profile.separation;
          fy -= dy / d * strength * profile.speed * profile.separation;
        }
        if (d > 0 && d < 155) {
          centerX += other.x;
          centerY += other.y;
          alignX += other.vx;
          alignY += other.vy;
          neighbours++;
        }
      }

      if (neighbours) {
        centerX /= neighbours;
        centerY /= neighbours;
        alignX /= neighbours;
        alignY /= neighbours;
        fx += (centerX - agent.x) * profile.cohesion;
        fy += (centerY - agent.y) * profile.cohesion;
        fx += (alignX - agent.vx) * profile.alignment;
        fy += (alignY - agent.vy) * profile.alignment;
      }

      const zone = ecology.encounters[agent.zoneIndex];
      const orbitX = Math.cos(state.time * .23 + agent.phase) * profile.radius * .22;
      const orbitY = Math.sin(state.time * .19 + agent.phase * 1.3) * profile.radius * .16;
      const targetX = agent.homeX + orbitX;
      const targetY = agent.homeY + orbitY;
      const homeDX = targetX - agent.x;
      const homeDY = targetY - agent.y;
      const homeDistance = Math.max(1, Math.hypot(homeDX, homeDY));
      const homeStrength = clamp((homeDistance - profile.radius * .28) / profile.radius, .12, 1);
      fx += homeDX / homeDistance * profile.speed * profile.homePull * homeStrength;
      fy += homeDY / homeDistance * profile.speed * profile.homePull * homeStrength;

      const pdx = playerX - agent.x;
      const pdy = playerY - agent.y;
      const playerDistance = Math.max(1, Math.hypot(pdx, pdy));
      if (playerDistance < 330) {
        const attraction = (1 - playerDistance / 330) * profile.playerPull;
        fx += pdx / playerDistance * profile.speed * attraction;
        fy += pdy / playerDistance * profile.speed * attraction;
      }

      agent.tumble -= dt;
      if (agent.tumble <= 0) {
        agent.tumble = .35 + Math.random() * 1.25;
        agent.phase += (Math.random() - .5) * 1.8;
      }

      fx += Math.cos(state.time * 1.7 + agent.phase) * profile.speed * profile.wander * .34;
      fy += Math.sin(state.time * 1.31 + agent.phase * 1.7) * profile.speed * profile.wander * .25;

      if (profile.kind === 'spore' || profile.kind === 'conidium') {
        fy += Math.sin(state.time * .82 + agent.phase) * 18 - 4;
        fx += Math.cos(state.time * .57 + agent.phase * 1.9) * 11;
      }

      const avoid = obstacleForce(agent);
      fx += avoid.x;
      fy += avoid.y;

      // Forca de contencao vertical. O teto sai da geometria; o piso continua
      // fixo porque embaixo estao os hazards.
      const frameBounds = organismVerticalBounds(state.level, { topMargin: 70, bottomMargin: 72 });
      if (agent.y < frameBounds.minY) fy += (frameBounds.minY - agent.y) * 4;
      if (agent.y > frameBounds.maxY) fy -= (agent.y - frameBounds.maxY) * 5;

      agent.targetVX = fx;
      agent.targetVY = fy;
      const targetSpeed = Math.hypot(agent.targetVX, agent.targetVY);
      if (targetSpeed > profile.speed) {
        agent.targetVX = agent.targetVX / targetSpeed * profile.speed;
        agent.targetVY = agent.targetVY / targetSpeed * profile.speed;
      }

      const response = 1 - Math.pow(.002, dt);
      agent.vx = lerp(agent.vx, agent.targetVX, response);
      agent.vy = lerp(agent.vy, agent.targetVY, response);
      const speed = Math.hypot(agent.vx, agent.vy);
      if (speed < profile.speed * .28) {
        agent.vx += Math.cos(agent.phase) * profile.speed * .16 * dt;
        agent.vy += Math.sin(agent.phase) * profile.speed * .16 * dt;
      }

      agent.x += agent.vx * dt;
      agent.y += agent.vy * dt;
      agent.angle = Math.atan2(agent.vy, agent.vx);

      const worldMax = state.level.endX || 5200;
      agent.x = clamp(agent.x, 28, worldMax - 28);
      // ESTE era o clamp que segurava tudo. Consertar so a posicao de
      // NASCIMENTO nao adiantou nada: o agente subia num quadro e este limite
      // o puxava de volta no seguinte.
      const hardBounds = organismVerticalBounds(state.level, { topMargin: 45, bottomMargin: 45 });
      agent.y = clamp(agent.y, hardBounds.minY, hardBounds.maxY);

      if (addTrail && profile.trail && distanceFromCamera < W) {
        agent.trail.push({ x: agent.x, y: agent.y, life: 1 });
        if (agent.trail.length > 18) agent.trail.shift();
      }
      for (const point of agent.trail) point.life -= dt * 2.1;
      while (agent.trail.length && agent.trail[0].life <= 0) agent.trail.shift();

      // A micorriza estabelecida tem a casa espacial no myceliumAnchor/raiz (ver
      // o bloco `myceliumZone` acima). Este ajuste generico usa zone.y e NAO pode
      // sobrescrever o homeY da micorriza — puxaria o esporo de volta para longe
      // do micelio.
      if (zone && state.discoveredMicrobes.has(zone.id) && agent.type !== 'myco') {
        const homeBounds = organismVerticalBounds(state.level, { topMargin: 90, bottomMargin: 90 });
        agent.homeY = lerp(agent.homeY, clamp(zone.y - 18, homeBounds.minY, homeBounds.maxY), dt * .08);
      }
    }
  }

  // Desenho em src/render/systems: quem desenha so ve o que esta em `view`.
  const view = Object.freeze({ get state() { return state; }, get ecology() { return ecology; }, get ensureMyceliumAnchor() { return ensureMyceliumAnchor; } });
  function render(ctx) {
    return renderMicrobeEcology(ctx, view);
  }

  return {
    get active() { return ecology.active; },
    get agents() { return ecology.agents; },
    get encounters() { return ecology.encounters; },
    clear,
    addEncounter,
    reset,
    update,
    render,
    view,
  };
}
