// Desenho do exsudato: gota boiando e a brotação dela
// ====================================================
//
// Lê `item.bud` (procgen/exudate-budding.js) e desenha o estágio correspondente:
//
//   p < 0            ainda nada (atraso escalonado)
//   0   .. .18       a parede da raiz incha num ponto
//   .18 .. .62       um pedúnculo sobe, com a ponta inchando até virar gota
//   .62 .. .82       o pedúnculo afina e estrangula logo abaixo da gota
//   .82 .. 1         a gota solta, sobe ao ponto de repouso e começa a boiar;
//                    o pedúnculo recua para a parede
//   null / 1         gota boiando (o visual de sempre, 22 % menor)
//
// `exudateDropletState` é a mesma conta para quem precisa saber onde e com que
// força a gota está (a iluminação): o desenho e a luz nunca discordam.

import { drawGlow } from './glow-sprite.js';
import { budProgress } from '../procgen/exudate-budding.js';

export const EXUDATE_RADIUS = 6.2;      // era 8
const RING_RADIUS = 11;                 // era 14
const GLOW_RADIUS = 18;                 // era 23
const GLOW_STOPS = Object.freeze({ stops: [[0, .7], [.3, .38], [.6, .12], [1, 0]] });
const TAU = Math.PI * 2;

const clamp01 = v => Math.max(0, Math.min(1, v));
const smooth = t => t * t * (3 - 2 * t);
const easeOut = t => 1 - (1 - t) * (1 - t);
const lerp = (a, b, t) => a + (b - a) * t;

// Estado geométrico da gota num instante. `visible` falso = não desenhar nada.
export function exudateDropletState(item, time, index = 0) {
  const p = budProgress(item);
  const bob = Math.sin(time * 2 + index) * 7;
  if (p === null || p >= 1) {
    return { visible: true, x: item.x, y: item.y + bob, r: EXUDATE_RADIUS, light: 1, p: 1 };
  }
  if (p <= 0) return { visible: false, x: item.x, y: item.y, r: 0, light: 0, p };
  const surfaceY = Number.isFinite(item.budSurfaceY) ? item.budSurfaceY : item.y + 30;
  // Repouso do broto acompanha a parede: se a raiz cedeu desde que o item
  // nasceu, o pedúnculo e a gota presa descem junto; só a gota SOLTA sobe ao
  // repouso do item (item.y), que é a posição de coleta.
  const sag = Number.isFinite(item.budSurfaceBaseY) ? surfaceY - item.budSurfaceBaseY : 0;
  const restY = item.y + sag;
  const grow = easeOut(clamp01((p - .18) / .44));
  const release = clamp01((p - .82) / .18);
  const r = lerp(1.6, EXUDATE_RADIUS, grow);
  // A ponta sobe até um pouco ABAIXO do repouso; ao soltar, a gota termina a subida.
  const tipY = lerp(surfaceY - 4, restY + 5, grow);
  const y = lerp(tipY, item.y, easeOut(release)) + bob * smooth(release);
  const light = .25 + .45 * grow + .3 * release;
  return { visible: true, x: item.x, y, r, light, p };
}

function drawDroplet(ctx, x, y, r, light, stretch = 0) {
  if (!drawGlow(ctx, x, y, GLOW_RADIUS * (r / EXUDATE_RADIUS), '#b7f36b', light, GLOW_STOPS)) {
    ctx.shadowBlur = 14 * light;
    ctx.shadowColor = '#b7f36b';
  }
  ctx.fillStyle = '#cfff88';
  ctx.beginPath();
  if (stretch > 0) ctx.ellipse(x, y, r * (1 - .12 * stretch), r * (1 + .18 * stretch), 0, 0, TAU);
  else ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.shadowBlur = 0;
}

function drawStalk(ctx, item, state, time, index) {
  // Tudo nasce DENTRO da parede: a geometria começa abaixo da linha da raiz e
  // só o que está acima dela aparece. Assim o inchaço é uma cúpula da própria
  // parede e o pedúnculo emerge da superfície, em vez de sentar em cima dela.
  // A raiz é desenhada com a borda arredondada ~3 px abaixo de platform.y: o
  // recorte entra esses px na parede para a base não ficar no ar.
  const surfaceY = Number.isFinite(item.budSurfaceY) ? item.budSurfaceY : item.y + 30;
  ctx.save();
  ctx.beginPath();
  ctx.rect(item.x - 40, surfaceY - 120, 80, 124);
  ctx.clip();
  drawStalkClipped(ctx, item, state, time, index, surfaceY);
  ctx.restore();
}

function drawStalkClipped(ctx, item, state, time, index, surfaceY) {
  const p = state.p;
  const swell = smooth(clamp01(p / .18));
  const grow = easeOut(clamp01((p - .18) / .44));
  const thin = smooth(clamp01((p - .62) / .2));
  const release = clamp01((p - .82) / .18);
  const x = item.x;

  // Inchaço da parede: cresce no começo, some quando o pedúnculo recua.
  const bump = swell * (1 - easeOut(release));
  if (bump > 0) {
    ctx.fillStyle = 'rgba(186,230,120,.5)';
    ctx.strokeStyle = 'rgba(110,170,62,.5)';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.ellipse(x, surfaceY + 3, 6 * bump, 4.5 * bump, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  if (grow <= 0) return;

  // Topo do pedúnculo: cola na gota enquanto cresce; ao afinar, estrangula e
  // desce um pouco; ao soltar, recua até a parede.
  const attachedTop = state.y + state.r * .7;
  const retreat = Math.max(thin * .35, easeOut(release));
  const topY = lerp(attachedTop, surfaceY, retreat);
  const length = surfaceY - topY;
  if (length < 1.5) return;
  // Base enterrada e alargada: o que se vê acima da linha é o pedúnculo saindo.
  const baseY = surfaceY + 8;

  // Pedúnculo fino: a gota é o que brilha, o pedúnculo é só o fio que a segura.
  const baseHalf = 2.6 * swell * (1 - .75 * thin) * (1 - release);
  const topHalf = Math.max(0, (state.r * .38 * (1 - thin) + .35) * (1 - release));
  const sway = Math.sin(time * 2.2 + index) * 2.2 * grow;
  const midY = (surfaceY + topY) / 2;
  const midHalf = (baseHalf + topHalf) * .5;

  ctx.fillStyle = 'rgba(176,224,112,.5)';
  ctx.strokeStyle = 'rgba(110,170,62,.5)';
  ctx.lineWidth = .8;
  ctx.beginPath();
  ctx.moveTo(x - baseHalf * 1.8, baseY);
  ctx.quadraticCurveTo(x + sway - midHalf, midY, x - topHalf, topY);
  ctx.lineTo(x + topHalf, topY);
  ctx.quadraticCurveTo(x + sway + midHalf, midY, x + baseHalf * 1.8, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export function drawExudate(ctx, item, time, index = 0) {
  const state = exudateDropletState(item, time, index);
  if (!state.visible) return;
  if (state.p < 1) {
    drawStalk(ctx, item, state, time, index);
    const thin = smooth(clamp01((state.p - .62) / .2));
    const release = clamp01((state.p - .82) / .18);
    drawDroplet(ctx, state.x, state.y, state.r, state.light, thin * (1 - release));
    return;
  }
  drawDroplet(ctx, state.x, state.y, state.r, 1);
  ctx.strokeStyle = 'rgba(183,243,107,.5)';
  ctx.beginPath();
  ctx.arc(state.x, state.y, RING_RADIUS + Math.sin(time * 3 + index) * 1.6, 0, TAU);
  ctx.stroke();
}
