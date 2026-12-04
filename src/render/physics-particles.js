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
//   spark   ponto de luz de rajada; com `burst`, estoura noutra rajada (fogos em cadeia)
//   puff    nuvem de po/vapor que cresce e some
//
// Coordenadas de mundo. `update` recebe as plataformas e os hazards da fase;
// `render` recebe o contexto com a camera aplicada e o passe ('matter' desenha
// torroes e celulas; 'light' desenha gotas, esporos e aneis — no 2,5D cada
// passe vai para a camada certa).
import { drawGlow } from './glow-sprite.js';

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
    if (items.length >= MAX) items.shift();
    items.push(p);
    return p;
  }

  // ---- geracao --------------------------------------------------------------

  // Torroes saltando de um ponto de contato com o solo. `dir` inclina o leque
  // (0 = simetrico; sinal = para onde o impulso vai). `power` 0..1.
  function crumbs(x, y, count, { power = 1, dir = 0, spread = .9, tint = 0 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - .5) * 2 * spread + dir * .55;
      const v = rand(60, 260) * (.55 + power * .8);
      push({
        kind: 'crumb', x: x + rand(-6, 6), y: y - 1,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r: rand(1.6, 3.6) * (.8 + power * .4), spin: rand(-6, 6), angle: Math.random() * TAU,
        rest: 0, restMax: rand(1.6, 3.4), age: 0, tint,
        shade: Math.random(), bounces: 0,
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

  // Fogos: uma rajada de pontos de luz que freiam e, cada um, no fim do voo,
  // ESTOURA numa rajada nova, menor e de outra cor — e essas estouram de novo.
  // Fogos nascendo de fogos, em sequencia, ate `generations` geracoes.
  // `palette` da as cores: cada geracao avanca uma cor.
  function fireworks(x, y, palette, { count = 7, speed = [110, 240], radius = [1.4, 2.4], gravity = 110, generations = 3, colorIndex = 0, gen = 0 } = {}) {
    const color = palette[colorIndex % palette.length];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = rand(speed[0], speed[1]);
      const canBurst = gen < generations - 1;
      push({
        kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(radius[0], radius[1]),
        color, age: 0, life: canBurst ? rand(.45, .8) : rand(.5, .9), gravity, px: x, py: y,
        // estoura ao fim da vida, com probabilidade decrescente por geracao
        burst: canBurst && Math.random() < (gen === 0 ? .85 : .6)
          ? { palette, colorIndex: colorIndex + 1, gen: gen + 1, generations, count: Math.max(3, count - 2), speed: [speed[0] * .7, speed[1] * .7], radius: [radius[0] * .8, radius[1] * .8], gravity }
          : null,
      });
    }
  }

  // Rajada simples (sem cadeia) — usada pelos ramos e por efeitos menores.
  function sparks(x, y, count, color, { speed = [90, 220], radius = [1.3, 2.4], gravity = 120, life = [.7, 1.1] } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const v = rand(speed[0], speed[1]);
      push({
        kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(radius[0], radius[1]),
        color, age: 0, life: rand(life[0], life[1]), gravity, px: x, py: y, burst: null,
      });
    }
  }

  function stepSpark(p, dt) {
    p.age += dt;
    p.px = p.x; p.py = p.y;
    const drag = Math.pow(.22, dt);     // freia forte: a rajada abre e para
    p.vx *= drag;
    p.vy = p.vy * drag + p.gravity * dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.age > p.life) {
      if (p.burst) {
        // o estouro: um clarao curto e a rajada filha
        push({ kind: 'spark', x: p.x, y: p.y, vx: 0, vy: 0, r: p.r * 3.2, color: '#ffffff', age: 0, life: .18, gravity: 0, px: p.x, py: p.y, burst: null, flash: true });
        const b = p.burst;
        fireworks(p.x, p.y, b.palette, { count: b.count, speed: b.speed, radius: b.radius, gravity: b.gravity, generations: b.generations, colorIndex: b.colorIndex, gen: b.gen });
      }
      return true;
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
    const liquid = p.kind === 'drop' ? liquidAt(p.x, p.y) : null;
    if (liquid && p.vy > 0) {
      rings.push({ x: p.x, y: liquid.y, r: 1.5, max: 6 + p.r * 2.5, t: 0, color: p.color, liquid });
      return true;
    }
    if (p.vy > 0) {
      const plat = landingPlatform(p.x, prevY, p.y);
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
    const a = restAlpha(p);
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

  // clarao do estouro: disco de luz que cresce e some
  function drawFlash(ctx, p, a, k) {
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = a * .9;
    if (!drawGlow(ctx, p.x, p.y, p.r * (1 + k * 1.5), p.color, 1)) {
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + k), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = prev;
  }

  function drawSpark(ctx, p) {
    const k = p.age / p.life;
    const a = Math.min(1, p.age / .05) * (1 - k * k);
    if (p.flash) { drawFlash(ctx, p, a, k); return; }
    ctx.save();
    ctx.globalAlpha = a * .6;
    ctx.strokeStyle = p.color; ctx.lineCap = 'round'; ctx.lineWidth = p.r;
    let tx = (p.x - p.px) * 2.5, ty = (p.y - p.py) * 2.5;
    const tl = Math.hypot(tx, ty);
    if (tl > 10) { tx *= 10 / tl; ty *= 10 / tl; }
    ctx.beginPath(); ctx.moveTo(p.x - tx, p.y - ty); ctx.lineTo(p.x, p.y); ctx.stroke();
    ctx.globalAlpha = a;
    if (!drawGlow(ctx, p.x, p.y, p.r * 3.5, p.color, .85)) {
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.8, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * .6, 0, TAU); ctx.fill();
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

  function render(ctx, cameraX = 0, pass = 'all', time = 0) {
    if (!items.length && !rings.length) return;
    ctx.save();
    ctx.translate(-cameraX, 0);
    const matter = pass === 'all' || pass === 'matter';
    const light = pass === 'all' || pass === 'light';
    for (const p of items) {
      if (p.kind === 'puff') { if (matter) drawPuff(ctx, p); }
      else if (p.kind === 'crumb') { if (matter) drawCrumb(ctx, p); }
      else if (p.kind === 'fragment') { if (matter) drawFragment(ctx, p); }
      else if (p.kind === 'shard') { if (matter) drawShard(ctx, p); }
      else if (p.kind === 'cell') { if (matter) drawCell(ctx, p, time); }
      else if (p.kind === 'drop') { if (p.lit ? matter : light) drawDrop(ctx, p); }
      else if (p.kind === 'spore') { if (light) drawSpore(ctx, p, time); }
      else if (p.kind === 'flow') { if (light) drawFlow(ctx, p); }
      else if (p.kind === 'spark') { if (light) drawSpark(ctx, p); }
      else if (p.kind === 'arc') { if (light) drawArc(ctx, p); }
    }
    for (const r of rings) if (r.liquid ? matter : light) drawRing(ctx, r);
    ctx.restore();
  }

  function clear() { items.length = 0; rings.length = 0; }

  return {
    setLevel, update, render, clear,
    crumbs, fragments, splash, lateDrops, spores, swarm, puff, drip, shards, flow, arcs, sparks, fireworks,
    get count() { return items.length; },
    get items() { return items; },
    get rings() { return rings; },
  };
}

export const physicsParticles = createPhysicsParticles();
