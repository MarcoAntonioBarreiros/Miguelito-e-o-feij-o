// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { renderHyphalNetwork } from '../hyphal-canvas.js';
import { drawOpportunisticMycoparasitism, opportunisticSearchPath } from '../opportunistic-mycoparasitism.js';

export function renderTrichodermaGrowth(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, networks, ecology, targetVisualProvider, byAgentId } = view;

  function renderTargetStatus(ctx, network, substrate) {
    if (!substrate) return;
    drawOpportunisticMycoparasitism(ctx, substrate, network, state);
  }

  function render(ctx) {
    for (const network of networks.values()) {
      const target = byAgentId(ecology.agents, network.metadata.targetId);
      const substrate = targetVisualProvider?.(network.metadata.targetId) || null;
      renderHyphalNetwork(ctx, network, state, {
        color: '#718d62', core: '#c1d4a5', tip: '#dce8c9',
        shadowBlur: 0, tipBlur: 0, haloWidth: 2.7, coreWidth: 1.15, tipRadius: 1.45,
        pointProvider: tip => opportunisticSearchPath(tip, target, substrate),
        showTip: tip => tip.mode !== 'coil',
        showEnzymes: false, showFragments: false,
      });
      renderTargetStatus(ctx, network, substrate);
    }
  }

  return { render };
}
