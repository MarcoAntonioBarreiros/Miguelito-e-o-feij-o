// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { drawWorldLabel } from '../world-label.js';
import { drawRootVisual } from '../platform-visuals.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderNitrogenRoot(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, nitrogenRootVisualBounds } = view;

  function drawRoot(ctx, root) {
    const progress = clamp(root.progress, 0, 1);
    const bounds = nitrogenRootVisualBounds(root, progress);
    const width = bounds.w;
    const height = bounds.h;

    ctx.save();
    ctx.lineCap = 'round';

    if (!root.developed || progress < 1) {
      drawRootVisual(ctx, {
        ...bounds,
        type: 'root',
        rootHealth: 1,
      });

      ctx.save();
      ctx.strokeStyle = progress > 0 ? '#98e287' : 'rgba(255,211,111,.85)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.roundRect(bounds.x, bounds.y, bounds.w, bounds.h, 15);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    if (progress > .38) {
      const hairProgress = clamp((progress - .38) / .62, 0, 1);
      const count = Math.floor(2 + hairProgress * 11);
      ctx.strokeStyle = `rgba(230,218,185,${.24 + hairProgress * .52})`;
      ctx.lineWidth = 1;
      for (let index = 0; index < count; index++) {
        const x = bounds.x + 14 + (index + .5) / count * Math.max(8, width - 28);
        const direction = index % 2 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(x, bounds.y + height - 2);
        ctx.quadraticCurveTo(
          x + direction * 6,
          bounds.y + height + 8,
          x + direction * 10,
          bounds.y + height + 15 + (index % 3) * 3,
        );
        ctx.stroke();
      }
    }

    const site = root.activeSite;
    if (site?.mature && (site.fixationRate || 0) >= root.requiredFixationRate && !root.developed) {
      const sourceX = site.x;
      const sourceY = site.surfaceY + site.depth;
      const targetX = bounds.x + Math.min(width * .58, root.targetWidth * .52);
      const targetY = bounds.y + height * .42;
      const distance = Math.max(80, targetX - sourceX);
      const controlOne = { x: sourceX + distance * .28, y: sourceY - 48 };
      const controlTwo = { x: targetX - distance * .24, y: targetY - 34 };
      const bezierPoint = (start, controlA, controlB, end, travel) => {
        const inverse = 1 - travel;
        return inverse ** 3 * start
          + 3 * inverse ** 2 * travel * controlA
          + 3 * inverse * travel ** 2 * controlB
          + travel ** 3 * end;
      };
      for (let index = 0; index < 9; index++) {
        const travel = (state.time * .42 + index / 9 + root.phase) % 1;
        const x = bezierPoint(sourceX, controlOne.x, controlTwo.x, targetX, travel);
        const y = bezierPoint(sourceY, controlOne.y, controlTwo.y, targetY, travel);
        const visibility = Math.sin(travel * Math.PI);
        ctx.globalAlpha = .2 + .8 * visibility;
        ctx.fillStyle = index % 2 ? '#ffd783' : '#8db8ff';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(x, y, 3.2 + (index % 2) * 1.2, 0, TAU);
        ctx.fill();
        if (index % 3 === 0 && travel > .12 && travel < .88) {
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#fff3c4';
          ctx.font = '800 8px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('N', x, y - 9);
        }
      }
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }

    // Com progresso a raiz cresce à vista; o rótulo só aparece enquanto falta N.
    if (!root.developed && progress <= 0) {
      drawWorldLabel(ctx, root.x + root.targetWidth / 2, root.y - 20, 'Sem N: nodule a raiz anterior', {
        color: '#ffd36f',
        font: '800 12px Inter,system-ui',
        glow: 12,
      });
    }
    ctx.restore();
  }

  function render(ctx) {
    const roots = state.level.nitrogenRoots || [];
    if (!roots.length) return;
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const root of roots) {
      if (root.x + root.currentWidth < state.cameraX - 100 || root.x > state.cameraX + W + 100) continue;
      drawRoot(ctx, root);
    }
    ctx.restore();
  }

  return { render };
}
