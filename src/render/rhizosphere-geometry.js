// GEOMETRIA DA RIZOSFERA — só desenho
// ===================================
//
// Troca a cara de "blocos de videogame" por paisagem de solo, seguindo o
// protótipo de referência (drawSolids / buildSolidSprite / drawVerticalRoot /
// drawHorizontalRoot):
//
// · plataforma de solo = topo de uma massa contínua que desce até o fundo da
//   tela, com parede irregular; o vão entre duas massas vira barranco;
// · plataforma de raiz = agregado de rizobainha (solo preso à raiz por pelos,
//   mucilagem e exsudatos) com a raiz lateral visível correndo pela borda de
//   cima; a lateral sai, fina e sinuosa, da raiz principal mais próxima;
// · raízes principais descem da superfície (colo da cinemática final), cada
//   uma com um feijoeiro no colo;
// · faixa de solo entre a superfície e a caverna (teto).
//
// Nada aqui é lido pela física, pelo gerador ou pelos validadores: o colisor
// continua sendo o retângulo da plataforma. Por isso a borda de cima de toda
// forma desenhada fica exatamente em `platform.y` — é onde o pé pousa.
//
// As texturas (células da raiz, agregados/poros/grãos do solo) são as do
// autor e chegam prontas por `painters`; este módulo só decide a forma.

import { drawBeanPlant } from './bean-plant-visual.js';
import { drawRootTube, growPlantRoots, seededRandom } from './root-architecture.js';
import { GEOMETRY_ENABLED } from './geometry-preference.js';
import { FINAL_ROOT_COLLAR_OFFSET, FINAL_ROOT_SCALE } from './final-root-visual.js';
import {
  LINK_ROOT_PALETTE, MUTED_ROOT_PALETTE, ROOT_PALETTE, clamp, paintRootCondition, paintRootTissue, pseudo, setTissueCull,
} from './root-tissue.js';

const TAU = Math.PI * 2;

function hash2(x, y) {
  return Math.abs((Math.round(x) * 73856093) ^ (Math.round(y) * 19349663)) + 1;
}

// Curva suave passando pelos pontos médios (smoothPath do protótipo). Pontos
// consecutivos na mesma altura produzem trecho reto — é assim que o topo
// pisável fica plano.
function traceSmooth(ctx, points) {
  const n = points.length;
  ctx.beginPath();
  ctx.moveTo((points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2);
  for (let i = 1; i <= n; i++) {
    const p = points[i % n];
    const q = points[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}

export function geometryEnabled() {
  return GEOMETRY_ENABLED;
}

// Linha de baixo do teto desenhada neste quadro (mundo), para a luz ficar
// por trás da camada de solo. null quando não há teto.
let currentCeiling = null;
export function currentCeilingLine() {
  return currentCeiling;
}

// Espessura da raiz visível sobre um bloco 'root' (14–20 px).
export function rootBandThickness(platform) {
  return clamp((platform?.h || 56) * .28, 14, 20);
}

// RETÂNGULO VISUAL DA RAIZ
// Efeitos que "caem na raiz" (nódulos, galhas, Ralstonia, estado de saúde)
// calculam posição como `root.y + fração * root.h`. Com a rizobainha, a raiz é
// só a faixa de cima do bloco: estes dois helpers levam essas contas para a raiz
// visível. Só para desenho — física e sistemas continuam lendo a plataforma.
export function visibleRootRect(platform) {
  if (!GEOMETRY_ENABLED || !platform || platform.type === 'soil') return platform;
  const band = rootBandThickness(platform);
  if (!(platform.h > band)) return platform;
  const rect = Object.create(platform);
  rect.h = band;
  return rect;
}

export function rootEffectY(platform, y) {
  if (!GEOMETRY_ENABLED || !platform || platform.type === 'soil' || !(platform.h > 0)) return y;
  const band = rootBandThickness(platform);
  if (y <= platform.y || y >= platform.y + platform.h + 40) return y;
  const depth = Math.min(y - platform.y, platform.h);
  return platform.y + depth * band / platform.h + Math.max(0, y - platform.y - platform.h);
}

// Folga entre o topo das plataformas e o teto desenhado. O pulo simples sobe
// ~96 px e o Miguelito tem 48: 230 deixa a cabeça sempre longe da faixa.
const CEILING_CLEARANCE = 230;
const DOUBLE_JUMP_EXTRA = 140;
// Alcance horizontal de cada plataforma na altura do teto: cobre o vão que o
// jogador atravessa pulando a partir dela.
const CEILING_REACH = 300;
const CEILING_STEP = 36;
// Espaço livre mínimo acima de uma plataforma que está embaixo de outra massa.
const UNDER_HEADROOM = 170;

// Superfície mínima acima do teto: a faixa de solo tem pelo menos 40 px
// (topLimit) e o relevo do teto oscila ~16 px.
const SURFACE_HEADROOM = 70;

// SUPERFÍCIE DA FASE (colo das plantas). Parte do colo da raiz-objetivo, mas
// sobe o quanto for preciso para o teto ficar a `clearance` do bloco mais alto
// — os blocos nunca descem. Calculada uma vez por fase (e por alcance de pulo),
// para não se mexer quando blocos crescem. Grava `goal.collarY`, e a raiz final
// e a cinemática acompanham.
export function rhizosphereSurfaceY(level, unlocks) {
  const goal = level?.goal;
  if (!goal || !Number.isFinite(Number(goal.y))) return null;
  const clearance = CEILING_CLEARANCE + (unlocks?.doubleJump ? DOUBLE_JUMP_EXTRA : 0);
  const memo = level.rhizosphereSurface;
  if (memo && memo.clearance === clearance) return memo.y;
  let top = Infinity;
  for (const platform of level.platforms || []) {
    if (platform.mycorrhizaStructure || platform.azospirillumStructure) continue;
    top = Math.min(top, Number(platform.y));
  }
  const base = Number(goal.y) + FINAL_ROOT_COLLAR_OFFSET;
  const y = Number.isFinite(top) ? Math.min(base, top - clearance - SURFACE_HEADROOM) : base;
  level.rhizosphereSurface = { clearance, y };
  goal.collarY = y;
  return y;
}

export function createRhizosphereGeometry({ state, painters }) {
  const { paintSoilTexture, soilPalette, rootPalette } = painters;

  // CACHE DO QUE NÃO SE MEXE
  // Solo, teto, torrões e o corpo das raízes são desenhados pelo mesmo código
  // procedural, UMA vez, numa tela em memória (2× a escala da câmera, para não
  // perder nitidez) e depois só copiados. O que anima — pelos balançando,
  // radicelas do teto, plantas, estado de saúde da raiz, brilho do objetivo —
  // continua sendo desenhado a cada quadro. Sem DOM (testes), desenha direto.
  const drawCache = new Map();
  let cacheFrame = 0;
  const CACHE_MAX_ENTRIES = 320;
  const CACHE_REPAINT_BUDGET = 3;
  let repaintsThisFrame = 0;
  const canCache = typeof document !== 'undefined' && typeof document.createElement === 'function';

  function cached(ctx, key, box, paint) {
    if (!canCache || typeof ctx.getTransform !== 'function') { paint(ctx); return; }
    const m = ctx.getTransform();
    // Escala do cache: 1x a da camera (antes 2x). Com 2x cada copia era uma
    // REDUCAO de imagem grande em suavizacao alta, refeita a cada quadro: no
    // notebook de teste (Intel Arc) isso sozinho levava o quadro de ~17 para
    // ~38 fps. Em 1x a copia e praticamente 1:1 e a nitidez fica a mesma.
    // O painel experimental ("Teste de custo") ainda deixa voltar ao 2x/alta.
    const tune = globalThis.__terrenoCache;
    // Qualidade em meios passos (1, 1,5, 2…) com histerese: a imagem guardada
    // so e refeita quando o zoom PASSA dela (perderia nitidez) ou quando fica
    // um passo inteiro acima do necessario (reducao cara). Antes eram quartos
    // de passo sem histerese: a descida do tunel, o botao de zoom e a camera
    // da cinematica atravessavam 3–4 degraus e cada degrau repintava TODAS as
    // raizes visiveis no mesmo quadro (medido: 443 repinturas em 543 quadros
    // na fase 1, picos de 150–280 ms). O desenho em si nao muda: mesmas
    // funcoes, mesmas seeds; so a frequencia de rasterizacao.
    const qNeeded = Math.ceil(Math.max(1, Math.hypot(m.a, m.b)) * (tune?.scale ?? 1) * 2) / 2;
    let entry = drawCache.get(key);
    // Na cinemática do fim de fase (finalRootPulse existe enquanto ela roda)
    // a imagem guardada com resolução de sobra serve até o fim do afastamento.
    const finale = state.level?.finalRootPulse !== undefined;
    const stale = !entry || entry.q < qNeeded || (!finale && entry.q > qNeeded + .5);
    // Repinturas por mudanca de zoom sao distribuidas em varios quadros
    // (CACHE_REPAINT_BUDGET por quadro); enquanto nao chega a vez, a imagem
    // antiga e usada escalada. Entrada nova (chunk entrando em cena) pinta
    // sempre: nao ha o que mostrar no lugar.
    if (stale && (!entry || repaintsThisFrame < CACHE_REPAINT_BUDGET)) {
      const q = qNeeded;
      const cw = Math.max(1, Math.ceil(box.w * q));
      const ch = Math.max(1, Math.ceil(box.h * q));
      if (cw * ch > 12e6) { paint(ctx); return; }
      if (entry) repaintsThisFrame++;
      const canvas = entry?.canvas || document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const g = canvas.getContext('2d');
      g.setTransform(q, 0, 0, q, -box.x * q, -box.y * q);
      paint(g);
      entry = { canvas, q, x: box.x, y: box.y, w: cw / q, h: ch / q };
      drawCache.set(key, entry);
    }
    entry.frame = cacheFrame;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = tune?.smoothing ?? 'low';
    ctx.drawImage(entry.canvas, entry.x, entry.y, entry.w, entry.h);
    ctx.restore();
  }

  function trimCache() {
    if (drawCache.size <= CACHE_MAX_ENTRIES) return;
    const old = [...drawCache.entries()].filter(([, e]) => e.frame !== cacheFrame).sort((a, b) => a[1].frame - b[1].frame);
    for (const [key] of old.slice(0, drawCache.size - CACHE_MAX_ENTRIES)) drawCache.delete(key);
  }

  const FULL_VIEW = Object.freeze({ left: -1e9, right: 1e9, top: -1e9, bottom: 1e9 });

  function solidPlatforms() {
    return (state.level?.platforms || []).filter(platform => !(
      platform.mycorrhizaStructure
      || platform.azospirillumStructure
      || (platform.recovery && state.recoveryPlatformsDisabled)
    ));
  }

  // ---------------------------------------------------------------- teto ----

  function ceilingClearance() {
    const unlocks = state.campaign?.unlocks || {};
    return CEILING_CLEARANCE + (unlocks.doubleJump ? DOUBLE_JUMP_EXTRA : 0);
  }

  // Linha de baixo do teto em x. Depende só das plataformas (nunca da câmera),
  // então não "nada" quando a câmera anda.
  // Tunel baixo (low-tunnels.js): o teto desce ate a base do bloco pendurado.
  // Dentro do bloco a linha e exatamente a base (o que se ve e o que colide);
  // nas pontas sobe suave em TUNNEL_RAMP px.
  const TUNNEL_RAMP = 54;
  function ceilingDrops() {
    return state.level?.ceilingDrops || [];
  }
  function tunnelDepthAt(x, y) {
    let out = y;
    for (const d of ceilingDrops()) {
      const left = d.x;
      const right = d.x + d.w;
      if (x < left - TUNNEL_RAMP || x > right + TUNNEL_RAMP) continue;
      const bottom = d.y + d.h + Math.sin(x * .05) * 2;
      const edge = x < left ? (x - (left - TUNNEL_RAMP)) / TUNNEL_RAMP
        : x > right ? ((right + TUNNEL_RAMP) - x) / TUNNEL_RAMP : 1;
      const k = edge * edge * (3 - 2 * edge);
      out = Math.max(out, out + (bottom - out) * k);
    }
    return out;
  }
  function dropsKey(x0, x1) {
    return ceilingDrops()
      .filter(d => d.x + d.w + TUNNEL_RAMP > x0 && d.x - TUNNEL_RAMP < x1)
      .map(d => `${Math.round(d.x)}x${Math.round(d.y + d.h)}`)
      .join(',');
  }

  function ceilingLineAt(x, platforms, clearance, topLimit) {
    let best = Infinity;
    let nearest = null;
    let nearestDistance = Infinity;
    for (const platform of platforms) {
      const left = platform.x - CEILING_REACH;
      const right = platform.x + platform.w + CEILING_REACH;
      const distance = Math.max(left - x, x - right, 0);
      if (distance < nearestDistance) { nearest = platform; nearestDistance = distance; }
      if (x < left || x > right) continue;
      // Some suave nas pontas do alcance, para o teto não fazer degrau.
      const edge = Math.min(x - left, right - x);
      const lift = edge < 120 ? (120 - edge) * .55 : 0;
      best = Math.min(best, platform.y - clearance - lift);
    }
    // Fora do alcance de qualquer plataforma (antes do começo, depois do fim),
    // o teto continua na altura da mais próxima: a superfície não fica sem solo.
    if (!Number.isFinite(best) && nearest) best = nearest.y - clearance - 66;
    if (!Number.isFinite(best)) return null;
    const bump = (pseudo(hash2(Math.floor(x / CEILING_STEP), 7), 3) - .5) * 14 + Math.sin(x * .013) * 9;
    return tunnelDepthAt(x, Math.max(topLimit, best + bump));
  }

  // A faixa vai da superfície (linha do colo) até a linha do teto. Acima da
  // superfície fica o céu da cinemática final, que ela nunca cobre.
  function ceilingLine(x0, x1, platforms, clearance, topLimit) {
    const first = Math.floor((x0 - 60) / CEILING_STEP);
    const last = Math.ceil((x1 + 60) / CEILING_STEP);
    const line = [];
    for (let i = first; i <= last; i++) {
      const x = i * CEILING_STEP;
      const y = ceilingLineAt(x, platforms, clearance, topLimit);
      if (y !== null) line.push([x, y]);
    }
    // quinas do tunel: pontos exatos nas bordas do bloco, para a face de baixo
    // nao arredondar para dentro do vao
    const extra = [];
    for (const d of ceilingDrops()) {
      for (const x of [d.x - TUNNEL_RAMP, d.x - TUNNEL_RAMP / 2, d.x, d.x + 8, d.x + d.w - 8, d.x + d.w, d.x + d.w + TUNNEL_RAMP / 2, d.x + d.w + TUNNEL_RAMP]) {
        if (x < first * CEILING_STEP || x > last * CEILING_STEP) continue;
        const y = ceilingLineAt(x, platforms, clearance, topLimit);
        if (y !== null) extra.push([x, y]);
      }
    }
    if (extra.length) {
      line.push(...extra);
      line.sort((a, b) => a[0] - b[0]);
    }
    return line;
  }

  // Faixa do teto (preenchimento, textura, sombra da face de baixo, contorno).
  function paintCeilingBand(ctx, line, top) {
    const leftX = line[0][0];
    const rightX = line[line.length - 1][0];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(leftX, top);
    ctx.lineTo(rightX, top);
    ctx.lineTo(rightX, line[line.length - 1][1]);
    for (let i = line.length - 1; i > 0; i--) {
      const p = line[i];
      const q = line[i - 1];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.lineTo(leftX, line[0][1]);
    ctx.closePath();
    ctx.fillStyle = soilPalette.base;
    ctx.fill();
    ctx.clip();
    // Textura em ladrilhos presos ao mundo: o grão não desliza com a câmera.
    // Cada coluna de ladrilhos só desce até onde o teto chega nela.
    const tileW = 180;
    const tileH = 62;
    const tx0 = Math.floor(leftX / tileW);
    const tx1 = Math.ceil(rightX / tileW);
    const ty0 = Math.floor(top / tileH);
    for (let tx = tx0; tx <= tx1; tx++) {
      let columnDeep = -Infinity;
      for (const [px, py] of line) {
        if (px >= tx * tileW - CEILING_STEP && px <= (tx + 1) * tileW + CEILING_STEP) columnDeep = Math.max(columnDeep, py);
      }
      if (!Number.isFinite(columnDeep)) continue;
      const ty1 = Math.ceil(columnDeep / tileH);
      for (let ty = ty0; ty <= ty1; ty++) {
        paintSoilTexture(ctx, hash2(tx * 3 + 11, ty * 5 + 3), tx * tileW, ty * tileH, tileW, tileH, tileH, false);
      }
    }
    // A face de baixo do teto, voltada para o túnel, fica um pouco mais escura.
    const traceLine = () => {
      ctx.beginPath();
      ctx.moveTo(line[0][0], line[0][1]);
      for (let i = 1; i < line.length; i++) {
        const p = line[i - 1];
        const q = line[i];
        ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      }
    };
    ctx.strokeStyle = 'rgba(10,5,3,.34)';
    ctx.lineWidth = 34;
    traceLine();
    ctx.stroke();
    paintBurrow(ctx, line, top);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = soilPalette.outline;
    ctx.lineWidth = 3;
    traceLine();
    ctx.stroke();
    ctx.restore();
  }

  // Túnel de minhoca (bioporo) atravessando a camada de solo, por onde o
  // Miguelito entra na rizosfera: parede lisa e escura (drilosfera), com a boca
  // aberta na superfície e na caverna.
  function burrowX() {
    const x = Number(state.level?.introBurrowX);
    return Number.isFinite(x) ? x : null;
  }

  function paintBurrow(ctx, line, top) {
    const bx = burrowX();
    if (bx === null || bx < line[0][0] || bx > line[line.length - 1][0]) return;
    let bottom = top + 60;
    for (let i = 1; i < line.length; i++) {
      if (line[i][0] >= bx) {
        const [x0, y0] = line[i - 1];
        const [x1, y1] = line[i];
        bottom = y0 + (y1 - y0) * ((bx - x0) / Math.max(1, x1 - x0));
        break;
      }
    }
    const half = 24;
    const wobble = y => Math.sin(y * .05) * 3;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(bx - half - 6, top - 2);
      for (let y = top; y <= bottom + 16; y += 8) ctx.lineTo(bx - half + wobble(y), y);
      for (let y = bottom + 16; y >= top; y -= 8) ctx.lineTo(bx + half + wobble(y + 30), y);
      ctx.lineTo(bx + half + 6, top - 2);
      ctx.closePath();
    };
    ctx.save();
    path();
    const inside = ctx.createLinearGradient(bx - half, 0, bx + half, 0);
    inside.addColorStop(0, '#120906');
    inside.addColorStop(.5, '#070403');
    inside.addColorStop(1, '#120906');
    ctx.fillStyle = inside;
    ctx.fill();
    // Drilosfera: revestimento liso e mais escuro nas paredes.
    ctx.strokeStyle = 'rgba(60,34,22,.9)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,104,70,.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  const CEILING_CHUNK = 512;

  // Beirada de solo do tunel baixo (low-tunnels.js): continua o chao do bloco
  // de entrada ate a borda do vao. Mesma textura do solo; a ponta afina.
  function drawTunnelFloors(ctx, view) {
    for (const f of state.level?.tunnelFloors || []) {
      if (f.x + f.w < view.left - 40 || f.x > view.right + 40) continue;
      if (f.y > view.bottom + 20 || f.y + f.h < view.top - 20) continue;
      const box = { x: f.x - 6, y: f.y - 6, w: f.w + 12, h: f.h + 16 };
      cached(ctx, `tunnelfloor:${Math.round(f.x)}:${Math.round(f.y)}:${Math.round(f.w)}`, box, g => {
        const { x, y, w, h } = f;
        g.save();
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + w, y);
        g.quadraticCurveTo(x + w + 3, y + h * .35, x + w - 6, y + h * .62);
        g.quadraticCurveTo(x + w * .55, y + h * 1.05, x, y + h);
        g.closePath();
        g.fillStyle = soilPalette.base;
        g.fill();
        g.clip();
        paintSoilTexture(g, hash2(Math.round(x), 41), x, y, w, h, h, false);
        const shade = g.createLinearGradient(0, y + 8, 0, y + h);
        shade.addColorStop(0, 'rgba(12,6,4,0)');
        shade.addColorStop(1, 'rgba(12,6,4,.45)');
        g.fillStyle = shade;
        g.fillRect(x - 4, y, w + 8, h + 4);
        g.restore();
        g.save();
        g.strokeStyle = soilPalette.outline;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x + w, y);
        g.quadraticCurveTo(x + w + 3, y + h * .35, x + w - 6, y + h * .62);
        g.quadraticCurveTo(x + w * .55, y + h * 1.05, x, y + h);
        g.stroke();
        g.restore();
      });
    }
  }

  function drawTunnelColumns(ctx, view, surface) {
    for (const d of ceilingDrops()) {
      const left = d.x - TUNNEL_RAMP;
      const right = d.x + d.w + TUNNEL_RAMP;
      if (right < view.left - 40 || left > view.right + 40) continue;
      const bottom = d.y + d.h;
      const line = [];
      for (let x = left; x <= right + .1; x += 12) {
        const edge = x < d.x ? (x - left) / TUNNEL_RAMP : x > d.x + d.w ? (right - x) / TUNNEL_RAMP : 1;
        const k = Math.max(0, Math.min(1, edge));
        const y = surface + (bottom + Math.sin(x * .05) * 2 - surface) * (k * k * (3 - 2 * k));
        line.push([x, y]);
      }
      const box = { x: left - 4, y: surface - 4, w: right - left + 8, h: bottom - surface + 30 };
      cached(ctx, `tunnelcol:${Math.round(d.x)}:${Math.round(bottom)}:${Math.round(surface)}`, box, g => {
        g.save();
        g.beginPath();
        g.rect(box.x, box.y, box.w, box.h);
        g.clip();
        paintCeilingBand(g, line, surface);
        g.restore();
      });
    }
  }

  // A faixa vai da superfície (linha do colo) até a linha do teto. Acima da
  // superfície fica o céu da cinemática final, que ela nunca cobre.
  function drawCeiling(ctx, view, platforms, surface) {
    if (!platforms.length) return false;
    // Com propulsão o jogador voa até o limite do mundo: não há onde pôr teto.
    // O tunel baixo continua existindo: vira uma coluna de solo pendurada da
    // superficie ate a base do bloco.
    if (state.campaign?.unlocks?.jetpack) {
      drawTunnelColumns(ctx, view, surface);
      return false;
    }
    const clearance = ceilingClearance();
    const topLimit = surface + 40;
    const line = ceilingLine(view.left, view.right, platforms, clearance, topLimit);
    if (line.length < 2) return false;
    currentCeiling = line;
    let deepest = -Infinity;
    for (const point of line) deepest = Math.max(deepest, point[1]);
    // Acima da câmera: existe, só não aparece.
    if (deepest < view.top - 10) return true;

    const firstChunk = Math.floor((view.left - 60) / CEILING_CHUNK);
    const lastChunk = Math.floor((view.right + 60) / CEILING_CHUNK);
    for (let chunk = firstChunk; chunk <= lastChunk; chunk++) {
      const x0 = chunk * CEILING_CHUNK - 2;
      const x1 = (chunk + 1) * CEILING_CHUNK + 2;
      const chunkLine = ceilingLine(x0, x1, platforms, clearance, topLimit);
      if (chunkLine.length < 2) continue;
      let chunkDeep = -Infinity;
      for (const point of chunkLine) chunkDeep = Math.max(chunkDeep, point[1]);
      const box = { x: x0, y: surface - 4, w: x1 - x0, h: chunkDeep - surface + 30 };
      cached(ctx, `ceil:${chunk}:${Math.round(surface)}:${clearance}:${Math.round(burrowX() ?? -1)}:${dropsKey(x0, x1)}`, box, g => {
        g.save();
        g.beginPath();
        g.rect(x0, surface - 4, x1 - x0, box.h);
        g.clip();
        paintCeilingBand(g, chunkLine, surface);
        g.restore();
      });
    }

    // Radicelas finas pendendo do teto (balançam: a cada quadro).
    ctx.save();
    ctx.strokeStyle = rootPalette.radicle;
    ctx.globalAlpha = .55;
    ctx.lineWidth = 1.2;
    ctx.lineCap = 'round';
    for (let i = 1; i < line.length - 1; i++) {
      const seed = hash2(Math.round(line[i][0] / CEILING_STEP), 29);
      if (pseudo(seed, 1) < .55) continue;
      const x = line[i][0] + (pseudo(seed, 2) - .5) * CEILING_STEP;
      const y = line[i][1] - 3;
      const len = 10 + pseudo(seed, 3) * 26;
      const sway = Math.sin((state.time || 0) * 1.1 + i) * 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + sway, y + len * .6, x + sway * 1.6 + (pseudo(seed, 4) - .5) * 10, y + len);
      ctx.stroke();
    }
    ctx.restore();
    return true;
  }

  // ------------------------------------------------------- massa de solo ----

  // Onde a massa termina embaixo: no fundo da tela, ou acima de outra
  // plataforma que esteja debaixo dela (o espaço de quem anda lá fica livre).
  function massBottom(platform, platforms, floor) {
    let bottom = floor;
    for (const other of platforms) {
      if (other === platform) continue;
      if (other.y <= platform.y + platform.h) continue;
      if (other.x >= platform.x + platform.w - 4 || other.x + other.w <= platform.x + 4) continue;
      bottom = Math.min(bottom, other.y - UNDER_HEADROOM);
    }
    return Math.max(bottom, platform.y + platform.h);
  }

  // Quanto a massa pode se alargar para cada lado, embaixo: 45% do vão até o
  // vizinho. O barranco se estreita em V para baixo mas nunca fecha — o fundo
  // (zona letal) continua à vista.
  function flareLimits(platform, platforms) {
    let gapLeft = Infinity;
    let gapRight = Infinity;
    for (const other of platforms) {
      if (other === platform || Math.abs(other.y - platform.y) > 320) continue;
      if (other.x + other.w <= platform.x + 2) gapLeft = Math.min(gapLeft, platform.x - (other.x + other.w));
      if (other.x >= platform.x + platform.w - 2) gapRight = Math.min(gapRight, other.x - (platform.x + platform.w));
    }
    const limit = gap => clamp(Number.isFinite(gap) ? gap * .45 : 80, 0, 80);
    return { left: limit(gapLeft), right: limit(gapRight) };
  }

  function massOutline(platform, bottom, seed, flare) {
    const { x, y, w, h } = platform;
    // A parte de cima do barranco fica no prumo do colisor; o alargamento só
    // começa abaixo do topo, fora do caminho de quem pula o vão.
    const flareStart = y + h + 10;
    const flareAt = (py, max) => max * clamp((py - flareStart) / 160, 0, 1);
    const floating = bottom <= platform.y + platform.h + 1;
    const points = [];
    const rightWall = [];
    const leftWall = [];
    // Topo: fica em `y` (o colisor). Só o grumo das quinas desce um pouco.
    points.push([x + 1, y + 12]);
    points.push([x + 4, y + 2]);
    for (let px = x + 14; px < x + w - 14; px += 18) points.push([px, y]);
    points.push([x + w - 4, y + 2]);
    points.push([x + w - 1, y + 12]);
    // Paredes do barranco: irregulares e, na altura dos pulos, sempre para
    // DENTRO do colisor. Ondulação lenta + ressaltos.
    const step = 22;
    const wall = (index, side) => 1 + (Math.sin(index * .55 + seed * .01 + side * 2.1) * .5 + .5) * 7
      + pseudo(seed, (side ? 300 : 500) + index) * 7;
    let i = 0;
    for (let py = y + 28; py < bottom; py += step, i++) {
      points.push([x + w - wall(i, 1) + flareAt(py, flare.right), py]);
      rightWall.push(points[points.length - 1]);
    }
    if (floating) {
      // Agregado suspenso: fundo arredondado e irregular.
      for (let px = x + w - 10, k = 0; px > x + 10; px -= 20, k++) {
        points.push([px, bottom + 2 + pseudo(seed, 400 + k) * 8]);
      }
    } else {
      points.push([x + w - 2 + flare.right, bottom + 40]);
      points.push([x + 2 - flare.left, bottom + 40]);
    }
    const rows = Math.floor((bottom - (y + 28)) / step);
    for (let row = rows; row >= 0; row--) {
      const py = y + 28 + row * step;
      points.push([x + wall(row, 0) - flareAt(py, flare.left), py]);
      leftWall.push(points[points.length - 1]);
    }
    return { points, walls: [rightWall, leftWall] };
  }

  function drawSoilMass(ctx, platform, platforms, view, floor, seed) {
    const bottom = massBottom(platform, platforms, floor);
    if (platform.y > view.bottom || bottom < view.top) return;
    const floating = bottom <= platform.y + platform.h + 1;
    const flare = floating ? { left: 0, right: 0 } : flareLimits(platform, platforms);
    const { points, walls } = massOutline(platform, bottom, seed, flare);
    const { x, y, w, h } = platform;
    const wideX = x - flare.left;
    const wideW = w + flare.left + flare.right;

    ctx.save();
    traceSmooth(ctx, points);
    ctx.fillStyle = soilPalette.base;
    ctx.fill();
    ctx.clip();
    // Topo: a mesma textura e densidade de antes, no mesmo retângulo.
    paintSoilTexture(ctx, seed, x, y, w, h, h, false);
    // Corpo: ladrilhos do tamanho do topo, cada um com a sua semente, desenhados
    // só onde a câmera vê.
    const firstRow = Math.max(1, Math.floor((view.top - y) / h));
    const lastRow = Math.ceil((Math.min(view.bottom, bottom + 40) - y) / h);
    for (let row = firstRow; row <= lastRow; row++) {
      paintSoilTexture(ctx, seed + row * 7919, wideX, y + row * h, wideW, h, h, false);
    }
    // Quanto mais fundo, mais escuro: a massa lê como volume, não como parede chapada.
    const depth = ctx.createLinearGradient(0, y + 20, 0, y + 380);
    depth.addColorStop(0, 'rgba(12,6,4,0)');
    depth.addColorStop(1, 'rgba(12,6,4,.55)');
    ctx.fillStyle = depth;
    ctx.beginPath();
    ctx.moveTo(wideX - 4, y + 20);
    ctx.lineTo(wideX + wideW + 4, y + 20);
    ctx.lineTo(wideX + wideW + 4, bottom + 44);
    ctx.lineTo(wideX - 4, bottom + 44);
    ctx.fill();
    // Paredes do barranco: sombra rente à borda, acompanhando a parede.
    ctx.strokeStyle = 'rgba(14,7,4,.32)';
    ctx.lineWidth = 20;
    ctx.lineJoin = 'round';
    for (const wall of walls) {
      if (wall.length < 2) continue;
      ctx.beginPath();
      ctx.moveTo(wall[0][0], wall[0][1] - 18);
      for (const point of wall) ctx.lineTo(point[0], point[1]);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    traceSmooth(ctx, points);
    ctx.strokeStyle = soilPalette.outline;
    ctx.lineWidth = Math.max(2, h * .025);
    ctx.stroke();
    // Borda de pisar: linha clara de silte e grumos soltos sobre ela.
    ctx.strokeStyle = soilPalette.silt[0];
    ctx.globalAlpha = .75;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 5, y + 1.5);
    ctx.lineTo(x + w - 5, y + 1.5);
    ctx.stroke();
    ctx.globalAlpha = 1;
    let k = 0;
    for (let px = x + 7; px < x + w - 7; px += 10 + pseudo(seed, 700 + k) * 20, k++) {
      ctx.fillStyle = pseudo(seed, 720 + k) < .35 ? soilPalette.silt[0] : soilPalette.aggregates[0];
      ctx.beginPath();
      ctx.arc(px, y - .5 + pseudo(seed, 740 + k), 1.4 + pseudo(seed, 760 + k) * 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // ------------------------------------------------- raízes e plantas ----
  //
  // Cada bloco 'root' é um agregado de rizobainha pendurado numa lateral fina
  // que sai da raiz principal mais próxima. As principais descem da superfície
  // (a mesma linha do colo usada pela cinemática final) e levam um feijoeiro no
  // colo. Tudo aqui é derivado das plataformas a cada quadro: nada é guardado no
  // nível e nada vira colisor.

  // Distância máxima entre a principal e a ponta mais próxima de um bloco.
  const PLANT_REACH = 380;
  // Distância máxima entre duas plantas vizinhas ao longo da fase.
  const PLANT_SPACING = 720;
  const PLANT_MIN_GAP = 220;
  // Mesma espessura do caule do feijoeiro no colo (40 × escala da planta).
  const MAIN_ROOT_WIDTH = 14;

  function surfaceLine(platforms) {
    const goal = state.level?.goal;
    if (goal && Number.isFinite(Number(goal.y))) return rhizosphereSurfaceY(state.level, state.campaign?.unlocks);
    let top = Infinity;
    for (const platform of platforms) top = Math.min(top, platform.y);
    return Number.isFinite(top) ? top - 360 : 0;
  }

  // Um ponto no vão ao lado do bloco, para a principal descer livre (barranco).
  function gapSpot(block, side, platforms) {
    let neighbor = null;
    for (const other of platforms) {
      if (other === block) continue;
      if (side < 0 && other.x + other.w <= block.x + 2) {
        if (!neighbor || other.x + other.w > neighbor.x + neighbor.w) neighbor = other;
      }
      if (side > 0 && other.x >= block.x + block.w - 2) {
        if (!neighbor || other.x < neighbor.x) neighbor = other;
      }
    }
    if (!neighbor) return side < 0 ? block.x - 36 : block.x + block.w + 36;
    const gap = side < 0 ? block.x - (neighbor.x + neighbor.w) : neighbor.x - (block.x + block.w);
    if (gap < 34) return null;
    return side < 0 ? block.x - gap / 2 : block.x + block.w + gap / 2;
  }

  function distanceToBlock(block, x) {
    if (x < block.x) return block.x - x;
    if (x > block.x + block.w) return x - (block.x + block.w);
    return 0;
  }

  function rootLayout(platforms) {
    const surface = surfaceLine(platforms);
    const goal = state.level?.goal;
    const blocks = platforms.filter(platform => platform.type !== 'soil').sort((a, b) => a.x - b.x);
    const plants = [];
    if (goal && Number.isFinite(Number(goal.x))) plants.push({ x: Number(goal.x), goal: true });
    const farFromOthers = x => plants.every(plant => Math.abs(plant.x - x) >= PLANT_MIN_GAP * .5);

    for (const block of blocks) {
      if (plants.some(plant => distanceToBlock(block, plant.x) <= PLANT_REACH)) continue;
      let x = gapSpot(block, -1, platforms);
      if (x === null || !farFromOthers(x)) x = gapSpot(block, 1, platforms) ?? x ?? block.x - 20;
      plants.push({ x });
    }

    // Plantas extras onde a fase ficaria sem nenhuma, sempre num vão.
    const sorted = [...platforms].sort((a, b) => a.x - b.x);
    if (sorted.length) {
      const start = sorted[0].x;
      const end = Math.max(...sorted.map(platform => platform.x + platform.w));
      const gaps = [];
      for (let i = 1; i < sorted.length; i++) {
        const left = sorted[i - 1].x + sorted[i - 1].w;
        if (sorted[i].x - left >= 40) gaps.push((left + sorted[i].x) / 2);
      }
      let guard = 0;
      while (guard++ < 40) {
        const xs = [start - PLANT_SPACING * .35, ...plants.map(plant => plant.x), end + PLANT_SPACING * .35]
          .sort((a, b) => a - b);
        let added = false;
        for (let i = 1; i < xs.length; i++) {
          if (xs[i] - xs[i - 1] <= PLANT_SPACING) continue;
          const middle = (xs[i] + xs[i - 1]) / 2;
          const spot = gaps
            .filter(x => x > xs[i - 1] + PLANT_MIN_GAP && x < xs[i] - PLANT_MIN_GAP)
            .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle))[0] ?? middle;
          plants.push({ x: spot });
          added = true;
          break;
        }
        if (!added) break;
      }
    }

    const clearance = ceilingClearance();
    const links = [];
    for (const block of blocks) {
      let plant = plants[0];
      for (const candidate of plants) {
        if (distanceToBlock(block, candidate.x) < distanceToBlock(block, plant.x)) plant = candidate;
      }
      if (!plant) continue;
      const side = plant.x <= block.x + block.w / 2 ? -1 : 1;
      const band = rootBandThickness(block);
      const entryX = side < 0 ? block.x : block.x + block.w;
      const entryY = block.y + band / 2;
      const dx = Math.abs(entryX - plant.x);
      const ceiling = ceilingLineAt(plant.x, platforms, clearance, surface + 40) ?? surface + 60;
      // Arco baixo e suave. Num vão estreito (principal a poucos px do bloco)
      // a ligação sai bem mais de cima: quase horizontal ali, ela emendaria os
      // blocos numa linha contínua e o vão sumiria.
      const drop = dx < 90 ? 75 : clamp(dx * .3, 18, 80);
      let attachY = entryY - drop;
      attachY = Math.max(attachY, ceiling + 22, surface + 60);
      attachY = Math.min(attachY, entryY - 8);
      // Vão livre do lado da ponta: a coifa só sai para fora se couber sem
      // encostar no vizinho (senão ela emendaria os dois blocos).
      let tipGap = Infinity;
      for (const other of platforms) {
        if (other === block || Math.abs(other.y - block.y) > 160) continue;
        if (side < 0 && other.x >= block.x + block.w - 2) tipGap = Math.min(tipGap, other.x - (block.x + block.w));
        if (side > 0 && other.x + other.w <= block.x + 2) tipGap = Math.min(tipGap, block.x - (other.x + other.w));
      }
      links.push({ block, plant, side, band, entryX, entryY, attachY, tipGap });
    }

    for (const [index, plant] of plants.entries()) {
      plant.seed = hash2(Math.round(plant.x), 41 + index);
      const deepest = links.filter(link => link.plant === plant)
        .reduce((max, link) => Math.max(max, link.entryY), -Infinity);
      plant.tipY = Number.isFinite(deepest)
        ? deepest + 110 + pseudo(plant.seed, 1) * 40
        : surface + 330 + pseudo(plant.seed, 1) * 120;
    }
    return { surface, plants, links };
  }

  // Tubo a partir de uma linha central e das larguras em cada ponto.
  function traceTube(ctx, centers, widths, capBulge = .3) {
    const left = [];
    const right = [];
    for (let i = 0; i < centers.length; i++) {
      const prev = centers[Math.max(0, i - 1)];
      const next = centers[Math.min(centers.length - 1, i + 1)];
      const tx = next[0] - prev[0];
      const ty = next[1] - prev[1];
      const len = Math.hypot(tx, ty) || 1;
      const nx = -ty / len;
      const ny = tx / len;
      const half = widths[i] / 2;
      left.push([centers[i][0] + nx * half, centers[i][1] + ny * half]);
      right.push([centers[i][0] - nx * half, centers[i][1] - ny * half]);
    }
    const last = centers.length - 1;
    const prev = centers[Math.max(0, last - 1)];
    const tx = centers[last][0] - prev[0];
    const ty = centers[last][1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    ctx.beginPath();
    ctx.moveTo(left[0][0], left[0][1]);
    for (const point of left) ctx.lineTo(point[0], point[1]);
    const bulge = widths[last] * capBulge + 3;
    ctx.quadraticCurveTo(
      centers[last][0] + tx / len * bulge * 2, centers[last][1] + ty / len * bulge * 2,
      right[last][0], right[last][1],
    );
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
    ctx.closePath();
    return { left, right };
  }

  function drawPlant(ctx, plant, surface, view) {
    if (plant.goal) return; // o feijoeiro da raiz-objetivo é o da cinemática
    if (surface < view.top - 260 || surface > view.bottom + 20) return;
    drawBeanPlant(ctx, {
      collarX: plant.x,
      collarY: surface,
      scale: FINAL_ROOT_SCALE * .9,
      plantState: 1,
      growth: 1,
      time: (state.time || 0) + pseudo(plant.seed, 3) * 7,
    });
  }

  // --------------------------------------- agregado de rizobainha ----

  // Rizobainha de verdade, não caixa: o solo gruda mais largo logo abaixo da
  // raiz (ombro), afina para baixo em lóbulos de torrão e termina na base
  // desfeita. O topo continua em `platform.y` (colisor), com ondulação só para
  // baixo. Sem ângulo reto em canto nenhum: era o que dava cara de colagem.
  // Quanto o agregado avança além do colisor, por seed (usado também no cache).
  function aggregateFlare(seed) {
    return [5 + pseudo(seed, 31) * 7, 5 + pseudo(seed, 32) * 7];
  }

  function aggregateOutline(platform, seed, band = rootBandThickness(platform)) {
    const { x, y, w, h } = platform;
    const r = k => pseudo(seed, k);
    const [flareL, flareR] = aggregateFlare(seed);
    const shoulder = Math.min(h * .45, band * 1.15);
    const points = [];
    // Canto superior esquerdo: rampa de torrão até o topo.
    points.push([x - flareL, y + shoulder]);
    points.push([x - flareL * .55, y + shoulder * .42]);
    points.push([x + 3 + r(33) * 5, y + 1.6]);
    // Topo: leve ondulação abaixo do colisor, nunca acima.
    for (let px = x + 18, k = 0; px < x + w - 18; px += 13 + r(40 + k) * 11, k++) {
      points.push([px, y + .5 + r(60 + k) * 1.9]);
    }
    points.push([x + w - 3 - r(34) * 5, y + 1.6]);
    points.push([x + w + flareR * .55, y + shoulder * .42]);
    points.push([x + w + flareR, y + shoulder]);
    // Laterais em lóbulos (quase sempre para fora; às vezes uma reentrância).
    const lobes = 2 + Math.floor(r(35) * 2);
    const t0 = shoulder / h;
    const lobeY = i => y + h * (t0 + (i / (lobes + 1)) * (.76 - t0));
    for (let i = 1; i <= lobes; i++) points.push([x + w + (r(80 + i) - .3) * 15, lobeY(i)]);
    // Base desfeita: borda de baixo em torrões irregulares.
    for (let px = x + w - 10, k = 0; px > x + 10; px -= 15, k++) {
      points.push([px, y + h * (.74 + r(20 + k) * .26)]);
    }
    for (let i = lobes; i >= 1; i--) points.push([x - (r(100 + i) - .3) * 15, lobeY(i)]);
    return points;
  }

  // Largura com que a lateral de ligação chega ao bloco: a mesma do início do
  // tubo visível, para a raiz entrar afunilando em vez de nascer numa face.
  function rootEntryWidth(band) {
    return Math.max(3.5, band * .34);
  }

  // A raiz visível do bloco: entra pelo lado da principal, corre pela borda de
  // cima (o topo dela é o topo do bloco) e sai na outra ponta com a coifa
  // curvada para baixo.
  function blockRootCenters(link) {
    const { block, side, band } = link;
    const y = block.y + band / 2;
    const entryX = side < 0 ? block.x : block.x + block.w;
    const exitX = side < 0 ? block.x + block.w : block.x;
    const dir = -side; // sentido de crescimento, da entrada para a ponta
    const capOut = clamp(band * 1.4, 18, 28);
    const centers = [];
    const widths = [];
    // Vão largo: coifa curvando para fora, como no protótipo. Vão estreito:
    // dobra rente à borda, sem avançar no vão.
    const outward = (link.tipGap ?? Infinity) >= capOut * 3 + 40;
    const straightEnd = exitX - dir * (outward ? 8 : capOut + 6);
    const straightLen = Math.abs(straightEnd - (entryX + side * 8));
    const steps = Math.max(4, Math.ceil(straightLen / 8));
    // Entra com a espessura da lateral de ligação e engrossa até `band` nos
    // primeiros ~44 px (smoothstep): a raiz emerge do solo, não nasce num degrau.
    const entryW = rootEntryWidth(band);
    const rampLen = Math.min(44, straightLen * .55);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const k = Math.min(1, (straightLen * t) / Math.max(1, rampLen));
      const ramp = k * k * (3 - 2 * k);
      centers.push([entryX + side * 8 + dir * straightLen * t, y]);
      widths.push((entryW + (band - entryW) * ramp) * (1 - t * .15));
    }
    const p0 = [straightEnd, y];
    const p1 = outward ? [exitX + dir * capOut * .75, y] : [exitX - dir * 6, y];
    const p2 = outward ? [exitX + dir * capOut, y + capOut * .95] : [exitX - dir * 3, y + capOut * 1.1];
    for (let i = 1; i <= 8; i++) {
      const t = i / 8;
      const u = 1 - t;
      centers.push([
        u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
        u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
      ]);
      widths.push(band * (.85 - t * .3));
    }
    return { centers, widths, dir, exitX, entryX };
  }

  function drawAggregate(ctx, link, seed) {
    const { block } = link;
    const { x, y, w, h } = block;
    const band = link.band;
    const points = aggregateOutline(block, seed, band);
    const time = state.time || 0;
    const key = `agg:${seed}:${Math.round(x)}:${Math.round(y)}:${Math.round(w)}:${Math.round(h)}`;
    // O agregado avança até ~22 px além do colisor (ombro e lóbulos).
    const pad = 24;

    cached(ctx, `${key}:body`, { x: x - pad, y: y - 6, w: w + pad * 2, h: h + 46 }, ctx => {
    // Corpo de solo com a textura do autor.
    ctx.save();
    traceSmooth(ctx, points);
    ctx.fillStyle = soilPalette.base;
    ctx.fill();
    ctx.clip();
    paintSoilTexture(ctx, seed, x - pad, y, w + pad * 2, h, Math.min(h, 62), false);
    const base = ctx.createLinearGradient(0, y + band, 0, y + h);
    base.addColorStop(0, 'rgba(12,6,4,0)');
    base.addColorStop(1, 'rgba(12,6,4,.34)');
    ctx.fillStyle = base;
    ctx.beginPath();
    ctx.moveTo(x - pad, y + band);
    ctx.lineTo(x + w + pad, y + band);
    ctx.lineTo(x + w + pad, y + h + 4);
    ctx.lineTo(x - pad, y + h + 4);
    ctx.fill();
    ctx.restore();
    ctx.save();
    traceSmooth(ctx, points);
    ctx.strokeStyle = soilPalette.outline;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Grãos soltos embaixo da base.
    ctx.save();
    const grains = Math.floor(w / 14);
    const grainColors = new Map();
    for (let i = 0; i < grains; i++) {
      const gx = x + 8 + pseudo(seed, 60 + i) * (w - 16);
      const gy = y + h * .8 + pseudo(seed, 90 + i) * (h * .2 + 14);
      const color = pseudo(seed, 120 + i) < .4 ? soilPalette.silt[1] : soilPalette.aggregates[i % 3];
      if (!grainColors.has(color)) grainColors.set(color, []);
      grainColors.get(color).push([gx, gy, 1.2 + pseudo(seed, 150 + i) * 2.2]);
    }
    for (const [color, list] of grainColors) {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const [gx, gy, r] of list) { ctx.moveTo(gx + r, gy); ctx.arc(gx, gy, r, 0, TAU); }
      ctx.fill();
    }
    ctx.restore();
    });

    const { centers, widths, dir, exitX } = blockRootCenters(link);
    let tubeMinX = Infinity; let tubeMaxX = -Infinity; let tubeMaxY = -Infinity;
    for (const [cx, cy] of centers) { tubeMinX = Math.min(tubeMinX, cx); tubeMaxX = Math.max(tubeMaxX, cx); tubeMaxY = Math.max(tubeMaxY, cy); }
    const tubeBox = {
      x: Math.min(tubeMinX, x) - band - 8, y: y - band - 8,
      w: Math.max(tubeMaxX, x + w) - Math.min(tubeMinX, x) + band * 2 + 16, h: tubeMaxY - y + band * 3 + 16,
    };
    // Pelos radiculares: concentrados no terço perto da ponta, com espaçamento,
    // comprimento, inclinação e curvatura variáveis — pelo é fio solto, não
    // pente. Uns poucos, mais ralos, no resto da raiz; alguns saem pela base e
    // pela lateral do agregado perto da ponta.
    const hairStart = exitX - dir * w / 3;
    ctx.save();
    ctx.strokeStyle = rootPalette.radicle;
    ctx.lineCap = 'round';
    ctx.lineWidth = 1;
    // Todos os pelos com o mesmo estilo: um caminho por nível de opacidade.
    const hairsIn = [];
    const hairsOut = [];
    const hairsThin = [];
    const from = y + band - 2;
    let hx = hairStart;
    for (let k = 0; k < 40; k++) {
      const r = pseudo(seed, 200 + k);
      const r2 = pseudo(seed, 240 + k);
      hx += dir * (4 + r2 * 7);
      if ((hx - exitX) * dir > -4) break;
      const sway = Math.sin(time * 1.5 + hx * .05 + r * 3) * (1 + r2);
      const lean = (r2 - .5) * 10 + dir * 2;
      const len = 7 + r * (h * .55);
      const bend = (r - .5) * 8;
      hairsIn.push([hx, from, hx + sway + bend, from + len * .55, hx + sway * 1.5 + lean, from + len]);
      if (r > .6) {
        const out = y + h * (.8 + r2 * .12);
        hairsOut.push([hx + lean * .3, out, hx + sway + lean * .6, out + 7 + r * 4, hx + lean + sway * 1.6, out + 11 + r * 10]);
      }
    }
    // Pelos esparsos no resto do comprimento (fora do terço da ponta).
    const restStart = dir > 0 ? x + 10 : x + w - 10;
    for (let k = 0, px = restStart; k < 12; k++) {
      const r = pseudo(seed, 280 + k);
      px += dir * (14 + r * 22);
      if ((px - hairStart) * dir > -6) break;
      if (r < .3) continue;
      const len = 5 + r * (h * .3);
      hairsThin.push([px, from, px + (r - .5) * 6, from + len * .6, px + (r - .5) * 9, from + len]);
    }
    // Pelos que saem pela lateral do agregado, no lado da ponta.
    const sideX = dir > 0 ? x + w : x;
    for (let k = 0; k < 4; k++) {
      const r = pseudo(seed, 320 + k);
      if (r < .35) continue;
      const sy = y + band * 1.3 + r * h * .35;
      const len = 6 + r * 9;
      hairsOut.push([sideX + dir * 2, sy, sideX + dir * (len * .6), sy + 2 + r * 4, sideX + dir * len, sy + 4 + r * 8]);
    }
    for (const [alpha, list] of [[.62, hairsIn], [.5, hairsOut], [.4, hairsThin]]) {
      if (!list.length) continue;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (const [ax, ay, cx, cy, bx, by] of list) { ctx.moveTo(ax, ay); ctx.quadraticCurveTo(cx, cy, bx, by); }
      ctx.stroke();
    }
    ctx.restore();

    // A raiz: textura celular do autor, contraste pleno.
    const minX = Math.min(...centers.map(point => point[0])) - band;
    const maxX = Math.max(...centers.map(point => point[0])) + band;
    const maxY = Math.max(...centers.map(point => point[1])) + band;
    cached(ctx, `${key}:tissue`, tubeBox, ctx => {
      ctx.save();
      traceTube(ctx, centers, widths, .45);
      ctx.fillStyle = rootPalette.innerBase;
      ctx.fill();
      ctx.clip();
      paintRootTissue(ctx, seed, minX, y, maxX - minX, band);
      // A ponta que dobra para baixo continua em córtex.
      paintRootTissue(ctx, seed + 17, minX, y + band, maxX - minX, maxY - y - band + 4);
      ctx.restore();
    });
    // Estado de saúde muda durante a fase: por quadro.
    ctx.save();
    traceTube(ctx, centers, widths, .45);
    ctx.clip();
    paintRootCondition(ctx, visibleRootRect(block));
    ctx.restore();
    cached(ctx, `${key}:top`, tubeBox, ctx => {
    ctx.save();
    traceTube(ctx, centers, widths, .45);
    ctx.clip();
    // Coifa mais clara e translúcida.
    const tip = centers[centers.length - 1];
    const cap = ctx.createRadialGradient(tip[0], tip[1], 1, tip[0], tip[1], band * .9);
    cap.addColorStop(0, 'rgba(250,236,205,.55)');
    cap.addColorStop(1, 'rgba(250,236,205,0)');
    ctx.fillStyle = cap;
    ctx.beginPath();
    ctx.arc(tip[0], tip[1], band, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.save();
    traceTube(ctx, centers, widths, .45);
    ctx.strokeStyle = rootPalette.outline;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // Contato raiz–solo: sombra de oclusão logo abaixo do tubo, dentro do
    // agregado. Sem ela a raiz fica pousada em cima da caixa.
    ctx.save();
    traceSmooth(ctx, points);
    ctx.clip();
    const contact = ctx.createLinearGradient(0, y + band - 1, 0, y + band + 11);
    contact.addColorStop(0, 'rgba(10,5,3,.5)');
    contact.addColorStop(.45, 'rgba(10,5,3,.22)');
    contact.addColorStop(1, 'rgba(10,5,3,0)');
    ctx.fillStyle = contact;
    ctx.fillRect(x - pad, y + band - 1, w + pad * 2, 13);
    ctx.restore();

    // Parcialmente enterrada: grumos do agregado grudados na borda de baixo,
    // alguns subindo sobre a raiz. No lado da entrada, um punhado a mais cobre
    // a emenda entre a lateral de ligação e o tubo.
    ctx.save();
    const crumbs = [[soilPalette.aggregates[0], []], [soilPalette.base, []], [soilPalette.aggregates[1], []]];
    for (let k = 0; k < 60; k++) {
      const px = x + 6 + k * 9 + pseudo(seed, 300 + k) * 6;
      if (px > x + w - 6) break;
      if (pseudo(seed, 360 + k) < .3) continue;
      const up = pseudo(seed, 600 + k) < .3 ? -2 - pseudo(seed, 660 + k) * 3 : 0;
      crumbs[Math.floor(pseudo(seed, 420 + k) * 3)][1].push([px, y + band - 1 + up + pseudo(seed, 480 + k) * 2, 1.8 + pseudo(seed, 540 + k) * 2.8]);
    }
    const seamX = link.side < 0 ? x : x + w;
    for (let k = 0; k < 9; k++) {
      const r = pseudo(seed, 700 + k);
      const px = seamX - link.side * (r * 18 - 4);
      const py = y + band * (.35 + pseudo(seed, 740 + k) * .9);
      crumbs[k % 3][1].push([px, py, 1.6 + pseudo(seed, 780 + k) * 2.4]);
    }
    for (const [color, list] of crumbs) {
      if (!list.length) continue;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const [cx, cy, r] of list) { ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, TAU); }
      ctx.fill();
    }
    ctx.restore();
    });

    if (block.fixedObjective) {
      const entryX = link.side < 0 ? x : x + w;
      const exitX = link.side < 0 ? x + w + 30 : x - 30;
      const glow = ctx.createLinearGradient(entryX, 0, exitX, 0);
      glow.addColorStop(0, 'rgba(255,213,111,0)');
      glow.addColorStop(.18, 'rgba(255,213,111,.55)');
      glow.addColorStop(1, 'rgba(255,213,111,.55)');
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = glow;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(255,213,111,.8)';
      ctx.shadowBlur = 14;
      ctx.globalAlpha = .45;
      ctx.lineWidth = band * 1.1;
      ctx.beginPath();
      ctx.moveTo(centers[0][0], centers[0][1]);
      for (const [px, py] of centers) ctx.lineTo(px, py);
      ctx.stroke();
      ctx.restore();
    }
  }


  // ------------------------------------------------ superfície e céu ----

  function drawSky(ctx, view, surface) {
    // Na cinemática o céu é o da cena final (mesma região, mesmas cores).
    if (state.level?.finalRootPulse !== undefined) return;
    if (view.top >= surface) return;
    const top = view.top - 40;
    ctx.save();
    const sky = ctx.createLinearGradient(0, surface - 900, 0, surface);
    sky.addColorStop(0, '#2572b8');
    sky.addColorStop(.55, '#4ea1e6');
    sky.addColorStop(1, '#99e0f8');
    ctx.fillStyle = sky;
    ctx.beginPath();
    ctx.moveTo(view.left - 20, top); ctx.lineTo(view.right + 20, top);
    ctx.lineTo(view.right + 20, surface + 2); ctx.lineTo(view.left - 20, surface + 2);
    ctx.fill();
    // Fileiras distantes de feijão.
    ctx.fillStyle = 'rgba(62,120,58,.5)';
    for (let x = Math.floor((view.left - 30) / 22) * 22; x < view.right + 30; x += 22) {
      const k = pseudo(hash2(Math.round(x / 22), 5), 1);
      const hh = 7 + k * 9;
      const xx = x + k * 6;
      ctx.beginPath();
      ctx.moveTo(xx - .6, surface); ctx.lineTo(xx + .6, surface); ctx.lineTo(xx + .6, surface - hh); ctx.lineTo(xx - .6, surface - hh);
      ctx.fill();
      for (let j = -1; j <= 1; j++) {
        ctx.beginPath();
        ctx.ellipse(xx + j * 4, surface - hh - 2 + Math.abs(j) * 2, 3.4, 1.8, j * .7, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // Linha do chão: palhada e tufos, presos ao mundo.
  function drawGround(ctx, view, surface) {
    if (surface < view.top - 40 || surface > view.bottom + 10) return;
    ctx.save();
    ctx.lineCap = 'round';
    const colors = ['#d9b36a', '#b58d4e', '#e8cf93', '#9c7a40'];
    const mouth = burrowX();
    for (let x = Math.floor((view.left - 20) / 4) * 4; x < view.right + 20; x += 4) {
      if (mouth !== null && Math.abs(x - mouth) < 30) continue;
      const k = hash2(x, 17);
      if (pseudo(k, 1) < .25) continue;
      const len = 7 + pseudo(k, 2) * 16;
      const ang = (pseudo(k, 3) - .5) * .7;
      ctx.strokeStyle = colors[Math.floor(pseudo(k, 4) * colors.length)];
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, surface - pseudo(k, 5) * 3);
      ctx.lineTo(x + Math.cos(ang) * len, surface - pseudo(k, 5) * 3 + Math.sin(ang) * len * .3 - 1);
      ctx.stroke();
      if (pseudo(k, 6) > .86) {
        ctx.strokeStyle = pseudo(k, 7) > .5 ? '#5f9a3c' : '#77ad48';
        ctx.lineWidth = 1.2;
        for (let g = -2; g <= 2; g++) {
          ctx.beginPath();
          ctx.moveTo(x + g * 1.5, surface);
          ctx.quadraticCurveTo(x + g * 2.5, surface - 6, x + g * 3.5, surface - 9 - pseudo(k, 8 + g) * 5);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // ------------------------------------------------------------ mundo ----

  let architecture = { key: '', plants: [] };

  function buildArchitecture(layout, platforms, seedOf, organic = false) {
    const key = (organic ? 'organic|' : '') + Math.round(layout.surface) + '|' + platforms.map(p => Math.round(p.x) + ',' + Math.round(p.y)).join(';');
    if (architecture.key === key) return architecture;
    const plants = layout.plants.map(plant => {
      const links = [];
      layout.links.forEach((link, index) => {
        if (link.plant !== plant) return;
        const entry = [link.entryX - link.side * 6, link.entryY];
        links.push({ index, attachY: link.attachY, entry, band: link.band, blockCenters: [entry], blockWidths: [rootEntryWidth(link.band)] });
      });
      const { roots } = growPlantRoots({
        plant, surface: layout.surface, tipY: plant.tipY, links, platforms, mainWidth: MAIN_ROOT_WIDTH, organic,
      });
      for (const root of roots) {
        let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
        for (const [px, py] of root.points) {
          minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
        }
        root.box = { minX, maxX, minY, maxY };
        const textureOrigin = root.textureOrigin || root.points[0];
        root.seed = hash2(Math.round(textureOrigin[0]), Math.round(textureOrigin[1]));
      }
      return { plant, roots };
    });
    const lateralOf = new Map();
    for (const { roots } of plants) {
      for (const root of roots) if (root.linkIndex !== undefined) lateralOf.set(root.linkIndex, root);
    }
    architecture = { key, plants, lateralOf };
    return architecture;
  }

  let lastRenderMs = 0;

  // experimental: medir (?perfil) e pular partes do terreno (painel "Teste de custo")
  const R = (name, fn) => (globalThis.__terrenoPular?.has(name.trim()) ? undefined
    : globalThis.__perfRun ? globalThis.__perfRun(name, fn) : fn());
  function draw(ctx, view, seedOf) {
    const started = typeof performance !== 'undefined' ? performance.now() : 0;
    cacheFrame++;
    repaintsThisFrame = 0;
    currentCeiling = null;
    const platforms = solidPlatforms();
    const worldBottom = Number(state.level?.worldBottomY);
    // Quantizado em 128 px: `view.bottom` muda a cada quadro em que a camera
    // desce ou sobe um pouco, e o chao da massa entra na chave do cache das
    // massas de solo — sem quantizar, toda massa sem plataforma embaixo era
    // repintada a cada quadro (medido: ~34 preenchimentos/quadro na fase 1).
    const floor = Math.max(
      Number.isFinite(worldBottom) ? worldBottom + 40 : -Infinity,
      Math.ceil((view.bottom + 40) / 128) * 128,
    );
    // Folga de 100 px: o barranco alarga a massa para os lados, embaixo.
    const inX = (left, right, margin = 100) => right >= view.left - margin && left <= view.right + margin;
    const layout = rootLayout(platforms);
    const { surface, plants, links } = layout;
    const organic = ctx.__glOrganicRoots === true;
    const arch = buildArchitecture(layout, platforms, seedOf, organic);
    const time = state.time || 0;

    // Fases do desenho para o renderizador nativo (GPU): imagens de cada fase
    // num lote, e o vetor da fase por cima delas. Num contexto 2D comum, nada.
    ctx.__glSegment?.(0);
    R('  terreno/ceu', () => drawSky(ctx, view, surface));
    ctx.__glSegment?.(1);
    // Arquitetura radicular: principal e laterais livres mais atrás; laterais
    // que alimentam blocos um pouco mais à frente.
    // Como no original: ramificações finas atrás, depois a principal, e as
    // laterais por cima dela, saindo de dentro — brotando da principal.
    for (const { roots } of arch.plants) {
      for (const order of [2, 0, 1]) {
        for (const root of roots) {
          if (root.order !== order) continue;
          const { box } = root;
          if (!inX(box.minX, box.maxX, 20) || box.maxY < view.top - 20 || box.minY > view.bottom + 20) continue;
          const palette = root.linkIndex !== undefined ? ROOT_PALETTE
            : root.layer === 'link' ? LINK_ROOT_PALETTE : MUTED_ROOT_PALETTE;
          const fade = root.layer === 'link' ? .2 : .5;
          const pad = Math.max(...root.widths) + 14;
          R('  terreno/raizes corpo (cache)', () => cached(ctx, `root:${organic ? 'organic:' : ''}${root.seed}:${root.order}:${root.layer}:${root.linkIndex ?? ''}`, {
            x: box.minX - pad, y: box.minY - pad, w: box.maxX - box.minX + pad * 2, h: box.maxY - box.minY + pad * 2,
          }, g => drawRootTube(g, root, { palette, seed: root.seed, time: 0, fade, part: 'body' })));
          R('  terreno/pelos radiculares', () => drawRootTube(ctx, root, { palette, seed: root.seed, time, fade, part: 'hairs' }));
        }
      }
    }
    R('  terreno/teto', () => drawCeiling(ctx, view, platforms, surface));
    R('  terreno/tunel', () => drawTunnelFloors(ctx, view));
    R('  terreno/chao', () => drawGround(ctx, view, surface));
    R('  terreno/plantas', () => { for (const plant of plants) {
      if (inX(plant.x - 120, plant.x + 120, 60)) drawPlant(ctx, plant, surface, view);
    } });
    ctx.__glSegment?.(2);
    for (const platform of platforms) {
      if (platform.type !== 'soil' || !inX(platform.x, platform.x + platform.w)) continue;
      const massSeed = seedOf(platform);
      const bottom = massBottom(platform, platforms, floor);
      if (platform.y > view.bottom || bottom < view.top) continue;
      R('  terreno/massas (cache)', () => cached(ctx, `mass:${massSeed}:${Math.round(platform.x)}:${Math.round(platform.y)}:${Math.round(platform.w)}:${Math.round(bottom)}`, {
        x: platform.x - 96, y: platform.y - 12, w: platform.w + 192, h: bottom - platform.y + 72,
      }, g => drawSoilMass(g, platform, platforms, FULL_VIEW, floor, massSeed)));
    }
    links.forEach((link, index) => {
      const { block } = link;
      if (!inX(block.x, block.x + block.w, 40)) return;
      if (block.y > view.bottom || block.y + block.h < view.top) return;
      R('  terreno/agregados', () => drawAggregate(ctx, link, seedOf(block)));
    });
    trimCache();
    if (started) lastRenderMs = performance.now() - started;
  }

  return {
    draw,
    layout: () => rootLayout(solidPlatforms()),
    get lastRenderMs() { return lastRenderMs; },
  };
}
