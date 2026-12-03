// Clima de cor por fase: cada fase da campanha tem uma temperatura, uma
// nevoa e uma vinheta proprias. Nao e um filtro por cima da arte: os valores
// entram onde a luz ja e calculada (ambiente, nevoa) e no acabamento (tinta
// das sombras/luzes, vinheta). A transicao entre fases e suave (lerp).
//
// A paleta sai da biologia de cada fase:
//  0 prologo         — terra fresca, neutra, perto da superficie
//  1 recrutamento    — verde-agua jovem (exsudatos, vida chegando)
//  2 rizobio/FBN     — rosa-ambar da leghemoglobina
//  3 Azospirillum    — dourado seco (auxinas, raiz crescendo)
//  4 micorriza       — violeta-azul, mais fundo, nevoa densa (rede no escuro)
//  5 ferro/biocontr. — ferrugem contra azul frio (sideroforos)
//  6 Trichoderma     — oliva, nevoa pesada, vinheta mais fechada (patologia)
//  7 fosforo         — lilas-ciano limpo, nevoa rala
//  8 Meloidogyne     — amarelo-verde doentio, nevoa densa (infestacao)
//  9 Ralstonia       — ardosia fria e dessaturada, vinheta forte (murcha)
// 10 ecossistema     — equilibrado, um pouco mais claro e quente
//
// Campos: ambient (multiplica uAmbient), fog (cor da nevoa), fogScale
// (densidade), shadow/light (tinta do grade por luminancia), vignette
// (0 = a vinheta padrao do renderizador; 1 = bem fechada), sat (saturacao relativa).
const MOODS = {
  0: { ambient: [1.00, 1.00, .98], fog: [.012, .030, .038], fogScale: 1.0, shadow: [.95, 1.01, 1.04], light: [1.04, 1.0, .95], vignette: 0, sat: 1.0 },
  1: { ambient: [.96, 1.04, 1.00], fog: [.010, .034, .036], fogScale: .95, shadow: [.92, 1.03, 1.03], light: [1.02, 1.02, .95], vignette: 0, sat: 1.03 },
  2: { ambient: [1.06, .98, .98], fog: [.022, .024, .034], fogScale: .9, shadow: [1.02, .97, 1.02], light: [1.06, 1.0, .94], vignette: .05, sat: 1.04 },
  3: { ambient: [1.06, 1.02, .92], fog: [.026, .028, .026], fogScale: .8, shadow: [.98, .99, 1.02], light: [1.07, 1.02, .9], vignette: 0, sat: 1.02 },
  4: { ambient: [.94, .96, 1.08], fog: [.014, .018, .046], fogScale: 1.25, shadow: [.92, .96, 1.1], light: [1.0, .98, 1.02], vignette: .30, sat: 1.0 },
  5: { ambient: [1.04, .98, .96], fog: [.012, .026, .044], fogScale: 1.0, shadow: [.9, 1.0, 1.1], light: [1.08, .98, .9], vignette: .15, sat: 1.0 },
  6: { ambient: [.98, 1.02, .92], fog: [.022, .030, .020], fogScale: 1.3, shadow: [.95, 1.02, .96], light: [1.02, 1.02, .92], vignette: .45, sat: .96 },
  7: { ambient: [1.0, 1.0, 1.06], fog: [.018, .026, .042], fogScale: .75, shadow: [.97, .99, 1.06], light: [1.02, 1.0, 1.02], vignette: 0, sat: 1.02 },
  8: { ambient: [1.04, 1.04, .92], fog: [.030, .034, .016], fogScale: 1.3, shadow: [1.0, 1.02, .9], light: [1.04, 1.04, .88], vignette: .45, sat: .94 },
  9: { ambient: [.92, .96, 1.04], fog: [.016, .020, .030], fogScale: 1.35, shadow: [.9, .95, 1.06], light: [.98, .98, 1.0], vignette: .70, sat: .86 },
  10: { ambient: [1.06, 1.04, 1.0], fog: [.014, .030, .040], fogScale: .9, shadow: [.96, 1.01, 1.03], light: [1.05, 1.01, .95], vignette: 0, sat: 1.04 },
};

const KEYS = ['ambient', 'fog', 'shadow', 'light'];

function copyMood(m) {
  return {
    ambient: [...m.ambient], fog: [...m.fog], shadow: [...m.shadow], light: [...m.light],
    fogScale: m.fogScale, vignette: m.vignette, sat: m.sat,
  };
}

export function moodForPhase(phase) {
  return MOODS[phase] || MOODS[0];
}

// Estado interpolado: `update(phase, k)` puxa o clima atual para o da fase
// com fator k por quadro (0,04 ≈ 1 s a 60 fps para 90 % do caminho).
export function createPhaseMood(initialPhase = 0) {
  const cur = copyMood(moodForPhase(initialPhase));
  let lastPhase = initialPhase;
  return {
    get current() { return cur; },
    get phase() { return lastPhase; },
    update(phase, k = .04) {
      const target = moodForPhase(phase);
      if (phase !== lastPhase) lastPhase = phase;
      for (const key of KEYS) {
        const a = cur[key]; const b = target[key];
        for (let i = 0; i < 3; i++) a[i] += (b[i] - a[i]) * k;
      }
      cur.fogScale += (target.fogScale - cur.fogScale) * k;
      cur.vignette += (target.vignette - cur.vignette) * k;
      cur.sat += (target.sat - cur.sat) * k;
      return cur;
    },
    snap(phase) {
      Object.assign(cur, copyMood(moodForPhase(phase)));
      lastPhase = phase;
      return cur;
    },
  };
}

export { MOODS as PHASE_MOODS };
