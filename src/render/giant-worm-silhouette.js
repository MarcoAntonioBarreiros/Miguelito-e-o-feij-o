// Silhueta 2D da minhoca gigante (versao da escola)
// ==================================================
//
// No 2,5D a minhoca e um corpo na GPU (experimental/2_5d/gl/giant-worm.js).
// Na 2D ela e esta silhueta leitosa na camada mais profunda do paralaxe:
// cor pastel, bem transparente, peristalse so de espessura (como a aprovada
// no 2,5D), nada de desfoque por `shadowBlur`/`filter` — o corpo e um disco
// macio pre-renderizado UMA vez, carimbado ao longo da curva num canvas de
// trabalho, e esse canvas entra na cena com um unico `globalAlpha`. Custo:
// ~70 drawImage pequenos + 1 drawImage de tela por quadro, so enquanto ela
// esta visivel.
//
// Quem diz onde ela esta e `state.giantWorm` (giant-worm-event.js): sentido,
// velocidade, comprimento, largura, tempo de passagem e a camera no instante
// em que entrou. A cabeca entra pela borda oposta ao sentido e atravessa a
// tela devagar; a camada tem paralaxe profundo (0,055), entao mover a camera
// quase nao a move.
const TAU = Math.PI * 2;
const SEGMENTS = 72;
const DISC = 64;

export const GIANT_WORM_2D = Object.freeze({
  alpha: .17,              // transparencia da silhueta inteira
  color: '232,204,196',    // rosa-bege pastel
  clitellum: '236,186,178',
  castColor: 'rgba(214,190,170,.55)',
  parallax: .055,          // igual ao fundo profundo
});

function softDisc(createCanvas, rgb) {
  const canvas = createCanvas?.();
  if (!canvas) return null;
  canvas.width = DISC;
  canvas.height = DISC;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(DISC / 2, DISC / 2, 0, DISC / 2, DISC / 2, DISC / 2);
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(.55, `rgba(${rgb},.85)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, DISC, DISC);
  return canvas;
}

export function createGiantWormSilhouette({ createCanvas = null } = {}) {
  let disc = null;
  let discClitellum = null;
  let work = null;

  function ensure(width, height) {
    if (!disc) disc = softDisc(createCanvas, GIANT_WORM_2D.color);
    if (!discClitellum) discClitellum = softDisc(createCanvas, GIANT_WORM_2D.clitellum);
    if (!work) {
      const canvas = createCanvas?.();
      const ctx = canvas?.getContext?.('2d');
      work = ctx ? { canvas, ctx } : null;
    }
    if (work && (work.canvas.width !== width || work.canvas.height !== height)) {
      work.canvas.width = width;
      work.canvas.height = height;
    }
    return Boolean(disc && work);
  }

  // Posicao da cabeca na tela: entra pela borda oposta ao sentido e anda
  // `speed` px/s; a camera que se moveu desde a entrada conta com o paralaxe.
  function headX(gw, viewportWidth, cameraX) {
    const start = gw.dir > 0 ? -viewportWidth * .35 : viewportWidth * 1.35;
    return start + gw.dir * gw.speed * gw.t - (cameraX - (gw.startCameraX || 0)) * GIANT_WORM_2D.parallax;
  }

  function draw(ctx, gw, { viewportWidth, viewportHeight, cameraX = 0, time = 0 } = {}) {
    if (!gw || gw.stage !== 'passage' || !ensure(Math.ceil(viewportWidth), Math.ceil(viewportHeight))) return false;
    const hx = headX(gw, viewportWidth, cameraX);
    // Mais baixa que a GL (que fica em torno do centro da camera): na 2D o
    // terreno costuma cobrir o meio da tela e o fundo profundo aparece embaixo.
    const baseY = viewportHeight * (.66 + (gw.yFrac || 0) * .6);
    const length = gw.length || 3600;
    const width = (gw.width || 170) * .55;      // mais fina que a GL: e silhueta, nao corpo
    const step = length / SEGMENTS;
    const w = work.ctx;
    w.setTransform(1, 0, 0, 1, 0, 0);
    w.clearRect(0, 0, work.canvas.width, work.canvas.height);
    let drew = false;
    for (let i = 0; i <= SEGMENTS; i++) {
      const s = i * step;                        // distancia atras da cabeca
      const u = s / length;                      // 0 cabeca .. 1 cauda
      const x = hx - gw.dir * s;
      if (x < -width * 2 || x > viewportWidth + width * 2) continue;
      // ondulacao lenta do corpo + peristalse so de espessura (nunca gira)
      const y = baseY + Math.sin(s * .0035 - time * .45 * gw.dir) * 22 + Math.sin(s * .011 + time * .2) * 6;
      const taper = u < .12 ? .78 + u / .12 * .22 : 1 - .32 * Math.pow(Math.max(0, (u - .3) / .7), 1.4);
      const peristalsis = 1 + .11 * Math.sin(s * .02 - time * 2.1);
      const clitellum = Math.exp(-Math.pow((u - .3) / .05, 2));
      const r = width * taper * peristalsis * (1 + .16 * clitellum);
      const sprite = clitellum > .4 ? discClitellum : disc;
      w.drawImage(sprite, x - r, y - r, r * 2, r * 2);
      drew = true;
    }
    if (!drew) return false;
    ctx.save();
    ctx.globalAlpha = GIANT_WORM_2D.alpha;
    ctx.drawImage(work.canvas, 0, 0);
    ctx.restore();
    return true;
  }

  // Coprolitos: pontinhos pastel no solo do fundo, esmaecendo no rastro.
  function drawCasts(ctx, gw, { viewportWidth, viewportHeight, cameraX = 0, time = 0 } = {}) {
    if (!gw || !Array.isArray(gw.casts) || !gw.casts.length) return;
    if (gw.stage !== 'trail') return;
    const fade = Math.max(0, 1 - gw.t / Math.max(1, gw.stageDuration || 30));
    if (fade <= 0) return;
    const shift = (cameraX - (gw.startCameraX || 0)) * GIANT_WORM_2D.parallax;
    ctx.save();
    ctx.fillStyle = GIANT_WORM_2D.castColor;
    for (const cast of gw.casts) {
      const x = cast.xFrac * viewportWidth - shift;
      const y = viewportHeight * (.66 + cast.yFrac * .6);
      const twinkle = .7 + .3 * Math.sin(time * 1.3 + cast.phase);
      ctx.globalAlpha = fade * twinkle;
      ctx.beginPath();
      ctx.arc(x, y, cast.r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  return { draw, drawCasts, headX };
}
