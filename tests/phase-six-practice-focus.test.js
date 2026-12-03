import assert from 'node:assert/strict';
import test from 'node:test';

import { generateCampaignEncounters } from '../src/procgen/campaign-encounters.js';
import { getPersistentUnlocksBeforePhase } from '../src/procgen/campaign-manifest.js';
import {
  campaignPhaseSeed, createCampaign, decorateCampaignLevel, prepareCampaignGeneration,
} from '../src/procgen/campaign-progression.js';
import { generateLevel } from '../src/procgen/generator.js';
import {
  applyPhaseSixTutorialEncounters, applyPhaseSixTutorialGeometry,
} from '../src/procgen/phase-six-tutorial.js';

// A prova final da fase 6 pede dois focos de Rhizoctonia neutralizados. O de
// estreia (chunk 1) e fixo; o segundo vinha so do sorteio. Toda seed precisa
// de um foco na janela de pratica, com Trichoderma 1-3 chunks antes e
// exsudato entre os dois.
function buildPhaseSix(seed) {
  const campaign = createCampaign(seed, { storage: null });
  campaign.phase = 6;
  Object.assign(campaign.unlocks, getPersistentUnlocksBeforePhase(6));
  const profile = prepareCampaignGeneration(campaign);
  const seedValue = campaignPhaseSeed(campaign);
  const rawLevel = generateLevel(seedValue);
  applyPhaseSixTutorialGeometry(rawLevel, 6);
  const level = decorateCampaignLevel(rawLevel, campaign, profile);
  const encounters = applyPhaseSixTutorialEncounters(
    level,
    generateCampaignEncounters({ platforms: level.platforms, phase: 6, seedValue }),
    6,
  );
  return { level, encounters };
}

const SEEDS = Array.from({ length: 40 }, (_, i) => `p6-focus-${i}`);

test('toda seed tem um segundo foco de Rhizoctonia entre os chunks 13 e 28', () => {
  for (const seed of SEEDS) {
    const { level } = buildPhaseSix(seed);
    const debut = level.enemies.filter(enemy => enemy.type === 'rhizoctonia' && enemy.debut);
    assert.equal(debut.length, 1, `${seed}: foco de estreia`);
    const practice = level.enemies.filter(enemy => (
      enemy.type === 'rhizoctonia' && !enemy.debut && enemy.logicIndex >= 13 && enemy.logicIndex <= 28
    ));
    assert.ok(practice.length >= 1, `${seed}: foco na janela de pratica`);
    assert.equal(level.phaseSixTutorial.practiceFocusChunk, practice[0].logicIndex);
    assert.ok(level.enemies.every(enemy => enemy.logicIndex !== 1 || enemy.debut), `${seed}: nada alem da estreia no chunk 1`);
  }
});

test('ha Trichoderma 1-3 chunks antes do foco garantido e exsudato entre os dois', () => {
  for (const seed of SEEDS) {
    const { level, encounters } = buildPhaseSix(seed);
    const focus = level.phaseSixTutorial.practiceFocusChunk;
    const tricho = encounters.filter(encounter => (
      encounter.id === 'trichoderma' && encounter.logicIndex >= focus - 3 && encounter.logicIndex <= focus - 1
    ));
    assert.ok(tricho.length >= 1, `${seed}: Trichoderma antes do foco ${focus}`);
    const trichoChunk = Math.max(...tricho.map(encounter => encounter.logicIndex));
    const exudate = level.exudates.some(item => (
      item.logicIndex >= trichoChunk && item.logicIndex <= focus && !item.taken
    ));
    assert.ok(exudate, `${seed}: exsudato entre o Trichoderma (${trichoChunk}) e o foco (${focus})`);
  }
});

test('seeds que ja tinham foco na janela nao ganham outro', () => {
  let reused = 0;
  for (const seed of SEEDS) {
    const { level } = buildPhaseSix(seed);
    const authored = level.enemies.filter(enemy => enemy.authoredPhaseSixPractice);
    const natural = level.enemies.filter(enemy => (
      enemy.type === 'rhizoctonia' && !enemy.debut && !enemy.authoredPhaseSixPractice
      && enemy.logicIndex >= 13 && enemy.logicIndex <= 28
    ));
    if (natural.length) { assert.equal(authored.length, 0, `${seed}: sorteio ja cobria`); reused++; }
    else assert.equal(authored.length, 1, `${seed}: um foco autoral`);
  }
  assert.ok(reused > 0, 'alguma seed reaproveita o foco sorteado');
});
