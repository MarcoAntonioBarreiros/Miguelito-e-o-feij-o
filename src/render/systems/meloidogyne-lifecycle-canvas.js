// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { organismSprites } from '../organism-sprites.js';
import { rootEffectY } from '../rhizosphere-geometry.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderMeloidogyneLifecycle(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, eggs, juveniles, galls } = view;

  function drawEgg(ctx, m) {
    const ratio = m.eggs / Math.max(1, m.maxEggs), empty = m.eggs <= 0;
    const neutralized = Boolean(m.neutralized);
    ctx.save(); ctx.translate(m.x, m.y); ctx.globalAlpha = empty ? clamp(1 - m.emptyAge / 11, 0, .55) : 1;
    ctx.fillStyle = neutralized ? 'rgba(94,181,116,.24)' : empty ? 'rgba(180,132,105,.22)' : 'rgba(255,213,155,.28)';
    ctx.strokeStyle = neutralized ? 'rgba(141,240,168,.82)' : empty ? 'rgba(199,157,128,.25)' : 'rgba(255,235,196,.82)';
    ctx.beginPath(); ctx.ellipse(0, -2, 16 + ratio * 6, 9 + ratio * 4, 0, 0, TAU); ctx.fill(); ctx.stroke();
    for (let i = 0; i < Math.max(2, m.eggs); i++) {
      const a = i / Math.max(2, m.eggs) * TAU + m.phase, r = 3 + i % 3 * 3;
      ctx.fillStyle = neutralized ? '#9dd7a8' : i % 2 ? '#fff0cf' : '#ffd7a0'; ctx.beginPath(); ctx.ellipse(Math.cos(a) * r, -2 + Math.sin(a) * r * .48, 2.7, 1.9, a, 0, TAU); ctx.fill();
    }
    ctx.font = '700 8px Inter,system-ui'; ctx.textAlign = 'center';
    // "massa neutralizada" e confirmacao de uma acao que o jogador acabou de
    // fazer, e fica. A CONTAGEM de ovos e numero de infestacao, e o desenho da
    // massa ja mostra quantos ovos restam pelo tamanho e pela quantidade de
    // pontos — o numero por cima disso e a mesma informacao duas vezes.
    if (neutralized) { ctx.fillStyle = '#baffc7'; ctx.fillText('massa neutralizada', 0, -17); }
    else if (!empty && state.level?.traversalDebugVisible) {
      ctx.fillStyle = '#fff0cf'; ctx.fillText(`ovos ${m.eggs}`, 0, -17);
    }
    ctx.restore();
  }
  function drawJ2(ctx, j) {
    // carregado pelo Miguelito: quem desenha e o jogador (J2 agarrado na perna)
    if (j.carriedByPlayer) return;
    const caught = Boolean(j.trichodermaCaught);
    const embedded = j.state !== 'seeking', a = Math.atan2(j.vy || 0, j.vx || 1);
    const length = embedded ? 34 : 42;
    // Dentro da raiz, o J2 é desenhado na raiz visível (só desenho).
    const drawY = embedded && j.targetRoot ? rootEffectY(j.targetRoot, j.y) : j.y;
    if (organismSprites.draw(ctx, 'nematoide', {
      x: j.x,
      y: drawY,
      height: embedded ? 45 : 62,
      time: state.time,
      phase: j.phase,
      alpha: caught ? .52 : 1,
      flipX: (j.vx || 1) < 0,
      calm: j.calm || 0,
      calmKey: j,
    })) {
      ctx.save();
      ctx.font = '700 7px Inter,system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = caught ? '#baffc7' : '#fff1d5';
      ctx.fillText(embedded ? 'J2 interno' : 'J2', j.x, drawY - (embedded ? 25 : 34));
      ctx.restore();
      return;
    }
    ctx.save(); ctx.translate(j.x, drawY); ctx.rotate(a);
    ctx.shadowBlur = caught ? 10 : embedded ? 7 : 5;
    ctx.shadowColor = caught ? '#8df0a8' : embedded ? '#ff9f8f' : '#fff0cf';
    ctx.strokeStyle = caught ? '#8df0a8' : embedded ? '#ffa197' : '#fff1d5';
    ctx.lineWidth = caught ? 3 : embedded ? 2.8 : 2.35;
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const t = i / 16, x = (t - .5) * length;
      const y = Math.sin(t * Math.PI * 3 + state.time * 7 + j.phase) * (embedded ? 1.7 : caught ? .8 : 3.2);
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = caught ? '#d6ff94' : '#ffcab8'; ctx.beginPath(); ctx.arc(length / 2, 0, 2.6, 0, TAU); ctx.fill();
    ctx.font = '700 7px Inter,system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = caught ? '#baffc7' : '#fff1d5';
    ctx.fillText(embedded ? 'J2 interno' : 'J2', 0, -9);
    ctx.restore();
  }
  function drawAdultFemale(ctx, g, p) {
    if (p < .72) return;
    const maturity = clamp((p - .72) / .28 + g.femaleMaturity * .25, 0, 1.2);
    const bodyW = 9 + maturity * 12;
    const bodyH = 12 + maturity * 19;
    ctx.save();
    ctx.translate(0, 5 + Math.min(8, g.platform.h * .12));
    const gradient = ctx.createRadialGradient(-bodyW * .25, -bodyH * .2, 2, 0, 0, bodyH);
    gradient.addColorStop(0, '#fff8e8');
    gradient.addColorStop(.5, '#f4d7c4');
    gradient.addColorStop(1, '#c77d73');
    ctx.fillStyle = gradient;
    ctx.strokeStyle = '#fff1de';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(0, -bodyH * .58);
    ctx.bezierCurveTo(bodyW * .75, -bodyH * .45, bodyW, bodyH * .22, bodyW * .28, bodyH * .62);
    ctx.bezierCurveTo(0, bodyH * .78, -bodyW * .72, bodyH * .56, -bodyW * .82, 0);
    ctx.bezierCurveTo(-bodyW * .72, -bodyH * .38, -bodyW * .3, -bodyH * .55, 0, -bodyH * .58);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#8f4f55'; ctx.beginPath(); ctx.arc(0, -bodyH * .54, 2.3, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(177,94,91,.42)'; ctx.lineWidth = .8;
    for (let i = 0; i < 4; i++) {
      const yy = -bodyH * .25 + i * bodyH * .19;
      ctx.beginPath(); ctx.moveTo(-bodyW * .45, yy); ctx.quadraticCurveTo(0, yy + 3, bodyW * .5, yy - 1); ctx.stroke();
    }
    ctx.restore();
  }
  function drawGall(ctx, g) {
    const p = clamp(g.progress, 0, 1), w = 11 + p * 25, h = 8 + p * 17;
    ctx.save(); ctx.translate(g.x, g.platform.y + 2);
    const gradient = ctx.createRadialGradient(0, 3, 2, 0, 5, w);
    gradient.addColorStop(0, p > .75 ? '#ff9784' : '#e2a670'); gradient.addColorStop(.7, '#9d5b44'); gradient.addColorStop(1, 'rgba(92,49,43,.08)');
    ctx.fillStyle = gradient; ctx.strokeStyle = '#ffcd9f'; ctx.beginPath(); ctx.ellipse(0, 5, w, h, 0, 0, TAU); ctx.fill(); ctx.stroke();
    drawAdultFemale(ctx, g, p);
    const labels = { 'feeding-site': 'células gigantes', 'young-gall': 'galha jovem', 'mature-gall': 'galha madura', 'sedentary-female': 'fêmea sedentária', 'adult-female': 'fêmea adulta', 'egg-laying-female': 'fêmea + oviposição' };
    ctx.font = p >= .78 ? '700 9px Inter,system-ui' : '700 8px Inter,system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = p >= .78 ? '#fff0df' : '#ffd0b0'; ctx.fillText(labels[g.stage] || 'galha', 0, -h - 8);
    // O rotulo do estagio fica: ele diz O QUE e aquilo, e nao existe em lugar
    // nenhum alem do mundo. A porcentagem de saude maxima perdida sai — e um
    // numero de infeccao, e o painel contextual ja publica a saude da raiz.
    if (p >= .5 && state.level?.traversalDebugVisible) {
      ctx.fillStyle = '#ff9f8f';
      ctx.fillText(`−${Math.round((g.permanentPenalty || 0) * 100)}% saúde máxima`, 0, -h - 19);
    }
    ctx.restore();
  }
  function render(ctx) {
    ctx.save(); ctx.translate(-state.cameraX, 0);
      // Health bars removed per user request
    for (const g of galls) if (g.x > state.cameraX - 100 && g.x < state.cameraX + W + 100) drawGall(ctx, g);
    for (const m of eggs) if (m.x > state.cameraX - 80 && m.x < state.cameraX + W + 80) drawEgg(ctx, m);
    for (const j of juveniles) if (j.x > state.cameraX - 100 && j.x < state.cameraX + W + 100) drawJ2(ctx, j);
    ctx.restore();
  }

  return { render };
}
