// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { organismSprites } from '../organism-sprites.js';
import { clamp, TAU } from '../../procgen/hyphal-growth.js';
import { drawArbuscule, renderHyphalNetwork } from '../hyphal-canvas.js';

export function renderMycorrhizaGrowth(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, networks, active } = view;

  function drawNetwork(ctx, network) {
    // A rede inoculada tambem produz propágulos animados, mas discretos para
    // que as hifas enraizadas continuem sendo a estrutura dominante.
    const sporeAlpha = network.colony || network.ally?.taken ? .52 : 1;
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    const sporeY = network.y + Math.sin(state.time * 1.7 + network.pulse) * 4;
    const spriteDrawn = organismSprites.draw(ctx, 'micorriza', {
      x: network.x,
      y: sporeY,
      height: 56 + network.germination * 8,
      time: state.time,
      phase: network.pulse,
      alpha: sporeAlpha,
      flipX: Math.sin(network.pulse) < 0,
    });
    if (!spriteDrawn) {
      ctx.globalAlpha = sporeAlpha;
      ctx.shadowBlur = 22;
      ctx.shadowColor = '#d6afff';
      ctx.fillStyle = '#f2ddff';
      ctx.beginPath();
      ctx.arc(network.x, sporeY, 9 + network.germination * 2, 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    if (network.hypha) {
      renderHyphalNetwork(ctx, network.hypha, state, {
        color: '#d6afff',
        core: '#f0dcff',
        tip: '#fff3ff',
      });
    }

    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const arbuscule of network.arbuscules) {
      const efficiency = clamp(arbuscule.platform?.mycorrhizaEfficiency ?? 1, .08, 1);
      ctx.save();
      ctx.globalAlpha = .28 + efficiency * .72;
      ctx.translate(arbuscule.x, arbuscule.y);
      ctx.scale(.45 + arbuscule.maturity * .55, .45 + arbuscule.maturity * .55);
      ctx.translate(-arbuscule.x, -arbuscule.y);
      drawArbuscule(ctx, arbuscule, state.time, '#d6afff');
      ctx.restore();

      if (arbuscule.maturity > .35) {
        const particles = 4;
        for (let i = 0; i < particles; i++) {
          const phase = (state.time * (.22 + i * .03) + i / particles) % 1;
          const y = arbuscule.y - 3 - phase * 30;
          ctx.fillStyle = i % 2 ? '#ffcf73' : '#d6afff';
          ctx.globalAlpha = (.35 + arbuscule.maturity * .45) * efficiency;
          ctx.beginPath();
          ctx.arc(arbuscule.x + Math.sin(state.time * 2 + i) * 4, y, 1.4 + i % 2, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    if (!network.colony && !network.ally?.taken
      && Math.abs(network.x - (state.cameraX + W / 2)) < W * .7) {
      ctx.font = '700 12px Inter,system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f4e6ff';
      ctx.shadowBlur = 10;
      ctx.shadowColor = '#d6afff';
      const stage = network.germination < .18 ? 'Esporo de micorriza' : 'Hifas de micorriza';
      ctx.fillText(stage, network.x, network.y - 28);
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function render(ctx) {
    if (!active) return;
    for (const network of networks) drawNetwork(ctx, network);
  }

  return { render };
}
