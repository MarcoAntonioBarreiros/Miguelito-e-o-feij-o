import assert from 'node:assert/strict';
import test from 'node:test';
import { getPhaseManifest } from '../src/procgen/campaign-manifest.js';
import { createPseudomonasSiderophores } from '../src/procgen/pseudomonas-siderophores.js';
import { prepareRalstoniaTeachingEncounters } from '../src/procgen/ralstonia-teaching.js';

// Fase 9: a licao de contencao insere um deposito de Fe3+ AUTORAL na montagem
// do nivel. Isso nao pode impedir os depositos procedurais da rota inteira —
// era o que acontecia: `ensureDeposits` via a lista nao vazia e desistia, e a
// fase 9 (e a 10) ficava com um unico deposito de ferro.
function bench(seed) {
  const roots = Array.from({ length: 24 }, (_, logicIndex) => ({
    id: `root-${logicIndex}`, type: 'root', logicIndex,
    x: logicIndex * 300, y: 500, w: 220, h: 60,
    rootHealth: .8, rootGameplayDamage: .2,
    routeRole: 'primary', routeScope: 'primary',
  }));
  const level = {
    seed, campaignPhase: 9, dynamicPathogenArrival: true, platforms: roots,
    microbeEncounters: [], exudates: [], ironDeposits: [],
    biofilms: [], azospirillumRoots: [], agents: [], allies: [],
    exudateClouds: [], pathogenPressure: { totalPressure: 0, pressureBand: 'safe' },
    goal: { completed: false }, objectiveProgress: { attemptId: 1 },
  };
  prepareRalstoniaTeachingEncounters(level, { phaseManifest: getPhaseManifest(9), seed });
  const state = {
    time: 0, gameState: 'play', tutorialOpen: false, cameraX: 0, cameraY: 0,
    visibleWorldWidth: 1280, visibleWorldHeight: 720,
    campaign: { phase: 9, seed, unlocks: {} }, level,
    player: { x: 10, y: 440, w: 26, h: 34, soil: 20, hope: 20 },
    discoveredMicrobes: new Set(),
  };
  const pseudomonas = createPseudomonasSiderophores({
    state, entities: { burst() {} }, ecology: { agents: [] }, inoculants: { colonies: [] },
  });
  pseudomonas.reset();
  return { level, pseudomonas, state };
}

test('o deposito autoral da fase 9 nao suprime os depositos procedurais', () => {
  for (const seed of ['p9-iron-a', 'p9-iron-b', 'p9-iron-c']) {
    const { level, pseudomonas } = bench(seed);
    pseudomonas.update(1 / 60);
    const authored = level.ironDeposits.filter(deposit => deposit.authored);
    const procedural = level.ironDeposits.filter(deposit => !deposit.authored);
    assert.equal(authored.length, 1, `${seed}: um deposito autoral (p9-containment-iron)`);
    assert.ok(procedural.length >= 5, `${seed}: ${procedural.length} procedurais (esperados >= 5)`);
  }
});

test('reset conserva o autoral e recria os procedurais uma vez so', () => {
  const { level, pseudomonas } = bench('p9-iron-reset');
  pseudomonas.update(1 / 60);
  const firstCount = level.ironDeposits.length;
  pseudomonas.update(1 / 60);
  assert.equal(level.ironDeposits.length, firstCount, 'update nao duplica');
  pseudomonas.reset();
  pseudomonas.update(1 / 60);
  assert.equal(level.ironDeposits.length, firstCount, 'reset recria o mesmo conjunto');
  assert.ok(level.ironDeposits.some(deposit => deposit.id === 'p9-containment-iron'));
});
