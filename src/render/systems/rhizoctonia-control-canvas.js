// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { organismSprites } from '../organism-sprites.js';
import { drawRhizoctoniaMycelium, rhizoctoniaContactPaths } from '../rhizoctonia-mycelium.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderRhizoctoniaControl(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, ensure, createRhizoctoniaAttackHyphaPath } = view;

  function drawColonizedRoot(ctx, enemy, index) {
    drawRhizoctoniaMycelium(ctx, enemy, state);
  }

  function drawStatus(ctx, enemy) {
    // Barras de status removidas a pedido do usuário
  }

  function traceAttackHypha(ctx, points) {
    ctx.beginPath();
    points.forEach((point, index) => {
      if (index) ctx.lineTo(point.x, point.y);
      else ctx.moveTo(point.x, point.y);
    });
    ctx.stroke();
  }

  function drawAttackBranches(ctx, points, enemy, halo = false) {
    const charge = clamp(enemy.rhizoCharge || 0, 0, 1);
    const branchCount = charge > .62 ? 3 : 2;
    for (let index = 0; index < branchCount; index++) {
      const pointIndex = Math.min(
        points.length - 2,
        Math.max(1, Math.round((.34 + index * .22) * (points.length - 1))),
      );
      const point = points[pointIndex];
      const previous = points[pointIndex - 1];
      const next = points[pointIndex + 1];
      const dx = next.x - previous.x;
      const dy = next.y - previous.y;
      const length = Math.max(1, Math.hypot(dx, dy));
      const side = Math.sin((enemy.phase || 0) * 1.7 + index * 2.3) < 0 ? -1 : 1;
      const normalX = -dy / length * side;
      const normalY = dx / length * side;
      const branchLength = 10 + charge * 13 + index * 2;
      const endX = point.x + normalX * branchLength + dx / length * branchLength * .32;
      const endY = point.y + normalY * branchLength + dy / length * branchLength * .32;
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.quadraticCurveTo(
        point.x + normalX * branchLength * .55,
        point.y + normalY * branchLength * .55,
        endX,
        endY,
      );
      ctx.lineWidth = halo ? 3.4 : .9;
      ctx.stroke();
    }
  }

  function drawAttack(ctx, enemy) {
    const host = enemy.hostPlatform;
    if (!host) return;
    const charge = clamp(enemy.rhizoCharge || 0, 0, 1);
    const lunging = enemy.rhizoLunge > 0;
    if (charge <= .02 && !lunging) return;
    const startX = enemy.infectionX;
    const endX = lunging
      ? (enemy.attackTipX || startX)
      : startX + enemy.rhizoAttackDirection * (45 + charge * (70 + enemy.colonization * 70));
    const startY = host.y - 10;
    const endY = startY - 4;
    const points = createRhizoctoniaAttackHyphaPath({
      startX,
      startY,
      endX,
      endY,
      phase: enemy.phase || 0,
      charge: Math.max(charge, lunging ? .8 : 0),
    });
    const anchor = rhizoctoniaContactPaths(enemy)?.anchor;
    ctx.save();
    ctx.globalAlpha = .3 + Math.max(charge, lunging ? .8 : 0) * .65;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // The existing attack still reaches its exact combat endpoint. A short
    // attached peduncle connects its base to the persistent surface network.
    const drawAttachment = () => {
      if (!anchor) return;
      ctx.beginPath(); ctx.moveTo(anchor.x, anchor.y);
      ctx.bezierCurveTo(anchor.x - enemy.rhizoAttackDirection * 4, anchor.y - 4,
        startX - enemy.rhizoAttackDirection * 5, startY + 5, startX, startY);
      ctx.stroke();
    };
    ctx.shadowColor = '#b9855f';
    ctx.shadowBlur = 3;
    ctx.strokeStyle = 'rgba(167,111,76,.30)';
    ctx.lineWidth = 4.2;
    drawAttachment();
    traceAttackHypha(ctx, points);
    drawAttackBranches(ctx, points, enemy, true);

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ead8b7';
    ctx.lineWidth = 2.15;
    drawAttachment();
    traceAttackHypha(ctx, points);
    drawAttackBranches(ctx, points, enemy, false);

    ctx.shadowColor = '#b9855f';
    ctx.shadowBlur = 3;
    ctx.fillStyle = '#f4e5c8';
    ctx.beginPath();
    ctx.arc(endX, endY, 2.7 + Math.sin(state.time * 5 + (enemy.phase || 0)) * .6, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawRhizoctoniaSprite(ctx, enemy, index) {
    const charge = clamp(enemy.rhizoCharge || 0, 0, 1);
    const pulse = 1 + Math.sin(state.time * 2.4 + index) * .05;
    organismSprites.draw(ctx, 'rhizoctonia', {
      x: enemy.x + enemy.w / 2,
      y: enemy.y + enemy.h / 2 + 2,
      height: 105 * pulse * (1 + charge * .08),
      time: state.time,
      phase: enemy.phase ?? index,
      alpha: enemy.contained ? .58 : 1,
      flipX: (enemy.rhizoAttackDirection || 1) < 0,
      calm: enemy.calm || 0,
      calmKey: enemy,
    });
  }

  function render(ctx) {
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    (state.level.enemies || []).forEach((enemy, index) => {
      if (enemy.alive && !ensure(enemy, index)) return;
      if (!enemy.hostPlatform) return;
      // A dead focus can leave damaged tissue. Healing still follows rootDamage;
      // no living network or sprite is retained after biological elimination.
      drawColonizedRoot(ctx, enemy, index);
      if (!enemy.alive) return;
      drawAttack(ctx, enemy);
      // A sheet fecha a composição na frente da hifa. Se estiver desativada,
      // o fallback procedural já foi desenhado pelo renderer principal.
      drawRhizoctoniaSprite(ctx, enemy, index);
      drawStatus(ctx, enemy);
    });
    ctx.restore();
  }

  return { render };
}
