// Fogos iridescentes em reação em cadeia
// =======================================
//
// Inspirado nos dois espetáculos de referência que o Marco mandou (3/12):
// padrões diferentes por estouro (crisântemo, espiral galáctica, salgueiro,
// anel inclinado, crossette, flor polar), paletas por família de matiz com
// desvio de cor ao longo da vida (iridescência), cintilação, cauda afilada
// com histórico de posições, núcleo branco incandescente, onda de choque, e
// SEMENTES: alguns pontos maiores que, ao fim do voo, detonam a geração
// seguinte com outra paleta e outro padrão — fogos nascendo de fogos.
//
// Unidades do mundo (px, segundos). Desenho em composição aditiva ('lighter')
// na camada de luz. Tudo transitório; nada toca o terreno.

import { drawGlow } from './glow-sprite.js';

const TAU = Math.PI * 2;
const MAX = 2200;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = arr => arr[(Math.random() * arr.length) | 0];
const HIST = 7;

// Famílias de matiz (graus). `prism` mistura todas.
export const FIREWORK_PALETTES = Object.freeze({
  sun: [46, 54, 38, 60],
  tide: [188, 198, 174, 210],
  plasma: [315, 295, 332, 275],
  lime: [88, 108, 72, 132],
  coral: [350, 18, 36, 330],
  violet: [262, 235, 290, 205],
  prism: [48, 188, 315, 95, 265, 18],
});
const PALETTE_NAMES = Object.keys(FIREWORK_PALETTES);
const PATTERNS = ['chrys', 'spiral', 'willow', 'ring', 'crossette', 'flower'];

function different(list, current) {
  if (list.length < 2) return list[0];
  let v = pick(list);
  while (v === current) v = pick(list);
  return v;
}

function hsl(h, l = 70) { return `hsl(${((h % 360) + 360) % 360 | 0},100%,${l}%)`; }

export function createFireworks() {
  const items = [];
  const waves = [];   // ondas de choque

  function push(p) {
    if (items.length >= MAX) return null;
    items.push(p);
    return p;
  }

  // Detona um estouro em (x, y). `gen` 0 = o primeiro; `generations` quantas
  // no total; `scale` tamanho (1 ≈ raio de ~70 px no jogo).
  function detonate(x, y, { gen = 0, generations = 3, palette = null, pattern = null, scale = 1, spin = 1 } = {}) {
    const paletteName = palette && FIREWORK_PALETTES[palette] ? palette : pick(PALETTE_NAMES);
    const hues = FIREWORK_PALETTES[paletteName];
    const shape = pattern && PATTERNS.includes(pattern) ? pattern : pick(PATTERNS);
    const k = scale * (gen === 0 ? 1 : gen === 1 ? .68 : .48);
    const primary = pick(hues);
    waves.push({ x, y, hue: primary, r: 3, max: (60 + Math.random() * 30) * k, a: .75 });

    const base = gen === 0 ? 38 : gen === 1 ? 24 : 14;
    const count = Math.min(base, Math.max(0, MAX - items.length - 8));
    const tiltX = rand(-.55, .55), rot = Math.random() * TAU;
    const petals = pick([5, 6, 8]);
    const dir = spin * (Math.random() < .5 ? -1 : 1);
    // iridescencia: a matiz varia com o ANGULO do estouro (um arco-iris em
    // volta) e continua girando no tempo; cada familia so da o ponto de partida
    const hueBase = pick(hues), hueSpread = rand(70, 150) * dir;
    const hueOf = (i, t) => hueBase + t * hueSpread + rand(-6, 6);
    const drift = rand(35, 95) * (Math.random() < .5 ? -1 : 1);

    for (let i = 0; i < count; i++) {
      const t = i / count;
      const ang = t * TAU + rand(-.04, .04);
      let vx = 0, vy = 0, drag = .1, gravity = 120, life = rand(.9, 1.35) * (.6 + .4 * k), size = rand(1.3, 1.9) * (.7 + .3 * k);
      let behavior = 'normal', spinRate = 0, twinkle = false, hueShift = drift;
      if (shape === 'chrys') {
        const v = rand(40, 150) * k;
        vx = Math.cos(ang) * v; vy = Math.sin(ang) * v;
      } else if (shape === 'spiral') {
        const arm = i % 3;
        const a2 = ang + arm * TAU / 3;
        const v = (45 + t * 95) * k;
        vx = Math.cos(a2) * v; vy = Math.sin(a2) * v;
        behavior = 'swirl'; spinRate = dir * rand(2.8, 4.2); gravity = 40; drag = .18; hueShift = drift * 1.6;
      } else if (shape === 'willow') {
        const v = rand(35, 110) * k;
        vx = Math.cos(ang) * v; vy = Math.sin(ang) * v - 25 * k;
        gravity = 230; drag = .22; life = rand(1.4, 2) * (.6 + .4 * k); twinkle = true;
      } else if (shape === 'ring') {
        const r = (105 + rand(-6, 6)) * k;
        const x3 = Math.cos(ang) * r, y3 = Math.sin(ang) * r * Math.cos(tiltX);
        vx = x3 * Math.cos(rot) - y3 * Math.sin(rot);
        vy = x3 * Math.sin(rot) + y3 * Math.cos(rot);
        drag = .14; gravity = 70; twinkle = true;
      } else if (shape === 'crossette') {
        if (i > count * .4) continue;
        const v = rand(85, 130) * k;
        vx = Math.cos(ang) * v; vy = Math.sin(ang) * v;
        behavior = 'crossette'; size *= 1.25; drag = .16; gravity = 90; life = rand(.75, 1) * (.6 + .4 * k);
      } else if (shape === 'flower') {
        const m = .38 + .62 * Math.abs(Math.cos(petals * ang * .5));
        const v = (120 * m + rand(0, 12)) * k;
        vx = Math.cos(ang) * v; vy = Math.sin(ang) * v;
        drag = .12; gravity = 80; twinkle = true;
      }
      push({
        x, y, vx, vy, hue: hueOf(i, t), hueShift, size, life, maxLife: life, drag, gravity, behavior, spinRate, twinkle,
        seed: false, gen, split: false, hist: [], phase: Math.random() * TAU, age: 0,
      });
    }

    // sementes: detonam a próxima geração com outra paleta e outro padrão
    const next = gen + 1;
    if (next < generations) {
      const seeds = gen === 0 ? 3 + (Math.random() * 3 | 0) : 2 + (Math.random() * 2 | 0);
      const off = Math.random() * TAU;
      for (let s = 0; s < seeds; s++) {
        const nextPalette = different(PALETTE_NAMES, paletteName);
        const nextPattern = different(PATTERNS, shape);
        const a = off + s / seeds * TAU + rand(-.22, .22);
        const v = (gen === 0 ? rand(95, 150) : rand(70, 105)) * scale;
        push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 25, hue: FIREWORK_PALETTES[nextPalette][0], hueShift: 0,
          size: gen === 0 ? 2.6 : 2.1, life: gen === 0 ? rand(.45, .75) : rand(.35, .6), maxLife: 0, drag: .22, gravity: 100,
          behavior: 'normal', spinRate: 0, twinkle: false, seed: true, gen: next, generations, nextPalette, nextPattern, scale,
          split: false, hist: [], phase: Math.random() * TAU, age: 0,
        });
        items[items.length - 1].maxLife = items[items.length - 1].life;
      }
    }
  }

  function update(dt) {
    if (!items.length && !waves.length) return;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      p.age += dt;
      p.life -= dt;
      p.hist.push(p.x, p.y);
      if (p.hist.length > HIST * 2) p.hist.splice(0, 2);
      if (p.behavior === 'swirl') {
        const a = p.spinRate * dt, c = Math.cos(a), s = Math.sin(a);
        const vx = p.vx * c - p.vy * s, vy = p.vx * s + p.vy * c;
        p.vx = vx; p.vy = vy;
      } else if (p.behavior === 'crossette' && !p.split && p.age > p.maxLife * .48) {
        p.split = true;
        const baseAngle = Math.atan2(p.vy, p.vx), hue = p.hue + 145;
        for (let q = 0; q < 4; q++) {
          const a = baseAngle + q * Math.PI / 2 + Math.PI / 4, v = rand(55, 85);
          push({ x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, hue, hueShift: 0, size: p.size * .8, life: rand(.5, .75), maxLife: .6, drag: .14, gravity: 90, behavior: 'normal', spinRate: 0, twinkle: true, seed: false, gen: p.gen, split: true, hist: [], phase: Math.random() * TAU, age: 0 });
        }
        items.splice(i, 1);
        continue;
      }
      const d = Math.pow(p.drag, dt);
      p.vx *= d; p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.hue += p.hueShift * dt;
      if (p.life <= 0) {
        if (p.seed) detonate(p.x, p.y, { gen: p.gen, generations: p.generations, palette: p.nextPalette, pattern: p.nextPattern, scale: p.scale });
        items.splice(i, 1);
      }
    }
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.r += (w.max - w.r) * Math.min(1, 9 * dt);
      w.a *= Math.pow(.0003, dt);
      if (w.a < .02) waves.splice(i, 1);
    }
  }

  function render(ctx, cameraX = 0) {
    if (!items.length && !waves.length) return;
    ctx.save();
    ctx.translate(-cameraX, 0);
    // sem composicao aditiva: a camada de luz do jogo ja recebe bloom, e o
    // aditivo em cima dela estourava tudo em branco (teste do Marco, 3/12)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const w of waves) {
      ctx.globalAlpha = w.a * .45;
      ctx.strokeStyle = hsl(w.hue, 70);
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, TAU); ctx.stroke();
    }
    for (const p of items) {
      const raw = Math.max(0, p.life / p.maxLife);
      const alpha = p.twinkle ? raw * (.55 + .45 * Math.sin(p.age * 24 + p.phase)) : Math.min(1, raw * 1.35);
      if (alpha <= .01) continue;
      // cor saturada: claridade media, nunca perto do branco
      const light = p.seed ? 70 : 62 + 6 * Math.sin(p.age * 9 + p.phase);
      const color = hsl(p.hue, light);
      // cauda afilada e iridescente: a matiz muda ao longo da cauda (a faixa
      // distante ja e de outra cor), fraca longe e forte perto da cabeca
      const n = p.hist.length / 2;
      if (n > 2) {
        const mid = Math.max(1, Math.floor(n * .45));
        ctx.strokeStyle = hsl(p.hue - 48, light);
        ctx.globalAlpha = alpha * .3; ctx.lineWidth = Math.max(.5, p.size * .32);
        ctx.beginPath(); ctx.moveTo(p.hist[0], p.hist[1]);
        for (let j = 1; j <= mid; j++) ctx.lineTo(p.hist[j * 2], p.hist[j * 2 + 1]);
        ctx.stroke();
        ctx.strokeStyle = hsl(p.hue - 18, light);
        ctx.globalAlpha = alpha * .8; ctx.lineWidth = Math.max(.6, p.size * (p.seed ? .7 : .45));
        ctx.beginPath(); ctx.moveTo(p.hist[mid * 2], p.hist[mid * 2 + 1]);
        for (let j = mid + 1; j < n; j++) ctx.lineTo(p.hist[j * 2], p.hist[j * 2 + 1]);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      // halo discreto e colorido + nucleo claro da MESMA matiz (nao branco)
      const pulse = p.seed ? 1.15 + Math.sin(p.age * 30) * .15 : 1;
      ctx.globalAlpha = alpha * .75;
      drawGlow(ctx, p.x, p.y, p.size * (p.seed ? 3.6 : 3.3) * pulse, color, .7);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = hsl(p.hue + 12, 82);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.seed ? .7 : .5), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function clear() { items.length = 0; waves.length = 0; }

  return {
    detonate, update, render, clear,
    get count() { return items.length; },
    get items() { return items; },
  };
}

export const fireworks = createFireworks();
