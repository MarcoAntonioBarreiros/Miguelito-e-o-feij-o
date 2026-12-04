import assert from 'node:assert/strict';
import test from 'node:test';

import { generateLevel } from '../src/procgen/generator.js';
import {
  createCampaign, prepareCampaignGeneration, campaignPhaseSeed, decorateCampaignLevel,
} from '../src/procgen/campaign-progression.js';
import { getPersistentUnlocksBeforePhase } from '../src/procgen/campaign-manifest.js';
import { validateChunk } from '../src/procgen/agents.js';
import { layoutRuntimeLadder, stepRect, TOWER_WALL_CLEARANCE } from '../src/procgen/azospirillum-ladder-geometry.js';
import {
  TOWER_RISE_RANGE, TOWER_LADDER_MAX_CAPACITY, solveTowerLadderCapacity, towerLadderWorks,
} from '../src/procgen/tower-room.js';
import { createPhaseRecipe } from '../src/procgen/phase-director.js';
import {
  createAzospirillumRootGrowth, generateAzospirillumRootLadders,
} from '../src/procgen/azospirillum-root-growth.js';
import { auditAzospirillumGates, TOP_STEP_TO_DESTINATION } from '../src/procgen/azospirillum-gate-integrity.js';
import { ensurePhaseObjectiveProgress } from '../src/procgen/campaign-objective-progress.js';

// Sala torre do diretor: escada viva no alcance maximo (N cheio) + salto duplo.

const DIRECTOR = {
  gateKinds: ['azospirillumAscent', 'mycorrhizaBridge', 'phosphateWall', 'nitrogenRootGate'],
  abilities: { dash: true, phosphateSolubilization: true },
};
const DOUBLE = { id: 'running-double-jump-late', requires: ['doubleJump'] };
const SINGLE = { id: 'running-jump', requires: [] };

function pair(rise, gap = 60) {
  const host = { x: 400, y: 500, w: 220, h: 60, type: 'root' };
  const destination = { x: host.x + host.w + gap, y: host.y - rise, w: 190, h: 54, type: 'root' };
  return { host, destination };
}

test('fisica: na faixa da torre a escada (~340 px) exige salto duplo e ele basta nos tres timings', () => {
  for (const rise of [TOWER_RISE_RANGE[0], 430, TOWER_RISE_RANGE[1]]) {
    for (const gap of [44, 78]) {
      const { host, destination } = pair(rise, gap);
      const capacity = solveTowerLadderCapacity(host, destination);
      assert.ok(capacity !== null && capacity <= TOWER_LADDER_MAX_CAPACITY && capacity >= 320, `rise ${rise} gap ${gap}: capacidade ${capacity}`);
      if (rise >= 400) assert.equal(capacity, TOWER_LADDER_MAX_CAPACITY, `rise ${rise}: a torre alta usa o alcance maximo`);
      for (const originX of [host.x + 18, host.x + host.w - 18]) {
        const layout = layoutRuntimeLadder(host, destination, rise, originX, { capacity, wallClearance: TOWER_WALL_CLEARANCE });
        const top = stepRect(layout.steps[layout.steps.length - 1]);
        assert.ok(top.x + top.w <= destination.x - TOWER_WALL_CLEARANCE + 1, 'ultimo degrau afastado da parede');
        for (const agent of ['normal', 'conservative', 'error-late']) {
          assert.ok(validateChunk(top, destination, DOUBLE, agent), `rise ${rise}: salto duplo falha (${agent})`);
        }
        assert.equal(validateChunk(top, destination, SINGLE, 'normal'), false, `rise ${rise}: salto simples bastaria`);
      }
    }
  }
});

test('fisica: um degrau baixo demais (salto simples basta) nao e torre', () => {
  const { host, destination } = pair(300);
  assert.equal(towerLadderWorks(host, destination, 300), false);
});

test('diretor: toda receita tem exatamente uma torre, convertida de uma subida sem mexer no resto', () => {
  const logic = Array.from({ length: 40 }, () => ({ requires: [] }));
  for (let s = 1; s <= 24; s++) {
    const recipe = createPhaseRecipe({ seedValue: `receita-${s}`, phase: 10, logic, gateKinds: DIRECTOR.gateKinds, abilities: DIRECTOR.abilities, lastChunk: 34 });
    const towers = recipe.rooms.filter(r => r.kind === 'tower');
    assert.equal(towers.length, 1, `seed ${s}: ${towers.length} torres`);
    assert.equal(towers[0].swappedFrom, 'ascent');
    assert.equal(towers[0].gateKind, 'azospirillumAscent');
    // sem salto duplo nao ha torre
    const without = createPhaseRecipe({ seedValue: `receita-${s}`, phase: 10, logic, gateKinds: DIRECTOR.gateKinds, abilities: { ...DIRECTOR.abilities, doubleJump: false }, lastChunk: 34 });
    assert.equal(without.rooms.filter(r => r.kind === 'tower').length, 0);
    // a torre substitui uma subida; no maximo tira subidas posteriores que
    // perderiam o pe-direito — nunca acrescenta nem reordena
    assert.ok(recipe.rooms.length <= without.rooms.length && recipe.rooms.length >= without.rooms.length - 2);
    const ids = new Set(without.rooms.map(r => r.id));
    for (const room of recipe.rooms) assert.ok(ids.has(room.kind === 'tower' ? `ascent-${room.chunkIndex}` : room.id), `seed ${s}: sala nova ${room.id}`);
  }
});

function phaseTen(seedName) {
  const campaign = createCampaign(seedName, { storage: null });
  campaign.phase = 10;
  Object.assign(campaign.unlocks, getPersistentUnlocksBeforePhase(10));
  const profile = prepareCampaignGeneration(campaign);
  const level = decorateCampaignLevel(generateLevel(campaignPhaseSeed(campaign), {
    referenceScreenWorldWidth: 1280, referenceScreenWorldHeight: 720, suppressTowerSafeFall: true, verticalPlan: false, director: DIRECTOR,
  }), campaign, profile);
  for (const gate of level.ascentGates || []) {
    level.authoredAzospirillumLadderRequests = [
      ...(level.authoredAzospirillumLadderRequests || []),
      { hostPlatform: gate.host, destinationPlatform: gate.destination, requiredReach: gate.rise, accessStyle: 'phase-ascent-gate', ascentGateId: gate.id, tower: Boolean(gate.tower), ladderCapacity: gate.ladderCapacity ?? null },
    ];
  }
  generateAzospirillumRootLadders({ level, phase: 10, seedValue: seedName, encounters: [], config: null });
  return level;
}

test('geracao: em 24 seeds toda fase 10 constroi uma torre valida pela fisica e pela auditoria', () => {
  for (let s = 1; s <= 24; s++) {
    const level = phaseTen(`torre-${s}`);
    const towers = (level.routeGates || []).filter(g => g.tower);
    assert.equal(towers.length, 1, `seed ${s}: ${towers.length} torres construidas`);
    const [gate] = towers;
    assert.ok(gate.rise >= TOWER_RISE_RANGE[0] && gate.rise <= TOWER_RISE_RANGE[1], `rise ${gate.rise}`);
    assert.ok(gate.ladderCapacity <= TOWER_LADDER_MAX_CAPACITY && gate.ladderCapacity < gate.rise);
    assert.ok(towerLadderWorks(gate.host, gate.destination, gate.ladderCapacity), `seed ${s}: torre nao passa na fisica`);
    const ladder = level.azospirillumRootLadders.find(l => l.ascentGateId === gate.id);
    assert.ok(ladder?.tower, 'escada da torre marcada');
    assert.equal(ladder.capacityReach, gate.ladderCapacity, 'capacidade da escada = a validada');
    const top = ladder.steps[ladder.steps.length - 1];
    assert.ok(top.y - gate.destination.y <= TOP_STEP_TO_DESTINATION, 'ultimo degrau dentro do salto duplo');
    const audit = auditAzospirillumGates(level);
    assert.equal(audit.withoutLadder, 0, `seed ${s}: ${JSON.stringify(audit.results.filter(r => !r.ok))}`);
    // outras subidas continuam na faixa comum
    for (const other of (level.routeGates || []).filter(g => g.kind === 'azospirillumAscent' && !g.tower)) {
      assert.ok(other.rise <= 330, `subida comum com ${other.rise}px`);
    }
  }
});

// --- runtime: N cheio ----------------------------------------------------------

function towerState() {
  const host = { id: 'host', logicIndex: 8, x: 400, y: 500, w: 220, h: 60, type: 'root', ascentGateHost: true, ascentGateId: 't1' };
  const destination = { id: 'dest', logicIndex: 9, x: 680, y: 70, w: 190, h: 54, type: 'root', ascentGate: true, ascentGateId: 't1', ascentGateRise: 430 };
  const capacity = solveTowerLadderCapacity(host, destination);
  const level = {
    platforms: [host, destination], azospirillumRootLadders: [], azospirillumRoots: [], rhizobiumNodules: [],
    routeGates: [{ id: 't1', kind: 'azospirillumAscent', host, destination, tower: true, ladderCapacity: capacity }],
    ascentGates: [{ id: 't1', host, destination, rise: 430, tower: true, ladderCapacity: capacity }],
    authoredAzospirillumLadderRequests: [{ hostPlatform: host, destinationPlatform: destination, requiredReach: 430, accessStyle: 'phase-ascent-gate', ascentGateId: 't1', tower: true, ladderCapacity: capacity }],
  };
  generateAzospirillumRootLadders({ level, phase: 10, seedValue: 'torre-runtime', encounters: [], config: null });
  const state = { gameState: 'play', time: 0, campaign: { phase: 10 }, player: { x: 420, y: 452, w: 32, h: 48, onGround: true, vy: 0 }, level, azospirillumNitrogen: { associativeNitrogenRate: 0 } };
  ensurePhaseObjectiveProgress(state);
  const inoculants = { colonies: [{ type: 'azospirillum', platform: host, growth: 1, vigor: 1, dormant: false, x: host.x + 80 }] };
  const growth = createAzospirillumRootGrowth({ state, entities: { burst: () => {} }, inoculants });
  return { state, level, host, destination, capacity, growth };
}

function run(growth, state, seconds) {
  for (let t = 0; t < seconds; t += .08) { state.time += .08; growth.update(.08); }
}

function addNodule(state, platform, fixationRate) {
  state.level.rhizobiumNodules.push({ mature: true, stage: 'mature-nodule', fixationRate, platform, colony: { type: 'rhizobium', platform, growth: 1, vigor: 1, sourceCount: 1 } });
}

test('runtime: a torre so chega a capacidade com N cheio (estoque 8), nao com o N da prova (4)', () => {
  const { state, level, host, destination, capacity, growth } = towerState();
  assert.equal(capacity, 340);
  const ladder = level.azospirillumRootLadders.find(l => l.tower);
  assert.ok(ladder);
  addNodule(state, host, 2); // 2 x 2 (mesma raiz) = 4: abriria um portao comum
  run(growth, state, 10);
  assert.ok(ladder.reach > 200 && ladder.reach < capacity - 1, `com estoque 4 a torre fica no meio (${Math.round(ladder.reach)}px)`);
  assert.equal(ladder.reachedDestination, false);
  assert.equal(ladder.capacityReach, capacity, 'a capacidade da torre nao e o topo do bloco');
  addNodule(state, host, 2); // 8: N cheio
  run(growth, state, 12);
  assert.ok(ladder.reach >= capacity - 1, `com N cheio chega a capacidade (${Math.round(ladder.reach)}px)`);
  assert.equal(ladder.reachedDestination, true);
  const top = ladder.steps[ladder.steps.length - 1];
  assert.ok(top.mature);
  assert.ok(top.y > destination.y + 100, 'o ultimo degrau fica bem abaixo do bloco: o resto e salto duplo');
  assert.ok(top.centerX + 45 <= destination.x - TOWER_WALL_CLEARANCE + 1, 'degrau afastado da parede para a corrida');
});
