// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { inhibitionHalo } from '../inhibition-halo.js';
import { drawBacillusBiofilm } from '../bacillus-biofilm.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderBacillusBioprotection(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, colonyStates, ecology } = view;

  function drawSpores(ctx, entry) {
    if (entry.mode !== 'spores' && entry.mode !== 'germinating' && entry.mode !== 'sporulating') return;
    const colony = entry.colony;
    const germination = entry.mode === 'germinating' ? entry.germination : 0;
    ctx.save();
    ctx.translate(colony.x, colony.y - 5);
    for (let i = 0; i < entry.sporeCount; i++) {
      const angle = entry.phase + i * TAU / entry.sporeCount;
      const ring = 12 + (i % 4) * 5;
      const x = Math.cos(angle) * ring;
      const y = Math.sin(angle) * ring * .48;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle + .35);
      ctx.fillStyle = entry.mode === 'spores' ? '#d9b56c' : '#d6ff94';
      ctx.strokeStyle = '#fff0bd';
      ctx.lineWidth = 1.1;
      ctx.globalAlpha = .58 + (i % 3) * .12;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.2, 2.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      if (germination > 0) {
        ctx.strokeStyle = '#8ff4e8';
        ctx.beginPath();
        ctx.moveTo(3.5, 0);
        ctx.quadraticCurveTo(6 + germination * 5, -2, 8 + germination * 10, -germination * 5);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawLimitedFungus(ctx, agent) {
    const pressure = clamp(agent.bacillusAntibiosis || 0, 0, 1);
    if (pressure <= .04) return;
    const seed = Number.isFinite(agent.noiseSeed) ? agent.noiseSeed : 0;
    ctx.save();
    ctx.translate(agent.x, agent.y);
    ctx.globalAlpha = .3 + pressure * .55;
    ctx.strokeStyle = '#ffd77e';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([2, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 16 + pressure * 10 + Math.sin(state.time * 3 + seed) * 2, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 4; i++) {
      const angle = state.time * .48 + seed + i * TAU / 4;
      ctx.fillStyle = i % 2 ? '#ffd77e' : '#9effdf';
      ctx.beginPath();
      ctx.arc(Math.cos(angle) * 13, Math.sin(angle) * 8, 1.6, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // Duas barras rotuladas por colonia empilhavam retangulo, texto e fundo preto
  // sobre a cena inteira — e uma colonia madura nunca esta sozinha. Aqui a
  // reserva vira o que ela e de fato: substancia difundindo no solo. A
  // quantidade se le pela densidade e pelo alcance da difusao, nao por um
  // numero, e a colonia continua parecendo uma colonia.
  function drawDiffusion(ctx, entry, amount, palette, seed) {
    const spread = 16 + amount * 26;
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, spread);
    halo.addColorStop(0, palette.core);
    halo.addColorStop(.55, palette.mid);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = .15 + amount * .4;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.ellipse(0, 6, spread, spread * .62, 0, 0, TAU);
    ctx.fill();

    // As particulas sobem e se dispersam como difusao real, e nascem em numero
    // proporcional a reserva: pouca reserva, poucas particulas.
    const count = Math.round(amount * 9);
    ctx.globalAlpha = 1;
    for (let index = 0; index < count; index++) {
      const phase = (state.time * .34 + seed + index / Math.max(1, count)) % 1;
      const angle = seed * TAU + index * 2.399;
      const distance = spread * (.25 + phase * .8);
      const x = Math.cos(angle) * distance;
      const y = 6 + Math.sin(angle) * distance * .5 - phase * 13;
      ctx.globalAlpha = (1 - phase) * (.32 + amount * .5);
      ctx.fillStyle = palette.dot;
      ctx.beginPath();
      ctx.arc(x, y, 1.5 + (index % 3) * .5, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawReserve(ctx, entry) {
    if (entry.mode === 'spores') return;
    const colony = entry.colony;
    const seed = (colony.x % 97) / 97;

    const antibiotic = clamp(entry.antibioticReserve / 1.25, 0, 1);
    if (antibiotic > .01) {
      ctx.save();
      ctx.translate(colony.x, colony.y);
      drawDiffusion(ctx, entry, antibiotic, {
        core: 'rgba(255,205,120,.5)', mid: 'rgba(255,180,80,.16)', dot: '#ffd77e',
      }, seed);
      ctx.restore();
    }

    const phosphate = clamp(entry.phosphateMetaboliteReserve || 0, 0, 1);
    if (phosphate > .01) {
      ctx.save();
      ctx.translate(colony.x, colony.y);
      drawDiffusion(ctx, entry, phosphate, {
        core: 'rgba(214,140,255,.44)', mid: 'rgba(190,110,255,.14)', dot: '#dc8cff',
      }, seed + .37);
      ctx.restore();
    }
  }

  function render(ctx) {
    if (!colonyStates.size) return;
    const visibleWidth = state.visibleWorldWidth || W / Math.max(.1, state.cameraZoom || 1);
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const entry of colonyStates.values()) {
      if (entry.colony.x < state.cameraX - 230 || entry.colony.x > state.cameraX + visibleWidth + 230) continue;
      // zona de antibiose (lipopeptideos): mesmo halo organico da Pseudomonas,
      // em tracos curtos ambar; raio identico ao da logica (applyAntibiosis)
      const active = ['adhesion', 'matrix', 'mature', 'antibiosis', 'sporulating', 'germinating'].includes(entry.mode)
        && entry.maturity >= .68 && entry.antibioticReserve > .015;
      if (active) {
        const colony = entry.colony;
        inhibitionHalo.draw(ctx, {
          id: `antibiosis:${colony.id ?? `${Math.round(colony.x)}:${Math.round(colony.y)}`}`,
          x: colony.x, y: colony.y, radius: 82 + entry.maturity * 42 + (colony.sourceCount || 1) * 11,
          time: state.time, color: '#ffd77e', strength: entry.activePressure > .06 ? 1 : .6,
          shape: 'dash', perPulse: 30, pulseEvery: 1.3, travel: 2.6,
        });
      }
      drawBacillusBiofilm(ctx, { entry }, state.time);
      drawSpores(ctx, entry);
      drawReserve(ctx, entry);
    }
    for (const agent of ecology.agents) {
      if (agent.type === 'oportunista') drawLimitedFungus(ctx, agent);
    }
    ctx.restore();
  }

  return { render };
}
