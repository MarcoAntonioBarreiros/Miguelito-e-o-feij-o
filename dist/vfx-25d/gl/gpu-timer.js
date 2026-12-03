// Tempo de GPU por quadro, via EXT_disjoint_timer_query_webgl2 (Chrome em
// desktop expoe; Firefox e a maioria dos celulares nao). O resultado chega
// com alguns quadros de atraso, entao `ms` e uma media movel do que ja voltou.
// Sem a extensao, `available` fica false e `ms` null — o painel diz isso.
export function createGpuTimer(gl) {
  const ext = gl && typeof gl.getExtension === 'function' ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  const pending = [];
  let active = null;
  let ema = null;
  const api = {
    get available() { return Boolean(ext); },
    get ms() { return ema; },
    begin() {
      if (!ext || active) return;
      // recolhe resultados prontos antes de abrir outra consulta
      while (pending.length) {
        const q = pending[0];
        const ready = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
        if (!ready) break;
        pending.shift();
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        if (!disjoint) {
          const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
          const ms = ns / 1e6;
          ema = ema === null ? ms : ema * .8 + ms * .2;
        }
        gl.deleteQuery(q);
      }
      if (pending.length > 8) return; // GPU muito atrasada: nao acumula consultas
      active = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, active);
    },
    end() {
      if (!ext || !active) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(active);
      active = null;
    },
  };
  return api;
}
