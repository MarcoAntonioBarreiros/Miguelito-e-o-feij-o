// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { drawRootTube } from '../root-architecture.js';
import { MUTED_ROOT_PALETTE, paintRootTissue } from '../root-tissue.js';

const lerp = (a, b, t) => a + (b - a) * t;

export function renderAzospirillumRootGrowth(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, ladders, mandatoryChallenge } = view;

  function drawLadder(ctx, ladder) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // escada viva: degraus acima do alcance (progress 0) nao entram no traco;
    // o topo e o topo VIVO (endY), nao o da capacidade
    const activeSteps = ladder.steps.filter(s => s.progress > 0);
    const points = [
      { x: ladder.startX, y: ladder.startY },
      ...activeSteps.map(step => ({ x: step.centerX, y: step.y + step.currentHeight / 2 })),
      { x: ladder.endX, y: ladder.endY },
    ];
    const stepsGrowing = activeSteps.length;
    const visibleSegments = ladder.developed ? points.length - 1 : (ladder.progress > 0 ? Math.max(1, stepsGrowing) : 0);

    // Mesma topologia da antiga ponte vertical da micorriza: a estrutura
    // detecta a raiz superior e cresce do bloco inferior até ela. Aqui o
    // traço é radicular, não hifal.
    if (visibleSegments > 0) {
      // Mesma curva de antes, amostrada, desenhada como raiz lateral.
      const stem = [[points[0].x, points[0].y]];
      for (let index = 1; index <= visibleSegments; index++) {
        const previous = points[index - 1];
        const point = points[index];
        const cx = lerp(previous.x, point.x, .55) + Math.sin(index * 1.8 + ladder.phase) * 5;
        const cy = lerp(previous.y, point.y, .5);
        for (let k = 1; k <= 10; k++) {
          const t = k / 10;
          const u = 1 - t;
          stem.push([
            u * u * previous.x + 2 * u * t * cx + t * t * point.x,
            u * u * previous.y + 2 * u * t * cy + t * t * point.y,
          ]);
        }
      }
      const width = 5 + ladder.visibleProgress * 2;
      if (!ladder.developed) {
        // Enquanto cresce, um halo leve de atividade do Azospirillum.
        ctx.save();
        ctx.strokeStyle = 'rgba(114,232,221,.25)';
        ctx.lineWidth = width + 6;
        ctx.shadowColor = '#72e8dd';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(stem[0][0], stem[0][1]);
        for (const [x, y] of stem) ctx.lineTo(x, y);
        ctx.stroke();
        ctx.restore();
      }
      drawRootTube(ctx, {
        points: stem,
        widths: stem.map(() => width),
        hairs: false,
        noCap: true,
      }, { palette: MUTED_ROOT_PALETTE, seed: Math.round(ladder.startX * 7 + ladder.startY), time: state.time || 0 });
    }

    const shouldShowInstruction = ladder.showInstruction === true
      || ladder.tutorialDemonstration === true
      || ladder.mandatoryChallenge === true;
    if (ladder.progress === 0 && shouldShowInstruction) {
      ctx.font = '700 12px Inter,system-ui';
      ctx.textAlign = 'center';
      // A demonstracao inicial ENSINA; a prova obrigatoria e o objetivo. O texto
      // precisa separar os dois, senao o jogador toma a demonstracao pela prova.
      const demonstracao = ladder.tutorialDemonstration && !ladder.mandatoryChallenge;
      ctx.fillStyle = demonstracao ? '#c9d8a8' : '#f3ce68';
      ctx.fillText(
        demonstracao
          ? 'Teste o Azospirillum nesta raiz'
          : 'Inocule Azospirillum nesta raiz',
        ladder.host.x + ladder.host.w / 2,
        ladder.host.y - 104,
      );
    }
    for (const step of ladder.steps) {
      if (step.progress <= 0) continue;
      const half = step.currentWidth / 2;
      const rung = [];
      const ax = step.centerX - half;
      const ay = step.y + step.currentHeight / 2;
      const bx = step.centerX + half;
      for (let k = 0; k <= 16; k++) {
        const t = k / 16;
        const u = 1 - t;
        rung.push([
          u * u * ax + 2 * u * t * step.centerX + t * t * bx,
          u * u * ay + 2 * u * t * (step.y - 3) + t * t * ay,
        ]);
      }
      if (!step.mature) {
        ctx.save();
        ctx.strokeStyle = 'rgba(114,232,221,.22)';
        ctx.lineWidth = step.currentHeight + 5;
        ctx.shadowColor = '#72e8dd';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(rung[0][0], rung[0][1]);
        for (const [x, y] of rung) ctx.lineTo(x, y);
        ctx.stroke();
        ctx.restore();
      }
      {
        // Textura celular do autor, na cor apagada da raiz principal (menos
        // poluição visual que a raiz lateral de contraste pleno).
        const h = step.currentHeight;
        const traceRung = () => {
          ctx.beginPath();
          ctx.moveTo(rung[0][0], rung[0][1] - h / 2);
          for (const [x, y] of rung) ctx.lineTo(x, y - h / 2);
          const end = rung[rung.length - 1];
          ctx.arc(end[0], end[1], h / 2, -Math.PI / 2, Math.PI / 2);
          for (let k = rung.length - 1; k >= 0; k--) ctx.lineTo(rung[k][0], rung[k][1] + h / 2);
          ctx.arc(rung[0][0], rung[0][1], h / 2, Math.PI / 2, Math.PI * 1.5);
          ctx.closePath();
        };
        ctx.save();
        traceRung();
        ctx.fillStyle = MUTED_ROOT_PALETTE.innerBase;
        ctx.fill();
        ctx.clip();
        paintRootTissue(ctx, Math.round(step.centerX * 3 + step.y), ax - h, step.y - 4, bx - ax + h * 2, h + 6, MUTED_ROOT_PALETTE);
        ctx.restore();
        ctx.save();
        traceRung();
        ctx.strokeStyle = MUTED_ROOT_PALETTE.outline;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      }

      const hairCount = Math.floor(step.progress * 5);
      ctx.strokeStyle = 'rgba(238,220,185,.64)';
      ctx.lineWidth = 1;
      for (let hair = 0; hair < hairCount; hair++) {
        const x = step.centerX - half + (hair + 1) / (hairCount + 1) * step.currentWidth;
        ctx.beginPath();
        ctx.moveTo(x, step.y + 1);
        ctx.lineTo(x + (hair % 2 ? 4 : -4), step.y - 8 - (hair % 3));
        ctx.stroke();
      }
    }

    const rootHairCount = Math.floor(ladder.visibleProgress * 12);
    ctx.strokeStyle = 'rgba(214,239,190,.6)';
    ctx.lineWidth = 1;
    for (let index = 0; index < rootHairCount; index++) {
      const t = (index + 1) / (rootHairCount + 1);
      const segment = Math.min(points.length - 2, Math.floor(t * (points.length - 1)));
      const local = t * (points.length - 1) - segment;
      const x = lerp(points[segment].x, points[segment + 1].x, local);
      const y = lerp(points[segment].y, points[segment + 1].y, local);
      const side = index % 2 === 0 ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + side * (8 + index % 4 * 2), y - 4);
      ctx.stroke();
    }

    if (
      !ladder.developed
      && ladder.progress > 0
      && ladder.silentDiscovery !== true
    ) {
      ctx.font = '700 10px Inter,system-ui';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#a8f0ea';
      ctx.fillText(`Escada radicular ${Math.round(ladder.progress * 100)}%`, ladder.startX, ladder.host.y - 28);
    }
    ctx.restore();
  }

  // Antes de a escada nascer, a raiz da prova ja diz o que fazer.
  function drawChallengeHint(ctx) {
    const challenge = mandatoryChallenge();
    const host = challenge?.hostPlatform;
    if (!host || challenge.developed) return;
    if (ladders().some(ladder => ladder.host === host && ladder.progress > 0)) return;
    if (ladders().some(ladder => ladder.host === host && ladder.mandatoryChallenge)) return;
    const x = host.x + host.w / 2;
    if (x < state.cameraX - 200 || x > state.cameraX + W + 200) return;
    ctx.font = '700 12px Inter,system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f3ce68';
    // acima da cabeca do Miguelito parado na raiz (em -30 ficava atras dele)
    ctx.fillText('Inocule Azospirillum nesta raiz', x, host.y - 104);
  }

  function render(ctx) {
    if (!ladders().length && !mandatoryChallenge()) return;
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    drawChallengeHint(ctx);
    for (const ladder of ladders()) {
      const minX = Math.min(ladder.startX, ladder.endX) - 100;
      const maxX = Math.max(ladder.startX, ladder.endX) + 100;
      if (maxX < state.cameraX || minX > state.cameraX + W) continue;
      drawLadder(ctx, ladder);
    }
    ctx.restore();
  }

  return { render };
}
