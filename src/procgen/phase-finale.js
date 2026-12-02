// FIM DE FASE — CONTINUAÇÃO DA FASE, NÃO UMA SEGUNDA CENA
// =======================================================
//
// A primeira versão disto era um protótipo HTML encaixado depois da fase: tinha
// mundo próprio (1800x1320), câmera própria, raiz própria e um Miguelito vetorial
// improvisado, e pintava a tela inteira por cima do jogo. O jogador terminava a
// fase e caía dentro de outra coisa.
//
// Este módulo não desenha jogo nenhum. Ele é um CONTROLADOR:
//
//   · assume a câmera REAL (`cameraView.beginCinematic()`) e a interpola a
//     partir do enquadramento que estava no ar no instante da vitória;
//   · lê o colo e os limites da raiz final COMPARTILHADA (`final-root-visual`),
//     a mesma que `goal-system` desenha desde o começo da fase;
//   · empurra o pulso por `level.finalRootPulse`, sem redesenhar a raiz;
//   · acrescenta ao MUNDO só o que ainda não existia: a faixa de superfície, o
//     céu acima dela, as nuvens e o feijoeiro nascendo do mesmo colo;
//   · desenha o cartão de resultado em coordenadas de tela.
//
// Miguelito continua sendo desenhado pelo renderizador normal, no lugar real
// onde terminou a fase, com a animação `celebrate` que o renderer já escolhe em
// `gameState === 'transition'`. Não existe segundo personagem, e o jogador nunca
// é teleportado.
//
// A PLANTA É O BOLETIM: o porte sai de `buildPhaseReport().score`.

import { FIELD_ART, fieldLevelFromScore } from '../farm/bean-field.js';
import { renderPhaseFinaleOverlay, renderPhaseFinaleWorldLayer } from '../render/systems/phase-finale-canvas.js';
import {
  beanPlantHeight,
  plantStateFromScore,
} from '../render/bean-plant-visual.js';
import {
  finalRootBounds,
  FINAL_ROOT_SCALE,
} from '../render/final-root-visual.js';

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

// Escala do feijoeiro. A mesma da raiz: caule e raiz saem do mesmo colo e têm
// que ter a mesma unidade, senão a planta fica desproporcional à raiz que a
// sustenta.
export const BEAN_PLANT_SCALE = FINAL_ROOT_SCALE;

// Duração das etapas depois da comemoração. A comemoração NÃO tem duração fixa
// aqui: ela vem do ciclo da folha de sprite (`celebrationCycleSeconds`).
const ROOT_PULSE_SECONDS = 0.9;
const REVEAL_SECONDS = 2.8;
const HOLD_SECONDS = 1.2;

// Faixa do topo reservada ao cartão. Sem ela o enquadramento centraliza a planta
// na tela inteira e a copa nasce atrás do texto.
const CARD_BAND = 0.19;
const CROWN_MARGIN = 90;
const TIP_MARGIN = 70;
const CINEMATIC_MIN_ZOOM = 0.22;
const CINEMATIC_MAX_ZOOM = 1.6;

/**
 * Quanto a cinemática leva do começo até `done`, dado o ciclo da comemoração.
 *
 * `maybeAdvanceCampaign` precisa disto: a espera SEM áudio é de 3,4 s
 * (`PHASE_VICTORY_TRANSITION_SECONDS`), menor que a cena, e cortaria o
 * afastamento no meio. Com áudio o stinger de 10,24 s já cobre tudo.
 */
export function phaseFinaleSeconds(celebrationSeconds = 0) {
  const celebrate = Math.max(0, Number(celebrationSeconds) || 0);
  return celebrate + ROOT_PULSE_SECONDS + REVEAL_SECONDS + HOLD_SECONDS;
}

// COLHEITA NO FIM DA FASE: um feijoal (camadas pintadas da fazendinha) cresce na
// superficie junto com o feijoeiro e, depois, a colheitadeira passa colhendo:
// a lavoura vira moeda. A arte vem de assets/farm; sem ela (testes), a cena
// segue exatamente como antes, so com o feijoeiro.
export const FINALE_HARVEST_SECONDS = 6.5;
const FIELD_ROW = { height: 1, lift: 0, haze: 0 };
const HARVESTER_SRC = './assets/farm/veiculos/colheitadeira.webp';

// Arte da lavoura nos quatro niveis (bean-field.js): seca, doente, saudavel e
// super. Cada nivel fica pronto quando todas as suas variacoes carregam.
function loadFieldArt() {
  if (typeof Image === 'undefined' || typeof document === 'undefined') return null;
  const art = { levels: FIELD_ART.map(() => null), harvester: null, ready: false };
  let pending = FIELD_ART.length + 1;
  const done = () => { if (--pending === 0) art.ready = true; };
  FIELD_ART.forEach((files, level) => {
    const imgs = [];
    let left = files.length;
    files.forEach((file, i) => {
      const img = new Image();
      img.onload = () => { imgs[i] = img; if (--left === 0) { art.levels[level] = imgs; done(); } };
      img.onerror = () => { pending = Infinity; };
      img.src = `./assets/farm/${file}`;
    });
  });
  const tractor = new Image();
  tractor.onload = () => { art.harvester = tractor; done(); };
  tractor.onerror = () => { pending = Infinity; };
  tractor.src = HARVESTER_SRC;
  return art;
}

export function createPhaseFinale({ state, cameraView, getViewport, onHarvested = () => {} } = {}) {
  const fieldArt = loadFieldArt();
  const viewport = typeof getViewport === 'function'
    ? getViewport
    : () => ({
      width: state?.viewportWidth || 1280,
      height: state?.viewportHeight || 720,
    });

  let mode = 'idle';
  let elapsed = 0;
  let clock = 0;
  let report = null;
  let plantState = 1;
  let fieldLevel = 2;
  let celebrateSeconds = 0;
  let celebratedFrom = 0;
  let goal = null;
  let collar = null;
  let startCamera = null;
  let endCamera = null;
  let pulse = 0;
  let growth = 0;
  let skyAlpha = 0;
  let cardAlpha = 0;
  // colheita: 0..1 do percurso da colheitadeira; moedas mostradas no cartao
  let harvest = null;
  const pops = [];

  const clouds = [
    { x: 120, y: -520, scale: 1.1, speed: 8, opacity: 0.82 },
    { x: 580, y: -430, scale: 0.85, speed: 5, opacity: 0.70 },
    { x: 1050, y: -560, scale: 1.35, speed: 11, opacity: 0.88 },
    { x: 1520, y: -450, scale: 0.95, speed: 7, opacity: 0.75 },
  ];
  const CLOUD_SPAN = 1800;

  function publish() {
    if (!state?.level) return;
    // A raiz é desenhada por `goal-system`; daqui sai só o quanto ela acende.
    state.level.finalRootPulse = mode === 'idle' ? undefined : pulse;
    state.level.finalRootLabelHidden = mode !== 'idle' && mode !== 'celebrate';
  }

  function reset() {
    const wasActive = mode !== 'idle';
    mode = 'idle';
    elapsed = 0;
    clock = 0;
    report = null;
    plantState = 1;
    fieldLevel = 2;
    celebrateSeconds = 0;
    celebratedFrom = 0;
    goal = null;
    collar = null;
    startCamera = null;
    endCamera = null;
    pulse = 0;
    growth = 0;
    skyAlpha = 0;
    cardAlpha = 0;
    harvest = null;
    pops.length = 0;
    if (state?.level) {
      state.level.finalRootPulse = undefined;
      state.level.finalRootLabelHidden = false;
    }
    if (wasActive) cameraView?.endCinematic?.();
  }

  /**
   * Enquadramento final, calculado a partir dos limites REAIS.
   *
   * Copa (que muda de altura com o resultado), ponta da raiz compartilhada e a
   * faixa do cartão. Nada de valores fixos: o mesmo cálculo serve paisagem,
   * retrato e qualquer zoom que o jogador estivesse usando.
   */
  function computeEndCamera() {
    const bounds = finalRootBounds(goal, FINAL_ROOT_SCALE);
    const crown = bounds.collarY - beanPlantHeight(plantState) * BEAN_PLANT_SCALE - CROWN_MARGIN;
    const tip = bounds.tipY + TIP_MARGIN;
    const { width, height } = viewport();
    const span = Math.max(1, tip - crown);
    const zoom = clamp((height * (0.94 - CARD_BAND)) / span, CINEMATIC_MIN_ZOOM, CINEMATIC_MAX_ZOOM);
    const visibleWidth = width / zoom;
    const visibleHeight = height / zoom;
    return {
      x: bounds.collarX - visibleWidth / 2,
      // A copa encosta logo abaixo da faixa do cartão; a ponta da raiz cai
      // dentro dos 94% restantes.
      y: crown - CARD_BAND * visibleHeight,
      zoom,
      crown,
      tip,
    };
  }

  /**
   * Começa a cinemática. Chamada no mesmo ponto em que a fase é dada por
   * concluída — `goal-system` já validou os objetivos pelo guard.
   */
  function begin({ report: phaseReport = null, celebrationSeconds = 0 } = {}) {
    if (mode !== 'idle') return false;
    goal = state?.level?.goal || null;
    if (!goal) return false;
    startCamera = cameraView?.beginCinematic?.();
    if (!startCamera) return false;

    report = phaseReport;
    // a nota nova (phase-score.js) ja traz o estado; relatorio antigo cai na regra antiga
    plantState = Number.isInteger(phaseReport?.plantState) ? phaseReport.plantState : plantStateFromScore(phaseReport?.score);
    fieldLevel = fieldLevelFromScore(phaseReport?.score);
    celebrateSeconds = Math.max(0, Number(celebrationSeconds) || 0);
    const bounds = finalRootBounds(goal, FINAL_ROOT_SCALE);
    collar = { x: bounds.collarX, y: bounds.collarY };
    endCamera = computeEndCamera();
    celebratedFrom = Number(state?.time) || 0;
    mode = 'celebrate';
    elapsed = 0;
    pulse = 0;
    growth = 0;
    skyAlpha = 0;
    cardAlpha = 0;
    // Primeiro quadro da cinemática = último quadro jogável, exatamente.
    cameraView.setCinematic(startCamera);
    publish();
    return true;
  }

  function applyCamera(t) {
    if (!startCamera || !endCamera) return;
    const eased = smooth(clamp(t));
    cameraView.setCinematic({
      x: lerp(startCamera.x, endCamera.x, eased),
      y: lerp(startCamera.y, endCamera.y, eased),
      zoom: lerp(startCamera.zoom, endCamera.zoom, eased),
    });
  }

  function update(dt = 0) {
    const step = Number(dt) || 0;
    clock += step;
    for (const cloud of clouds) {
      cloud.x += cloud.speed * step;
      if (cloud.x >= CLOUD_SPAN) cloud.x -= CLOUD_SPAN;
    }
    if (mode === 'idle') return;
    elapsed += step;

    if (mode === 'celebrate') {
      // A câmera fica parada no enquadramento do gameplay: o afastamento não
      // pode começar antes de a comemoração ter rodado inteira.
      cameraView.setCinematic(startCamera);
      if (elapsed >= celebrateSeconds) { mode = 'rootPulse'; elapsed = 0; }
      publish();
      return;
    }
    if (mode === 'rootPulse') {
      const t = clamp(elapsed / ROOT_PULSE_SECONDS);
      pulse = Math.sin(Math.PI * t) * 0.85;
      cameraView.setCinematic(startCamera);
      if (t >= 1) { mode = 'reveal'; elapsed = 0; }
      publish();
      return;
    }
    if (mode === 'reveal') {
      const t = clamp(elapsed / REVEAL_SECONDS);
      applyCamera(t);
      pulse = 0.25 + Math.sin(clock * 3) * 0.12;
      skyAlpha = clamp(t / 0.45);
      // O caule sai do colo depois de o céu já estar aparecendo.
      growth = clamp((t - 0.3) / 0.6);
      cardAlpha = clamp((t - 0.82) / 0.18);
      if (t >= 1) { mode = 'hold'; elapsed = 0; growth = 1; }
      publish();
      return;
    }
    if (mode === 'hold') {
      applyCamera(1);
      pulse = 0.25 + Math.sin(clock * 3) * 0.12;
      skyAlpha = 1;
      growth = 1;
      cardAlpha = 1;
      // com a arte carregada, a colheitadeira entra logo (a musica de vitoria e
      // curta); sem ela, a cena termina como antes, depois da pausa
      const harvestReady = fieldArt?.ready && endCamera;
      if (harvestReady && elapsed >= .2) {
        const { width } = viewport();
        const span = width / endCamera.zoom;
        const half = harvesterSize().w * .55;
        harvest = { t: 0, x0: endCamera.x - half, x1: endCamera.x + span + half, coins: Number(report?.coinsEarned) || 0, shown: 0, nextPop: 0 };
        mode = 'harvest';
        elapsed = 0;
      } else if (!harvestReady && elapsed >= HOLD_SECONDS) {
        mode = 'done';
        elapsed = 0;
      }
      publish();
      return;
    }
    if (mode === 'harvest') {
      applyCamera(1);
      pulse = 0.25 + Math.sin(clock * 3) * 0.12;
      harvest.t = clamp(elapsed / FINALE_HARVEST_SECONDS);
      const k = harvestProgress();
      harvest.shown = Math.round(harvest.coins * k);
      if (k > 0 && k < 1 && elapsed >= harvest.nextPop && harvest.coins > 0) {
        harvest.nextPop = elapsed + .32;
        pops.push({ wx: harvestCut(), wy: collar.y - fieldHeight() * 1.2, life: 1.2, value: Math.max(1, Math.round(harvest.coins / 18)) });
      }
      if (harvest.t >= 1) {
        mode = 'done';
        elapsed = 0;
        harvest.shown = harvest.coins;
        onHarvested({ coins: harvest.coins });
      }
      publish();
      return;
    }
    // done: quadro final parado. Quem troca de fase é `maybeAdvanceCampaign`.
    applyCamera(1);
    pulse = 0.25 + Math.sin(clock * 3) * 0.12;
    skyAlpha = 1;
    growth = 1;
    cardAlpha = 1;
    publish();
  }

  // --- DESENHO ---------------------------------------------------------------

  // Desenho em src/render/systems: quem desenha so ve o que esta em `view`.
  const view = Object.freeze({ get state() { return state; }, get viewport() { return viewport; }, get mode() { return mode; }, get clock() { return clock; }, get report() { return report; }, get plantState() { return plantState; }, get fieldLevel() { return fieldLevel; }, get collar() { return collar; }, get endCamera() { return endCamera; }, get growth() { return growth; }, get skyAlpha() { return skyAlpha; }, get cardAlpha() { return cardAlpha; }, get harvest() { return harvest; }, get pops() { return pops; }, get clouds() { return clouds; }, get fieldArt() { return fieldArt; }, get CLOUD_SPAN() { return CLOUD_SPAN; }, get BEAN_PLANT_SCALE() { return BEAN_PLANT_SCALE; }, get FIELD_ROW() { return FIELD_ROW; }, get fieldHeight() { return fieldHeight; }, get harvesterX() { return harvesterX; }, get harvesterSize() { return harvesterSize; }, get harvestCut() { return harvestCut; } });
  function renderWorldLayer(ctx) {
    return renderPhaseFinaleWorldLayer(ctx, view);
  }
  function renderOverlay(ctx) {
    return renderPhaseFinaleOverlay(ctx, view);
  }

  // altura da fileira da frente, em unidades de mundo (acompanha o enquadramento)
  function fieldHeight() {
    const { height } = viewport();
    return (height / (endCamera?.zoom || 1)) * .13;
  }
  // posicao da colheitadeira (centro) e da plataforma de corte
  function harvesterX() {
    if (!harvest) return -Infinity;
    const e = smooth(harvest.t);
    return harvest.x0 + (harvest.x1 - harvest.x0) * e;
  }
  function harvesterSize() {
    const img = fieldArt?.harvester;
    const h = fieldHeight() * 1.6;
    return { w: img ? h * img.naturalWidth / img.naturalHeight : h * 1.8, h };
  }
  function harvestCut() { return harvesterX() + harvesterSize().w * .45; }
  // fracao da lavoura visivel ja colhida (para as moedas)
  function harvestProgress() {
    if (!harvest || !endCamera) return 0;
    const { width } = viewport();
    const span = width / endCamera.zoom;
    return clamp((harvestCut() - endCamera.x) / span);
  }

  return {
    begin,
    update,
    renderWorldLayer,
    renderOverlay,
    view,
    reset,
    clear: reset,
    get active() { return mode !== 'idle'; },
    get mode() { return mode; },
    get plantState() { return plantState; },
    get fieldLevel() { return fieldLevel; },
    get growth() { return growth; },
    get harvesting() { return mode === 'harvest'; },
    get cardAlpha() { return cardAlpha; },
    get pulse() { return pulse; },
    get celebrationSeconds() { return celebrateSeconds; },
    get celebrationStartedAt() { return celebratedFrom; },
    get startCamera() { return startCamera ? { ...startCamera } : null; },
    get endCamera() { return endCamera ? { ...endCamera } : null; },
  };
}
