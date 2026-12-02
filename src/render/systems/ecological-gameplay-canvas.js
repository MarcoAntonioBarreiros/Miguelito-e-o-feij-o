// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { H, W } from '../../core/constants.js';
import { drawBacillusBiofilm } from '../bacillus-biofilm.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderEcologicalGameplay(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, clouds, biofilms, formingBiofilms } = view;

  function drawCloud(ctx, cloud) {
    const life = clamp(cloud.life / cloud.maxLife, 0, 1);
    const alpha = Math.min(1, life * 2.5);
    const gradient = ctx.createRadialGradient(cloud.x, cloud.y, 4, cloud.x, cloud.y, cloud.radius);
    gradient.addColorStop(0, `rgba(207,255,136,${.24 * alpha})`);
    gradient.addColorStop(.5, `rgba(183,243,107,${.12 * alpha})`);
    gradient.addColorStop(1, 'rgba(183,243,107,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(cloud.x, cloud.y, cloud.radius, 0, TAU);
    ctx.fill();
    for (let i = 0; i < 18; i++) {
      const angle = i / 18 * TAU + state.time * (.12 + (i % 3) * .04) + cloud.phase;
      const radius = cloud.radius * (.18 + (i % 6) / 7);
      ctx.globalAlpha = alpha * (.25 + (i % 4) * .1);
      ctx.fillStyle = i % 2 ? '#d6ff94' : '#b7f36b';
      ctx.beginPath();
      ctx.arc(cloud.x + Math.cos(angle) * radius, cloud.y + Math.sin(angle * 1.3) * radius * .55, 1.5 + i % 3, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawInfection(ctx) {
    const infection = clamp(state.player.infection || 0, 0, 1);
    if (infection <= .01) return;
    const px = state.player.x + state.player.w / 2;
    const py = state.player.y + state.player.h / 2;
    const count = 2 + Math.floor(infection * 6);
    for (let i = 0; i < count; i++) {
      const angle = i / count * TAU + state.time * (.55 + i * .04);
      const radius = 22 + (i % 3) * 6;
      ctx.fillStyle = '#ff8297';
      ctx.shadowBlur = 12;
      ctx.shadowColor = '#ff6f91';
      ctx.globalAlpha = .4 + infection * .5;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const aa = k / 10 * TAU;
        const rr = k % 2 ? 3.5 : 5.5;
        const x = px + Math.cos(angle) * radius + Math.cos(aa) * rr;
        const y = py + Math.sin(angle) * radius * .65 + Math.sin(aa) * rr;
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vignette = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .25, W / 2, H / 2, Math.max(W, H) * .72);
    vignette.addColorStop(0, 'rgba(255,70,110,0)');
    vignette.addColorStop(1, `rgba(130,10,48,${infection * .22})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function render(ctx) {
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const cloud of clouds) drawCloud(ctx, cloud);
    for (const candidate of formingBiofilms.values()) {
      // This alternate ecological pathway has its own real formation progress.
      drawBacillusBiofilm(ctx, { film: candidate, progress: clamp(candidate.progress / 3.4, 0, 1) * .42,
        platforms: state.level.platforms }, state.time);
    }
    for (const film of biofilms) {
      // Managed films use entry.maturity in bacillusBioprotection.render; their
      // generic growth is a different clock and would cover the new film twice.
      if (!film.bacillusManaged) drawBacillusBiofilm(ctx, { film,
        progress: .42 + clamp(film.growth || 0, 0, 1) * .58,
        platforms: state.level.platforms }, state.time);
    }
    // A infeccao (Rhizoctonia) agora e desenhada no proprio Miguelito, por cima
    // do corpo (render/player-afflictions.js); as estrelas em orbita saem.
    ctx.restore();
  }

  return { render };
}
