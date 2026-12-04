// Normal maps derivados da propria arte, sem redesenhar nada.
//
// A folha original (cor + alfa) continua sendo a unica fonte. Daqui sai um
// "relevo" estimado em duas camadas:
//   1. volume: o alfa borrado vira uma almofada — o centro do corpo fica alto e
//      a borda desce. E isso que faz a luz contornar o Miguelito e as bacterias
//      como se fossem volumes, e nao recortes de papel.
//   2. detalhe: o passa-alta da luminancia. O traco escuro do contorno e das
//      dobras afunda, os brilhos pintados sobem — o relevo segue o desenho.
//
// O resultado vai para o espaco tangente da imagem (u para a direita, v para
// baixo). Quem desenha converte para o mundo com a orientacao real do sprite,
// entao espelhar ou girar a folha nao estraga a luz.
//
// Se um dia existir um normal map pintado a mao (`run_n.png` ao lado de
// `run.png`), ele tem prioridade: este gerador e so o ponto de partida.

const MAX_WIDTH = 4096; // folhas de 7680px sao calculadas em meia resolucao

function boxBlur(src, dst, w, h, r) {
  // Separavel, janela deslizante: O(w*h) independente do raio.
  const tmp = new Float32Array(w * h);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += src[row + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc * inv;
      const add = src[row + Math.min(w - 1, x + r + 1)];
      const sub = src[row + Math.max(0, x - r)];
      acc += add - sub;
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let i = -r; i <= r; i++) acc += tmp[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc * inv;
      const add = tmp[Math.min(h - 1, y + r + 1) * w + x];
      const sub = tmp[Math.max(0, y - r) * w + x];
      acc += add - sub;
    }
  }
}

function blur3(src, w, h, r) {
  const a = new Float32Array(w * h);
  const b = new Float32Array(w * h);
  boxBlur(src, a, w, h, r);
  boxBlur(a, b, w, h, r);
  boxBlur(b, a, w, h, r);
  return a;
}

/**
 * @param {HTMLImageElement|HTMLCanvasElement} image folha original
 * @param {{frameHeight?:number, volume?:number, detail?:number}} options
 * @returns {HTMLCanvasElement} normal map RGBA (A = alfa original)
 */
// Transformada de distancia euclidiana exata (Felzenszwalb & Huttenlocher),
// 1D por linhas e depois por colunas. `inside[i]` > 0 marca os pixels de onde
// a distancia e medida (o "zero"); devolve a distancia (px) de cada pixel ate
// o pixel marcado mais proximo.
function edt1d(f, n, out, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k]) { k--; if (k < 0) { k = 0; break; } } else break;
    }
    if (k === 0 && s <= z[0]) { v[0] = q; z[0] = -Infinity; z[1] = Infinity; continue; }
    k++;
    v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const p = v[k];
    out[q] = (q - p) * (q - p) + f[p];
  }
}

function distanceTransform(mask, w, h) {
  const INF = 1e12;
  const f = new Float64Array(Math.max(w, h));
  const o = new Float64Array(Math.max(w, h));
  const v = new Int32Array(Math.max(w, h));
  const z = new Float64Array(Math.max(w, h) + 1);
  const d2 = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = mask[y * w + x] ? 0 : INF;
    edt1d(f, w, o, v, z);
    for (let x = 0; x < w; x++) d2[y * w + x] = o[x];
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = d2[y * w + x];
    edt1d(f, h, o, v, z);
    for (let y = 0; y < h; y++) d2[y * w + x] = o[y];
  }
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d2[i]);
  return d;
}

// Inflacao da silhueta: a distancia ate a borda do alfa vira uma calota
// esferica (como encher a silhueta de ar). A borda fica de perfil (normal
// deitada) e o meio de frente; raio R em px — acima dele o relevo e plano.
// Os tracos de tinta (pixels escuros dentro da silhueta) viram sulcos: cada
// membro e dobra ganha o proprio volume, em vez de um balao unico.
// Rosto: a maior mancha de pele de cada quadro fica lisa (so a calota, sem
// sulcos nem detalhe) — os sulcos em volta de olhos e boca liam como barba.
// Orelha e maos sao manchas pequenas e separadas pelo traco: continuam.
function skinMask(d, alpha, w, h) {
  const n = w * h;
  const skin = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    if (alpha[i] < .5) continue;
    const r = d[j] / 255, g = d[j + 1] / 255, b = d[j + 2] / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max > 0 ? (max - min) / max : 0;
    let hue = 0;
    if (max > min) {
      if (max === r) hue = ((g - b) / (max - min)) % 6;
      else if (max === g) hue = (b - r) / (max - min) + 2;
      else hue = (r - g) / (max - min) + 4;
      hue = (hue * 60 + 360) % 360;
    }
    // pele do Miguelito: matiz 24-36 graus, saturacao .4-.6 (medido nas folhas
    // idle e run); a calca e vermelho-salmao (matiz 8-12) e fica de fora pelo
    // matiz, nao pela saturacao
    skin[i] = max > .55 && sat > .18 && sat < .68 && hue >= 18 && hue <= 42 ? 1 : 0;
  }
  // componentes conexos; so os grandes (rosto) contam
  const minArea = Math.round((h * .06) * (h * .06));
  const label = new Int32Array(n);
  const face = new Uint8Array(n);
  const stack = [];
  let next = 1;
  for (let s0 = 0; s0 < n; s0++) {
    if (!skin[s0] || label[s0]) continue;
    const members = [];
    stack.push(s0); label[s0] = next;
    while (stack.length) {
      const i = stack.pop();
      members.push(i);
      const x = i % w, y = (i - x) / w;
      const nb = [i - 1, i + 1, i - w, i + w];
      if (x === 0) nb[0] = -1; if (x === w - 1) nb[1] = -1; if (y === 0) nb[2] = -1; if (y === h - 1) nb[3] = -1;
      for (const k of nb) if (k >= 0 && skin[k] && !label[k]) { label[k] = next; stack.push(k); }
    }
    if (members.length >= minArea) for (const i of members) face[i] = 1;
    next++;
  }
  return face;
}

function inflatedHeight(alpha, lum, w, h, R, creaseR, face) {
  const n = w * h;
  const outside = new Uint8Array(n);
  const ink = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    outside[i] = alpha[i] < .5 ? 1 : 0;
    ink[i] = alpha[i] >= .5 && lum[i] < .22 * alpha[i] ? 1 : 0;
  }
  const dEdge = distanceTransform(outside, w, h);
  const dInk = distanceTransform(ink, w, h);
  const height = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (outside[i]) continue;
    const t = Math.min(1, dEdge[i] / R);
    const cap = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
    const c = Math.min(1, dInk[i] / creaseR);
    const crease = face && face[i] ? 1 : c * c * (3 - 2 * c);
    height[i] = R * cap * (.72 + .28 * crease);
  }
  return height;
}

// Le os pixels da folha (reduzida a MAX_WIDTH) para a conta.
function sheetPixels(image) {
  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;
  const scale = Math.min(1, MAX_WIDTH / iw);
  const w = Math.max(1, Math.round(iw * scale));
  const h = Math.max(1, Math.round(ih * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0, w, h);
  return { canvas: c, ctx: g, px: g.getImageData(0, 0, w, h), w, h };
}

// Versao sincrona (bloqueia o quadro ~250-500 ms numa folha grande). Use a
// assincrona durante o jogo; esta serve a ferramenta de exportar o PNG.
export function generateSpriteNormalMap(image, options = {}) {
  const { canvas, ctx, px, w, h } = sheetPixels(image);
  computeNormalPixels(px.data, w, h, options);
  ctx.putImageData(px, 0, 0);
  return canvas;
}

// Versao assincrona: `runner(data, w, h, options)` devolve uma Promise com os
// pixels calculados fora da thread principal (o renderizador 2,5D passa um
// Web Worker — sprite-normals-worker.js); sem runner, ou se ele falhar, cai
// na conta sincrona. Telemetria em normalMapStats.
export const normalMapStats = { worker: 0, fallback: 0 };

export const generateSpriteNormalMapAsync = async function generateSpriteNormalMapAsync(image, options = {}, runner = null) {
  const { canvas, ctx, px, w, h } = sheetPixels(image);
  let done = false;
  if (runner) {
    try {
      const out = await runner(px.data.slice(), w, h, options);
      px.data.set(out);
      normalMapStats.worker++;
      done = true;
    } catch (_) { /* cai na sincrona */ }
  }
  if (!done) {
    normalMapStats.fallback++;
    computeNormalPixels(px.data, w, h, options);
  }
  ctx.putImageData(px, 0, 0);
  return canvas;
};

// A conta em si, pura: recebe os pixels RGBA da folha e os substitui pelo
// normal map (tangente da imagem) com o alfa original. Roda igual na thread
// principal e no worker.
export function computeNormalPixels(d, w, h, { volume = 1, detail = .35, inflate = .17, crease = .028 } = {}) {
  const n = w * h;
  const alpha = new Float32Array(n);
  const lum = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = d[j + 3] / 255;
    alpha[i] = a;
    lum[i] = (d[j] * .2126 + d[j + 1] * .7152 + d[j + 2] * .0722) / 255 * a;
  }

  // O raio do volume acompanha a altura do quadro: um organismo de 400px e um
  // bacilo de 104px precisam do mesmo "arredondamento" relativo.
  const rVolume = Math.max(2, Math.round(h * .028));
  const dome = blur3(alpha, w, h, rVolume);
  const lumSoft = blur3(lum, w, h, Math.max(1, Math.round(h * .006)));
  const lumBase = blur3(lum, w, h, Math.max(2, Math.round(h * .02)));

  const height = new Float32Array(n);
  let gain;
  let faceMask = null;
  if (inflate > 0) {
    // silhueta inflada (em px de altura) + detalhe da pintura por cima
    const R = Math.max(6, Math.round(h * inflate));
    const creaseR = Math.max(2, Math.round(h * crease));
    const face = skinMask(d, alpha, w, h);
    faceMask = face;
    const body = inflatedHeight(alpha, lum, w, h, R, creaseR, face);
    const amp = R * .35 * detail;
    for (let i = 0; i < n; i++) height[i] = body[i] * volume + (face[i] ? 0 : (lumSoft[i] - lumBase[i]) * amp);
    // altura em px: gradiente ja e a inclinacao real
    gain = 1;
  } else {
    for (let i = 0; i < n; i++) {
      // sqrt deixa o domo mais "cheio" no meio, como um volume de ilustracao.
      const body = Math.sqrt(Math.max(0, dome[i]));
      height[i] = body * volume + (lumSoft[i] - lumBase[i]) * detail;
    }
    // Converte gradiente por pixel em inclinacao. O domo sobe numa rampa de ~2,5
    // raios, entao o ganho acompanha o raio para a borda inclinar ~45 graus em
    // qualquer resolucao de folha.
    gain = rVolume * 2.2;
  }
  // rosto plano de verdade: dentro da mancha de pele a normal aponta para a
  // camera; a mascara borrada da uma transicao curta na borda
  const faceSoft = faceMask ? blur3(Float32Array.from(faceMask), w, h, Math.max(1, Math.round(h * .008))) : null;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const xl = height[y * w + Math.max(0, x - 1)];
      const xr = height[y * w + Math.min(w - 1, x + 1)];
      const yu = height[Math.max(0, y - 1) * w + x];
      const yd = height[Math.min(h - 1, y + 1) * w + x];
      const flat = faceSoft ? Math.min(1, faceSoft[i] * 1.2) : 0;
      let nx = -(xr - xl) * .5 * gain * (1 - flat);
      let ny = -(yd - yu) * .5 * gain * (1 - flat);
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const j = i * 4;
      d[j] = Math.round((nx * .5 + .5) * 255);
      d[j + 1] = Math.round((ny * .5 + .5) * 255);
      d[j + 2] = Math.round((nz * .5 + .5) * 255);
      d[j + 3] = Math.round(alpha[i] * 255);
    }
  }
  return d;
}

// Manifesto das folhas com normal map pintado a mao: `assets/normal-maps.json`
// ({ "sheets": ["assets/miguelito/run.png", …] }). So as folhas listadas
// procuram o `_n.png` (nada de 404 por folha). Lido uma vez; se faltar, lista
// vazia. `?normais=arquivo` tenta em todas; `?normais=gerado` ignora todas.
let manifestPromise = null;
export function authoredNormalSheets() {
  if (!manifestPromise) {
    manifestPromise = (async () => {
      try {
        const res = await fetch(new URL('assets/normal-maps.json', document.baseURI));
        if (!res.ok) return new Set();
        const json = await res.json();
        return new Set((json?.sheets || []).map(String));
      } catch (_) { return new Set(); }
    })();
  }
  return manifestPromise;
}

export function sheetKey(src) {
  try {
    const path = new URL(src, document.baseURI).pathname;
    const i = path.lastIndexOf('/assets/');
    return i >= 0 ? path.slice(i + 1) : path.replace(/^\//, '');
  } catch (_) { return String(src); }
}

/** Tenta um normal map pintado a mao antes de gerar. */
export function loadAuthoredNormal(src) {
  return new Promise(resolve => {
    const alt = src.replace(/\.png$/i, '_n.png');
    if (alt === src) return resolve(null);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = alt;
  });
}
