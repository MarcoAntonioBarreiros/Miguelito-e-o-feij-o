// A MINHOCA GIGANTE — evento compartilhado (2D e 2,5D)
// =====================================================
//
// Decisao (Marco, 4/dez/2026): a minhoca tem funcao e tem pistas, e nada
// escrito — a crianca percebe e fica maravilhada.
//
//   FUNCAO   bioindicadora de solo vivo: aparece quando a pontuacao ecologica
//            da fase se sustenta alta (quem cuida do solo "ganha" o evento) e
//            rende bonus de colheita (+50 % de moedas na fase em que apareceu).
//   PISTAS   em sequencia, como no cinema (a baleia e anunciada pelos peixes):
//              pressagio  o fundo esvazia (camada de biologia some / plancton
//                         some), sub-grave crescendo (`minhoca_3`, inteiro);
//              tremor     micro-tremor de camera, graos caindo dos torroes,
//                         Miguelito parado vira para o lado de onde ela vem,
//                         vibracao no celular, `graos_3` uma vez;
//              passagem   ela atravessa o fundo; `minhoca_3` + `graos_2` em
//                         loop (inteiros), a musica vira o tema dela ("The
//                         Weight of the Pulse", inteira, em loop ate o fim da
//                         fase);
//              rastro     coprolitos pastel no solo do fundo, esmaecendo.
//
// Este modulo e a verdade do evento: decide SE e QUANDO, avanca os estagios e
// publica `state.giantWorm` para os renderizadores (silhueta 2D, corpo GL) e
// para o app (musica, relatorio). Nao desenha, nao toca musica — so pede.
//
// Nada aqui consome o RNG do nivel: a semente e propria (`${seed}:minhoca`).
import { createRandom } from './random.js';

export const GIANT_WORM = Object.freeze({
  minPhaseSeconds: 25,       // a fase precisa estar em andamento
  scoreThreshold: .6,        // pontuacao ecologica que define "solo vivo"
  scoreHoldSeconds: 10,      // ... sustentada por este tempo
  chance: .35,               // raridade entre fases elegiveis
  guaranteeByPhase: 7,       // quem chegou aqui com solo vivo e nunca viu, ve
  omenSeconds: 11,           // `minhoca_3` sobe por ~11 s ...
  tremorSeconds: 4,          // ... sustenta ~3 s e corta: a cabeca entra
  trailSeconds: 30,
  coinBonus: 1.5,            // moedas da colheita x1,5 na fase em que apareceu
  storageKey: 'mig.giantWorm',
  // corpo (mesmos numeros da minhoca 2,5D aprovada)
  speedRange: [30, 38],
  lengthRange: [3200, 4400],
  widthRange: [150, 195],
});

const STAGES = Object.freeze(['idle', 'omen', 'tremor', 'passage', 'trail', 'done']);
export const GIANT_WORM_STAGES = STAGES;

function readMemo(storage) {
  let memo = { lastPhase: -99, count: 0 };
  try {
    const raw = storage?.getItem?.(GIANT_WORM.storageKey);
    if (raw) memo = { ...memo, ...JSON.parse(raw) };
  } catch { /* sem storage */ }
  return memo;
}

function writeMemo(storage, memo) {
  try { storage?.setItem?.(GIANT_WORM.storageKey, JSON.stringify(memo)); } catch { /* sem storage */ }
}

// Plano da fase: elegivel ou nao, e o corpo. Deterministico pela semente.
export function planGiantWorm({ seedValue = '', phase = 1, storage = null, forceAt = null, chance = GIANT_WORM.chance } = {}) {
  const rnd = createRandom(`${seedValue}:minhoca:p${phase}`);
  const roll = rnd();
  const memo = readMemo(storage);
  const guaranteed = memo.count === 0 && phase >= GIANT_WORM.guaranteeByPhase;
  const forced = Number.isFinite(forceAt);
  const eligible = forced || guaranteed || roll < chance;
  const r = rnd();
  const body = {
    dir: rnd() < .62 ? 1 : -1,
    yFrac: (rnd() - .5) * .35,
    speed: GIANT_WORM.speedRange[0] + r * (GIANT_WORM.speedRange[1] - GIANT_WORM.speedRange[0]),
    length: GIANT_WORM.lengthRange[0] + r * (GIANT_WORM.lengthRange[1] - GIANT_WORM.lengthRange[0]),
    width: GIANT_WORM.widthRange[0] + rnd() * (GIANT_WORM.widthRange[1] - GIANT_WORM.widthRange[0]),
    seed: Math.floor(rnd() * 1e9),
  };
  return { eligible, forced, forceAt: forced ? forceAt : null, guaranteed, ...body, memo };
}

export function createGiantWormEvent({
  state,
  entities = null,
  storage = null,
  forceAt = null,
  seedValue = null,
  navigatorRef = (typeof navigator !== 'undefined' ? navigator : null),
} = {}) {
  let level = null;
  let plan = null;
  let held = 0;
  let grainTimer = 0;
  let breathe = 0;
  // pulsos do tremor durante a passagem: proximo instante e amplitude sorteados
  let nextPulseAt = 0;
  let pulseAmp = 1;
  let pulseLen = 1.6;

  function publish(patch) {
    state.giantWorm = { ...(state.giantWorm || {}), ...patch };
    return state.giantWorm;
  }

  function reset() {
    level = state.level || null;
    held = 0;
    grainTimer = 0;
    breathe = 0;
    const phase = Number(state.campaign?.phase) || 0;
    const seed = seedValue ?? level?.seed ?? level?.phaseTitle ?? 'rizosfera';
    plan = planGiantWorm({ seedValue: String(seed), phase, storage, forceAt });
    publish({
      stage: 'idle',
      t: 0,
      stageDuration: 0,
      eligible: plan.eligible,
      forced: plan.forced,
      dir: plan.dir,
      yFrac: plan.yFrac,
      speed: plan.speed,
      length: plan.length,
      width: plan.width,
      seed: plan.seed,
      seen: false,
      musicOn: false,
      startCameraX: 0,
      headProgress: 0,
      bodyProgress: 0,
      visible: 0,
      backgroundFade: 0,
      casts: [],
      vibrated: false,
    });
  }

  function enter(stage) {
    const gw = state.giantWorm;
    const durations = {
      omen: GIANT_WORM.omenSeconds,
      tremor: GIANT_WORM.tremorSeconds,
      passage: passageSeconds(gw),
      trail: GIANT_WORM.trailSeconds,
      done: Infinity,
    };
    publish({ stage, t: 0, stageDuration: durations[stage] ?? 0 });
    if (stage === 'omen') {
      entities?.interactionFx?.('giantWormRumble', { gain: 1, instanceId: 'minhoca' });
    } else if (stage === 'tremor') {
      entities?.interactionFx?.('giantWormSoilBurst', { gain: 1, instanceId: 'minhoca' });
      vibrate([180, 90, 180, 90, 260]);
    } else if (stage === 'passage') {
      publish({ seen: true, musicOn: true, startCameraX: state.cameraX || 0 });
      nextPulseAt = breathe + 3;
      sustainLoops(0);
      const memo = plan?.memo || readMemo(storage);
      writeMemo(storage, { lastPhase: Number(state.campaign?.phase) || 0, count: (memo.count || 0) + 1 });
    } else if (stage === 'trail') {
      entities?.audio?.stopLoop?.('giant-worm:body', { fade: 4 });
      entities?.audio?.stopLoop?.('giant-worm:soil', { fade: 2 });
      publish({ casts: makeCasts(state.giantWorm) });
    }
  }

  // Loops do corpo e dos graos durante a passagem. Contrato dos loops
  // biologicos: quem inicia MANTEM — sem `startLoop` a cada quadro o loop e
  // recolhido em 0,6 s. O ganho respira devagar com a peristalse.
  // `settle` (0 -> 1 nos primeiros 12 s da passagem) baixa o volume depois
  // que ela entrou: a entrada e o susto, a travessia e companhia.
  function sustainLoops(pulse, settle = 1) {
    const body = (.85 - .35 * settle) + .25 * pulse;
    const soil = (.55 - .25 * settle) + .3 * pulse;
    entities?.audio?.startLoop?.('giant-worm:body', 'giantWormBody', { gain: body, protect: true });
    entities?.audio?.startLoop?.('giant-worm:soil', 'giantWormSoilTrickle', { gain: soil, protect: true });
  }

  // Tempo da travessia: o corpo inteiro passa pela tela (mesma conta do 2,5D:
  // comprimento + folga de ~duas telas, na velocidade dela).
  function passageSeconds(gw) {
    const screen = Number(state.visibleWorldWidth) || 1280;
    return (gw.length + screen * 1.9) / Math.max(1, gw.speed);
  }

  // Coprolitos: 6-10 pontos no solo do fundo, ao longo de onde ela passou
  // (fracoes da largura da tela; o renderizador resolve a posicao).
  function makeCasts(gw) {
    const rnd = createRandom(`minhoca-rastro:${gw.seed}`);
    const n = 6 + Math.floor(rnd() * 5);
    const casts = [];
    for (let i = 0; i < n; i++) {
      casts.push({ xFrac: rnd(), yFrac: gw.yFrac + (rnd() - .5) * .12 + .08, r: 2 + rnd() * 2.5, phase: rnd() * Math.PI * 2 });
    }
    return casts;
  }

  function vibrate(pattern) {
    const gw = state.giantWorm;
    if (gw.vibrated) return;
    try { navigatorRef?.vibrate?.(pattern); } catch { /* sem vibracao */ }
    publish({ vibrated: true });
  }

  // Terra se soltando EM CIMA das plataformas visiveis (os torroes da queda
  // alta do Miguelito, via physics-vfx-director 'tremor'). `rate` = eventos/s.
  // Tambem alimenta `level.particles` com uns graos miudos (visivel nos dois
  // renderizadores mesmo sem o diretor de VFX).
  function dropGrains(dt, rate, power = .6) {
    grainTimer += dt * rate;
    if (grainTimer < 1) return;
    grainTimer -= 1;
    const camX = state.cameraX || 0;
    const camY = state.cameraY || 0;
    const vw = Number(state.visibleWorldWidth) || 1280;
    const vh = Number(state.visibleWorldHeight) || 720;
    const inView = (level?.platforms || []).filter(p => (
      p.w >= 60 && p.x + p.w > camX && p.x < camX + vw && p.y > camY - 20 && p.y < camY + vh
    ));
    if (!inView.length) return;
    const p = inView[Math.floor(Math.random() * inView.length)];
    const x = p.x + 10 + Math.random() * Math.max(1, p.w - 20);
    entities?.event?.('tremor', x, p.y, { power });
    const particles = level?.particles;
    if (particles) {
      particles.push({
        x, y: p.y - 1, vx: (Math.random() - .5) * 40, vy: -(20 + Math.random() * 50),
        r: .8 + Math.random() * 1.2, color: 'rgba(120,90,60,.9)', life: .5 + Math.random() * .4, max: .9,
      });
    }
  }

  // Miguelito parado vira para o lado de onde ela vem (a camera acompanha de
  // leve, pelo look-ahead). Correndo, nao se mexe no controle do jogador.
  function lookToward(dir) {
    const player = state.player;
    if (!player || !player.onGround || Math.abs(player.vx || 0) > 8) return;
    player.facing = dir;
  }

  function update(dt) {
    if (!state.level) return;
    if (state.level !== level) reset();
    if (state.gameState !== 'play') return;
    const gw = state.giantWorm;
    const step = Math.max(0, Math.min(.1, Number(dt) || 0));

    if (gw.stage === 'idle') {
      if (!gw.eligible) return;
      if (plan?.forced) {
        if ((state.time || 0) >= plan.forceAt) enter('omen');
        return;
      }
      if ((state.time || 0) < GIANT_WORM.minPhaseSeconds) return;
      const score = Number(state.level.ecologicalScore) || 0;
      held = score >= GIANT_WORM.scoreThreshold ? held + step : 0;
      publish({ held });
      if (held >= GIANT_WORM.scoreHoldSeconds) enter('omen');
      return;
    }
    if (gw.stage === 'done') return;

    const t = gw.t + step;
    const k = gw.stageDuration > 0 ? Math.min(1, t / gw.stageDuration) : 1;
    publish({ t });

    if (gw.stage === 'omen') {
      if (t >= gw.stageDuration) enter('tremor');
    } else if (gw.stage === 'tremor') {
      // forte na chegada: cresce ao longo do tremor
      state.shake = Math.max(state.shake || 0, .09 + .06 * k);
      dropGrains(step, 10, .5 + .5 * k);
      lookToward(-gw.dir); // ela entra pelo lado oposto ao sentido em que anda
      if (t >= gw.stageDuration) enter('passage');
    } else if (gw.stage === 'passage') {
      breathe += step;
      // tremor em PULSOS enquanto ela esta ali, com variacao: a cada 4-10 s um
      // pulso de 1,2-2,2 s e amplitude 0,5-1 (tao forte quanto a chegada no
      // maximo); torroes e volume dos loops seguem o pulso
      if (breathe >= nextPulseAt + pulseLen) {
        nextPulseAt = breathe + 4 + Math.random() * 6;
        pulseAmp = .5 + Math.random() * .5;
        pulseLen = 1.2 + Math.random();
      }
      const inPulse = breathe >= nextPulseAt && breathe < nextPulseAt + pulseLen;
      const pulse = inPulse ? pulseAmp * Math.sin(Math.PI * (breathe - nextPulseAt) / pulseLen) : 0;
      state.shake = Math.max(state.shake || 0, .13 * pulse);
      sustainLoops(pulse, Math.min(1, t / 12));
      if (pulse > .05) dropGrains(step, 2 + 10 * pulse, pulse);
      const screen = Number(state.visibleWorldWidth) || 1280;
      const headX = gw.speed * t;                                    // avanco da cabeca desde a entrada
      publish({
        headProgress: Math.min(1, headX / (screen * 1.4)),            // 1 = cabeca saiu da tela
        bodyProgress: k,                                              // 1 = cauda saiu
        visible: 1,
        // a camada de organismos do 2D some QUANDO ela entra (nos primeiros
        // segundos da passagem), nao no pressagio; no 2,5D o plancton nao
        // usa isto — ele desvia e foge do corpo
        backgroundFade: Math.min(1, t / 3),
      });
      if (t >= gw.stageDuration) enter('trail');
    } else if (gw.stage === 'trail') {
      publish({ visible: 0, backgroundFade: Math.max(0, 1 - t / 8) });
      if (t >= gw.stageDuration) enter('done');
    }
  }

  reset();
  return { update, reset, plan: () => plan, stages: STAGES };
}
