// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { organismSprites } from '../organism-sprites.js';
import { MICROBE_MOTION_PROFILES } from '../../procgen/microbe-shared.js';

const TAU = Math.PI * 2;

export function renderBeneficialInoculants(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, colonies, followers, ecology, pulseLowVigor, PROFILES } = view;

  function drawRecruitmentHalo(ctx, agent, color, playerX, playerY) {
    const seed = agent.noiseSeed ?? agent.phase ?? 0;
    ctx.strokeStyle = `${color}66`;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 7]);
    ctx.beginPath();
    ctx.moveTo(agent.x, agent.y);
    ctx.quadraticCurveTo((agent.x + playerX) / 2, Math.min(agent.y, playerY) - 22, playerX, playerY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = color;
    ctx.globalAlpha = .65;
    ctx.beginPath();
    ctx.arc(agent.x, agent.y, 12 + Math.sin(state.time * 3 + seed) * 2, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawFollowerTrails(ctx) {
    const playerX = state.player.x + state.player.w / 2;
    const playerY = state.player.y + state.player.h / 2;
    // Organismos beneficos recrutados por este sistema.
    for (const agent of followers()) {
      drawRecruitmentHalo(ctx, agent, PROFILES[agent.type].color, playerX, playerY);
    }
    // Trichoderma recrutado vive em trichoderma-recruitment.js (recruitedUntil),
    // fora do sistema benefico, mas o feedback de recrutamento e comum. Enquanto
    // ataca (hyphalAttack) mantem apenas o proprio ring de ataque, intocado.
    for (const agent of ecology.agents) {
      if (agent.type !== 'trichoderma') continue;
      if ((agent.recruitedUntil || 0) <= state.time || agent.hyphalAttack) continue;
      drawRecruitmentHalo(ctx, agent, MICROBE_MOTION_PROFILES.trichoderma.color, playerX, playerY);
    }
  }

  function drawColony(ctx, colony) {
    // The Bacillus lifecycle draws its adherent cells INSIDE the EPS coating.
    // Rendering the generic colony too would duplicate five floating sprites.
    if (colony.type === 'bacillus') return;
    const profile = PROFILES[colony.type];
    const growth = colony.growth;
    const pulse = 1 + Math.sin(state.time * 2 + colony.phase) * .045;
    const radius = (16 + colony.sourceCount * 3.2) * growth * pulse;
    ctx.save();
    ctx.translate(colony.x, colony.y);

    // Sem halo permanente: o vigor aparece como pulso de particulas
    // (pulseLowVigor) e o efeito de inoculacao acontece so uma vez.

    ctx.fillStyle = profile.color;
    ctx.strokeStyle = profile.pale;
    ctx.lineWidth = 1.2;
    const cellCount = 7 + colony.sourceCount * 3;
    const colonySpriteType = colony.type === 'myco' ? 'micorriza' : colony.type;
    const colonySpriteStatus = organismSprites.status(colonySpriteType);
    const colonySpriteReady = colonySpriteStatus.enabled && colonySpriteStatus.loaded && !colonySpriteStatus.failed;
    // Na inoculacao os organismos chegam nadando (physics-vfx-director) e cada
    // um so e desenhado aqui depois de chegar. Colonias sem esse efeito
    // (autorais, carregadas) mostram os tres de cara.
    const arrived = colony.age > 2.4 ? 3 : (colony.arrivedCells ?? 3);
    for (let i = 0; i < cellCount; i++) {
      const angle = i / cellCount * TAU + colony.phase;
      const rr = radius * (.25 + (i % 4) * .18);
      const x = Math.cos(angle) * rr;
      const y = -4 + Math.sin(angle) * rr * .48;
      ctx.globalAlpha = colony.dormant ? .32 : .55 + (i % 3) * .14;
      ctx.beginPath();
      if (colony.type === 'rhizobium') {
        if (colonySpriteReady) {
          if (i < arrived) organismSprites.draw(ctx, 'rhizobium', {
            x: (i - 1) * 25,
            y: -22 + Math.sin(state.time * 2 + i) * 3,
            height: 55,
            time: state.time,
            phase: colony.phase + i,
            alpha: colony.dormant ? .45 : 1,
            flipX: i === 0,
          });
        } else {
          ctx.ellipse(x, y, 4.5, 2.4, angle + .4, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
      } else if (colony.type === 'azospirillum') {
        if (colonySpriteReady) {
          if (i < arrived) organismSprites.draw(ctx, 'azospirillum', {
            x: (i - 1) * 25,
            y: -24 + Math.sin(state.time * 2 + i) * 3,
            height: 64,
            time: state.time,
            phase: colony.phase + i,
            alpha: colony.dormant ? .42 : 1,
            flipX: i === 0,
          });
        } else {
          ctx.ellipse(x, y, 5.3, 1.8, angle, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
      } else if (colony.type === 'pseudomonas' || colony.type === 'myco') {
        if (colonySpriteReady) {
          const spriteType = colony.type === 'myco' ? 'micorriza' : 'pseudomonas';
          if (i < arrived) organismSprites.draw(ctx, spriteType, {
            x: (i - 1) * 24,
            y: -21 + Math.sin(state.time * 2.1 + i) * 3,
            height: colony.type === 'myco' ? 50 : 57,
            time: state.time,
            phase: colony.phase + i,
            alpha: colony.dormant ? .4 : .95,
            flipX: i === 0,
          });
        } else {
          ctx.ellipse(x, y, 4.8, 2, angle - .25, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        ctx.ellipse(x, y, 4.8, 2, angle - .25, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // Sem barra e sem nome: o estado vive no halo, e o organismo foi o próprio
    // jogador que inoculou — a forma dele basta para identificá-lo.
    ctx.restore();
  }

  function render(ctx) {
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    drawFollowerTrails(ctx);
    for (const colony of colonies) {
      if (colony.x < state.cameraX - 180 || colony.x > state.cameraX + W + 180) continue;
      drawColony(ctx, colony);
    }
    ctx.restore();
  }

  return { render };
}
