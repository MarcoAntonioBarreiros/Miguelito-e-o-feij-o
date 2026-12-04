// Geometria PURA da escada radicular de runtime (Azospirillum), compartilhada
// pelo runtime (azospirillum-root-growth.js) e pela prova de assinatura da
// fase 3 (signature-challenge.js), que valida com a fisica a MESMA geometria
// que o jogo vai criar. Sem estado, sem importacoes do jogo.

export const RUNTIME_TARGET_STEP_SPACING = 58;
export const RUNTIME_MIN_STEPS = 1;
export const RUNTIME_MAX_STEPS = 6;
export const BRANCH_WIDTH = 90;
export const ROOT_SWAY_MAX = 74;
// Degrau nunca encosta na parede do bloco-destino: o jogador precisa de chao
// livre antes do bloco para saltar por cima da borda dele.
export const DESTINATION_WALL_CLEARANCE = 8;
// Torre do diretor: degraus bem afastados da parede do bloco, para a corrida
// do salto duplo que sai do ultimo degrau (tower-room valida com a fisica).
export const TOWER_WALL_CLEARANCE = 130;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;

export function topPoint(platform, x) {
  return {
    x: clamp(x, platform.x + 18, platform.x + platform.w - 18),
    y: platform.y - 6,
  };
}

export function runtimeStepCount(reach) {
  const raw = Math.round(reach / RUNTIME_TARGET_STEP_SPACING) - 1;
  return clamp(raw, RUNTIME_MIN_STEPS, RUNTIME_MAX_STEPS);
}

// Pontos (pe, topo da capacidade) e degraus de uma escada que sai do ponto de
// inoculacao (`originX`, a posicao da colonia; sem ele, o centro do
// hospedeiro) e sobe ate `end` (topo do destino, ou um ponto reto acima).
// Com `destination`, os degraus que invadiriam a parede do bloco sao
// empurrados para a esquerda (DESTINATION_WALL_CLEARANCE).
// `capacity` (torre do diretor): a escada para ABAIXO do topo do bloco, a essa
// altura acima do hospedeiro, inclinada para o bloco sem encostar na parede —
// do ultimo degrau ao bloco e salto duplo, nao escada. `wallClearance` afasta
// os degraus da parede (a torre precisa de corrida antes do salto duplo).
export function layoutRuntimeLadder(host, destination, reach, originX = null, { capacity = null, wallClearance = DESTINATION_WALL_CLEARANCE } = {}) {
  const start = topPoint(host, Number.isFinite(originX) ? originX : host.x + host.w / 2);
  const maxCenterX = destination
    ? destination.x - wallClearance - BRANCH_WIDTH / 2
    : Infinity;
  const towerCapacity = destination && Number.isFinite(capacity) && capacity < start.y - (destination.y - 6)
    ? capacity
    : null;
  const end = destination
    ? (towerCapacity
      ? { x: Math.min(topPoint(destination, start.x).x, maxCenterX), y: start.y - towerCapacity }
      : topPoint(destination, start.x))
    : { x: start.x, y: host.y - reach };
  const stepCount = runtimeStepCount(start.y - end.y);
  const swayDirection = Math.sign(end.x - start.x || 1);
  const sway = swayDirection * Math.min(ROOT_SWAY_MAX, 18 + Math.abs(end.x - start.x) * .2);
  const steps = Array.from({ length: stepCount }, (_, index) => {
    const t = (index + 1) / (stepCount + 1);
    const centerX = Math.min(lerp(start.x, end.x, t) + Math.sin(t * Math.PI) * sway, maxCenterX);
    const y = lerp(start.y, end.y, t);
    return { index, centerX, y, rise: start.y - y };
  });
  return { start, end, steps, capacityReach: start.y - end.y };
}

// Retangulo de colisao de um degrau maduro (o mesmo que o runtime registra).
export function stepRect(step) {
  return {
    x: step.centerX - BRANCH_WIDTH / 2,
    y: step.y,
    w: BRANCH_WIDTH,
    h: 12,
    type: 'root',
    oneWay: true,
  };
}
