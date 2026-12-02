import { fxLanded } from '../game-audio.js';
import { externalControlPressure } from './biological-audio-signals.js';
import { narrate } from './narrator.js';
import { renderBacillusBioprotection } from '../render/systems/bacillus-bioprotection-canvas.js';

const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function modeLabel(entry) {
  if (entry.mode === 'adhesion') return 'adesão à superfície';
  if (entry.mode === 'matrix') return 'matriz do biofilme';
  if (entry.mode === 'mature') return 'biofilme maduro';
  if (entry.mode === 'antibiosis') return 'antibiose ativa';
  if (entry.mode === 'sporulating') return 'esporulação';
  if (entry.mode === 'spores') return 'endósporos dormentes';
  if (entry.mode === 'germinating') return 'germinação de endósporos';
  return 'biofilme';
}

function isMetabolicallyActive(entry) {
  return ['adhesion', 'matrix', 'mature', 'antibiosis', 'sporulating', 'germinating'].includes(entry.mode);
}

export function createBacillusBioprotection({ state, entities, ecology, inoculants }) {
  const colonyStates = new Map();
  let fungiUnderAntibiosis = 0;

  function bacillusColonies() {
    return (inoculants.colonies || []).filter(colony => colony.type === 'bacillus');
  }

  function ensureBiofilm(colony) {
    const films = state.level.biofilms || (state.level.biofilms = []);
    let film = colony.linkedBiofilm;
    if (!film || !films.includes(film)) {
      film = films.find(candidate => (
        candidate.inoculated
        && Math.hypot(candidate.x - colony.x, candidate.y - colony.y) < 120
      ));
    }
    if (!film) {
      film = {
        x: colony.x,
        y: colony.y,
        radius: 18,
        targetRadius: 48,
        growth: 0,
        age: 0,
        activated: false,
        platform: colony.platform,
        natural: false,
        inoculated: true,
      };
      films.push(film);
    }
    colony.linkedBiofilm = film;
    film.bacillusManaged = true;
    film.bacillusColonyId = colony.id;
    return film;
  }

  function createEntry(colony) {
    const authoredMature = Boolean(colony.authored && colony.growth >= .95 && !colony.dormant);
    const entry = {
      colony,
      film: ensureBiofilm(colony),
      mode: authoredMature ? 'mature' : 'adhesion',
      maturity: authoredMature ? 1 : .08,
      antibioticReserve: 0,
      // Nao existe "cepa solubilizadora" separada: e o mesmo Bacillus do
      // checkpoint. Solubilizar fosfato e mais uma funcao dele quando maduro,
      // como a antibiose. Uma colonia autoral ja madura comeca com reserva.
      phosphateMetaboliteReserve: authoredMature ? .7 : 0,
      sporulation: 0,
      germination: 0,
      activePressure: 0,
      resistanceStrength: 0,
      sporeCount: 5 + (colony.sourceCount || 1) * 4,
      announcedMature: false,
      announcedSpores: false,
      announcedGermination: false,
      // Estado de áudio, separado dos toasts.
      audioInitialized: true,
      audioPreviousMode: null,
      audioBiofilmCompleted: authoredMature,
      phase: Math.random() * TAU,
    };
    colony.bacillusState = entry;
    colonyStates.set(colony.id, entry);
    // Adesão só em inoculação REAL. Colônia autoral (`colony.authored`) já vem
    // com o cenário: tocar adesão ao carregar a fase seria som sem evento.
    if (!colony.authored) {
      entities?.audio?.play('bacillusAdhesion', { x: colony.x, y: colony.y });
    }
    return entry;
  }

  function removeManagedFilm(entry) {
    const films = state.level.biofilms || [];
    const index = films.indexOf(entry.film);
    if (index >= 0 && entry.film?.bacillusManaged) films.splice(index, 1);
  }

  function syncColonies() {
    const current = bacillusColonies();
    const ids = new Set(current.map(colony => colony.id));
    for (const colony of current) {
      let entry = colonyStates.get(colony.id);
      if (!entry) entry = createEntry(colony);
      entry.colony = colony;
      entry.film = ensureBiofilm(colony);
      colony.bacillusState = entry;
    }
    for (const [id, entry] of colonyStates) {
      if (ids.has(id)) continue;
      removeManagedFilm(entry);
      if (entry.colony) entry.colony.bacillusState = null;
      colonyStates.delete(id);
    }
  }

  function clear() {
    entities?.audio?.stopGroup('bacillus-biofilm');
    entities?.audio?.stopGroup('bacillus-antibiosis');
    for (const entry of colonyStates.values()) {
      if (entry.colony) entry.colony.bacillusState = null;
      removeManagedFilm(entry);
    }
    colonyStates.clear();
    fungiUnderAntibiosis = 0;
    state.player.bacillusResistance = 0;
  }

  function reset() {
    clear();
  }

  function configureFilm(entry) {
    const { colony, film } = entry;
    if (!film) return;
    film.platform = colony.platform;
    film.x = colony.x;
    film.y = colony.y;
    film.bacillusMode = entry.mode;
    film.protectionStrength = entry.resistanceStrength;

    if (entry.mode === 'spores') {
      film.targetRadius = 0;
      film.radius = 0;
      film.growth = 0;
      film.functional = false;
      return;
    }

    const target = 34 + entry.maturity * (48 + (colony.sourceCount || 1) * 6);
    film.targetRadius = target;
    film.radius = Math.min(Math.max(film.radius || 0, 8), target + 8);
    film.growth = Math.max(film.growth || 0, clamp(entry.maturity, .08, 1));
    film.functional = entry.maturity >= .42 && entry.mode !== 'sporulating';
  }

  // Único ponto de transição de modo do Bacillus — por isso é aqui que o áudio
  // entra, e não espalhado pelo ciclo de vida.
  function enterMode(entry, mode) {
    if (entry.mode === mode) return;
    entry.audioPreviousMode = entry.mode;
    entry.mode = mode;
    const colony = entry.colony;
    const audio = entities?.audio;
    const position = { x: colony.x, y: colony.y };

    if (mode === 'mature' && !entry.audioBiofilmCompleted) {
      // Só a PRIMEIRA vez que o biofilme fica funcional. Alternar entre
      // `mature` e `antibiosis` depois disso não é uma nova conclusão.
      audio?.stopLoop(`bacillus-biofilm:${colony.id}`, { fade: .2 });
      const entregue = audio
        ? fxLanded(audio.play('bacillusBiofilmComplete', { ...position, instanceId: colony.id }))
        : true;
      if (entregue) entry.audioBiofilmCompleted = true;
    } else if (mode === 'sporulating') {
      audio?.play('bacillusSporulation', position);
    } else if (mode === 'germinating') {
      // Reconstrução: o ciclo recomeça e a conclusão volta a ser possível.
      entry.audioBiofilmCompleted = false;
      audio?.play('bacillusGermination', position);
    }

    if (mode === 'mature' && !entry.announcedMature) {
      entry.announcedMature = true;
      narrate(state, 'bacillus.mature');
      entities.burst(colony.x, colony.y, '#a8ffe6', 30, 130);
    } else if (mode === 'spores' && !entry.announcedSpores) {
      entry.announcedSpores = true;
      narrate(state, 'bacillus.sporulation');
      entities.burst(colony.x, colony.y, '#ffe5a0', 24, 95);
    } else if (mode === 'germinating' && !entry.announcedGermination) {
      entry.announcedGermination = true;
      narrate(state, 'bacillus.reactivation');
      entities.burst(colony.x, colony.y, '#d6ff94', 34, 125);
    }
  }

  function updateLifecycle(entry, dt) {
    const colony = entry.colony;
    const fuel = clamp(colony.rechargeIntensity || 0, 0, 1);
    const sourceBoost = 1 + Math.max(0, (colony.sourceCount || 1) - 1) * .12;

    if (entry.mode === 'spores') {
      colony.stage = modeLabel(entry);
      colony.dormant = true;
      colony.vigor = Math.min(colony.vigor, .08);
      entry.antibioticReserve = Math.max(0, entry.antibioticReserve - dt * .01);
      entry.phosphateMetaboliteReserve = Math.max(0, entry.phosphateMetaboliteReserve - dt * .008);
      if (fuel > .08) {
        colony.dormant = false;
        colony.vigor = Math.max(colony.vigor, .065);
        entry.germination = 0;
        enterMode(entry, 'germinating');
      }
      configureFilm(entry);
      return;
    }

    if (entry.mode === 'germinating') {
      colony.dormant = false;
      entry.germination = clamp(entry.germination + dt * (.14 + fuel * .55) * sourceBoost, 0, 1);
      entry.maturity = Math.max(.18, entry.germination * .58);
      colony.stage = modeLabel(entry);
      if (entry.germination >= 1 && colony.vigor > .1) {
        entry.maturity = .56;
        entry.sporulation = 0;
        entry.antibioticReserve = Math.max(entry.antibioticReserve, .08);
        entry.announcedSpores = false;
        entry.announcedGermination = false;
        enterMode(entry, 'matrix');
      }
      configureFilm(entry);
      return;
    }

    colony.dormant = false;
    const growthRate = (.035 + fuel * .095 + colony.vigor * .018) * sourceBoost;
    if (entry.mode === 'adhesion') {
      entry.maturity = clamp(entry.maturity + dt * growthRate, 0, 1);
      if (entry.maturity >= .28) enterMode(entry, 'matrix');
    } else if (entry.mode === 'matrix') {
      entry.maturity = clamp(entry.maturity + dt * growthRate * .82, 0, 1);
      if (entry.maturity >= .72) enterMode(entry, 'mature');
    } else {
      entry.maturity = clamp(entry.maturity + dt * growthRate * .18, 0, 1);
    }

    if (entry.maturity >= .7) {
      const production = dt * (.009 + fuel * .075 + colony.vigor * .012) * sourceBoost;
      entry.antibioticReserve = clamp(entry.antibioticReserve + production, 0, 1.25);
      if (entry.antibioticReserve > .12 && entry.mode === 'mature') enterMode(entry, 'antibiosis');
    }


    // Todo Bacillus maduro e metabolicamente ativo produz os acidos organicos
    // que solubilizam o fosfato mineral. Nao ha cepa especial.
    if (entry.maturity >= .72
      && isMetabolicallyActive(entry)
      && entry.mode !== 'sporulating') {
      const config = state.level.phaseProfile?.phosphateSolubilization || {};
      const baseRate = Number(config.metaboliteProductionRate) || .11;
      const exudateMultiplier = Number(config.exudateProductionMultiplier) || 2.4;
      const multiplier = 1 + fuel * Math.max(0, exudateMultiplier - 1);
      entry.phosphateMetaboliteReserve = clamp(
        entry.phosphateMetaboliteReserve + dt * baseRate * multiplier * colony.vigor,
        0,
        1,
      );
    }

    const carbonStress = colony.vigor < .15 && fuel < .035;
    if (carbonStress) {
      entry.sporulation = clamp(entry.sporulation + dt * (.095 + (1 - colony.vigor) * .09), 0, 1);
      if (entry.mode !== 'adhesion' && entry.mode !== 'matrix') enterMode(entry, 'sporulating');
    } else {
      entry.sporulation = Math.max(0, entry.sporulation - dt * (.12 + fuel * .25));
      if (entry.mode === 'sporulating' && entry.sporulation < .35) {
        enterMode(entry, entry.antibioticReserve > .12 ? 'antibiosis' : 'mature');
      }
    }

    if (entry.sporulation >= 1) {
      entry.maturity = .18;
      entry.antibioticReserve *= .18;
      colony.vigor = Math.min(colony.vigor, .025);
      colony.dormant = true;
      enterMode(entry, 'spores');
    }

    colony.stage = modeLabel(entry);
    configureFilm(entry);
  }

  function decayAgentMarkers(dt) {
    for (const agent of ecology.agents) {
      agent.bacillusAntibiosis = Math.max(0, (agent.bacillusAntibiosis || 0) - dt * 1.8);
    }
  }

  function applyAntibiosis(entry, dt) {
    entry.activePressure = 0;
    if (!isMetabolicallyActive(entry) || entry.maturity < .68 || entry.antibioticReserve <= .015) return;

    const colony = entry.colony;
    const radius = 82 + entry.maturity * 42 + (colony.sourceCount || 1) * 11;
    for (const agent of ecology.agents) {
      if (agent.type !== 'oportunista') continue;
      const dx = agent.x - colony.x;
      const dy = agent.y - colony.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      if (distance >= radius) continue;

      const reserveFactor = clamp(entry.antibioticReserve / .35, .12, 1);
      const synergy = 1 + clamp(agent.ironLimitation || 0, 0, 1) * .48;
      const pressure = clamp((1 - distance / radius) * colony.vigor * reserveFactor * synergy, 0, 1);
      if (pressure <= .01) continue;

      agent.bacillusAntibiosis = Math.max(agent.bacillusAntibiosis || 0, pressure);
      agent.vx += dx / distance * 118 * pressure * dt;
      agent.vy += dy / distance * 66 * pressure * dt;
      agent.vx *= Math.pow(.2, dt * pressure);
      agent.vy *= Math.pow(.28, dt * pressure);
      agent.homeX += dx / distance * 56 * pressure * dt;
      agent.homeY += dy / distance * 36 * pressure * dt;
      entry.antibioticReserve = Math.max(0, entry.antibioticReserve - dt * .018 * pressure);
      entry.activePressure = Math.max(entry.activePressure, pressure);
    }
  }

  function applyInducedResistance(entry, dt) {
    entry.resistanceStrength = 0;
    if (!isMetabolicallyActive(entry) || entry.maturity < .55 || entry.mode === 'sporulating') return;

    const colony = entry.colony;
    const platform = colony.platform;
    const player = state.player;
    const centerX = player.x + player.w / 2;
    const centerY = player.y + player.h / 2;
    const feetY = player.y + player.h;
    const filmRadius = Math.max(18, entry.film?.radius || 0);
    const insideFilm = Math.hypot(centerX - colony.x, centerY - colony.y) < filmRadius * 1.05;
    const onProtectedRoot = platform
      && centerX >= platform.x - 20
      && centerX <= platform.x + platform.w + 20
      && Math.abs(feetY - platform.y) < 58;
    if (!insideFilm && !onProtectedRoot) return;

    const strength = clamp(entry.maturity * colony.vigor * (.7 + (colony.sourceCount || 1) * .08), 0, .9);
    entry.resistanceStrength = strength;
    state.player.bacillusResistance = Math.max(state.player.bacillusResistance || 0, strength);

    state.player.infectionExposure = Math.max(
      0,
      (state.player.infectionExposure || 0) - dt * (.45 + strength * 1.25),
    );
    state.player.infection = Math.max(
      0,
      (state.player.infection || 0) - dt * (.035 + strength * .18),
    );
    state.player.soil += dt * .055 * strength;
  }

  // Pressão mínima para a antibiose SOAR. Abaixo disto a colônia está madura,
  // mas não está fazendo nada com ninguém — e madura não é motivo para som.
  const ANTIBIOSIS_AUDIBLE_PRESSURE = .06;
  const ANTIBIOSIS_MINIMUM_RESERVE = .02;

  function updateColonyAudio(entry) {
    const audio = entities?.audio;
    if (!audio) return;
    const colony = entry.colony;
    const biofilmKey = `bacillus-biofilm:${colony.id}`;
    const antibiosisKey = `bacillus-antibiosis:${colony.id}`;

    // Matriz em construção: adesão, matriz e a reconstrução pós-germinação.
    const building = entry.mode === 'adhesion'
      || entry.mode === 'matrix'
      || entry.mode === 'germinating';
    if (building) {
      audio.startLoop(biofilmKey, 'bacillusBiofilmGrowth', {
        x: colony.x,
        y: colony.y,
        // A reconstrução entra baixa: é um biofilme voltando, não nascendo.
        gain: (entry.mode === 'germinating' ? .40 : .55) + clamp(entry.maturity, 0, 1) * .45,
        rate: .90 + clamp(entry.maturity, 0, 1) * .16,
      });
    } else {
      audio.stopLoop(biofilmKey);
    }

    // `entry.activePressure` só enxerga o fungo oportunista. A mesma colônia
    // contém Rhizoctonia e Ralstonia — esses sistemas já calculam a pressão, e
    // publicam o valor no quadro de sinais para o áudio poder representá-lo.
    // Sem isto, um biofilme segurando um foco de Rhizoctonia ficava mudo.
    const pressaoExterna = externalControlPressure(state, 'bacillusAntibiosis', colony.id);
    const combinedPressure = Math.max(entry.activePressure, pressaoExterna);
    const antibiosing = combinedPressure > ANTIBIOSIS_AUDIBLE_PRESSURE
      && entry.antibioticReserve > ANTIBIOSIS_MINIMUM_RESERVE
      && isMetabolicallyActive(entry);
    if (antibiosing) {
      audio.startLoop(antibiosisKey, 'bacillusAntibiosis', {
        x: colony.x,
        y: colony.y,
        gain: clamp(combinedPressure, 0, 1),
      });
    } else {
      audio.stopLoop(antibiosisKey);
    }
  }

  function update(dt) {
    if (state.gameState !== 'play') return;
    syncColonies();
    state.player.bacillusResistance = 0;
    fungiUnderAntibiosis = 0;
    decayAgentMarkers(dt);

    for (const entry of colonyStates.values()) updateLifecycle(entry, dt);
    for (const entry of colonyStates.values()) applyAntibiosis(entry, dt);
    for (const entry of colonyStates.values()) applyInducedResistance(entry, dt);
    // Depois de `applyAntibiosis`: a pressão do quadro já está calculada, então
    // o loop de antibiose só existe quando ela está realmente atuando.
    for (const entry of colonyStates.values()) updateColonyAudio(entry);

    fungiUnderAntibiosis = ecology.agents.filter(agent => (
      agent.type === 'oportunista' && (agent.bacillusAntibiosis || 0) > .04
    )).length;
  }

  // Desenho em src/render/systems: quem desenha so ve o que esta em `view`.
  const view = Object.freeze({ get state() { return state; }, get colonyStates() { return colonyStates; }, get ecology() { return ecology; } });
  function render(ctx) {
    return renderBacillusBioprotection(ctx, view);
  }

  return {
    get colonyCount() { return colonyStates.size; },
    get matureBiofilmCount() {
      return [...colonyStates.values()].filter(entry => entry.maturity >= .72 && entry.mode !== 'spores').length;
    },
    get activeBiofilmCount() {
      return [...colonyStates.values()].filter(entry => entry.mode === 'antibiosis' || entry.mode === 'mature').length;
    },
    get sporulatedCount() {
      return [...colonyStates.values()].filter(entry => entry.mode === 'spores').length;
    },
    get germinatingCount() {
      return [...colonyStates.values()].filter(entry => entry.mode === 'germinating').length;
    },
    get fungiUnderAntibiosis() { return fungiUnderAntibiosis; },
    get entries() { return [...colonyStates.values()]; },
    get solubilizerEntries() {
      // Qualquer colonia de Bacillus e candidata: quem decide e a maturidade e
      // a reserva, verificadas por quem consome esta lista.
      return [...colonyStates.values()].filter(entry => entry.colony.type === 'bacillus');
    },
    get protectedRootCount() {
      const platforms = new Set();
      for (const entry of colonyStates.values()) {
        if (entry.maturity >= .55 && entry.mode !== 'spores') platforms.add(entry.colony.platform);
      }
      return platforms.size;
    },
    clear,
    reset,
    update,
    render,
    view,
  };
}
