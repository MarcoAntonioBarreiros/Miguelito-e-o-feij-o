import { PHASE_VICTORY_TRANSITION_SECONDS } from '../audio-manifest.js';
import { narrate } from './narrator.js';
import { renderGoal } from '../render/systems/goal-canvas.js';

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

  // Desenho em src/render/systems: quem desenha so ve o que esta em `view`.
  const view = Object.freeze({ get state() { return state; }, get completedAt() { return completedAt; } });
  function render(ctx) {
    return renderGoal(ctx, view);
  }

  return { reset, clear, setCompletionGuard, update, render, view };
}
