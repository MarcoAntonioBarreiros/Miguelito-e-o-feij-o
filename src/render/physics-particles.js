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
//   puff    nuvem de po/vapor que cresce e some
//
// Coordenadas de mundo. `update` recebe as plataformas e os hazards da fase;
// `render` recebe o contexto com a camera aplicada e o passe ('matter' desenha
// torroes e celulas; 'light' desenha gotas, esporos e aneis — no 2,5D cada
// passe vai para a camada certa).
const TAU = Math.PI * 2;
const MAX = 480;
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
  function shards(x, y, count, colors, { speed = 260 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - .5) * 2.6;
      const v = rand(.35, 1) * speed;
      push({
        kind: 'shard', x: x + rand(-5, 5), y: y + rand(-5, 5),
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        r: rand(1.8, 4.2), angle: Math.random() * TAU, spin: rand(-10, 10),
        color: colors[(Math.random() * colors.length) | 0], facet: Math.random(),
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
  function swarm(from, target, count, color, { settle = false, radius = 26, speed = [110, 190], life = 6, len = [2.6, 4.2], floorY = null } = {}) {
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
      });
    }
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
    ctx.translate(p.x, p.y - (p.rest > 0 ? p.r * .5 : 0));
    ctx.rotate(p.angle);
    // lasca: losango alongado e fino (nao um quadrado), com uma aresta clara
    const f = p.facet;
    const L = p.r * 1.4, T = p.r * (.35 + f * .25);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(-L, 0);
    ctx.lineTo(-L * (.1 + f * .3), -T);
    ctx.lineTo(L, T * (.1 - f * .3));
    ctx.lineTo(L * (.2 - f * .5), T);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.8)';
    ctx.lineWidth = .7;
    ctx.beginPath();
    ctx.moveTo(-L, 0);
    ctx.lineTo(-L * (.1 + f * .3), -T);
    ctx.lineTo(L, T * (.1 - f * .3));
    ctx.stroke();
    ctx.restore();
  }

  function drawCell(ctx, p, time) {
    ctx.save();
    if (p.settled > 0) ctx.globalAlpha = Math.max(0, 1 - Math.max(0, p.settled - .6) / 1);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.heading);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.len, p.len * .45, 0, 0, TAU);
    ctx.fill();
    // flagelo: senoide curta atras da celula
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = .7;
    ctx.lineWidth = .8;
    ctx.beginPath();
    ctx.moveTo(-p.len, 0);
    const wag = p.settled > 0 ? .3 : 1.6;
    for (let i = 1; i <= 5; i++) {
      ctx.lineTo(-p.len - i * 1.8, Math.sin(time * 28 + p.phase + i * 1.3) * wag);
    }
    ctx.stroke();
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
    }
    for (const r of rings) if (r.liquid ? matter : light) drawRing(ctx, r);
    ctx.restore();
  }

  function clear() { items.length = 0; rings.length = 0; }

  return {
    setLevel, update, render, clear,
    crumbs, fragments, splash, lateDrops, spores, swarm, puff, drip, shards,
    get count() { return items.length; },
    get items() { return items; },
    get rings() { return rings; },
  };
}

export const physicsParticles = createPhysicsParticles();
