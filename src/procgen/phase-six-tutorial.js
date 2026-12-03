import { createRandom } from './random.js';

function platformAt(level, chunk) {
  return (level.platforms || []).find(platform => (
    !platform.recovery && !platform.final && platform.logicIndex === chunk
  ));
}

function configureIntroRoute(level) {
  const route = [0, 1, 2, 3].map(chunk => platformAt(level, chunk));
  if (route.some(platform => !platform)) return;

  const widths = [220, 240, 180, 220];
  const heights = [470, 458, 446, 454];
  route.forEach((platform, index) => {
    platform.type = 'root';
    platform.w = Math.max(platform.w, widths[index]);
    platform.h = Math.max(platform.h || 0, 68);
    platform.y = heights[index];
    platform.authoredPhaseSixIntro = true;
    if (index > 0) {
      const previous = route[index - 1];
      platform.x = previous.x + previous.w + 72;
    }
  });
}

function installRecruitmentExudate(level) {
  const host = platformAt(level, 2);
  if (!host) return;
  level.exudates = (level.exudates || []).filter(exudate => (
    !Number.isInteger(exudate.logicIndex) || exudate.logicIndex > 3
  ));
  level.exudates.push({
    id: 'p6-trichoderma-recruitment-exudate',
    logicIndex: 2,
    x: host.x + host.w * .52,
    y: host.y - 34,
    taken: false,
    authored: true,
    authoredPhaseSixIntro: true,
  });
}

export function applyPhaseSixTutorialGeometry(level, phase = level.campaignPhase) {
  if (phase !== 6) return level;
  configureIntroRoute(level);
  installRecruitmentExudate(level);

  // A abertura usa um único foco, o de estreia. Focos procedurais voltam a
  // aparecer normalmente no trecho de prática a partir do chunk 11.
  level.enemies = (level.enemies || []).filter(enemy => (
    enemy.logicIndex >= 11
    || (enemy.type === 'rhizoctonia' && enemy.logicIndex === 1 && enemy.debut)
  ));
  level.phaseSixTutorial = {
    rhizoctoniaChunk: 1,
    exudateChunk: 2,
    trichodermaChunk: 3,
    proceduralResumeChunk: 11,
  };
  ensurePracticeFocus(level);
  return level;
}

// A prova final pede DOIS focos neutralizados. O primeiro e o de estreia; o
// segundo vinha so do sorteio (enemyChance ≈ .20 por chunk elegivel): em ~3,5 %
// das seeds nao havia nenhum, e em outras o unico caia no bloco final (36+),
// longe do Trichoderma. Garante um foco no miolo da pratica.
const PRACTICE_FOCUS_WINDOW = Object.freeze({ from: 13, to: 28 });

function ensurePracticeFocus(level) {
  const enemies = level.enemies || (level.enemies = []);
  const inWindow = enemies.filter(enemy => (
    enemy.type === 'rhizoctonia'
    && enemy.logicIndex >= PRACTICE_FOCUS_WINDOW.from
    && enemy.logicIndex <= PRACTICE_FOCUS_WINDOW.to
  ));
  if (inWindow.length) {
    level.phaseSixTutorial.practiceFocusChunk = inWindow[0].logicIndex;
    return inWindow[0];
  }
  const random = createRandom(`${level.seed || 'p6'}:p6-practice-focus`);
  const candidates = [];
  for (let chunk = PRACTICE_FOCUS_WINDOW.from; chunk <= PRACTICE_FOCUS_WINDOW.to; chunk++) {
    const platform = platformAt(level, chunk);
    if (!platform || platform.w <= 130) continue;
    if (platform.type !== 'root') continue;
    if ((level.checkpoints || []).some(item => item.logicIndex === chunk)) continue;
    candidates.push(platform);
  }
  if (!candidates.length) return null;
  // Prefere o meio da janela; o sorteio so escolhe entre as tres mais centrais.
  const middle = (PRACTICE_FOCUS_WINDOW.from + PRACTICE_FOCUS_WINDOW.to) / 2;
  candidates.sort((a, b) => Math.abs(a.logicIndex - middle) - Math.abs(b.logicIndex - middle));
  const platform = candidates[Math.floor(random() * Math.min(3, candidates.length))];
  const ew = 42;
  const eh = 38;
  const enemy = {
    x: platform.x + platform.w / 2,
    y: platform.y - eh - 10,
    w: ew,
    h: eh,
    vx: 45 + random() * 20,
    left: platform.x + 20,
    right: platform.x + platform.w - ew - 20,
    alive: true,
    type: 'rhizoctonia',
    logicIndex: platform.logicIndex,
    debut: false,
    authoredPhaseSixPractice: true,
  };
  enemies.push(enemy);
  level.phaseSixTutorial.practiceFocusChunk = platform.logicIndex;
  return enemy;
}

export function applyPhaseSixTutorialEncounters(level, encounters, phase = level.campaignPhase) {
  if (phase !== 6) return encounters;
  const result = (encounters || []).filter(encounter => (
    encounter.logicIndex >= 11
    || (
      encounter.source === 'debut'
      && encounter.id === 'trichoderma'
      && encounter.logicIndex === 3
    )
  ));
  const debut = result.find(encounter => (
    encounter.source === 'debut' && encounter.id === 'trichoderma'
  ));
  const host = platformAt(level, 3);
  if (debut && host) {
    debut.x = host.x + host.w / 2;
    debut.y = host.y - 104;
    debut.r = 145;
    debut.territory = 320;
    debut.authoredPhaseSixIntro = true;
  }
  ensureTrichodermaBeforePracticeFocus(level, result);
  return result;
}

// O foco garantido precisa de Trichoderma ALCANCAVEL antes dele (1 a 3 chunks)
// e de exsudato entre os dois: recrutar e inocular gastam exsudato, e um
// Trichoderma cinco chunks depois do foco nao serve — os seguidores nao
// duram a volta.
function ensureTrichodermaBeforePracticeFocus(level, encounters) {
  const focusChunk = level.phaseSixTutorial?.practiceFocusChunk;
  if (!Number.isInteger(focusChunk)) return;
  const has = encounters.some(encounter => (
    encounter.id === 'trichoderma'
    && encounter.logicIndex >= focusChunk - 3
    && encounter.logicIndex <= focusChunk - 1
  ));
  if (!has) {
    const host = [focusChunk - 2, focusChunk - 1, focusChunk - 3]
      .map(chunk => platformAt(level, chunk))
      .find(platform => platform && platform.w >= 100);
    if (!host) return;
    const random = createRandom(`${level.seed || 'p6'}:p6-practice-trichoderma`);
    encounters.push({
      id: 'trichoderma',
      x: host.x + host.w * (.35 + random() * .3),
      y: host.y - 90 - random() * 30,
      r: 150,
      territory: 520,
      collect: false,
      logicIndex: host.logicIndex,
      source: 'phase-six-practice',
      authoredPhaseSixPractice: true,
      requiresSeenCardId: null,
    });
  }
  const trichoChunk = encounters
    .filter(encounter => encounter.id === 'trichoderma' && encounter.logicIndex < focusChunk)
    .map(encounter => encounter.logicIndex)
    .sort((a, b) => b - a)[0];
  if (!Number.isInteger(trichoChunk)) return;
  const exudateBetween = (level.exudates || []).some(item => (
    Number.isInteger(item.logicIndex) && item.logicIndex >= trichoChunk && item.logicIndex <= focusChunk
  ));
  if (!exudateBetween) {
    const host = platformAt(level, trichoChunk) || platformAt(level, focusChunk);
    if (!host) return;
    level.exudates = level.exudates || [];
    level.exudates.push({
      id: 'p6-practice-recruitment-exudate',
      logicIndex: host.logicIndex,
      x: host.x + host.w * .5,
      y: host.y - 34,
      taken: false,
      authored: true,
    });
  }
}
