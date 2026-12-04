// Brotação do exsudato
// ====================
//
// O exsudato não "aparece": ele BROTA da parede da raiz. Um ponto da parede
// incha, vira um pedúnculo que sobe inchando na ponta, a ponta vira uma gota,
// o pedúnculo afina até romper, e a gota solta fica boiando onde o item sempre
// esteve. A raiz em si não muda de textura — só esse ponto.
//
// Este módulo é o DONO do estado da brotação (`item.bud`), em segundos do
// simulador (respeita pausa); o desenho fica em render/exudate-bud.js e lê
// esse estado. Regras:
//
//   - Todo exsudato não coletado que o módulo ainda não viu entra "pendente".
//     Isso cobre os iniciais da fase, os de tutorial, os renováveis, os de
//     socorro e os que o respawn devolve (`taken` volta a false): não é preciso
//     que cada criador avise.
//   - Pendente só começa a brotar quando entra na vista (com folga), com um
//     pequeno atraso determinístico para os visíveis não brotarem em uníssono.
//     Brotar fora da tela seria trabalho que ninguém vê.
//   - Enquanto a gota não solta, o item NÃO é coletável: ainda está preso à
//     parede. A folga de vista garante que, no passo normal, a gota já soltou
//     quando o jogador chega.
//   - Exsudato sem parede embaixo (não deveria existir) aparece como antes.

export const BUD_DURATION = 2.4;
// Fração do progresso em que a gota rompe o pedúnculo e passa a ser coletável.
export const BUD_RELEASE = .82;
const VIEW_MARGIN = 260;
const SURFACE_MIN = 8;
const SURFACE_MAX = 80;

const clamp01 = v => Math.max(0, Math.min(1, v));

// Hash visual (não é RNG de gameplay): mesmo item, mesmo atraso.
function hash01(x, y) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

// Superfície de onde o item brota: o topo da própria raiz quando o item a
// conhece; senão, a RAIZ logo abaixo dele. Só raiz: exsudato é secreção da
// raiz, não do solo — sobre plataforma de solo (salas de túnel, saídas) o
// item aparece como antes, sem brotar (4/12/2026: 27 % dos exsudatos de uma
// amostra brotavam do solo).
const isRoot = platform => platform?.type === 'root';
export function budSurfacePlatform(item, level) {
  if (item.platform && Number.isFinite(item.platform.y)) return isRoot(item.platform) ? item.platform : null;
  let best = null;
  for (const platform of level?.platforms || []) {
    if (!isRoot(platform)) continue;
    if (!Number.isFinite(platform.x) || !Number.isFinite(platform.y)) continue;
    if (item.x < platform.x - 4 || item.x > platform.x + platform.w + 4) continue;
    const drop = platform.y - item.y;
    if (drop < SURFACE_MIN || drop > SURFACE_MAX) continue;
    if (best === null || drop < best.y - item.y) best = platform;
  }
  return best;
}
export function budSurfaceY(item, level) {
  return budSurfacePlatform(item, level)?.y ?? null;
}

export function budProgress(item) {
  if (!Number.isFinite(item?.bud)) return null;
  return clamp01(item.bud);
}

export function isExudateCollectable(item) {
  if (!item || item.taken) return false;
  if (item.bud === 'pending') return false;
  if (Number.isFinite(item.bud) && item.bud < BUD_RELEASE) return false;
  return true;
}

function inView(item, state) {
  const cameraX = state.cameraX || 0;
  const width = state.visibleWorldWidth || 1280;
  return item.x >= cameraX - VIEW_MARGIN && item.x <= cameraX + width + VIEW_MARGIN;
}

export function updateExudateBudding(state, dt) {
  const level = state.level;
  for (const item of level?.exudates || []) {
    if (item.taken) {
      // Coletado: esquece a brotação para brotar de novo quando voltar.
      if (item.bud !== undefined) item.bud = undefined;
      continue;
    }
    if (item.bud === undefined) {
      const surface = budSurfacePlatform(item, level);
      if (surface === null) { item.bud = null; continue; } // sem parede: aparece como antes
      item.budPlatform = surface;
      item.budSurfaceY = surface.y;
      // Altura da parede no instante em que o item nasceu: a diferenca para a
      // altura AO VIVO e quanto a raiz cedeu (fase 5: fungo oportunista faz a
      // raiz afundar ate ~47 px). O broto acompanha a parede; so a gota solta
      // volta ao repouso do item.
      item.budSurfaceBaseY = surface.y;
      item.bud = 'pending';
    }
    // superficie AO VIVO enquanto o broto existe (4/12/2026: broto ficava no ar
    // sobre raiz que cedeu, porque a altura era um retrato da primeira vista)
    if (item.budPlatform && Number.isFinite(item.budPlatform.y)) item.budSurfaceY = item.budPlatform.y;
    if (item.bud === 'pending') {
      if (!inView(item, state)) continue;
      item.bud = -(.15 + hash01(item.x, item.y) * 1.2);
      continue;
    }
    if (!Number.isFinite(item.bud) || item.bud >= 1) continue;
    item.bud = Math.min(1, item.bud + dt / BUD_DURATION);
  }
}
