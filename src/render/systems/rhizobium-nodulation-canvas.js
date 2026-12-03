// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { visibleRootRect } from '../rhizosphere-geometry.js';
import { organismSprites } from '../organism-sprites.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;

// Rizobios dentro do cordao e do nodulo usam a folha do rizobio (como o
// biofilme usa a do Bacillus). Elipses so enquanto a imagem carrega.
function rhizobiumSpriteReady() {
  const status = organismSprites.status('rhizobium');
  return status.enabled && status.loaded && !status.failed;
}

export function renderRhizobiumNodulation(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { sites, state, stageIndex } = view;

  // Geometria do pelo radicular: nasce na epiderme da raiz (surfaceY) e cresce
  // para FORA, solo adentro (y menor). Antes era desenhado como um arco deitado
  // sobre a superficie e o cordao de infeccao saia da base — o rizobio
  // "entrava pela ponta errada". Agora: o rizobio adere na ponta, a ponta se
  // encurva em cajado (shepherd's crook) em volta dele, e o cordao de infeccao
  // desce pelo pelo ate a base e dai para o cortex, onde nasce o primordio.
  const HAIR_LENGTH = 26;
  function hairGeometry(site) {
    const lean = Math.sin(site.phase || 0) * 5;
    const base = { x: site.x, y: site.surfaceY };
    const mid = { x: site.x + lean * .5, y: site.surfaceY - HAIR_LENGTH * .55 };
    const tip = { x: site.x + lean, y: site.surfaceY - HAIR_LENGTH };
    // o cajado fecha para o lado contrario da inclinacao
    const side = lean >= 0 ? -1 : 1;
    const crook = { x: tip.x + side * 3.5, y: tip.y + 1.5, r: 3.6, side };
    return { base, mid, tip, crook };
  }

  function drawRootHair(ctx, site) {
    const stage = stageIndex(site.stage);
    if (stage < 1) return;
    const curl = clamp(stage === 1 ? site.progress : 1, 0, 1);
    const g = hairGeometry(site);
    ctx.strokeStyle = `rgba(235,221,198,${.4 + curl * .5})`;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(g.base.x, g.base.y);
    ctx.quadraticCurveTo(g.mid.x + (g.base.x - g.mid.x) * .3, g.mid.y, g.tip.x, g.tip.y);
    if (curl > .02) {
      // a ponta se enrola: arco que cresce com o progresso da curvatura
      const a0 = g.crook.side > 0 ? Math.PI : 0;
      const sweep = curl * Math.PI * 1.55 * g.crook.side;
      ctx.arc(g.crook.x, g.crook.y, g.crook.r, a0, a0 + sweep, g.crook.side < 0);
    }
    ctx.stroke();
    // rizobios aderidos a ponta durante a curvatura (ainda fora da raiz)
    if (stage === 1) {
      const sprite = rhizobiumSpriteReady();
      const n = 1 + (curl > .5 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const ang = (site.phase || 0) + i * 2.1 + state.time * .6;
        const x = g.crook.x + Math.cos(ang) * 2.2;
        const y = g.crook.y + Math.sin(ang) * 1.6;
        if (sprite) {
          organismSprites.draw(ctx, 'rhizobium', { x, y, height: 8, time: state.time, phase: (site.phase || 0) + i, rotation: ang * .3, flipX: i % 2 === 1 });
        } else {
          ctx.fillStyle = '#ead8ff';
          ctx.beginPath();
          ctx.ellipse(x, y, 2.4, 1.2, ang, 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  // Ponto ao longo do caminho do cordao: t em [0,1] da ponta do pelo (0) ate a
  // profundidade do primordio (1), passando pela base na proporcao dos
  // comprimentos.
  function threadPoint(site, g, t) {
    const hairLen = HAIR_LENGTH;
    const rootLen = Math.max(4, site.depth);
    const split = hairLen / (hairLen + rootLen);
    if (t <= split) {
      // desce pelo pelo: da ponta a base (curva espelhada do pelo)
      const u = t / split;
      const c = { x: g.mid.x + (g.base.x - g.mid.x) * .3, y: g.mid.y };
      const k = 1 - u;
      return {
        x: k * k * g.tip.x + 2 * k * u * c.x + u * u * g.base.x,
        y: k * k * g.tip.y + 2 * k * u * c.y + u * u * g.base.y,
      };
    }
    const u = (t - split) / (1 - split);
    const endY = site.surfaceY + rootLen;
    return {
      x: site.x + Math.sin(u * Math.PI * 1.6 + (site.phase || 0)) * 4,
      y: lerp(site.surfaceY, endY, u),
    };
  }

  function drawInfectionThread(ctx, site) {
    const index = stageIndex(site.stage);
    if (index < 2) return;
    const progress = index === 2 ? site.progress : 1;
    const g = hairGeometry(site);
    ctx.strokeStyle = `rgba(224,190,255,${.42 + progress * .5})`;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.shadowBlur = 7;
    ctx.shadowColor = '#c7a5ff';
    ctx.beginPath();
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const pnt = threadPoint(site, g, (i / steps) * progress);
      if (i === 0) ctx.moveTo(pnt.x, pnt.y); else ctx.lineTo(pnt.x, pnt.y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    const cellCount = 2 + Math.floor(progress * 5);
    const sprite = rhizobiumSpriteReady();
    for (let i = 0; i < cellCount; i++) {
      const t = (i + .5) / cellCount * progress;
      const pnt = threadPoint(site, g, t);
      const ahead = threadPoint(site, g, Math.min(1, t + .03));
      const rot = Math.atan2(ahead.y - pnt.y, ahead.x - pnt.x);
      if (sprite) {
        organismSprites.draw(ctx, 'rhizobium', {
          x: pnt.x,
          y: pnt.y,
          height: 10,
          time: state.time,
          phase: site.phase + i,
          rotation: clamp(rot - Math.PI / 2, -.6, .6),
          flipX: i % 2 === 1,
        });
        continue;
      }
      ctx.fillStyle = '#ead8ff';
      ctx.beginPath();
      ctx.ellipse(pnt.x, pnt.y, 2.8, 1.4, rot, 0, TAU);
      ctx.fill();
    }
  }

  function drawPrimordium(ctx, site) {
    const index = stageIndex(site.stage);
    if (index < 3) return;
    const development = index === 3 ? site.progress * .48 : index === 4 ? .48 + site.progress * .42 : 1;
    const radius = lerp(3, 15 + site.lobes * 1.7, development);
    const centerY = site.surfaceY + site.depth;

    ctx.save();
    ctx.translate(site.x, centerY);
    ctx.scale(1, .76);
    const gradient = ctx.createRadialGradient(-radius * .2, -radius * .25, 1, 0, 0, radius * 1.2);
    gradient.addColorStop(0, index >= 5 ? '#ffd0da' : '#f6dfc8');
    gradient.addColorStop(.62, index >= 5 ? '#df6688' : '#dba98f');
    gradient.addColorStop(1, 'rgba(94,38,50,.82)');
    ctx.fillStyle = gradient;
    ctx.strokeStyle = index >= 5 ? '#ffb2c5' : '#f1c7ac';
    ctx.lineWidth = 1.5;
    const outline = () => {
      ctx.beginPath();
      for (let i = 0; i < 18; i++) {
        const angle = i / 18 * TAU;
        const lobe = 1 + Math.sin(angle * site.lobes + site.phase) * .12 * development;
        const x = Math.cos(angle) * radius * lobe;
        const y = Math.sin(angle) * radius * lobe;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
    };
    outline();
    ctx.fill();
    ctx.stroke();

    if (index >= 4 && rhizobiumSpriteReady()) {
      // Rizobios (bacteroides) ocupando o nodulo: aparecem aos poucos enquanto
      // ele cresce, presos dentro do contorno e sem o achatamento do nodulo.
      const count = 5 + site.colony.sourceCount * 3;
      const height = clamp(radius * .62, 7, 14);
      const fill = index === 4 ? clamp(site.progress * 1.15, 0, 1) : 1;
      ctx.save();
      outline();
      ctx.clip();
      ctx.scale(1, 1 / .76);
      for (let i = 0; i < count; i++) {
        const appear = clamp(fill * count - i, 0, 1);
        if (appear <= 0) break;
        const angle = i / count * TAU + site.phase;
        const rr = radius * (.2 + (i % 4) * .15);
        organismSprites.draw(ctx, 'rhizobium', {
          x: Math.cos(angle) * rr,
          y: Math.sin(angle) * rr * .76,
          height,
          time: state.time,
          phase: site.phase + i,
          rotation: angle + Math.PI / 2,
          flipX: i % 2 === 1,
          alpha: appear * (.82 + (i % 3) * .06),
        });
      }
      ctx.restore();
    } else if (index >= 4) {
      const count = 5 + site.colony.sourceCount * 3;
      for (let i = 0; i < count; i++) {
        const angle = i / count * TAU + site.phase;
        const rr = radius * (.2 + (i % 4) * .15);
        ctx.fillStyle = index >= 5 ? '#7b254a' : '#a2697d';
        ctx.globalAlpha = .52 + (i % 3) * .15;
        ctx.beginPath();
        ctx.ellipse(Math.cos(angle) * rr, Math.sin(angle) * rr, 3.2, 1.25, angle, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawFixationFlux(ctx, site) {
    if (!site.mature || site.activity <= .08) return;
    const centerY = site.surfaceY + site.depth;
    const intensity = clamp(site.activity, 0, 1);
    for (let i = 0; i < 5; i++) {
      const t = (state.time * (.18 + i * .012) + i * .21 + site.phase) % 1;
      const angle = site.phase + i * 1.37;
      const startX = site.x + Math.cos(angle) * (36 + i * 3);
      const startY = centerY - 30 - i * 3;
      const x = lerp(startX, site.x, t);
      const y = lerp(startY, centerY, t) + Math.sin(t * Math.PI) * 8;
      ctx.globalAlpha = (.25 + intensity * .6) * (1 - Math.abs(t - .5) * .7);
      ctx.fillStyle = '#8db8ff';
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, TAU);
      ctx.fill();
    }

    for (let i = 0; i < 4; i++) {
      const t = (state.time * .22 + i * .27 + site.phase * .2) % 1;
      const x = site.x + (i - 1.5) * 5 + Math.sin(t * TAU + i) * 2;
      const y = lerp(centerY, site.surfaceY + 5, t);
      ctx.globalAlpha = .25 + intensity * .65;
      ctx.fillStyle = '#ffd783';
      ctx.beginPath();
      ctx.arc(x, y, 2.1, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.font = '700 8px Inter,system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(180,208,255,.82)';
    ctx.fillText('N₂', site.x - 27, centerY - 24);
    ctx.fillStyle = 'rgba(255,220,139,.9)';
    ctx.fillText('NH₄⁺', site.x + 26, site.surfaceY + 4);
  }

  function drawIncompatible(ctx, site) {
    ctx.strokeStyle = 'rgba(199,165,255,.45)';
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.arc(site.x, site.surfaceY - 8, 15, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function render(ctx) {
    if (!sites.size) return;
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const site of sites.values()) {
      if (site.x < state.cameraX - 160 || site.x > state.cameraX + W + 160) continue;
      if (!site.compatible) {
        drawIncompatible(ctx, site);
        continue;
      }
      // O nódulo nasce na raiz visível do agregado, colado à borda de baixo
      // dela (só desenho; o sítio continua com a profundidade da plataforma).
      const root = site.platform ? visibleRootRect(site.platform) : null;
      const shown = root && root !== site.platform ? Object.create(site) : site;
      if (shown !== site) shown.depth = Math.min(site.depth, root.h * .9);
      drawRootHair(ctx, shown);
      drawInfectionThread(ctx, shown);
      drawPrimordium(ctx, shown);
      drawFixationFlux(ctx, shown);
    }
    ctx.restore();
  }

  return { render };
}
