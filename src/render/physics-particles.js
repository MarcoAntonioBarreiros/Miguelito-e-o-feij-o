// Particulas com fisica: materia que obedece ao terreno.
//
// Diferente dos antigos efeitos de luz (faiscas e aneis que voavam e sumiam),
// tudo aqui tem massa ou e um organismo:
// cai com a gravidade do jogo, bate no topo das plataformas, quica, rola, para
// e fica um tempo no chao antes de sumir. Tres familias:
//
//   crumb   torrao/grao de solo — escuro, borda clara em cima (a luz da crosta)
//   drop    gota de liquido — brilho proprio; ao bater em superficie liquida
//           abre um anel; ao bater em solo esborra em goticulas
//   spore   esporo/celula — browniano + deriva, gruda na primeira superficie
//   cell    celula em enxame (corre-e-cambalhota) convergindo para um alvo
//   shard   lasca de cristal (fosfato quebrado): facetada, quica e para
//   flow    ponto de luz que corre por um caminho (energia subindo pela raiz)
//   arc     arco voltaico curto e tremulo entre dois pontos
//   spark   faisca de fogos: cabeca pequena, cauda afilada por historico de
//           posicoes; `burst` = semente que detona a geracao seguinte
//   flash   o instante do estouro: clarao, anel de choque e nuvem colorida
//   puff    nuvem de po/vapor que cresce e some
//
// Coordenadas de mundo. `update` recebe as plataformas e os hazards da fase;
// `render` recebe o contexto com a camera aplicada e o passe ('matter' desenha
// torroes e celulas; 'light' desenha gotas, esporos e aneis — no 2,5D cada
// passe vai para a camada certa).
import { drawGlow, glowSprite } from './glow-sprite.js';

const TAU = Math.PI * 2;
const MAX = 1400;
const GRAVITY = 900;
const rand = (a, b) => a + Math.random() * (b - a);

export function createPhysicsParticles() {
  const items = [];
  const rings = [];      // aneis na superficie de liquido
  let platforms = [];
  let hazards = [];

  function setLevel(level) {
    platforms = level?.platforms || [];
    hazards = level?.hazards || [];
  }

  function push(p) {
    if (items.length >= MAX) { const old = items.shift(); if (old.kind === 'spark') sparkCount--; }
    items.push(p);
    return p;
  }

  // ---- geracao --------------------------------------------------------------

  // Torroes saltando de um ponto de contato com o solo. `dir` inclina o leque
  // (0 = simetrico; sinal = para onde o impulso vai). `power` 0..1.
  // `vanish`: torrao que cai sem pousar em plataforma some (depois de `vanish`
  // px de queda) ou afunda no liquido com um anel — usado pelo tremor da
  // minhoca, cujos torroes saem de qualquer plataforma da tela.
  function crumbs(x, y, count, { power = 1, dir = 0, spread = .9, tint = 0, vanish = 0 } = {}) {
    // torrao com `vanish` so pousa na plataforma de onde saiu: fora dela cai
    // ate sumir (nada fica pousado em borda invisivel nem no ar)
    const home = vanish ? platforms.find(q => x >= q.x - 2 && x <= q.x + q.w + 2 && Math.abs(y - q.y) < 4) || null : null;
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - .5) * 2 * spread + dir * .55;
      const v = rand(60, 260) * (.55 + power * .8);
      push({
        kind: 'crumb', x: x + rand(-6, 6), y: y - 1, y0: y,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r: rand(1.6, 3.6) * (.8 + power * .4), spin: rand(-6, 6), angle: Math.random() * TAU,
        rest: 0, restMax: rand(1.6, 3.4), age: 0, tint, vanish, home,
        shade: Math.random(), bounces: 0, fade: 1,
      });
    }
  }

  // Nuvem de po: discos translucidos que crescem e somem (0.45 s). Leitura do
  // impacto mesmo quando os torroes ja pousaram.
  function puff(x, y, count = 5, { color = 'rgba(110,78,48,', size = 7, rise = 30 } = {}) {
    for (let i = 0; i < count; i++) {
      push({
        kind: 'puff', x: x + rand(-10, 10), y: y - rand(0, 4), vx: rand(-45, 45), vy: -rand(rise * .4, rise),
        r: size * rand(.6, 1.2), grow: rand(22, 40), age: 0, life: rand(.35, .55), color,
      });
    }
  }

  // Fragmentos de hifa/tecido: alongados, mais leves que torroes, caem e
  // quicam. Cor de quem morreu.
  function fragments(x, y, count, color, { speed = 220 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = rand(.3, 1) * speed;
      push({
        kind: 'fragment', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 80,
        len: rand(4, 11), w: rand(1.2, 2.4), angle: Math.random() * TAU, spin: rand(-9, 9),
        color, rest: 0, restMax: rand(1.2, 2.4), age: 0, bounces: 0,
      });
    }
  }

  // Coroa de gotas de liquido saindo de uma superficie (y = superficie).
  // `liquid` e o rect do hazard: gotas que voltam para dentro dele abrem anel.
  function splash(x, y, count, color, { speed = 420, liquid = null, spread = .55 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - .5) * 2 * spread;
      const v = rand(.35, 1) * speed;
      push({
        kind: 'drop', x: x + rand(-14, 14), y,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r: rand(1.2, 3.8) * (Math.random() < .35 ? .6 : 1), color, liquid, age: 0, rest: 0, restMax: .35, bounces: 0,
        sticky: false, lit: true,
      });
    }
    rings.push({ x, y, r: 4, max: 30 + count * 1.2, t: 0, color, liquid });
  }

  // Gotas tardias (liquido viscoso cuspindo depois do impacto).
  function lateDrops(x, y, count, color, liquid) {
    for (let i = 0; i < count; i++) {
      push({
        kind: 'drop', x: x + rand(-10, 10), y, vx: rand(-60, 60), vy: rand(-320, -160),
        r: rand(2.4, 4.4), color, liquid, age: 0, rest: 0, restMax: .35, bounces: 0, sticky: false, lit: true,
      });
    }
  }

  // Esporos: nascem num ponto, derivam com browniano e grudam onde tocam.
  // `drift` e a tendencia vertical (px/s^2; positivo afunda, negativo flutua),
  // `stick` diz se gruda na primeira superficie, `spread` espalha a origem.
  function spores(x, y, count, color, { speed = 70, life = 5, drift = 14, stick = true, radius = [.8, 1.5], spread = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = rand(.2, 1) * speed;
      push({
        kind: 'spore', x: x + rand(-spread, spread), y: y + rand(-spread, spread) * .5,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20,
        r: rand(radius[0], radius[1]), color, age: 0, life: life * rand(.7, 1.3), stuck: false, stick, drift,
        phase: Math.random() * TAU,
      });
    }
  }

  // Gotejamento: gotas pequenas de liquido lancadas de leve, que caem na
  // superficie e esborram (exsudato pingando na raiz).
  function drip(x, y, count, color, { toss = 90, spread = 10 } = {}) {
    for (let i = 0; i < count; i++) {
      push({
        kind: 'drop', x: x + rand(-spread, spread), y: y + rand(-4, 4),
        vx: rand(-toss, toss) * .6, vy: -rand(toss * .2, toss),
        r: rand(1.4, 2.6), color, liquid: null, age: 0, rest: 0, restMax: .45, bounces: 0, sticky: false, lit: true,
      });
    }
  }

  // Lascas de cristal: facetadas, pesadas, quicam e param. `colors` e a paleta.
  // `hue`: matiz do cristal (o mesmo do deposito); cada lasca varia um pouco.
  function shards(x, y, count, hue = 320, { speed = 260 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - .5) * 2.6;
      const v = rand(.35, 1) * speed;
      push({
        kind: 'shard', x: x + rand(-5, 5), y: y + rand(-5, 5),
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r: rand(2, 4.6), angle: Math.random() * TAU, spin: rand(-10, 10),
        hue: hue - 12 + Math.random() * 18, shade: Math.random(), facet: Math.random(),
        rest: 0, restMax: rand(1.4, 2.6), age: 0, bounces: 0,
      });
    }
  }

  // Enxame: celulas saem de `from` e convergem para `target()` (funcao que
  // devolve {x,y}) em corre-e-cambalhota. Somem ao chegar.
  // `target(p)` recebe a propria celula (para alvos que dependem dela, como
  // orbitas). `settle`: ao chegar, em vez de sumir, a celula para, gruda e
  // desvanece (celulas assentando numa superficie). `radius`: raio da origem.
  // `floorY`: superficie que as celulas nao atravessam (nadam por cima dela).
  // `sprite(ctx, p, time)`: desenha a celula com a arte do organismo (devolve
  // false para cair no vetor). `onArrive(p)`: avisa quem pediu que a celula
  // chegou (a colonia passa a desenha-la).
  function swarm(from, target, count, color, { settle = false, radius = 26, speed = [110, 190], life = 6, len = [2.6, 4.2], floorY = null, sprite = null, onArrive = null, spriteHeight = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const rr = rand(radius * .3, radius);
      const x = from.x + Math.cos(a) * rr;
      const y = from.y + Math.sin(a) * rr * .7;
      const t = target({ x, y, age: 0, phase: 0 });
      // parte ja apontando mais ou menos para o alvo (corrida curta antes da
      // primeira cambalhota), em vez de sair em qualquer direcao
      const heading = Math.atan2(t.y - y, t.x - x) + (Math.random() - .5) * 1.4;
      push({
        kind: 'cell', x, y, heading, speed: rand(speed[0], speed[1]), run: rand(.08, .3), target, color, settle, floorY,
        settled: 0, age: 0, life, len: rand(len[0], len[1]), phase: Math.random() * TAU,
        sprite, spriteHeight, onArrive, index: i,
      });
    }
  }

  // Fluxo: pontos de luz que CORREM por um caminho (a energia subindo pela
  // raiz). `path` e uma polilinha densa; `u0` posicao inicial (0..1); `speed`
  // em px/s ao longo do caminho; ao chegar ao fim chamam `onEnd(p)` e somem.
  function flow(path, count, color, { u0 = 0, speed = [160, 240], radius = [1.4, 2.6], amp = 6, life = 4, onEnd = null } = {}) {
    if (!path || path.length < 2) return;
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
    for (let i = 0; i < count; i++) {
      const p = {
        kind: 'flow', path, len: Math.max(1, len), u: u0 + Math.random() * .02, speed: rand(speed[0], speed[1]),
        r: rand(radius[0], radius[1]), amp: amp * rand(.4, 1), phase: Math.random() * TAU, wobble: rand(5, 9),
        color, age: 0, life, onEnd, x: 0, y: 0, px: 0, py: 0,
      };
      placeFlow(p, 0);
      p.px = p.x; p.py = p.y;
      push(p);
    }
  }

  function placeFlow(p, dt) {
    const path = p.path;
    const f = Math.min(1, Math.max(0, p.u)) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(f)), k = f - i;
    const a = path[i], b = path[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d, ny = dx / d;
    const off = Math.sin(p.phase + p.age * p.wobble) * p.amp;
    p.x = a.x + dx * k + nx * off;
    p.y = a.y + dy * k + ny * off;
  }

  function stepFlow(p, dt) {
    p.age += dt;
    if (p.age > p.life) return true;
    p.px = p.x; p.py = p.y;
    p.u += p.speed * dt / p.len;
    if (p.u >= 1) { placeFlow(p, dt); p.onEnd?.(p); return true; }
    placeFlow(p, dt);
    return false;
  }

  // Arco voltaico: um raio curto e tremulo entre dois pontos, que vive
  // ~0,15 s. A forma e sorteada de novo a cada quadro (tremor).
  function arcs(a, b, count = 1, color = '#e8ffb0', { life = .15, width = 1.2, jitter = 7 } = {}) {
    for (let i = 0; i < count; i++) {
      push({
        kind: 'arc', ax: a.x, ay: a.y, bx: b.x, by: b.y, color, age: 0, life: life * rand(.7, 1.3),
        width, jitter, seed: Math.random() * 1e4, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      });
    }
  }

  // ---- fogos ----------------------------------------------------------------
  //
  // Receita (3/12/2026, a partir das duas referencias do Marco): fisica por
  // quadro como o efeito original (velocidade, arrasto, gravidade, giro do
  // vetor = espiral, divisao no meio do voo = crossette, anel de choque), e a
  // APARENCIA do espetaculo de referencia: cabeca pequena com halo colorido
  // (nunca centro branco), cauda fina afilada em duas bandas tirada de um
  // historico de posicoes, cores saturadas fixas, uma parte das faiscas
  // "brilhantes" (nucleo branco-quente, brilhos ao longo da cauda) e outra
  // pontilhada com cintilacao no fim. Tres tempos: estouro (clarao + anel +
  // nuvem), abertura rapida ate 150-300 px, queda lenta (1,4-2,9 s).
  //
  // Custo: cores sao strings fixas da paleta (sprite de halo criado uma vez
  // por cor), nenhuma string montada por quadro, cauda de ate 12 amostras,
  // teto de faiscas que reduz a contagem dos estouros quando a cena enche.
  const HIST = 12;             // amostras da cauda
  const HIST_DT = .027;        // intervalo entre amostras (s)
  const SPARK_SOFT_CAP = 520;  // acima disto os estouros nascem menores
  const WARM_WHITE = '#fff5db';
  let sparkCount = 0;

  // Temas de cor (tres cores + um acento). Uma familia so — dourado, verde-
  // lima e branco-quente, as cores do proprio jogo (4/12/2026: seis familias
  // ao mesmo tempo liam como sujeira na cena; limpeza pedida pelo Marco).
  const FIREWORK_THEMES = Object.freeze({
    gold: ['#ffe08a', '#f4ffe0', '#ffc95a', '#d9ff8a'],
    lime: ['#d9ff8a', '#f4ffe0', '#b8f06a', '#ffe08a'],
    warm: ['#f4ffe0', '#ffe08a', '#d9ff8a', '#fff6d0'],
  });
  const THEME_LIST = Object.values(FIREWORK_THEMES);
  const SHAPES = ['bloom', 'chrys', 'spiral', 'halo', 'willow', 'fan', 'crossette'];

  function sparkLoad() {
    return sparkCount < SPARK_SOFT_CAP ? 1 : sparkCount < SPARK_SOFT_CAP * 1.5 ? .6 : .3;
  }

  // Velocidade inicial para alcancar `reach` px com arrasto `drag` (fator por
  // segundo): distancia total = v0 / -ln(drag).
  const launchSpeed = (reach, drag) => reach * -Math.log(drag);

  function spark(x, y, vx, vy, color, o = {}) {
    const p = {
      kind: 'spark', x, y, vx, vy, px: x, py: y, color,
      r: o.size ?? rand(.8, 1.5), age: -(o.delay || 0), life: o.life ?? rand(1.4, 2.2),
      gravity: o.gravity ?? rand(18, 32), drag: o.drag ?? .18, turn: o.turn || 0,
      bright: !!o.bright, dotted: !!o.dotted, twinkle: !!o.twinkle,
      phase: Math.random() * TAU, flicker: rand(6, 14),
      hist: new Float32Array(HIST * 2), hi: 0, hn: 0, ht: 0,
      burst: o.burst || null, split: o.split || null,
    };
    sparkCount++;
    push(p);
    return p;
  }

  // O instante do estouro: clarao curto, anel de choque e nuvem colorida que
  // some em ~1,3 s. `scale` e o tamanho do fogo (1 = grande).
  function flash(x, y, color, { scale = 1, ring = true, reach = 180 } = {}) {
    // o anel de choque fica atras da frente das faiscas (45 % do alcance): le-se
    // como onda do estouro, nao como circulo desenhado em volta
    push({ kind: 'flash', x, y, color, age: 0, life: 1.3, scale, ring, ringMax: reach * rand(.4, .5), phase: Math.random() * TAU });
  }

  // Um fogo. `palette` = [cor1, cor2, cor3, acento?] (hex fixos). `shape` uma
  // de SHAPES (sorteia se faltar). `generations`/`gen`: sementes brilhantes
  // saem do estouro e, ao fim do voo, detonam o fogo seguinte — menor, com
  // outra paleta e outra forma (fogos nascendo de fogos). `palettes`: de onde
  // as geracoes seguintes tiram a cor (padrao: os temas internos).
  function fireworks(x, y, palette = FIREWORK_THEMES.gold, {
    scale = 1, shape = null, generations = 3, gen = 0, palettes = THEME_LIST, count: countOverride = 0,
    seeds: seedOverride = null, reach = null,
  } = {}) {
    if (!Array.isArray(palette) || palette.length < 2) palette = FIREWORK_THEMES.gold;
    shape = SHAPES.includes(shape) ? shape : SHAPES[(Math.random() * SHAPES.length) | 0];
    const accent = palette[3] || palette[1];
    const pick = () => Math.random() < .13 ? accent : palette[Math.random() < .54 ? 0 : Math.random() < .71 ? 1 : 2];
    const load = sparkLoad();
    const base = { bloom: 64, chrys: 72, spiral: 54, halo: 56, willow: 60, fan: 50, crossette: 20 }[shape];
    const count = Math.max(6, Math.round((countOverride || base) * Math.sqrt(scale) * load));
    const orient = rand(-.32, .32), dir = Math.random() < .5 ? -1 : 1;
    const R = (reach || rand(150, 240)) * scale;   // alcance da 1a geracao

    flash(x, y, palette[0], { scale, reach: R });

    for (let i = 0; i < count; i++) {
      const k = i / count;
      let angle = TAU * k + rand(-.013, .013), r = R * rand(.9, 1.08);
      let color = pick(), o = {}, ax = 1, ay = 1, tilt = 0, drag = .18;
      if (shape === 'bloom' || shape === 'chrys') {
        const z = 1 - 2 * (i + .5) / count, ring = Math.sqrt(1 - z * z);
        angle = i * 2.399963 + orient + rand(-.045, .045);
        r = R * ring * rand(.88, 1.08) * (shape === 'chrys' ? .94 : 1);
        o = { gravity: rand(20, 38), turn: shape === 'chrys' ? dir * rand(.3, .8) : 0, life: rand(1.6, 2.15) };
        ay = .95;
        if (i % 7 === 0) { r *= .58; color = palette[1]; }
      } else if (shape === 'spiral') {
        const arm = i % 3, u = Math.floor(i / 3) / Math.ceil(count / 3);
        angle = orient + arm * TAU / 3 + dir * (u * 2.7 - .55) + rand(-.035, .035);
        r = R * (.2 + u * .8) * rand(.96, 1.04);
        color = palette[arm];
        o = { turn: dir * (1.2 + u * .5), gravity: 9, delay: u * .14, life: rand(1.48, 2.05) };
        ay = .86; tilt = orient; drag = .2;
      } else if (shape === 'halo') {
        const ring = i % 2, j = Math.floor(i / 2), per = Math.ceil(count / 2);
        angle = TAU * j / per + ring * .045;
        r = R * (ring ? .95 : .67) * rand(.985, 1.012);
        color = palette[ring];
        o = { gravity: 14, turn: dir * (ring ? .18 : -.48), life: rand(1.55, 1.9), twinkle: true };
        ay = ring ? .7 : .91; tilt = orient + (ring ? .36 : -.41); drag = .16;
      } else if (shape === 'willow') {
        const branch = i % 23;
        angle = TAU * branch / 23 + rand(-.018, .018);
        r = R * (.56 + .4 * Math.floor(i / 23) / 4) * rand(.97, 1.04);
        o = { gravity: rand(69, 90), life: rand(2.02, 2.9), dotted: Math.random() < .44, bright: Math.random() < .25 };
        ay = .86; drag = .22;
      } else if (shape === 'fan') {
        const bundle = i % 7;
        angle = -Math.PI / 2 + (-1.2 + 2.4 * bundle / 6) + rand(-.035, .035) + orient * .3;
        r = R * rand(.55, 1.1);
        color = palette[bundle % 3];
        o = { gravity: rand(42, 60), turn: dir * .12, delay: bundle * .035, life: rand(1.65, 2.29) };
        ay = 1.1;
      } else if (shape === 'crossette') {
        // menos faiscas, mais grossas, que se dividem em quatro no meio do voo
        r = R * rand(.75, 1.05);
        o = { gravity: 40, life: rand(.9, 1.2), size: rand(1.3, 1.9), split: { color: accent, count: 4 } };
        drag = .3;
      }
      if (!o.bright && !o.dotted && shape !== 'crossette') {
        o.bright = Math.random() < .24;
        o.dotted = !o.bright && Math.random() < .19;
        // cintilacao como a da ponte micorrizica pronta: quase metade pisca
        if (!o.bright && !o.twinkle) o.twinkle = Math.random() < .45;
      }
      const v = launchSpeed(r, drag);
      let vx = Math.cos(angle) * v * ax, vy = Math.sin(angle) * v * ay;
      if (tilt) { const cs = Math.cos(tilt), sn = Math.sin(tilt); [vx, vy] = [vx * cs - vy * sn, vx * sn + vy * cs]; }
      spark(x, y, vx, vy, color, { ...o, drag });
    }
    // brasas curtas perto do centro
    const embers = Math.round(8 * load);
    for (let j = 0; j < embers; j++) {
      const a = Math.random() * TAU, rr = rand(8, 54) * scale, d = .12;
      const v = launchSpeed(rr, d);
      spark(x, y, Math.cos(a) * v, Math.sin(a) * v, palette[j % 3], { life: rand(.33, .85), size: rand(.5, 1.04), gravity: rand(5, 25), bright: j % 5 === 0, drag: d });
    }
    // sementes: a geracao seguinte nasce delas, com outra paleta e outra forma
    if (gen < generations - 1) {
      const n = seedOverride ?? (gen === 0 ? 3 + ((Math.random() * 2) | 0) : 2);
      const off = Math.random() * TAU;
      for (let s2 = 0; s2 < n; s2++) {
        let nextPal = palette;
        if (palettes?.length > 1) { do nextPal = palettes[(Math.random() * palettes.length) | 0]; while (nextPal === palette); }
        let nextShape = shape;
        while (nextShape === shape || nextShape === 'crossette') nextShape = SHAPES[(Math.random() * SHAPES.length) | 0];
        const a = off + s2 / n * TAU + rand(-.45, .45);
        const dist = rand(110, 190) * scale, d = .35;
        const v = launchSpeed(dist, d);
        spark(x, y, Math.cos(a) * v, Math.sin(a) * v - 40, nextPal[0], {
          size: gen === 0 ? 2.1 : 1.7, life: rand(.5, .8), gravity: 60, drag: d, bright: true,
          burst: { palette: nextPal, shape: nextShape, scale: scale * (gen === 0 ? .68 : .66), gen: gen + 1, generations, palettes },
        });
      }
    }
  }

  // Rajada simples (sem cadeia) — ramos da raiz e efeitos menores.
  function sparks(x, y, count, color, { speed = [90, 220], radius = [.8, 1.4], gravity = 60, life = [.9, 1.4], drag = .2 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU, v = rand(speed[0], speed[1]);
      spark(x, y, Math.cos(a) * v, Math.sin(a) * v, color, { size: rand(radius[0], radius[1]), gravity, life: rand(life[0], life[1]), drag, bright: i % 4 === 0 });
    }
  }

  function stepSpark(p, dt) {
    p.age += dt;
    if (p.age < 0) return false;             // ainda esperando (atraso da forma)
    if (p.age >= p.life) {
      sparkCount--;
      if (p.burst) {
        const b = p.burst;
        fireworks(p.x, p.y, b.palette, { scale: b.scale, shape: b.shape, generations: b.generations, gen: b.gen, palettes: b.palettes });
      }
      return true;
    }
    if (p.split && p.age / p.life > .48) {
      // crossette: quatro raios perpendiculares, na cor de acento
      const base = Math.atan2(p.vy, p.vx);
      for (let k = 0; k < p.split.count; k++) {
        const a = base + k * Math.PI / 2 + Math.PI / 4, v = rand(170, 250);
        spark(p.x, p.y, Math.cos(a) * v, Math.sin(a) * v, p.split.color, { size: p.r * .8, life: rand(.55, .8), gravity: 50, drag: .25, twinkle: true });
      }
      sparkCount--;
      return true;
    }
    p.px = p.x; p.py = p.y;
    if (p.turn) {
      const a = p.turn * dt, cs = Math.cos(a), sn = Math.sin(a), vx = p.vx, vy = p.vy;
      p.vx = vx * cs - vy * sn; p.vy = vx * sn + vy * cs;
    }
    const d = Math.pow(p.drag, dt);
    p.vx *= d;
    p.vy = p.vy * d + p.gravity * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    // historico da cauda, em intervalos fixos (independe da taxa de quadros)
    p.ht += dt;
    if (p.ht >= HIST_DT || !p.hn) {
      p.ht = p.hn ? p.ht % HIST_DT : 0;
      p.hi = (p.hi + 1) % HIST;
      p.hist[p.hi * 2] = p.x; p.hist[p.hi * 2 + 1] = p.y;
      p.hn = Math.min(HIST, p.hn + 1);
    }
    return false;
  }

  // ---- fisica ---------------------------------------------------------------

  function landingPlatform(x, prevY, y) {
    let best = null;
    for (const p of platforms) {
      if (x < p.x || x > p.x + p.w) continue;
      if (prevY <= p.y + 1 && y >= p.y - 1) {
        if (!best || p.y < best.y) best = p;
      }
    }
    return best;
  }

  function liquidAt(x, y) {
    for (const h of hazards) {
      if (x >= h.x && x <= h.x + h.w && y >= h.y) return h;
    }
    return null;
  }

  function stepHeavy(p, dt) {
    if (p.rest > 0) {
      p.rest += dt;
      return p.rest > p.restMax + .6;
    }
    const prevY = p.y;
    p.vy += GRAVITY * dt;
    p.vx *= (1 - .6 * dt);
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.spin * dt;
    const liquid = (p.kind === 'drop' || (p.kind === 'crumb' && p.vanish)) ? liquidAt(p.x, p.y) : null;
    if (liquid && p.vy > 0) {
      rings.push({ x: p.x, y: liquid.y, r: 1.5, max: 6 + p.r * 2.5, t: 0, color: p.color || 'rgba(120,90,60,', liquid });
      return true;
    }
    // torrao do tremor que passou da borda e nao achou chao: some caindo
    if (p.kind === 'crumb' && p.vanish && p.vy > 0 && p.y - p.y0 > p.vanish) {
      p.fade = Math.max(0, (p.fade ?? 1) - dt * 2.2);
      if (p.fade <= 0) return true;
    }
    if (p.vy > 0) {
      let plat = landingPlatform(p.x, prevY, p.y);
      if (plat && p.vanish && p.home && plat !== p.home) plat = null;
      if (plat) {
        p.y = plat.y;
        if (p.kind === 'drop') {
          // esborra: 2-3 goticulas pequenas e a gota vira mancha curta
          if (!p.sticky && p.r > 1.6) {
            for (let i = 0; i < 2; i++) push({
              kind: 'drop', x: p.x, y: p.y - 1, vx: rand(-90, 90), vy: rand(-150, -60),
              r: p.r * .45, color: p.color, liquid: null, age: 0, rest: 0, restMax: .3, bounces: 1, sticky: true, lit: p.lit,
            });
          }
          p.rest = .001; p.vx = 0; p.vy = 0;
          return false;
        }
        p.bounces++;
        if (Math.abs(p.vy) < 70 || p.bounces > 3) {
          p.rest = .001; p.vy = 0; p.vx = 0; p.spin = 0;
          p.angle = p.kind === 'fragment' ? (Math.round(p.angle / Math.PI) * Math.PI) : p.angle;
        } else {
          p.vy = -p.vy * (p.kind === 'fragment' ? .18 : .28);
          p.vx *= .55;
          p.spin *= .5;
        }
      }
    }
    p.age += dt;
    return p.age > 6 || p.y > 2200;
  }

  function stepSpore(p, dt) {
    p.age += dt;
    if (p.age > p.life) return true;
    if (p.stuck) return false;
    const prevY = p.y;
    p.vx += (Math.random() - .5) * 240 * dt;
    p.vy += (Math.random() - .5) * 240 * dt + (p.drift ?? 14) * dt;
    p.vx *= (1 - 1.4 * dt); p.vy *= (1 - 1.4 * dt);
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.stick !== false && p.vy > 0 && landingPlatform(p.x, prevY, p.y)) { p.stuck = true; p.y = prevY; }
    return false;
  }

  function stepCell(p, dt) {
    p.age += dt;
    if (p.age > p.life) return true;
    if (p.settled > 0) { p.settled += dt; return p.settled > 1.6; }
    const t = p.target(p);
    const dx = t.x - p.x, dy = t.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d < (p.settle ? 9 : 14)) {
      p.onArrive?.(p);
      if (!p.settle) return true;
      p.settled = .001;
      return false;
    }
    p.run -= dt;
    if (p.run <= 0) {
      // cambalhota: nova direcao, puxada para o alvo
      const want = Math.atan2(dy, dx);
      p.heading = want + (Math.random() - .5) * 1.6;
      p.run = rand(.18, .5);
    }
    // correcao suave durante a corrida
    const want = Math.atan2(dy, dx);
    let diff = want - p.heading; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    p.heading += diff * 2.2 * dt;
    p.x += Math.cos(p.heading) * p.speed * dt;
    p.y += Math.sin(p.heading) * p.speed * dt;
    if (p.floorY !== null && p.floorY !== undefined && p.y > p.floorY - 2) {
      // bateu na superficie: desliza por cima dela
      p.y = p.floorY - 2;
      if (Math.sin(p.heading) > 0) p.heading = Math.atan2(-Math.abs(Math.sin(p.heading)) * .3, Math.cos(p.heading));
    }
    return false;
  }

  function update(dt) {
    if (!items.length && !rings.length) return;
    for (let i = items.length - 1; i >= 0; i--) {
      const p = items[i];
      let dead;
      if (p.kind === 'spore') dead = stepSpore(p, dt);
      else if (p.kind === 'flow') dead = stepFlow(p, dt);
      else if (p.kind === 'spark') dead = stepSpark(p, dt);
      else if (p.kind === 'flash') { p.age += dt; dead = p.age > p.life; }
      else if (p.kind === 'arc') { p.age += dt; dead = p.age > p.life; }
      else if (p.kind === 'puff') { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.grow * dt; dead = p.age > p.life; }
      else if (p.kind === 'cell') dead = stepCell(p, dt);
      else dead = stepHeavy(p, dt);
      if (dead) items.splice(i, 1);
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.t += dt;
      r.r += (r.max - r.r) * 3.2 * dt + 18 * dt;
      if (r.t > .9) rings.splice(i, 1);
    }
  }

  // ---- desenho --------------------------------------------------------------

  function restAlpha(p) {
    return p.rest > 0 ? Math.max(0, 1 - Math.max(0, p.rest - p.restMax) / .6) : 1;
  }

  function drawCrumb(ctx, p) {
    const a = restAlpha(p) * (p.fade ?? 1);
    if (a <= 0) return;
    ctx.globalAlpha = a;
    const k = p.shade;
    ctx.save();
    ctx.translate(p.x, p.y - (p.rest > 0 ? p.r * .6 : 0));
    ctx.rotate(p.angle);
    // corpo escuro (paleta do solo), levemente irregular
    ctx.fillStyle = k < .5 ? '#2c1a10' : k < .8 ? '#3a2115' : '#4a2c1b';
    ctx.beginPath();
    ctx.moveTo(-p.r, p.r * .3);
    ctx.lineTo(-p.r * .5, -p.r);
    ctx.lineTo(p.r * .6, -p.r * .8);
    ctx.lineTo(p.r, p.r * .2);
    ctx.lineTo(p.r * .2, p.r);
    ctx.closePath();
    ctx.fill();
    // borda clara em cima (luz da crosta)
    ctx.strokeStyle = 'rgba(214,170,110,.75)';
    ctx.lineWidth = .9;
    ctx.beginPath();
    ctx.moveTo(-p.r * .5, -p.r);
    ctx.lineTo(p.r * .6, -p.r * .8);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawFragment(ctx, p) {
    const a = restAlpha(p);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y - (p.rest > 0 ? p.w * .5 : 0));
    ctx.rotate(p.angle);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-p.len / 2, 0);
    ctx.lineTo(p.len / 2, 0);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.55)';
    ctx.lineWidth = p.w * .4;
    ctx.beginPath();
    ctx.moveTo(-p.len / 2, -p.w * .3);
    ctx.lineTo(p.len * .1, -p.w * .3);
    ctx.stroke();
    ctx.restore();
  }

  function drawDrop(ctx, p) {
    const a = restAlpha(p);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    const stretch = p.rest > 0 ? .5 : 1 + Math.min(1.4, Math.hypot(p.vx, p.vy) / 380);
    const ang = p.rest > 0 ? 0 : Math.atan2(p.vy, p.vx) + Math.PI / 2;
    ctx.translate(p.x, p.y - (p.rest > 0 ? 0 : 0));
    ctx.rotate(ang);
    // gota cheia e pesada: corpo solido, so um ponto de brilho (sem contorno
    // claro inteiro, que leria como bolha)
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.r * (p.rest > 0 ? 1.6 : 1), p.r * stretch, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,240,.28)';
    ctx.lineWidth = .6;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath();
    ctx.ellipse(-p.r * .3, -p.r * .45 * stretch, Math.max(.5, p.r * .28), Math.max(.5, p.r * .2), 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawSpore(ctx, p, time) {
    const a = Math.min(1, (p.life - p.age) / 1.2);
    ctx.save();
    ctx.globalAlpha = a * (.75 + .25 * Math.sin(time * 5 + p.phase));
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fill();
    ctx.globalAlpha *= .22;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 1.9, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawShard(ctx, p) {
    const a = restAlpha(p);
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(p.x, p.y - (p.rest > 0 ? p.r * .4 : 0));
    ctx.rotate(p.angle);
    // mini prisma, como os do deposito: face clara, face escura, aresta escura
    // e um fio de luz na quina
    const h = p.hue, f = p.facet;
    const L = p.r * 1.5, T = p.r * (.5 + f * .3);
    const tip = [L, 0], top = [-L * (.2 + f * .3), -T], bot = [-L * (.4 - f * .3), T], back = [-L, -T * .2];
    const ridge = [L * .15, -T * .1];
    const tint = (hh, ss, ll, aa = 1) => `hsla(${hh},${ss}%,${ll}%,${aa})`;
    ctx.lineJoin = 'round';
    ctx.fillStyle = tint(h, 80, 66 + p.shade * 8);
    ctx.beginPath(); ctx.moveTo(...tip); ctx.lineTo(...top); ctx.lineTo(...back); ctx.lineTo(...ridge); ctx.closePath(); ctx.fill();
    ctx.fillStyle = tint(h - 20, 62, 34 + p.shade * 6);
    ctx.beginPath(); ctx.moveTo(...tip); ctx.lineTo(...ridge); ctx.lineTo(...back); ctx.lineTo(...bot); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = tint(h - 24, 46, 20, .85);
    ctx.lineWidth = .7;
    ctx.beginPath(); ctx.moveTo(...tip); ctx.lineTo(...top); ctx.lineTo(...back); ctx.lineTo(...bot); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,239,244,.85)';
    ctx.lineWidth = .6;
    ctx.beginPath(); ctx.moveTo(...tip); ctx.lineTo(...top); ctx.stroke();
    ctx.restore();
  }

  function drawCell(ctx, p, time) {
    ctx.save();
    if (p.settled > 0) ctx.globalAlpha = Math.max(0, 1 - Math.max(0, p.settled - .6) / 1);
    // com arte do organismo quando ha; senao, o vetor (bastonete + flagelo)
    if (!(p.sprite && p.sprite(ctx, p, time))) drawVectorCell(ctx, p, time);
    ctx.restore();
  }

  function drawVectorCell(ctx, p, time) {
    ctx.translate(p.x, p.y);
    ctx.rotate(p.heading);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.len, p.len * .45, 0, 0, TAU);
    ctx.fill();
    // flagelo: senoide curta atras da celula
    ctx.strokeStyle = p.color;
    ctx.globalAlpha *= .7;
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(-p.len, 0);
    const wag = p.settled > 0 ? .3 : 1.6;
    for (let i = 1; i <= 5; i++) {
      ctx.lineTo(-p.len - i * 1.8, Math.sin(time * 28 + p.phase + i * 1.3) * wag);
    }
    ctx.stroke();
  }

  function drawFlow(ctx, p) {
    const a = Math.min(1, p.age / .15) * Math.min(1, (p.life - p.age) / .4);
    ctx.save();
    ctx.globalAlpha = a;
    // rastro curto no sentido do movimento + nucleo claro com halo
    ctx.strokeStyle = p.color;
    ctx.lineCap = 'round';
    ctx.lineWidth = p.r * 1.3;
    ctx.globalAlpha = a * .55;
    // rastro limitado a 14 px: independe da taxa de quadros
    let tx = (p.x - p.px) * 3, ty = (p.y - p.py) * 3;
    const tl = Math.hypot(tx, ty);
    if (tl > 14) { tx *= 14 / tl; ty *= 14 / tl; }
    ctx.beginPath();
    ctx.moveTo(p.x - tx, p.y - ty);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.globalAlpha = a;
    if (!drawGlow(ctx, p.x, p.y, p.r * 4, p.color, .9)) {
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 2.2, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * .7, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawArc(ctx, p) {
    const k = p.age / p.life;
    const a = k < .15 ? k / .15 : 1 - (k - .15) / .85;
    const segs = 7;
    const dx = p.bx - p.ax, dy = p.by - p.ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    // tremor: deslocamentos sorteados por quadro
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const off = (i === 0 || i === segs) ? 0 : (Math.random() - .5) * 2 * p.jitter * Math.sin(u * Math.PI);
      pts.push([p.ax + dx * u + nx * off, p.ay + dy * u + ny * off]);
    }
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.globalAlpha = a * .45;
    ctx.strokeStyle = p.color; ctx.lineWidth = p.width * 4;
    ctx.beginPath(); ctx.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i]); ctx.stroke();
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = p.width;
    ctx.beginPath(); ctx.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i]); ctx.stroke();
    // um ramo lateral curto, as vezes
    if (p.seed % 3 < 1.2) {
      const m = pts[3];
      ctx.globalAlpha = a * .8; ctx.lineWidth = p.width * .7;
      ctx.beginPath(); ctx.moveTo(...m);
      ctx.lineTo(m[0] + nx * p.jitter * 2.2 + dx * .1, m[1] + ny * p.jitter * 2.2 + dy * .1);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---- desenho dos fogos ------------------------------------------------------
  // Halos: sprite por cor (cache do glow-sprite), copiado no tamanho pedido.
  const SPARK_STOPS = Object.freeze([[0, 1], [.07, 1], [.16, .84], [.30, .40], [.55, .12], [1, 0]]);
  const CLOUD_STOPS = Object.freeze([[0, .55], [.13, .41], [.37, .20], [.68, .065], [1, 0]]);
  const haloSprites = new Map();
  function halo(ctx, x, y, radius, color, alpha, cloud = false) {
    if (alpha <= .003 || radius <= .1) return;
    const key = cloud ? color + '!' : color;
    let sp = haloSprites.get(key);
    if (sp === undefined) {
      sp = glowSprite(color, cloud ? 64 : 24, { stops: cloud ? CLOUD_STOPS : SPARK_STOPS });
      haloSprites.set(key, sp);
    }
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = prev * Math.min(1, alpha);
    if (sp) ctx.drawImage(sp.canvas, x - radius, y - radius, radius * 2, radius * 2);
    else { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, radius * .5, 0, TAU); ctx.fill(); }
    ctx.globalAlpha = prev;
  }

  // O estouro: nuvem colorida grande e tenue, clarao quente curto, anel de choque.
  function drawFlash(ctx, p) {
    const t = p.age, s = p.scale;
    const emit = ctx.__glFxEmitter;
    if (typeof emit === 'function') {
      // 2,5D: a nuvem e o clarao tambem como luz HDR da cor do fogo
      emit.call(ctx, { x: p.x, y: p.y, radius: (40 + 30 * t) * s, color: p.color, intensity: 1.1 * Math.exp(-t * 1.6) });
      if (t < .35) emit.call(ctx, { x: p.x, y: p.y, radius: 10 * s, color: p.color, intensity: 2.6 * Math.exp(-t * 7) });
    }
    ctx.save();
    halo(ctx, p.x, p.y, (64 + 40 * t) * s, p.color, .58 * Math.exp(-t * 1.28), true);
    halo(ctx, p.x, p.y, (9 + 13 * Math.exp(-t * 4)) * s, p.color, .9 * Math.exp(-t * 4));
    if (t < .12) halo(ctx, p.x, p.y, 5 * s, WARM_WHITE, 1 - t / .12);
    if (p.ring) {
      const r = p.ringMax * (1 - Math.exp(-t * 12)), a = .9 * Math.exp(-t * 14);
      if (a > .01) {
        ctx.globalAlpha = a; ctx.strokeStyle = p.color; ctx.lineWidth = 2.8 - 2 * Math.min(1, t * 3);
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // A faisca: cauda afilada em duas bandas (historico), pontilhado opcional,
  // halo colorido pequeno e nucleo da propria cor (branco-quente so nas
  // brilhantes).
  function drawSpark(ctx, p) {
    if (p.age < 0) return;
    const fraction = p.age / p.life, t = p.age;
    const tail = Math.min(1, (1 - fraction) * 3);
    let alpha = (1 - .38 * fraction) * tail;
    if ((p.dotted && fraction > .54) || p.twinkle) alpha *= .65 + .35 * Math.sin(p.phase + t * p.flicker);
    if (alpha <= .01) return;
    const steps = Math.min(p.bright ? HIST : 9, p.hn);
    const H = p.hist;
    // 2,5D: a faisca e feita de LUZ — nucleo pequeno quase branco e halo como
    // emissor HDR na cor (o bloom faz o halo, como faz nos nos da ponte
    // micorrizica), em vez de disco pintado por cima da cena
    const emit = ctx.__glFxEmitter;
    const hdr = typeof emit === 'function';
    ctx.save();
    ctx.strokeStyle = p.color;
    if (steps > 1) {
      // banda da cabeca (forte, mais larga) e banda da cauda (fraca, fina)
      const mid = Math.min(steps - 1, Math.max(1, Math.floor(steps * .39)));
      let id = p.hi;
      ctx.globalAlpha = alpha * (hdr ? .7 : .83); ctx.lineWidth = Math.max(.55, (hdr ? 1.15 : 1.3) * p.r);
      ctx.beginPath(); ctx.moveTo(p.x, p.y);
      for (let j = 1; j <= mid; j++) { id = (p.hi - j + HIST) % HIST; ctx.lineTo(H[id * 2], H[id * 2 + 1]); }
      ctx.stroke();
      if (steps - 1 > mid) {
        ctx.globalAlpha = alpha * .36; ctx.lineWidth = Math.max(.55, .62 * p.r);
        ctx.beginPath(); ctx.moveTo(H[id * 2], H[id * 2 + 1]);
        for (let j = mid + 1; j < steps; j += 2) { id = (p.hi - j + HIST) % HIST; ctx.lineTo(H[id * 2], H[id * 2 + 1]); }
        id = (p.hi - (steps - 1) + HIST) % HIST; ctx.lineTo(H[id * 2], H[id * 2 + 1]);
        ctx.stroke();
      }
      if (p.dotted && steps >= 7) {
        ctx.fillStyle = p.color; ctx.globalAlpha = alpha * .67;
        for (let j = 5; j < steps; j += 4) { id = (p.hi - j + HIST) % HIST; ctx.fillRect(H[id * 2], H[id * 2 + 1], 1.2, 1.2); }
      }
      if (p.bright && steps > 6) {
        for (let j = 4; j < steps; j += 4) {
          id = (p.hi - j + HIST) % HIST; const q = 1 - j / (steps + 2);
          halo(ctx, H[id * 2], H[id * 2 + 1], 1.7 + q * 1.4, p.color, alpha * q * .81);
        }
      }
    }
    const w = p.r * (p.bright ? 1.47 : 1.13);
    if (hdr) {
      emit.call(ctx, { x: p.x, y: p.y, radius: (p.bright ? 6 : 4.5) * w, color: p.color, intensity: alpha * (p.burst ? 1.8 : p.bright ? 1.0 : .55) });
      ctx.fillStyle = p.bright ? WARM_WHITE : p.color; ctx.globalAlpha = alpha * .95;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(.4, w * (p.bright ? .9 : .7)), 0, TAU); ctx.fill();
      if (p.bright) { ctx.fillStyle = WARM_WHITE; ctx.globalAlpha = alpha * .6; ctx.beginPath(); ctx.arc(p.x, p.y, w * 1.4, 0, TAU); ctx.fill(); }
    } else {
      halo(ctx, p.x, p.y, (p.bright ? 8.4 : 6.3) * w, p.color, alpha * (p.bright ? .99 : .84));
      ctx.fillStyle = p.bright ? WARM_WHITE : p.color; ctx.globalAlpha = alpha;
      ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(.4, w * (p.bright ? .91 : .76)), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawPuff(ctx, p) {
    const k = p.age / p.life;
    ctx.save();
    ctx.globalAlpha = (1 - k) * .42;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
    g.addColorStop(0, p.color + '.9)');
    g.addColorStop(.55, p.color + '.45)');
    g.addColorStop(1, p.color + '0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawRing(ctx, r) {
    const k = Math.min(1, r.t / .9);
    ctx.save();
    ctx.globalAlpha = (1 - k) * .9;
    ctx.strokeStyle = r.color;
    ctx.lineWidth = 1.6 - k;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y, r.r, Math.max(1, r.r * .28), 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,240,.7)';
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.ellipse(r.x, r.y - .6, r.r * .92, Math.max(1, r.r * .26), 0, Math.PI, TAU);
    ctx.stroke();
    ctx.restore();
  }

  // `additive`: faiscas e claroes em composicao aditiva ('lighter') — e o
  // acumulo de halos que da o brilho no 2D. No 2,5D fica desligado: a camada de
  // luz recebe bloom (aditivo em cima dela estoura em branco) e o brilho vem
  // dos emissores HDR coloridos (ctx.__glFxEmitter), que o bloom espalha na
  // cor certa.
  function render(ctx, cameraX = 0, pass = 'all', time = 0, { additive = false } = {}) {
    if (!items.length && !rings.length) return;
    ctx.save();
    ctx.translate(-cameraX, 0);
    const matter = pass === 'all' || pass === 'matter';
    const light = pass === 'all' || pass === 'light';
    let blend = 'source-over';
    const setBlend = mode => { if (blend !== mode) { blend = mode; ctx.globalCompositeOperation = mode; } };
    for (const p of items) {
      if (p.kind === 'spark' || p.kind === 'flash') { if (light) { if (additive) setBlend('lighter'); (p.kind === 'spark' ? drawSpark : drawFlash)(ctx, p); } continue; }
      setBlend('source-over');
      if (p.kind === 'puff') { if (matter) drawPuff(ctx, p); }
      else if (p.kind === 'crumb') { if (matter) drawCrumb(ctx, p); }
      else if (p.kind === 'fragment') { if (matter) drawFragment(ctx, p); }
      else if (p.kind === 'shard') { if (matter) drawShard(ctx, p); }
      else if (p.kind === 'cell') { if (matter) drawCell(ctx, p, time); }
      else if (p.kind === 'drop') { if (p.lit ? matter : light) drawDrop(ctx, p); }
      else if (p.kind === 'spore') { if (light) drawSpore(ctx, p, time); }
      else if (p.kind === 'flow') { if (light) drawFlow(ctx, p); }
      else if (p.kind === 'arc') { if (light) drawArc(ctx, p); }
    }
    setBlend('source-over');
    for (const r of rings) if (r.liquid ? matter : light) drawRing(ctx, r);
    ctx.restore();
  }

  function clear() { items.length = 0; rings.length = 0; sparkCount = 0; }

  return {
    setLevel, update, render, clear,
    crumbs, fragments, splash, lateDrops, spores, swarm, puff, drip, shards, flow, arcs, sparks, fireworks, flash,
    FIREWORK_THEMES, FIREWORK_SHAPES: SHAPES,
    get count() { return items.length; },
    get items() { return items; },
    get rings() { return rings; },
  };
}

export const physicsParticles = createPhysicsParticles();
