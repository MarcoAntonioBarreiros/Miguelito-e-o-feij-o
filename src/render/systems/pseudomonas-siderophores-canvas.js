// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { drawGlow } from '../glow-sprite.js';

import { inhibitionHalo } from '../inhibition-halo.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderPseudomonasSiderophores(ctx, view) {
  return createPainter(view).render(ctx);
}

export function renderPseudomonasDeposits(ctx, view) {
  return createPainter(view).renderDeposits(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, siderophores, colonyStates, deposits, depositsVisible, ecology } = view;

  function drawDeposit(ctx, deposit) {
    const ratio = clamp(deposit.stock / Math.max(.01, deposit.maxStock), 0, 1);
    const pulse = .92 + Math.sin(state.time * 1.7 + deposit.phase) * .08;
    const radius = deposit.radius * (.58 + ratio * .42) * pulse;
    ctx.save();
    ctx.translate(deposit.x, deposit.y);
    ctx.globalAlpha = .34 + ratio * .66;

    const halo = ctx.createRadialGradient(0, 0, 1, 0, 0, radius * 2.4);
    halo.addColorStop(0, `rgba(255,171,88,${.22 + ratio * .32})`);
    halo.addColorStop(1, 'rgba(255,123,66,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.4, 0, TAU);
    ctx.fill();

    for (let i = 0; i < 6; i++) {
      const angle = deposit.phase + i * TAU / 6;
      const rr = radius * (.25 + (i % 3) * .23);
      ctx.fillStyle = i % 2 ? '#c56543' : '#ed9755';
      ctx.strokeStyle = '#ffd091';
      ctx.lineWidth = .8;
      ctx.beginPath();
      ctx.ellipse(Math.cos(angle) * rr, Math.sin(angle) * rr * .72, 2.2 + ratio * 2.2, 1.6 + ratio * 1.4, angle, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    if (ratio > .08) {
      ctx.font = '700 8px Inter,system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,213,151,.9)';
      ctx.fillText('Fe³⁺', 0, -radius - 5);
    }
    ctx.restore();
  }

  // Os depósitos de ferro só aparecem a partir da fase em que a Pseudomonas é
  // apresentada. Antes disso eram um elemento rotulado ("Fe³⁺"), brilhando,
  // com que o aluno não podia interagir por quatro fases — contra a regra do
  // manifesto de nada aparecer antes de ser explicado. A simulação não muda:
  // sem colônia de Pseudomonas nenhum sideróforo os procura.
  function renderDeposits(ctx) {
    if (!depositsVisible()) return;
    if (!deposits().length) return;
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const deposit of deposits()) {
      if (deposit.x < state.cameraX - 80 || deposit.x > state.cameraX + W + 80) continue;
      drawDeposit(ctx, deposit);
    }
    ctx.restore();
  }

  function drawSiderophore(ctx, particle) {
    const loaded = particle.state === 'loaded';
    const color = loaded ? '#ffb15c' : '#d5ff6d';
    ctx.save();
    ctx.translate(particle.x, particle.y);
    // Brilho do hexágono: halo pré-renderizado + traço largo e fraco por
    // baixo do traço fino, no lugar do shadowBlur (um desfoque por sideróforo
    // em voo, todo quadro).
    drawGlow(ctx, 0, 0, loaded ? 17 : 13, color, loaded ? .55 : .45);
    ctx.strokeStyle = color;
    ctx.fillStyle = loaded ? '#ffcf83' : '#efffb8';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = i * TAU / 6 + particle.phase + state.time * .45;
      const x = Math.cos(angle) * 5.8;
      const y = Math.sin(angle) * 5.8;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.globalAlpha *= .35;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.globalAlpha /= .35;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, loaded ? 3.2 : 1.8, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawSuppression(ctx, entry) {
    if (entry.ironReserve <= .03) return;
    const colony = entry.colony;
    const radius = colony.radius * (1.05 + clamp(entry.ironReserve, 0, 1) * .65);
    // zona de acao dos sideroforos: halo organico (clareira + frentes de
    // moleculas que se apagam na borda), no lugar do circulo tracejado
    inhibitionHalo.draw(ctx, {
      id: `siderophore:${colony.id ?? `${Math.round(colony.x)}:${Math.round(colony.y)}`}`,
      x: colony.x, y: colony.y, radius, time: state.time,
      color: '#d5ff6d',
      strength: entry.activePressure > .06 ? 1 : .6,
      shape: 'dot', perPulse: 34, pulseEvery: 1.1, travel: 2.8,
    });
    ctx.save();
    ctx.translate(colony.x, colony.y);

    const reserveWidth = 46;
    ctx.fillStyle = 'rgba(3,18,24,.74)';
    ctx.fillRect(-reserveWidth / 2 - 2, 21, reserveWidth + 4, 7);
    ctx.fillStyle = '#d5ff6d';
    ctx.fillRect(-reserveWidth / 2, 23, reserveWidth * clamp(entry.ironReserve / 1.5, 0, 1), 3);
    ctx.font = '700 8px Inter,system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(226,255,172,.88)';
    ctx.fillText('Fe', 0, 37);
    ctx.restore();
  }

  function drawLimitedFungus(ctx, agent) {
    const pressure = clamp(agent.ironLimitation || 0, 0, 1);
    if (pressure <= .04) return;
    const noiseSeed = agent.noiseSeed || 0;
    ctx.save();
    ctx.translate(agent.x, agent.y);
    ctx.globalAlpha = .25 + pressure * .55;
    ctx.strokeStyle = '#d5ff6d';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 15 + pressure * 9 + Math.sin(state.time * 3 + noiseSeed) * 2, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 3; i++) {
      const angle = state.time * .55 + i * TAU / 3 + noiseSeed;
      ctx.fillStyle = '#d5ff6d';
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * 12, Math.sin(angle) * 8, 1.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function render(ctx) {
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const entry of colonyStates.values()) {
      if (entry.colony.x < state.cameraX - 220 || entry.colony.x > state.cameraX + W + 220) continue;
      drawSuppression(ctx, entry);
    }
    for (const particle of siderophores) {
      if (particle.x < state.cameraX - 80 || particle.x > state.cameraX + W + 80) continue;
      drawSiderophore(ctx, particle);
    }
    for (const agent of ecology.agents) {
      if (agent.type !== 'oportunista') continue;
      if (agent.x < state.cameraX - 80 || agent.x > state.cameraX + W + 80) continue;
      drawLimitedFungus(ctx, agent);
    }
    ctx.restore();
  }

  return { render, renderDeposits };
}
