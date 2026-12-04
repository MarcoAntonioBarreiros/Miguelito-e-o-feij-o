// Sala TORRE do diretor (fase 10+): subida que exige a raiz lateral do
// Azospirillum NO ALCANCE MAXIMO (N cheio) E salto duplo do ultimo degrau.
//
// Decisao (Marco, 4/dez/2026): sempre 1 por fase. A fase 3 ensina o salto
// duplo mas nao o cobra na prova; e aqui, no endgame, que ele e cobrado — e
// junto com a sinergia Rhizobium + Azospirillum que leva a escada ao topo.
//
// Geometria: o bloco fica `rise` acima do hospedeiro (TOWER_RISE_RANGE, acima
// do alcance maximo da escada, 340 px); a escada viva para em `capacity`
// (<= 340) e do ultimo degrau um salto duplo pousa no bloco. Quem decide a
// capacidade e a FISICA (validateChunk, a mesma da prova da fase 3):
//   - salto duplo do ultimo degrau pousa no bloco em tres timings;
//   - salto simples do ultimo degrau NAO pousa (senao o duplo nao e exigido);
// validado nos dois extremos do hospedeiro (a escada nasce em colony.x).
import { validateChunk } from './agents.js';
import { layoutRuntimeLadder, stepRect, TOWER_WALL_CLEARANCE } from './azospirillum-ladder-geometry.js';

export const TOWER_RISE_RANGE = Object.freeze([380, 460]);
// Alcance maximo da raiz lateral viva (azospirillum-root-growth RUNTIME_MAX_REACH).
export const TOWER_LADDER_MAX_CAPACITY = 340;
export const TOWER_LADDER_MIN_CAPACITY = 200;
const CAPACITY_STEP = 8;

const SINGLE_JUMP = Object.freeze({ id: 'running-jump', requires: [] });
const DOUBLE_JUMP = Object.freeze({ id: 'running-double-jump-late', requires: ['doubleJump'] });
const AGENTS = Object.freeze(['normal', 'conservative', 'error-late']);

function topStep(host, destination, capacity, originX) {
  const layout = layoutRuntimeLadder(host, destination, host.y - destination.y, originX, {
    capacity, wallClearance: TOWER_WALL_CLEARANCE,
  });
  if (!layout.steps.length) return null;
  return stepRect(layout.steps[layout.steps.length - 1]);
}

// A escada com esta capacidade funciona como torre a partir de `originX`?
export function towerLadderWorksFrom(host, destination, capacity, originX) {
  const top = topStep(host, destination, capacity, originX);
  if (!top) return false;
  if (!AGENTS.every(agent => validateChunk(top, destination, DOUBLE_JUMP, agent))) return false;
  // exige o duplo: o simples nao pode bastar
  if (validateChunk(top, destination, SINGLE_JUMP, 'normal')) return false;
  return true;
}

export function towerLadderWorks(host, destination, capacity) {
  return [host.x + 18, host.x + host.w - 18]
    .every(originX => towerLadderWorksFrom(host, destination, capacity, originX));
}

/**
 * Maior capacidade da escada (de TOWER_LADDER_MAX_CAPACITY para baixo) com que
 * a torre funciona para este par hospedeiro/bloco; null se nenhuma serve.
 * Maior = mais perto do alcance maximo = N cheio, que e a intencao da sala.
 */
export function solveTowerLadderCapacity(host, destination) {
  for (let capacity = TOWER_LADDER_MAX_CAPACITY; capacity >= TOWER_LADDER_MIN_CAPACITY; capacity -= CAPACITY_STEP) {
    if (towerLadderWorks(host, destination, capacity)) return capacity;
  }
  return null;
}
