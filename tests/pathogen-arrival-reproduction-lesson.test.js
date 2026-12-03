import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createPathogenArrival, debutPhaseOf, meloidogyneReproductionChunk, PATHOGEN_ARRIVAL_DEFAULTS,
} from '../src/procgen/pathogen-arrival.js';

// Fase de estreia da Meloidogyne: a prova pede uma massa de ovos neutralizada.
// Se o jogador captura o J2 da chegada-tutorial (a jogada que o cartao ensina)
// nenhuma massa se forma. Depois do chunk da apresentacao da reproducao, o
// diretor insiste: manda outro J2 enquanto nao houver massa nem nematoide
// ativo, no ritmo do cooldown normal — em vez de esperar o relogio da pressao.

const MELO_PHASE = debutPhaseOf('meloidogyne');
const REPRO_CHUNK = meloidogyneReproductionChunk();

function fakeLifecycle(record) {
  const juveniles = [];
  const galls = [];
  const eggMasses = [];
  let serial = 0;
  return {
    juveniles, galls, eggMasses,
    introduceJ2Arrival(request) {
      record.push(request);
      const groupId = `g${++serial}`;
      const j = {
        alive: true, state: 'seeking', x: request.originX ?? 0, y: request.originY ?? 0,
        arrivalGroupId: groupId, arrivalTransit: true, arrivalCompleted: false,
        arrivalIntercepted: false, arrivalSpeed: 47, arrivalPathLength: 600,
        arrivalTraveled: 0, arrivalProgress: 0, arrivalPreferredRoot: request.preferredRoot || null,
      };
      juveniles.push(j);
      return { ...request, groupId, juveniles: [j], count: 1, speed: 47, pathLength: 600, travelSeconds: 600 / 47, transit: true };
    },
    arrivalGroupSnapshot(groupId) {
      const members = juveniles.filter(e => e.arrivalGroupId === groupId);
      const transit = members.filter(e => e.arrivalTransit && e.alive);
      const arrived = members.filter(e => e.arrivalCompleted);
      const intercepted = members.filter(e => e.arrivalIntercepted);
      const traveled = transit.length ? transit[0].arrivalTraveled : 600;
      return {
        groupId, memberCount: members.length, transitCount: transit.length,
        arrivedCount: arrived.length, interceptedCount: intercepted.length,
        meanX: transit.length ? transit[0].x : null, meanY: transit.length ? transit[0].y : null,
        pathLength: 600, traveled, remaining: Math.max(0, 600 - traveled), speed: 47,
        estimatedSecondsRemaining: Math.max(0, 600 - traveled) / 47,
        progress: transit.length ? Math.min(.999, traveled / 600) : (arrived.length ? 1 : 0),
      };
    },
    releaseArrivalGroup(groupId) {
      const g = juveniles.filter(e => e.arrivalGroupId === groupId && e.arrivalTransit);
      for (const e of g) { e.arrivalTransit = false; e.arrivalCompleted = true; e.arrivalProgress = 1; e.arrivalTraveled = 600; }
      return g.length;
    },
    removeArrivalGroup(groupId) {
      let n = 0;
      for (let i = juveniles.length - 1; i >= 0; i--) if (juveniles[i].arrivalGroupId === groupId && juveniles[i].arrivalTransit) { juveniles.splice(i, 1); n++; }
      return n;
    },
    capture(groupId) {
      for (const e of juveniles) if (e.arrivalGroupId === groupId) { e.arrivalTransit = false; e.arrivalIntercepted = true; e.alive = false; }
    },
  };
}

function harness() {
  const platforms = Array.from({ length: 30 }, (_, index) => ({
    x: 200 + index * 400, y: 500, w: 200, h: 54, type: 'root', logicIndex: index,
  }));
  const state = {
    time: 0,
    campaign: { phase: MELO_PHASE, seed: 'repro' },
    player: { x: 100, y: 400, w: 30, h: 48 },
    level: {
      platforms, exudateClouds: [], exudates: [{ logicIndex: 2, taken: false }],
      microbeEncounters: [{ id: 'trichoderma', logicIndex: 2 }],
      pathogenPressure: { totalPressure: 0, pressureBand: 'safe' },
      objectiveProgress: { attemptId: 1 },
    },
  };
  const requests = [];
  const meloidogyneLifecycle = fakeLifecycle(requests);
  const arrival = createPathogenArrival({ state, systems: { meloidogyneLifecycle } });
  arrival.reset();
  const advance = seconds => {
    for (let f = 0; f < Math.round(seconds * 60); f++) { state.time += 1 / 60; arrival.update(1 / 60); }
  };
  const goToChunk = chunk => { state.player.x = platforms[chunk].x + 50; };
  return { state, arrival, requests, lifecycle: meloidogyneLifecycle, advance, goToChunk };
}

test('a apresentacao da reproducao tem chunk no manifesto', () => {
  assert.ok(Number.isInteger(REPRO_CHUNK) && REPRO_CHUNK > 2);
});

test('J2 da chegada-tutorial destruido na rizosfera: outro J2 vem depois do chunk da reproducao', () => {
  const kit = harness();
  kit.goToChunk(3);
  kit.advance(1);
  assert.equal(kit.requests.length, 1, 'chegada-tutorial');
  assert.equal(kit.arrival.warning?.source, 'tutorial');
  // O grupo CHEGA (a chegada conta e o tutorial fica concluido)...
  kit.lifecycle.releaseArrivalGroup(kit.arrival.warning.groupId);
  kit.advance(1);
  assert.equal(kit.arrival.tutorialArrivalCompleted, true);
  // ...e o jogador lisa o J2 antes da penetracao: nenhuma massa de ovos.
  kit.lifecycle.juveniles.length = 0;
  assert.equal(kit.lifecycle.eggMasses.length, 0);
  // Antes do chunk da reproducao: nada alem do relogio da pressao (safe ≈ 180 s).
  kit.advance(PATHOGEN_ARRIVAL_DEFAULTS.minimumCooldownSeconds + 5);
  assert.equal(kit.requests.length, 1, 'a licao nao dispara antes do chunk da reproducao');
  // Passa do chunk: a licao da reproducao insiste.
  kit.goToChunk(REPRO_CHUNK + 1);
  kit.advance(2);
  assert.equal(kit.requests.length, 2, 'segundo J2 da licao');
  assert.equal(kit.arrival.warning?.source, 'lesson-reproduction');
  assert.equal(kit.arrival.reproductionLessonArrivals, 1);
});

test('com massa de ovos existente (ou nematoide ativo) a licao nao insiste', () => {
  const kit = harness();
  kit.goToChunk(3);
  kit.advance(1);
  kit.lifecycle.releaseArrivalGroup(kit.arrival.warning.groupId);
  kit.advance(1);
  assert.equal(kit.arrival.totalArrivals, 1);
  // O J2 segue vivo (ativo): nenhuma segunda chegada.
  kit.goToChunk(REPRO_CHUNK + 1);
  kit.advance(PATHOGEN_ARRIVAL_DEFAULTS.minimumCooldownSeconds + 5);
  assert.equal(kit.requests.length, 1, 'nematoide ativo bloqueia a licao');
  // Virou massa de ovos: tambem nao.
  kit.lifecycle.juveniles.length = 0;
  kit.lifecycle.eggMasses.push({ eggs: 6, neutralized: false });
  kit.advance(PATHOGEN_ARRIVAL_DEFAULTS.minimumCooldownSeconds + 5);
  assert.equal(kit.requests.length, 1, 'massa de ovos existente dispensa a licao');
});

test('a licao repete: interceptado em transito volta na hora; destruido na rizosfera volta apos o cooldown', () => {
  const kit = harness();
  kit.goToChunk(3);
  kit.advance(1);
  kit.lifecycle.releaseArrivalGroup(kit.arrival.warning.groupId);
  kit.advance(1);
  kit.lifecycle.juveniles.length = 0;
  kit.goToChunk(REPRO_CHUNK + 1);
  kit.advance(PATHOGEN_ARRIVAL_DEFAULTS.minimumCooldownSeconds + 2);
  assert.equal(kit.requests.length, 2, 'licao 1');
  // Interceptado no caminho: como no tutorial, nao conta, nao ha cooldown, e
  // a licao reenvia logo.
  kit.lifecycle.capture(kit.arrival.warning.groupId);
  kit.advance(1);
  assert.equal(kit.requests.length, 3, 'licao 2 logo apos a interceptacao');
  // Chegou e foi lisado na rizosfera: conta, cobra o cooldown, e volta.
  kit.lifecycle.releaseArrivalGroup(kit.arrival.warning.groupId);
  kit.advance(1);
  kit.lifecycle.juveniles.length = 0;
  kit.advance(2);
  assert.equal(kit.requests.length, 3, 'ainda em cooldown');
  kit.advance(PATHOGEN_ARRIVAL_DEFAULTS.minimumCooldownSeconds + 1);
  assert.equal(kit.requests.length, 4, 'licao 3 depois do cooldown');
  assert.equal(kit.arrival.reproductionLessonArrivals, 3);
});

test('fora da fase de estreia a licao nao existe', () => {
  const kit = harness();
  kit.state.campaign.phase = MELO_PHASE + 1;
  kit.arrival.reset();
  kit.goToChunk(REPRO_CHUNK + 1);
  kit.advance(PATHOGEN_ARRIVAL_DEFAULTS.minimumCooldownSeconds + 5);
  assert.equal(kit.arrival.reproductionLessonArrivals, 0);
});
