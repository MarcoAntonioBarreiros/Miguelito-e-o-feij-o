import assert from 'node:assert/strict';
import test from 'node:test';

import { generateLevel } from '../src/procgen/generator.js';
import {
  createAzospirillumRootGrowth,
  generateAzospirillumRootLadders,
} from '../src/procgen/azospirillum-root-growth.js';
import { auditAzospirillumGates } from '../src/procgen/azospirillum-gate-integrity.js';
import { ensurePhaseObjectiveProgress } from '../src/procgen/campaign-objective-progress.js';

// Portoes de subida do diretor (fase 10) com escada VIVA: a raiz lateral do
// Azospirillum sai do ponto de inoculacao e sobe com o estoque de N ate o
// bloco do portao (mesma curva da prova da fase 3). Regra fixa 1: nunca
// altura fixa; retrai quando o N cai.

const DIRECTOR = {
  gateKinds: ['azospirillumAscent', 'mycorrhizaBridge', 'phosphateWall', 'nitrogenRootGate'],
  abilities: { dash: true, phosphateSolubilization: true },
};

function phaseTenLevel(seed) {
  const level = generateLevel(seed, {
    referenceScreenWorldWidth: 1280,
    referenceScreenWorldHeight: 720,
    suppressTowerSafeFall: true,
    verticalPlan: false,
    director: DIRECTOR,
  });
  for (const gate of level.ascentGates || []) {
    level.authoredAzospirillumLadderRequests = [
      ...(level.authoredAzospirillumLadderRequests || []),
      {
        hostPlatform: gate.host,
        destinationPlatform: gate.destination,
        requiredReach: gate.rise,
        accessStyle: 'phase-ascent-gate',
        ascentGateId: gate.id,
      },
    ];
  }
  generateAzospirillumRootLadders({ level, phase: 10, seedValue: seed, encounters: [], config: null });
  return level;
}

test('geracao: cada portao recebe escada viva, a geometria passa na auditoria de integridade', () => {
  let gates = 0;
  for (let s = 1; s <= 24; s++) {
    const level = phaseTenLevel(`escada-viva-${s}`);
    const ladders = (level.azospirillumRootLadders || []).filter(l => l.accessStyle === 'phase-ascent-gate');
    assert.equal(ladders.length, (level.ascentGates || []).length, `seed ${s}: portoes sem escada`);
    for (const ladder of ladders) {
      gates++;
      assert.equal(ladder.runtime, true, 'escada do portao e viva');
      assert.equal(ladder.gateLive, true);
      assert.equal(ladder.reach, 0, 'nasce com alcance zero (sobe com o N)');
      assert.equal(ladder.endY, ladder.startY, 'topo vivo comeca no pe');
      assert.equal(Math.round(ladder.capacityReach), Math.round(ladder.host.y - ladder.destination.y));
      assert.ok(ladder.steps.length >= 3, `escada com ${ladder.steps.length} degraus`);
      for (const step of ladder.steps) {
        assert.ok(Number.isFinite(step.rise) && step.rise > 0, 'degrau vivo tem `rise`');
        assert.ok(step.centerX + 45 <= ladder.destination.x - 8, 'degrau nao encosta na parede do bloco');
      }
    }
    const audit = auditAzospirillumGates(level);
    assert.equal(audit.withoutLadder, 0, `seed ${s}: integridade quebrada: ${JSON.stringify(audit.results.filter(r => !r.ok))}`);
  }
  assert.ok(gates >= 12, `poucos portoes na amostra (${gates})`);
});

// --- runtime ---------------------------------------------------------------

function makeGateState() {
  const host = { id: 'host', logicIndex: 8, x: 400, y: 500, w: 220, h: 60, type: 'root', ascentGateHost: true, ascentGateId: 'g1' };
  const destination = {
    id: 'dest', logicIndex: 9, x: 760, y: 220, w: 220, h: 54, type: 'root',
    ascentGate: true, ascentGateId: 'g1', ascentGateRise: 280,
  };
  const level = {
    platforms: [host, destination],
    azospirillumRootLadders: [],
    azospirillumRoots: [],
    rhizobiumNodules: [],
    routeGates: [{ id: 'g1', kind: 'azospirillumAscent', host, destination }],
    ascentGates: [{ id: 'g1', host, destination, rise: 280, chunkIndex: 9 }],
    authoredAzospirillumLadderRequests: [{
      hostPlatform: host, destinationPlatform: destination,
      requiredReach: 280, accessStyle: 'phase-ascent-gate', ascentGateId: 'g1',
    }],
  };
  generateAzospirillumRootLadders({ level, phase: 10, seedValue: 'gate-runtime', encounters: [], config: null });
  const state = {
    gameState: 'play',
    time: 0,
    campaign: { phase: 10 },
    player: { x: 420, y: 452, w: 32, h: 48, onGround: true, vy: 0 },
    level,
    azospirillumNitrogen: { associativeNitrogenRate: 0 },
  };
  ensurePhaseObjectiveProgress(state);
  const inoculants = { colonies: [] };
  const growth = createAzospirillumRootGrowth({ state, entities: { burst: () => {} }, inoculants });
  return { state, level, host, destination, inoculants, growth };
}

function run(growth, state, seconds = 8) {
  for (let t = 0; t < seconds; t += .08) { state.time += .08; growth.update(.08); }
}

function addNodule(state, platform, fixationRate) {
  const site = {
    mature: true, stage: 'mature-nodule', fixationRate, platform,
    colony: { type: 'rhizobium', platform, growth: 1, vigor: 1, sourceCount: 1 },
  };
  state.level.rhizobiumNodules.push(site);
  return site;
}

test('runtime: sem colonia nada cresce; com colonia o pe vai para colony.x e sem N para no minimo', () => {
  const { state, level, host, inoculants, growth } = makeGateState();
  const ladder = level.azospirillumRootLadders.find(l => l.gateLive);
  assert.ok(ladder);
  run(growth, state, 3);
  assert.equal(ladder.progress, 0, 'sem colonia a escada nao nasce');
  assert.equal(ladder.reachedDestination, false);

  const colonyX = host.x + 40;
  inoculants.colonies.push({ type: 'azospirillum', platform: host, growth: 1, vigor: 1, dormant: false, x: colonyX });
  run(growth, state, 8);
  assert.equal(ladder.anchoredToColony, true);
  assert.equal(Math.round(ladder.startX), colonyX, 'o pe da escada e o ponto de inoculacao');
  assert.ok(ladder.reach <= 96 + 1, `sem N fica no minimo (${Math.round(ladder.reach)}px)`);
  assert.ok(ladder.steps.some(step => step.mature), 'os degraus ao alcance amadurecem');
  assert.equal(ladder.developed, true, 'escada curta e madura conta como developed...');
  assert.equal(ladder.reachedDestination, false, '...mas o portao NAO esta aberto');
  assert.equal(ladder.stallHinted, true, 'dica de que falta N depois de parar abaixo do bloco');
});

test('runtime: com dois nodulos na mesma raiz chega ao bloco; sem eles retrai (escada viva)', () => {
  const { state, level, host, inoculants, growth } = makeGateState();
  const ladder = level.azospirillumRootLadders.find(l => l.gateLive);
  inoculants.colonies.push({ type: 'azospirillum', platform: host, growth: 1, vigor: 1, dormant: false, x: host.x + 60 });
  const a = addNodule(state, host, 1.2); // 2.4 < 4
  run(growth, state, 8);
  assert.ok(ladder.reach > 96 + 20 && ladder.reach < 280 - 1, `um nodulo sobe parte (${Math.round(ladder.reach)}px)`);
  assert.equal(ladder.reachedDestination, false);
  const b = addNodule(state, host, 1.2); // 4.8 >= 4
  run(growth, state, 10);
  assert.ok(ladder.reach >= 280 - 1, `dois nodulos chegam ao bloco (${Math.round(ladder.reach)}px)`);
  assert.equal(ladder.steps.every(step => step.mature), true);
  assert.equal(ladder.reachedDestination, true, 'portao aberto');
  assert.equal(ladder.destination.rootSystemId, host.rootSystemId, 'bloco e raiz passam a compartilhar o sistema radicular');
  // N cai: retrai de cima para baixo, portao fecha
  state.level.rhizobiumNodules.splice(state.level.rhizobiumNodules.indexOf(a), 1);
  state.level.rhizobiumNodules.splice(state.level.rhizobiumNodules.indexOf(b), 1);
  run(growth, state, 20);
  assert.ok(ladder.reach <= 96 + 1, `sem N retrai ao minimo (${Math.round(ladder.reach)}px)`);
  assert.equal(ladder.reachedDestination, false, 'portao volta a fechar');
  assert.ok(ladder.steps.filter(step => step.mature).length < ladder.steps.length, 'degraus de cima sumiram');
});
