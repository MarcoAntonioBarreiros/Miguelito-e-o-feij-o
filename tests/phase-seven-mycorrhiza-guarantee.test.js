import assert from 'node:assert/strict';
import test from 'node:test';

import { generateLevel } from '../src/procgen/generator.js';
import { applyPhaseSevenPhosphateGeometry } from '../src/procgen/phosphate-solubilization.js';
import { PHOSPHATE_SOLUBILIZATION_DEFAULTS } from '../src/procgen/campaign-manifest.js';
import {
  campaignPhaseSeed, createCampaign, decorateCampaignLevel, prepareCampaignGeneration,
} from '../src/procgen/campaign-progression.js';

// A prova final da fase 7 exige transportar o fosfato por uma colonia de
// micorriza inoculada a <= mycorrhizalReach da poca. A micorriza nao pode vir
// so do sorteio procedural: tem de haver um organismo vagante garantido na raiz
// transportadora, com exsudato para recruta-lo.
function geraFaseSete(seedName) {
  const campaign = createCampaign(seedName, { storage: null });
  campaign.phase = 7;
  const profile = prepareCampaignGeneration(campaign);
  let level = generateLevel(campaignPhaseSeed(campaign));
  level = decorateCampaignLevel(level, campaign, profile);
  applyPhaseSevenPhosphateGeometry(level, 7, PHOSPHATE_SOLUBILIZATION_DEFAULTS);
  return level;
}

const SEEDS = Array.from({ length: 40 }, (_, i) => `p7-myco-${i}`);

test('toda seed da fase 7 tem micorriza vagante na raiz transportadora da poca', () => {
  const reach = PHOSPHATE_SOLUBILIZATION_DEFAULTS.mycorrhizalReach;
  for (const seed of SEEDS) {
    const level = geraFaseSete(seed);
    const deposit = level.phosphateDeposits.find(item => item.id === 'phase-7-phosphate-deposit');
    assert.ok(deposit, `${seed}: deposito da fase`);
    assert.ok(deposit.transportRoot, `${seed}: raiz transportadora`);
    const myco = (level.authoredEncounters || []).filter(entry => entry.id === 'myco' && entry.phaseSevenTransport);
    assert.equal(myco.length, 1, `${seed}: um encontro autoral de micorriza`);
    const root = deposit.transportRoot;
    assert.equal(myco[0].logicIndex, root.logicIndex, `${seed}: na raiz transportadora`);
    assert.ok(myco[0].x >= root.x && myco[0].x <= root.x + root.w, `${seed}: sobre a raiz`);
    // A colonia nasce no topo da raiz; e dali que a distancia ate a poca e medida.
    const poolX = deposit.x + deposit.w / 2;
    const poolY = deposit.y + deposit.h;
    const distance = Math.hypot(root.x + root.w / 2 - poolX, root.y - poolY);
    assert.ok(distance <= reach + 40, `${seed}: raiz a ${Math.round(distance)}px da poca (alcance ${reach})`);
  }
});

test('ha exsudato para recrutar na raiz transportadora', () => {
  for (const seed of SEEDS) {
    const level = geraFaseSete(seed);
    const myco = level.authoredEncounters.find(entry => entry.phaseSevenTransport);
    const root = level.phosphateDeposits[0].transportRoot;
    const near = (level.exudates || []).filter(item => (
      !item.taken && Math.abs(item.x - myco.x) <= root.w && Math.abs(item.y - root.y) <= 120
    ));
    assert.ok(near.length >= 1, `${seed}: exsudato ao lado da micorriza`);
  }
});

test('a colonia autoral de micorriza fora do alcance nao existe mais', () => {
  for (const seed of SEEDS.slice(0, 8)) {
    const level = geraFaseSete(seed);
    const colonies = level.authoredBeneficialColonies || [];
    assert.ok(!colonies.some(colony => colony.type === 'myco'), `${seed}: sem colonia autoral de micorriza`);
    assert.ok(colonies.some(colony => colony.id === 'phase-7-solubilizer-colony'), `${seed}: Bacillus solubilizador continua`);
  }
});

test('o encontro nao e duplicado por uma segunda aplicacao da geometria', () => {
  const level = geraFaseSete('p7-myco-idem');
  applyPhaseSevenPhosphateGeometry(level, 7, PHOSPHATE_SOLUBILIZATION_DEFAULTS);
  assert.equal(level.authoredEncounters.filter(entry => entry.phaseSevenTransport).length, 1);
});
