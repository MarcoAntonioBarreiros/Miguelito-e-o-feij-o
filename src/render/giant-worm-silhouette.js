// Silhueta 2D da minhoca gigante (versao da escola)
// ==================================================
//
// No 2,5D a minhoca e um corpo na GPU (experimental/2_5d/gl/giant-worm.js).
// Na 2D ela e esta silhueta pastel na camada mais profunda do paralaxe: um
// UNICO poligono (borda superior e inferior do corpo ao longo da curva), cor
// chapada, borda nitida, tudo com um so `globalAlpha` — nada de desfoque. A
// 1ª versao carimbava discos macios e lia como nevoa: nao se identificava
// nada. Peristalse so de espessura (como a aprovada no 2,5D), clitelo um
// pouco mais claro e mais largo, prostomio e cauda em calota.
//
// Quem diz onde ela esta e `state.giantWorm` (giant-worm-event.js): sentido,
// velocidade, comprimento, largura, tempo de passagem e a camera no instante
// em que entrou. A cabeca entra pela borda oposta ao sentido e atravessa a
// tela devagar; a camada tem paralaxe profundo (0,055), entao mover a camera
// quase nao a move.
const TAU = Math.PI * 2;
const SEGMENTS = 96;

// `?minhocaAlpha=0.6` na URL ajusta a opacidade no jogo (calibracao).
function alphaFromUrl() {
  try {
    const raw = globalThis.location?.search ? new URLSearchParams(globalThis.location.search).get('minhocaAlpha') : null;
    const value = raw == null ? NaN : Number(raw);
    return Number.isFinite(value) ? Math.min(1, Math.max(.05, value)) : null;
  } catch { return null; }
}

export const GIANT_WORM_2D = Object.freeze({
  alpha: alphaFromUrl() ?? .55,   // opacidade da silhueta inteira
  color: 'rgb(226,196,188)',   // rosa-bege pastel
  clitellum: 'rgb(238,214,206)',
  belly: 'rgb(196,162,156)',
  edge: 'rgba(120,84,80,.35)', // contorno fino: e ele que faz a forma ler
  castColor: 'rgba(214,190,170,.55)',
  parallax: .055,          // igual ao fundo profundo
  // faixa vertical da cabeca (fracao da altura da tela): quarto inferior,
  // mas com folga para o corpo inteiro caber na tela
  band: Object.freeze([.74, .90]),
});

export function createGiantWormSilhouette({ createCanvas = null } = {}) {
  let work = null;
  let pad = 0;

  // Canvas de trabalho com MARGEM vertical: o corpo ondula e a cauda pode
  // descer abaixo da faixa; sem margem o canvas cortava o corpo numa linha
  // reta (foi o "corte" visto na 2D).
  function ensure(width, height, margin) {
    if (!work) {
      const canvas = createCanvas?.();
      const ctx = canvas?.getContext?.('2d');
      work = ctx ? { canvas, ctx } : null;
    }
    if (!work) return false;
    pad = Math.ceil(margin);
    const w = Math.ceil(width);
    const h = Math.ceil(height) + pad * 2;
    if (work.canvas.width !== w || work.canvas.height !== h) {
      work.canvas.width = w;
      work.canvas.height = h;
    }
    return true;
  }

  // Posicao da cabeca na tela: entra pela borda oposta ao sentido e anda
  // `speed` px/s; a camera que se moveu desde a entrada conta com o paralaxe.
  function headX(gw, viewportWidth, cameraX) {
    const start = gw.dir > 0 ? -viewportWidth * .35 : viewportWidth * 1.35;
    return start + gw.dir * gw.speed * gw.t - (cameraX - (gw.startCameraX || 0)) * GIANT_WORM_2D.parallax;
  }

  // Calota nas pontas (como o corpo GL): q = fracao percorrida da ponta
  function cap(k, span, pow) {
    const q = Math.min(1, k / span);
    return Math.pow(Math.sqrt(Math.max(0, 1 - (1 - q) * (1 - q))), pow);
  }

  function draw(ctx, gw, { viewportWidth, viewportHeight, cameraX = 0, time = 0 } = {}) {
    if (!gw || gw.stage !== 'passage') return false;
    const length = gw.length || 3600;
    const half = ((gw.width || 170) * .6) / 2;  // raio maximo: um pouco mais fina que a GL
    if (!ensure(viewportWidth, viewportHeight, half * 2.5 + 40)) return false;
    const hx = headX(gw, viewportWidth, cameraX);
    const [b0, b1] = GIANT_WORM_2D.band;
    const baseY = viewportHeight * (b0 + (gw.yFrac || 0) * (b1 - b0));
    const top = [];
    const bottom = [];
    const ringAt = [];
    const w = work.ctx;
    w.setTransform(1, 0, 0, 1, 0, pad);
    w.clearRect(0, -pad, work.canvas.width, work.canvas.height);
    let clitStart = -1;
    let clitEnd = -1;
    let lastRing = -1;
    for (let i = 0; i <= SEGMENTS; i++) {
      // espacamento cosseno: pontos densos nas pontas, para as calotas
      // sairem redondas (com espacamento uniforme a cabeca saia em bico)
      const u = (1 - Math.cos(Math.PI * i / SEGMENTS)) / 2;   // 0 cabeca .. 1 cauda
      const s = u * length;                                    // distancia atras da cabeca
      const x = hx - gw.dir * s;
      // ondulacao lenta do corpo + peristalse so de espessura (nunca gira)
      const y = baseY + Math.sin(s * .0035 - time * .45 * gw.dir) * 22 + Math.sin(s * .011 + time * .2) * 6;
      const head = cap(u, .05, 1);
      const tail = cap(1 - u, .1, .8);
      const belly = 1 - .22 * Math.pow(Math.max(0, (u - .3) / .7), 1.5);
      const clitellum = Math.exp(-Math.pow((u - .3) / .04, 2));
      const peristalsis = 1 + .12 * Math.sin(s * .02 - time * 2.1);
      const r = Math.max(.5, half * head * tail * belly * peristalsis * (1 + .2 * clitellum));
      top.push([x, y - r - half * .1 * clitellum]);   // sela dorsal do clitelo
      bottom.push([x, y + r]);
      if (clitellum > .45) { if (clitStart < 0) clitStart = i; clitEnd = i; }
      const ring = Math.floor(s / 115);
      if (ring !== lastRing && u > .04 && u < .95) { ringAt.push(i); lastRing = ring; }
    }
    const minX = Math.min(top[0][0], top[top.length - 1][0]);
    const maxX = Math.max(top[0][0], top[top.length - 1][0]);
    if (maxX < -half * 2 || minX > viewportWidth + half * 2) return false;

    const body = () => {
      w.beginPath();
      w.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i < top.length; i++) w.lineTo(top[i][0], top[i][1]);
      for (let i = bottom.length - 1; i >= 0; i--) w.lineTo(bottom[i][0], bottom[i][1]);
      w.closePath();
    };
    body();
    // corpo: um pouco mais escuro no ventre, mais claro no dorso — e esse
    // gradiente que faz ler como corpo translucido, e nao como recorte chapado
    const yTop = Math.min(...top.map(p => p[1]));
    const yBottom = Math.max(...bottom.map(p => p[1]));
    const shade = w.createLinearGradient(0, yTop, 0, yBottom);
    shade.addColorStop(0, GIANT_WORM_2D.clitellum);
    shade.addColorStop(.45, GIANT_WORM_2D.color);
    shade.addColorStop(1, GIANT_WORM_2D.belly);
    w.fillStyle = shade;
    w.fill();
    // clitelo: faixa um pouco mais clara
    if (clitStart >= 0 && clitEnd > clitStart) {
      w.beginPath();
      w.moveTo(top[clitStart][0], top[clitStart][1]);
      for (let i = clitStart + 1; i <= clitEnd; i++) w.lineTo(top[i][0], top[i][1]);
      for (let i = clitEnd; i >= clitStart; i--) w.lineTo(bottom[i][0], bottom[i][1]);
      w.closePath();
      w.fillStyle = GIANT_WORM_2D.clitellum;
      w.fill();
    }
    // aneis: tracinhos transversais discretos, no ritmo da peristalse
    w.strokeStyle = GIANT_WORM_2D.edge;
    w.lineWidth = 1;
    w.beginPath();
    for (const i of ringAt) {
      const tx = top[i][0]; const ty = top[i][1]; const by = bottom[i][1];
      const inset = (by - ty) * .18;
      w.moveTo(tx, ty + inset);
      w.lineTo(tx, by - inset);
    }
    w.stroke();
    body();
    w.lineWidth = 1.5;
    w.stroke();

    ctx.save();
    ctx.globalAlpha = GIANT_WORM_2D.alpha;
    ctx.drawImage(work.canvas, 0, -pad);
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
      const y = viewportHeight * (GIANT_WORM_2D.band[0] + cast.yFrac * (GIANT_WORM_2D.band[1] - GIANT_WORM_2D.band[0]));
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
