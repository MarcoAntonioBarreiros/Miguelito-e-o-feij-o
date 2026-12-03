// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { drawPhosphateCrystalCluster } from '../phosphate-crystals.js';
import { drawPhosphateLaunchRing, drawPhosphateOrb, drawPhosphateTrail } from '../phosphate-orb.js';
import { drawWorldLabel } from '../world-label.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderPhosphateSolubilization(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, shots, chargeParticles, charge, pulseState, PULSE_ARMED, settings } = view;

  function render(ctx) {
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const deposit of state.level.phosphateDeposits || []) {
      drawPhosphateCrystalCluster(ctx, deposit, state.time);
    }
    for (const pool of state.level.availablePhosphatePools || []) {
      if (pool.amount <= .001) continue;
      for (let i = 0; i < 9; i++) {
        const angle = state.time * .5 + i * TAU / 9;
        ctx.fillStyle = i % 2 ? '#f2b4ff' : '#ffc966';
        ctx.globalAlpha = .38 + Math.min(1, pool.amount) * .5;
        ctx.beginPath();
        ctx.arc(pool.x + Math.cos(angle) * (15 + i % 3 * 5), pool.y + Math.sin(angle) * (9 + i % 2 * 5), 2.2, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // A poca sabe o que lhe falta (absorptionState) e ate hoje so o Phase Lab
      // lia isso. Sem o aviso o jogador via o fosfato brilhando e nao sabia
      // que a proxima jogada e inocular micorriza numa raiz proxima.
      if (pool.absorptionState === 'waiting-mycorrhiza') {
        const pulse = .7 + .3 * Math.sin(state.time * 2.2);
        drawWorldLabel(ctx, pool.x, pool.y - 30, 'P solúvel: inocule micorriza numa raiz próxima', {
          color: '#f2b4ff', font: '800 11px Inter,system-ui', alpha: pulse, glow: 8,
        });
      }
    }
    // O fosfato viaja entre dois pontos reais: a poca solubilizada e a colonia
    // de micorriza que a esta absorvendo. Sem colonia, nada e desenhado — antes
    // havia uma polilinha fixa que se declarava hifa funcional.
    for (const pool of state.level.availablePhosphatePools || []) {
      const colony = pool.transportingColony;
      if (!colony) continue;
      for (const particle of state.level.phosphateTransportParticles || []) {
        if (particle.poolId !== pool.depositId) continue;
        const t = clamp(particle.progress, 0, 1);
        const x = pool.x + (colony.x - pool.x) * t;
        const y = pool.y + (colony.y - pool.y) * t + Math.sin(t * Math.PI) * particle.wobble;
        ctx.fillStyle = '#ffd56f';
        ctx.shadowBlur = 10;
        ctx.shadowColor = '#e4a2ff';
        ctx.globalAlpha = Math.sin(t * Math.PI) * .9 + .1;
        ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    }
    // O disparo e uma bola de luz (nucleo branco, anel violeta e dourado) com
    // rastro de cometa e gotas de acidos organicos. A bola cresce no voo porque
    // a area de acerto alarga com a distancia.
    for (const shot of shots) {
      const radius = 5 + shot.charge * 6 + shot.distance * .03;
      drawPhosphateLaunchRing(ctx, shot);
      drawPhosphateTrail(ctx, shot, radius, state.time);
      drawPhosphateOrb(ctx, shot.x, shot.y, radius, state.time, { seed: shot.originX % 13 });
    }
    // a carga converge para a bola que se forma na mao (mesmo ponto do disparo)
    const handX = state.player.x + state.player.w / 2 + (state.player.facing || 1) * 18;
    const handY = state.player.y + state.player.h * .45;
    for (const particle of chargeParticles) {
      const px = handX;
      const py = handY;
      const t = clamp(particle.progress, 0, 1);
      const x = particle.fromX + (px - particle.fromX) * t;
      const y = particle.fromY + (py - particle.fromY) * t
        + Math.sin(t * Math.PI) * particle.swing * Math.sin(particle.phase);
      ctx.fillStyle = '#e8a4ff';
      ctx.globalAlpha = Math.sin(t * Math.PI) * .85;
      ctx.beginPath(); ctx.arc(x, y, 1.8 + t * 1.6, 0, TAU); ctx.fill();
    }
    if (charge > 0) {
      // bola se formando (carregando) ou pronta (armada), com o arco dourado
      // de carga em volta
      const max = Math.max(.001, settings().maximumCharge);
      const armed = pulseState === PULSE_ARMED;
      const r = 3 + (charge / max) * 7 + (armed ? Math.sin(state.time * 6) * .8 : 0);
      drawPhosphateOrb(ctx, handX, handY, r, state.time, { fill: charge / max, droplets: armed ? 6 : 4 });
    }
    ctx.restore();
  }

  return { render };
}
