// Brotação do exsudato: só da parede da RAIZ. Sobre plataforma de solo (salas
// de túnel) o item aparece como antes, sem brotar.
import assert from 'node:assert/strict';
import test from 'node:test';
import { budSurfaceY, updateExudateBudding, isExudateCollectable, BUD_RELEASE } from '../src/procgen/exudate-budding.js';
import { generateLevel } from '../src/procgen/generator.js';
import { exudateDropletState } from '../src/render/exudate-bud.js';

function world(platforms, exudates) {
  return { cameraX: 0, visibleWorldWidth: 1280, level: { platforms, exudates } };
}

test('brota da raiz logo abaixo', () => {
  const root = { x: 100, y: 400, w: 200, h: 40, type: 'root' };
  const item = { x: 180, y: 370 };
  assert.equal(budSurfaceY(item, { platforms: [root] }), 400);
});

test('NAO brota de plataforma de solo: aparece como antes e ja e coletavel', () => {
  const soil = { x: 100, y: 400, w: 200, h: 40, type: 'soil' };
  const item = { x: 180, y: 370 };
  assert.equal(budSurfaceY(item, { platforms: [soil] }), null);
  const state = world([soil], [item]);
  updateExudateBudding(state, 1 / 60);
  assert.equal(item.bud, null, 'sem parede de raiz: sem brotacao');
  assert.equal(isExudateCollectable(item), true);
});

test('item que conhece a propria plataforma: so brota se ela for raiz', () => {
  const soil = { x: 100, y: 400, w: 200, h: 40, type: 'soil' };
  const root = { x: 100, y: 400, w: 200, h: 40, type: 'root' };
  assert.equal(budSurfaceY({ x: 180, y: 370, platform: soil }, { platforms: [soil] }), null);
  assert.equal(budSurfaceY({ x: 180, y: 370, platform: root }, { platforms: [root] }), 400);
});

test('na raiz, a gota so e coletavel depois de romper', () => {
  const root = { x: 100, y: 400, w: 200, h: 40, type: 'root' };
  const item = { x: 180, y: 370 };
  const state = world([root], [item]);
  updateExudateBudding(state, 1 / 60);
  // em vista: ja saiu de pendente para o atraso inicial (negativo), e brota
  assert.ok(Number.isFinite(item.bud) && item.bud < 0);
  assert.equal(isExudateCollectable(item), false, 'presa a parede: ainda nao coleta');
  for (let i = 0; i < 60; i++) updateExudateBudding(state, 1 / 60);
  assert.ok(Number.isFinite(item.bud));
  item.bud = BUD_RELEASE - .01;
  assert.equal(isExudateCollectable(item), false);
  item.bud = BUD_RELEASE;
  assert.equal(isExudateCollectable(item), true);
});

test('raiz que cede (fase 5) leva o broto junto: superficie ao vivo, gota presa acompanha, gota solta volta ao repouso', () => {
  const root = { x: 100, y: 400, w: 200, h: 40, type: 'root', rootBaseY: 400 };
  const item = { x: 180, y: 370, platform: root };
  const state = world([root], [item]);
  updateExudateBudding(state, 1 / 60);
  assert.equal(item.budSurfaceY, 400);
  // o pedunculo esta crescendo (p ~ .5) quando a raiz afunda 30 px
  item.bud = .5;
  const antes = exudateDropletState(item, 0);
  root.y = 430;
  updateExudateBudding(state, 1 / 60);
  assert.equal(item.budSurfaceY, 430, 'superficie segue a raiz');
  const depois = exudateDropletState(item, 0);
  // (o update avancou p em 1/144: tolerancia de 1 px)
  assert.ok(Math.abs((depois.y - antes.y) - 30) < 1, `gota presa desce com a raiz (${(depois.y - antes.y).toFixed(1)}px)`);
  // ja solta e boiando: volta ao repouso do item (posicao de coleta)
  item.bud = 1;
  updateExudateBudding(state, 1 / 60);
  assert.equal(exudateDropletState(item, 0).y, item.y + Math.sin(0) * 7);
});

test('30 fases geradas: nenhum exsudato brota de plataforma de solo', () => {
  let total = 0, fromSoil = 0;
  for (let i = 0; i < 30; i++) {
    const level = generateLevel(`brotacao-${i}`, {});
    for (const item of level.exudates || []) {
      total++;
      const y = budSurfaceY(item, level);
      if (y === null) continue;
      const platform = (level.platforms || []).find(p => p.y === y && item.x >= p.x - 4 && item.x <= p.x + p.w + 4);
      if (platform && platform.type !== 'root') fromSoil++;
    }
  }
  assert.ok(total > 0);
  assert.equal(fromSoil, 0);
});
