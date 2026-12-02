// Desenho Canvas 2D do sistema; a logica fica em src/procgen. Recebe `view`
// (dados vivos do sistema, so leitura) para que outro renderizador possa
// desenhar a mesma coisa a partir dos mesmos dados.
import { W } from '../../core/constants.js';
import { organismSprites } from '../organism-sprites.js';
import { visibleRootRect } from '../rhizosphere-geometry.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function renderRalstoniaVascularWilt(ctx, view) {
  return createPainter(view).render(ctx);
}

// As funcoes de desenho leem o `view` por fechamento, como liam o estado do
// sistema antes da separacao; criar o pintor por quadro custa poucos closures.
function createPainter(view) {
  const { state, foci, spreadEvents, CONFIG, distanceToRoot, playerChunkIndex, ralstoniaDoorColor, stageLabel } = view;

  function drawCell(ctx, x, y, { height = 26, phase = 0, alpha = .8, scale = 1, flip = false, calm = 0 }) {
    if (organismSprites.draw(ctx, 'ralstonia', {
      x, y, height: height * scale, time: state.time, phase,
      alpha, anchorY: .5, flipX: flip, calm,
    })) return;
    const rod = 2.2 * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(phase + state.time * .6) * .5);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#e8c27e';
    ctx.strokeStyle = 'rgba(107,69,44,.8)';
    ctx.lineWidth = .7;
    ctx.beginPath();
    ctx.roundRect(-rod, -1.2 * scale, rod * 2, 2.4 * scale, 1.2 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // População + movimento.
  //
  // A versão anterior tinha `if (organismSprites.draw(...)) return;` no topo:
  // quando a folha de sprites carregava, a bactéria virava UMA figura parada em
  // `focus.x` e todo o resto — os bacilos menores, a entrada, o interior do vaso
  // — nunca era desenhado. A sprite agora é a célula principal e convive com a
  // população ao redor.
  function drawBacteria(ctx, focus) {
    const root = focus.root;
    const surface = clamp(focus.surfaceLoad, 0, 1);
    const vascular = clamp(focus.vascularLoad, 0, 1);
    const entrando = focus.everEnteredVascular && focus.entryVisualProgress < 1;
    const alphaBase = focus.neutralized ? .38 : .72 + surface * .28;

    // Célula principal. Enquanto está fora, patrulha a superfície; durante a
    // animação de entrada, encolhe e desce para dentro do tecido.
    const t = clamp(focus.entryVisualProgress, 0, 1);
    const mergulho = entrando ? t * Math.min(root.h * .55, 26) : 0;
    const escala = entrando ? 1 - t * .55 : 1;
    organismSprites.draw(ctx, 'ralstonia', {
      x: focus.visualX ?? focus.x,
      y: root.y + 2 + mergulho,
      height: (58 + surface * 12) * escala,
      time: state.time,
      phase: focus.phase,
      alpha: entrando ? alphaBase * (1 - t * .8) : alphaBase,
      anchorY: .88,
      flipX: (focus.surfaceMotionDirection || 1) < 0,
      calm: focus.calm || 0,
      calmKey: focus.calmKey || focus,
    }) || drawCell(ctx, focus.visualX ?? focus.x, root.y - 12, {
      height: 44, phase: focus.phase, alpha: alphaBase, scale: 2.4, calm: focus.calm || 0,
    });

    // População superficial: 2 a 5 células menores, fases e direções diferentes.
    if (!focus.neutralized || focus.age < 6) {
      const quantidade = 2 + Math.round(surface * 3);
      const margem = Math.min(26, root.w * .16);
      for (let i = 0; i < quantidade; i++) {
        const fase = focus.phase + i * 1.87;
        const direcao = i % 2 ? 1 : -1;
        const passeio = Math.sin(state.time * (.35 + i * .07) * direcao + fase);
        const x = clamp(
          focus.x + passeio * Math.min(root.w * .3, 62),
          root.x + margem,
          root.x + root.w - margem,
        );
        const y = root.y - 6 - Math.abs(Math.sin(fase + state.time * .5)) * 7;
        drawCell(ctx, x, y, {
          height: 20 + (i % 3) * 4,
          phase: fase,
          alpha: (focus.neutralized ? .3 : .62) + surface * .3,
          scale: .8 + (i % 3) * .12,
          flip: direcao < 0,
          calm: focus.calm || 0,
        });
      }
    }

    // Duas células acompanhando a bactéria principal para dentro da abertura.
    if (entrando) {
      for (let i = 0; i < 2; i++) {
        const atraso = clamp(t - i * .18, 0, 1);
        drawCell(
          ctx,
          (focus.visualX ?? focus.x) + (i ? 9 : -9),
          root.y - 4 + atraso * Math.min(root.h * .5, 22),
          {
            height: 18,
            phase: focus.phase + i * 2.1,
            alpha: (1 - atraso) * .85,
            scale: 1 - atraso * .5,
          },
        );
      }
    }
  }

  // MOVIMENTO VASCULAR: células dentro do vaso, recortadas pelo bloco. O ritmo
  // conta o estágio — fluxo lento em `vascular`, grupos irregulares em
  // `obstructed`, pulsos congestionados em `critical`, quase parado em
  // `contained`. Nada de Math.random por quadro: posição vem de fase + índice.
  function drawVascularMotion(ctx, focus) {
    const root = focus.root;
    const vascular = clamp(focus.vascularLoad, 0, 1);
    if (focus.neutralized || vascular < CONFIG.vascularEntryThreshold) return;

    const estagio = focus.state;
    const quantidade = Math.min(14, 2 + Math.round(vascular * 12));
    const velocidade = estagio === 'contained' ? .12
      : estagio === 'critical' ? .95
      : estagio === 'obstructed' ? .5
      : .32;
    const cor = estagio === 'critical' ? 'rgba(255,150,150,'
      : estagio === 'contained' ? 'rgba(140,230,220,'
      : 'rgba(240,214,160,';

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(root.x, root.y, root.w, root.h, 14);
    ctx.clip();

    for (let i = 0; i < quantidade; i++) {
      const faseCelula = focus.phase + i * 2.399;
      // Percorre o vaso da esquerda para a direita, com volta contínua.
      let avanco = (state.time * velocidade + i / quantidade) % 1;
      if (estagio === 'obstructed') {
        // Interrupções: a célula trava por trechos.
        avanco = avanco < .5 ? avanco : .5 + (avanco - .5) * .35;
      }
      const x = root.x + 10 + avanco * Math.max(20, root.w - 20);
      const faixa = Math.min(root.h - 16, 10 + vascular * 30);
      const y = root.y + 10 + ((i % 4) / 3) * faixa
        + Math.sin(faseCelula + state.time * velocidade * 2) * 2.2;
      const brilho = estagio === 'critical' ? .55 + Math.abs(Math.sin(state.time * 3 + faseCelula)) * .35 : .5;
      ctx.fillStyle = `${cor}${brilho.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 2.6 + vascular * 1.4, 1.4 + vascular * .8, faseCelula, 0, TAU);
      ctx.fill();
    }

    // Contido: brilho de controle sobre a carga residual, que continua visível.
    if (focus.contained) {
      ctx.strokeStyle = 'rgba(108,231,223,.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(root.x + 3, root.y + 3, root.w - 6, root.h - 6, 12);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawVascularBlockage(ctx, focus) {
    const root = focus.root;
    const vascular = clamp(focus.vascularLoad, 0, 1);
    if (vascular <= .045) return;
    const span = clamp(34 + root.w * vascular * .62, 34, root.w - 18);
    const left = clamp(focus.x - span / 2, root.x + 9, root.x + root.w - span - 9);
    const vesselCount = 3 + Math.floor(vascular * 5);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(root.x, root.y, root.w, root.h, 14);
    ctx.clip();

    const stain = ctx.createLinearGradient(left, root.y, left + span, root.y + root.h);
    stain.addColorStop(0, 'rgba(93,55,36,0)');
    stain.addColorStop(.22, `rgba(82,48,30,${.12 + vascular * .22})`);
    stain.addColorStop(.5, `rgba(43,28,25,${.24 + vascular * .38})`);
    stain.addColorStop(.8, `rgba(104,67,37,${.1 + vascular * .2})`);
    stain.addColorStop(1, 'rgba(93,55,36,0)');
    ctx.fillStyle = stain;
    ctx.fillRect(left, root.y, span, root.h);

    for (let i = 0; i < vesselCount; i++) {
      const y = root.y + 12 + i / Math.max(1, vesselCount - 1) * Math.max(8, root.h - 24);
      const blockage = .18 + vascular * .74;
      ctx.strokeStyle = `rgba(48,29,24,${.24 + vascular * .58})`;
      ctx.lineWidth = 1.2 + vascular * 2.1;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.bezierCurveTo(
        left + span * .3, y + Math.sin(i + focus.phase) * 6,
        left + span * .68, y - 4,
        left + span, y + Math.cos(i + focus.phase) * 4,
      );
      ctx.stroke();

      ctx.strokeStyle = `rgba(236,194,119,${.12 + (1 - blockage) * .45})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5 + vascular * 8]);
      ctx.beginPath();
      ctx.moveTo(left, y - 2);
      ctx.lineTo(left + span, y - 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // Estado do foco, desenhado sobre a raiz.
  //
  // ATENÇÃO: esta função roda DENTRO do save()/translate() de render(). Ela
  // precisa fechar exatamente os save() que abrir. Uma versão anterior chamava
  // ctx.restore() sem nenhum save() próprio: isso desempilhava a translação da
  // câmera e todo sistema desenhado DEPOIS da Ralstonia perdia a referência.
  // TRILHOS DE CARGA — agora so no debug.
  //
  // Carga superficial, carga vascular, porta de entrada, barreira de Bacillus,
  // supressao de Pseudomonas, fechamento por Azospirillum e o rotulo do estagio
  // JA estao no painel contextual, item por item, com o mesmo nome e a mesma
  // leitura. Desenhar tudo de novo sobre a raiz nao acrescentava informacao:
  // acrescentava um segundo lugar para olhar, em cima do proprio organismo que
  // o jogador precisa enxergar.
  //
  // O que fica no mundo e a bacteria, o bloqueio vascular e o movimento no
  // xilema — o que so existe ali. Os numeros continuam a um Tab de distancia.
  function drawStatus(ctx, focus) {
    if (!state.level?.traversalDebugVisible) return;
    if (focus.neutralized && focus.age > 10) return;
    if (focus.activationState === 'pending') return;
    const root = focus.root;
    const x = focus.x;
    const y = root.y + Math.min(root.h - 14, 34);
    const width = Math.min(132, Math.max(96, root.w * .62));
    const surface = clamp(focus.surfaceLoad, 0, 1);
    const vascular = clamp(focus.vascularLoad, 0, 1);
    const opening = clamp(focus.woundOpening, 0, 1);
    const left = x - width / 2;

    ctx.save();

    // Trilho 1 — carga superficial (o que está FORA do tecido).
    ctx.fillStyle = 'rgba(6,20,24,.72)';
    ctx.fillRect(left, y, width, 3.5);
    ctx.fillStyle = 'rgba(232,194,126,.78)';
    ctx.fillRect(left, y, width * surface, 3.5);

    // Trilho 2 — carga vascular (o que já está DENTRO).
    ctx.fillStyle = 'rgba(6,20,24,.72)';
    ctx.fillRect(left, y + 4.5, width, 5);
    ctx.fillStyle = focus.neutralized ? 'rgba(142,240,198,.7)'
      : vascular >= CONFIG.criticalThreshold ? '#ff6f91'
      : vascular >= CONFIG.obstructionThreshold ? '#e8905e'
      : vascular >= CONFIG.vascularEntryThreshold ? '#e8c27e'
      : 'rgba(232,194,126,.35)';
    ctx.fillRect(left, y + 4.5, width * Math.max(vascular, focus.neutralized ? 0 : .03), 5);
    // Contido: marca de crescimento interrompido, com a carga residual visível.
    if (focus.contained && !focus.neutralized) {
      ctx.strokeStyle = 'rgba(108,231,223,.95)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(left + width * vascular, y + 3.4);
      ctx.lineTo(left + width * vascular, y + 11);
      ctx.stroke();
    }

    // Trilho 3 — PORTA DE ENTRADA. Verde-azulado quando está fechando por
    // Azospirillum/cicatrização; âmbar quando continua aberta.
    const doorY = y + 10.5;
    ctx.fillStyle = 'rgba(6,20,24,.6)';
    ctx.fillRect(left, doorY, width, 2.5);
    ctx.fillStyle = opening <= CONFIG.woundSealThreshold ? 'rgba(142,240,198,.95)'
      : opening <= CONFIG.woundColonizationLimit ? 'rgba(126,214,205,.9)'
      : 'rgba(255,150,110,.85)';
    ctx.fillRect(left, doorY, width * Math.max(.02, opening), 2.5);

    // Marcas de controle: Bacillus (contorno de biofilme) e Pseudomonas (ferro).
    if (focus.bacillusControl > .02) {
      ctx.strokeStyle = 'rgba(168,255,230,.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(left, doorY + 4.5);
      ctx.lineTo(left + width * focus.bacillusControl, doorY + 4.5);
      ctx.stroke();
    }
    if (focus.pseudomonasControl > .02) {
      ctx.fillStyle = 'rgba(244,162,97,.9)';
      const dots = Math.max(1, Math.round(focus.pseudomonasControl * 7));
      for (let i = 0; i < dots; i++) {
        ctx.beginPath();
        ctx.arc(left + 2 + i * 5.5, doorY + 8, 1.5, 0, TAU);
        ctx.fill();
      }
    }
    if (focus.azospirillumClosure > .02) {
      ctx.strokeStyle = 'rgba(126,214,205,.9)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(left, doorY + 2.2);
      ctx.lineTo(left + width * focus.azospirillumClosure, doorY + 2.2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // A porta não vira texto: a cor do estágio diz se ela está aberta,
    // fechando ou bloqueada (mesmas cores do painel contextual).
    ctx.font = '700 9px Inter,system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = focus.neutralized ? 'rgba(168,255,230,.9)' : ralstoniaDoorColor(opening, CONFIG);
    ctx.fillText(stageLabel(focus), x, y - 10);

    ctx.restore();
  }

  // Selo de papel, temporário: diz de cara se este foco ainda dá para PREVENIR ou
  // se já é caso de CONTER. Some depois de alguns segundos; o painel contextual
  // continua com a informação.
  function drawRoleBadge(ctx, focus) {
    if (focus.roleBadgeTimer <= 0 || focus.neutralized) return;
    const alpha = clamp(focus.roleBadgeTimer / 1.2, 0, 1);
    const x = focus.visualX ?? focus.x;
    const y = focus.root.y - 46;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '800 11px Inter,system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = focus.role === 'containment' ? 'rgba(255,150,110,.95)' : 'rgba(240,214,160,.95)';
    ctx.fillText(focus.shortRoleLabel || 'Foco', x, y);
    ctx.restore();
  }

  // Marcador de REGIÃO para foco ainda pendente. Só aparece quando Miguelito
  // está perto (dois chunks ou ~1,5 tela): o foco de contenção era invisível até
  // ativar, e o jogador não tinha como saber que havia uma segunda lição adiante.
  function drawPendingMarker(ctx, focus) {
    if (focus.activationState !== 'pending') return;
    const distancia = distanceToRoot(focus.root);
    const perto = distancia <= W * 1.5
      || playerChunkIndex() >= (focus.rootLogicIndex ?? Infinity) - 2;
    if (!perto) return;

    const root = focus.root;
    const x = root.x + root.w / 2;
    const y = root.y - 34;
    const pulso = .55 + Math.abs(Math.sin(state.time * 1.6 + focus.phase)) * .35;

    ctx.save();
    ctx.globalAlpha = pulso;
    ctx.strokeStyle = focus.role === 'containment' ? 'rgba(255,150,110,.85)' : 'rgba(240,214,160,.8)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.roundRect(root.x - 2, root.y - 6, root.w + 4, root.h + 8, 14);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '700 10px Inter,system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = focus.role === 'containment' ? 'rgba(255,178,150,.95)' : 'rgba(245,226,190,.95)';
    ctx.fillText('Ralstonia adiante', x, y);
    ctx.restore();
  }

  function drawSpreadEvent(ctx, event) {
    if (event.state !== 'warning' && event.state !== 'traveling') return;
    const source = event.sourceRoot;
    const target = event.targetRoot;
    if (!source || !target) return;
    const x0 = source.x + source.w / 2;
    const y0 = source.y - 4;
    const x1 = target.x + target.w / 2;
    const y1 = target.y - 4;

    ctx.save();

    // Fluxo entre origem e alvo — pontilhado no aviso, contínuo na viagem.
    ctx.strokeStyle = event.state === 'warning'
      ? 'rgba(255,178,150,.5)'
      : 'rgba(232,194,126,.85)';
    ctx.lineWidth = event.state === 'warning' ? 1.2 : 2;
    if (event.state === 'warning') ctx.setLineDash([5, 7]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - 58, x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);

    // Alvo claramente marcado.
    ctx.strokeStyle = 'rgba(255,111,145,.9)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.roundRect(target.x - 3, target.y - 5, target.w + 6, target.h + 8, 15);
    ctx.stroke();
    ctx.setLineDash([]);

    // Contagem regressiva discreta.
    const remaining = event.state === 'warning'
      ? event.warningRemaining
      : (1 - event.travelProgress) * CONFIG.spreadTravelSeconds;
    ctx.font = '700 10px Inter,system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,196,180,.95)';
    ctx.fillText(`${remaining.toFixed(1)}s`, x1, target.y - 12);

    // Bactérias viajando ao longo da curva — não círculos, e não teleporte.
    if (event.state === 'traveling') {
      const t = event.travelProgress;
      const ctrlX = (x0 + x1) / 2;
      const ctrlY = Math.min(y0, y1) - 58;
      const ponto = p => ({
        x: (1 - p) * (1 - p) * x0 + 2 * (1 - p) * p * ctrlX + p * p * x1,
        y: (1 - p) * (1 - p) * y0 + 2 * (1 - p) * p * ctrlY + p * p * y1,
      });
      for (let i = 0; i < 4; i++) {
        const p = clamp(t - i * .075, 0, 1);
        const atual = ponto(p);
        const seguinte = ponto(clamp(p + .04, 0, 1));
        const angulo = Math.atan2(seguinte.y - atual.y, seguinte.x - atual.x);
        ctx.save();
        ctx.translate(atual.x, atual.y);
        ctx.rotate(angulo);
        ctx.translate(-atual.x, -atual.y);
        drawCell(ctx, atual.x, atual.y, {
          height: 20 - i * 2,
          phase: i * 1.7,
          alpha: .9 - i * .18,
          scale: .95 - i * .12,
          flip: x1 < x0,
        });
        ctx.restore();
        // Exsudato bacteriano de apoio.
        ctx.fillStyle = `rgba(232,194,126,${.35 - i * .07})`;
        ctx.beginPath();
        ctx.arc(atual.x, atual.y + 4, 2 - i * .3, 0, TAU);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function render(ctx) {
    if (!foci.length && !spreadEvents.length) return;
    ctx.save();
    ctx.translate(-state.cameraX, 0);
    for (const event of spreadEvents) drawSpreadEvent(ctx, event);
    for (const focus of foci) {
      if (focus.root.x + focus.root.w < state.cameraX - 100 || focus.root.x > state.cameraX + W + 100) continue;
      if (focus.activationState === 'pending') {
        drawPendingMarker(ctx, focus);
        continue;
      }
      // Bloqueio, fluxo e bactéria caem na raiz visível do agregado, não na
      // terra em volta (só desenho; o foco continua ligado à plataforma).
      const shown = Object.create(focus);
      shown.root = visibleRootRect(focus.root);
      // `shown` e novo a cada quadro; as particulas da calmaria precisam do foco real
      shown.calmKey = focus;
      drawVascularBlockage(ctx, shown);
      drawVascularMotion(ctx, shown);
      drawBacteria(ctx, shown);
      drawStatus(ctx, shown);
      drawRoleBadge(ctx, focus);
    }
    ctx.restore();
  }

  return { render };
}
