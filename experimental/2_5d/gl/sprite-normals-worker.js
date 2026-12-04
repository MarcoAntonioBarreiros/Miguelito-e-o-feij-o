// Worker do normal map gerado: recebe os pixels da folha, devolve o normal map.
// So a conta (computeNormalPixels); nada de DOM aqui.
import { computeNormalPixels } from './sprite-normals.js';

self.onmessage = e => {
  const { id, data, w, h, options } = e.data;
  try {
    const out = computeNormalPixels(data, w, h, options || {});
    self.postMessage({ id, data: out }, [out.buffer]);
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};
