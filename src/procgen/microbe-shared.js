// Dados e geometria compartilhados entre a ecologia dos microrganismos (logica)
// e quem os desenha. Fica fora de microbe-ecology.js para que o desenho nao
// precise importar o sistema (e o sistema importa o desenho): o empacotador de
// dist/ nao suporta ciclos de import.
export const MICROBE_MOTION_PROFILES = {
  rhizobium: {
    color: '#79e8dc', count: 8, speed: 64, radius: 116,
    cohesion: .12, alignment: .14, separation: 1.65,
    homePull: .38, playerPull: .22, wander: .42,
    kind: 'rod', flagella: 'multi', scale: .72, trail: true,
  },
  azospirillum: {
    color: '#72e8dd', count: 7, speed: 92, radius: 128,
    cohesion: .10, alignment: .12, separation: 1.72,
    homePull: .31, playerPull: .28, wander: .58,
    kind: 'curved', flagella: 'single', scale: .78, trail: true,
  },
  bacillus: {
    color: '#70e5d6', count: 9, speed: 54, radius: 110,
    cohesion: .18, alignment: .16, separation: 1.82,
    homePull: .44, playerPull: .15, wander: .34,
    kind: 'short', flagella: 'peri', scale: .7, trail: true,
  },
  pseudomonas: {
    color: '#b9f36f', count: 7, speed: 86, radius: 122,
    cohesion: .09, alignment: .15, separation: 1.76,
    homePull: .34, playerPull: .24, wander: .54,
    kind: 'thin', flagella: 'tuft', scale: .7, trail: true,
  },
  oportunista: {
    color: '#ff8297', count: 7, speed: 31, radius: 132,
    cohesion: .05, alignment: .05, separation: 1.3,
    homePull: .28, playerPull: .08, wander: .92,
    kind: 'spore', flagella: null, scale: .82, trail: false,
  },
  trichoderma: {
    color: '#8df0a8', count: 7, speed: 37, radius: 132,
    cohesion: .07, alignment: .06, separation: 1.38,
    homePull: .30, playerPull: .11, wander: .82,
    kind: 'conidium', flagella: null, scale: .84, trail: false,
  },
  // Fungo, nao bacteria: o micelio nao nada nem segue Miguelito. Fica ancorado
  // onde estreia — homePull alto, velocidade e vagancia baixas — mas o inoculo
  // pode ser capturado ali e carregado como o das bacterias.
  myco: {
    color: '#d6afff', count: 6, speed: 16, radius: 94,
    cohesion: .17, alignment: .04, separation: 1.44,
    homePull: .94, playerPull: .03, wander: .16,
    // Esporo: e o propagulo que se captura e carrega. Ele flutua sobre o
    // micelio da zona, que e quem carrega a forma hifal e os arbusculos.
    kind: 'spore', flagella: null, scale: .86, trail: false,
  },
};

// Tamanhos-base compensam profile.scale para que o organismo em roaming
// termine com cerca de 64-65 px: um pouco menor que o Miguelito de 72 px.
// Bacillus usa largura; as demais sheets usam altura.
export const ROAMING_ORGANISM_SPRITE_SIZES = Object.freeze({
  rhizobium: 90,
  azospirillum: 83,
  bacillus: 55,
  pseudomonas: 92,
  trichoderma: 77,
  myco: 75,
  oportunista: 115,
  rhizoctonia: 105,
});

export function myceliumPoint(anchor) {
  return {
    x: anchor.root.x + anchor.offset,
    y: anchor.root.y - 4,
  };
}
