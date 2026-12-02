// Desenho Canvas 2D das redes hifais (micorriza, Trichoderma, oportunista) e das
// arbusculas. A simulacao das hifas fica em src/procgen/hyphal-growth.js.
import { clamp, TAU } from '../procgen/hyphal-growth.js';

export function renderHyphalNetwork(ctx, network, state, style = {}) {
  const profile = network.profile;
  const color = style.color || profile.color;
  const core = style.core || profile.core;
  const tipColor = style.tip || profile.tip;
  const fade = network.fading > 0 ? clamp(1 - network.fading, 0, 1) : 1;
  ctx.save();
  ctx.translate(-state.cameraX, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const tip of network.tips) {
    // Optional presentation hooks do not modify the mechanical point array.
    // Existing callers retain exactly the same default rendering.
    const points = style.pointProvider ? style.pointProvider(tip, network) : tip.points;
    if (!points || points.length < 2) continue;
    const alpha = (tip.active ? .9 : .5) * fade;
    ctx.beginPath();
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.shadowBlur = style.shadowBlur ?? 12;
    ctx.shadowColor = color;
    ctx.strokeStyle = colorWithAlpha(color, alpha * .28);
    ctx.lineWidth = Math.max(1.3, (style.haloWidth || profile.haloWidth) - tip.depth * .75);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = colorWithAlpha(core, alpha);
    ctx.lineWidth = Math.max(.7, (style.coreWidth || profile.coreWidth) - tip.depth * .22);
    ctx.stroke();
    if (tip.active && (!style.showTip || style.showTip(tip, network))) {
      ctx.shadowBlur = style.tipBlur ?? 16;
      ctx.shadowColor = color;
      ctx.fillStyle = tipColor;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, style.tipRadius ?? (2.7 + Math.sin(state.time * 5 + tip.seed) * .65), 0, TAU);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  for (const enzyme of style.showEnzymes === false ? [] : network.enzymes) {
    ctx.globalAlpha = clamp(enzyme.life, 0, 1) * fade;
    const gradient = ctx.createRadialGradient(enzyme.x, enzyme.y, 0, enzyme.x, enzyme.y, enzyme.r);
    gradient.addColorStop(0, 'rgba(186,246,111,.36)');
    gradient.addColorStop(1, 'rgba(186,246,111,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath(); ctx.arc(enzyme.x, enzyme.y, enzyme.r, 0, TAU); ctx.fill();
  }
  for (const fragment of style.showFragments === false ? [] : network.fragments) {
    ctx.globalAlpha = clamp(fragment.life, 0, 1) * fade;
    ctx.fillStyle = fragment.color || '#ff8297';
    ctx.beginPath(); ctx.arc(fragment.x, fragment.y, fragment.r || 2.2, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

export function drawArbuscule(ctx, contact, time, color = '#d6afff') {
  const life = clamp(contact.life ?? 1, 0, 1);
  ctx.save();
  ctx.translate(contact.x, contact.y);
  ctx.globalAlpha = .3 + life * .7;
  ctx.strokeStyle = color;
  ctx.shadowBlur = 10;
  ctx.shadowColor = color;
  ctx.lineWidth = 1.25;
  const branches = 7;
  for (let i = 0; i < branches; i++) {
    const a = -Math.PI * .92 + i / (branches - 1) * Math.PI * .84;
    const length = 12 + (i % 3) * 4 + Math.sin(time * 2 + contact.seed + i) * 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(Math.cos(a) * length * .35, Math.sin(a) * length * .4, Math.cos(a + .18) * length * .72, Math.sin(a + .18) * length * .78, Math.cos(a) * length, Math.sin(a) * length);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * length * .58, Math.sin(a) * length * .58);
    ctx.lineTo(Math.cos(a + .32) * length * .88, Math.sin(a + .32) * length * .86);
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 1;
  ctx.restore();
}

function colorWithAlpha(color, alpha) {
  if (color.startsWith('rgba(')) return color;
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    const value = hex.length === 3 ? hex.split('').map(character => character + character).join('') : hex;
    const red = parseInt(value.slice(0, 2), 16);
    const green = parseInt(value.slice(2, 4), 16);
    const blue = parseInt(value.slice(4, 6), 16);
    return `rgba(${red},${green},${blue},${alpha})`;
  }
  return color;
}
