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
      const player = state?.player;
      if (!player) return;
      const target = () => ({ x: player.x + player.w / 2, y: player.y + player.h / 2 });
      particles.swarm({ x, y }, target, 7, data.color);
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

  // Pulso da raiz final: ENERGIA FLUINDO pela raiz inteira. Pontos de luz
  // correm da ponta ao colo pelo eixo; por onde a frente passa, a raiz acende
  // (mais luz entra na corrente) e solta esporos que flutuam; os ramos
  // descarregam para dentro do eixo quando a frente chega a insercao; no colo
  // a corrente irrompe para cima, numa nuvem de esporos dourados. `path` =
  // { main: [{x,y}...] da ponta ao colo, branches: [[{x,y}...], ...] cada um
  // da insercao para fora }.
  function rootWave(path, seconds = .9) {
    const main = Array.isArray(path) ? path : path?.main;
    if (!main?.length) return;
    const branches = Array.isArray(path) ? [] : (path.branches || []);
    const dense = densify(main, 10);
    const total = dense.length;
    let len = 0;
    for (let i = 1; i < dense.length; i++) len += Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
    const travel = Math.max(.6, seconds * .88);
    const v = len / travel;
    const top = main[main.length - 1];
    // ao chegar ao colo, cada ponto de luz vira um esporo que sobe
    const erupt = p => particles.spores(p.x, p.y, 1, p.color, { speed: 70, life: 2.6, drift: -140, stick: false, spread: 4, radius: [1.1, 2] });
    // a frente: sai da ponta
    particles.flow(dense, 36, '#d9ff8a', { speed: [v * .92, v * 1.08], radius: [1.6, 2.8], amp: 7, life: travel + 1, onEnd: erupt });
    particles.flow(dense, 16, '#ffe08a', { speed: [v * .85, v], radius: [1.3, 2.2], amp: 9, life: travel + 1, onEnd: erupt });
    // a raiz acende por onde a frente passa: mais luz entra na corrente e
    // esporos sobem da superficie
    for (let i = 0; i < total; i += 2) {
      const u = i / Math.max(1, total - 1);
      schedule(u * travel, () => {
        particles.flow(dense, 3, i % 4 ? '#d9ff8a' : '#ffe08a', { u0: u, speed: [v * .9, v * 1.1], radius: [1.2, 2.2], amp: 8, life: travel + 1, onEnd: erupt });
        const pt = dense[i];
        particles.spores(pt.x, pt.y, 2, '#d9ef88', { speed: 30, life: 2.2, drift: -70, stick: false, spread: 10, radius: [.9, 1.7] });
      });
    }
    // ramos: descarregam para dentro do eixo pouco antes de a frente passar
    for (const branch of branches) {
      if (!branch?.length) continue;
      const at = nearestT(main, branch[0]);
      const inward = densify(branch.slice().reverse(), 8);
      let blen = 0;
      for (let i = 1; i < inward.length; i++) blen += Math.hypot(inward[i].x - inward[i - 1].x, inward[i].y - inward[i - 1].y);
      const dur = .35;
      schedule(Math.max(0, at * travel - dur), () => {
        particles.flow(inward, 10, '#d9ff8a', { speed: [blen / dur * .9, blen / dur * 1.1], radius: [1.1, 2], amp: 4, life: dur + .5 });
      });
    }
    // colo: irrupcao
    schedule(travel, () => {
      particles.puff(top.x, top.y, 6, { color: 'rgba(220,255,190,', size: 10, rise: 40 });
      particles.spores(top.x, top.y, 40, '#d9ef88', { speed: 110, life: 3.2, drift: -120, stick: false, spread: 14, radius: [1.1, 2.2] });
      particles.spores(top.x, top.y, 24, '#ffe08a', { speed: 90, life: 3, drift: -110, stick: false, spread: 12, radius: [1.1, 2.2] });
    });
  }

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
