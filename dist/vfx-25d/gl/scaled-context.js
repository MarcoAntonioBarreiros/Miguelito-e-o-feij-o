// Contexto 2D "em escala": o jogo desenha em pixels logicos (W x H do canvas
// do jogo) e o canvas por tras tem outro tamanho (W*s x H*s). O jogo nao sabe
// disso — chama setTransform/resetTransform como sempre, e o proxy compoe a
// escala-base por fora. getTransform devolve a matriz logica, entao quem le a
// matriz para capturar sprites (ctx-bridge) ou relevar texto para o canvas
// real continua recebendo pixels do jogo.
//
// Serve para testar o custo das camadas 2D do 2,5D: com s = .5 cada camada
// tem 1/4 dos pixels para rasterizar e enviar a GPU, e o jogo nao muda.

export function createScaledContext(real, scale, logical = { width: real.canvas.width, height: real.canvas.height }) {
  if (!(scale > 0) || scale === 1) return real;
  const s = scale;
  const inv = 1 / s;
  const bound = new Map();
  const canvasProxy = new Proxy(real.canvas, {
    get(target, prop) {
      if (prop === 'width') return logical.width;
      if (prop === 'height') return logical.height;
      if (prop === 'getContext') return () => proxy;
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  function setTransform(a, b, c, d, e, f) {
    if (a !== undefined && typeof a === 'object') {
      const m = a;
      return real.setTransform(m.a * s, m.b * s, m.c * s, m.d * s, m.e * s, m.f * s);
    }
    if (a === undefined) return real.setTransform(s, 0, 0, s, 0, 0);
    return real.setTransform(a * s, b * s, c * s, d * s, e * s, f * s);
  }
  function resetTransform() { real.setTransform(s, 0, 0, s, 0, 0); }
  function getTransform() {
    const m = real.getTransform();
    // m = S * L  =>  L = S^-1 * m (S escala uniforme: divide tudo por s)
    return new DOMMatrix([m.a * inv, m.b * inv, m.c * inv, m.d * inv, m.e * inv, m.f * inv]);
  }
  const overrides = { setTransform, resetTransform, getTransform };
  const proxy = new Proxy(real, {
    get(target, prop) {
      if (prop in overrides) return overrides[prop];
      if (prop === 'canvas') return canvasProxy;
      if (prop === '__real') return target;
      if (prop === '__scale') return s;
      const value = target[prop];
      if (typeof value !== 'function') return value;
      // ganchos pendurados no contexto (__gl*) nao sao metodos dele: vao como
      // estao, para que `fn.call(ctx)` receba o proxy e leia a matriz logica
      if (Object.prototype.hasOwnProperty.call(target, prop)) return value;
      let fn = bound.get(prop);
      if (!fn) { fn = value.bind(target); bound.set(prop, fn); }
      return fn;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
    has(target, prop) { return prop in target; },
  });
  resetTransform();
  return proxy;
}
