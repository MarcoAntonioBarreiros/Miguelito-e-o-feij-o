// Traduz os eventos da simulacao (state.vfxEvents, anotados por
// entities.event) em particulas com fisica. E o unico lugar que decide "o que
// acontece visualmente" em cada evento; a simulacao so diz o que ocorreu.
import { physicsParticles } from './physics-particles.js';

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
      // cristal quebrando: lascas facetadas com peso, po lilas, e o fosfato
      // liberado como pontinhos dourados que flutuam e se dispersam
      particles.shards(x, y, 12 + Math.round((data?.amount01 ?? .5) * 8), ['#e9a8ff', '#c98cf0', '#f5e2ff'], { speed: 280 });
      particles.puff(x, y, 4, { color: 'rgba(214,180,245,', size: 6, rise: 22 });
      particles.spores(x, y, 10, '#ffd98a', { speed: 55, life: 2, drift: -36, stick: false, spread: 6 });
      return;
    }
  }

  // Inoculacao: o exsudato pinga na raiz e o inoculo chega e assenta. Cada
  // grupo chega do seu jeito: bacterias saem de quem as carrega (o Miguelito),
  // nadam ate o ponto e param; fungos chegam como esporos que derivam e grudam
  // na superficie.
  function inoculation(x, y, { type, color, pale } = {}, player = null) {
    const point = { x, y };
    const target = () => point;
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
    const fast = type === 'azospirillum' || type === 'pseudomonas';
    particles.swarm(from, target, fast ? 14 : 11, color, {
      settle: true, radius: 16, speed: fast ? [150, 230] : [90, 150], len: fast ? [2.4, 3.6] : [2.8, 4.4], floorY: y,
    });
    if (type === 'bacillus') {
      // endosporos junto com as celulas vegetativas
      schedule(.25, () => particles.spores(x, y - 6, 10, pale || color, { speed: 50, life: 3, drift: 40, spread: 14 }));
    }
  }

  // Comemoracao do fim da fase, em volta do Miguelito: a rizosfera responde.
  // Torroes saltam do suporte (a raiz pulsa), celulas beneficas rodeiam o
  // Miguelito, e esporos dourados sobem como polen durante a animacao.
  function celebrate(x, y, seconds = 1.4, feetY = y + 24) {
    const span = Math.max(.9, seconds);
    const palette = ['#86efad', '#7fd2ff', '#ffd36f'];
    particles.puff(x, feetY, 5, { size: 7, rise: 30 });
    particles.crumbs(x - 14, feetY, 4, { power: .6, dir: -.7, spread: .6 });
    particles.crumbs(x + 14, feetY, 4, { power: .6, dir: .7, spread: .6 });
    schedule(.45, () => {
      particles.crumbs(x - 10, feetY, 3, { power: .45, dir: -.5, spread: .6 });
      particles.crumbs(x + 10, feetY, 3, { power: .45, dir: .5, spread: .6 });
    });
    // orbita: cada celula tem a sua fase; o alvo gira em volta do Miguelito
    const center = { x, y };
    const orbit = p => {
      const a = p.phase + p.age * 2.6;
      return { x: center.x + Math.cos(a) * 44, y: center.y + Math.sin(a) * 30 };
    };
    palette.forEach((color, i) => schedule(i * .12, () => (
      particles.swarm({ x: x + (i - 1) * 60, y: y + 20 }, orbit, 5, color, { radius: 20, speed: [140, 200], life: span + 1.2 })
    )));
    for (let t = .1; t < span; t += .2) {
      schedule(t, () => particles.spores(x, feetY - 4, 4, t % .4 < .2 ? '#ffe08a' : '#d9ef88', {
        speed: 30, life: 2.6, drift: -70, stick: false, spread: 40, radius: [1, 1.8],
      }));
    }
  }

  // Pulso da raiz final: a onda sobe da ponta ate o colo. No caminho a raiz
  // exsuda (gotas que pingam), solta esporos que flutuam e sacode o solo; no
  // colo, uma nuvem de esporos sobe.
  function rootWave(points, seconds = .9) {
    if (!points?.length) return;
    const n = points.length;
    points.forEach((pt, i) => {
      schedule(i / Math.max(1, n - 1) * seconds * .85, () => {
        particles.drip(pt.x, pt.y, 2, '#cfff88', { toss: 60, spread: 6 });
        particles.spores(pt.x, pt.y, 2, '#d9ef88', { speed: 30, life: 2.2, drift: -50, stick: false, spread: 8 });
        if (i % 3 === 0) particles.crumbs(pt.x, pt.y + 4, 2, { power: .35, spread: 1 });
      });
    });
    const top = points[n - 1];
    schedule(seconds * .9, () => {
      particles.puff(top.x, top.y, 4, { color: 'rgba(220,255,190,', size: 8, rise: 30 });
      particles.spores(top.x, top.y, 18, '#d9ef88', { speed: 60, life: 3, drift: -60, stick: false, spread: 18, radius: [1, 1.9] });
      particles.drip(top.x, top.y - 4, 6, '#cfff88', { toss: 120, spread: 14 });
    });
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
