// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { microbeCatalog } from '../../data/microbes.js';
import { drawRoamingBacillusSprite } from '../bacillus-sprite.js';
import { organismSprites } from '../organism-sprites.js';
import { MICROBE_MOTION_PROFILES, ROAMING_ORGANISM_SPRITE_SIZES, myceliumPoint } from '../../procgen/microbe-shared.js';

const TAU = Math.PI * 2;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;

function drawFlagellum(ctx, stateTime, x, y, angle, length, phase, width = .8, spread = 0) {
  ctx.save();
  ctx.strokeStyle = 'rgba(225,255,242,.64)';
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 1; i <= 9; i++) {
    const u = i / 9;
    const a = angle + spread;
    const wave = Math.sin(stateTime * 8.2 - i * .82 + phase) * (2.2 + u * 5.8);
    ctx.lineTo(
      x + Math.cos(a) * length * u + Math.cos(a + Math.PI / 2) * wave,
      y + Math.sin(a) * length * u + Math.sin(a + Math.PI / 2) * wave,
    );
  }
  ctx.stroke();
  ctx.restore();
}

function drawBacterium(ctx, time, agent, profile) {
  const a = agent.angle;
  const s = agent.size * profile.scale;
  const rearX = agent.x - Math.cos(a) * 13 * s;
  const rearY = agent.y - Math.sin(a) * 13 * s;

  if (profile.flagella === 'single') {
    drawFlagellum(ctx, time, rearX, rearY, a + Math.PI, 42 * s, agent.phase, 1);
  } else if (profile.flagella === 'tuft') {
    for (let i = 0; i < 4; i++) drawFlagellum(ctx, time, rearX, rearY, a + Math.PI, 38 * s, agent.phase + i * .7, .75, (i - 1.5) * .13);
  } else if (profile.flagella === 'multi') {
    for (let i = 0; i < 3; i++) drawFlagellum(ctx, time, rearX, rearY, a + Math.PI, 36 * s, agent.phase + i * .9, .75, (i - 1) * .18);
  } else if (profile.flagella === 'peri') {
    for (let i = 0; i < 5; i++) {
      const fa = a + i / 5 * TAU;
      drawFlagellum(ctx, time, agent.x + Math.cos(fa) * 5 * s, agent.y + Math.sin(fa) * 5 * s, fa, 18 * s, agent.phase + i, .6);
    }
  }

  ctx.save();
  ctx.translate(agent.x, agent.y);
  ctx.rotate(a);
  ctx.scale(s, s);
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
  halo.addColorStop(0, `${profile.color}66`);
  halo.addColorStop(1, `${profile.color}00`);
  ctx.fillStyle = halo;
  ctx.fillRect(-26, -26, 52, 52);

  const body = ctx.createLinearGradient(-14, -5, 14, 5);
  body.addColorStop(0, '#12383b');
  body.addColorStop(.5, profile.color);
  body.addColorStop(1, '#0c282e');
  ctx.fillStyle = body;
  ctx.beginPath();
  if (profile.kind === 'curved') {
    ctx.moveTo(-14, 2);
    ctx.bezierCurveTo(-9, -8, 8, -9, 15, -1);
    ctx.bezierCurveTo(10, 7, -5, 9, -14, 2);
    ctx.closePath();
  } else {
    const h = profile.kind === 'thin' ? 7 : 9;
    const w = profile.kind === 'short' ? 22 : 28;
    ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.28)';
  ctx.lineWidth = .7;
  ctx.stroke();
  ctx.fillStyle = 'rgba(250,255,252,.55)';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(-7 + i * 4.5, Math.sin(time * 2 + agent.phase + i) * 1.2, .8, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawHyphalFragment(ctx, time, agent, profile) {
  const s = agent.size * profile.scale;
  const sway = Math.sin(time * 1.6 + agent.phase) * .22;
  ctx.save();
  ctx.translate(agent.x, agent.y);
  ctx.rotate(agent.angle + sway);

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 26 * s);
  halo.addColorStop(0, `${profile.color}55`);
  halo.addColorStop(1, `${profile.color}00`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 26 * s, 0, TAU);
  ctx.fill();

  ctx.strokeStyle = profile.color;
  ctx.lineCap = 'round';
  ctx.lineWidth = 3.1 * s;
  ctx.beginPath();
  ctx.moveTo(-15 * s, 2 * s);
  ctx.bezierCurveTo(-5 * s, -5 * s, 5 * s, 5 * s, 15 * s, -2 * s);
  ctx.stroke();

  // Ramo lateral curto: a hifa se ramifica, e e isso que a distingue.
  ctx.lineWidth = 2.1 * s;
  ctx.beginPath();
  ctx.moveTo(1 * s, 1 * s);
  ctx.quadraticCurveTo(5 * s, -7 * s, 11 * s, -9 * s);
  ctx.stroke();

  // Septos.
  ctx.strokeStyle = 'rgba(255,255,255,.42)';
  ctx.lineWidth = 1;
  for (const at of [-7, 0, 7]) {
    ctx.beginPath();
    ctx.moveTo(at * s, -3.2 * s);
    ctx.lineTo(at * s, 3.2 * s);
    ctx.stroke();
  }

  // Ponta apical mais clara: onde a hifa cresce.
  ctx.fillStyle = profile.pale || 'rgba(255,255,255,.8)';
  ctx.beginPath();
  ctx.arc(15 * s, -2 * s, 2.4 * s, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawExtraradicalMycelium(ctx, time, anchor) {
  // O micelio nasce da superficie da raiz e se espalha pelo solo em volta. Ele
  // nao flutua no ar junto com os esporos: e a parte fixa do organismo, e os
  // esporos e que se formam acima dele.
  const root = anchor.root;
  const { x: anchorX, y: anchorY } = myceliumPoint(anchor);
  const seed = Math.abs(Math.round(root.x + anchor.offset) * 73856093 ^ Math.round(root.y) * 19349663);
  const random = (index) => {
    const value = Math.sin(seed * .0001 + index * 12.9898) * 43758.5453;
    return value - Math.floor(value);
  };

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  const strands = 13;
  for (let i = 0; i < strands; i++) {
    // Angulos voltados para cima e para os lados: e para o solo que a hifa
    // cresce, nunca para dentro do bloco da raiz.
    const spread = -Math.PI * .92 + random(i) * Math.PI * .84;
    const length = 40 + random(i + 40) * 76;
    const bend = (random(i + 80) - .5) * 1.1;
    const breathe = Math.sin(time * .5 + random(i + 120) * TAU) * 2.5;
    const originX = anchorX + (random(i + 400) - .5) * root.w * .5;
    const endX = originX + Math.cos(spread) * length;
    const endY = anchorY + Math.sin(spread) * length + breathe;
    const midX = originX + Math.cos(spread + bend) * length * .52;
    const midY = anchorY + Math.sin(spread + bend) * length * .48;

    ctx.strokeStyle = `rgba(214,175,255,${.14 + random(i + 160) * .18})`;
    ctx.lineWidth = 1.3 + random(i + 200) * 1.1;
    ctx.beginPath();
    ctx.moveTo(originX, anchorY);
    ctx.quadraticCurveTo(midX, midY, endX, endY);
    ctx.stroke();

    // Ramificacao: a hifa se divide, e e isso que forma a trama do solo.
    if (random(i + 240) > .44) {
      const branchAngle = spread + (random(i + 280) - .5) * 1.1;
      const branchLength = length * (.3 + random(i + 320) * .28);
      ctx.lineWidth = .9;
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.quadraticCurveTo(
        midX + Math.cos(branchAngle) * branchLength * .6,
        midY + Math.sin(branchAngle) * branchLength * .5,
        midX + Math.cos(branchAngle) * branchLength,
        midY + Math.sin(branchAngle) * branchLength * .8,
      );
      ctx.stroke();
    }

    // Vesiculas nas pontas: reserva lipidica do fungo.
    if (random(i + 360) > .64) {
      ctx.fillStyle = 'rgba(240,228,255,.3)';
      ctx.beginPath();
      ctx.ellipse(endX, endY, 3.8, 2.7, spread, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSpore(ctx, time, agent, profile) {
  const pulse = 1 + Math.sin(time * 2.4 + agent.phase) * .08;
  const r = (profile.kind === 'conidium' ? 6.5 : 5.5) * agent.size * pulse;
  ctx.save();
  ctx.translate(agent.x, agent.y);
  ctx.rotate(agent.angle + time * (profile.kind === 'conidium' ? .35 : -.22));
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 4);
  halo.addColorStop(0, `${profile.color}70`);
  halo.addColorStop(1, `${profile.color}00`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = profile.color;
  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.lineWidth = 1;
  if (profile.kind === 'conidium') {
    // Conidio e unicelular e nao nada: nao tem flagelo. O que existe na base e
    // a cicatriz de desprendimento do conidioforo (hilo). A leitura interna vem
    // da parede espessa e das guticulas lipidicas, nao de um apendice.
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.18, r * .86, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = `${profile.pale || 'rgba(255,255,255,.5)'}`;
    ctx.globalAlpha = .5;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.02, r * .7, 0, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = .38;
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath();
    ctx.arc(r * .34, r * .16, Math.max(.9, r * .2), 0, TAU);
    ctx.arc(-r * .38, r * .26, Math.max(.7, r * .15), 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = `${profile.color}cc`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-r * 1.12, -r * .2);
    ctx.lineTo(-r * 1.12, r * .2);
    ctx.stroke();
    ctx.lineWidth = 1;
  } else {
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const aa = i / 12 * TAU;
      const rr = i % 2 ? r : r * 1.34;
      const x = Math.cos(aa) * rr;
      const y = Math.sin(aa) * rr;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.68)';
  ctx.beginPath();
  ctx.arc(-r * .22, -r * .2, Math.max(1, r * .18), 0, TAU);
  ctx.fill();
  ctx.restore();
}
export function renderMicrobeEcology(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, ecology, ensureMyceliumAnchor } = view;

  function drawLabel(ctx, zone) {
    const profile = MICROBE_MOTION_PROFILES[zone.id];
    const catalog = microbeCatalog[zone.id];
    if (!profile || !catalog) return;
    // Centro visual dos agentes que ainda pertencem a comunidade LOCAL: exclui os
    // recrutados que sairam com Miguelito (Trichoderma via recruitedUntil, outros
    // via beneficialRecruitedUntil). Assim o nome identifica a comunidade real e
    // nao fica sozinho na coordenada vazia da zona quando os agentes migram. E
    // generico — vale para qualquer comunidade movel, sem if de coordenada.
    let sumX = 0;
    let sumY = 0;
    let local = 0;
    for (const agent of ecology.agents) {
      if (agent.zoneIndex !== zone.index) continue;
      if ((agent.recruitedUntil || 0) > state.time) continue;
      if ((agent.beneficialRecruitedUntil || 0) > state.time) continue;
      sumX += agent.x;
      sumY += agent.y;
      local++;
    }
    if (!local) return; // a comunidade nao esta mais aqui: sem label solto
    const cx = sumX / local;
    const cy = sumY / local;
    const px = state.player.x + state.player.w / 2;
    const py = state.player.y + state.player.h / 2;
    if (Math.hypot(cx - px, cy - py) > 230) return;
    // Depois da apresentação o nome não volta: quem identifica o organismo é a
    // forma dele e o chip do HUD. Só o sinal de algo ainda desconhecido fica.
    const known = state.discoveredMicrobes.has(zone.id);
    if (known) return;
    const text = 'Comunidade microbiana móvel';
    ctx.save();
    ctx.font = '700 12px Inter,system-ui';
    ctx.textAlign = 'center';
    ctx.shadowBlur = 10;
    ctx.shadowColor = profile.color;
    ctx.fillStyle = known ? '#effff6' : '#d2e4dc';
    // O nome identifica a comunidade inteira, sobre o centro visual dela.
    ctx.fillText(text, cx, cy - 6);
    ctx.restore();
  }

  function render(ctx) {
    if (!ecology.active) return;
    ctx.save();
    ctx.translate(-state.cameraX, 0);

    for (const agent of ecology.agents) {
      if (agent.x < state.cameraX - 120 || agent.x > state.cameraX + W + 120) continue;
      const profile = MICROBE_MOTION_PROFILES[agent.type];
      if (!profile) continue;
      if (profile.trail && agent.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = profile.color;
        ctx.lineWidth = 1.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        agent.trail.forEach((point, index) => {
          ctx.globalAlpha = clamp(point.life, 0, 1) * .18;
          index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // O micelio extrarradicular vem antes dos agentes: o esporo se forma sobre
    // ele e precisa aparecer por baixo. A arte de cena da campanha e uma lista
    // decorativa fixa e nunca cai onde a zona real de micorriza esta.
    for (const zone of ecology.encounters) {
      if (zone.id !== 'myco') continue;
      if (zone.x < state.cameraX - 220 || zone.x > state.cameraX + W + 220) continue;
      // Sem raiz por perto nao ha micelio extrarradicular: o fungo e biotrofico
      // obrigatorio e nao se estabelece solto no solo.
      const anchor = ensureMyceliumAnchor(state, zone);
      if (anchor) drawExtraradicalMycelium(ctx, state.time, anchor);
    }

    for (const agent of ecology.agents) {
      if (agent.x < state.cameraX - 120 || agent.x > state.cameraX + W + 120) continue;
      const profile = MICROBE_MOTION_PROFILES[agent.type];
      if (!profile) continue;
      // O fungo oportunista é desenhado como rede hifal pelo sistema dedicado.
      if (agent.type === 'oportunista') continue;
      if (agent.type === 'bacillus') {
        const spriteSize = ROAMING_ORGANISM_SPRITE_SIZES.bacillus
          * agent.size * profile.scale;
        if (drawRoamingBacillusSprite(ctx, agent.x, agent.y, spriteSize, state.time, agent.phase)) continue;
      }
      const spriteType = {
        rhizobium: 'rhizobium',
        azospirillum: 'azospirillum',
        pseudomonas: 'pseudomonas',
        trichoderma: 'trichoderma',
        myco: 'micorriza',
      }[agent.type];
      if (spriteType && organismSprites.draw(ctx, spriteType, {
        x: agent.x,
        y: agent.y,
        height: ROAMING_ORGANISM_SPRITE_SIZES[agent.type]
          * agent.size * profile.scale,
        time: state.time,
        phase: agent.phase,
        flipX: agent.vx < 0,
      })) continue;
      if (profile.kind === 'hypha') drawHyphalFragment(ctx, state.time, agent, profile);
      else if (profile.kind === 'spore' || profile.kind === 'conidium') drawSpore(ctx, state.time, agent, profile);
      else drawBacterium(ctx, state.time, agent, profile);
    }

    ecology.encounters.forEach(zone => {
      if (zone.x > state.cameraX - 200 && zone.x < state.cameraX + W + 200) drawLabel(ctx, zone);
    });
    ctx.restore();
  }

  return { render };
}
