// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderMycorrhizaStructures(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, structures } = view;

  function drawPath(ctx, structure, visibleCount) {
    const points = structure.points.slice(0, Math.max(2, visibleCount));
    if (points.length < 2) return;
    const matureAlpha = structure.mature ? .92 : .34 + structure.maturity * .42;

    for (let strand = -1; strand <= 1; strand++) {
      ctx.strokeStyle = strand === 0
        ? `rgba(244,226,255,${matureAlpha})`
        : `rgba(182,137,232,${matureAlpha * .68})`;
      ctx.lineWidth = strand === 0 ? (structure.mature ? 3.4 : 2.2) : 1.3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      points.forEach((point, index) => {
        const previous = points[Math.max(0, index - 1)];
        const next = points[Math.min(points.length - 1, index + 1)];
        const angle = Math.atan2(next.y - previous.y, next.x - previous.x) + Math.PI / 2;
        const wave = Math.sin(index * 1.7 + structure.phase + strand) * (structure.mature ? 2.2 : 4.5);
        const x = point.x + Math.cos(angle) * (strand * 4 + wave);
        const y = point.y + Math.sin(angle) * (strand * 4 + wave);
        index ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      });
      ctx.stroke();
    }
  }

  function drawStructure(ctx, structure) {
    const segmentProgress = structure.progress * (structure.points.length - 1);
    const visibleCount = clamp(Math.ceil(segmentProgress) + 1, 2, structure.points.length);
    drawPath(ctx, structure, visibleCount);

    const visiblePoints = structure.points.slice(0, visibleCount);
    ctx.shadowBlur = structure.mature ? 16 : 9;
    ctx.shadowColor = '#d6afff';

    for (let i = 1; i < visiblePoints.length - 1; i++) {
      const point = visiblePoints[i];
      ctx.fillStyle = structure.mature ? '#ead3ff' : 'rgba(214,175,255,.45)';
      ctx.beginPath();
      ctx.arc(point.x, point.y, structure.mature ? 4.2 : 2.4, 0, TAU);
      ctx.fill();
    }

    const tip = visiblePoints[visiblePoints.length - 1];
    ctx.fillStyle = '#fff3ff';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 3.5 + Math.sin(state.time * 5 + structure.phase), 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;

    if (!structure.mature && Math.abs(structure.start.x - (state.cameraX + W / 2)) < W * .8) {
      const percent = Math.round((structure.progress * .72 + structure.maturity * .28) * 100);
      ctx.font = '700 10px Inter,system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f4e6ff';
      ctx.fillText(`ponte micorrízica ${percent}%`, structure.start.x, structure.start.y - 26);
    }
  }

  function render(ctx) {
    if (!structures.length) return;
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const structure of structures) {
      if (structure.end.x < state.cameraX - 180 || structure.start.x > state.cameraX + W + 180) continue;
      drawStructure(ctx, structure);
    }
    ctx.restore();
  }

  return { render };
}
