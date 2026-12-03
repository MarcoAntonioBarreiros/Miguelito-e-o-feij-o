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

  return { update, clear, handle, particles };
}

export const physicsVfx = createPhysicsVfxDirector();
