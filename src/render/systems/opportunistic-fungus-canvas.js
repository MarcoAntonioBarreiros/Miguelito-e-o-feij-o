// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { organismSprites } from '../organism-sprites.js';
import { drawOpportunisticMycelium } from '../opportunistic-mycelium.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderOpportunisticFungus(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, networks, mycoparasitism } = view;

  function drawFocus(ctx, network, vigor) {
    const pulse = .82 + Math.sin(state.time * 2.4 + network.lesions[0].phase) * .12;
    if (organismSprites.draw(ctx, 'oportunista', {
      x: network.anchor.x,
      y: network.anchor.y + 6,
      height: 115 * (.9 + pulse * .1),
      time: state.time,
      phase: network.lesions[0].phase,
      // calmo nao some: a versao zen aparece inteira
      alpha: (.5 + vigor * .5) + (.5 - vigor * .5) * (network.calm || 0),
      calm: network.calm || 0,
      calmKey: network,
      anchorY: .78,
      flipX: Math.sin(network.lesions[0].phase) < 0,
    })) return;
    ctx.save();
    ctx.translate(network.anchor.x, network.anchor.y + 3);
    ctx.fillStyle = `rgba(91,18,45,${.32 + vigor * .18})`;
    ctx.strokeStyle = `rgba(255,101,137,${.48 + vigor * .38})`;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = 'rgba(255,74,119,.72)';
    ctx.shadowBlur = 9 * vigor;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14 * pulse, 7 * pulse, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = `rgba(255,184,190,${.5 + vigor * .38})`;
    ctx.beginPath();
    ctx.arc(0, -1, 3.1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawNetwork(ctx, network) {
    drawOpportunisticMycelium(ctx, network, state, mycoparasitism?.networks || []);
    // Keep the existing sprite, scale, position and animation unchanged.
    drawFocus(ctx, network, network.response?.vigor ?? 1);
  }

  function drawVigorIndicator(ctx, network) {
    const limitation = clamp(
      network.agents.reduce((sum, agent) => sum + (agent.ironLimitation || 0), 0)
        / Math.max(1, network.agents.length),
      0,
      1,
    );
    if (limitation < .08) return;
    const vigor = network.response?.vigor ?? 1;
    const x = network.anchor.x;
    const y = network.anchor.y - 38;
    // Só a barra: o número por extenso poluía a cena.
    ctx.save();
    ctx.fillStyle = 'rgba(5,18,24,.8)';
    ctx.fillRect(x - 27, y + 5, 54, 5);
    ctx.fillStyle = vigor <= .45 ? '#b9f36f' : '#ff8297';
    ctx.fillRect(x - 26, y + 6, 52 * vigor, 3);
    ctx.restore();
  }

  function render(ctx) {
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const network of networks.values()) {
      if (network.anchor.x < state.cameraX - W || network.anchor.x > state.cameraX + W * 2) continue;
      drawNetwork(ctx, network);
      drawVigorIndicator(ctx, network);
    }
    ctx.restore();
  }

  return { render };
}
