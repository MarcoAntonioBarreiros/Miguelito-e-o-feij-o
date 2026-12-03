import assert from 'node:assert/strict';
import test from 'node:test';

import { createPhysicsParticles } from '../src/render/physics-particles.js';
import { createPhysicsVfxDirector } from '../src/render/physics-vfx-director.js';

const level = {
  platforms: [{ x: 100, y: 500, w: 300, h: 40 }],
  hazards: [{ x: 600, y: 650, w: 400, h: 50 }],
};

function run(p, seconds, dt = 1 / 60) {
  for (let t = 0; t < seconds; t += dt) p.update(dt);
}

test('torrões caem, batem no topo da plataforma, param e somem', () => {
  const p = createPhysicsParticles();
  p.setLevel(level);
  p.crumbs(250, 500, 12, { power: 1 });
  assert.equal(p.count, 12);
  run(p, 1.2);
  const resting = p.items.filter(i => i.rest > 0);
  assert.ok(resting.length >= 10, `esperava torrões em repouso, veio ${resting.length}`);
  for (const i of resting) assert.ok(Math.abs(i.y - 500) < .01, 'repouso no topo da plataforma');
  run(p, 5);
  assert.equal(p.count, 0, 'torrões somem depois do repouso');
});

test('torrão fora da plataforma continua caindo e é descartado', () => {
  const p = createPhysicsParticles();
  p.setLevel(level);
  p.crumbs(50, 500, 5, { power: 0 });
  run(p, 2.5);
  for (const i of p.items) assert.equal(i.rest, 0, 'nada para pousar fora da plataforma');
  run(p, 5);
  assert.equal(p.count, 0);
});

test('splash: gotas que voltam ao líquido abrem anel na superfície', () => {
  const p = createPhysicsParticles();
  p.setLevel(level);
  p.splash(800, 650, 20, '#a0305f', { liquid: level.hazards[0] });
  const initialRings = p.rings.length;
  assert.equal(initialRings, 1, 'anel do impacto');
  run(p, 2.5);
  assert.equal(p.items.filter(i => i.kind === 'drop').length, 0, 'todas as gotas caíram no líquido');
  // os anéis das gotas somem em .9 s; depois de 2.5 s só pode sobrar os mais recentes
  assert.ok(p.rings.length <= 6);
});

test('esporos grudam na primeira superfície', () => {
  const p = createPhysicsParticles();
  p.setLevel(level);
  p.spores(250, 490, 30, '#8df0a8', { speed: 40, life: 20 });
  run(p, 4);
  const stuck = p.items.filter(i => i.kind === 'spore' && i.stuck);
  assert.ok(stuck.length > 0, 'algum esporo pousou na plataforma');
  for (const s of stuck) assert.ok(s.y <= 500.5 && s.y > 440, `esporo grudado perto do topo: ${s.y}`);
});

test('enxame converge para o alvo e some ao chegar', () => {
  const p = createPhysicsParticles();
  p.setLevel(level);
  const target = () => ({ x: 400, y: 450 });
  p.swarm({ x: 200, y: 450 }, target, 8, '#63ef9d');
  run(p, 1);
  for (const c of p.items) assert.ok(c.x > 200, 'célula avançou para o alvo');
  run(p, 6);
  assert.equal(p.count, 0, 'todas chegaram (ou expiraram)');
});

test('o diretor drena a fila de eventos da simulação', () => {
  const particles = createPhysicsParticles();
  const director = createPhysicsVfxDirector({ particles });
  const state = { level, player: { x: 240, y: 460, w: 32, h: 40 }, vfxEvents: [] };
  state.vfxEvents.push({ kind: 'land', x: 256, y: 500, data: { vy: 500, vx: 0, facing: 1 } });
  state.vfxEvents.push({ kind: 'necroticFall', x: 800, y: 650, data: { liquid: level.hazards[0] } });
  director.update(1 / 60, state);
  assert.equal(state.vfxEvents.length, 0, 'fila esvaziada');
  assert.ok(particles.items.some(i => i.kind === 'crumb'), 'pouso gerou torrões');
  assert.ok(particles.items.some(i => i.kind === 'puff'), 'pouso gerou pó');
  assert.ok(particles.items.filter(i => i.kind === 'drop').length >= 30, 'queda no líquido gerou a coroa de gotas');
  // cuspes tardios chegam depois
  const before = particles.items.filter(i => i.kind === 'drop').length;
  for (let i = 0; i < 40; i++) director.update(1 / 60, state);
  const late = particles.items.filter(i => i.kind === 'drop' && i.age < .2).length;
  assert.ok(late > 0 || particles.items.length !== before, 'gotas tardias agendadas');
});
