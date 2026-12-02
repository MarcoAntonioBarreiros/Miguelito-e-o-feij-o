// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { organismSprites } from '../organism-sprites.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderTrichodermaColonies(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, colonies } = view;

  function drawColony(ctx, colony) {
    const growth = colony.growth;
    const pulse = 1 + Math.sin(state.time * 2.2 + colony.phase) * .05;
    const radius = (18 + colony.sourceCount * 2.8) * growth * pulse;
    ctx.save();
    ctx.translate(colony.x, colony.y);

    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, radius * 2.8);
    halo.addColorStop(0, `rgba(141,240,168,${.2 + colony.vigor * .22})`);
    halo.addColorStop(1, 'rgba(141,240,168,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 2.8, 0, TAU);
    ctx.fill();

    const spriteDrawn = organismSprites.draw(ctx, 'trichoderma', {
      x: 0,
      y: 3,
      height: 70 * Math.max(.35, growth),
      time: state.time,
      phase: colony.phase,
      alpha: colony.exhausted ? .42 : .72 + colony.vigor * .28,
      anchorY: .82,
      flipX: Math.sin(colony.phase) < 0,
    });
    if (spriteDrawn) {
      ctx.save();
      ctx.globalAlpha = 0;
    }
    ctx.strokeStyle = colony.exhausted ? 'rgba(255,130,151,.58)' : 'rgba(184,255,198,.72)';
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 7; i++) {
      const angle = -Math.PI + i / 6 * Math.PI;
      const length = radius * (.72 + (i % 3) * .16);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(angle) * length * .45, -4 - (i % 2) * 5, Math.cos(angle) * length, Math.sin(angle) * length * .28 - 3);
      ctx.stroke();
    }

    for (let i = 0; i < 8 + colony.sourceCount * 2; i++) {
      const angle = i / (8 + colony.sourceCount * 2) * TAU + colony.phase;
      const rr = radius * (.22 + (i % 4) * .17);
      ctx.fillStyle = i % 3 ? '#8df0a8' : '#ecfff1';
      ctx.globalAlpha = colony.exhausted ? .35 : .62 + (i % 3) * .1;
      ctx.beginPath();
      ctx.ellipse(Math.cos(angle) * rr, -5 + Math.sin(angle) * rr * .42, 3.8, 2.6, angle, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (spriteDrawn) ctx.restore();

    const width = 52;
    const barY = radius + 12;
    ctx.fillStyle = 'rgba(3,18,24,.82)';
    ctx.fillRect(-width / 2 - 2, barY - 2, width + 4, 8);
    ctx.fillStyle = colony.vigor > .55 ? '#8df0a8' : colony.vigor > .24 ? '#ffd36f' : '#ff8297';
    ctx.fillRect(-width / 2, barY, width * clamp(colony.vigor, 0, 1), 4);
    if (colony.rechargeIntensity > .05) {
      ctx.strokeStyle = '#d6ff94';
      ctx.strokeRect(-width / 2 - 1, barY - 1, width + 2, 6);
    }
    // Só o estado que pede ação vira texto; o resto a barra já mostra.
    if (colony.exhausted) {
      ctx.font = '700 9px Inter,system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#effff5';
      ctx.fillText('colônia exausta', 0, barY + 18);
    }
    ctx.restore();
  }

  function render(ctx) {
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const colony of colonies) drawColony(ctx, colony);
    ctx.restore();
  }

  return { render };
}
