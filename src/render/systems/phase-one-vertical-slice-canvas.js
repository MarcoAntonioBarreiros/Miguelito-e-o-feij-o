// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { drawWorldLabel } from '../world-label.js';

export function renderPhaseOneVerticalSlice(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, ecology, activeBlocks, hasRecruitedBacillus, hasPlacedBacillus } = view;

  function drawGuidance(ctx, x, y, label, color = '#ffd56f') {
    drawWorldLabel(ctx, x, y, label, {
      color: color === '#ffd56f' ? '#ffe58f' : color,
      font: '900 15px Inter,system-ui',
      glow: 14,
    });
  }

  function render(ctx) {
    ctx.save();
    ctx.translate(-(state.cameraX || 0), 0);
    for (const block of activeBlocks()) {
      if (block.id === 'p1-intro' && !block.completed) {
        const bacillusKnown = state.discoveredMicrobes?.has('bacillus');
        const recruited = hasRecruitedBacillus();
        const placed = hasPlacedBacillus();
        const debut = (ecology?.encounters || []).find(encounter => (
          encounter.source === 'debut'
          && encounter.id === 'bacillus'
          && encounter.logicIndex === 6
        ));
        if (bacillusKnown && !recruited && !placed && debut) {
          drawGuidance(
            ctx,
            debut.x,
            debut.y + 88,
            '↓ LANCE EXSUDATO AQUI',
          );
        }
      }

      const target = block.targetPlatform;
      if (!target?.objectiveTarget || block.completed) continue;
      if (block.id === 'p1-intro' && !hasRecruitedBacillus() && !hasPlacedBacillus()) continue;
      const x = target.x + target.w / 2;
      const y = target.y - 72;
      const label = block.kind === 'final'
        ? '↓ FORME O BIOFILME AQUI'
        : '↓ INOCULE BACILLUS AQUI';
      drawGuidance(ctx, x, y, label);
    }
    ctx.restore();
  }

  return { render };
}
