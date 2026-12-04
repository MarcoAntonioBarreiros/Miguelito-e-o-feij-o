// Abastecimento dos portões do diretor (fase 10+): o organismo que abre cada
// portão existe no caminho, a uma distância que o jogador consegue voltar.
//
// Decisão (Marco, 4/dez/2026): RESERVA + DICA, SEM FALLBACK.
//   - Reserva: ao abastecer a fase, cada portão que exige inoculação ganha uma
//     nuvem do seu organismo 2–4 chunks antes do hospedeiro, fora do saco
//     embaralhado (que continua preenchendo o resto, sem perder variedade) —
//     só quando o saco não deixou nenhuma a esse alcance.
//   - Dica: ao chegar ao portão fechado sem o organismo (nem seguindo, nem
//     colônia na raiz), o toast nomeia o que falta e para que lado fica a
//     nuvem mais próxima ("Azospirillum, 2 telas atrás").
//   - Sem nuvem de socorro no portão: quem passou pela nuvem sem recrutar
//     volta e recruta. Não é softlock (a nuvem está no caminho); é o desafio.
//
// Túneis e paredes de fosfato ficam fora: o gerador já planta uma colônia
// autoral de Bacillus até 3 blocos antes de cada um (low-tunnels / app.js).
import { createRandom } from './random.js';
import { getPrimaryTraversalPlatforms } from './traversal-route.js';
import { narrate } from './narrator.js';
import { W } from '../core/constants.js';

// Portão → organismo que o abre (id de encontro / tipo de colônia).
export const ROUTE_GATE_ORGANISM = Object.freeze({
  azospirillumAscent: 'azospirillum',
  nitrogenRootGate: 'rhizobium',
  mycorrhizaBridge: 'myco',
});

// Folga entre a nuvem reservada e o hospedeiro: ver o organismo, recrutá-lo e
// ainda colher um exsudato antes de topar com o portão.
export const SUPPLY_LEAD_MIN_CHUNKS = 2;
export const SUPPLY_LEAD_MAX_CHUNKS = 4;

const ORGANISM_LABEL = Object.freeze({
  azospirillum: 'Azospirillum',
  rhizobium: 'Rhizobium',
  myco: 'Micorriza',
});

// Curtas: o toast fica em <= 60 caracteres com o organismo e o "onde".
const GATE_LABEL = Object.freeze({
  azospirillumAscent: 'Subida exige raiz lateral',
  nitrogenRootGate: 'Raiz pede nódulo',
  mycorrhizaBridge: 'Vão pede ponte',
});

function routePlatforms(level) {
  return getPrimaryTraversalPlatforms(level).filter(platform => !platform.encounterInstanceId);
}

function encounterType(encounter) {
  return encounter?.id || encounter?.type || null;
}

// Portões da rota que exigem inoculação, com o chunk do hospedeiro.
export function suppliedRouteGates(level) {
  return (level?.routeGates || []).filter(gate => (
    ROUTE_GATE_ORGANISM[gate.kind]
    && gate.host
    && Number.isInteger(gate.host.logicIndex ?? gate.hostLogicIndex)
    && !gate.skipped
  ));
}

function hostChunk(gate) {
  return gate.host.logicIndex ?? gate.hostLogicIndex;
}

// Distância, em chunks, da nuvem do organismo mais próxima ANTES do
// hospedeiro (null = nenhuma).
export function nearestSupplyDistance(encounters, gate) {
  const organism = ROUTE_GATE_ORGANISM[gate.kind];
  const chunk = hostChunk(gate);
  const hostEnd = gate.host.x + gate.host.w;
  let best = null;
  for (const encounter of encounters || []) {
    if (encounterType(encounter) !== organism) continue;
    if (!Number.isInteger(encounter.logicIndex) || encounter.logicIndex > chunk) continue;
    if (Number.isFinite(encounter.x) && encounter.x > hostEnd) continue;
    const distance = chunk - encounter.logicIndex;
    if (best === null || distance < best) best = distance;
  }
  return best;
}

/**
 * Garante uma nuvem do organismo de cada portão a até SUPPLY_LEAD_MAX_CHUNKS
 * antes do hospedeiro. Devolve a lista de encontros (estendida onde faltava).
 *
 * Nunca move portão nem plataforma: só a ORDEM em que a fase apresenta o
 * organismo muda. Determinístico pela semente; não consome o RNG de ninguém.
 */
export function ensureOrganismsBeforeRouteGates({
  level,
  encounters = [],
  seedValue = '',
  phase = 10,
} = {}) {
  const gates = suppliedRouteGates(level);
  if (!gates.length) return encounters;
  const route = routePlatforms(level);
  const random = createRandom(`${seedValue}:route-gate-supply:p${phase}`);
  const result = [...encounters];

  for (const gate of [...gates].sort((a, b) => hostChunk(a) - hostChunk(b))) {
    const nearest = nearestSupplyDistance(result, gate);
    if (nearest !== null && nearest <= SUPPLY_LEAD_MAX_CHUNKS) continue;
    const chunk = hostChunk(gate);
    const organism = ROUTE_GATE_ORGANISM[gate.kind];
    const occupied = new Set(result.map(encounter => encounter.logicIndex));
    const usable = platform => (
      Number.isInteger(platform.logicIndex)
      && platform.logicIndex >= 1
      && platform.w >= 120
      && !platform.final
      && !platform.ascentGate
      && !platform.bridgeGate
      && platform.nitrogenGate !== 'target'
      && !platform.tunnelRoomRole
      && platform !== gate.host
    );
    const inWindow = (platform, min, max) => (
      platform.logicIndex <= chunk - min && platform.logicIndex >= chunk - max
    );
    // 1) janela ideal, plataforma sem nuvem; 2) janela ideal, qualquer;
    // 3) janela alargada (até o chunk anterior), sem nuvem; 4) alargada, qualquer.
    const tiers = [
      route.filter(p => usable(p) && inWindow(p, SUPPLY_LEAD_MIN_CHUNKS, SUPPLY_LEAD_MAX_CHUNKS) && !occupied.has(p.logicIndex)),
      route.filter(p => usable(p) && inWindow(p, SUPPLY_LEAD_MIN_CHUNKS, SUPPLY_LEAD_MAX_CHUNKS)),
      route.filter(p => usable(p) && inWindow(p, 1, SUPPLY_LEAD_MAX_CHUNKS + 2) && !occupied.has(p.logicIndex)),
      route.filter(p => usable(p) && inWindow(p, 1, SUPPLY_LEAD_MAX_CHUNKS + 2)),
    ];
    const candidates = tiers.find(tier => tier.length) || [];
    if (!candidates.length) continue;
    // O mais tarde possível dentro da janela: perto do portão, sem passar dele.
    const host = candidates[candidates.length - 1];
    result.push({
      id: organism,
      x: host.x + host.w * (.3 + random() * .4),
      y: host.y - 46 - random() * 26,
      r: 155,
      territory: 620,
      collect: false,
      logicIndex: host.logicIndex,
      source: 'route-gate-supply',
      gateId: gate.id,
      requiresSeenCardId: null,
    });
  }
  return result;
}

// ---- estado de abertura de um portão (lido do nível, sem efeitos) ----------

export function routeGateOpen(level, gate) {
  if (!level || !gate) return true;
  if (gate.kind === 'azospirillumAscent') {
    const ladder = (level.azospirillumRootLadders || [])
      .find(entry => entry.ascentGateId === gate.id || entry.host === gate.host) || null;
    if (!ladder) return true; // sem escada o portão foi desfeito (integridade)
    return ladder.runtime ? Boolean(ladder.reachedDestination) : Boolean(ladder.developed);
  }
  if (gate.kind === 'mycorrhizaBridge') {
    return (level.mycorrhizaStructures || []).some(structure => (
      (structure.source === gate.host || structure.sourcePlatform === gate.host) && structure.mature
    ));
  }
  if (gate.kind === 'nitrogenRootGate') {
    const root = (level.nitrogenRoots || [])
      .find(entry => entry.hostPlatform === gate.host || entry.targetPlatform === gate.destination);
    if (!root) return true;
    return Boolean(root.developed);
  }
  return true;
}

export function colonyOfOrganismOnHost(inoculants, organism, host) {
  return (inoculants?.colonies || []).some(colony => (
    colony.type === organism && colony.platform === host && !colony.dormant
  ));
}

export function followerOfOrganism(inoculants, organism) {
  const groups = inoculants?.followerGroups?.();
  if (groups) return (groups.get?.(organism) || []).length > 0;
  return false;
}

// Portão fechado mais próximo à frente do jogador cujo organismo ainda não
// está nem seguindo nem na raiz hospedeira. `withinScreens` limita a busca a
// portões já perto (a dica fala do que está na cara do jogador).
export function pendingRouteGate(level, { playerX = 0, inoculants = null, withinScreens = Infinity } = {}) {
  const gates = suppliedRouteGates(level)
    .filter(gate => gate.host.x + gate.host.w >= playerX - 40)
    .filter(gate => gate.host.x - playerX <= withinScreens * W)
    .sort((a, b) => a.host.x - b.host.x);
  for (const gate of gates) {
    if (routeGateOpen(level, gate)) continue;
    const organism = ROUTE_GATE_ORGANISM[gate.kind];
    if (colonyOfOrganismOnHost(inoculants, organism, gate.host)) continue;
    return { gate, organism, host: gate.host };
  }
  return null;
}

// ---- dica em runtime -------------------------------------------------------

const HINT_WITHIN_SCREENS = 1.1;
const HINT_REPEAT_SECONDS = 14;

export function createRouteGateHints({ state, inoculants } = {}) {
  const lastHintAt = new Map();

  function whereIs(organism) {
    const playerX = state.player.x + state.player.w / 2;
    const agents = (state.microbeEcology?.agents || []).filter(agent => (
      agent.type === organism && !((agent.beneficialRecruitedUntil || 0) > state.time)
    ));
    if (!agents.length) return null;
    const nearest = agents.reduce((best, agent) => (
      !best || Math.abs(agent.x - playerX) < Math.abs(best.x - playerX) ? agent : best
    ), null);
    const dx = nearest.x - playerX;
    const screens = Math.round(Math.abs(dx) / W);
    if (screens === 0) return 'aqui perto';
    return `${screens} tela${screens > 1 ? 's' : ''} ${dx < 0 ? 'atrás' : 'à frente'}`;
  }

  function update() {
    if (state.gameState !== 'play' || !state.level || !state.player) return;
    const pending = pendingRouteGate(state.level, {
      playerX: state.player.x,
      inoculants,
      withinScreens: HINT_WITHIN_SCREENS,
    });
    if (!pending) return;
    const { gate, organism } = pending;
    if (followerOfOrganism(inoculants, organism)) return;
    const last = lastHintAt.get(gate.id);
    if (Number.isFinite(last) && state.time - last < HINT_REPEAT_SECONDS) return;
    const where = whereIs(organism);
    const message = `${GATE_LABEL[gate.kind]}. ${ORGANISM_LABEL[organism]}${where ? `: ${where}` : ''}`;
    if (narrate(state, 'gate.missing-organism', { message })) lastHintAt.set(gate.id, state.time);
  }

  return { update, pendingRouteGate: () => pendingRouteGate(state.level, { playerX: state.player?.x ?? 0, inoculants }) };
}
