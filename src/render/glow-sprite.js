// HALOS SEM shadowBlur
// ====================
//
// `shadowBlur` em Canvas 2D é um desfoque gaussiano por chamada de desenho.
// Em coisas que se repetem todo quadro (partículas do fundo, exsudatos,
// sideróforos, itens de poder) é o custo mais caro do quadro no celular — e o
// resultado, para um halo redondo, é indistinguível de um gradiente radial
// pré-renderizado uma vez e copiado com drawImage.
//
// Aqui vive esse sprite. Uma cor + um raio → um canvas pequeno guardado; a
// cópia custa uma operação de imagem. Os pontos de parada aproximam o perfil
// de um disco borrado (forte no centro, cauda suave até o raio).
//
// Onde o brilho é de um TRAÇO fino (hifa, trajeto), use dois traços — largo e
// fraco por baixo, fino por cima — em vez deste sprite.

const cache = new Map();

const DEFAULT_STOPS = Object.freeze([[0, 1], [.28, .62], [.6, .22], [1, 0]]);

function parseColor(color) {
  if (typeof color !== 'string') return [255, 255, 255];
  const hex = color.trim();
  if (hex[0] === '#') {
    const h = hex.length === 4
      ? hex.slice(1).split('').map(ch => ch + ch).join('')
      : hex.slice(1, 7);
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const m = hex.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return [255, 255, 255];
}

/**
 * Canvas (raio*2+2)² com o halo da cor, ou null sem DOM.
 *
 * `stops`: [[t, alpha], …] do centro (0) à borda (1). `core`: raio de um disco
 * sólido no centro (para partícula "ponto + brilho" numa só cópia).
 */
export function glowSprite(color, radius, { stops = DEFAULT_STOPS, core = 0, coreColor = color } = {}) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  const r = Math.max(1, Math.ceil(radius));
  const key = `${color}|${r}|${core}|${coreColor}|${stops.map(s => s.join(':')).join(',')}`;
  let sprite = cache.get(key);
  if (sprite) return sprite;
  const size = r * 2 + 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const [cr, cg, cb] = parseColor(color);
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, r);
  for (const [t, a] of stops) grad.addColorStop(t, `rgba(${cr},${cg},${cb},${a})`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  if (core > 0) {
    g.fillStyle = coreColor;
    g.beginPath();
    g.arc(size / 2, size / 2, core, 0, Math.PI * 2);
    g.fill();
  }
  sprite = { canvas, size, radius: r };
  cache.set(key, sprite);
  return sprite;
}

/**
 * Copia o halo centrado em (x, y). `alpha` multiplica o globalAlpha atual.
 * Devolve false sem DOM (quem chama pode cair no shadowBlur antigo).
 */
export function drawGlow(ctx, x, y, radius, color, alpha = 1, options) {
  const sprite = glowSprite(color, radius, options);
  if (!sprite) return false;
  const half = sprite.size / 2;
  const prev = ctx.globalAlpha;
  if (alpha !== 1) ctx.globalAlpha = prev * alpha;
  ctx.drawImage(sprite.canvas, x - half, y - half, sprite.size, sprite.size);
  if (alpha !== 1) ctx.globalAlpha = prev;
  return true;
}
