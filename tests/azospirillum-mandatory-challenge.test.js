import assert from 'node:assert/strict';
import test from 'node:test';

import { findRootHost } from '../src/procgen/signature-challenge.js';
import { createAzospirillumRootGrowth } from '../src/procgen/azospirillum-root-growth.js';
import {
  ensurePhaseObjectiveProgress,
  recordPhaseObjectiveAction,
} from '../src/procgen/campaign-objective-progress.js';
import { createCampaignObjectiveEvaluator } from '../src/procgen/campaign-objectives.js';

// --- FASE 2/13-A: escolha do hospedeiro (ultima raiz), com solo no meio -----

function makeRoute(types) {
  // types: array de 'root'|'soil' na ordem da rota. Alvo e o ultimo no.
  let x = 100;
  return types.map((type, index) => {
    const platform = { logicIndex: index, x, y: 500, w: 180, h: 60, type };
    x += 260;
    return platform;
  });
}

test('hospedeiro e a ultima raiz antes do alvo — sem solo no meio', () => {
  const route = makeRoute(['root', 'root', 'root']);
  const target = route[2];
  const host = findRootHost(route, target);
  assert.equal(host, route[1], 'a raiz imediatamente anterior e o hospedeiro');
});

test('hospedeiro pula 1 bloco de solo (root -> soil -> alvo)', () => {
  const route = makeRoute(['root', 'root', 'soil', 'root']); // alvo idx 3
  const target = route[3];
  const host = findRootHost(route, target);
  assert.equal(host, route[1], 'o solo em idx 2 e ignorado; a raiz em idx 1 hospeda');
  assert.equal(host.type, 'root');
});

test('hospedeiro pula 2 blocos de solo (root -> soil -> soil -> alvo)', () => {
  const route = makeRoute(['root', 'soil', 'soil', 'root']); // alvo idx 3
  const target = route[3];
  const host = findRootHost(route, target);
  assert.equal(host, route[0], 'as duas soleiras sao ignoradas; a raiz em idx 0 hospeda');
});

test('nao ha hospedeiro quando a unica raiz anterior esta longe demais', () => {
  const route = makeRoute(['root', 'soil', 'soil', 'soil', 'root']);
  // afasta o alvo bem longe da unica raiz anterior
  const target = route[4];
  target.x = route[0].x + 5000;
  assert.equal(findRootHost(route, target), null);
});

test('plataformas de recuperacao nunca sao hospedeiro', () => {
  const route = makeRoute(['root', 'root', 'root']);
  route[1].recovery = true; // a raiz mais proxima e recuperacao
  const target = route[2];
  assert.equal(findRootHost(route, target), route[0], 'cai para a raiz principal anterior');
});

// --- FASE 6/7/8: runtime da escada obrigatoria + travessia --------------------

function makeChallengeState() {
  const host = { id: 'host', logicIndex: 5, x: 400, y: 500, w: 200, h: 60, type: 'root' };
  const target = {
    id: 'target', logicIndex: 6, x: 720, y: 270, w: 190, h: 58, type: 'root',
    signatureChallenge: 'azospirillumRoots', azospirillumLadderDestination: true,
    mandatoryAzospirillumTarget: true,
  };
  const level = {
    platforms: [host, target],
    azospirillumRootLadders: [],
    azospirillumRoots: [],
    rhizobiumNodules: [],
    azospirillumChallenge: {
      id: 'azo-challenge-5-6',
      hostLogicIndex: 5,
      targetLogicIndex: 6,
      hostPlatform: host,
      targetPlatform: target,
      requiredReach: 96,
      rise: 230,
      developed: false,
      traversed: false,
      mandatory: true,
    },
  };
  const state = {
    gameState: 'play',
    time: 0,
    campaign: { phase: 3 },
    player: { x: 460, y: 452, w: 32, h: 48, onGround: true, vy: 0 },
    level,
    azospirillumNitrogen: { associativeNitrogenRate: 0 }, // N baixo de proposito
  };
  ensurePhaseObjectiveProgress(state);
  const colony = { type: 'azospirillum', platform: host, growth: 1, vigor: 1, dormant: false, x: host.x + host.w / 2 };
  level.__colony = colony;
  const inoculants = { colonies: [colony] };
  const entities = { burst: () => {} };
  return { state, host, target, growth: createAzospirillumRootGrowth({ state, entities, inoculants }) };
}

function developLadder(growth, state) {
  // 6.4s de update: cobre crescimento sequencial (1s/degrau) e retracao (2s/degrau).
  for (let i = 0; i < 80; i++) { state.time += .08; growth.update(.08); }
}

// Nodulo de Rhizobium maduro numa plataforma (fixationRate = atividade x fontes).
function addNodule(state, platform, fixationRate) {
  const site = {
    mature: true, stage: 'mature-nodule', fixationRate, platform,
    colony: { type: 'rhizobium', platform, growth: 1, vigor: 1, sourceCount: 1 },
  };
  state.level.rhizobiumNodules.push(site);
  return site;
}

test('sem N a escada obrigatoria nasce inclinada ate o bloco, mas so cresce o minimo (nao ha piso)', () => {
  const { state, host, target, growth } = makeChallengeState();
  developLadder(growth, state);
  const ladder = (state.level.azospirillumRootLadders || []).find(l => l.mandatoryChallenge);
  assert.ok(ladder, 'uma escada obrigatoria precisa nascer sobre o hospedeiro');
  assert.equal(ladder.challengeId, 'azo-challenge-5-6');
  assert.equal(ladder.destination, target, 'o destino da escada obrigatoria e o bloco alto');
  assert.equal(Math.round(ladder.capacityReach), 230, 'capacidade = subida ate o topo do bloco');
  // degraus inclinam do centro do hospedeiro ate o bloco, sem invadir a parede dele
  for (const step of ladder.steps) assert.ok(step.centerX + 45 <= target.x - 8, 'degrau nao encosta na parede do bloco');
  assert.ok(ladder.steps[ladder.steps.length - 1].centerX > ladder.steps[0].centerX, 'a escada inclina para o bloco');
  // com N zero: alcance minimo, prova NAO pronta
  assert.ok(ladder.reach <= 96 + 1, `sem N o alcance fica no minimo (${Math.round(ladder.reach)}px)`);
  assert.ok(ladder.matureReach < 230 - 1);
  assert.equal(state.level.azospirillumChallenge.developed, false);
});

test('a escada obrigatoria marca challenge.developed quando CHEGA ao bloco (N suficiente)', () => {
  const { state, host, growth } = makeChallengeState();
  assert.equal(state.level.azospirillumChallenge.developed, false);
  addNodule(state, host, 1.2); // 1.2 x 2 (mesma raiz) = 2.4 < 4: ainda nao chega
  developLadder(growth, state);
  const ladder = (state.level.azospirillumRootLadders || []).find(l => l.mandatoryChallenge);
  assert.ok(ladder.reach > 96 + 20 && ladder.reach < 230 - 1, `com um nodulo a escada sobe parte do caminho (${Math.round(ladder.reach)}px)`);
  assert.equal(state.level.azospirillumChallenge.developed, false);
  addNodule(state, host, 1.2); // 4.8 >= 4: chega
  developLadder(growth, state);
  assert.ok(ladder.reach >= 230 - 1, `com dois nodulos chega ao bloco (${Math.round(ladder.reach)}px)`);
  assert.equal(ladder.steps.every(step => step.mature), true, 'todos os degraus maduros');
  assert.equal(state.level.azospirillumChallenge.developed, true);
});

test('so uma escada obrigatoria por host, sem concorrente', () => {
  const { state, growth } = makeChallengeState();
  developLadder(growth, state);
  developLadder(growth, state); // roda de novo
  const mandatory = (state.level.azospirillumRootLadders || []).filter(l => l.mandatoryChallenge);
  assert.equal(mandatory.length, 1);
});

function standOn(state, platform) {
  state.player.onGround = true;
  state.player.x = platform.x + 10;
  state.player.y = platform.y - state.player.h;
}

function developToTarget(state, host, growth) {
  addNodule(state, host, 1.2);
  addNodule(state, host, 1.2);
  developLadder(growth, state);
}

test('so tocar nos degraus NAO marca traversed; pousar no alvo sem ter tocado a escada tambem nao', () => {
  const { state, host, target, growth } = makeChallengeState();
  developToTarget(state, host, growth);
  const step = (state.level.platforms || []).find(p => p.azospirillumLadderStep);
  assert.ok(step, 'a escada madura precisa ter degraus com colisor');

  // Toca o degrau e fica por la.
  standOn(state, step);
  growth.update(.016);
  assert.equal(state.level.azospirillumChallenge.traversed, false);

  // Pousa no hospedeiro (bloco nao relacionado: reinicia) e depois no alvo sem
  // passar pela escada — nao conta.
  standOn(state, state.level.platforms[0]);
  growth.update(.016);
  standOn(state, target);
  growth.update(.016);
  assert.equal(state.level.azospirillumChallenge.traversed, false);
});

test('tocar a escada e pousar no alvo marca traversed (sem exigir salto duplo)', () => {
  const { state, host, target, growth } = makeChallengeState();
  developToTarget(state, host, growth);
  const step = (state.level.platforms || []).find(p => p.azospirillumLadderStep);

  // 1) pisa num degrau da escada obrigatoria
  standOn(state, step);
  growth.update(.016);

  // 2) no ar, salto simples
  state.player.onGround = false;
  state.player.y = step.y - 60;
  growth.update(.016);

  // 3) pousa no alvo
  standOn(state, target);
  growth.update(.016);

  assert.equal(state.level.azospirillumChallenge.traversed, true);

  // E a prova final da fase (developed + traversed) fecha.
  const evaluator = createCampaignObjectiveEvaluator({ state, systems: {} });
  const result = evaluator.evaluate([
    { type: 'worldState', key: 'mandatoryAzospirillumChallengeDeveloped', operator: '===', value: true },
    { type: 'worldState', key: 'mandatoryAzospirillumChallengeTraversed', operator: '===', value: true },
  ]);
  assert.equal(result.passed, true);
});

// --- FASE 13-C: nitrogenio ---------------------------------------------------

function makeOptionalRootState(nitrogenRate) {
  const host = { id: 'opt-host', logicIndex: 5, x: 400, y: 500, w: 200, h: 60, type: 'root' };
  const level = {
    platforms: [host],
    azospirillumRootLadders: [],
    azospirillumRoots: [],
    rhizobiumNodules: [],
    // sem azospirillumChallenge: esta raiz e OPCIONAL
  };
  const state = {
    gameState: 'play',
    time: 0,
    campaign: { phase: 3 },
    player: { x: 460, y: 452, w: 32, h: 48, onGround: true, vy: 0 },
    level,
    azospirillumNitrogen: { associativeNitrogenRate: nitrogenRate },
  };
  ensurePhaseObjectiveProgress(state);
  const colony = { type: 'azospirillum', platform: host, growth: 1, vigor: 1, dormant: false, x: host.x + host.w / 2 };
  level.__colony = colony;
  const inoculants = { colonies: [colony] };
  return { state, host, growth: createAzospirillumRootGrowth({ state, entities: { burst: () => {} }, inoculants }) };
}

function ladderReach(state, host) {
  const ladder = (state.level.azospirillumRootLadders || [])[0];
  if (!ladder) return 0;
  return host.y - ladder.endY;
}

test('raiz OPCIONAL com N baixo continua curta; com N alto fica maior', () => {
  const baixo = makeOptionalRootState(0);
  baixo.growth.update(.016);
  const alcanceBaixo = ladderReach(baixo.state, baixo.host);

  const alto = makeOptionalRootState(20);
  alto.growth.update(.016);
  const alcanceAlto = ladderReach(alto.state, alto.host);

  assert.ok(alcanceBaixo > 0 && alcanceAlto > 0, 'as duas raizes opcionais precisam nascer');
  assert.ok(
    alcanceAlto > alcanceBaixo + 50,
    `N alto (${Math.round(alcanceAlto)}px) precisa superar N baixo (${Math.round(alcanceBaixo)}px)`,
  );
  // O piso do desafio NAO vale aqui: a raiz opcional pode ser curta.
  assert.ok(alcanceBaixo < 160, `raiz opcional com N baixo ficou longa demais (${Math.round(alcanceBaixo)}px)`);
});

test('raiz OBRIGATORIA: nunca acima do topo do bloco, por mais N que haja', () => {
  const { state, host, growth } = makeChallengeState();
  state.azospirillumNitrogen.associativeNitrogenRate = 40;
  addNodule(state, host, 5);
  developLadder(growth, state);
  const ladder = (state.level.azospirillumRootLadders || []).find(l => l.mandatoryChallenge);
  const challenge = state.level.azospirillumChallenge;
  // topo vivo = topo do bloco (y - 6), nunca acima; alcance = capacidade
  assert.ok(ladder.endY >= challenge.targetPlatform.y - 6 - 1, 'a escada nao passa do topo do bloco');
  assert.ok(ladder.reach <= ladder.capacityReach + 1e-6);
  assert.equal(Math.round(ladder.capacityReach), challenge.rise);
  assert.equal(challenge.developed, true);
});

test('escada VIVA: retrai de cima para baixo quando o N cai (degrau retraido nao colide) e volta a crescer quando sobe', () => {
  const { state, host, growth } = makeChallengeState();
  const nodules = [addNodule(state, host, 1.2), addNodule(state, host, 1.2)];
  developLadder(growth, state);
  const ladder = (state.level.azospirillumRootLadders || []).find(l => l.mandatoryChallenge);
  const degrausAltos = ladder.steps.filter(s => s.mature).length;
  assert.ok(degrausAltos >= 3);
  assert.ok(ladder.reach >= 230 - 1);

  // N some (nodulos param de fixar): retrai ate o minimo, de cima para baixo
  for (const site of nodules) site.fixationRate = 0;
  growth.update(.08);
  assert.ok(ladder.reach <= 96 + 1, 'alvo vivo cai para o minimo');
  // depois de um passo de retracao, o degrau de cima some antes do de baixo
  for (let i = 0; i < 30; i++) growth.update(.08);
  const progresso = ladder.steps.map(s => s.progress);
  for (let i = 1; i < progresso.length; i++) assert.ok(progresso[i] <= progresso[i - 1] + 1e-9, 'retracao de cima para baixo');
  developLadder(growth, state);
  const restantes = ladder.steps.filter(s => s.mature).length;
  assert.ok(restantes < degrausAltos, 'degraus de cima retraíram');
  assert.ok(restantes >= 1, 'o(s) degrau(s) do alcance minimo permanece(m)');
  for (const step of ladder.steps) if (!step.mature) assert.equal(step.collider, null, 'degrau retraido nao colide');
  assert.equal(state.level.azospirillumChallenge.developed, true, 'o marco da primeira vez nao se apaga');

  // N volta: cresce de novo ate o bloco
  for (const site of nodules) site.fixationRate = 1.2;
  developLadder(growth, state);
  assert.equal(ladder.steps.filter(s => s.mature).length, degrausAltos, 'volta ao tamanho de antes');
  assert.ok(ladder.reach >= 230 - 1);
});

test('sinergia: nodulo no MESMO sistema radicular da colonia de Azo pesa 2x no alcance; noutra raiz, 1x', () => {
  const comNodulo = (onde) => {
    const { state, host, growth } = makeChallengeState();
    const outra = { id: 'outra', logicIndex: 2, x: -400, y: 500, w: 200, h: 60, type: 'root' };
    state.level.platforms.push(outra);
    addNodule(state, onde === 'host' ? host : outra, 1.2);
    developLadder(growth, state);
    const ladder = (state.level.azospirillumRootLadders || []).find(l => l.mandatoryChallenge);
    return ladder.reach;
  };
  const mesmo = comNodulo('host');
  const outra = comNodulo('outra');
  assert.ok(mesmo > outra + 20, `mesmo sistema radicular (${Math.round(mesmo)}px) precisa superar outra raiz (${Math.round(outra)}px)`);
});

test('a raiz lateral nasce onde a colonia esta (colony.x), nao no centro do hospedeiro', () => {
  const escadaCom = (colonyX) => {
    const { state, host, target, growth } = makeChallengeState();
    state.level.__colony.x = colonyX;
    developLadder(growth, state);
    const ladder = (state.level.azospirillumRootLadders || []).find(l => l.mandatoryChallenge);
    return { ladder, host, target };
  };
  const esquerda = escadaCom(400 + 40);   // inoculou perto da ponta esquerda
  const direita = escadaCom(400 + 160);   // ... e perto da direita
  assert.equal(Math.round(esquerda.ladder.startX), 440);
  assert.equal(Math.round(direita.ladder.startX), 560);
  assert.ok(esquerda.ladder.steps[0].centerX < direita.ladder.steps[0].centerX - 60, 'os degraus seguem o ponto de inoculacao');
  for (const { ladder, target } of [esquerda, direita]) {
    assert.ok(ladder.capacityEndX >= target.x + 18 - 1, 'e ainda assim a escada inclina ate o bloco');
    for (const step of ladder.steps) assert.ok(step.centerX + 45 <= target.x - 8, 'sem invadir a parede do bloco');
  }
});

test('raiz OPCIONAL sem bloco ao alcance: sobe reta do ponto de inoculacao, e a altura e a do estoque de N', () => {
  const alturaCom = (nitrogen) => {
    const { state, host, growth } = makeOptionalRootState(nitrogen);
    state.level.__colony.x = host.x + host.w - 30;
    developLadder(growth, state);
    const ladder = state.level.azospirillumRootLadders[0];
    assert.equal(ladder.destination, null);
    assert.equal(Math.round(ladder.startX), host.x + host.w - 30);
    assert.equal(Math.round(ladder.capacityEndX), Math.round(ladder.startX), 'reta');
    return ladder.reach;
  };
  const pobre = alturaCom(0);
  const rica = alturaCom(40);
  assert.ok(pobre <= 96 + 1, `sem N: minimo (${Math.round(pobre)}px)`);
  // capacidade = (host.y - 6) - (host.y - 340) = 334
  assert.ok(rica >= 334 - 1, `com N farto: maximo (${Math.round(rica)}px) — a escada responde ao N com ou sem bloco`);
});

test('pousar num bloco nao relacionado limpa o estado transitorio (morte/respawn)', () => {
  const { state, host, target, growth } = makeChallengeState();
  developLadder(growth, state);
  const step = (state.level.platforms || []).find(p => p.azospirillumLadderStep);

  standOn(state, step);
  growth.update(.016);
  // "morre": pousa no hospedeiro (checkpoint), limpando touchedLadder
  standOn(state, host);
  growth.update(.016);
  // agora salta duplo e pousa no alvo — sem ter re-tocado a escada
  state.player.onGround = false;
  recordPhaseObjectiveAction(state, 'performedDoubleJumpCount');
  growth.update(.016);
  standOn(state, target);
  growth.update(.016);
  assert.equal(state.level.azospirillumChallenge.traversed, false);
});
