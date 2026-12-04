import { beanPlantStemPath } from '../render/bean-plant-visual.js';
import { generateLevel, auditTraversableRoute } from './generator.js';
import { generateCampaignEncounters } from './campaign-encounters.js';
import { generateUnderdevelopedNitrogenRoots } from './nitrogen-root.js';
import {
  generateAzospirillumRootLadders,
} from './azospirillum-root-growth.js';
import { ensureOrganismsBeforeRouteGates } from './route-gate-supply.js';
import { createCampaignObjectiveEvaluator } from './campaign-objectives.js';
import { applyPhaseOneVerticalSlice, createFixedBlockRuntime } from './phase-one-vertical-slice.js';
import { applySignatureChallenge } from './signature-challenge.js';
import {
  createRouteAnchorRegistry,
  recordRouteGeometryStage,
} from './route-geometry.js';
import { applyPhaseFourMycorrhizaIntro } from './phase-four-mycorrhiza-intro.js';
import { applyPhaseFiveTutorialEncounters, applyPhaseFiveTutorialGeometry } from './phase-five-tutorial.js';
import { applyPhaseSixTutorialEncounters, applyPhaseSixTutorialGeometry } from './phase-six-tutorial.js';
import {
  applyPhaseSevenPhosphateGeometry,
  createPhosphateDepositAt,
  finalizePhosphateStockCapacity,
} from './phosphate-solubilization.js';
import { createPhaseTenOptionalDetour } from './optional-detour-composer.js';
import { createPhaseTenTopologyDetour } from './optional-detour-topology-synthesizer.js';
import { validateOptionalDetour } from './optional-detour-validator.js';
import { getNitrogenAvailability } from './nitrogen-availability.js';
import {
  AZOSPIRILLUM_ROOT_LADDER_DEFAULTS,
  campaignManifest,
  getPhaseManifest,
} from './campaign-manifest.js';
import { applyPhaseLabResources } from './phase-lab-config.js';
import { createPhaseLabSession } from './phase-lab.js';
import { updateContextPanel } from './hud-context.js';
import { computeEcologicalScore } from './ecological-score.js';
import { GIANT_WORM } from './giant-worm-event.js';
import { JETPACK_CONFIG, jetpackRechargeBonuses } from '../player-jetpack.js';
import { initPlayerTuning } from '../render/player-skin-tuning.js';
import { createSimulator } from './simulator.js';
import { createGameAudio } from '../game-audio.js';
import { createBiologicalAudio } from './biological-audio.js';
import {
  biologicalGroupsForProgress,
  VICTORY_AUDIO_FALLBACK_SECONDS,
} from '../audio-manifest.js';
import {
  advanceGameplayFrame,
  createTutorialInputGate,
} from './tutorial-pause.js';
import { createRenderer } from '../render/renderer.js';
import { createLayerSwitch, read25DPreference } from '../../experimental/2_5d/gl/layer-switch.js';
import { createFrameProfiler, readProfilePreference } from '../../experimental/2_5d/gl/frame-profiler.js';
import { createHitchLog, readHitchPreference } from '../render/hitch-log.js';
import { organismSprites } from '../render/organism-sprites.js';
import { BIOLOGICAL_PARALLAX_KEY } from '../render/rhizosphere-parallax.js';
import { exudateDropletState } from '../render/exudate-bud.js';
import { createPlatformVisuals } from '../render/platform-visuals.js';
import { createRhizosphereLighting, readLightingPreference } from '../render/rhizosphere-lighting.js';
import { createCameraView } from './camera-view.js';
import { arrivalTourSeen, createArrivalTour } from './arrival-tour.js';
import { buildPhaseScoreReport } from './phase-score.js';
import { createPhaseResultPanel } from './phase-result-panel.js';
import { createFarmView } from '../farm/farm-view.js';
import { collectHarvests, harvestIdFor, loadFarm, pendingCoins, registerHarvest, saveFarm } from '../farm/farm-state.js';
import { createResponsiveCanvas } from './responsive-canvas.js';
import { getPrimaryTraversalPlatforms } from './traversal-route.js';
import {
  ROUTE_GATE_KINDS,
  ROUTE_GATE_REQUIRED_ABILITY,
  ROUTE_GATE_REQUIRED_ORGANISM,
} from './phase-vertical-plan.js';
import { synchronizeWorldBounds } from './world-bounds.js';
import { validateAndRepairAzospirillumGates } from './azospirillum-gate-integrity.js';
import { createRhizoctoniaControl } from './rhizoctonia-control.js';
import { createTrichodermaMeloidogyneControl } from './trichoderma-meloidogyne-control.js';
import { createTrichodermaRhizoctoniaControl } from './trichoderma-rhizoctonia-control.js';
import { createRalstoniaVascularWilt } from './ralstonia-vascular-wilt.js';
import { prepareRalstoniaTeachingEncounters } from './ralstonia-teaching.js';
import { preparePathogenFocusRooms } from './pathogen-focus-rooms.js';
import { narrate } from './narrator.js';
import { createPauseMenu } from './pause-menu.js';
import { FEATURE_LABELS, NARRATION } from './narration-catalog.js';
import { drawWorldLabel } from '../render/world-label.js';
import {
  createPathogenArrival,
  PATHOGEN_ARRIVAL_DEFAULTS,
} from './pathogen-arrival.js';
import { createPhaseFinale, FINALE_HARVEST_SECONDS, phaseFinaleSeconds } from './phase-finale.js';
import { rhizosphereSurfaceY } from '../render/rhizosphere-geometry.js';
import { GEOMETRY_ENABLED } from '../render/geometry-preference.js';
import { physicsVfx } from '../render/physics-vfx-director.js';
import { inhibitionHalo } from '../render/inhibition-halo.js';
import { drawContactShadow } from '../render/contact-shadow.js';
import { drawThreatRadar } from '../render/threat-radar.js';
import { installLowTunnels, lowTunnelDiagnostics } from './low-tunnels.js';
const coarsePointerQuery = window.matchMedia?.('(pointer: coarse)');
import { FINAL_ROOT_MAIN_LOCAL, FINAL_ROOT_BRANCHES_LOCAL, FINAL_ROOT_SCALE, FINAL_ROOT_COLLAR_OFFSET } from '../render/final-root-visual.js';
import { celebrationCycleSeconds, resolvePlayerSkin } from '../render/player-skins.js';
import { drawCalmGrade2D } from '../render/calm-grade-2d.js';
import { drawCalmSparkles } from '../render/calm-motes.js';
import {
  advanceCampaignPhase,
  advanceToExtraPhase,
  displayPhaseNumber,
  campaignPhaseSeed,
  // `campaignManifest` completo: o preload precisa da união das fases já
  // alcançadas, não só da atual.

  createCampaign,
  decorateCampaignLevel,
  prepareCampaignGeneration,
  recordPhaseResult,
  resetCampaign,
} from './campaign-progression.js';

const canvas = document.querySelector('canvas');
const responsiveCanvas = createResponsiveCanvas({ canvas, windowObject: window });
const ctx = canvas.getContext('2d');
// ?perfil=1: mede o custo de cada parte do quadro 2D (experimental)
const frameProfiler = createFrameProfiler(ctx, readProfilePreference(window.location));
// Registrador de engasgos (?engasgo=1): quadros lentos com o contexto do que
// estava acontecendo, para achar a causa em vez de adivinhar.
const hitchLog = createHitchLog({ enabled: readHitchPreference(window.location) });
// Folhas de organismo pedidas ja na abertura: quando a fase comecar, estao
// carregadas e sobem para a GPU na troca de fase, nao no primeiro desenho.
organismSprites.preload();
window.miguelitoPerfil = frameProfiler;
// EXPERIMENTAL (branch experimental/visual-2_5d): renderizador 2,5D em WebGL.
// So existe com ?render=25d na URL. Sem o parametro nada abaixo roda e o jogo
// desenha exatamente como na main. Com ele, o renderizador recebe um canvas
// "comutavel" para que fundo, terreno e efeitos possam ir a camadas separadas;
// o Three.js e carregado sob demanda e, se falhar, o 2D continua no comando.
const render25DRequested = read25DPreference(window.location);
// O comutador existe sempre: os Efeitos 2,5D podem ser ligados pelo menu a
// qualquer momento. Desligado, ele so repassa as chamadas ao contexto real.
const layerSwitch = createLayerSwitch(canvas);
let renderer25D = null;
let render25DActive = false;
const load25DRenderer = () => import('../../experimental/2_5d/gl/renderer-25d.js');
const debugDiv = document.getElementById('debug');
const missionDiv = document.getElementById('mission');
const phaseCardDiv = document.getElementById('phase-card');
const hudBar = document.getElementById('hud-bar');
const stockDiv = document.getElementById('hud-stock');
const alertsDiv = document.getElementById('hud-alerts');
const toastDiv = document.getElementById('toast');
// Texto e ◈ separados: o botão abre no GUIA o cartão que explica a mensagem.
const toastTextSpan = document.createElement('span');
toastTextSpan.className = 'toast-text';
const toastCardButton = document.createElement('button');
toastCardButton.type = 'button';
toastCardButton.className = 'toast-card';
toastCardButton.textContent = '\u25c8';
toastCardButton.setAttribute('aria-label', 'Abrir no GUIA');
toastCardButton.title = 'Abrir no GUIA';
toastCardButton.hidden = true;
toastDiv?.replaceChildren(toastTextSpan, toastCardButton);
for (const type of ['pointerdown', 'touchstart']) {
  // Não pode virar pulo nem desbloqueio de áudio no listener global.
  toastCardButton.addEventListener(type, event => event.stopPropagation(), { passive: true });
}
toastCardButton.addEventListener('click', event => {
  event.preventDefault();
  event.stopPropagation();
  const cardId = toastCardButton.dataset.cardId;
  if (cardId) window.miguelitoTutorial?.openCard?.(cardId);
  toastCardButton.blur();
});

// Icones do HUD. Desenhados em vez de emoji porque emoji muda de forma e de cor
// conforme o sistema, e aqui a cor carrega significado.
const HUD_ICONS = Object.freeze({
  soil: '<path d="M3 15c2-3 5-3 7-1s5 2 8-1v7H3z" fill="#b07a4a"/><path d="M3 15c2-3 5-3 7-1s5 2 8-1" stroke="#e0a86c" stroke-width="1.6" fill="none"/><circle cx="8" cy="18" r="1.2" fill="#7a5233"/><circle cx="14" cy="19" r="1" fill="#7a5233"/>',
  hope: '<path d="M12 21c0-5 2-8 6-10-1 5-3 8-6 10z" fill="#79e07f"/><path d="M12 21c0-5-2-8-6-10 1 5 3 8 6 10z" fill="#4fbf75"/><path d="M12 21V9" stroke="#adf5b4" stroke-width="1.5"/>',
  exudate: '<path d="M12 3c3.4 4.3 5.4 7.2 5.4 9.6A5.4 5.4 0 0 1 6.6 12.6C6.6 10.2 8.6 7.3 12 3z" fill="#5fd6c8"/><path d="M9.6 13.2a2.6 2.6 0 0 0 2.4 2.6" stroke="#d6fff8" stroke-width="1.3" fill="none"/>',
  microbe: '<ellipse cx="12" cy="12" rx="6.4" ry="4.2" transform="rotate(-24 12 12)" fill="#6ce7df"/><path d="M5 17c-1.6 1-2.4 2-2.6 3M19 7c1.6-1 2.4-2 2.6-3" stroke="#9ff6ee" stroke-width="1.4" fill="none"/><circle cx="10.4" cy="11" r="1.1" fill="#093b3a"/>',
  phosphate: '<path d="m12 3 7 4.5v9L12 21l-7-4.5v-9z" fill="#c9a5ff"/><path d="m12 3 7 4.5v9L12 21l-7-4.5v-9z" stroke="#e6d4ff" stroke-width="1.2" fill="none"/><text x="12" y="15" font-size="8" font-weight="800" text-anchor="middle" fill="#3a1f63">P</text>',
});

// Diagnostico do sprite no painel de debug (Tab). Existe porque "a animacao nao
// apareceu" tem duas causas muito diferentes — a regra de estado nao disparou,
// ou disparou e a folha nao estava pronta e caiu no fallback — e olhando a tela
// as duas sao identicas. Esta linha separa as duas sem precisar de tentativa e
// erro.
// Linha de audio no painel do Tab. Separa "nao desbloqueou ainda" de "esta
// mudo" de "o arquivo falhou" — tres causas que na tela soam identicas.
function audioDiagnostico() {
  const info = gameAudio.debugSnapshot();
  if (!info.available) return 'Áudio: indisponível neste navegador';
  const ambientes = info.ambienceLayers.length
    ? info.ambienceLayers.map(id => id.replace('ambience', '').toLowerCase()).join('/')
    : 'nenhum';
  const proxima = info.nextDropIn === null
    ? 'tocando'
    : `${info.nextDropIn.toFixed(1)} s`;
  return `Áudio: ${info.unlocked ? 'unlocked' : 'locked'} · ${info.contextState}`
    + `${info.muted ? ' · MUDO' : ''} · ${info.musicTrackId || '—'}`
    + `${info.crossfadingTo ? ` → ${info.crossfadingTo}` : ''}`
    + `\nAmbientes: ${ambientes} · rootFlow ${Math.round(info.internalRootFlow * 1000) / 10}%`
    + `\nGota: ${info.currentDrop || '—'} · próxima em ${proxima}`
    + `\nÚltimo FX: ${info.lastFx || '—'}`
    + `\n${biologicalDiagnostico()}`
    + `${info.errors.length ? `\nErros: ${info.errors.slice(-2).join(' | ')}` : ''}`;
}

// Painel dos processos biológicos (Pacote 04). "Não ouvi o biofilme" tem causas
// muito diferentes — o loop nem começou, começou e foi despejado pelo limite de
// vozes, ou está tocando longe demais para ser audível — e na tela as três são
// idênticas. Aqui elas se separam.
function biologicalDiagnostico() {
  const bio = biologicalAudio.debugSnapshot();
  if (!bio.available) return 'Biológico: indisponível';
  const linhas = bio.loops.map(loop => (
    `  ${loop.instanceKey} · ${loop.trackId}`
    + ` · ganho ${loop.gain.toFixed(3)} · pan ${loop.pan >= 0 ? '+' : ''}${loop.pan.toFixed(2)}`
    + ` · rate ${loop.rate.toFixed(2)} · prio ${loop.priority} · ${Math.round(loop.distance)}px`
    + `${loop.paused ? ' · PAUSADO' : ''}${loop.pending ? ' · aguardando buffer' : ''}`
  ));
  return `Biológico: ${bio.activeLoopCount}/${bio.maximumLoopCount} loops`
    + ` (${bio.pendingLoopCount} pendentes) · último ${bio.lastEffect || '—'}`
    + `\nBuffers: ${bio.buffersLoaded} prontos / ${bio.buffersPending} carregando`
    + ` · cooldown bloqueou ${bio.blockedByCooldown} · distância rejeitou ${bio.rejectedByDistance}`
    + (linhas.length ? `\n${linhas.join('\n')}` : '');
}

function spriteDiagnostico() {
  const skin = renderer?.playerSkin;
  if (!skin) return 'Sprite: —';
  if (skin.id === 'astronaut') return 'Sprite: astronauta (desenhado)';
  const info = skin.debug();
  if (!info) return `Sprite: ${skin.id} (sem folhas)`;
  const prontas = info.folhas.filter(folha => folha.ready).map(folha => folha.name);
  const falharam = info.folhas.filter(folha => folha.failed).map(folha => folha.name);
  return `Sprite: ${skin.id} | pedido ${info.pedido || '—'} → desenhado ${info.desenhado || '—'}`
    + `${info.caiuNoFallback ? ' [FALLBACK]' : ''}`
    + `\nFolhas prontas: ${prontas.join(',') || 'nenhuma'}`
    + `${falharam.length ? ` | FALHARAM: ${falharam.join(',')}` : ''}`;
}

function hudIcon(name) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${HUD_ICONS[name] || ''}</svg>`;
}

// Retrato do organismo selecionado: o primeiro quadro do mesmo sprite que anda
// no mundo. Com o nome flutuante removido depois da apresentação, é aqui que o
// jogador confere qual organismo o E vai inocular.
const ORGANISM_PORTRAITS = Object.freeze({
  rhizobium: { src: 'assets/organisms/rhizobium.png', sheetW: 3840, sheetH: 400, frameX: 0, frameW: 320 },
  azospirillum: { src: 'assets/organisms/azospirillum.png', sheetW: 3840, sheetH: 400, frameX: 0, frameW: 320 },
  pseudomonas: { src: 'assets/organisms/pseudomonas.png', sheetW: 7680, sheetH: 400, frameX: 0, frameW: 320 },
  trichoderma: { src: 'assets/organisms/trichoderma.png', sheetW: 3840, sheetH: 400, frameX: 0, frameW: 320 },
  myco: { src: 'assets/organisms/micorriza.png', sheetW: 7680, sheetH: 400, frameX: 0, frameW: 320 },
  bacillus: { src: 'assets/bacillus/bacillus.png', sheetW: 3660, sheetH: 104, frameX: 12, frameW: 63 },
});
const PORTRAIT_HEIGHT = 30;

function hudPortrait(type) {
  const portrait = ORGANISM_PORTRAITS[type];
  if (!portrait) return null;
  const scale = PORTRAIT_HEIGHT / portrait.sheetH;
  const width = Math.round(portrait.frameW * scale);
  return `<span class="icon portrait" aria-hidden="true" style="`
    + `width:${width}px;height:${PORTRAIT_HEIGHT}px;`
    + `background-image:url('${portrait.src}');`
    + `background-size:${Math.round(portrait.sheetW * scale)}px ${PORTRAIT_HEIGHT}px;`
    + `background-position:${-Math.round(portrait.frameX * scale)}px 0"></span>`;
}

function renderStockChips(chips) {
  if (!stockDiv) return;
  const markup = chips.map(chip => (
    `<div class="stock-chip${chip.kind === 'hand' ? ' hand' : ''}">`
    + ((chip.organism && hudPortrait(chip.organism)) || hudIcon(chip.icon))
    + `<div class="read"><span class="label">${chip.label}</span>`
    + `<span class="value">${chip.value}</span></div>`
    + (chip.key ? `<span class="key">${chip.key}</span>` : '')
    + (chip.swap ? `<span class="swap">${chip.swap}</span>` : '')
    + '</div>'
  )).join('');
  // Reescrever o HTML a cada quadro descarta a transicao e pesa; so troca
  // quando o conteudo muda mesmo.
  if (stockDiv.dataset.markup !== markup) {
    stockDiv.dataset.markup = markup;
    stockDiv.innerHTML = markup;
  }
}

function renderAlerts(alerts) {
  if (!alertsDiv) return;
  const markup = alerts
    .map(alert => `<div class="hud-alert${alert.grave ? ' grave' : ''}">${alert.text}</div>`)
    .join('');
  if (alertsDiv.dataset.markup !== markup) {
    alertsDiv.dataset.markup = markup;
    alertsDiv.innerHTML = markup;
  }
}

// Rotulos legiveis para o painel de objetivos: as condicoes do manifesto usam
// chaves tecnicas (ex.: opportunisticFungusVigor) que nao servem ao jogador.
const OBJECTIVE_LABELS = {
  activeMatureNoduleCount: 'Forme nódulos maduros fixando N₂',
  deployedExudateCount: 'Libere exsudatos na rizosfera',
  doubleJump: 'Domine o salto duplo (Azospirillum)',
  dash: 'Domine o impulso (dash)',
  ecologicalScore: 'Deixe o solo saudável e equilibrado',
  functionalBiofilmCount: 'Forme um biofilme funcional',
  functionalMycorrhizaPathCount: 'Estabeleça uma ponte micorrízica',
  performedDashCount: 'Use o Dash nesta tentativa',
  performedDoubleJumpCount: 'Execute um salto duplo nesta tentativa',
  mycorrhizalPhosphateTransported: 'Transporte fósforo pela micorriza',
  neutralizedEggMassCount: 'Neutralize uma massa de ovos de Meloidogyne',
  opportunisticFungusVigor: 'Reduza o vigor do fungo oportunista',
  controlledOpportunisticFungusCount: 'Reduza e mantenha o vigor de um fungo oportunista sob controle',
  preservedRootCount: 'Mantenha saudável uma raiz atacada pela Meloidogyne',
  pseudomonasIronReserve: 'Acumule reserva de ferro (Pseudomonas)',
  reachedFinalRoot: 'Alcance a raiz final',
  preventedRalstoniaEntryCount: 'Impeça uma entrada de Ralstonia no xilema',
  containedVascularRalstoniaCount: 'Contenha uma infecção que já alcançou os vasos',
  activeCriticalRalstoniaCount: 'Chegue à raiz final sem murcha crítica ativa',
  blockedRalstoniaSpreadCount: 'Bloqueie uma disseminação para outra raiz',
  succeededRalstoniaSpreadCount: 'Impeça que a Ralstonia alcance uma segunda raiz',
  unresolvedRalstoniaSpreadCount: 'Mantenha os focos secundários sob controle',
  averageVascularTransport: 'Preserve o transporte vascular',
  preservedVascularRootCount: 'Preserve raízes com transporte funcional',
  recoveredRootCount: 'Recupere uma raiz danificada',
  neutralizedRhizoctoniaCount: 'Neutralize dois focos de Rhizoctonia com Trichoderma',
  rootPhosphateStock: 'Entregue fósforo à raiz-alvo',
  solubilizedPhosphateDepositCount: 'Solubilize o depósito de fosfato',
  totalFixationRate: 'Ative a fixação de nitrogênio',
  visibleLateralRootCount: 'Induza raízes laterais (Azospirillum)',
  mandatoryAzospirillumChallengeDeveloped: 'Amadureça a raiz lateral obrigatória (Azospirillum)',
  mandatoryAzospirillumChallengeTraversed: 'Suba pela raiz lateral até o bloco alto',
};

function objectiveLabel(req) {
  return OBJECTIVE_LABELS[req.key] || req.description || req.key;
}

// Telemetria da Propulsao da Rizosfera — no painel de debug existente (Tab), sem
// criar painel novo nem poluir o HUD.
function jetpackDebug(sim) {
  const player = sim.state.player;
  if (!player?.canJetpack) return '\nPropulsão: bloqueada nesta fase';
  const root = player.jetpackRechargeRoot;
  const bonuses = root
    ? jetpackRechargeBonuses({
        root, state: sim.state, systems: { inoculants: sim.beneficialInoculants },
      })
    : { rhizobium: 0, azospirillum: 0, mycorrhiza: 0, bacillus: 0, pseudomonas: 0 };
  const healthPercent = root ? Math.round(clamp(root.rootHealth ?? 1, 0, 1) * 100) : null;
  const pct = value => `${Math.round(value * 100)}%`;
  return `\nPropulsão: desbloqueada ✓ · ${player.jetpackActive ? 'ATIVA' : 'inativa'}`
    + ` · energia ${pct(player.jetpackEnergy)} · teto da raiz ${pct(player.jetpackRechargeCap)}`
    + ` · ${player.jetpackLockedUntilGround ? 'BLOQUEADA até pousar' : 'liberada'}`
    + `\nRecarga: raiz ${root ? `logicIndex ${root.logicIndex} (saúde ${healthPercent}%)` : '—'}`
    + ` · conexão ${player.jetpackConnectionTime.toFixed(2)}s/${JETPACK_CONFIG.connectionDelaySeconds}s`
    + ` · multiplicador ${player.jetpackRechargeMultiplier.toFixed(2)}×`
    + ` [Rhizobium +${bonuses.rhizobium.toFixed(2)} · Azo +${bonuses.azospirillum.toFixed(2)}`
    + ` · AM +${bonuses.mycorrhiza.toFixed(2)} · Bacillus +${bonuses.bacillus.toFixed(2)}`
    + ` · Pseudomonas +${bonuses.pseudomonas.toFixed(2)}]`
    + `\nVelocidade: vy ${Math.round(player.vy)} · vx ${Math.round(player.vx)}`;
}

// Telemetria da prova obrigatoria de Azospirillum — so no painel de debug (Tab),
// sem poluir o HUD normal. Serve para conferir, em qualquer seed, se a prova esta
// posicionada e dimensionada como deveria.
function azospirillumChallengeDebug(sim) {
  const challenge = sim.state.level.azospirillumChallenge;
  const renewable = sim.renewableExudates;
  if (!challenge) return '';
  const mandatoryLadder = (sim.state.level.azospirillumRootLadders || [])
    .find(ladder => ladder.mandatoryChallenge) || null;
  const actualReach = mandatoryLadder
    ? Math.round(challenge.hostPlatform.y - mandatoryLadder.endY)
    : 0;
  const nextInterval = renewable?.nextIntervalEstimate;
  return `\nDesafio Azo (obrigatório): host ${challenge.hostLogicIndex} → alvo ${challenge.targetLogicIndex}`
    + ` · ${challenge.interveningCount} blocos no meio (${challenge.interveningSoilCount} de solo)`
    + ` · subida ${challenge.rise}px`
    + ` · alcance exigido ${challenge.requiredReach}px / atual ${actualReach}px`
    + ` · sem escada: inalcançável ✓ / com escada: alcançável ✓`
    + ` · desenvolvido ${challenge.developed ? '✓' : '—'} / atravessado ${challenge.traversed ? '✓' : '—'}`
    + `\nExsudatos renováveis: ${renewable?.activeCount ?? 0} ativos`
    + ` · próximo em ${Number.isFinite(nextInterval) ? `${Math.max(0, nextInterval).toFixed(1)}s` : '—'}`
    + ` · emergência ${renewable?.emergencyActive ? 'ativa' : '—'}`;
}

function traversalEncounterDebug(level) {
  const details = level?.traversalEncounterStats?.details || [];
  if (!details.length) return '';
  const number = value => Number.isFinite(value) ? Math.round(value) : 0;
  return details.map(detail => (
    `\nRota ${detail.templateId} #${detail.logicIndex}: `
    + `${detail.primaryBlockCount ?? '-'} baixos / ${detail.optionalBlockCount ?? '-'} altos`
    + ` | tela ref ${number(detail.referenceScreenWorldWidth)}px`
    + ` | ${detail.encounterScreenCount ?? '-'} telas`
    + ` | span ${number(detail.encounterSpan ?? detail.horizontalSpan)}px`
    + ` | abre/aberta/fecha ${number(detail.openingSpan)}/${number(detail.openRouteSpan)}/${number(detail.closingSpan)}px`
    + ` | separacao ${number(detail.maximumSeparation ?? detail.maximumVerticalSeparation)}px`
    + ` | comprimento ${number(detail.safeRouteLength ?? detail.primaryRouteLength)}/${number(detail.hardRouteLength ?? detail.optionalRouteLength)}px`
    + ` | vao medio ${number(detail.primaryAverageGap)}/${number(detail.optionalAverageGap)}px`
    + ` | desnivel medio ${number(detail.primaryAverageVerticalDelta)}/${number(detail.optionalAverageVerticalDelta)}px`
    + ` | arestas avancadas ${detail.advancedCentralEdgeCount ?? 0}`
    + ` | refinamentos ${detail.safeRefinementCount ?? 0}/${detail.hardRefinementCount ?? 0}`
    + ` | geometria Y ${number(detail.geometryMinY)}..${number(detail.geometryMaxY)}`
    + ` | mundo Y ${number(level.worldTopY)}..${number(level.worldBottomY)}`
    + ` | rotas ${detail.primaryValidation || 'OK'}/${detail.optionalValidation || 'OK'}`
    + ` | fisica ${detail.physicalValidation === false ? 'FALHOU' : 'OK'}`
  )).join('');
}

function optionalDetourDebug(level) {
  const detours = level?.optionalDetours || [];
  if (!detours.length) return '';
  return detours.map(detour => {
    const validation = detour.validation || {};
    const movement = validation.movement || {};
    const moduleCounts = Object.entries(validation.platformsByModule || {})
      .map(([moduleId, count]) => `${moduleId}:${count}`)
      .join(', ');
    const phosphate = validation.phosphateGate || {};
    return `\nDesvio opcional ${detour.id}: chunks ${detour.startLogicIndex}->${detour.endLogicIndex}`
      + ` | candidatos ${detour.candidateCount ?? 0}`
      + ` | escolhido ${detour.candidateId || '-'}`
      + ` | score ${Number(detour.candidateSoftScore || 0).toFixed(1)}`
      + ` | avisos ${(detour.candidateSoftWarnings || []).join(',') || '-'}`
      + ` | ${detour.targetScreenCount} telas / span ${Math.round(detour.actualWorldSpan)}px`
      + `\n  entrada x/y ${Math.round(detour.accessLandingX)}/${Math.round(detour.accessLandingY)}`
      + ` | avanço ${Math.round(detour.accessHorizontalAdvance)}px`
      + ` | subida ${Math.round(detour.accessVerticalRise)}px`
      + ` | cruzeiro y ${Math.round(detour.cruiseLaneY)}`
      + `\n  transição ${Math.round(detour.transitionWorldSpan)}px`
      + ` / ${detour.transitionPlatformCount} plataformas`
      + ` | movimento ${detour.movementPlatformCount}`
      + ` | principal ${detour.primaryProfile || '-'}`
      + ` | macro ${detour.hardMacroProfile || detour.cruiseProfileId || '-'}`
      + ` | transição ${detour.transitionFamilyId || '-'}`
      + `\n  Y ${(movement.ySequence || []).map(value => Math.round(value)).join(' -> ') || '-'}`
      + ` | amplitude ${Math.round(movement.hardVerticalAmplitude || 0)}px`
      + ` | sobe/desce ${movement.hardClimbCount || 0}/${movement.hardDropCount || 0}`
      + ` | separação ${Math.round(detour.minimumPreRejoinSeparation || 0)}px`
      + ` convergências=${detour.prematureConvergenceCount || 0}`
      + ` | arestas=${movement.everyEdgeValid ? 'OK' : 'FALHOU'}`
      + ` combo-only=${movement.comboOnlyEdgeCount || 0}`
      + ` invalidas=${movement.invalidEdgeCount || 0}`
      + ` | visível 1x=${detour.accessVisibleAtZoom1 ? 'sim' : 'não'}`
      + ` 1.45x=${detour.accessVisibleAtZoom145 ? 'sim' : 'não'}`
      + ` | ${detour.accessModuleId} -> ${(detour.challengeModuleIds || []).join(',')} -> ${detour.exitModuleId}`
      + ` | ${detour.optionalPlatformIds.length} plataformas [${moduleCounts || '-'}]`
      + `\n  B2 sequencia=${detour.selectedSequenceId || '-'}`
      + ` slots=${(detour.slotAllocation?.slots || []).map(slot => (
        `${slot.slotIndex}:${slot.moduleId}:${Math.round(slot.allocatedSpan)}`
      )).join('|') || '-'}`
      + ` fosfato=${detour.phosphateVariant || '-'}`
      + `/${detour.phosphatePositionClass || '-'}`
      + ` movimento=${detour.structuralSignature?.movementModuleCount ?? 0}`
      + ` span=${Math.round(detour.phosphateGateSpan || 0)}`
      + ` conectores=${detour.connectorPlatformIds?.length || 0}`
      + ` deposito=${detour.phosphateDepositId || '-'}:${detour.phosphateDepositInitialState || '-'}`
      + ` bacillus=${detour.bacillusColonyId || '-'}`
      + ` fallback=${detour.compositionFallback ? 'sim' : 'nao'}`
      + ` motivo=${detour.compositionFallbackReason || '-'}`
      + ` | gate deposito=${phosphate.depositExists ? 'sim' : 'nao'}`
      + ` bacillus=${phosphate.bacillusExists ? 'sim' : 'nao'}`
      + ` | clearance ${validation.clearanceViolations?.length || 0}`
      + ` | hash ${validation.primaryRouteGeometryHashBefore || detour.primaryRouteGeometryHashBefore}`
      + `/${validation.primaryRouteGeometryHashAfter || detour.primaryRouteGeometryHashAfter}`
      + ` ${validation.primaryRouteGeometryUnchanged ? 'OK' : 'FALHOU'}`
      + ` | torre suprimida=${detour.towerSuppressedForOptionalDetourPlaytest ? 'sim' : 'não'}`
      + ` | validacao ${validation.valid ? 'OK' : (validation.failures || []).join(',')}`;
  }).join('');
}

// Painel do §21. Só o modo T1 o produz; o CP2 continua com `optionalDetourDebug`.
// Painel do T3. O fallback precisa ser BARULHENTO: se um bug fizer o plano
// falhar sempre, o jogo continua rodando e a fase clássica passa por
// "variedade" — degradação silenciosa. Aqui ela aparece.
function phaseSilhouetteDebug(level) {
  if (!level?.verticalPlanRequested) return '';
  const plan = level.verticalPlan;
  if (!plan) {
    const violations = level.verticalPlanViolations || [];
    return `\nSILHUETA DA FASE: FALLBACK (fase classica)`
      + `\n  motivo: ${violations.join(', ') || 'plano nao gerado'}`;
  }
  // Os TRES tipos de portao no mesmo painel: foi a ausencia dessa visao que
  // deixou passar uma rodada inteira so com Azospirillum.
  const gates = level.routeGates || [];
  const ladderOf = gate => (level.azospirillumRootLadders || [])
    .find(ladder => ladder.ascentGateId === gate.id || ladder.host === gate.host) || null;
  const stateOf = gate => {
    if (gate.kind === 'azospirillumAscent') {
      const ladder = ladderOf(gate);
      if (!ladder) return 'SEM ESCADA';
      if (ladder.reachedDestination) return 'escada no bloco';
      if (ladder.runtime) {
        return `raiz lateral ${Math.round(ladder.reach || 0)}/${Math.round(ladder.capacityReach || 0)}px`
          + (ladder.colony ? '' : ' (sem colonia)');
      }
      if (ladder.developed) return 'escada madura';
      return ladder.progress > 0
        ? `escada ${Math.round(ladder.progress * 100)}%${ladder.paused ? ' pausada' : ''}`
        : 'aguarda inoculacao';
    }
    if (gate.kind === 'mycorrhizaBridge') {
      const bridge = (level.mycorrhizaStructures || [])
        .find(structure => structure.source === gate.host || structure.sourcePlatform === gate.host);
      return bridge ? (bridge.mature ? 'ponte madura' : 'ponte crescendo') : 'aguarda ponte AM';
    }
    if (gate.kind === 'nitrogenRootGate') {
      const root = (level.nitrogenRoots || [])
        .find(entry => entry.targetPlatform === gate.destination);
      if (!root) return 'SEM RAIZ';
      return root.developed ? 'raiz devolvida' : 'aguarda nodulo';
    }
    if (gate.skipped) return `PULADO: ${gate.skipped}`;
    return gate.deposit?.broken ? 'parede aberta' : 'aguarda pulso de P';
  };
  const label = { azospirillumAscent: 'AZO', mycorrhizaBridge: 'AM', phosphateWall: 'P', nitrogenRootGate: 'FBN' };
  const missing = ROUTE_GATE_KINDS
    .filter(kind => !campaign.unlocks?.[ROUTE_GATE_REQUIRED_ABILITY[kind]])
    .map(kind => label[kind]);
  const gateLine = gates.length
    ? `\n  PORTOES DA ROTA: ${gates.map(gate => (
        `c${gate.chunkIndex}/${label[gate.kind]}`
        + `${gate.kind === 'azospirillumAscent' ? `+${gate.rise}px` : ''}`
        + `${gate.kind === 'mycorrhizaBridge' ? `vao${gate.gap}px` : ''}`
        + `[${stateOf(gate)}]`
      )).join(' ')}`
    : `\n  PORTOES DA ROTA: nenhum`
      + `${missing.length ? ` — habilidades bloqueadas: ${missing.join('/')}` : ' (nenhuma zona serviu)'}`;
  // A FBN e o QUARTO desafio da rota principal, e ja funcionava antes destes
  // tres: `generateUnderdevelopedNitrogenRoots` remove a plataforma-alvo e so
  // o nodulo a devolve. Aparecia em 15 de 16 seeds e ninguem via, porque nao
  // estava no painel junto dos outros.
  const nitrogenLine = (level.nitrogenRoots || []).length
    ? `\n  PORTOES DE FBN: ${(level.nitrogenRoots || []).map(root => (
        `c${root.targetLogicIndex ?? root.hostLogicIndex}`
        + `/vao${Math.round(root.blockedGapWidth || 0)}px`
        + `[${root.developed ? 'raiz devolvida' : 'aguarda nodulo'}]`
      )).join(' ')}`
    : '\n  PORTOES DE FBN: nenhum';
  return `\nSILHUETA DA FASE: ${plan.familyId} (${plan.familyLabel})`
    + `\n  zonas: ${plan.zones.map(zone => `${zone.role}/${zone.verticalIntent}`).join(' > ')}`
    + `\n  chunks: ${plan.zones.map(zone => `${zone.fromChunk}-${zone.toChunk}`).join(' | ')}`
    + `\n  Y planejado: ${plan.zones.map(zone => zone.endY).join(' -> ')}`
    + ` | amplitude ${plan.verticalRange}px`
    + ` | subidas ${plan.climbZones} descidas ${plan.dropZones}`
    + gateLine
    + nitrogenLine;
}

function topologyDetourDebug(level) {
  const detour = (level?.optionalDetours || [])
    .find(entry => entry.implementationStage === 'T1');
  if (!detour) {
    if (!level?.optionalDetourTopologyMode) return '';
    const composition = level.optionalDetourComposition || {};
    return `\nTOPOLOGIA T1: nenhuma sintese aceita`
      + `\n  MOTIVOS: ${(composition.failureReasons || []).slice(0, 4).join(' / ') || '-'}`;
  }
  const signature = detour.structuralSignature || {};
  const silhouette = detour.silhouette || {};
  return `\nTOPOLOGIA: ${detour.topologyFamily} (${detour.topologyFamilyLabel})`
    + `\nZONAS: ${(signature.zoneRoles || []).join(' > ')}`
    + `\n  intencoes: ${(signature.zoneVerticalIntents || []).join(' > ')}`
    + `\n  plataformas/zona: ${(signature.platformCountPerZone || []).join('-')}`
    + `\nDESAFIO: ${detour.challengeId} (${detour.challengeFamily})`
    + `\nZONA DO DESAFIO: ${detour.challengeZoneId} | ${detour.challengePositionClass}`
    + `\nAMPLITUDE: ${silhouette.verticalRange}px`
    + ` | monotonia ${silhouette.monotonicShare} | plano ${silhouette.flatShare}`
    + `\nSUBIDAS/DESCIDAS: ${silhouette.climbCount}/${silhouette.dropCount}`
    + `\nTENTATIVAS: topologias ${detour.topologyAttempts}`
    + ` | atribuicoes ${detour.challengeAssignmentAttempts}`
    + ` | sinteses ${detour.geometryAttempts}`
    + ` | falhas ${detour.failureReasons?.length || 0}`
    + `\nDROP REJOIN: ${detour.dropRejoinDirect ? 'queda direta' : 'INDIRETA'}`
    + ` | plataformas no corredor ${detour.dropRejoinPlatformCount}`
    + ` | corredor ${detour.dropCorridorSpan}px`
    + `\nSEPARACAO MINIMA DA ROTA FACIL: ${detour.minimumPrimaryClearance ?? '-'}px`
    + ` (contrato ${detour.primaryClearanceContract}px)`
    + ` | violacoes ${detour.primaryClearanceViolationCount}`
    + `\nASSINATURA: ${JSON.stringify(signature)}`
    + `\n  vaos: ${(detour.intentionalGaps || []).map(gap => gap.kind).join(',') || '-'}`
    + ` | conectores ${detour.connectorCount}`
    + ` | validacao ${detour.validation?.valid ? 'OK' : (detour.validation?.failures || []).join(',')}`;
}

// Um requisito com `displayMode: 'final-status'` nao e conquista acumulativa: e
// um STATUS que precisa valer no momento da conclusao. Mostra-lo verde no
// primeiro quadro (quando ainda nao existe nenhum foco) faz o jogador acreditar
// que ja cumpriu algo — foi exatamente a queixa "um objetivo ja vem concluido".
function finalStatusClass(condition, result) {
  // Disseminacao contida e o mesmo tipo de leitura da murcha critica: um STATUS
  // do agora, nao uma conquista. Neutro antes de a doenca comecar, estavel
  // enquanto não há ameaça pendente, vermelho quando o controle falta, verde
  // só no fim. Um secundário recuperado devolve o status estável.
  if (condition.key === 'unresolvedRalstoniaSpreadCount') {
    const passaram = Number(result?.actual) || 0;
    if (passaram > 0) return 'violated';
    if (levelData?.goal?.completed) return 'completed';
    return ralstoniaControl.challengeStarted ? 'stable' : 'pending-status';
  }
  if (condition.key !== 'activeCriticalRalstoniaCount') {
    return result?.passed ? 'stable' : 'violated';
  }
  const criticos = Number(result?.actual) || 0;
  if (criticos > 0) return 'violated';
  if (levelData?.goal?.completed) return 'completed';
  return ralstoniaControl.challengeStarted ? 'stable' : 'pending-status';
}

function finalStatusNote(condition, result) {
  if (condition.key === 'unresolvedRalstoniaSpreadCount') {
    const passaram = Number(result?.actual) || 0;
    if (passaram > 0) return `Focos sem controle ou propagações em trânsito: ${passaram}`;
    if (levelData?.goal?.completed) return 'Concluído com a propagação sob controle';
    if (!ralstoniaControl.challengeStarted) return '';
    const bloqueadas = ralstoniaControl.blockedSpreadCount || 0;
    const historico = ralstoniaControl.successfulSpreadCount || 0;
    return historico
      ? `Propagação controlada · histórico: ${historico}`
      : bloqueadas ? `${bloqueadas} disseminação(ões) bloqueada(s)` : 'Nenhuma propagação sem controle';
  }
  if (condition.key !== 'activeCriticalRalstoniaCount') return '';
  const criticos = Number(result?.actual) || 0;
  if (criticos > 0) return `Murcha crítica ativa: ${criticos}`;
  if (levelData?.goal?.completed) return 'Concluído sem murcha crítica';
  if (!ralstoniaControl.challengeStarted) return '';
  return 'Situação estável: nenhum foco crítico';
}

function renderObjectives(campaign, evaluator) {
  const listDiv = document.getElementById('objective-list');
  const finalTest = getPhaseManifest(campaign.phase)?.finalTest;
  
  if (!listDiv || !finalTest?.requires) {
    if (listDiv && listDiv.innerHTML !== '') listDiv.innerHTML = '';
    return;
  }

  const evaluation = evaluator.evaluate(finalTest.requires);
  let html = '';
  for (const [index, req] of finalTest.requires.entries()) {
    const isCompleted = evaluation.results[index]?.passed === true;
    const classe = req.displayMode === 'final-status'
      ? finalStatusClass(req, evaluation.results[index])
      : (isCompleted ? 'completed' : '');
    const nota = req.displayMode === 'final-status'
      ? finalStatusNote(req, evaluation.results[index])
      : '';
    html += `
      <div class="objective-item ${classe}">
        <div class="circle"></div>
        <div class="text">${objectiveLabel(req)}${nota ? `<span class="note">${nota}</span>` : ''}</div>
      </div>
    `;
  }
  
  if (listDiv.dataset.markup !== html) {
    listDiv.dataset.markup = html;
    listDiv.innerHTML = html;
  }

  if (!listDiv.dataset.touchInit) {
    listDiv.dataset.touchInit = 'true';
    listDiv.addEventListener('pointerdown', (e) => {
      const item = e.target.closest('.objective-item');
      if (item) {
        if (item._autoTimer) clearTimeout(item._autoTimer);
        item.classList.toggle('expanded');
        if (item.classList.contains('expanded')) {
          item._autoTimer = setTimeout(() => {
            item.classList.remove('expanded');
            item._autoTimer = null;
          }, 4000);
        }
      }
    });
  }

  const contextDiv = document.getElementById('hud-context');
  if (contextDiv && !contextDiv.dataset.touchInit) {
    contextDiv.dataset.touchInit = 'true';
    const toggleGauge = (e) => {
      const gauge = e.target.closest('.mobile-gauge-item');
      if (gauge && gauge.dataset.label) {
        const label = gauge.dataset.label;
        window._activeGauges = window._activeGauges || new Set();
        if (window._activeGauges.has(label)) {
          window._activeGauges.delete(label);
        } else {
          window._activeGauges.add(label);
          setTimeout(() => {
            if (window._activeGauges) window._activeGauges.delete(label);
          }, 4000);
        }
      }
    };
    contextDiv.addEventListener('pointerdown', toggleGauge);
    contextDiv.addEventListener('click', toggleGauge);
  }
}
const dashTouchButton = document.querySelector('[data-key="ShiftLeft"]');
const selectionTouchButton = document.querySelector('[data-key="ArrowDown"]');
// O propulsor deixou de ter botao proprio: agora e o MESMO botao de pulo. Toque
// curto pula, dois toques curtos dao salto duplo, segurar no ar aciona a
// Propulsao da Rizosfera. Depois do desbloqueio, o aro em volta do botao de pulo
// e o unico indicador de energia (nada de barra grande no HUD). Aqui so mudam
// CLASSES, o rotulo e a variavel CSS — o HTML do botao nunca e reescrito.
const jumpTouchButton = document.getElementById('touch-jump');
const jumpTouchLabel = jumpTouchButton?.querySelector('.touch-label');
let lastJetpackClass = '';
let lastJetpackRatio = -1;
let jumpButtonHasRing = false;
function updateJumpTouchButton(player) {
  if (!jumpTouchButton) return;
  const unlocked = Boolean(player?.canJetpack);
  // Antes do desbloqueio o botao e so PULO, sem aro de energia.
  if (unlocked !== jumpButtonHasRing) {
    jumpButtonHasRing = unlocked;
    jumpTouchButton.classList.toggle('jetpack', unlocked);
    if (jumpTouchLabel) jumpTouchLabel.textContent = unlocked ? 'PULO · SEGURE' : 'PULO';
    if (!unlocked) {
      jumpTouchButton.classList.remove(
        'jetpack-empty', 'jetpack-partial', 'jetpack-full', 'jetpack-active', 'jetpack-recharging',
      );
      lastJetpackClass = '';
      lastJetpackRatio = -1;
    }
  }
  if (!unlocked) return;

  const ratio = Math.max(0, Math.min(1, player.jetpackEnergy || 0));
  if (Math.abs(ratio - lastJetpackRatio) > .004) {
    jumpTouchButton.style.setProperty('--jetpack-ratio', ratio.toFixed(3));
    lastJetpackRatio = ratio;
  }
  const recharging = player.onGround
    && player.jetpackConnectionTime > 0
    && ratio < (player.jetpackRechargeCap || 0);
  const nextClass = player.jetpackActive ? 'jetpack-active'
    : recharging ? 'jetpack-recharging'
    : ratio <= 0 ? 'jetpack-empty'
    : ratio >= .999 ? 'jetpack-full'
    : 'jetpack-partial';
  if (nextClass === lastJetpackClass) return;
  jumpTouchButton.classList.remove(
    'jetpack-empty', 'jetpack-partial', 'jetpack-full', 'jetpack-active', 'jetpack-recharging',
  );
  jumpTouchButton.classList.add(nextClass);
  lastJetpackClass = nextClass;
}

let campaignStorage = null;
try { campaignStorage = window.sessionStorage; } catch (_) {}
// O ajuste do sprite vale em qualquer partida, nao so dentro do Phase Lab:
// precisa ser carregado antes de o renderizador desenhar o primeiro quadro.
initPlayerTuning((() => { try { return window.localStorage; } catch (_) { return null; } })());

const phaseLab = createPhaseLabSession({ windowObject: window });
if (phaseLab.enabled) campaignStorage = null;
const optionalDetourVariant =
  new URLSearchParams(window.location.search).get('v');

// O T1 é um modo NOVO e isolado. O CP2 continua chamando exatamente o
// compositor B2: os dois nunca compartilham resultado.
// T3: silhueta planejada da ROTA PRINCIPAL. Sem este modo, `generateLevel` roda
// exatamente como hoje — o fallback é a ausência do plano, não um segundo
// caminho a manter.
//
// Dois nomes para o mesmo modo, de propósito. O T1 é `optional-detour-topology-t1`
// e batizar o T3 só de `phase-topology-t3` quebrou a série: quem digitou
// `optional-detour-topology-t3` caiu FORA de qualquer modo de playtest, a
// supressão da torre antiga não aconteceu, e o `tower-safe-fall-01` reapareceu
// parecendo defeito novo. Um alias custa uma linha; o diagnóstico custou caro.
const PHASE_TOPOLOGY_VARIANTS = [
  'phase-topology-t3',
  'optional-detour-topology-t3',
];

// AGORA E O JOGO, nao mais um modo de playtest.
//
// A silhueta planejada, os quatro portoes da rota e o desvio topologico
// nasceram atras de `?v=` para poderem ser comparados com o que estava no ar.
// A comparacao acabou: eles passam a ser o comportamento PADRAO da fase 10.
//
// `?v=classic` continua entregando a geracao antiga, para quando for preciso
// olhar os dois lado a lado. Os nomes antigos seguem valendo — quem tiver um
// link salvo nao cai fora de modo nenhum, que foi exatamente o acidente do T3b.
const CLASSIC_PHASE_VARIANTS = ['classic', 'phase-classic'];
const phaseTopologyMode = !CLASSIC_PHASE_VARIANTS.includes(optionalDetourVariant);
// Diretor de salas (phase-director.js): padrao da fase 10. `?v=silhueta` volta
// ao plano vertical antigo (zonas longas) para comparar.
const phaseDirectorMode = phaseTopologyMode && optionalDetourVariant !== 'silhueta';

const optionalDetourTopologyMode =
  optionalDetourVariant === 'optional-detour-topology-t1'
  || phaseTopologyMode;

const optionalDetourPlaytestMode = [
  'optional-detour-cp1',
  'optional-detour-cp2',
].includes(optionalDetourVariant) || optionalDetourTopologyMode;
// PHASE_TOPOLOGY_VARIANTS continua exportando os nomes historicos para o painel
// de debug conseguir dizer que o link antigo e equivalente ao padrao de hoje.
void PHASE_TOPOLOGY_VARIANTS;

let sim = null;

// O controlador nasce ANTES do simulador e recebe getters preguiçosos: ele
// precisa ler `sim.state` durante o jogo, mas o simulador precisa recebê-lo na
// construção. Sem os getters isso seria dependência circular.
const gameAudio = createGameAudio({
  documentRef: document,
  windowRef: window,
  getState: () => sim?.state,
  getCampaign: () => campaign,
});
gameAudio.init();
if (hitchLog.enabled) {
  // anota no registrador de engasgos cada som disparado no quadro
  const originalPlayFx = gameAudio.playFx;
  gameAudio.playFx = (id, options) => { hitchLog.note(`som ${id}`); return originalPlayFx(id, options); };
}

// Gerenciador de loops dos processos biológicos. Usa o MESMO AudioContext do
// controlador (via `getAudioBridge`) — nunca cria um segundo.
const biologicalAudio = createBiologicalAudio({
  gameAudio,
  getState: () => sim?.state,
});

sim = createSimulator({
  audio: gameAudio,
  biologicalAudio,
  giantWorm: {
    storage: globalThis.localStorage || null,
    forceAt: (() => {
      try {
        const q = new URLSearchParams(window.location.search);
        return q.has('minhoca') ? Math.max(1, Number(q.get('minhoca')) || 8) : null;
      } catch { return null; }
    })(),
  },
});
const campaign = createCampaign(phaseLab.enabled ? phaseLab.config.seed : undefined, { storage: campaignStorage });
if (phaseLab.enabled) phaseLab.configureCampaign(campaign);
sim.state.campaign = campaign;
const cameraView = createCameraView({ canvas, state: sim.state });
// Chegada guiada (primeira campanha): a camera apresenta Miguelito, as
// plataformas, a zona necrotica, o zoom e a direcao. Congela o mundo como um
// cartao aberto; o cartao de boas-vindas so abre depois.
const arrivalTour = createArrivalTour({
  state: sim.state,
  canvas,
  cameraView,
  isTouch: () => Boolean(window.matchMedia?.('(pointer: coarse)').matches),
  playerFraming: zoomValue => playerFraming(zoomValue),
  // o balao so aparece depois que o cartao da fase ("Fase 1 ...") sai da tela
  ready: () => !document.getElementById('phase-card')?.classList.contains('show'),
  // O cartao de boas-vindas ("cartoes e GUIA") abre ANTES da chegada guiada
  // (startArrival); quando a camera volta da raiz principal, o jogo comeca.
  onClosed: () => {},
  onEnd: () => {
    for (const code of Object.keys(keys)) keys[code] = false;
    sim.setInputs({});
    // A zona necrotica foi apresentada aqui: o cartao entra no GUIA ja lido.
    window.miguelitoTutorial?.recordInGuide?.('hazard-necrotic-zone');
  },
});
window.miguelitoArrivalTour = arrivalTour;
window.addEventListener('miguelito:tutorial-reset', () => arrivalTour.reset());
// Pagina liberada num cartao ja lido: aviso curto com o ◈ para abrir.
window.addEventListener('miguelito:tutorial-guide-updated', event => {
  const { cardId, title } = event.detail || {};
  if (cardId && title) narrate(sim.state, 'guide.updated', { cardId, title });
});
window.miguelitoViewport = responsiveCanvas;
// A cinematica de fim de fase NAO tem mundo nem camera propria: ela assume a
// camera real (`cameraView.beginCinematic`) e acrescenta ao mundo da fase so o
// que ainda nao existia — superficie, ceu e o feijoeiro nascendo do colo da raiz
// final compartilhada. Miguelito continua sendo desenhado pelo renderizador
// normal, no lugar onde terminou a fase.
// Etapa da cinematica em que a comemoracao de particulas ja foi disparada.
let finaleVfxMode = 'idle';
// Estado do zoom do primeiro nodulo (ver updateNodulationShowcase).
const nodShow = { phase: 'idle', site: null, t: 0, from: null, back: 0, stalled: 0, after: 0 };
window.miguelitoPhysicsVfx = physicsVfx;
window.miguelitoHalo = inhibitionHalo;
const phaseFinale = createPhaseFinale({
  state: sim.state,
  cameraView,
  getViewport: () => ({ width: canvas.width, height: canvas.height }),
  // a colheitadeira terminou de colher o feijoal: a lavoura vira moeda
  onHarvested: () => {
    if (phaseLab.enabled || !campaign.harvest) return;
    const farm = loadFarm();
    const sold = collectHarvests(farm);
    saveFarm(farm);
    Object.assign(campaign.harvest, { sold: sold.coins, pending: 0, total: farm.coins });
  },
});
window.miguelitoPhaseFinale = phaseFinale;
// O ciclo da comemoracao sai da PROPRIA folha de sprite (8 quadros a 6 fps =
// 1,333 s). O afastamento nao pode comecar antes de ele terminar, e este numero
// nao pode viver duplicado aqui.
const celebrationSeconds = celebrationCycleSeconds(resolvePlayerSkin({
  locationLike: window.location,
  storage: (() => { try { return window.localStorage; } catch (_) { return null; } })(),
}));
// Os leitores de estado da fase (estoque, alertas, objetivos, painel de
// contexto) sao HTML por cima do canvas: ficariam flutuando sobre o ceu. Somem
// enquanto a cena roda e voltam sozinhos na fase seguinte.
let hudHiddenByFinale = false;
const rhizoctoniaControl = createRhizoctoniaControl({
  state: sim.state,
  entities: sim.entities,
  pseudomonas: sim.pseudomonasSiderophores,
});
// Read-only visual diagnostics share the controller used by the actual game.
// The test page never needs to substitute its simulation or growth rates.
sim.rhizoctoniaControl = rhizoctoniaControl;
const trichodermaMeloidogyneControl = createTrichodermaMeloidogyneControl({
  state: sim.state,
  entities: sim.entities,
  colonies: sim.trichodermaColonies,
  lifecycle: sim.meloidogyneLifecycle,
});
const trichodermaRhizoctoniaControl = createTrichodermaRhizoctoniaControl({
  state: sim.state,
  entities: sim.entities,
  colonies: sim.trichodermaColonies,
});
const ralstoniaControl = createRalstoniaVascularWilt({
  state: sim.state,
  entities: sim.entities,
  inoculants: sim.beneficialInoculants,
  pseudomonas: sim.pseudomonasSiderophores,
});
// Chegadas dinamicas de patogeno. Vive aqui, e nao no simulador, porque a
// Ralstonia e um sistema do app: o controlador precisa dos DOIS ciclos.
const pathogenArrival = createPathogenArrival({
  state: sim.state,
  systems: {
    meloidogyneLifecycle: sim.meloidogyneLifecycle,
    ralstoniaControl,
  },
});
window.miguelitoPathogenArrival = pathogenArrival;

const objectiveEvaluator = createCampaignObjectiveEvaluator({
  state: sim.state,
  systems: {
    gameplay: sim.gameplay,
    inoculants: sim.beneficialInoculants,
    pseudomonas: sim.pseudomonasSiderophores,
    opportunisticFungus: sim.opportunisticFungus,
    trichoderma: trichodermaRhizoctoniaControl,
    meloidogyneControl: trichodermaMeloidogyneControl,
    phosphate: sim.phosphateSolubilization,
    ralstonia: ralstoniaControl,
  },
});
const fixedBlockRuntime = createFixedBlockRuntime({
  state: sim.state,
  evaluator: objectiveEvaluator,
  entities: sim.entities,
  ecology: sim.ecology,
});
sim.goal.setCompletionGuard(() => {
  const finalTest = getPhaseManifest(campaign.phase)?.finalTest;
  if (!finalTest) return { passed: true };
  const conditions = (finalTest.requires || []).filter(condition => !(
    condition.type === 'worldState' && condition.key === 'reachedFinalRoot'
  ));
  if (!conditions.length) return { passed: true };
  const result = objectiveEvaluator.evaluate(conditions);
  return {
    passed: result.passed,
    message: campaign.phase === 9 ? ralstoniaControl.completionHint : campaign.phase === 5
      ? 'Falta ferro e controlar o fungo'
      : 'Faltam objetivos: veja a lista',
  };
});
let profile = null;
let seed = '';
let levelData = null;
let renderer = null;
let platformVisuals = null;
let lighting = null;
// Tela de título da cena de entrada (criada sob demanda em showTitleScreen).
let titleScreen = null;
// Luz e atmosfera: `?luz=0` desliga ao abrir; a tecla L alterna durante o jogo.
let lightingEnabled = readLightingPreference(window.location);
let biologicalParallaxEnabled = true;
// O console de telemetria e ferramenta de desenvolvimento, nao HUD de jogo:
// nasce ligado so dentro do Phase Lab. Fora dele continua acessivel pelo Tab
// (e pelo botao (i) no celular) para quando eu precisar dele numa partida real.
let showDebug = phaseLab.enabled;
debugDiv.classList.toggle('hidden', !showDebug);
let soundButtonUnlocked = false;
let lastTime = performance.now();
let lastToast = '';
let loopErrorCount = 0;
// Depois disso a falha e claramente permanente e insistir so gasta quadro.
const LOOP_ERROR_LIMIT = 240;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function installFinalGoal(level) {
  if (level.goal) return;
  const routePlatforms = getPrimaryTraversalPlatforms(level);
  const last = routePlatforms[routePlatforms.length - 1];
  const finalPlatform = {
    x: last.x + last.w + 78,
    y: clamp(last.y + 18, 300, 545),
    w: 340,
    h: 96,
    type: 'root',
    final: true,
    logicIndex: level.debugInfo.length,
  };
  level.platforms.push(finalPlatform);
  level.goal = {
    x: finalPlatform.x + finalPlatform.w - 92,
    y: finalPlatform.y - 132,
    radius: 78,
    completed: false,
  };
  level.endX = finalPlatform.x + finalPlatform.w + 150;
  level.cameraMaxX = Math.max(0, level.endX - 1000);
}

// Raiz onde a colônia de Bacillus carrega o pulso que abre a parede de
// fosfato. Tem de vir ANTES da parede e ter superfície: o jogador carrega ali e
// dispara depois. Uma raiz longe demais transforma o desafio numa caminhada, e
// por isso a busca para na terceira plataforma para trás.
const PHOSPHATE_CHARGER_MAXIMUM_LOOKBACK = 3;

function phosphateChargerPlatform(level, gate) {
  const route = getPrimaryTraversalPlatforms(level).filter(platform => (
    Number.isInteger(platform.logicIndex)
    && !platform.recovery
    && !platform.final
    && !platform.encounterInstanceId
    && !platform.ascentGate
    && !platform.bridgeGate
    && !platform.phosphateWallGate
    && platform.w >= 130
  ));
  const before = route.filter(platform => platform.logicIndex < gate.chunkIndex);
  if (!before.length) return null;
  const candidate = before[before.length - 1];
  return gate.chunkIndex - candidate.logicIndex <= PHOSPHATE_CHARGER_MAXIMUM_LOOKBACK
    ? candidate
    : null;
}

// Tipos de portao que a fase pode ABRIR de verdade. Dois filtros, nao um:
//
//   1. a habilidade tem de estar liberada na campanha;
//   2. o ORGANISMO tem de estar presente. No Phase Lab ele pode ser desmarcado
//      na caixa de selecao, e um portao sem o organismo que o abre e softlock.
//
// O segundo filtro faltava, e por isso o desafio aparecia mesmo com o Azo ou a
// micorriza desligados: minha regra sobrescrevia a do laboratorio, que e quem
// manda quando o laboratorio esta ligado.
function availableRouteGateKinds() {
  // Mesma convencao de `getRoamingDebutsAt`: uma LISTA restringe, mesmo vazia
  // (nenhum organismo, nenhum portao); a AUSENCIA de lista nao restringe nada.
  const selection = phaseLab.enabled ? phaseLab.config?.allowedOrganisms : null;
  const allowed = Array.isArray(selection) ? new Set(selection) : null;
  return ROUTE_GATE_KINDS.filter(kind => {
    // Habilidade `null` = nao existe desbloqueio para este tipo. E o caso da
    // FBN: nodular esta disponivel desde a fase 2. Tratar `null` como "nao
    // liberado" descartaria o portao silenciosamente no jogo, mesmo com ele
    // aparecendo em toda medicao feita chamando `generateLevel` direto.
    const ability = ROUTE_GATE_REQUIRED_ABILITY[kind];
    if (ability && !campaign.unlocks?.[ability]) return false;
    return !allowed || allowed.has(ROUTE_GATE_REQUIRED_ORGANISM[kind]);
  });
}

function prepareLevel() {
  profile = prepareCampaignGeneration(campaign);
  seed = campaignPhaseSeed(campaign);
  levelData = generateLevel(seed, {
    referenceScreenWorldWidth: canvas.width,
    referenceScreenWorldHeight: canvas.height,
    suppressTowerSafeFall: optionalDetourPlaytestMode && campaign.phase === 10,
    // Os portões de subida ficam condicionados à escada de Azospirillum: sem a
    // habilidade que os abre, um degrau 280 px acima é softlock, não desafio.
    // Cada tipo de portão só é pedido se a fase liberou a habilidade que o
    // abre. Sem isso o portão é softlock, não desafio — e é por isso que a
    // lista é montada a partir dos unlocks em vez de ser fixa.
    verticalPlan: phaseTopologyMode && !phaseDirectorMode && campaign.phase === 10
      ? { gateKinds: availableRouteGateKinds() }
      : false,
    director: phaseDirectorMode && campaign.phase === 10
      ? {
          gateKinds: availableRouteGateKinds(),
          abilities: {
            dash: Boolean(campaign.unlocks?.dash),
            // mesmo filtro do portao: habilidade + Bacillus liberado no laboratorio
            phosphateSolubilization: availableRouteGateKinds().includes('phosphateWall'),
          },
        }
      : null,
  });
  levelData.optionalDetourPlaytestMode = optionalDetourPlaytestMode;
  // Marca lida por `meloidogyne-lifecycle` e `ralstonia-vascular-wilt` no
  // reset: a contaminação ambiental chega pelo controlador. A fase 9 reserva
  // separadamente uma raiz já infectada para a lição de contenção.
  levelData.dynamicPathogenArrival = true;
  const traceGeometry = stage => (
    campaign.phase === 3 ? recordRouteGeometryStage(levelData, stage) : null
  );
  traceGeometry('generateLevel');
  applyPhaseFourMycorrhizaIntro(
    levelData,
    campaign.phase,
    getPhaseManifest(campaign.phase)?.mycorrhizaBridge,
  );
  // As geometrias autorais das fases 5 e 6 movem x/y/w/h das plataformas, mas nao
  // movem checkpoints/exsudatos/etc. presos a elas. Captura o vinculo ANTES
  // (quando ainda esta correto) e re-sincroniza DEPOIS, para as entidades
  // acompanharem a superficie nova em vez de guardarem coordenadas antigas — que
  // o anchor registry posterior capturaria como se fossem corretas. Sincroniza
  // apenas referencias ainda existentes; nao ressuscita entidades removidas.
  const phaseGeometryAnchors = createRouteAnchorRegistry(levelData);
  phaseGeometryAnchors.capture();
  applyPhaseFiveTutorialGeometry(levelData, campaign.phase);
  applyPhaseSixTutorialGeometry(levelData, campaign.phase);
  phaseGeometryAnchors.synchronize();
  levelData = decorateCampaignLevel(levelData, campaign, profile);
  applyPhaseOneVerticalSlice(levelData, campaign.phase);
  traceGeometry('decorateCampaignLevel');
  const routeAnchors = createRouteAnchorRegistry(levelData);
  routeAnchors.capture();
  // Garante que a mecanica-tema da fase seja necessaria ao menos uma vez.
  applySignatureChallenge(levelData, campaign.phase);
  traceGeometry('applySignatureChallenge');
  const optionalDetourAbilities = [
      ...(campaign.unlocks?.doubleJump ? ['doubleJump'] : []),
      ...(campaign.unlocks?.dash ? ['dash'] : []),
      ...(campaign.unlocks?.phosphateSolubilization
        ? ['phosphateSolubilization']
        : []),
      ...(campaign.unlocks?.mycorrhizaStructures
        ? ['mycorrhizaStructures']
        : []),
  ];
  const optionalDetour = optionalDetourTopologyMode
    ? createPhaseTenTopologyDetour({
        level: levelData,
        phase: campaign.phase,
        seedValue: seed,
        abilities: optionalDetourAbilities,
      })
    : createPhaseTenOptionalDetour({
        level: levelData,
        phase: campaign.phase,
        seedValue: seed,
        abilities: optionalDetourAbilities,
      });
  if (phaseLab.enabled) applyPhaseLabResources(levelData, getPhaseManifest(campaign.phase), seed);
  applyPhaseSevenPhosphateGeometry(
    levelData,
    campaign.phase,
    getPhaseManifest(campaign.phase)?.phosphateSolubilization,
  );
  levelData.microbeEncounters = generateCampaignEncounters({
    platforms: levelData.platforms,
    phase: campaign.phase,
    seedValue: seed,
  }).concat(levelData.authoredEncounters || []);
  levelData.microbeEncounters = applyPhaseFiveTutorialEncounters(
    levelData,
    levelData.microbeEncounters,
    campaign.phase,
    seed,
  );
  levelData.microbeEncounters = applyPhaseSixTutorialEncounters(
    levelData,
    levelData.microbeEncounters,
    campaign.phase,
  );
  // Antes de qualquer estrutura: o organismo que abre cada portão do diretor
  // (Azo na subida, Rhizobium na raiz subdesenvolvida, micorriza no vão) tem
  // de estar disponível 2–4 chunks ANTES do hospedeiro. Reserva fora do saco;
  // sem nuvem de socorro no portão (decisão de 4/dez/2026: reserva + dica).
  levelData.microbeEncounters = ensureOrganismsBeforeRouteGates({
    level: levelData,
    encounters: levelData.microbeEncounters,
    seedValue: seed,
    phase: campaign.phase,
  });
  // Portão de ponte: o alvo da ponte é DECLARADO, não procurado. Sem isto o
  // runtime escolheria qualquer plataforma vizinha dentro do alcance e a ponte
  // poderia nascer atravessada, contornando o vão em vez de cruzá-lo.
  // `strictPreferredMycorrhizaTarget` fecha essa porta: ou é este alvo, ou
  // nenhum.
  for (const gate of (levelData.routeGates || []).filter(entry => entry.kind === 'mycorrhizaBridge')) {
    const target = gate.destination;
    target.platformId ||= `bridge-gate-target-${gate.chunkIndex}`;
    gate.host.preferredMycorrhizaTargetId = target.platformId;
    gate.host.strictPreferredMycorrhizaTarget = true;
  }
  // Parede de fosfato: o depósito mineral fecha a saída da plataforma e só o
  // pulso de solubilização abre. A colônia de Bacillus que carrega o pulso vai
  // numa raiz ANTES da parede — sem ela o portão é intransponível, do mesmo
  // jeito que a escada sem Azospirillum.
  for (const gate of (levelData.routeGates || []).filter(entry => entry.kind === 'phosphateWall')) {
    const charger = phosphateChargerPlatform(levelData, gate);
    if (!charger) {
      gate.skipped = 'sem raiz para a colonia de Bacillus';
      delete gate.host.phosphateWallGate;
      continue;
    }
    charger.type = 'root';
    levelData.authoredBeneficialColonies = [
      ...(levelData.authoredBeneficialColonies || []),
      {
        id: `${gate.id}-bacillus`,
        type: 'bacillus',
        platform: charger,
        x: charger.x + charger.w * .58,
        y: charger.y - 8,
        sourceCount: 5,
        vigor: 1,
        growth: 1,
        rechargeIntensity: .35,
      },
    ];
    gate.deposit = createPhosphateDepositAt({
      level: levelData,
      hostPlatform: gate.host,
      logicIndex: gate.chunkIndex,
      authored: true,
      difficulty: 'phase-route-gate',
      id: `${gate.id}-deposit`,
    });
    gate.chargerLogicIndex = charger.logicIndex;
  }
  // Cada portão de subida vira um pedido AUTORAL de escada. A rota pede a
  // escada onde ela é necessária, em vez de a escada procurar depois um
  // desnível que sirva — era essa procura que fazia a raiz lateral parecer
  // aparecer por acaso.
  for (const gate of levelData.ascentGates || []) {
    levelData.authoredAzospirillumLadderRequests = [
      ...(levelData.authoredAzospirillumLadderRequests || []),
      {
        hostPlatform: gate.host,
        destinationPlatform: gate.destination,
        requiredReach: gate.rise,
        accessStyle: 'phase-ascent-gate',
        ascentGateId: gate.id,
        // torre: a escada para em `ladderCapacity`; o resto e salto duplo
        tower: Boolean(gate.tower),
        ladderCapacity: gate.ladderCapacity ?? null,
      },
    ];
  }
  const declaredAzospirillumLadder = getPhaseManifest(campaign.phase)?.azospirillumRootLadder;
  const contextualAzospirillumLadder = campaign.phase >= 5
    && campaign.unlocks.azospirillumRoots
    ? {
        ...AZOSPIRILLUM_ROOT_LADDER_DEFAULTS,
        count: 2,
        knownSkill: true,
        preserveDestinationHeight: true,
      }
    : null;
  generateAzospirillumRootLadders({
    level: levelData,
    phase: campaign.phase,
    seedValue: seed,
    encounters: levelData.microbeEncounters,
    config: declaredAzospirillumLadder?.enabled === false
      ? null
      : declaredAzospirillumLadder || contextualAzospirillumLadder,
  });
  // `validateOptionalDetour` conhece o vocabulário do B2 (sequência de módulos,
  // entrada combo obrigatória, slots). Um desvio T1 não tem nada disso e já
  // trouxe a própria validação do §19 — revalidá-lo aqui só produziria falhas
  // sobre campos que ele nunca teve.
  if (optionalDetour && optionalDetour.implementationStage !== 'T1') {
    optionalDetour.validation = validateOptionalDetour(levelData, optionalDetour);
    optionalDetour.primaryRouteGeometryHashAfter =
      optionalDetour.validation.primaryRouteGeometryHashAfter;
  }
  traceGeometry('generateAzospirillumRootLadders');
  // UM PORTAO = UMA ESCADA VALIDA.
  //
  // O pedido autoral podia ser descartado em silencio (um `continue` seco
  // quando o hospedeiro deixava de ser raiz ou o destino saia de cima), e a
  // auditoria continuava chamando o par de travessia intencional porque os
  // metadados batiam. Portao de pe, escada inexistente, atestado de saude.
  //
  // Aqui a invariante e verificada: repara o que da, e o que nao da vira
  // travessia ordinaria validada pela fisica. Degradacao honesta e melhor que
  // um degrau alto que ninguem sobe.
  levelData.azospirillumGateIntegrity = validateAndRepairAzospirillumGates(levelData, {
    abilities: campaign.unlocks || {},
    regenerateLadders: level => generateAzospirillumRootLadders({
      level,
      phase: campaign.phase,
      seedValue: seed,
      encounters: level.microbeEncounters,
      config: declaredAzospirillumLadder?.enabled === false
        ? null
        : declaredAzospirillumLadder || contextualAzospirillumLadder,
    }),
  });
  traceGeometry('validateAndRepairAzospirillumGates');
  generateUnderdevelopedNitrogenRoots({
    level: levelData,
    phase: campaign.phase,
    seedValue: seed,
    encounters: levelData.microbeEncounters,
    config: getPhaseManifest(campaign.phase)?.nitrogenRoot,
  });
  traceGeometry('generateUnderdevelopedNitrogenRoots');
  // O pipeline de campanha NUNCA insere plataformas depois dos desafios. A
  // traversabilidade e auditada; travessias intencionais sao resolvidas pelas
  // proprias mecanicas (raiz nitrogenada com FBN, ponte micorrizica, raiz
  // lateral de Azospirillum, conclusao de bloco autoral).
  //
  // Aqui existia `enforceTraversableRoute`, que inseria um degrau `safetyStep`
  // em qualquer vao que a fisica julgasse impossivel. Como ela rodava DEPOIS de
  // `generateUnderdevelopedNitrogenRoots`, o vao proposital da raiz nitrogenada
  // era lido como falha e recebia um bloco solido embaixo da raiz
  // subdesenvolvida: o portao da FBN ficava atravessavel sem nodulo nenhum.
  levelData.routeAudit = auditTraversableRoute(
    levelData,
    {
      doubleJump: Boolean(campaign.unlocks?.doubleJump),
      dash: Boolean(campaign.unlocks?.dash),
    },
    {
      abilitiesUnlockedDuringPhase: Object.fromEntries(
        (getPhaseManifest(campaign.phase)?.unlockEvents || [])
          .filter(event => event.feature === 'doubleJump' || event.feature === 'dash')
          .map(event => [event.feature, true]),
      ),
      // Capacidades que as primitivas de salto nao modelam, mas o jogador tem.
      mycorrhizaStructuresAvailable: Boolean(campaign.unlocks?.mycorrhizaStructures)
        || (getPhaseManifest(campaign.phase)?.unlockEvents || [])
          .some(event => event.feature === 'mycorrhizaStructures'),
      jetpackAvailable: Boolean(campaign.unlocks?.jetpack)
        || (getPhaseManifest(campaign.phase)?.unlockEvents || [])
          .some(event => event.feature === 'jetpack'),
    },
  );
  traceGeometry('auditTraversableRoute');
  // Inclui encontros e recursos criados depois do desafio, preservando os
  // offsets capturados antes dele para as entidades que ja existiam.
  routeAnchors.capture();
  routeAnchors.synchronize();
  anchorPowerPickups(levelData);
  installFinalGoal(levelData);
  // Resource encounters must exist before resetEcology spawns their agents.
  // Only phase 9 reserves the independent prevention/containment lessons.
  prepareRalstoniaTeachingEncounters(levelData, { phaseManifest: getPhaseManifest(campaign.phase), seed });
  // Fase 10+: focos de patogeno do diretor de salas (Ralstonia e Meloidogyne)
  if (campaign.phase === 10) preparePathogenFocusRooms(levelData, { seed });
  applyInitialRootHealth(levelData, campaign.phase);
  synchronizeWorldBounds(levelData);
  // Tunel baixo (Dash/propulsor): so sobre pares que ja tem o vao certo, depois
  // de TODA a geometria (ancoras, objetivo final, limites do mundo); nao move plataforma nenhuma.
  installLowTunnels(levelData, { phase: campaign.phase, seedValue: seed, abilities: campaign.unlocks || {} });
  window.miguelitoLowTunnels = () => lowTunnelDiagnostics(levelData, campaign.phase);
  traceGeometry('installLowTunnels');
  // CAPACIDADE MINERAL DA FASE, uma vez, no fim.
  //
  // Depois de TUDO que pode criar ou remover deposito: desafio autoral, portoes
  // de fosfato da fase 10, recursos do Phase Lab, reparos e conversao de
  // portoes. Calcular antes daria um denominador que ainda ia mudar.
  //
  // Congelada para esta tentativa: `remainingPhosphate` cai, o cristal para de
  // ser desenhado, o pool esvazia — e a capacidade continua a mesma, porque ela
  // e quanto fosforo a fase TINHA, nao quanto ainda resta. Morte e checkpoint
  // nao passam por aqui (`respawn` nao reconstroi o nivel), entao a capacidade
  // sobrevive ao respawn e so e recalculada numa reconstrucao completa.
  finalizePhosphateStockCapacity(levelData);
  // Pesos da pressao de patogenos: o painel manda, como em tudo o mais do Lab.
  if (phaseLab.enabled && phaseLab.config?.pathogenPressure) {
    sim.pathogenPressure?.configure(phaseLab.config.pathogenPressure);
  }
  if (phaseLab.enabled && phaseLab.config?.pathogenArrival) {
    pathogenArrival.configure(phaseLab.config.pathogenArrival);
  }
  sim.pathogenPressure?.publish();
  pathogenArrival.publish();
}

// Saúde da raiz como feedback central: as raízes começam DANIFICADAS e só sobem
// a 100% quando o jogador aplica benéficos (a recuperação autônoma foi zerada em
// root-health-gameplay). ~65% por padrão; ~50% (45-58%) em fases com fungo
// oportunista, Rhizoctonia ou Ralstonia. Roda depois de installFinalGoal para já
// excluir a raiz final marcada.
function phaseHasRootSickness(phase) {
  const manifest = getPhaseManifest(phase);
  if (!manifest) return false;
  if (manifest.opportunisticFungus) return true;
  return (manifest.pathogenDebuts || []).some(
    debut => debut.pathogen === 'rhizoctonia' || debut.pathogen === 'ralstonia',
  );
}

function applyInitialRootHealth(level, phase) {
  const sick = phaseHasRootSickness(phase);
  for (const root of level.platforms || []) {
    if (root.type !== 'root') continue;
    if (root.final || root.recovery || root.mycorrhizaStructure || root.azospirillumStructure) continue;
    if (!Number.isInteger(root.logicIndex) || root.logicIndex < 0) continue; // plataforma inicial fica saudável
    // Variação leve e determinística pela posição, para as raízes não ficarem
    // todas idênticas.
    const jitter = (Math.abs(Math.sin(root.x * 12.9898) * 43758.5453) % 1);
    const health = sick ? 0.45 + jitter * 0.13 : 0.60 + jitter * 0.10;
    root.rootHealth = health;
    root.rootGameplayDamage = 1 - health;
  }
}

// Os pickups de poder (fitohormonios: power-jump/power-dash/power-pulse) tem que
// ser coletaveis SEM o poder que concedem. Se o desafio-assinatura/escada elevou
// a plataforma do evento, o pickup do salto duplo ficava num bloco que so o
// proprio salto duplo alcanca — um bootstrap-softlock. Este passo re-ancora cada
// pickup a uma plataforma alcancavel por salto simples a partir da anterior.
function anchorPowerPickups(level) {
  const route = getPrimaryTraversalPlatforms(level);
  if (!route.length) return;
  for (const ally of level.allies || []) {
    if (typeof ally.id !== 'string' || !ally.id.startsWith('power-')) continue;
    let idx = route.findIndex(p => p.logicIndex === ally.logicIndex);
    if (idx < 0) {
      idx = route.reduce((best, p, i) => (
        Math.abs(p.x - ally.x) < Math.abs(route[best].x - ally.x) ? i : best
      ), 0);
    }
    // Recua enquanto a plataforma hospedeira exigir mais que um salto simples
    // (~92px de subida) a partir da anterior — garante que da para chegar la sem
    // o poder ainda nao adquirido.
    while (idx > 0 && route[idx - 1].y - route[idx].y > 92) idx--;
    const host = route[idx];
    ally.x = host.x + host.w / 2;
    ally.y = host.y - 28;
    ally.logicIndex = host.logicIndex;
    ally.anchoredPlatform = true;
  }
}

function phaseIntroText() {
  if (!profile.unlockEvents.length) return profile.mission;
  const names = profile.unlockEvents.map(event => FEATURE_LABELS[event.feature] || event.feature).join(' e ');
  return `Nesta fase: ${names}`;
}

function updateTouchAbilityVisibility() {
  if (dashTouchButton) {
    dashTouchButton.hidden = !sim.state.player.canDash;
    dashTouchButton.disabled = !sim.state.player.canDash;
  }
  if (selectionTouchButton) selectionTouchButton.disabled = false;
}

// Carrega os grupos de áudio biológico que ESTA fase pode usar, derivados do
// manifesto e dos desbloqueios já conquistados — nunca do nome da música (a
// fase 5 toca o tema da Pseudomonas e usa micorriza, Bacillus e fósforo).
//
// Não bloqueia nada: as promessas ficam soltas, e um som pedido antes de o
// arquivo chegar tem lazy-load defensivo com janela de 80 ms.
function preloadPhaseBiologicalAudio() {
  const organismos = (sim?.inoculumSelection?.options?.() || [])
    .map(option => option.type || option.kind)
    .filter(Boolean);
  const grupos = biologicalGroupsForProgress({
    manifests: campaignManifest,
    phase: campaign.phase,
    unlocks: campaign.unlocks,
    availableOrganisms: organismos,
  });
  for (const group of grupos) gameAudio.preloadBiologicalGroup(group);
  return grupos;
}

function initGame({ announce = false } = {}) {
  sim.reset();
  rhizoctoniaControl.reset();
  trichodermaRhizoctoniaControl.reset();
  trichodermaMeloidogyneControl.reset();
  ralstoniaControl.reset();
  pathogenArrival.reset();
  phaseFinale.reset();
  physicsVfx.clear();
  finaleVfxMode = 'idle';
  stopNodulationShowcase();
  sim.state.campaign = campaign;
  // Nao reinicia audio: `setPhase` compara a faixa mapeada com a que ja toca e
  // so faz crossfade quando muda. Reset da campanha nao recria contexto nem
  // duplica ambientes.
  gameAudio.setPhase(campaign.phase);
  preloadPhaseBiologicalAudio();
  Object.assign(sim.state.level, levelData);
  sim.state.player.x = 100;
  sim.state.player.y = 400;
  sim.state.gameState = 'play';
  sim.state.mission = profile.mission;
  cameraView.resetTracking();
  sim.resetEcology(levelData.microbeEncounters);
  sim.resetBiology();
  ralstoniaControl.initialize();
  renderer = createRenderer({
    canvas: layerSwitch ? layerSwitch.canvas : canvas,
    state: sim.state,
    entities: sim.entities,
    parallaxSeed: seed || `campaign-phase-${campaign.phase}`,
  });
  // Instruções e perigos voltam a valer na fase nova; ciência não (campanha).
  sim.narrator.resetPhase();
  renderer.parallaxBackground.setEnabled(biologicalParallaxEnabled);
  // Depois do renderer novo: sobe para a GPU as folhas ja carregadas, dentro
  // do quadro de carga da fase.
  scheduleSpriteWarmup();
  platformVisuals = createPlatformVisuals({ state: sim.state });
  lighting = createRhizosphereLighting({
    canvas,
    state: sim.state,
    getAgents: () => sim.ecology?.agents || null,
    enabled: lightingEnabled,
  });
  window.miguelitoLighting = lighting;
  toastDiv.className = '';
  lastToast = '';
  updateTouchAbilityVisibility();

  // O gerador cria simuladores auxiliares para validar a geometria. Somente
  // esta instância controla o jogo visível e deve alimentar integrações como
  // o sistema de tutoriais e o diagnóstico exposto no navegador.
  window.miguelitoSim = sim;

  // A abertura da fase nao e narracao: e um cartao de titulo. Ela era anunciada
  // como toast e ao mesmo tempo ficava fixa no canto esquerdo — a mesma frase
  // duas vezes, uma delas para sempre. Agora aparece grande no centro, uma vez,
  // e sai.
  // Segunda passada: agora o seletor de inóculo e os sistemas existem, então os
  // organismos realmente disponíveis entram na conta. A primeira passada (logo
  // após `setPhase`) roda cedo demais para enxergar isso, e o cache impede
  // qualquer download repetido.
  preloadPhaseBiologicalAudio();

  // CENA DE ENTRADA (Fase 1): Miguelito começa em pé na superfície, sobre a
  // boca de um túnel de minhoca, e cai por ele até a rizosfera. A queda é a
  // física normal; a cena só o segura um instante na superfície e adia a
  // escuridão e o cartão da fase para quando ele entra no solo.
  sim.state.introFall = null;
  sim.state.level.introBurrowX = undefined;
  const introGoal = sim.state.level.goal;
  if (announce && campaign.phase === 1 && GEOMETRY_ENABLED && introGoal && Number.isFinite(Number(introGoal.y))) {
    const surface = rhizosphereSurfaceY(sim.state.level, sim.state.campaign?.unlocks);
    const player = sim.state.player;
    // A boca do túnel fica sobre a primeira raiz (onde ele pousa); ele começa
    // um pouco à esquerda. Depois do JOGAR, quem o leva até o buraco é o
    // jogador, como no protótipo.
    sim.state.level.introBurrowX = 230;
    player.x = 60;
    player.y = surface - player.h;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    sim.state.introFall = {
      stage: 'title',
      surface,
      card: () => showPhaseCard(`Fase ${displayPhaseNumber(campaign)}`, profile.title, phaseIntroText()),
    };
    cameraView.resetTracking();
    showTitleScreen();
  } else if (announce) showPhaseCard(`Fase ${displayPhaseNumber(campaign)}`, profile.title, phaseIntroText());
}

let phaseCardTimer = null;

// Tira o cartao da fase agora (mesma animacao de saida).
function hurryPhaseCard() {
  if (!phaseCardDiv?.classList.contains('show') || phaseCardDiv.classList.contains('leaving')) return;
  clearTimeout(phaseCardTimer);
  phaseCardDiv.classList.add('leaving');
  phaseCardTimer = setTimeout(() => phaseCardDiv.classList.remove('show', 'leaving'), 1100);
}

function showPhaseCard(eyebrow, title, subtitle) {
  if (!phaseCardDiv) return;
  phaseCardDiv.innerHTML = `<span class="eyebrow">${eyebrow}</span>`
    + `<span class="title">${title}</span>`
    + `<span class="subtitle">${subtitle}</span>`;
  phaseCardDiv.classList.remove('show', 'leaving');
  // Forca o reinicio da animacao quando duas fases se sucedem rapido.
  void phaseCardDiv.offsetWidth;
  phaseCardDiv.classList.add('show');
  clearTimeout(phaseCardTimer);
  phaseCardTimer = setTimeout(() => {
    phaseCardDiv.classList.add('leaving');
    phaseCardTimer = setTimeout(() => phaseCardDiv.classList.remove('show', 'leaving'), 1100);
  }, 3400);
}

// Fim da campanha (e de cada fase depois dela): painel com "Proxima fase".
const campaignEndDiv = document.getElementById('campaign-end');
const campaignEndTitle = document.getElementById('campaign-end-title');
const campaignEndText = document.getElementById('campaign-end-text');
const campaignEndButton = campaignEndDiv?.querySelector('[data-end-action="next-phase"]');
let campaignEndTimer = 0;
function showCampaignEnd() {
  if (!campaignEndDiv || sim.state.gameState !== 'end' || phaseLab.enabled) return;
  const done = displayPhaseNumber(campaign);
  const next = done + 1;
  campaignEndTitle.textContent = done > campaign.phase ? `Fase ${done} concluída` : 'Campanha concluída';
  campaignEndText.textContent = done > campaign.phase
    ? 'A rizosfera continua. A próxima fase é gerada agora, diferente desta.'
    : 'Você completou as fases da campanha. A rizosfera continua: cada nova fase é gerada na hora, com todas as habilidades.';
  campaignEndButton.textContent = `Próxima fase (Fase ${next})`;
  campaignEndDiv.hidden = false;
  campaignEndButton.focus({ preventScroll: true });
}
function hideCampaignEnd() {
  clearTimeout(campaignEndTimer);
  if (campaignEndDiv) campaignEndDiv.hidden = true;
}
function startExtraPhase() {
  hideCampaignEnd();
  if (!advanceToExtraPhase(campaign)) return;
  gameAudio.endPhaseVictory();
  biologicalAudio.stopAll({ fade: .20, clearPending: true });
  prepareLevel();
  initGame({ announce: true });
}
campaignEndButton?.addEventListener('click', startExtraPhase);
window.miguelitoCampaignEnd = { show: showCampaignEnd, next: startExtraPhase };

// Recomeçar apaga a campanha inteira (fases, poderes, GUIA da sessão). Um R
// sozinho no meio do jogo — tecla vizinha de E e T, criança explorando o
// teclado — não pode fazer isso: o primeiro aperto só arma; o segundo, em até
// 3 s, recomeça. O botão do menu de pausa passa pelo mesmo caminho.
let campaignRestartArmedUntil = 0;
function requestCampaignRestart() {
  const now = performance.now();
  if (now < campaignRestartArmedUntil) {
    campaignRestartArmedUntil = 0;
    startNewCampaign();
    return;
  }
  campaignRestartArmedUntil = now + 3000;
  narrate(sim.state, 'system.restart-armed');
}

function startNewCampaign() {
  hideCampaignEnd();
  if (phaseLab.enabled) {
    phaseLab.configureCampaign(campaign);
    for (const cardId of campaign.tutorialBootstrapSeen || []) {
      window.miguelitoTutorial?.markSeen?.(cardId);
    }
    sim.state.discoveredMicrobes.clear();
    prepareLevel();
    initGame({ announce: true });
    return;
  }
  resetCampaign(campaign);
  sim.state.discoveredMicrobes.clear();
  prepareLevel();
  initGame({ announce: true });
}

// Relatorio do fim da fase: so COLETA as metricas; a nota, as moedas e o porque
// saem de phase-score.js (buildPhaseScoreReport).
function buildPhaseReport() {
  const scoredRoots = (sim.state.level.platforms || []).filter(root => root.type === 'root' && !root.final && !root.recovery && !root.mycorrhizaStructure);
  const rootHealth = scoredRoots.length
    ? scoredRoots.reduce((sum, root) => sum + clamp(root.rootHealth ?? 1, 0, 1), 0) / scoredRoots.length
    : 1;
  const infestation = clamp((sim.meloidogyneLifecycle.infestationPercent || 0) / 100, 0, 1);
  const fixation = Math.max(0, (sim.state.level.rhizobiumNodules || []).reduce((sum, site) => sum + (site.fixationRate || 0), 0));
  const vascularTransport = clamp(ralstoniaControl.averageTransport, 0, 1);
  const finalTest = getPhaseManifest(campaign.phase)?.finalTest;
  const objectiveResults = objectiveEvaluator.evaluate(finalTest?.requires || []).results.map(result => ({
    conditionId: result.conditionId,
    key: result.condition.key,
    actual: result.actual,
    passed: result.passed,
  }));
  const wv = key => Number(objectiveEvaluator.worldValue({ type: 'worldState', key }) || 0);
  const calm = sim.state.calm;
  const calmedPathogenCount = calm
    ? ['rhizoctonia', 'oportunista', 'ralstonia', 'meloidogyne-egg', 'meloidogyne-j2', 'meloidogyne-gall']
      .reduce((sum, type) => sum + (calm.calmedCount(type) || 0), 0)
    : 0;
  const metrics = {
    rootHealth,
    infestation,
    vascularTransport,
    activeMatureNoduleCount: wv('activeMatureNoduleCount'),
    totalFixationRate: fixation,
    rootPhosphateStock: wv('rootPhosphateStock'),
    mycorrhizalPhosphateTransported: wv('mycorrhizalPhosphateTransported'),
    functionalBiofilmCount: wv('functionalBiofilmCount'),
    protectedRootCount: sim.bacillusBioprotection.protectedRootCount || 0,
    controlledOpportunisticFungusCount: wv('controlledOpportunisticFungusCount'),
    neutralizedRhizoctoniaCount: wv('neutralizedRhizoctoniaCount'),
    neutralizedEggMassCount: wv('neutralizedEggMassCount'),
    ralstoniaControlCount: wv('preventedRalstoniaEntryCount') + wv('containedVascularRalstoniaCount') + wv('blockedRalstoniaSpreadCount'),
    calmedPathogenCount,
  };
  const result = buildPhaseScoreReport({
    phase: campaign.phase,
    objectives: { passed: objectiveResults.filter(r => r.passed).length, total: objectiveResults.length },
    metrics,
  });
  return {
    phase: campaign.phase,
    displayPhase: displayPhaseNumber(campaign),
    title: profile.title,
    theme: profile.theme,
    // campos antigos, mantidos para quem ja le o relatorio
    rootHealth: Math.round(rootHealth * 100),
    infestation: Math.round(infestation * 100),
    fixation: Number(fixation.toFixed(1)),
    protectedRoots: metrics.protectedRootCount,
    vascularTransport: Math.round(vascularTransport * 100),
    objectiveResults,
    // nota nova (0-100), moedas e o porque
    score: result.score,
    // Minhoca gigante vista nesta fase: bonus de colheita (+50 % de moedas).
    // Solo vivo rende mais — e a crianca liga a aparicao ao premio.
    coinsEarned: sim.state.giantWorm?.seen
      ? Math.round(result.coinsEarned * GIANT_WORM.coinBonus)
      : result.coinsEarned,
    giantWormBonus: sim.state.giantWorm?.seen
      ? Math.round(result.coinsEarned * GIANT_WORM.coinBonus) - result.coinsEarned
      : 0,
    plantState: result.plantState,
    summaryLabel: result.summaryLabel,
    hint: result.hint,
    breakdown: result.breakdown,
  };
}

// Alterna o som. Unico ponto: o botao mobile e a tecla M chamam esta mesma API.
//
// O PRIMEIRO acionamento com o audio ainda bloqueado apenas DESBLOQUEIA e liga.
// Antes o `pointerdown` desbloqueava e o `click` seguinte chamava toggleMute():
// o primeiro clique ativava e mutava no mesmo gesto, e o jogador via o botao
// aceso sem som nenhum.
async function toggleGameAudio() {
  const estado = gameAudio.getUiState();
  if (!estado.available) {
    updateSoundButton();
    return false;
  }

  if (!estado.unlocked) {
    const ok = await gameAudio.unlock();
    if (ok && estado.muted) await gameAudio.setMuted(false);
    updateSoundButton();
    narrate(sim.state, ok ? 'system.sound-on' : 'system.sound-failed');
    return gameAudio.isMuted();
  }

  const muted = await gameAudio.toggleMute();
  updateSoundButton();
  narrate(sim.state, muted ? 'system.sound-off' : 'system.sound-on');
  return muted;
}

// O botao reflete os quatro estados reais, nao so `isMuted()`.
function updateSoundButton() {
  const button = document.querySelector('[data-mobile-action="toggle-sound"]');
  if (!button) return;
  const estado = gameAudio.getUiState();

  if (!estado.available) {
    button.textContent = '\u2014';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('title', 'Áudio indisponível');
    button.disabled = true;
    return;
  }
  button.disabled = false;

  if (!estado.unlocked) {
    // Bloqueado: nao pode fingir que o som esta tocando.
    button.textContent = '\u266a';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('title', 'Clique para ativar o som');
    button.classList.add('audio-locked');
    return;
  }
  button.classList.remove('audio-locked');

  if (estado.muted) {
    button.textContent = '\u00d7';
    button.setAttribute('aria-pressed', 'true');
    button.setAttribute('title', 'Ativar som');
    return;
  }
  button.textContent = '\u266b';
  button.setAttribute('aria-pressed', 'false');
  button.setAttribute('title', 'Desligar som');
}

window.miguelitoAudio = {
  toggle: toggleGameAudio,
  isMuted: () => gameAudio.isMuted(),
  uiState: () => gameAudio.getUiState(),
  debug: () => gameAudio.debugSnapshot(),
  // Processos biológicos (Pacote 04), para inspeção no Console.
  biological: () => biologicalAudio.debugSnapshot(),
};

function maybeAdvanceCampaign() {
  if (!campaign.transitionRequested) return false;

  if (!campaign.transitionCaptured) {
    const report = buildPhaseReport();
    recordPhaseResult(campaign, report);
    // Colheita: a nota planta a lavoura da fazendinha, uma vez por fase (o id
    // impede plantar de novo se a pagina recarregar). As moedas entram quando a
    // colheitadeira colhe, na fazendinha. Phase Lab nao planta.
    campaign.harvest = { report, credited: false, pending: 0, shown: false, continued: false };
    if (!phaseLab.enabled) {
      const farm = loadFarm();
      const planted = registerHarvest(farm, {
        harvestId: harvestIdFor(campaign.seed, displayPhaseNumber(campaign)),
        coins: report.coinsEarned, score: report.score, phase: displayPhaseNumber(campaign),
      });
      saveFarm(farm);
      Object.assign(campaign.harvest, { credited: planted.registered, pending: pendingCoins(farm) });
    }
    // A fase inteira acontece embaixo da terra. Aqui — e so aqui, com os
    // objetivos ja validados pelo guard do `goal-system` — a camera sobe e
    // mostra o feijoeiro que a raiz sustentava. O estado da planta sai de
    // `report.score`, entao ela E o boletim, nao um enfeite por cima dele.
    //
    // Isto ocupa a espera que ja existia: `beginPhaseVictory` segura a troca de
    // fase ate o stinger de 10,24 s terminar, e ate hoje eram 10 s de tela
    // parada. A animacao dura ~4,3 s e nao interfere na contagem: se ela falhar,
    // a fase avanca exatamente como antes.
    phaseFinale.begin({ report, celebrationSeconds });
    // Teto duro da espera pela cena: se o quadro parar de chamar `update` por
    // qualquer motivo, a fase avanca assim mesmo. Nunca prende a campanha.
    campaign.finaleDeadline = sim.state.time + phaseFinaleSeconds(celebrationSeconds) + FINALE_HARVEST_SECONDS + 1.5;
    // Uma vez por fase, no ponto exato da captura. `beginPhaseVictory` faz mais
    // que tocar o stinger: suprime a musica da fase, abaixa o ambiente e para as
    // gotas — antes a musica continuava audivel por baixo da vitoria.
    //
    // Quem decide a hora de trocar de fase e o FIM REAL do arquivo (`ended`), nao
    // um cronometro: os 3,4 s originais cortavam o stinger de 10,24 s logo no
    // comeco. `transitionAt` continua valendo como espera quando nao ha audio.
    const tocou = gameAudio.beginPhaseVictory({
      onEnded: () => { campaign.victoryAudioFinished = true; },
    });
    campaign.waitingForVictoryAudio = tocou;
    campaign.victoryAudioFinished = !tocou;
    // Rede de seguranca: se o `ended` nunca chegar (midia travada), a fase avanca
    // assim mesmo. Nao corta a reproducao normal.
    campaign.victoryAudioDeadline = tocou
      ? sim.state.time + VICTORY_AUDIO_FALLBACK_SECONDS
      : 0;
    // O placar não vira toast: a cinemática final (phase-finale.js) já o mostra.
  }

  // A revelacao do feijoeiro faz parte do fim da fase, entao a troca espera ela
  // fechar. Com audio isso nao muda nada — o stinger de 10,24 s ja e bem mais
  // longo que os 4,3 s da cena. Sem audio, a espera curta de 3,4 s
  // (`PHASE_VICTORY_TRANSITION_SECONDS`) cortaria o afastamento no meio.
  if (phaseFinale.active
    && phaseFinale.mode !== 'done'
    && sim.state.time < (campaign.finaleDeadline || 0)) return false;

  // Resultado da colheita: com o feijoeiro revelado, o painel mostra a nota e as
  // moedas e ESPERA o jogador (Continuar ou Fazendinha). Antes a fase seguia
  // sozinha quando a musica de vitoria acabava.
  const harvest = campaign.harvest;
  if (harvest && !phaseLab.enabled && !harvest.continued) {
    if (!harvest.shown) {
      harvest.shown = true;
      phaseResultPanel.show(harvest.report, { credited: harvest.credited, pending: harvest.pending, sold: harvest.sold, total: harvest.total });
    }
    return false;
  }

  // Com o feijoeiro revelado, os ciclos dos organismos desta fase voltam como
  // revisao (antes eram a ultima pagina da primeira apresentacao, cedo demais).
  // O cartao pausa o mundo; a troca de fase so continua depois de fechado.
  if (window.miguelitoTutorial?.openCycleReview?.(campaign.phase)) return false;

  // Com audio: espera o stinger terminar (ou o prazo de seguranca).
  if (campaign.waitingForVictoryAudio) {
    const noPrazo = sim.state.time < (campaign.victoryAudioDeadline || 0);
    if (!campaign.victoryAudioFinished && noPrazo) return false;
    campaign.waitingForVictoryAudio = false;
  } else if (sim.state.time < campaign.transitionAt) {
    // Sem audio: a espera curta de sempre.
    return false;
  }

  if (phaseLab.enabled) {
    campaign.transitionRequested = false;
    sim.state.gameState = 'end';
    sim.state.mission = `Phase Lab concluido: ${getPhaseManifest(campaign.phase)?.finalTest?.goal || profile.mission}`;
    return true;
  }

  if (!advanceCampaignPhase(campaign)) {
    campaign.transitionRequested = false;
    sim.state.gameState = 'end';
    sim.state.mission = displayPhaseNumber(campaign) > campaign.phase
      ? `Fase ${displayPhaseNumber(campaign)} concluída`
      : 'Campanha concluída';
    // A fase 10 e procedural: depois dela o jogo segue com fases 11, 12...
    // (a 10 com semente nova), a partir do botao "Proxima fase".
    clearTimeout(campaignEndTimer);
    campaignEndTimer = setTimeout(showCampaignEnd, 1800);
    // Fim de campanha: o resultado longo entra sozinho, nunca junto do curto.
    gameAudio.stopStinger(.5);
    gameAudio.beginPhaseVictory({ campaign: true });
    return true;
  }
  // Fase seguinte: o stinger sai por fade, o ambiente volta, a musica nova entra
  // por crossfade e as gotas so retornam depois de alguns segundos.
  gameAudio.endPhaseVictory();
  campaign.harvest = null;
  // Nenhum processo da fase anterior pode atravessar a troca.
  biologicalAudio.stopAll({ fade: .20, clearPending: true });
  prepareLevel();
  initGame({ announce: true });
  return true;
}

prepareLevel();
initGame({ announce: true });
if (phaseLab.enabled) phaseLab.mount({ onRestart: startNewCampaign });

const recoveryToggleButton = document.querySelector('[data-mobile-action="toggle-recovery"]');
const parallaxToggleButton = document.querySelector('[data-mobile-action="toggle-parallax"]');
function toggleRecoveryPlatforms() {
  const disabled = !sim.state.recoveryPlatformsDisabled;
  sim.state.recoveryPlatformsDisabled = disabled;
  recoveryToggleButton?.setAttribute('aria-pressed', String(disabled));
  narrate(sim.state, disabled ? 'system.recovery-off' : 'system.recovery-on');
}
// Botao de som: um unico listener, chamando a mesma API da tecla M.
const soundToggleButton = document.querySelector('[data-mobile-action="toggle-sound"]');
soundToggleButton?.addEventListener('click', event => {
  event.preventDefault();
  event.stopPropagation();
  toggleGameAudio();
  soundToggleButton.blur();
});
// O botao trata o desbloqueio sozinho, no `click`. Sem isto o `pointerdown` do
// listener global desbloquearia primeiro e o `click` chegaria ja desbloqueado,
// virando um mute imediato.
soundToggleButton?.addEventListener('pointerdown', event => event.stopPropagation());
soundToggleButton?.addEventListener('touchstart', event => event.stopPropagation(), { passive: true });
// Reflete o estado persistido antes de qualquer interacao.
updateSoundButton();

recoveryToggleButton?.addEventListener('click', event => {
  event.preventDefault();
  toggleRecoveryPlatforms();
  recoveryToggleButton.blur();
});

function toggleBiologicalParallax() {
  if (!renderer?.parallaxBackground || sim.state.gameState !== 'play') return;
  biologicalParallaxEnabled = renderer.parallaxBackground.toggle();
  parallaxToggleButton?.setAttribute('aria-pressed', String(biologicalParallaxEnabled));
  narrate(sim.state, biologicalParallaxEnabled ? 'system.parallax-on' : 'system.parallax-off');
}
parallaxToggleButton?.addEventListener('click', event => {
  event.preventDefault();
  toggleBiologicalParallax();
  parallaxToggleButton.blur();
});

const lightingToggleButton = document.querySelector('[data-mobile-action="toggle-lighting"]');
lightingToggleButton?.setAttribute('aria-pressed', String(lightingEnabled));
function toggleLighting() {
  if (!lighting || sim.state.gameState !== 'play') return;
  lightingEnabled = lighting.toggle();
  lightingToggleButton?.setAttribute('aria-pressed', String(lightingEnabled));
  narrate(sim.state, lightingEnabled ? 'system.lighting-on' : 'system.lighting-off');
}
lightingToggleButton?.addEventListener('click', event => {
  event.preventDefault();
  toggleLighting();
  lightingToggleButton.blur();
});

// Remove o foco do teclado de qualquer botao clicado para impedir que a tecla Espaco reatire o clique do botao
document.addEventListener('click', event => {
  const btn = event.target?.closest?.('button, [role="button"]');
  if (btn && typeof btn.blur === 'function') btn.blur();
}, { passive: true });
document.addEventListener('mouseup', event => {
  const btn = event.target?.closest?.('button, [role="button"]');
  if (btn && typeof btn.blur === 'function') btn.blur();
}, { passive: true });

const keys = {};
const tutorialInputGate = createTutorialInputGate({ keys, sim });
// Fim de fase: painel da colheita e fazendinha.
const phaseResultPanel = createPhaseResultPanel({
  onContinue: () => {
    const harvest = campaign.harvest;
    if (!harvest) return;
    harvest.continued = true;
    // quem clicou Continuar nao espera o fim da musica de vitoria
    campaign.victoryAudioFinished = true;
    campaign.transitionAt = 0;
  },
  onFarm: () => {
    phaseResultPanel.setVisible(false);
    farmView.open();
  },
});
const farmView = createFarmView({
  onClose: () => {
    const harvest = campaign.harvest;
    if (harvest && harvest.shown && !harvest.continued) {
      const farmNow = loadFarm();
      phaseResultPanel.show(harvest.report, { credited: harvest.credited, pending: pendingCoins(farmNow), sold: harvest.sold, total: farmNow.coins, visited: true });
    }
  },
});
window.miguelitoFarm = farmView;

const pauseMenu = createPauseMenu({
  // O tutorial tem a própria pausa; os dois nunca se empilham.
  canOpen: () => !window.miguelitoTutorial?.isOpen && !farmView.isOpen && !phaseResultPanel.isOpen,
  onChange: () => {
    for (const code of Object.keys(keys)) keys[code] = false;
    sim.setInputs({});
  },
});
// Fazendinha tambem pelo menu de pausa (linha criada aqui, sem mexer no HTML).
{
  const options = document.getElementById('pause-options');
  if (options && !options.querySelector('[data-pause-action="farm"]')) {
    const row = document.createElement('label');
    row.className = 'pause-row';
    row.innerHTML = '<button class="mobile-tool" data-pause-action="farm" aria-label="Abrir a fazendinha">⌂</button><span>Fazendinha</span>';
    options.appendChild(row);
    row.querySelector('button').addEventListener('click', () => {
      pauseMenu.close();
      requestAnimationFrame(() => farmView.open());
    });
  }
}
document.querySelector('[data-pause-action="arrival"]')?.addEventListener('click', () => {
  if (sim.state.gameState !== 'play' || sim.state.introFall) return;
  pauseMenu.close();
  requestAnimationFrame(() => arrivalTour.start({ force: true }));
});
window.addEventListener('keydown', event => {
  if (event.code === 'Escape' && !event.repeat && !window.miguelitoTutorial?.isOpen) {
    event.preventDefault();
    pauseMenu.toggle();
    return;
  }
  if (phaseLab.enabled && event.target instanceof Element && event.target.closest('.phase-lab')) return;
  if (!tutorialInputGate.acceptsKeyDown(event.code)) {
    event.preventDefault();
    return;
  }

  // Impede que a tecla Espaco (pulo) dispara o clique do botao do DOM focado
  if ((event.code === 'Space' || event.key === ' ') && document.activeElement instanceof HTMLElement && document.activeElement.tagName === 'BUTTON') {
    document.activeElement.blur();
    event.preventDefault();
  }

  keys[event.code] = true;
  if (event.code === 'KeyR' && !event.repeat) requestCampaignRestart();
  if (event.code === 'KeyT' && !event.repeat) toggleRecoveryPlatforms();
  if (event.code === 'KeyM' && !event.repeat) toggleGameAudio();
  if (event.code === 'KeyL' && !event.repeat && !render25DActive) toggleLighting();
  if (event.code === 'KeyG' && !event.repeat) setVfx(!render25DActive);
  if (event.code === BIOLOGICAL_PARALLAX_KEY && !event.repeat) toggleBiologicalParallax();
  if (event.code === 'Tab') {
    event.preventDefault();
    showDebug = !showDebug;
    debugDiv.classList.toggle('hidden', !showDebug);
  }
});
window.addEventListener('keyup', event => tutorialInputGate.release(event.code));
window.addEventListener('miguelito:tutorial-open', () => {
  tutorialInputGate.clear({ blockActive: true });
});
window.addEventListener('miguelito:tutorial-close', event => {
  tutorialInputGate.clear({
    blockActive: true,
    extraBlockedCodes: event.detail?.blockedInputCodes || [],
  });
  lastTime = performance.now();
});

function currentLogicIndex() {
  let logicIndex = -1;
  for (const platform of getPrimaryTraversalPlatforms(levelData)) {
    if (sim.state.player.x >= platform.x) {
      logicIndex = Math.max(logicIndex, platform.logicIndex ?? -1);
    }
  }
  return logicIndex;
}

function maybeAnnounceTraversalEncounter() {
  if (levelData.traversalRouteHintShown) return;
  const centerX = sim.state.player.x + sim.state.player.w / 2;
  const nearby = (levelData.traversalEncounters || []).find(encounter => {
    const entry = levelData.platforms.find(platform => platform.platformId === encounter.entryPlatformId);
    return entry && Math.abs(centerX - (entry.x + entry.w / 2)) < 280;
  });
  if (!nearby) return;
  levelData.traversalRouteHintShown = true;
  narrate(sim.state, 'route.high');
}

// Largura da boca do túnel (a partir do centro do Miguelito).
const BURROW_MOUTH = 16;

function updateIntroFall() {
  const intro = sim.state.introFall;
  if (!intro) return;
  const player = sim.state.player;
  const burrow = sim.state.level.introBurrowX;
  const feet = player.y + player.h;
  if (intro.stage === 'title') {
    // Tela de título: parado na superfície, esperando o JOGAR.
    player.y = intro.surface - player.h;
    player.vx = 0;
    player.vy = 0;
    player.onGround = true;
    return;
  }
  if (intro.stage === 'surface') {
    // O jogador controla o Miguelito na superfície. O chão vale em toda parte,
    // menos na boca do túnel: passando por ela, ele cai.
    if (player.x < 0) { player.x = 0; player.vx = Math.max(0, player.vx); }
    const overMouth = Math.abs(player.x + player.w / 2 - burrow) < BURROW_MOUTH;
    if (overMouth && feet >= intro.surface - 1) {
      intro.stage = 'fall';
      intro.card();
      return;
    }
    if (!overMouth && feet >= intro.surface && player.vy >= 0) {
      player.y = intro.surface - player.h;
      player.vy = 0;
      player.onGround = true;
    }
    return;
  }
  // Pousou lá embaixo: a cena acaba e começa a chegada guiada (uma vez).
  if (player.onGround && player.y > intro.surface + 120) {
    sim.state.introFall = null;
    // Sem espera parada: o cartao da fase ja sai, abre o cartao de boas-vindas
    // e, quando ele fecha, comeca a chegada guiada.
    startArrival();
  }
}

// Primeira chegada: cartao "Rizosfera Viva" (cartoes e GUIA) e depois o tour.
// Ele nunca abria sozinho na campanha: pertence ao prologo e ja entrava como
// visto na fase 1, por isso abre aqui explicitamente.
function startArrival() {
  if (arrivalTourSeen()) return;
  hurryPhaseCard();
  const guide = window.miguelitoTutorial;
  if (!guide?.openCard?.('system-welcome')) { arrivalTour.start(); return; }
  window.addEventListener('miguelito:tutorial-close', () => arrivalTour.start(), { once: true });
}

// TELA DE TÍTULO (início da campanha): a cena da superfície ao vivo faz o papel
// de ilustração, como no protótipo. JOGAR (ou Enter) passa o controle ao
// jogador, que leva o Miguelito até o túnel.
function showTitleScreen() {
  if (!titleScreen) {
    titleScreen = document.createElement('section');
    titleScreen.id = 'title-screen';
    titleScreen.setAttribute('aria-labelledby', 'title-screen-heading');
    titleScreen.style.cssText = 'position:absolute;inset:0;z-index:40;display:flex;align-items:flex-end;'
      + 'padding:0 6vw 9vh;background:linear-gradient(180deg,rgba(1,10,14,0) 38%,rgba(1,10,14,.72) 76%,rgba(1,10,14,.9));';
    titleScreen.innerHTML = `
      <div style="max-width:36rem">
        <p style="margin:0 0 .5rem;font-weight:800;letter-spacing:.14em;text-transform:uppercase;font-size:clamp(12px,1.5vw,15px);color:#6ce7df;text-shadow:0 2px 10px rgba(0,0,0,.8)">Beans for a Living Soil</p>
        <h1 id="title-screen-heading" style="margin:0 0 .35em;font-weight:900;font-size:clamp(38px,6.4vw,74px);line-height:.95;letter-spacing:-.02em;color:#f4fffd;text-shadow:0 3px 16px rgba(0,0,0,.9),0 0 36px rgba(108,231,223,.45)">Miguelito e o feijão</h1>
        <p style="margin:0 0 1.4rem;max-width:32rem;font-size:clamp(14px,1.8vw,18px);line-height:1.5;font-weight:600;color:rgba(222,250,245,.92);text-shadow:0 2px 12px rgba(0,0,0,.95)">O feijoeiro precisa de ajuda. Desça à rizosfera pelo túnel de minhoca, recrute aliados microbianos e leve vida de volta à raiz.</p>
        <button type="button" id="title-play" style="cursor:pointer;border:0;border-radius:999px;padding:.8rem 2.2rem;font:inherit;font-weight:900;font-size:clamp(18px,2.2vw,22px);letter-spacing:.08em;color:#062326;background:#6ce7df;box-shadow:0 4px 0 #2e9c95,0 12px 26px rgba(0,0,0,.4)">JOGAR</button>
        <p style="margin:1.1rem 0 0;font-size:13px;font-weight:600;color:rgba(222,250,245,.75);text-shadow:0 1px 8px rgba(0,0,0,.9)">← → andar &nbsp; Espaço saltar &nbsp; entre no túnel para descer</p>
      </div>`;
    const host = canvas.parentElement || document.body;
    host.appendChild(titleScreen);
    titleScreen.querySelector('#title-play').addEventListener('click', startFromTitle);
    window.addEventListener('keydown', event => {
      if (event.code === 'Enter' && sim.state.introFall?.stage === 'title') {
        event.preventDefault();
        startFromTitle();
      }
    });
  }
  titleScreen.hidden = false;
  titleScreen.style.display = 'flex';
  titleScreen.querySelector('#title-play').focus({ preventScroll: true });
}

function startFromTitle() {
  if (sim.state.introFall?.stage !== 'title') return;
  sim.state.introFall.stage = 'surface';
  if (titleScreen) { titleScreen.hidden = true; titleScreen.style.display = 'none'; }
  canvas.focus?.({ preventScroll: true });
}

// Mesma lista e mesma ordem de renderWorld, distribuida em tres camadas. O
// que muda e so o destino de cada desenho: a luz, a sombra e a profundidade
// passam a ser responsabilidade do renderizador 2,5D.
function drawWorldLayers25D(layer) {
  const withCamera = (target, draw) => {
    target.save();
    try { cameraView.apply(target); draw(target); } finally { target.restore(); }
  };
  try {
    renderer.prepareFrame();
    layerSwitch.target(layer.bg);
    withCamera(layer.bg, () => renderer.drawBackground());
    layerSwitch.target(layer.terrain);
    // o liquido do fundo vai junto com o solo: mesma luz por camadas
    withCamera(layer.terrain, () => renderer.drawHazardsLayer());
    withCamera(layer.terrain, terrain => {
      phaseFinale.renderWorldLayer(terrain);
      sim.state.level.traversalDebugVisible = showDebug;
      platformVisuals.drawWorld(terrain);
      // raizes da Azospirillum sao raiz: mesma luz do terreno (antes, na camada
      // de efeitos, ficavam sem relevo e os pelos acendiam)
      sim.azospirillumRootGrowth.render(terrain);
    });
    layerSwitch.target(layer.fx);
    withCamera(layer.fx, fx => {
      // sombra de contato do Miguelito: por cima do terreno, por baixo dos organismos
      drawContactShadow(fx, sim.state);
      renderer.drawWorld({ skipHazards: true });
      rhizoctoniaControl.render(fx);
      ralstoniaControl.render(fx);
      sim.pseudomonasSiderophores.renderDeposits(fx);
      sim.ecology.render(fx);
      sim.meloidogyneLifecycle.render(fx);
      sim.beneficialInoculants.render(fx);
      sim.pseudomonasSiderophores.render(fx);
      sim.opportunisticFungus.render(fx);
      sim.rhizobiumNodulation.render(fx);
      sim.nitrogenRootDevelopment.render(fx);
      sim.trichodermaColonies.render(fx);
      sim.trichoderma.render(fx);
      trichodermaRhizoctoniaControl.render(fx);
      trichodermaMeloidogyneControl.render(fx);
      sim.mycorrhizaStructures.render(fx);
      sim.mycorrhiza.render(fx);
      sim.gameplay.render(fx);
      sim.bacillusBioprotection.render(fx);
      sim.phosphateSolubilization.render(fx);
      fixedBlockRuntime.render(fx);
      drawPhysicsMatter(fx);
      platformVisuals.renderLabel(fx);
      drawNoduleCaption(fx);
    });
    // raiz-objetivo e sua aura: camada sem iluminacao (fonte de luz, como no 2D)
    if (layer.glow) {
      layerSwitch.target(layer.glow);
      withCamera(layer.glow, glow => { sim.goal.render(glow); drawCalmSparkles(glow, sim.state); drawEventParticles(glow); });
    } else {
      layerSwitch.target(layer.fx);
      withCamera(layer.fx, fx => { drawCalmSparkles(fx, sim.state); drawEventParticles(fx); });
    }
  } finally {
    layerSwitch.target(null);
  }
}

{
  // Exporta o terreno exatamente como o jogo o desenha, numa janela do mundo.
  // Usado para levar a MESMA cena para a prova de conceito em Unity
  // (experimental/2_5d/tools/export-scene.cjs). Nao altera a partida.
  window.miguelitoExportTerrain = ({ x0, y0, width, height }) => {
    const st = sim.state;
    const keep = {
      cameraX: st.cameraX, cameraY: st.cameraY,
      visibleWorldWidth: st.visibleWorldWidth, visibleWorldHeight: st.visibleWorldHeight,
    };
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const octx = off.getContext('2d');
    Object.assign(st, { cameraX: x0, cameraY: y0, visibleWorldWidth: width, visibleWorldHeight: height });
    try {
      octx.translate(0, -y0);
      platformVisuals.drawWorld(octx);
    } finally {
      Object.assign(st, keep);
    }
    return off.toDataURL('image/png');
  };
}

// ---- Efeitos 2,5D (menu de pausa, tecla G) ----------------------------------
// Desligado: nada do 2,5D e baixado (Three.js e shaders vem sob demanda).
// Ligado: fica ligado ate o jogador desligar (sem desligamento automatico:
// desligar sozinho no meio da partida atrapalhava mais do que ajudava).
const vfxButton = document.querySelector('[data-mobile-action="toggle-25d"]');
let vfxLoading = null;
const showPanel25D = /[?&]painel=1/.test(window.location.search) || globalThis.MIGUELITO_RENDER_25D_DEFAULT === true;

function saveVfxPreference(on) {
  try { localStorage.setItem('miguelito:vfx-25d', on ? '1' : '0'); } catch (_) {}
}

function syncVfxUi() {
  vfxButton?.setAttribute('aria-pressed', String(render25DActive));
  // A luz do 2D nao vale com o 2,5D ligado (a luz e a do 2,5D)
  if (lightingToggleButton) {
    lightingToggleButton.disabled = render25DActive;
    lightingToggleButton.closest('.pause-row')?.classList.toggle('is-disabled', render25DActive);
  }
}

function ensureRenderer25D() {
  if (renderer25D) return Promise.resolve(renderer25D);
  if (vfxLoading) return vfxLoading;
  vfxLoading = load25DRenderer().then(module => {
    renderer25D = module.createRenderer25D({
      mainCanvas: canvas,
      state: sim.state,
      getAgents: () => sim.ecology?.agents || null,
      getColonies: () => sim.beneficialInoculants?.colonies || null,
      // dados vivos dos sistemas para a luz nascer da biologia (so leitura)
      getBiology: () => ({
        nodulation: sim.rhizobiumNodulation?.view || null,
        siderophores: sim.pseudomonasSiderophores?.view || null,
        mycorrhiza: sim.mycorrhiza?.view || null,
        gameplay: sim.gameplay?.view || null,
        ralstonia: ralstoniaControl?.view || null,
      }),
      quality: new URLSearchParams(window.location.search).get('q') || 'high',
      // gota do exsudato (luz nasce com ela): o 2,5D nao pode importar de src/
      exudateDropletState,
    });
    if (showPanel25D) {
      module.mount25DPanel?.({
        renderer25D,
        isActive: () => render25DActive,
        setActive: value => setVfx(value, { save: false, quiet: true }),
      });
    }
    window.miguelito25D = renderer25D;
    return renderer25D;
  }).catch(error => {
    console.error('[2,5D] o renderizador WebGL nao carregou; seguindo em 2D', error);
    vfxLoading = null;
    throw error;
  });
  return vfxLoading;
}

async function setVfx(on, { save = true, quiet = false } = {}) {
  if (!on) {
    render25DActive = false;
    renderer25D?.setVisible(false);
    if (save) saveVfxPreference(false);
    syncVfxUi();
    if (!quiet) narrate(sim.state, 'system.vfx-off');
    return;
  }
  try {
    await ensureRenderer25D();
    render25DActive = true;
    if (save) saveVfxPreference(true);
    syncVfxUi();
    if (!quiet) narrate(sim.state, 'system.vfx-on');
  } catch (_) {
    render25DActive = false;
    if (save) saveVfxPreference(false);
    syncVfxUi();
    narrate(sim.state, 'system.vfx-failed');
  }
}

vfxButton?.addEventListener('click', event => {
  event.preventDefault();
  setVfx(!render25DActive);
  vfxButton.blur();
});

// Para comparar (e para os testes): true = 2,5D, false = 2D original.
window.miguelito25DMode = value => {
  if (typeof value === 'boolean') setVfx(value, { save: false, quiet: true });
  return render25DActive;
};

if (render25DRequested) setVfx(true, { save: false, quiet: true });
syncVfxUi();

// ---- Zoom do primeiro nodulo (rhizobium-nodulation.js marca o sitio) -------
// A camera se aproxima do sitio, acompanha as cinco etapas no tempo normal e
// volta ao Miguelito quando o nodulo amadurece. O jogo continua por baixo e o
// zoom nao pode ser pulado. Saidas de seguranca: a colonia sumiu, o fim da
// fase assumiu a camera, ou a nodulacao ficou parada por falta de carbono.
// 2,5x mais perto que o zoom em que o jogador esta (relativo, nao absoluto).
const NODULE_ZOOM_FACTOR = 2.5;
const NODULE_ZOOM_IN = .9;
const NODULE_ZOOM_OUT = .9;
const NODULE_HOLD_AFTER_MATURE = 1.6;
const NODULE_STALL_LIMIT = 5;

function easeInOut(t) { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); }

function viewSize(zoomValue) {
  return { w: (canvas.width || 1280) / zoomValue, h: (canvas.height || 720) / zoomValue };
}

function noduleFraming(site) {
  const zoomValue = (nodShow.back || 1.45) * NODULE_ZOOM_FACTOR;
  const { w, h } = viewSize(zoomValue);
  const fx = site.x;
  const fy = (site.surfaceY || 0) + (site.depth || 24) * .6;
  return { x: fx - w / 2, y: fy - h / 2, zoom: zoomValue };
}

function playerFraming(zoomValue) {
  const pl = sim.state.player;
  const { w, h } = viewSize(zoomValue);
  return { x: Math.max(0, pl.x + pl.w / 2 - w / 2), y: pl.y + pl.h / 2 - h * .61, zoom: zoomValue };
}

function mixFraming(a, b, t) {
  const k = easeInOut(t);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, zoom: a.zoom + (b.zoom - a.zoom) * k };
}

function stopNodulationShowcase() {
  if (nodShow.phase !== 'idle' && !phaseFinale.active) cameraView.endCinematic();
  Object.assign(nodShow, { phase: 'idle', site: null, t: 0, from: null, stalled: 0, after: 0 });
}

function updateNodulationShowcase(dt) {
  const level = sim.state.level;
  if (nodShow.phase === 'idle') {
    const site = level?.nodulationShowcase;
    if (!site) return;
    level.nodulationShowcase = null;
    if (site.mature || phaseFinale.active) return;
    const start = cameraView.beginCinematic();
    if (!start) return;
    Object.assign(nodShow, {
      phase: 'in', site, t: 0, stalled: 0, after: 0,
      from: { x: start.x, y: start.y, zoom: start.zoom }, back: start.zoom,
    });
  }
  // o fim da fase assume a camera: sai sem devolver nada
  if (phaseFinale.active) { Object.assign(nodShow, { phase: 'idle', site: null }); return; }
  const site = nodShow.site;
  const alive = (level?.rhizobiumNodules || []).includes(site);
  nodShow.t += dt;

  if (nodShow.phase === 'in' || nodShow.phase === 'hold') {
    if (nodShow.phase === 'in') {
      cameraView.setCinematic(mixFraming(nodShow.from, noduleFraming(site), nodShow.t / NODULE_ZOOM_IN));
      if (nodShow.t >= NODULE_ZOOM_IN) { nodShow.phase = 'hold'; nodShow.t = 0; }
    } else {
      cameraView.setCinematic(noduleFraming(site));
    }
    nodShow.stalled = site.paused ? nodShow.stalled + dt : 0;
    if (site.mature) nodShow.after += dt;
    const done = !alive
      || nodShow.after >= NODULE_HOLD_AFTER_MATURE
      || nodShow.stalled >= NODULE_STALL_LIMIT;
    if (done) {
      const cur = sim.state;
      nodShow.from = { x: cur.cameraX || 0, y: cur.cameraY || 0, zoom: cur.cameraZoom || nodShow.back };
      nodShow.phase = 'out';
      nodShow.t = 0;
    }
    return;
  }
  if (nodShow.phase === 'out') {
    cameraView.setCinematic(mixFraming(nodShow.from, playerFraming(nodShow.back), nodShow.t / NODULE_ZOOM_OUT));
    if (nodShow.t >= NODULE_ZOOM_OUT) stopNodulationShowcase();
  }
}

// Durante o zoom do primeiro nodulo a explicacao de cada etapa sai do topo da
// tela (fora do quadro, no celular) e aparece junto do nodulo, como o texto do
// Bacillus na fase 1: so texto com glow (drawWorldLabel), no mundo.
const NODULE_STAGE_TEXT = {
  recognition: 'Reconhecimento: raiz e Rhizobium trocam sinais',
  'root-hair-curl': NARRATION['rhizobium.curl'].text,
  'infection-thread': NARRATION['rhizobium.thread'].text,
  primordium: NARRATION['rhizobium.primordium'].text,
  'young-nodule': NARRATION['rhizobium.young'].text,
  'mature-nodule': NARRATION['rhizobium.mature'].text,
};
const NODULE_TOAST_TEXTS = new Set(['rhizobium.curl', 'rhizobium.thread', 'rhizobium.primordium', 'rhizobium.young', 'rhizobium.mature']
  .map(id => NARRATION[id].text));

function noduleShowcaseActive() {
  return nodShow.phase === 'in' || nodShow.phase === 'hold';
}

function drawNoduleCaption(target) {
  if (!noduleShowcaseActive() || !nodShow.site) return;
  const site = nodShow.site;
  const text = NODULE_STAGE_TEXT[site.stage];
  if (!text) return;
  if (nodShow.captionStage !== site.stage) { nodShow.captionStage = site.stage; nodShow.captionAt = performance.now(); }
  const fadeIn = Math.min(1, (performance.now() - nodShow.captionAt) / 350);
  const zoomValue = sim.state.cameraZoom || 1;
  // tamanho proporcional a altura do canvas (vale para qualquer densidade de
  // tela) e posicao abaixo do nodulo, dentro do bloco da raiz: acima ficam os
  // Rhizobium e o Miguelito
  const screenPx = Math.max(16, (canvas.height || 720) * .036);
  const visibleW = sim.state.visibleWorldWidth || (canvas.width / zoomValue);
  const visibleH = sim.state.visibleWorldHeight || (canvas.height / zoomValue);
  const frameY = (sim.state.cameraY || 0) + visibleH / 2;
  target.save();
  target.translate(-(sim.state.cameraX || 0), 0);
  drawWorldLabel(target, site.x, frameY + visibleH * .3, text, {
    color: '#ffe58f',
    font: `900 ${(screenPx / zoomValue).toFixed(2)}px Inter,system-ui`,
    glow: screenPx * .6 / zoomValue,
    alpha: fadeIn,
    maxWidth: visibleW * .92,
  });
  target.restore();
}

// Dica do tunel baixo: ao se aproximar da entrada (o narrador garante uma vez
// por campanha).
function announceLowTunnel() {
  const st = sim.state;
  if (st.gameState !== 'play' || !st.player) return;
  const px = st.player.x + st.player.w / 2;
  for (const d of st.level?.ceilingDrops || []) {
    if (px < d.entryX - 380 || px > d.entryX) continue;
    if (Math.abs((st.player.y + st.player.h) - d.floorY) > 140) continue;
    if (d.phosphate && d.crystal && !d.crystal.broken) narrate(st, 'tunnel.phosphate');
    else if (!d.merged) narrate(st, st.player.canJetpack ? 'tunnel.dash-jetpack' : 'tunnel.dash');
    return;
  }
}

// ---- Particulas de evento (physics-vfx-director.js) --------------------------
// Inoculacao, vigor e fosfato vem da simulacao (fila de eventos); a comemoracao
// do fim da fase e o pulso da raiz final sao disparados aqui, pela cinematica.

function drawEventParticles(target) {
  // fogos aditivos so no 2D; no 2,5D o brilho vem dos emissores HDR (bloom)
  physicsVfx.particles.render(target, sim.state.cameraX || 0, 'light', sim.state.time || 0, { additive: !(renderer25D && render25DActive) });
}
// Materia com fisica (torroes, fragmentos, celulas): camada iluminada, na
// frente do terreno; a parte luminosa (gotas, esporos, aneis) vai com os
// efeitos de luz em drawEventParticles.
function drawPhysicsMatter(target) {
  physicsVfx.particles.render(target, sim.state.cameraX || 0, 'matter', sim.state.time || 0);
}

function finalRootPoints(goal) {
  if (!goal) return [];
  const gx = Number(goal.x) || 0;
  const anchorY = (Number(goal.y) || 0) + FINAL_ROOT_COLLAR_OFFSET;
  const collarY = Number.isFinite(goal.collarY) ? goal.collarY : anchorY;
  const toWorld = p => ({ x: gx + p.x * FINAL_ROOT_SCALE, y: anchorY + p.y * FINAL_ROOT_SCALE });
  const pts = FINAL_ROOT_MAIN_LOCAL.map(toWorld).reverse();
  // trecho reto ate o colo quando a superficie subiu
  for (let y = anchorY - 60; y > collarY; y -= 60) pts.push({ x: gx, y });
  if (collarY < anchorY) pts.push({ x: gx, y: collarY });
  return pts;
}

// Eixo (da ponta ao colo) e ramos da raiz final, para a onda da comemoracao
// percorrer a raiz inteira.
function finalRootPath(goal) {
  const main = finalRootPoints(goal);
  if (!main.length) return null;
  const gx = Number(goal.x) || 0;
  const anchorY = (Number(goal.y) || 0) + FINAL_ROOT_COLLAR_OFFSET;
  const toWorld = p => ({ x: gx + p.x * FINAL_ROOT_SCALE, y: anchorY + p.y * FINAL_ROOT_SCALE });
  return { main, branches: FINAL_ROOT_BRANCHES_LOCAL.map(branch => branch.map(toWorld)) };
}

// Organismos que o Miguelito ja conheceu e tem arte de sprite: sao eles que
// aparecem na comemoracao (rodeando-o e escoltando a onda da raiz).
const FINALE_SPRITE_TYPES = { rhizobium: 'rhizobium', azospirillum: 'azospirillum', pseudomonas: 'pseudomonas', bacillus: 'bacillus', myco: 'micorriza', mycorrhiza: 'micorriza', trichoderma: 'trichoderma' };
function finaleOrganismTypes() {
  const seen = new Set();
  for (const id of sim.state.discoveredMicrobes || []) {
    const type = FINALE_SPRITE_TYPES[id];
    if (type) seen.add(type);
  }
  return [...seen];
}

// Aquecimento das folhas de sprite no 2,5D.
//
// As folhas de organismo so eram pedidas no primeiro desenho: na fase 3, o
// Azospirillum/Trichoderma entrava na tela, a folha carregava e subia para a
// GPU naquele instante — 6 quadros perdidos, bem quando o jogador pula para
// avancar (registro de 3/12). Agora todas as folhas sao pedidas na abertura
// (organismSprites.preload) e sobem para a GPU AQUI, na troca de fase, dentro
// do quadro de carga que ja e longo. O cronometro fica so de reserva, para
// folha que ainda estava baixando.
function warmSpritesNow() {
  const r = renderer25D;
  if (!r?.warmSprites) return 0;
  try { return r.warmSprites(renderer.loadedSpriteImages?.() || []); } catch (_) { return 0; }
}
function scheduleSpriteWarmup() {
  organismSprites.preload();
  warmSpritesNow();
  if (window.__spriteWarmupTimer) clearInterval(window.__spriteWarmupTimer);
  let ticks = 0;
  window.__spriteWarmupTimer = setInterval(() => {
    ticks++;
    warmSpritesNow();
    if (ticks >= 8) { clearInterval(window.__spriteWarmupTimer); window.__spriteWarmupTimer = null; }
  }, 1500);
}

function updateEventParticles(dt, frozen) {
  const mode = phaseFinale.mode;
  if (mode !== finaleVfxMode) {
    const player = sim.state.player;
    if (finaleVfxMode === 'idle' && (mode === 'celebrate' || mode === 'rootPulse') && player) {
      const types = finaleOrganismTypes();
      physicsVfx.celebrate(player.x + player.w / 2, player.y + player.h / 2, phaseFinale.celebrationSeconds, player.y + player.h, { types });
      // a onda percorre a raiz inteira durante a comemoracao e chega ao colo
      // no pulso da raiz (rootPulse, 0,9 s)
      const wave = mode === 'celebrate' ? phaseFinale.celebrationSeconds + .9 : .9;
      // os fogos grandes nascem no trecho da raiz que esta no enquadramento
      const st = sim.state;
      const view = Number.isFinite(st.visibleWorldWidth) ? { x: st.cameraX || 0, y: st.cameraY || 0, w: st.visibleWorldWidth, h: st.visibleWorldHeight || st.visibleWorldWidth * .56 } : null;
      // o caule do feijoeiro (nasce no reveal): os pulsos seguintes sobem por ele
      const stem = () => {
        const v = phaseFinale.view;
        if (!v?.collar || !(v.growth > .02)) return [];
        return beanPlantStemPath({ collarX: v.collar.x, collarY: v.collar.y, scale: v.BEAN_PLANT_SCALE, plantState: v.plantState, growth: v.growth, time: v.clock });
      };
      physicsVfx.rootWave(finalRootPath(st.level?.goal), wave, { view, stem });
    }
    finaleVfxMode = mode;
  }
  if (!frozen) physicsVfx.update(dt, sim.state);
}

// Musica da calmaria: entra quando o Miguelito esta dentro de um halo ativo e
// sai quando ele sai (ou o halo se desfaz). Atraso nas duas pontas para nao
// alternar na borda.
let calmMusicOn = false;
let calmMusicTimer = 0;
let wormMusicOn = false;
function updateCalmMusic(dt) {
  const st = sim.state;
  const p = st.player;
  const level = st.gameState === 'play' && p && st.calm
    ? st.calm.at(p.x + p.w / 2, p.y + p.h / 2)
    : 0;
  const want = calmMusicOn ? level > .15 : level > .55;
  calmMusicTimer = want === calmMusicOn ? 0 : calmMusicTimer + dt;
  // Minhoca gigante: a partir da aparicao o tema dela E a musica da fase (inteira,
  // em loop, ate a fase acabar) e passa por cima da calmaria.
  // Independe de cartao/pausa (gameState): o tema nao cai quando um cartao
  // abre, e e reafirmado a cada quadro (setMusicOverride e idempotente) para
  // ninguem o derrubar por baixo.
  const wormTheme = Boolean(st.giantWorm?.musicOn);
  const wormChanged = wormTheme !== wormMusicOn;
  wormMusicOn = wormTheme;
  if (wormMusicOn) gameAudio.setMusicOverride?.('musicGiantWorm');
  else if (wormChanged) gameAudio.setMusicOverride?.(calmMusicOn ? 'musicCalmaria' : null);
  if (calmMusicTimer >= (want ? .6 : 1.8)) {
    calmMusicOn = want;
    calmMusicTimer = 0;
    if (!wormMusicOn) gameAudio.setMusicOverride?.(calmMusicOn ? 'musicCalmaria' : null);
  }
}

function renderWorld() {
  if (renderer25D && render25DActive) {
    renderer25D.renderFrame(drawWorldLayers25D);
    return;
  }
  renderer25D?.setVisible(false);
  if (frameProfiler.active || Object.values(window.miguelitoCusto2D || {}).some(Boolean)) { renderWorldProfiled(); return; }
  // Limpeza defensiva em coordenadas de TELA, antes de qualquer zoom/camera:
  // garante que nenhum quadro residual sobreviva na faixa que o fundo do mundo
  // nao cobrir. Precisa vir ANTES de cameraView.apply — depois do zoom, um
  // clearRect(0,0,canvas.width,canvas.height) nao cobriria a tela inteira.
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  ctx.save();
  try {
    cameraView.apply(ctx);
    renderer.render();
    // Superficie, ceu e feijoeiro entram AQUI, no mundo real da fase e dentro da
    // mesma transformacao de camera. Depois do renderizador porque o fundo dele
    // e ancorado no viewport e cobriria o ceu; o recorte acima da superficie
    // garante que nada do subsolo — plataforma, organismo, particula, raiz ou
    // jogador — seja repintado.
    phaseFinale.renderWorldLayer(ctx);
    sim.state.level.traversalDebugVisible = showDebug;
    platformVisuals.drawWorld(ctx);
    // Na cena de entrada o Miguelito está na superfície ou dentro do túnel —
    // na frente do céu e da camada de solo, que são desenhados depois dele.
    if (sim.state.introFall) {
      ctx.save();
      ctx.translate(-(sim.state.cameraX || 0), 0);
      renderer.drawPlayer();
      ctx.restore();
    }
    lighting?.renderPlatformDepth(ctx);
    drawContactShadow(ctx, sim.state);
    drawPhysicsMatter(ctx);
    rhizoctoniaControl.render(ctx);
    ralstoniaControl.render(ctx);
    sim.pseudomonasSiderophores.renderDeposits(ctx);
    sim.ecology.render(ctx);
    sim.meloidogyneLifecycle.render(ctx);
    sim.beneficialInoculants.render(ctx);
    sim.pseudomonasSiderophores.render(ctx);
    sim.opportunisticFungus.render(ctx);
    sim.azospirillumRootGrowth.render(ctx);
    sim.rhizobiumNodulation.render(ctx);
    sim.nitrogenRootDevelopment.render(ctx);
    sim.trichodermaColonies.render(ctx);
    sim.trichoderma.render(ctx);
    trichodermaRhizoctoniaControl.render(ctx);
    trichodermaMeloidogyneControl.render(ctx);
    sim.mycorrhizaStructures.render(ctx);
    sim.mycorrhiza.render(ctx);
    sim.goal.render(ctx);
    sim.gameplay.render(ctx);
    sim.bacillusBioprotection.render(ctx);
    sim.phosphateSolubilization.render(ctx);
    fixedBlockRuntime.render(ctx);
    // Luz por ultimo no mundo: escurece o fundo, recorta as fontes de luz e
    // acrescenta feixes e primeiro plano. So visual; nao le nada da fisica.
    lighting?.render(ctx, { finaleActive: phaseFinale.active });
    // calmaria (Pseudomonas + Bacillus): no 2,5D quem faz e o passe final da GPU
    drawCalmGrade2D(ctx, sim.state);
    drawCalmSparkles(ctx, sim.state);
    drawEventParticles(ctx);
    drawNoduleCaption(ctx);
    platformVisuals.renderLabel(ctx);
  } finally {
    ctx.restore();
  }
}

// Mesmo quadro de renderWorld, em trechos medidos (?perfil=1) e com trechos
// que podem ser pulados pelo painel ("Teste de custo"): pular um trecho mostra
// quanto FPS ele custa NESTE aparelho, inclusive celular e tablet.
window.miguelitoCusto2D = { fundo: false, terreno: false, luz: false, efeitos: false };
function renderWorldProfiled() {
  const P = frameProfiler;
  const skip = window.miguelitoCusto2D;
  P.frame();
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
  ctx.save();
  try {
    cameraView.apply(ctx);
    renderer.prepareFrame();
    if (!skip.fundo) P.run('fundo (gradiente + backdrop + paralaxe)', () => renderer.drawBackground());
    if (!skip.efeitos) P.run('mundo (raizes, exsudatos, jogador, microbios)', () => renderer.drawWorld());
    else { ctx.save(); ctx.translate(-(sim.state.cameraX || 0), 0); renderer.drawPlayer(); ctx.restore(); }
    P.run('final/superficie', () => phaseFinale.renderWorldLayer(ctx));
    if (!skip.terreno) P.run('terreno (plataformas)', () => { sim.state.level.traversalDebugVisible = showDebug; platformVisuals.drawWorld(ctx); });
    if (!skip.luz) P.run('profundidade das plataformas (luz)', () => lighting?.renderPlatformDepth(ctx));
    P.run('sombra de contato', () => drawContactShadow(ctx, sim.state));
    P.run('materia com fisica (torroes, fragmentos)', () => drawPhysicsMatter(ctx));
    const subs = [
      ['rhizoctoniaControl', rhizoctoniaControl], ['ralstoniaControl', ralstoniaControl],
      ['ecology', sim.ecology], ['meloidogyne', sim.meloidogyneLifecycle], ['inoculants', sim.beneficialInoculants],
      ['siderophores', sim.pseudomonasSiderophores], ['opportunisticFungus', sim.opportunisticFungus],
      ['azospirillum', sim.azospirillumRootGrowth], ['rhizobium', sim.rhizobiumNodulation],
      ['nitrogenRoot', sim.nitrogenRootDevelopment], ['trichodermaColonies', sim.trichodermaColonies],
      ['trichoderma', sim.trichoderma], ['trichoRhizoctonia', trichodermaRhizoctoniaControl],
      ['trichoMeloidogyne', trichodermaMeloidogyneControl], ['mycorrhizaStructures', sim.mycorrhizaStructures],
      ['mycorrhiza', sim.mycorrhiza], ['goal', sim.goal], ['gameplay', sim.gameplay],
      ['bacillus', sim.bacillusBioprotection], ['phosphate', sim.phosphateSolubilization], ['fixedBlocks', fixedBlockRuntime],
    ];
    if (!skip.efeitos) {
      P.run('siderophores (depositos)', () => sim.pseudomonasSiderophores.renderDeposits(ctx));
      for (const [name, sys] of subs) P.run(name, () => sys.render(ctx));
    }
    if (!skip.luz) P.run('iluminacao 2D (escurecer + recortes + feixes)', () => lighting?.render(ctx, { finaleActive: phaseFinale.active }));
    P.run('particulas de efeito (inoculacao, comemoracao)', () => drawEventParticles(ctx));
    drawNoduleCaption(ctx);
    P.run('rotulos', () => platformVisuals.renderLabel(ctx));
  } finally {
    ctx.restore();
  }
}

function loop(now) {
  // A fazendinha cobre a tela inteira e tem a propria cena: o jogo nem simula
  // nem desenha enquanto ela esta aberta (o mundo fica congelado).
  if (farmView.isOpen) {
    lastTime = now;
    requestAnimationFrame(loop);
    return;
  }
  try {
    const dt = Math.max(0, Math.min((now - lastTime) / 1000, .1));
    lastTime = now;
    hitchLog.begin();

    const tutorialManager = window.miguelitoTutorial || null;
    const advanced = advanceGameplayFrame({
      state: sim.state,
      // Menu de pausa aberto congela o mundo pelo mesmo caminho do tutorial.
      manager: pauseMenu.isOpen || arrivalTour.blocking || farmView.isOpen ? { isOpen: true } : tutorialManager,
      sim,
      dt,
      advance: frameDt => {
        rhizoctoniaControl.prepare(frameDt);
        trichodermaRhizoctoniaControl.update(0);
        trichodermaMeloidogyneControl.update(0);
        sim.setInputs(sim.state.introFall?.stage === 'title' ? {} : keys);
        sim.step(frameDt);
        fixedBlockRuntime.update(frameDt);
        updateIntroFall();
        rhizoctoniaControl.update(frameDt);
        trichodermaRhizoctoniaControl.update(frameDt);
        trichodermaMeloidogyneControl.update(frameDt);
        ralstoniaControl.update(frameDt);
        pathogenArrival.update(frameDt);
        maybeAdvanceCampaign();
        cameraView.update(frameDt);
      },
    });
    updateCalmMusic(dt);
    gameAudio.update(dt);
    // Depois de `sim.step`: as posições e os estados dos processos deste quadro
    // já estão atualizados, então pan, ganho e limite de vozes usam o presente.
    biologicalAudio.update(dt);
    // O desbloqueio pode vir de qualquer clique no jogo: o botao acompanha.
    if (gameAudio.isUnlocked() !== soundButtonUnlocked) {
      soundButtonUnlocked = gameAudio.isUnlocked();
      updateSoundButton();
      // Terceira passada: antes do desbloqueio o AudioContext pode nem existir,
      // e `preloadBiologicalGroup` sai sem carregar nada. Assim que o jogador
      // libera o som, os grupos da fase são buscados de imediato.
      if (soundButtonUnlocked) preloadPhaseBiologicalAudio();
    }
    if (advanced) tutorialManager?.updateAutomaticPresentation?.(dt);
    if (advanced) maybeAnnounceTraversalEncounter();
    // ANTES de desenhar: e este passo que move a camera real e o crescimento da
    // planta que `renderWorld` vai usar. Fica fora do `advance` de proposito —
    // a cinematica roda pelo relogio real do quadro e nao depende de o mundo ter
    // avancado (um cartao de tutorial aberto congela o jogo, nao a cena).
    phaseFinale.update(dt);
    updateEventParticles(dt, pauseMenu.isOpen || Boolean(tutorialManager?.isOpen));
    updateNodulationShowcase(pauseMenu.isOpen || tutorialManager?.isOpen ? 0 : dt);
    arrivalTour.update(pauseMenu.isOpen ? 0 : dt);
    announceLowTunnel();
    hitchLog.mark('sim');
    renderWorld();
    hitchLog.mark('render');
    // Cartao em coordenadas de tela, fora da transformacao do mundo.
    phaseFinale.renderOverlay(ctx);
    // Radar de Ralstonia e nematoide (borda da tela; so alvos fora do quadro)
    if (!phaseFinale.active) {
      // quantos sinais estao na borda: o cartao do radar abre no primeiro
      sim.state.threatRadarSignals = drawThreatRadar(ctx, sim.state, canvas, now / 1000, Boolean(coarsePointerQuery?.matches));
    } else sim.state.threatRadarSignals = 0;
    const finaleVisible = phaseFinale.active;
    if (finaleVisible !== hudHiddenByFinale) {
      hudHiddenByFinale = finaleVisible;
      document.body.classList.toggle('phase-finale', finaleVisible);
    }
    updateTouchAbilityVisibility();

    // O objetivo da fase agora e dito pelo cartao de abertura. Manter a mesma
    // frase presa no canto o tempo todo so gastava atencao — quem esquecer tem
    // o GUIA. Fica so o numero da fase, curto.
    // No fim da fase mission deixa de ser objetivo e passa a ser a mensagem de
    // conclusao; encurtar ali apagaria justamente o que precisa ser lido.
    if (sim.state.mission) {
      missionDiv.textContent = sim.state.gameState === 'end'
        ? sim.state.mission
        : `Fase ${displayPhaseNumber(campaign)}`;
    }

    // Mesmo com o jogo pausado: um cartão que acabou de abrir cobre a
    // mensagem de ciência correspondente.
    sim.narrator.observeTutorial();
    const toastKey = `${sim.state.toast}|${sim.state.toastCardId || ''}|${sim.state.toastSerial || 0}`;
    if (noduleShowcaseActive() && NODULE_TOAST_TEXTS.has(sim.state.toast)) {
      // ja esta escrito junto do nodulo; nao repete no topo
      if (toastDiv.className === 'show') toastDiv.className = '';
      lastToast = toastKey;
    }
    if (sim.state.toastTime > 0 && sim.state.toast && toastKey !== lastToast) {
      toastTextSpan.textContent = sim.state.toast;
      const cardId = sim.state.toastCardId || '';
      toastCardButton.hidden = !cardId;
      toastCardButton.dataset.cardId = cardId;
      toastDiv.className = 'show';
      lastToast = toastKey;
    }
    if (sim.state.toastTime <= 0 && toastDiv.className === 'show') {
      toastDiv.className = '';
      lastToast = '';
    }

    const player = sim.state.player;
    // O seletor manda: o HUD mostra o item escolhido, nao uma ordem de prioridade.
    const selected = sim.inoculumSelection.current;
    const totalCarregado = sim.inoculumSelection.options().length;
    // Salto duplo e Dash eram texto permanente no HUD. Sao poderes que o
    // jogador ja tem para sempre: uma vez aprendidos, o lembrete vira ruido.
    // Estoque: o que eu tenho. Numero grande, rotulo pequeno, um chip por coisa.
    const availablePhosphate = (sim.state.level.availablePhosphatePools || [])
      .reduce((sum, pool) => sum + (pool.amount || 0), 0);
    const chips = [];
    if (selected) {
      chips.push({
        kind: 'hand', icon: selected.kind === 'exudate' ? 'exudate' : 'microbe',
        organism: selected.kind === 'organism' || selected.kind === 'trichoderma' ? selected.type : null,
        label: selected.label, value: selected.count,
        key: 'E', swap: totalCarregado > 1 ? `↓ ${totalCarregado}` : '',
      });
    }
    chips.push({ icon: 'soil', label: 'Solo', value: Math.round(player.soil) });
    chips.push({ icon: 'hope', label: 'Esperança', value: Math.round(player.hope) });
    chips.push({ icon: 'exudate', label: 'Exsudatos', value: player.exudates });
    if (player.canPhosphateSolubilization && (!selected || (selected.id !== 'phos' && selected.kind !== 'phos'))) {
      // Pulso guardado: o chip vira aviso de "pronto para disparar", em vez de
      // so mostrar a porcentagem de carga.
      chips.push(player.phosphatePulseArmed
        ? { icon: 'phosphate', label: 'Pulso P', value: 'pronto ⟶ E' }
        : { icon: 'phosphate', label: 'Carga P', value: `${Math.round((player.phosphateCharge || 0) * 100)}%` });
    }
    renderStockChips(chips);

    // Alertas: so nascem quando ha problema, e ai tem cor propria. Antes eram
    // mais um trecho igual aos outros no meio da mesma frase.
    const alerts = [];
    if (player.fungalContamination > .01) {
      alerts.push({ text: `Contaminação fúngica ${Math.round(player.fungalContamination * 100)}%`, grave: player.fungalContamination > .4 });
    }
    if (player.infection > .01) {
      alerts.push({ text: `Infecção ${Math.round(player.infection * 100)}%`, grave: player.infection > .5 });
    }
    if (sim.meloidogyneLifecycle.infestationPercent > 2) {
      alerts.push({ text: `Meloidogyne ${sim.meloidogyneLifecycle.infestationPercent.toFixed(0)}%`, grave: sim.meloidogyneLifecycle.infestationPercent > 45 });
    }
    if (rhizoctoniaControl.activeCount) {
      alerts.push({ text: `Rhizoctonia ${rhizoctoniaControl.controlledCount}/${rhizoctoniaControl.activeCount} contida${rhizoctoniaControl.activeCount > 1 ? 's' : ''}` });
    }
    // A disseminação não tem chip: a contagem regressiva já aparece no mundo,
    // sobre a raiz-alvo. No celular o resumo da Ralstonia também sai — a lista
    // de objetivos já cobre, e a tela é pequena.
    const touchLayout = document.documentElement.classList.contains('touch-device');
    if (ralstoniaControl.focusCount && !touchLayout) {
      const contidos = ralstoniaControl.containedCount;
      alerts.push({
        text: `Ralstonia: ${ralstoniaControl.focusCount} foco${ralstoniaControl.focusCount > 1 ? 's' : ''}`
          + `${contidos ? ` · ${contidos} contido${contidos > 1 ? 's' : ''}` : ''}`
          + ` · transporte ${Math.round(ralstoniaControl.averageTransport * 100)}%`,
      });
    }
    renderAlerts(alerts);

    sim.state.level.ecologicalScore = computeEcologicalScore(objectiveEvaluator);
    renderObjectives(campaign, objectiveEvaluator);
    const center = { x: player.x + player.w/2, y: player.y + player.h };
    const nearbyRoot = (sim.state.level.platforms || []).find(p => p.type === 'root' && center.x >= p.x && center.x <= p.x + p.w && Math.abs(center.y - p.y) < 20) || null;
    // `ralstoniaControl` vive no app, nao no simulador; o painel contextual
    // recebe a referencia para poder mostrar porta, cargas e disseminacao.
    if (!sim.ralstoniaControl) sim.ralstoniaControl = ralstoniaControl;
    // Atalho do Phase Lab: window.__ralstoniaLab.spawnFocus({stage:'critical'}) etc.
    if (!window.__ralstoniaLab) window.__ralstoniaLab = ralstoniaControl.lab;
    updateContextPanel(sim.state, nearbyRoot, document.getElementById('hud-context'), sim);
    updateJumpTouchButton(player);

    if (showDebug) {
      const logicIndex = currentLogicIndex();
      const info = levelData.debugInfo[logicIndex];
      const vigor = Math.round(sim.trichodermaColonies.vigorAverage * 100);
      const beneficialVigor = Math.round(sim.beneficialInoculants.vigorAverage * 100);
      const nitrogenAvailability = getNitrogenAvailability({
        state: sim.state,
        azospirillumNitrogen: sim.azospirillumNitrogen,
      });
      const fixation = nitrogenAvailability.symbioticRaw.toFixed(3);
      const associativeNitrogen = nitrogenAvailability.associativeRaw.toFixed(3);
      const ironRecovered = sim.pseudomonasSiderophores.ironRecovered.toFixed(1);
      const liveRoots = (sim.state.level.platforms || []).filter(root => root.type === 'root' && !root.final && !root.recovery && !root.mycorrhizaStructure);
      const rootHealth = liveRoots.length
        ? Math.round(liveRoots.reduce((sum, root) => sum + clamp(root.rootHealth ?? 1, 0, 1), 0) / liveRoots.length * 100)
        : 100;
      // Carimbo de build, injetado por scripts/build.cjs. Em `npm run dev`
      // (módulos soltos) ele não existe — e dizer "local" é a informação certa.
      const stamp = window.__BEANS_BUILD__;
      debugDiv.textContent = `BUILD: ${stamp ? `${stamp.commit} (${stamp.builtAt})${stamp.subject ? ` — ${stamp.subject}` : ''}` : 'local (sem bundle)'}`
        + `${optionalDetourVariant ? ` | modo ?v=${optionalDetourVariant}` : ' | modo padrao'}`
        + `\nCAMPANHA: ${campaign.seed} | Fase ${campaign.phase} — ${profile.title} [${profile.theme}]\nSEED: ${seed} [R=nova campanha | Tab=debug]\nTrecho ${Math.max(0, logicIndex + 1)}/${levelData.debugInfo.length}`
        + (info ? ` | ${info.primitive} | ${info.logic.difficultyTarget} | vão ${info.gap}px` : '')
        + `\nPoderes: salto ${campaign.unlocks.doubleJump ? '✓' : '—'} / dash ${campaign.unlocks.dash ? '✓' : '—'} / solubilizacao P ${campaign.unlocks.phosphateSolubilization ? '✓' : '—'} / pontes AM ${campaign.unlocks.mycorrhizaStructures ? '✓' : '—'} / raízes Azo ${campaign.unlocks.azospirillumRoots ? '✓' : '—'}`
        + `\nCâmera: ${cameraView.zoom.toFixed(2)}× [roda ou +/− | 0=restaurar]`
        + `\n${spriteDiagnostico()}`
        + `\n${audioDiagnostico()}`
        + `\nEcologia: ${sim.ecology.agents.length} organismos / ${sim.ecology.nicheCount} nichos`
        + `\nRhizoctonia: ${rhizoctoniaControl.activeCount} focos / ${rhizoctoniaControl.controlledCount} contidos por biocontrole`
        + `\nTrichoderma anti-Rhizoctonia: ${trichodermaRhizoctoniaControl.activeAttackCount} ataques · ${trichodermaRhizoctoniaControl.eliminatedCount} focos lisados · ${trichodermaRhizoctoniaControl.abortedCount} ataques interrompidos`
        + `\nRalstonia: ${ralstoniaControl.focusCount} focos / ${ralstoniaControl.activeFocusCount} ativos / ${ralstoniaControl.pendingFocusCount} pendentes / ${ralstoniaControl.neutralizedCount} neutralizados / ${ralstoniaControl.criticalCount} críticos · transporte médio ${Math.round(ralstoniaControl.averageTransport * 100)}%`
        + `\nRalstonia prevenidos=${ralstoniaControl.preventedCount} contidos=${ralstoniaControl.containedCount} disseminações=${ralstoniaControl.spreadEventCount} bloqueadas=${ralstoniaControl.blockedSpreadCount} sucedidas=${ralstoniaControl.successfulSpreadCount}`
        + (ralstoniaControl.foci.length ? `\n${ralstoniaControl.debugLines().join('\n')}` : '')
        + `\nMeloidogyne: ${sim.meloidogyneLifecycle.eggMassCount} massas (${sim.meloidogyneLifecycle.eggCount} ovos) / ${sim.meloidogyneLifecycle.juvenileCount} J2 livres / ${sim.meloidogyneLifecycle.penetratingCount} penetrando`
        + `\nTrichoderma anti-Meloidogyne: ${trichodermaMeloidogyneControl.activeAttackCount} ataques (${trichodermaMeloidogyneControl.eggAttackCount} ovos / ${trichodermaMeloidogyneControl.juvenileAttackCount} J2) · ${trichodermaMeloidogyneControl.eggsDestroyed} ovos inviabilizados · ${trichodermaMeloidogyneControl.eggMassesNeutralized} massas neutralizadas · ${trichodermaMeloidogyneControl.juvenilesDestroyed} J2 lisados`
        + `\nGalhas: ${sim.meloidogyneLifecycle.gallCount} totais / ${sim.meloidogyneLifecycle.matureGallCount} maduras / ${sim.meloidogyneLifecycle.femaleCount} fêmeas / saúde radicular média ${rootHealth}%`
        + `\nMicorriza AM: ${sim.mycorrhiza.tipCount} pontas / ${sim.mycorrhiza.branchCount} ramos / ${sim.mycorrhiza.arbusculeCount} arbúsculos`
        + `\nEstruturas AM: ${sim.mycorrhizaStructures.growingCount} crescendo / ${sim.mycorrhizaStructures.matureCount} maduras (${sim.mycorrhizaStructures.bridgeCount} pontes horizontais)`
        + `\nInoculantes: ${sim.beneficialInoculants.followerCount} seguindo / ${sim.beneficialInoculants.colonyCount} colônias / vigor médio ${beneficialVigor}%`
        + (sim.beneficialInoculants.colonySummary ? ` [${sim.beneficialInoculants.colonySummary}]` : '')
        + `\nBacillus: ${sim.bacillusBioprotection.matureBiofilmCount} biofilmes maduros / ${sim.bacillusBioprotection.sporulatedCount} esporulados / ${sim.bacillusBioprotection.germinatingCount} reativando`
        + `\nBioproteção: ${sim.bacillusBioprotection.fungiUnderAntibiosis} fungos sob antibiose / ${sim.bacillusBioprotection.protectedRootCount} raízes protegidas`
        + `\nFosfato: reserva Bacillus ${(sim.bacillusBioprotection.solubilizerEntries.reduce((sum, entry) => sum + (entry.phosphateMetaboliteReserve || 0), 0)).toFixed(2)} / carga ${(player.phosphateCharge || 0).toFixed(2)} / depositos ativos ${(sim.state.level.phosphateDeposits || []).filter(deposit => !deposit.broken).length} / insoluvel ${(sim.state.level.phosphateDeposits || []).reduce((sum, deposit) => sum + (deposit.remainingPhosphate || 0), 0).toFixed(2)} / disponivel ${availablePhosphate.toFixed(2)} / transportado ${sim.phosphateSolubilization.transportedPhosphate.toFixed(2)} / raiz ${sim.phosphateSolubilization.rootPhosphateStock.toFixed(2)}`
        + `\nSideróforos: ${sim.pseudomonasSiderophores.freeCount} livres / ${sim.pseudomonasSiderophores.loadedCount} com Fe³⁺ / Fe recuperado ${ironRecovered} / ${sim.pseudomonasSiderophores.fungiLimitedCount} fungos limitados`
        + `\nDepósitos Fe³⁺: ${sim.pseudomonasSiderophores.activeDepositCount}/${sim.pseudomonasSiderophores.depositCount} ativos / ${sim.pseudomonasSiderophores.activeColonyCount} colônias com reserva`
        + `\nEscadas Azo: ${sim.azospirillumRootGrowth.rootCount} totais / ${sim.azospirillumRootGrowth.growingCount} crescendo / ${sim.azospirillumRootGrowth.matureCount} maduras / ${sim.azospirillumRootGrowth.pausedCount} pausadas`
        + ` · N associativo ${associativeNitrogen} (${(nitrogenAvailability.associativeFraction * 100).toFixed(2)}%)`
        + ` · N simbiótico ${fixation} (${(nitrogenAvailability.symbioticFraction * 100).toFixed(2)}%)`
        + ` · N total ${nitrogenAvailability.percent.toFixed(2)}%`
        + ` · ${nitrogenAvailability.activeAzospirillumColonies} Azo / ${nitrogenAvailability.activeNodules} nódulos`
        + ` · sinergias ${sim.azospirillumNitrogen.synergizedNoduleCount}`
        + `\nRotas: ${levelData.traversalEncounterStats?.created || 0}/${levelData.traversalEncounterStats?.planned || 0} encontros · ${levelData.traversalEncounterStats?.fallbacks || 0} fallbacks`
        + traversalEncounterDebug(levelData)
        + optionalDetourDebug(levelData)
        + topologyDetourDebug(levelData)
        + phaseSilhouetteDebug(levelData)
        + `\nNodulação: ${sim.rhizobiumNodulation.siteCount} sítios / ${sim.rhizobiumNodulation.matureCount} maduros / ${sim.rhizobiumNodulation.activeCount} ativos / FBN ${fixation}`
        + (sim.rhizobiumNodulation.incompatibleCount ? ` / ${sim.rhizobiumNodulation.incompatibleCount} sem hospedeiro` : '')
        + `\nTrichoderma: ${sim.trichodermaColonies.followerCount} seguindo / ${sim.trichodermaColonies.colonyCount} colônias / vigor médio ${vigor}%`
        + `\nHifas de ataque: ${sim.trichoderma.tipCount} pontas / ${sim.trichoderma.attackCount} alvos / ${sim.trichoderma.searchCount} em busca`
        + `\nInterações: ${sim.gameplay.cloudCount} nuvens / ${sim.gameplay.biofilmCount} biofilmes`
        + azospirillumChallengeDebug(sim)
        + jetpackDebug(sim);
    }

    if (hitchLog.enabled) {
      hitchLog.end({
        state: sim.state,
        particles: physicsVfx.particles.count,
        budding: (sim.state.level?.exudates || []).filter(e => !e.taken && Number.isFinite(e.bud) && e.bud < 1).length,
        sheets: renderer25D?.spriteSheets?.length ?? -1,
      });
    }
    requestAnimationFrame(loop);
  } catch (error) {
    // Sem repedir o quadro aqui, qualquer excecao pontual congelava o jogo para
    // sempre: o erro era escrito no painel e o loop simplesmente parava. Agora a
    // partida continua e o erro fica registrado, visivel com Tab.
    loopErrorCount++;
    debugDiv.textContent = `ERRO (${loopErrorCount}): ${error.message}\n${error.stack}`;
    if (loopErrorCount === 1) {
      console.error('Erro no loop principal:', error);
      narrate(sim.state, 'system.loop-error');
    }
    // Uma falha que se repete a cada quadro nao deve inundar o console nem
    // impedir de jogar, mas tambem nao pode ser escondida.
    if (loopErrorCount < LOOP_ERROR_LIMIT) {
      requestAnimationFrame(loop);
    } else if (loopErrorCount === LOOP_ERROR_LIMIT) {
      debugDiv.classList.remove('hidden');
      debugDiv.textContent = `ERRO PERSISTENTE apos ${LOOP_ERROR_LIMIT} quadros:\n${error.message}\n${error.stack}`;
    }
  }
}

requestAnimationFrame(loop);
