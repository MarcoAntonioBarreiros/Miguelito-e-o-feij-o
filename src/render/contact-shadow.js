// Sombra de contato: oclusao de ambiente debaixo dos pes do Miguelito.
//
// Nao depende das luzes dinamicas (o 2,5D projeta as suas): e a mancha escura
// que qualquer corpo apoiado deixa no solo. Encolhe e clareia com a altura do
// salto e volta cheia ao pousar — e isso que "cola" o personagem no chao.
// Desenhada por cima do terreno e por baixo dos organismos, cortada aos
// limites da plataforma (nao pendura na beirada).
const TAU = Math.PI * 2;

const REACH = 170;   // altura (px) acima da qual a sombra some

function platformUnder(level, cx, feetY, prefer) {
  if (prefer && cx >= prefer.x && cx <= prefer.x + prefer.w) return prefer;
  let best = null;
  for (const p of level.platforms || []) {
    if (p.recovery && level.recoveryPlatformsDisabled) continue;
    if (cx < p.x || cx > p.x + p.w) continue;
    if (p.y < feetY - 6) continue;
    if (!best || p.y < best.y) best = p;
  }
  return best;
}

export function drawContactShadow(ctx, state) {
  const player = state?.player;
  const level = state?.level;
  if (!player || !level || !player.alive || state.introFall) return;
  const cx = player.x + player.w / 2;
  const feetY = player.y + player.h;
  const plat = platformUnder(level, cx, feetY, player.onGround ? player.supportPlatform : null);
  if (!plat) return;
  const height = Math.max(0, plat.y - feetY);
  if (height > REACH) return;
  const k = 1 - height / REACH;            // 1 no chao, 0 longe
  const rx = player.w * (.75 + .35 * k);
  const ry = Math.max(2.5, rx * .17);      // bem achatada: fica deitada no solo
  const alpha = .2 + .4 * k * k;
  const y = plat.y + ry * .7;              // inteira abaixo da linha do chao
  ctx.save();
  ctx.translate(-(state.cameraX || 0), 0);
  // nada acima da linha do chao, nada pendurado na beirada
  ctx.beginPath();
  ctx.rect(plat.x - 2, plat.y, plat.w + 4, ry * 2.4);
  ctx.clip();
  // difusao: gradiente escalado junto com a elipse (apaga ate zero em todas
  // as direcoes), queda gaussiana como no halo
  ctx.translate(cx, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(6,3,2,${alpha})`);
  g.addColorStop(.3, `rgba(6,3,2,${alpha * .7})`);
  g.addColorStop(.6, `rgba(6,3,2,${alpha * .28})`);
  g.addColorStop(.85, `rgba(6,3,2,${alpha * .06})`);
  g.addColorStop(1, 'rgba(6,3,2,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}
