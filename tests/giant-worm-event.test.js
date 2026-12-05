import assert from 'node:assert/strict';
import test from 'node:test';

import { GIANT_WORM, createGiantWormEvent, planGiantWorm } from '../src/procgen/giant-worm-event.js';

// A minhoca gigante: bioindicadora de solo vivo, com pistas em sequencia e
// bonus de colheita. Evento compartilhado 2D/2,5D.

function memoryStorage() {
  const map = new Map();
  return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)), map };
}

function makeState({ phase = 10, score = 0 } = {}) {
  const level = {
    seed: 'fase-teste',
    platforms: [
      { type: 'soil', x: 0, y: 500, w: 400, h: 120 },
      { type: 'root', x: 420, y: 480, w: 200, h: 40 },
    ],
    particles: [],
    ecologicalScore: score,
  };
  return {
    time: 0,
    gameState: 'play',
    campaign: { phase },
    level,
    player: { x: 100, y: 452, w: 32, h: 48, vx: 0, onGround: true, facing: 1 },
    cameraX: 0,
    cameraY: 0,
    visibleWorldWidth: 1280,
    visibleWorldHeight: 720,
    shake: 0,
  };
}

function makeEntities() {
  const calls = { fx: [], loops: [], stops: [], events: [] };
  return {
    calls,
    event: (kind, x, y, data) => calls.events.push({ kind, x, y, data }),
    interactionFx: (id, options) => { calls.fx.push({ id, ...options }); return 'played'; },
    audio: {
      startLoop: (key, track, options) => { calls.loops.push({ key, track, ...options }); return true; },
      stopLoop: (key, options) => { calls.stops.push({ key, ...options }); return true; },
    },
  };
}

function run(event, state, seconds, dt = .05) {
  for (let t = 0; t < seconds - 1e-9; t += dt) { state.time += dt; event.update(dt); }
}

test('plano: deterministico pela semente; raridade, garantia e forcagem', () => {
  const a = planGiantWorm({ seedValue: 'x', phase: 10 });
  const b = planGiantWorm({ seedValue: 'x', phase: 10 });
  assert.deepEqual({ ...a, memo: null }, { ...b, memo: null });
  assert.ok(a.speed >= GIANT_WORM.speedRange[0] && a.speed <= GIANT_WORM.speedRange[1]);
  // raridade ~ chance
  let eligible = 0;
  for (let s = 0; s < 400; s++) if (planGiantWorm({ seedValue: `s${s}`, phase: 3 }).eligible) eligible++;
  assert.ok(eligible > 400 * .2 && eligible < 400 * .5, `elegiveis: ${eligible}/400`);
  // garantia: quem nunca viu e chegou a fase 7 e elegivel; quem ja viu, nao necessariamente
  const storage = memoryStorage();
  const never = planGiantWorm({ seedValue: 'azar', phase: 7, storage, chance: 0 });
  assert.equal(never.eligible, true);
  storage.setItem(GIANT_WORM.storageKey, JSON.stringify({ lastPhase: 5, count: 1 }));
  const seen = planGiantWorm({ seedValue: 'azar', phase: 7, storage, chance: 0 });
  assert.equal(seen.eligible, false);
  assert.equal(planGiantWorm({ seedValue: 'azar', phase: 2, chance: 0, forceAt: 3 }).eligible, true);
});

test('estagios: pressagio -> tremor -> passagem -> rastro -> fim, com as pistas e o audio certos', () => {
  const state = makeState();
  const entities = makeEntities();
  const storage = memoryStorage();
  const event = createGiantWormEvent({ state, entities, storage, forceAt: 2, navigatorRef: { vibrate: () => { state.vibrou = true; } } });
  assert.equal(state.giantWorm.stage, 'idle');
  run(event, state, 2.2);
  assert.equal(state.giantWorm.stage, 'omen');
  assert.deepEqual(entities.calls.fx.map(c => c.id), ['giantWormRumble'], 'sub-grave do pressagio toca uma vez, inteiro');
  run(event, state, 6);
  assert.equal(state.giantWorm.backgroundFade, 0, 'no pressagio a camada de organismos do 2D ainda esta la');
  run(event, state, GIANT_WORM.omenSeconds - 6 + .1);
  assert.equal(state.giantWorm.stage, 'tremor');
  assert.deepEqual(entities.calls.fx.map(c => c.id), ['giantWormRumble', 'giantWormSoilBurst']);
  assert.equal(state.vibrou, true, 'vibra no celular');
  state.shake = 0;
  run(event, state, 1);
  assert.ok(state.shake >= .09 && state.shake < .16, `tremor forte na chegada (${state.shake})`);
  assert.ok(state.level.particles.length > 0, 'graos se soltam das plataformas');
  assert.ok(state.level.particles.every(p => p.y <= 500 && p.y >= 480 - 2), 'graos nascem EM CIMA das plataformas visiveis');
  assert.ok(entities.calls.events.some(e => e.kind === 'tremor' && Number.isFinite(e.x)), 'torroes da queda alta via physics-vfx (evento tremor)');
  assert.equal(state.player.facing, -state.giantWorm.dir, 'Miguelito parado olha para onde ela vem');
  run(event, state, GIANT_WORM.tremorSeconds);
  assert.equal(state.giantWorm.stage, 'passage');
  assert.equal(state.giantWorm.seen, true);
  assert.equal(state.giantWorm.musicOn, true, 'o tema vira a musica da fase');
  assert.deepEqual([...new Set(entities.calls.loops.map(c => c.track))], ['giantWormBody', 'giantWormSoilTrickle'], 'loops inteiros do corpo e dos graos');
  assert.ok(JSON.parse(storage.getItem(GIANT_WORM.storageKey)).count === 1, 'garantia registrada');
  const duration = state.giantWorm.stageDuration;
  assert.ok(duration > 100 && duration < 260, `passagem de ${duration.toFixed(0)} s`);
  const loopCallsBefore = entities.calls.loops.length;
  run(event, state, duration / 2);
  assert.ok(state.giantWorm.headProgress > 0 && state.giantWorm.visible === 1);
  assert.ok(state.giantWorm.backgroundFade >= .99, 'a camada do 2D some quando ela entra, nao antes');
  // contrato dos loops biologicos: sustentados a cada quadro, senao somem em 0,6 s
  assert.ok(entities.calls.loops.length - loopCallsBefore > duration / 2 / .05 * 1.9, 'loops sustentados a cada quadro durante a passagem');
  run(event, state, duration / 2 + .2);
  assert.equal(state.giantWorm.stage, 'trail');
  assert.deepEqual(entities.calls.stops.map(c => c.key), ['giant-worm:body', 'giant-worm:soil']);
  assert.ok(state.giantWorm.casts.length >= 6, 'coprolitos no rastro');
  assert.equal(state.giantWorm.musicOn, true, 'a musica nao volta: segue ate a fase acabar');
  run(event, state, GIANT_WORM.trailSeconds + .2);
  assert.equal(state.giantWorm.stage, 'done');
  assert.equal(state.giantWorm.backgroundFade, 0, 'o fundo volta');
});

test('gatilho: solo vivo sustentado (pontuacao >= .6 por 10 s, depois de 25 s de fase)', () => {
  const state = makeState({ score: 1 });
  const event = createGiantWormEvent({ state, entities: makeEntities(), storage: memoryStorage(), seedValue: 'solo-vivo-garantido' });
  // forca elegibilidade pela garantia (nunca viu, fase 10)
  assert.equal(state.giantWorm.eligible, true);
  run(event, state, 24);
  assert.equal(state.giantWorm.stage, 'idle', 'antes de 25 s nada acontece');
  run(event, state, 6);
  assert.equal(state.giantWorm.stage, 'idle', 'ainda sustentando');
  state.level.ecologicalScore = .2;
  run(event, state, 5);
  state.level.ecologicalScore = 1;
  run(event, state, 9);
  assert.equal(state.giantWorm.stage, 'idle', 'queda da pontuacao zera a contagem');
  run(event, state, 1.2);
  assert.equal(state.giantWorm.stage, 'omen');
});

test('fase nao elegivel nunca dispara; pausa congela o evento', () => {
  const storage = memoryStorage();
  storage.setItem(GIANT_WORM.storageKey, JSON.stringify({ lastPhase: 9, count: 3 }));
  let state = makeState({ score: 1 });
  let event = createGiantWormEvent({ state, entities: makeEntities(), storage, seedValue: 'azar-total-1' });
  // procura uma semente nao elegivel
  for (let i = 0; i < 50 && state.giantWorm.eligible; i++) {
    state = makeState({ score: 1 });
    event = createGiantWormEvent({ state, entities: makeEntities(), storage, seedValue: `azar-total-${i}` });
  }
  assert.equal(state.giantWorm.eligible, false);
  run(event, state, 80);
  assert.equal(state.giantWorm.stage, 'idle');

  const paused = makeState();
  const ev = createGiantWormEvent({ paused, state: paused, entities: makeEntities(), storage: memoryStorage(), forceAt: 1 });
  run(ev, paused, 2);
  assert.equal(paused.giantWorm.stage, 'omen');
  paused.gameState = 'paused';
  const t = paused.giantWorm.t;
  run(ev, paused, 5);
  assert.equal(paused.giantWorm.t, t, 'pausado nao avanca');
});
