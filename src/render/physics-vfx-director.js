// Traduz os eventos da simulacao (state.vfxEvents, anotados por
// entities.event) em particulas com fisica. E o unico lugar que decide "o que
// acontece visualmente" em cada evento; a simulacao so diz o que ocorreu.
import { physicsParticles } from './physics-particles.js';
import { organismSprites } from './organism-sprites.js';
import { drawRoamingBacillusSprite } from './bacillus-sprite.js';
import { createPhosphateCrystalGeometry } from './phosphate-crystals.js';

const NECROTIC = '#a0305f';
const NECROTIC_DARK = '#6a2452';

export function createPhysicsVfxDirector({ particles = physicsParticles } = {}) {
  const pending = [];   // efeitos agendados {at, fn}

  function schedule(delay, fn) { pending.push({ at: delay, fn }); }

  function handle(ev, state) {
    const { kind, x, y, data } = ev;
    if (kind === 'land') {
      // torroes proporcionais ao impacto; o leque inclina contra o movimento
      // poeira em todo pouso; torroes so em queda alta (impacto forte), poucos
      // — pulo comum nao espalha terra (ajuste do Marco, 3/12/2026)
      const power = Math.min(1, (data.vy - 140) / 520);
      particles.puff(x, y, 4 + Math.round(power * 4), { size: 6 + power * 5, rise: 26 + power * 30 });
      // pulo comum pousa a ~465-560 px/s (impulso -465, teto 720): torroes so
      // perto da velocidade terminal, isto e, queda de uma plataforma mais alta
      if (data.vy > 640) {
        const count = Math.round(3 + power * 4);
        particles.crumbs(x - 8, y, Math.ceil(count / 2), { power: power * .8, dir: -.6, spread: .7 });
        particles.crumbs(x + 8, y, Math.floor(count / 2), { power: power * .8, dir: .6, spread: .7 });
      }
      return;
    }
    if (kind === 'tremor') {
      // Minhoca gigante: a terra se solta em cima das plataformas a cada pulso
      // do tremor — os torroes da queda alta, com um pouco de poeira.
      const power = Math.max(.2, Math.min(1, Number(data?.power) || .6));
      particles.crumbs(x, y, 1 + Math.round(power * 3), { power: .35 + power * .55, dir: (Math.random() - .5) * 1.2, spread: .8, vanish: 140 });
      if (Math.random() < .5) particles.puff(x, y, 2, { size: 4 + power * 4, rise: 14 + power * 16 });
      return;
    }
    if (kind === 'damage') {
      if (data.fatal && data.source === 'queda na zona hostil') return; // tratado por necroticFall
      const count = data.fatal ? 26 : 10 + data.damage * 4;
      if (data.onGround) {
        particles.puff(x, y, 4, { size: 7, rise: 30 });
        particles.crumbs(x, y, count, { power: .8, dir: -data.facing * .8, spread: .8 });
      }
      particles.fragments(x, y - 20, data.fatal ? 18 : 6, '#ff8297', { speed: data.fatal ? 260 : 160 });
      return;
    }
    if (kind === 'necroticFall') {
      // coroa de gotas pesadas do liquido, anel grande na superficie, cuspes tardios
      const liquid = data.liquid;
      particles.splash(x, y, 22, NECROTIC, { speed: 470, liquid, spread: .6 });
      particles.splash(x, y, 16, NECROTIC_DARK, { speed: 330, liquid, spread: .9 });
      schedule(.28, () => particles.lateDrops(x, y, 4, NECROTIC, liquid));
      schedule(.55, () => particles.lateDrops(x, y, 3, NECROTIC_DARK, liquid));
      return;
    }
    if (kind === 'lysis') {
      particles.fragments(x, y, 16, data.color, { speed: 240 });
      particles.spores(x, y, 22, data.sporeColor, { speed: 80, life: 5 });
      particles.crumbs(x, y + 6, 6, { power: .5, spread: 1 });
      return;
    }
    if (kind === 'recruit') {
      // recrutamento: tres exemplares do organismo recrutado (com a arte dele,
      // pequenos) saem da nuvem e nadam ate o Miguelito, onde somem
      const player = state?.player;
      if (!player) return;
      const target = () => ({ x: player.x + player.w / 2, y: player.y + player.h / 2 });
      const type = data.type || 'rhizobium';
      particles.swarm({ x, y }, target, 3, data.color, {
        radius: 18, speed: [120, 170], sprite: spriteDrawer(type, type === 'bacillus' ? 20 : 26),
      });
      return;
    }
    if (kind === 'inoculate') { inoculation(x, y, data, state?.player); return; }
    if (kind === 'vigor') {
      // colonia enfraquecendo: celulas se soltam e vao embora, flutuando
      particles.spores(x, y - 6, 6, data.color, { speed: 40, life: 2.2, drift: -30, stick: false, spread: 12, radius: [.9, 1.6] });
      return;
    }
    if (kind === 'phosphate') {
      // cristal quebrando: lascas (mini prismas na matiz do deposito) com
      // peso, po, e o fosfato liberado como pontinhos rosa/dourados (os
      // mesmos da poca soluvel) que se dispersam
      const hue = data?.deposit ? createPhosphateCrystalGeometry(data.deposit).hue : 320;
      particles.shards(x, y, 10 + Math.round((data?.amount01 ?? .5) * 8), hue, { speed: 280 });
      particles.puff(x, y, 4, { color: 'rgba(230,190,240,', size: 6, rise: 22 });
      particles.spores(x, y, 6, '#f2b4ff', { speed: 55, life: 1.8, drift: -30, stick: false, spread: 6, radius: [1.2, 2] });
      particles.spores(x, y, 6, '#ffc966', { speed: 55, life: 1.8, drift: -30, stick: false, spread: 6, radius: [1.2, 2] });
      return;
    }
  }

  // ---- celulas com a arte do organismo ------------------------------------

  // Tipo da colonia -> folha de sprite do organismo (a mesma que a colonia
  // desenha depois), e altura em que ela o desenha.
  const SPRITE_OF = { rhizobium: ['rhizobium', 55], azospirillum: ['azospirillum', 64], pseudomonas: ['pseudomonas', 57], myco: ['micorriza', 50], trichoderma: ['trichoderma', 50] };

  function spriteDrawer(type, height) {
    if (type === 'bacillus') {
      return (ctx, p, time) => drawRoamingBacillusSprite(ctx, p.x, p.y, height, time, p.phase, ctx.globalAlpha);
    }
    const sheet = SPRITE_OF[type]?.[0] || type;
    return (ctx, p, time) => {
      const right = Math.cos(p.heading) >= 0;
      return organismSprites.draw(ctx, sheet, {
        x: p.x, y: p.y, height, time, phase: p.phase, alpha: 1,
        flipX: !right, rotation: Math.sin(p.heading) * .3 * (right ? 1 : -1),
      });
    };
  }

  // Inoculacao: o exsudato pinga na raiz e o inoculo chega. Bacterias: os
  // mesmos tres organismos que a colonia desenha saem das maos do Miguelito,
  // nadam ate o lugar deles na colonia e viram a colonia (ela so desenha cada
  // um quando ele chega). Bacillus: celulas nadam ate a superficie do filme.
  // Fungos: esporos que derivam e grudam na superficie.
  function inoculation(x, y, { type, color, pale, colony = null } = {}, player = null) {
    const from = player
      ? { x: player.x + player.w / 2, y: player.y + player.h * .45 }
      : { x: x - 40, y: y - 30 };
    particles.drip(x, y - 8, 5, '#cfff88', { toss: 80, spread: 8 });
    particles.puff(x, y, 3, { color: 'rgba(230,255,200,', size: 5, rise: 16 });
    if (type === 'myco') {
      particles.spores(x, y - 10, 18, color, { speed: 60, life: 3.2, drift: 40, spread: 16, radius: [1.1, 2] });
      schedule(.3, () => particles.spores(x, y - 14, 8, pale || color, { speed: 40, life: 2.6, drift: 30, spread: 20 }));
      return;
    }
    if (type === 'trichoderma') {
      particles.spores(x, y - 10, 24, color, { speed: 70, life: 3, drift: 36, spread: 18, radius: [.8, 1.4] });
      return;
    }
    if (type === 'bacillus') {
      for (let i = 0; i < 5; i++) {
        const slot = { x: x + (i - 2) * 11, y: y - 7 };
        particles.swarm(from, () => slot, 1, color, {
          radius: 10, speed: [60, 90], floorY: y, sprite: spriteDrawer('bacillus', 26),
        });
      }
      schedule(.25, () => particles.spores(x, y - 6, 8, pale || color, { speed: 50, life: 3, drift: 40, spread: 14 }));
      return;
    }
    const [sheet, height] = SPRITE_OF[type] || ['rhizobium', 55];
    const fast = type === 'azospirillum' || type === 'pseudomonas';
    const arrive = () => { if (colony) colony.arrivedCells = (colony.arrivedCells || 0) + 1; };
    for (let i = 0; i < 3; i++) {
      // o mesmo lugar em que a colonia desenha o organismo i
      const slot = { x: x + (i - 1) * 25, y: y - height * .4 };
      // devagar o bastante para se ver a chegada (~1,2-1,8 s de nado)
      schedule(i * .25, () => particles.swarm(from, () => slot, 1, color, {
        radius: 12, speed: fast ? [70, 100] : [55, 80], floorY: y + 2,
        sprite: spriteDrawer(sheet, height * .9), onArrive: arrive,
      }));
    }
    // seguranca: se alguma celula se perder, a colonia aparece inteira mesmo assim
    schedule(3.5, () => { if (colony) colony.arrivedCells = 3; });
  }

  // Comemoracao do fim da fase. A rizosfera responde em volta do Miguelito:
  // torroes saltam do suporte (a raiz pulsa), os organismos que ele conheceu
  // rodeiam-no e esporos dourados sobem como polen durante a animacao toda.
  function celebrate(x, y, seconds = 1.4, feetY = y + 24, { types = ['rhizobium'] } = {}) {
    const span = Math.max(.9, seconds);
    particles.puff(x, feetY, 5, { size: 8, rise: 34 });
    const center = { x, y };
    const orbit = p => {
      const a = p.phase + p.age * 1.6;
      return { x: center.x + Math.cos(a) * 54, y: center.y + Math.sin(a) * 34 };
    };
    const list = types.length ? types : ['rhizobium'];
    for (let i = 0; i < 4; i++) {
      const type = list[i % list.length];
      schedule(i * .15, () => particles.swarm({ x: x + (i % 2 ? 80 : -80), y: y + 30 }, orbit, 1, '#86efad', {
        radius: 14, speed: [90, 130], life: span + 1.4, sprite: spriteDrawer(type, type === 'bacillus' ? 22 : 30),
      }));
    }
    for (let t = .05; t < span; t += .12) {
      schedule(t, () => particles.spores(x, feetY - 4, 7, Math.round(t / .12) % 2 ? '#ffe08a' : '#d9ef88', {
        speed: 36, life: 2.8, drift: -80, stick: false, spread: 46, radius: [1.1, 2.1],
      }));
    }
  }

  // Pulso da raiz final: um PULSO DE ENERGIA sobe pela raiz inteira e, por
  // onde passa, a raiz se energiza — arcos voltaicos saltam da superficie para
  // o solo em volta — e FOGOS nascem da raiz: por onde a frente passa, fogos
  // grandes estouram em pontos escolhidos DENTRO DO ENQUADRAMENTO (`view`),
  // fogos pequenos pontuam o resto do caminho, e no colo o fechamento. Cada
  // fogo grande e uma cadeia: sementes saem do estouro e detonam o seguinte,
  // menor, com outra paleta e outra forma (physics-particles.fireworks).
  // `path` = { main: [{x,y}...] da ponta ao colo, branches: [[{x,y}...], ...]
  // cada um da insercao para fora }. `view` = {x, y, w, h} em mundo: onde a
  // camera esta durante a comemoracao (os primeiros ~2 s ficam parados no
  // enquadramento do jogo; e ali que a festa tem de acontecer).
  // Paletas, uma por pulso: cor do fluxo e dos arcos, e o tema dos fogos
  // (3 cores + acento); as geracoes seguintes trocam de tema.
  const T = particles.FIREWORK_THEMES || {};
  // Uma familia so (dourado, verde-lima, branco-quente), variando a proporcao
  // por pulso: mais verde → mais dourado → mais branco no fechamento
  const WAVE_PALETTES = [
    { flow: '#d9ff8a', flow2: '#ffe08a', arc: '#e8ffb0', fire: [T.lime, T.gold] },
    { flow: '#ffe08a', flow2: '#d9ff8a', arc: '#fff1c8', fire: [T.gold, T.warm] },
    { flow: '#f4ffe0', flow2: '#ffe08a', arc: '#fffbe8', fire: [T.warm, T.gold, T.lime] },
  ];
  const ALL_THEMES = Object.values(T);

  // `seconds` e a duracao de UM pulso; `pulses` subidas encadeadas, cada uma
  // com outra paleta — a comemoracao dura ~pulses × seconds.
  // `stem`: funcao que devolve o caminho do caule (colo → ponta ja crescida)
  // no instante da chamada, ou []. O 1º pulso para no colo (o caule ainda nao
  // nasceu); os seguintes continuam pelo caule ate onde ele cresceu, e o
  // fechamento do ultimo estoura na copa, no ceu — a energia da rizosfera
  // subindo da raiz a parte aerea.
  function rootWave(path, seconds = .9, { pulses = 3, view = null, stem = null } = {}) {
    const main = Array.isArray(path) ? path : path?.main;
    if (!main?.length) return;
    const branches = Array.isArray(path) ? [] : (path.branches || []);
    const dense = densify(main, 10);
    const total = dense.length;
    let len = 0;
    for (let i = 1; i < dense.length; i++) len += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
    const travel = Math.max(.8, seconds * .88);
    const top = main[main.length - 1];
    const pick = arr => arr[(Math.random() * arr.length) | 0];
    const theme = pal => pick(pal.fire.filter(Boolean)) || ALL_THEMES[0];

    // indices do caminho dentro do enquadramento (com margem), para os fogos
    // grandes; sem view (ou nada visivel), o caminho inteiro
    const inView = [];
    if (view) {
      const m = 40;
      dense.forEach((pt, i) => { if (pt.x > view.x + m && pt.x < view.x + view.w - m && pt.y > view.y + m && pt.y < view.y + view.h - m) inView.push(i); });
    }
    const candidates = inView.length >= 6 ? inView : dense.map((_, i) => i);
    // n pontos espalhados pelo trecho candidato, deslocados por pulso para
    // nao repetir o lugar
    const spreadPoints = (n, k) => {
      const out = [];
      for (let j = 0; j < n; j++) {
        const u = (j + .5 + k * .33) / n % 1;
        out.push(candidates[Math.min(candidates.length - 1, Math.floor(u * (candidates.length - 1)))]);
      }
      return out;
    };

    const pulse = (k, pal) => {
      const v = len / travel;
      const WHITE = '#f4ffe0';
      const last = k === pulses - 1;
      particles.flow(dense, 40, pal.flow, { speed: [v * .94, v * 1.06], radius: [1.6, 2.8], amp: 6, life: travel + .6 });
      particles.flow(dense, 14, pal.flow2, { speed: [v * .88, v], radius: [1.3, 2.2], amp: 8, life: travel + .6 });
      const bigAt = new Set(spreadPoints(k === 0 ? 3 : 2, k));
      const shapes = ['bloom', 'chrys', 'willow', 'spiral', 'halo', 'fan'];
      let shapeIdx = (Math.random() * shapes.length) | 0;
      for (let i = 0; i < total; i += 2) {
        const u = i / Math.max(1, total - 1);
        const pt = dense[i];
        const side = ((i / 2) + k) % 2 ? 1 : -1;
        const big = bigAt.has(i) || bigAt.has(i + 1);
        schedule(u * travel, () => {
          particles.flow(dense, 2, pal.flow, { u0: u, speed: [v * .9, v * 1.1], radius: [1.2, 2], amp: 7, life: travel + .6 });
          const from = { x: pt.x + side * 10, y: pt.y };
          const ang = side > 0 ? rand(-.9, .5) : Math.PI - rand(-.9, .5);
          const d = rand(28, 62) * (1 + k * .15);
          particles.arcs(from, { x: from.x + Math.cos(ang) * d, y: from.y + Math.sin(ang) * d }, 1, i % 6 ? pal.arc : WHITE, { life: .16, width: 1.3, jitter: 7 });
          if (i % 4 === 0) {
            const d2 = rand(22, 48), ang2 = ang + rand(-.9, .9);
            particles.arcs(from, { x: from.x + Math.cos(ang2) * d2, y: from.y + Math.sin(ang2) * d2 }, 1, pick(theme(pal)), { life: .12, width: 1, jitter: 5 });
          }
          if (big) {
            // fogo grande nascendo da raiz: estouro na superficie, cadeia de 2
            // (uma semente). Sem fogos pequenos pelo caminho: limpeza.
            const shape = shapes[shapeIdx++ % shapes.length];
            particles.fireworks(pt.x + side * 12, pt.y - 6, theme(pal), { scale: 1, shape, generations: 2, seeds: 1, palettes: ALL_THEMES });
          }
          if (i % 4 === 2) particles.spores(pt.x, pt.y, 2, pick(theme(pal)), { speed: 30, life: 2, drift: -60, stick: false, spread: 10, radius: [.9, 1.6] });
        });
      }
      for (const branch of branches) {
        if (!branch?.length) continue;
        const at = nearestT(main, branch[0]);
        const inward = densify(branch.slice().reverse(), 8);
        let blen = 0;
        for (let i = 1; i < inward.length; i++) blen += Math.hypot(inward[i].x - inward[i - 1].x, inward[i].y - inward[i - 1].y);
        const dur = .35;
        const tipPt = inward[0], midPt = inward[Math.floor(inward.length / 2)];
        schedule(Math.max(0, at * travel - dur), () => {
          particles.flow(inward, 10, pal.flow2, { speed: [blen / dur * .9, blen / dur * 1.1], radius: [1.1, 2], amp: 4, life: dur + .5 });
          particles.arcs(tipPt, { x: tipPt.x + rand(-30, 30), y: tipPt.y + rand(-30, 30) }, 1, pal.arc, { life: .14, width: 1, jitter: 5 });
          particles.sparks(midPt.x, midPt.y, 6, pick(theme(pal)), { speed: [70, 160] });
        });
      }
      // no colo: coroa de arcos; depois, se o caule ja nasceu, o pulso
      // continua por ele (mesma velocidade) e o fogo de fechamento nasce na
      // ponta que ja cresceu — na copa, no ultimo pulso
      schedule(travel, () => {
        for (let j = 0; j < 5; j++) {
          const ang = -Math.PI / 2 + (j - 2) * .5;
          particles.arcs({ x: top.x, y: top.y }, { x: top.x + Math.cos(ang) * rand(30, 50), y: top.y + Math.sin(ang) * rand(30, 50) }, 1, WHITE, { life: .2, width: 1.4, jitter: 8 });
        }
        particles.spores(top.x, top.y, 10, pal.flow, { speed: 60, life: 2.6, drift: -70, stick: false, spread: 14, radius: [1, 1.9] });
        const stemPts = typeof stem === 'function' ? stem() : null;
        const climb = Array.isArray(stemPts) && stemPts.length >= 2 ? densify(stemPts, 8) : null;
        if (!climb) {
          particles.fireworks(top.x, top.y - 8, theme(pal), { scale: last ? 1.15 : .8, shape: last ? 'chrys' : null, generations: last ? 3 : 2, seeds: last ? 3 : 1, palettes: ALL_THEMES });
          return;
        }
        let slen = 0;
        for (let i = 1; i < climb.length; i++) slen += Math.hypot(climb[i].x - climb[i - 1].x, climb[i].y - climb[i - 1].y);
        const sTravel = Math.max(.25, slen / v);
        particles.flow(climb, 26, pal.flow, { speed: [v * .94, v * 1.06], radius: [1.4, 2.4], amp: 4, life: sTravel + .6 });
        particles.flow(climb, 10, pal.flow2, { speed: [v * .88, v], radius: [1.2, 2], amp: 5, life: sTravel + .6 });
        const n = climb.length;
        for (let i = 0; i < n; i += 2) {
          const u = i / Math.max(1, n - 1), pt = climb[i], side = (i / 2) % 2 ? 1 : -1;
          schedule(u * sTravel, () => {
            // arcos mais finos e curtos pelo caule
            const ang = side > 0 ? rand(-.9, .5) : Math.PI - rand(-.9, .5), d = rand(18, 40);
            particles.arcs({ x: pt.x + side * 5, y: pt.y }, { x: pt.x + side * 5 + Math.cos(ang) * d, y: pt.y + Math.sin(ang) * d }, 1, i % 6 ? pal.arc : WHITE, { life: .14, width: 1, jitter: 5 });
            if (i % 4 === 2) particles.spores(pt.x, pt.y, 1, pick(theme(pal)), { speed: 25, life: 1.8, drift: -50, stick: false, spread: 8, radius: [.8, 1.4] });
          });
        }
        // um fogo medio a meio caule e o fechamento na ponta
        const midPt = climb[Math.floor(n * .5)], tipPt = climb[n - 1];
        schedule(sTravel * .5, () => particles.fireworks(midPt.x, midPt.y, theme(pal), { scale: .7, generations: 2, seeds: 1, palettes: ALL_THEMES }));
        schedule(sTravel, () => {
          particles.fireworks(tipPt.x, tipPt.y - 10, theme(pal), { scale: last ? 1.2 : .85, shape: last ? 'chrys' : null, generations: last ? 3 : 2, seeds: last ? 3 : 1, palettes: ALL_THEMES });
          if (last) {
            schedule(.35, () => particles.fireworks(tipPt.x - 70, tipPt.y - 30, theme(pal), { scale: .75, shape: 'willow', generations: 2, seeds: 1, palettes: ALL_THEMES }));
            schedule(.6, () => particles.fireworks(tipPt.x + 76, tipPt.y - 24, theme(pal), { scale: .75, shape: 'spiral', generations: 2, seeds: 1, palettes: ALL_THEMES }));
            schedule(.9, () => particles.fireworks(tipPt.x, tipPt.y - 90, theme(pal), { scale: .9, shape: 'halo', generations: 2, seeds: 1, palettes: ALL_THEMES }));
          }
        });
      });
    };

    for (let k = 0; k < pulses; k++) {
      const pal = WAVE_PALETTES[k % WAVE_PALETTES.length];
      // o pulso seguinte parte quando o anterior chega ao colo
      schedule(k * (travel + .15), () => pulse(k, pal));
    }
  }

  const rand = (a, b) => a + Math.random() * (b - a);

  // pontos a cada `step` px ao longo de uma polilinha
  function densify(points, step) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      const k = Math.max(1, Math.round(d / step));
      for (let j = 0; j < k; j++) out.push({ x: a.x + (b.x - a.x) * j / k, y: a.y + (b.y - a.y) * j / k });
    }
    out.push(points[points.length - 1]);
    return out;
  }
  // posicao (0..1) ao longo de `main` do ponto mais proximo de `pt`
  function nearestT(main, pt) {
    let best = 0, bd = Infinity;
    main.forEach((m, i) => { const d = Math.hypot(m.x - pt.x, m.y - pt.y); if (d < bd) { bd = d; best = i; } });
    return best / Math.max(1, main.length - 1);
  }

  function update(dt, state) {
    const queue = state?.vfxEvents;
    if (queue && queue.length) {
      for (const ev of queue) handle(ev, state);
      queue.length = 0;
    }
    for (let i = pending.length - 1; i >= 0; i--) {
      pending[i].at -= dt;
      if (pending[i].at <= 0) { const { fn } = pending[i]; pending.splice(i, 1); fn(); }
    }
    particles.setLevel(state?.level);
    particles.update(dt);
  }

  function clear() { pending.length = 0; particles.clear(); }

  return { update, clear, handle, particles, celebrate, rootWave };
}

export const physicsVfx = createPhysicsVfxDirector();
