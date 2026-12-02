// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { drawFinalRoot } from '../final-root-visual.js';
import { drawGoalOrbitParticles } from '../goal-orbit-particles.js';

const TAU = Math.PI * 2;

export function renderGoal(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, completedAt } = view;

  function render(ctx) {
    const goal = state.level.goal;
    if (!goal) return;
    const time = state.time;
    // Culling: a raiz final tem ~700 px de envergadura (colo, ramos, halo), e
    // era desenhada inteira em todo quadro da fase, inclusive a 4.000 px da
    // camera. Fora da faixa visivel (com folga para o halo) nao se desenha
    // nada — nem o rotulo, que ja era culled, nem as particulas da orbita.
    const visibleW = Number(state.visibleWorldWidth) || W;
    const margin = 520;
    const onScreen = goal.x + margin > state.cameraX && goal.x - margin < state.cameraX + visibleW;
    if (!onScreen) return;
    ctx.save();
    ctx.translate(-state.cameraX, 0);

    // A RAIZ FINAL VEM DO MODELO COMPARTILHADO.
    //
    // Antes havia um desenho aqui e outro, parecido, dentro da cinemática de fim
    // de fase: o afastamento da câmera trocava de raiz no meio do caminho. Agora
    // existe um só caminho de desenho, e a cinemática não desenha raiz nenhuma —
    // ela só empurra o pulso por `level.finalRootPulse`.
    const cinematicPulse = Number(state.level?.finalRootPulse);
    const glow = Number.isFinite(cinematicPulse)
      ? cinematicPulse
      : (goal.completed ? .55 : 0);
    drawFinalRoot(ctx, goal, { pulse: glow, time });

    ctx.save();
    ctx.translate(goal.x, goal.y);

    drawGoalOrbitParticles(ctx, time, goal.completed);
    ctx.globalAlpha = 1;
    ctx.restore();

    // Durante a revelacao o caule nasce exatamente onde este rotulo fica, e o
    // cartao de resultado ja diz "FASE CONCLUIDA" em coordenadas de tela.
    const labelHidden = Boolean(state.level?.finalRootLabelHidden);
    if (!labelHidden && goal.x > state.cameraX - 160 && goal.x < state.cameraX + W + 160) {
      ctx.textAlign = 'center';
      ctx.font = '800 14px Inter,system-ui';
      ctx.shadowBlur = 12;
      ctx.shadowColor = goal.completed ? '#8ff2c1' : '#d6b37f';
      ctx.fillStyle = goal.completed ? '#eafff1' : '#fff1d4';
      ctx.fillText(goal.completed ? 'FASE CONCLUÍDA' : 'RAIZ PRINCIPAL', goal.x, goal.y - 226);
      ctx.font = '600 11px Inter,system-ui';
      ctx.fillStyle = 'rgba(235,255,244,.82)';
      if (!goal.completed) ctx.fillText('Alcance o córtex luminoso', goal.x, goal.y - 207);
      ctx.shadowBlur = 0;
    }

    if (completedAt >= 0) {
      const age = state.time - completedAt;
      if (age < 4.5) {
        ctx.globalAlpha = Math.max(0, 1 - age / 4.5);
        ctx.strokeStyle = '#b9ffd8';
        ctx.lineWidth = 8 * ctx.globalAlpha;
        ctx.beginPath();
        ctx.arc(goal.x, goal.y + 44, 70 + age * 120, 0, TAU);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    ctx.restore();
  }

  return { render };
}
