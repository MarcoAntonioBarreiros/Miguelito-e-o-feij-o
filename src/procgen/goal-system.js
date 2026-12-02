import { W } from '../core/constants.js';
import { PHASE_VICTORY_TRANSITION_SECONDS } from '../audio-manifest.js';
import { narrate } from './narrator.js';
import { drawFinalRoot } from '../render/final-root-visual.js';
import { drawGoalOrbitParticles } from '../render/goal-orbit-particles.js';

const TAU = Math.PI * 2;

export function createGoalSystem({ state, entities }) {
  let completedAt = -1;
  let completionGuard = () => ({ passed: true, message: '' });
  let lastBlockedAt = -Infinity;

  function setCompletionGuard(guard) {
    completionGuard = typeof guard === 'function' ? guard : () => ({ passed: true, message: '' });
  }

  function reset() {
    completedAt = -1;
    lastBlockedAt = -Infinity;
    if (state.level.goal) state.level.goal.completed = false;
  }

  function clear() {
    completedAt = -1;
  }

  function complete(goal) {
    if (goal.completed) return;
    goal.completed = true;
    completedAt = state.time;
    state.player.vx = 0;
    state.player.vy = 0;
    state.gameState = state.campaign ? 'transition' : 'end';
    state.mission = 'Raiz principal alcançada — preparando a próxima fase';
    // O tremor da chegada era .5, mais forte que o do dano (.3 a .42): somado
    // ao jogador congelado, vencer a fase parecia levar um golpe. A comemoracao
    // agora e dita pela animacao do personagem, entao aqui basta um baque leve,
    // claramente abaixo de qualquer dano.
    state.shake = .16;

    if (state.campaign) {
      state.campaign.transitionRequested = true;
      // Espera de FALLBACK, usada só quando não há áudio de vitória. Com áudio,
      // quem decide o momento é o evento `ended` do stinger — o arquivo tem
      // 10,24 s e um cronômetro fixo o cortava no meio.
      state.campaign.transitionAt = state.time + PHASE_VICTORY_TRANSITION_SECONDS;
      state.campaign.transitionCaptured = false;
      state.campaign.waitingForVictoryAudio = false;
      state.campaign.victoryAudioFinished = false;
      state.campaign.victoryAudioDeadline = 0;
    }

    for (let i = 0; i < 5; i++) {
      entities.burst(goal.x, goal.y + 45, i % 2 ? '#d6afff' : '#8ff2c1', 28, 140 + i * 36);
    }
  }

  function update() {
    const goal = state.level.goal;
    if (!goal || goal.completed || state.gameState !== 'play') return;
    const px = state.player.x + state.player.w / 2;
    const py = state.player.y + state.player.h / 2;
    if (Math.hypot(px - goal.x, py - (goal.y + 48)) >= goal.radius) return;
    const guard = completionGuard();
    if (!guard?.passed) {
      state.player.vx = Math.min(0, state.player.vx);
      if (state.time - lastBlockedAt > 2.4) {
        lastBlockedAt = state.time;
        narrate(state, 'goal.blocked', { message: guard?.message || 'Faltam objetivos: veja a lista' });
      }
      return;
    }
    complete(goal);
  }

  function render(ctx) {
    const goal = state.level.goal;
    if (!goal) return;
    const time = state.time;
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
    // Culling: a raiz final tem ~700 px de envergadura (colo, ramos, halo), e
    // era desenhada inteira em todo quadro da fase, inclusive a 4.000 px da
    // camera. Fora da faixa visivel (com folga para o halo) nao se desenha
    // nada — nem o rotulo, que ja era culled, nem as particulas da orbita.
    const visibleW = Number(state.visibleWorldWidth) || W;
    const margin = 520;
    const onScreen = goal.x + margin > state.cameraX && goal.x - margin < state.cameraX + visibleW;
    if (!onScreen) { ctx.restore(); return; }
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

  return { reset, clear, setCompletionGuard, update, render };
}
