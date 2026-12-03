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
  const rx = player.w * (.55 + .3 * k);
  const ry = rx * .34;
  const alpha = .24 + .46 * k * k;
  const y = plat.y + 1;
  ctx.save();
  ctx.translate(-(state.cameraX || 0), 0);
  // nao pendura na beirada: corta a largura da plataforma
  ctx.beginPath();
  ctx.rect(plat.x - 2, plat.y - 8, plat.w + 4, 30);
  ctx.clip();
  const g = ctx.createRadialGradient(cx, y, 0, cx, y, rx);
  g.addColorStop(0, `rgba(8,4,2,${alpha})`);
  g.addColorStop(.55, `rgba(8,4,2,${alpha * .6})`);
  g.addColorStop(1, 'rgba(8,4,2,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, y, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}
