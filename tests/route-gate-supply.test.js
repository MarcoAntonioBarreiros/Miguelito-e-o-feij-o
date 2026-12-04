import assert from 'node:assert/strict';
import test from 'node:test';

import { generateLevel } from '../src/procgen/generator.js';
import {
  createCampaign, prepareCampaignGeneration, campaignPhaseSeed, decorateCampaignLevel,
} from '../src/procgen/campaign-progression.js';
import { getPersistentUnlocksBeforePhase } from '../src/procgen/campaign-manifest.js';
import { generateCampaignEncounters } from '../src/procgen/campaign-encounters.js';
import {
  ROUTE_GATE_ORGANISM,
  SUPPLY_LEAD_MAX_CHUNKS,
  ensureOrganismsBeforeRouteGates,
  nearestSupplyDistance,
  suppliedRouteGates,
  routeGateOpen,
  pendingRouteGate,
  createRouteGateHints,
} from '../src/procgen/route-gate-supply.js';

// Abastecimento dos portões do diretor: reserva + dica, sem fallback.

const DIRECTOR = {
  gateKinds: ['azospirillumAscent', 'mycorrhizaBridge', 'phosphateWall', 'nitrogenRootGate'],
  abilities: { dash: true, phosphateSolubilization: true },
};

function phaseTen(seedName) {
  const campaign = createCampaign(seedName, { storage: null });
  campaign.phase = 10;
  Object.assign(campaign.unlocks, getPersistentUnlocksBeforePhase(10));
  const profile = prepareCampaignGeneration(campaign);
  const seedValue = campaignPhaseSeed(campaign);
  const level = decorateCampaignLevel(generateLevel(seedValue, {
    referenceScreenWorldWidth: 1280,
    referenceScreenWorldHeight: 720,
    suppressTowerSafeFall: true,
    verticalPlan: false,
    director: DIRECTOR,
  }), campaign, profile);
  const encounters = generateCampaignEncounters({ platforms: level.platforms, phase: 10, seedValue })
    .concat(level.authoredEncounters || []);
  return { level, seedValue, encounters };
}

test('reserva: em 24 seeds todo portão tem a nuvem do organismo a <= 4 chunks antes', () => {
  let gates = 0;
  let added = 0;
  for (let s = 1; s <= 24; s++) {
    const { level, seedValue, encounters } = phaseTen(`abastecimento-${s}`);
    const supplied = ensureOrganismsBeforeRouteGates({ level, encounters, seedValue, phase: 10 });
    for (const gate of suppliedRouteGates(level)) {
      gates++;
      const distance = nearestSupplyDistance(supplied, gate);
      assert.ok(distance !== null, `seed ${s}: portão ${gate.id} (${gate.kind}) sem nuvem de ${ROUTE_GATE_ORGANISM[gate.kind]} antes`);
      assert.ok(distance <= SUPPLY_LEAD_MAX_CHUNKS + 2, `seed ${s}: portão ${gate.id} com a nuvem a ${distance} chunks`);
    }
    const extra = supplied.filter(encounter => encounter.source === 'route-gate-supply');
    added += extra.length;
    for (const encounter of extra) {
      const platform = level.platforms.find(p => p.logicIndex === encounter.logicIndex && p.x <= encounter.x && encounter.x <= p.x + p.w);
      assert.ok(platform, `seed ${s}: nuvem reservada fora de plataforma`);
      assert.ok(!platform.ascentGate && !platform.bridgeGate && platform.nitrogenGate !== 'target' && !platform.tunnelRoomRole,
        `seed ${s}: nuvem reservada sobre portão/túnel`);
    }
    // os encontros originais ficam intactos: o saco não perde variedade
    for (const [index, encounter] of encounters.entries()) assert.equal(supplied[index], encounter);
    // determinístico
    const again = ensureOrganismsBeforeRouteGates({ level, encounters, seedValue, phase: 10 });
    assert.deepEqual(again, supplied);
  }
  assert.ok(gates >= 40, `poucos portões (${gates})`);
  assert.ok(added > 0, 'nenhuma reserva foi necessária — o teste não exercita nada');
});

// --- estado de abertura --------------------------------------------------------

function fakeGates() {
  const hostA = { id: 'ha', logicIndex: 8, x: 400, y: 500, w: 220, h: 60, type: 'root' };
  const destA = { id: 'da', logicIndex: 9, x: 760, y: 220, w: 220, h: 54, type: 'root', ascentGate: true, ascentGateId: 'g1' };
  const hostB = { id: 'hb', logicIndex: 14, x: 3000, y: 500, w: 220, h: 60, type: 'root' };
  const destB = { id: 'db', logicIndex: 15, x: 3500, y: 500, w: 220, h: 60, type: 'root' };
  const hostC = { id: 'hc', logicIndex: 20, x: 5200, y: 500, w: 220, h: 60, type: 'root' };
  const destC = { id: 'dc', logicIndex: 21, x: 5500, y: 500, w: 220, h: 60, type: 'root' };
  const level = {
    platforms: [hostA, destA, hostB, destB, hostC, destC],
    routeGates: [
      { id: 'g1', kind: 'azospirillumAscent', host: hostA, destination: destA, hostLogicIndex: 8 },
      { id: 'g2', kind: 'mycorrhizaBridge', host: hostB, destination: destB, hostLogicIndex: 14 },
      { id: 'g3', kind: 'nitrogenRootGate', host: hostC, destination: destC, hostLogicIndex: 20 },
    ],
    azospirillumRootLadders: [{ ascentGateId: 'g1', host: hostA, destination: destA, runtime: true, reachedDestination: false, developed: true }],
    mycorrhizaStructures: [],
    nitrogenRoots: [{ hostPlatform: hostC, targetPlatform: destC, developed: false }],
  };
  return { level, hostA, destA, hostB, destB, hostC, destC };
}

test('routeGateOpen lê a escada viva (bloco alcançado), a ponte madura e a raiz devolvida', () => {
  const { level, hostB, destB } = fakeGates();
  const [g1, g2, g3] = level.routeGates;
  assert.equal(routeGateOpen(level, g1), false, 'escada curta e madura NÃO abre o portão');
  level.azospirillumRootLadders[0].reachedDestination = true;
  assert.equal(routeGateOpen(level, g1), true);
  assert.equal(routeGateOpen(level, g2), false);
  level.mycorrhizaStructures.push({ source: hostB, target: destB, mature: false });
  assert.equal(routeGateOpen(level, g2), false, 'ponte crescendo não abre');
  level.mycorrhizaStructures[0].mature = true;
  assert.equal(routeGateOpen(level, g2), true);
  assert.equal(routeGateOpen(level, g3), false);
  level.nitrogenRoots[0].developed = true;
  assert.equal(routeGateOpen(level, g3), true);
});

test('pendingRouteGate: o portão fechado mais próximo à frente, pulando os que já têm colônia', () => {
  const { level, hostA } = fakeGates();
  const inoculants = { colonies: [], followerGroups: () => new Map() };
  let pending = pendingRouteGate(level, { playerX: 100, inoculants });
  assert.equal(pending.gate.id, 'g1');
  assert.equal(pending.organism, 'azospirillum');
  inoculants.colonies.push({ type: 'azospirillum', platform: hostA, dormant: false });
  pending = pendingRouteGate(level, { playerX: 100, inoculants });
  assert.equal(pending.gate.id, 'g2', 'colônia já na raiz: o portão não pede organismo');
  assert.equal(pending.organism, 'myco');
  pending = pendingRouteGate(level, { playerX: 4000, inoculants });
  assert.equal(pending.gate.id, 'g3', 'portões para trás não contam');
  assert.equal(pending.organism, 'rhizobium');
});

// --- dica ---------------------------------------------------------------------

function hintState() {
  const { level } = fakeGates();
  const state = {
    gameState: 'play',
    time: 0,
    level,
    player: { x: 0, y: 452, w: 32, h: 48 },
    microbeEcology: { agents: [] },
    toast: '',
    toastTime: 0,
  };
  const followers = new Map();
  const inoculants = { colonies: [], followerGroups: () => followers };
  return { state, inoculants, followers, hints: createRouteGateHints({ state, inoculants }) };
}

test('dica: no portão fechado sem o organismo, nomeia o que falta e para que lado fica a nuvem', () => {
  const { state, hints } = hintState();
  state.microbeEcology.agents.push({ type: 'azospirillum', x: -2500, y: 400 }); // 2 telas atrás
  state.player.x = 1500; // g1 ficou para trás e g2 está a mais de uma tela: nada
  hints.update(.1);
  assert.equal(state.toast, '');
  state.player.x = 200; // a menos de uma tela do hospedeiro
  state.time = 1;
  hints.update(.1);
  assert.match(state.toast, /raiz lateral/);
  assert.match(state.toast, /Azospirillum: 2 telas atrás/);
  assert.ok(state.toast.length <= 60, `toast longo (${state.toast.length}): ${state.toast}`);
});

test('dica: com o organismo seguindo não há dica; portão aberto também não', () => {
  const { state, hints, followers } = hintState();
  state.player.x = 200;
  followers.set('azospirillum', [{ type: 'azospirillum' }]);
  state.time = 1;
  hints.update(.1);
  assert.equal(state.toast, '', 'com seguidor a dica cala');
  followers.delete('azospirillum');
  state.level.azospirillumRootLadders[0].reachedDestination = true;
  state.time = 2;
  hints.update(.1);
  assert.equal(state.toast, '', 'portão aberto não pede nada');
});
