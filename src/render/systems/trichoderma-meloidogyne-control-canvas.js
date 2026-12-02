// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function quadraticPoint(a, c, b, t) {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
  };
}

export function renderTrichodermaMeloidogyneControl(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, attacks, targetPosition } = view;

  function drawHypha(ctx, attack) {
    const a = { x: attack.colony.x, y: attack.colony.y };
    const b = targetPosition(attack.target, attack.type);
    const visible = attack.state === 'search' ? attack.search : 1;
    const points = 28;
    ctx.save();
    ctx.shadowBlur = 10;
    ctx.shadowColor = '#8df0a8';
    ctx.strokeStyle = attack.aborted ? 'rgba(141,240,168,.28)' : '#8df0a8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i <= points; i++) {
      const t = Math.min(visible, i / points * visible);
      const point = quadraticPoint(a, attack.curve, b, t);
      const wave = Math.sin(t * Math.PI * 7 + state.time * 2.1 + attack.phase) * (2.5 + t * 2.5);
      const x = point.x;
      const y = point.y + wave;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    const tip = quadraticPoint(a, attack.curve, b, visible);
    ctx.fillStyle = '#effff5';
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 3.2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawContact(ctx, attack) {
    if (attack.state === 'search') return;
    const target = targetPosition(attack.target, attack.type);
    const progress = clamp(attack.contact, 0, 1);
    const lysis = clamp(attack.lysis, 0, 1);
    const coils = 2 + Math.floor(progress * 7);
    ctx.save();
    for (let i = 0; i < coils; i++) {
      const angle = state.time * (2.4 + i * .08) + attack.phase + i / coils * TAU;
      const radius = (attack.type === 'egg' ? 12 : 8) + i * (attack.type === 'egg' ? 1.8 : 1.15);
      ctx.strokeStyle = `rgba(141,240,168,${.24 + progress * .62})`;
      ctx.lineWidth = 1.15 + lysis * .5;
      ctx.beginPath();
      ctx.ellipse(
        target.x + Math.cos(angle) * 2.2,
        target.y + Math.sin(angle) * 1.5,
        radius,
        radius * .52,
        angle * .15,
        angle,
        angle + Math.PI * 1.55,
      );
      ctx.stroke();
    }

    const droplets = 3 + Math.floor(lysis * 9);
    for (let i = 0; i < droplets; i++) {
      const angle = attack.phase + i * TAU / droplets + state.time * .35;
      const radius = 7 + (i % 4) * 4;
      ctx.fillStyle = i % 2 ? '#d6ff94' : '#8df0a8';
      ctx.globalAlpha = .45 + lysis * .45;
      ctx.beginPath();
      ctx.arc(target.x + Math.cos(angle) * radius, target.y + Math.sin(angle) * radius * .55, 1.5 + lysis, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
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
