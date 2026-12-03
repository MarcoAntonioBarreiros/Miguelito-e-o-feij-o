// Halo de inibicao organico (zona de acao de um metabolito).
//
// Troca o circulo tracejado por tres camadas lidas como difusao numa placa:
//
//   1. clareira: campo translucido, mais forte junto a colonia e sumindo na
//      borda, com contorno perturbado por ruido que respira devagar;
//   2. emissao em pulsos: a cada ~1.2 s a colonia solta uma frente de
//      moleculas que corre rapido perto da fonte e desacelera ao se afastar
//      (easing de difusao) e SO se apaga ao chegar na borda do halo — a borda
//      nao e desenhada, ela aparece onde as frentes morrem; varias frentes
//      vivas ao mesmo tempo dao as ondas concentricas;
//   3. nada de linha fechada.
//
// Estado por zona (as frentes vivas) fica aqui, chaveado por `id`; os sistemas
// so chamam draw() por quadro com a geometria atual. Zonas que param de ser
// desenhadas sao recolhidas depois de 2 s.
const TAU = Math.PI * 2;

const DEFAULTS = Object.freeze({
  pulseEvery: 1.2,      // s entre frentes
  travel: 2.6,          // s que uma frente leva da colonia ate a borda
  perPulse: 30,         // moleculas por frente
  shape: 'dot',         // 'dot' | 'dash' (traco curto, ex.: lipopeptideo)
  wobble: 1,            // desvio tangencial do caminho
  fill: .16,            // alfa da clareira no centro
  edgeFade: .22,        // fracao final do raio onde a molecula se apaga
  ring: .16,            // alfa do fio que liga as moleculas de uma frente (a onda)
});

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// raio da borda numa direcao: perturbacao suave (3 harmonicos) que respira
function edgeRadius(radius, angle, time, seed) {
  const k = 1
    + .045 * Math.sin(angle * 3 + time * .35 + seed)
    + .03 * Math.sin(angle * 5 - time * .22 + seed * 2.1)
    + .02 * Math.sin(angle * 8 + time * .5 + seed * 3.7);
  return radius * k;
}

export function createInhibitionHalo() {
  const zones = new Map();

  function zoneState(id, time) {
    let z = zones.get(id);
    if (!z) {
      z = { fronts: [], last: time, nextPulse: time + hash(id.length) * .8, seen: time };
      zones.set(id, z);
    }
    return z;
  }

  function draw(ctx, opts) {
    const o = { ...DEFAULTS, ...opts };
    const { id, x, y, radius, time, color } = o;
    if (!(radius > 8)) return;
    const z = zoneState(id, time);
    const dt = Math.max(0, Math.min(.1, time - z.last));
    z.last = time; z.seen = time;
    const seed = hash(id.length * 7 + 1) * 10;
    const strength = o.strength ?? 1;

    // --- pulsos: nascem na colonia, cada molecula com angulo e fase proprios
    while (time >= z.nextPulse) {
      z.nextPulse += o.pulseEvery;
      const front = { t0: time, mols: [] };
      for (let i = 0; i < o.perPulse; i++) {
        const a = (i + hash(i + time)) / o.perPulse * TAU;
        front.mols.push({ a, jitter: hash(i * 3.3 + time) * TAU, speed: .96 + hash(i * 5.1 + time) * .08 });
      }
      z.fronts.push(front);
    }
    for (let i = z.fronts.length - 1; i >= 0; i--) {
      if (time - z.fronts[i].t0 > o.travel * 1.2) z.fronts.splice(i, 1);
    }

    ctx.save();
    ctx.translate(x, y);

    // --- 1. clareira com contorno organico
    const steps = 40;
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = i / steps * TAU;
      const r = edgeRadius(radius, a, time, seed);
      const px = Math.cos(a) * r, py = Math.sin(a) * r * .92;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(0, 0, radius * .08, 0, 0, radius);
    g.addColorStop(0, rgba(color, o.fill * (.6 + .4 * strength)));
    g.addColorStop(.6, rgba(color, o.fill * .4 * (.6 + .4 * strength)));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.fill();

    // --- 2. frentes de moleculas (cada frente = uma onda)
    for (const front of z.fronts) {
      const age = time - front.t0;
      const u = Math.min(1, age / o.travel);
      // quase linear, desacelerando um pouco perto da borda: frentes bem espacadas
      const prog = Math.pow(u, .8);
      const grow = Math.min(1, age / .25);
      const pts = [];
      let frontAlpha = 0;
      for (const m of front.mols) {
        const p = Math.min(1, prog * m.speed);
        const edge = edgeRadius(radius, m.a, time, seed);
        // apagamento so na faixa final do raio
        const alpha = p < 1 - o.edgeFade ? 1 : Math.max(0, (1 - p) / o.edgeFade);
        const r = p * edge;
        const wob = Math.sin(age * 2.1 + m.jitter) * o.wobble * (3 + r * .04);
        const a = m.a + wob / Math.max(12, r);
        pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * .92, a, alpha });
        frontAlpha = Math.max(frontAlpha, alpha);
      }
      // fio da onda: liga as moleculas da frente (contorno organico, nao circulo)
      if (o.ring > 0 && frontAlpha > 0 && prog > .06) {
        ctx.globalAlpha = o.ring * frontAlpha * grow * (.6 + .4 * strength);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        pts.forEach((q, i) => i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y));
        ctx.closePath();
        ctx.stroke();
      }
      for (const q of pts) {
        const { alpha, a } = q;
        if (alpha <= 0) continue;
        const px = q.x, py = q.y;
        ctx.globalAlpha = alpha * (.55 + .45 * strength) * grow;
        if (o.shape === 'dash') {
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(px - Math.cos(a) * 2.6, py - Math.sin(a) * 2.4);
          ctx.lineTo(px + Math.cos(a) * 2.6, py + Math.sin(a) * 2.4);
          ctx.stroke();
        } else {
          const big = (q.a * 7.3) % 1 > .6;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(px, py, big ? 1.6 : 1.1, 0, TAU);
          ctx.fill();
          ctx.globalAlpha *= .28;
          ctx.beginPath();
          ctx.arc(px, py, big ? 3.6 : 2.6, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // recolhe zonas que nao sao mais desenhadas
    if (zones.size > 64) {
      for (const [k, v] of zones) if (time - v.seen > 2) zones.delete(k);
    }
  }

  return { draw, zones };
}

function rgba(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export const inhibitionHalo = createInhibitionHalo();
