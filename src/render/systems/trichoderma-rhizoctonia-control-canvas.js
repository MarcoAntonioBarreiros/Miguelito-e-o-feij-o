// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { rhizoctoniaContactPaths } from '../rhizoctonia-mycelium.js';
import { drawTrichodermaRhizoctoniaContact } from '../rhizoctonia-mycoparasitism.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function quadraticPoint(a, c, b, t) {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}

export function renderTrichodermaRhizoctoniaControl(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, attacks, targetPosition } = view;

  function drawHypha(ctx, attack) {
    const a = { x: attack.colony.x, y: attack.colony.y };
    // Presentation reaches the actual mycelial attachment on the existing
    // root. Detection, distance, contact timing and targetPosition above keep
    // their original biological and combat meanings.
    const b = rhizoctoniaContactPaths(attack.enemy)?.anchor || targetPosition(attack.enemy);
    const visible = attack.state === 'search' ? attack.search : 1;
    const points = 32;
    const hyphaPoint = t => {
      const point = quadraticPoint(a, attack.curve, b, t);
      const wave = Math.sin(t * Math.PI * 8 + attack.phase) * (2.2 + t * 3.6) * Math.sin(t * Math.PI);
      return { x: point.x, y: point.y + wave };
    };
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = attack.aborted ? 'rgba(133,153,102,.28)' : '#a9bb80';
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= points; i++) {
      const t = i / points * visible;
      const point = hyphaPoint(t);
      const x = point.x;
      const y = point.y;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    const branchCount = Math.floor(visible * 7);
    for (let i = 1; i <= branchCount; i++) {
      const t = i / 8 * visible;
      const point = hyphaPoint(t);
      const direction = i % 2 ? -1 : 1;
      const length = 10 + t * 16;
      ctx.strokeStyle = 'rgba(190,206,149,.58)';
      ctx.lineWidth = .95;
      ctx.beginPath();
      ctx.moveTo(point.x, point.y);
      ctx.quadraticCurveTo(point.x + direction * length * .45, point.y - 7, point.x + direction * length, point.y - 2 + Math.sin(i + attack.phase) * 3);
      ctx.stroke();
    }

    const tip = hyphaPoint(visible);
    ctx.fillStyle = '#d4dda9';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 2.1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawContact(ctx, attack) {
    drawTrichodermaRhizoctoniaContact(ctx, attack, state);
  }

  function render(ctx) {
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const attack of attacks.values()) {
      ctx.globalAlpha = attack.completed || attack.aborted ? clamp(1 - attack.fading, 0, 1) : 1;
      drawHypha(ctx, attack);
      drawContact(ctx, attack);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  return { render };
}
