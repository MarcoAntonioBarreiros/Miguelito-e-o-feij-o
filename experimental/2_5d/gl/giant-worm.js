// A minhoca gigante do fundo (4/12/2026, ideia do Marco): muito raramente,
// uma minhoca enorme — escala de baleia — atravessa a ULTIMA camada do
// cenario, desfocada, para dar escala e misterio ao mundo microscopico. Nunca
// cabe no quadro inteira. Minhoca e rizosfera tem tudo a ver: e o engenheiro
// do ecossistema.
//
// Tecnica: a mesma das raizes distantes (growth/root-ribbon) — uma fita
// desenhada no plano do jogo com paralaxe falsa (`follow`), mais escura e
// dessaturada que as raizes de tras, que entra no passe do plano de fundo e
// sai borrada de graca. Sem nevoa para brigar.
//
// Corpo: fita dinamica de ~100 aneis reescrita por quadro (barato). A cabeca
// percorre um caminho lento e levemente sinuoso; o corpo segue o rastro da
// cabeca (cada anel esta onde a cabeca estava ha s/v segundos). Peristalse:
// ondas de compressao correm para TRAS enquanto o corpo avanca — e o que faz
// ler "minhoca", nao "tubo"; onde o corpo comprime, engrossa. Prostomio
// afilado na frente, cauda mais romba, clitelo (sela mais clara e um pouco
// mais grossa) a ~30 % da cabeca; aneis (estrias) e vaso dorsal no shader.
import * as THREE from '../vendor/three.bundle.min.js';
import { LIGHTING_GLSL } from './shading.js';
import { createRibbonBuffers, appendRibbonNode, geometryFromRibbon } from './root-ribbon.js';

const RINGS = 104;      // aneis da fita (nos)
const TAU = Math.PI * 2;

const VERT = /* glsl */`
attribute vec2 aPoint;
attribute vec3 aPrevious;
attribute vec2 aNormal;
attribute vec4 aInfo; // width, u (0 cabeca..1 cauda), kind, arco
attribute float aSide;
uniform float uPx;
uniform vec2 uCamDelta;
uniform float uFollow;
varying vec2 vWorld;
varying float vAcross;
varying float vAlong;
varying float vU;
varying vec2 vDir;
varying float vWidth;
void main() {
  vec2 nrm = normalize(aNormal);
  float w = max(aInfo.x, 1.5 * uPx);
  vec2 p = aPoint + nrm * aSide * w * .5 + uCamDelta * uFollow;
  vWorld = p; vAcross = aSide; vAlong = aInfo.w; vU = aInfo.y; vWidth = aInfo.x;
  vDir = vec2(nrm.y, -nrm.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 0.0, 1.0);
}`;

const FRAG = /* glsl */`
${LIGHTING_GLSL}
uniform vec3 uBodyColor;
uniform vec3 uClitellumColor;
uniform float uDim;
uniform float uDesat;
uniform float uLightGain;
uniform float uOpacity;
uniform float uClitellum; // posicao u do clitelo
uniform float uSSS;       // forca da translucidez
uniform float uWet;       // forca do brilho umido (especular assado + Fresnel)
uniform float uWetCore;   // fio de agua no centro do brilho (0 = sem)
varying vec2 vWorld;
varying float vAcross;
varying float vAlong;
varying float vU;
varying vec2 vDir;
varying float vWidth;
void main() {
  float a = clamp(abs(vAcross), 0.0, 1.0);
  float cover = smoothstep(1.0, .84, a);
  if (cover <= .002) discard;
  vec3 side = vec3(-vDir.y, vDir.x, 0.0);
  vec3 N = normalize(side * vAcross + vec3(0.0, 0.0, sqrt(max(0.0, 1.0 - vAcross * vAcross))));
  // aneis: um sulco a cada ~0.42 largura, mais marcado no dorso
  float spacing = max(6.0, vWidth * .42);
  float ring = fract(vAlong / spacing);
  float groove = smoothstep(.0, .12, ring) * smoothstep(.30, .16, ring);
  // clitelo: sela lisa (sem sulcos), mais clara
  float clit = smoothstep(.055, .02, abs(vU - uClitellum));
  vec3 albedo = mix(uBodyColor, uClitellumColor, clit);
  albedo *= 1.0 - .3 * groove * (1.0 - clit);
  // vaso dorsal: linha escura fina pelo meio
  albedo *= 1.0 - .18 * smoothstep(.09, .02, a);
  // ventre um pouco mais claro que o dorso
  albedo *= 1.0 + .08 * vAcross;
  vec3 rim;
  // luz envolvente (wrap 1): carne translucida nao tem terminador duro; o
  // especular das luzes reais e mais forte e mais fechado (superficie umida)
  vec3 light = accumulateLightAtEx(vec3(vWorld, 0.0), N, 1.0, .55, 48.0, 0.0, gl_FragCoord.xy / uResolution, rim) * uLightGain;
  // ambiente mais alto que o das raizes de tras: longe das luzes ela e um
  // vulto marrom contra o fundo, nao um buraco preto
  vec3 col = albedo * (uAmbient * 3.5 + light) + rim * albedo * .6 * uLightGain;
  // iluminacao "assada": uma luz-chave fixa de cima/frente que existe mesmo
  // longe das luzes do jogo — brilho especular largo correndo pelo dorso,
  // INTERROMPIDO nos sulcos (e isso que le como muco molhado), e um Fresnel
  // nas bordas com a cor da nevoa (reflexo do ambiente umido)
  vec3 Lk = normalize(vec3(-.25, .55, .8));
  vec3 Hk = normalize(Lk + vec3(0.0, 0.0, 1.0));
  float keyDiff = clamp(dot(N, Lk) * .5 + .5, 0.0, 1.0);
  float ndh = max(dot(N, Hk), 0.0);
  float keySpec = pow(ndh, 34.0) * (1.0 - .85 * groove) * (1.0 + .5 * clit);
  // fio de agua: lobulo estreito e intenso no centro do brilho largo, que os
  // sulcos cortam — sai tracejado, um traco por segmento
  // normalizado pelo maximo que a secao da fita alcanca (a normal gira so no
  // plano lateral): sem isso o centro do brilho nunca chega a 1 e o fio some
  float ndhMax = sqrt(Hk.z * Hk.z + pow(dot(Hk.xy, side.xy), 2.0));
  float keyCore = pow(clamp(ndh / ndhMax, 0.0, 1.0), 160.0) * (1.0 - groove) * (1.0 + .5 * clit);
  float fresnel = pow(1.0 - clamp(N.z, 0.0, 1.0), 3.0);
  col += albedo * uAmbient * 2.2 * keyDiff;
  col += (vec3(.95, .9, .85) * keySpec * .16 + uFogColor * fresnel * .5) * uWet;
  col *= uDim;
  // o fio de agua nao escurece com a camada: e reflexo, nao carne
  col += vec3(1.0, .98, .95) * keyCore * .2 * uWet * uWetCore;
  // subsurface falso: a luz atravessa a carne e sai rosada, mais nos flancos
  // (corpo fino) e no clitelo (glandular); os aneis modulam (crista clara,
  // sulco escuro) — e o que deixa aneis e sela legiveis mesmo borrados
  float edge = 1.0 - N.z * N.z;
  float ridge = 1.0 - .55 * groove * (1.0 - clit);
  vec3 sss = uBodyColor * vec3(1.25, .72, .66) * uSSS * (.45 + 1.2 * edge) * ridge * (1.0 + 1.3 * clit);
  col += sss;
  float gray = dot(col, vec3(.2126, .7152, .0722));
  col = mix(col, vec3(gray), uDesat);
  gl_FragColor = vec4(col, cover * uOpacity);
}`;

export function createGiantWorm({ shared, follow = .5, dim = .42, desat = .5, lightGain = .5, sss = .075, wet = 1, wetCore = 1 } = {}) {
  const data = createRibbonBuffers(RINGS + 10);
  const { geometry, attrs } = geometryFromRibbon(data, true);
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared,
      uPx: { value: 1 }, uCamDelta: { value: new THREE.Vector2() }, uFollow: { value: follow },
      uDim: { value: dim }, uDesat: { value: desat }, uLightGain: { value: lightGain }, uOpacity: { value: 1 },
      uClitellum: { value: .3 }, uSSS: { value: sss }, uWet: { value: wet }, uWetCore: { value: wetCore },
      uBodyColor: { value: new THREE.Color('#b7786a').convertSRGBToLinear() },
      uClitellumColor: { value: new THREE.Color('#e4b39c').convertSRGBToLinear() },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;

  const worm = {
    mesh, follow, active: false,
    // parametros da passagem corrente
    run: null,
    start(opts) { startRun(opts); },
    stop() { worm.active = false; worm.run = null; mesh.visible = false; },
    update, setPixelSize(px) { material.uniforms.uPx.value = px; },
    setCamDelta(dx, dy) { material.uniforms.uCamDelta.value.set(dx, dy); },
    // Amostras do eixo do corpo na posicao EXIBIDA (camada + deslocamento de
    // camera que o shader aplica), em coordenadas do mundo com y para baixo
    // — e o que o plancton usa para desviar e fugir dela. Inclui um ponto a
    // frente da cabeca, para o desvio comecar antes do contato.
    samples(count = 14) {
      const run = worm.run;
      if (!run || !worm.active) return [];
      const t = lastTime - run.t0;
      const dx = material.uniforms.uCamDelta.value.x * follow;
      const out = [];
      const [hx, hy] = headAt(run, t);
      // tres pontos a frente da cabeca: o desvio comeca bem antes do contato
      for (const ahead of [1.6, 3.2, 4.8]) out.push({ x: hx + dx + run.dir * run.width * ahead, y: hy, w: run.width * (1 - ahead * .12) });
      for (let i = 0; i <= count; i++) {
        const u = i / count;
        const s = u * run.length;
        const [x, y] = headAt(run, t - s / run.speed);
        out.push({ x: x + dx, y, w: run.width * profile(u, run.clitellum) });
      }
      return out;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };

  // Uma passagem: a cabeca parte de (x0, y0) e anda `dir` em x a `speed`,
  // serpenteando devagar em y; o corpo mede `length` e tem `width` maxima.
  function startRun({ x0, y0, dir = 1, speed = 34, length = 3400, width = 170, seed = 1, time = 0 }) {
    const rnd = mulberry(seed);
    worm.run = {
      x0, y0, dir, speed, length, width, t0: time,
      // gigantes em camera lenta: a frequencia dos movimentos escala com
      // 1/sqrt(tamanho) — serpenteio de 35-80 s, peristalse a 0,11-0,15 Hz
      meander: [60 + rnd() * 70, 35 + rnd() * 25, rnd() * TAU, 25 + rnd() * 40, 55 + rnd() * 25, rnd() * TAU],
      periWaves: 2.2 + rnd() * 1.2, periSpeed: .11 + rnd() * .04, periAmp: .14 + rnd() * .05, periAxial: 8 + rnd() * 5,
      clitellum: .27 + rnd() * .06,
      // duracao total: o corpo inteiro precisa passar
      duration: (length + 2400) / speed,
    };
    material.uniforms.uClitellum.value = worm.run.clitellum;
    worm.active = true;
    mesh.visible = true;
    update(0, time);
  }

  // posicao da cabeca no instante t (desde t0)
  function headAt(run, t) {
    const [a1, p1, f1, a2, p2, f2] = run.meander;
    const x = run.x0 + run.dir * run.speed * t;
    const y = run.y0 + a1 * Math.sin(TAU * t / p1 + f1) + a2 * Math.sin(TAU * t / p2 + f2);
    return [x, y];
  }

  // perfil de largura ao longo do corpo (u = 0 cabeca, 1 cauda)
  function profile(u, clit) {
    // pontas em calota (arredondadas), nao em cone: prostomio curto na frente,
    // cauda um pouco mais longa e romba
    const cap = (k, span, pow) => { const q = Math.min(1, k / span); return Math.pow(Math.sqrt(Math.max(0, 1 - (1 - q) * (1 - q))), pow); };
    const head = cap(u, .055, 1.0);
    const tail = cap(1 - u, .11, .8);
    const belly = 1 - .2 * Math.pow(Math.max(0, (u - .3) / .7), 1.5);   // afina devagar para tras
    const saddle = 1 + .22 * saddleAt(u, clit);  // clitelo: sela dilatada
    return head * tail * belly * saddle;
  }
  // perfil do clitelo ao longo do corpo (0..1), um pouco mais largo que o
  // realce de cor do shader
  function saddleAt(u, clit) { return Math.exp(-Math.pow((u - clit) / .036, 2)); }

  let lastTime = 0;
  function update(dt, time) {
    lastTime = time;
    const run = worm.run;
    if (!run) return;
    const t = time - run.t0;
    if (t < 0) return;
    if (t > run.duration) { worm.stop(); return; }
    // reescreve a fita
    data.vertices = 0; data.segments = 0; data.nodes.length = 0; data.dirtyVertex = 0;
    const strand = {};
    for (let i = 0; i <= RINGS; i++) {
      // espacamento cosseno: aneis densos nas pontas, para as calotas saírem
      // redondas (com espacamento uniforme a cabeca saia cortada reta)
      const u = (1 - Math.cos(Math.PI * i / RINGS)) / 2;
      // peristalse: a onda que corre da cabeca para a cauda e de ESPESSURA
      // (segmento contraido = grosso e curto; estendido = fino e longo). O
      // deslocamento axial e minimo (~10 px, bem abaixo da velocidade de
      // avanco): nenhum ponto do corpo anda para tras — a 1ª versao deslocava
      // ~70 px a ~300 px/s e o corpo inteiro parecia ir e vir
      const phase = TAU * (u * run.periWaves - run.periSpeed * t);
      const compress = Math.cos(phase);          // >0 onde o corpo esta contraido
      const s = u * run.length + run.periAxial * Math.sin(phase);
      let [x, y] = headAt(run, t - s / run.speed);
      const w = run.width * profile(u, run.clitellum) * (1 + run.periAmp * compress);
      // a sela e dorsal: o volume extra do clitelo sai para cima (o ventre
      // continua reto), deslocando o eixo da fita nesse trecho
      y -= run.width * .11 * saddleAt(u, run.clitellum);
      appendRibbonNode(data, strand, { x, y: -y, width: w, born: -1000, kind: 0, along: s });
      // o campo `info.y` guarda u para o shader (o ribbon escreve `born` ai)
      const v = data.vertices - 2;
      data.info[v * 4 + 1] = u; data.info[(v + 1) * 4 + 1] = u;
    }
    for (const key of ['aPoint', 'aPrevious', 'aNormal', 'aInfo', 'aSide']) attrs[key].needsUpdate = true;
    geometry.index.needsUpdate = true;
    geometry.setDrawRange(0, data.segments * 6);
  }

  return worm;
}

// Quem decide se e quando a minhoca passa e o evento compartilhado em
// src/procgen/giant-worm-event.js (`state.giantWorm`): o mesmo plano serve
// a este corpo GL e a silhueta 2D da escola.

// RNG da forma do corpo (segmentos, ondulacao), semeado pelo evento.
function mulberry(a) {
  a = (a >>> 0) || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
