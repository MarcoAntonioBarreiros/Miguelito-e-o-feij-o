// Renderizador 2,5D do Miguelito (WebGL2 / Three.js).
//
// Nao substitui a simulacao nem os desenhos existentes: recebe as MESMAS
// chamadas de desenho do jogo, separadas em tres camadas 2D, e as recompõe na
// GPU com luz dinamica, sombras, profundidade, particulas e pos-processamento.
//
//   fundo   — renderer.drawBackground() (paralaxe e pano de fundo do jogo)
//   terreno — platformVisuals.drawWorld() (geometria organica, celulas, solo)
//   efeitos — entidades, organismos, estruturas, rotulos (todos os render(ctx))
//
// Os sprites do Miguelito e dos microrganismos sao desviados das camadas pela
// ponte de contexto e viram quads iluminados com normal map gerado da propria
// arte. Raizes e hifas de fundo crescem na GPU. A fisica, a geracao procedural
// e as regras biologicas nao sabem que este arquivo existe.

import * as THREE from '../vendor/three.bundle.min.js';
import { createBridgeContext, paintEquipmentOverlay } from './ctx-bridge.js';
import { writeSpritePlanePositions } from './sprite-plane.js';
import { authoredNormalSheets, generateSpriteNormalMap, generateSpriteNormalMapAsync, loadAuthoredNormal, sheetKey } from './sprite-normals.js';
import { LIGHTING_GLSL, MAX_LIGHTS, createSharedUniforms } from './shading.js';
import { createGrowthLayer, hashString } from './growth.js';
import { createGiantWorm } from './giant-worm.js';
import { createParticleField } from './particles.js';
import { createPlankton } from './plankton.js';
import { SHAFT_PROFILE_GLSL, shaftSourceY, visibleShafts } from './shaft-profile.js';
import { createNativeLayer, createTextureCache, installCanvasVersions } from './native-layer.js';
import { createBiofilmLayer } from './biofilm-material.js';
import { createPhaseMood } from './phase-moods.js';
import { createScaledContext } from './scaled-context.js';
import { createGpuTimer } from './gpu-timer.js';

const FOV = 32;
// Padrao = valores calibrados pelo Marco no painel (17/10/2026), mais o
// gradiente de luz dentro do solo (novo).
export const DEFAULT_TUNING = {
  // rim 3 e penumbra 1.3: escolha do Marco (3/12/2026).
  exposure: 1.1, ambient: 1.4, lights: 1.95, spriteLight: .55, rim: 3, soil: 1, bloom: 1.15, emission: 1, shafts: 2.1, fog: .6,
  penumbra: 1.3, liquidReflect: 1,
  // luz que nasce da biologia (nodulo, sideroforo, arbusculo, biofilme) e
  // intensidade do clima de cor por fase — calibrados no painel
  bioLight: 1, mood: 1,
  // profundidade de campo (0 = tudo nitido) e densidade do plancton
  dof: 1, plankton: .55,
  // relevo do normal map modulando o ambiente dos sprites (0 = so luz lateral)
  spriteVolume: 1,
};
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- shaders

const SCREEN_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Camada 2D relida pela luz. O relevo vem do proprio desenho: alfa borrado
// (mipmap) vira volume, luminancia vira detalhe. Nada foi modelado.
const LAYER_FRAG = /* glsl */`
${LIGHTING_GLSL}
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uLodVolume;
uniform float uLodBlur;
uniform float uVolume;
uniform float uDetail;
uniform float uGain;
uniform float uLit;
uniform float uWrap;
uniform float uSpec;
uniform float uDepth;      // z virtual (fundo < 0)
uniform float uAO;
uniform float uBrightness;
uniform float uRim;
uniform float uGlow;
uniform float uSky;        // terreno: quanto escurece com a terra acima do pixel
uniform float uPremult;    // 1 = camada veio da GPU (cor pre-multiplicada)
uniform float uDecode;     // 1 = textura RGBA8 comum: converte sRGB->linear aqui
varying vec2 vUv;

vec3 decodeLayer(vec3 c) { return uDecode > .5 ? pow(c, vec3(2.2)) : c; }

float heightAt(vec2 p) {
  float a = textureLod(uMap, p, uLodVolume).a;
  vec3 c = textureLod(uMap, p, 0.6).rgb;
  float l = dot(c, vec3(.2126, .7152, .0722));
  return sqrt(a) * uVolume + l * uDetail;
}

void main() {
  vec4 c = textureLod(uMap, vUv, uLodBlur);
  if (c.a < .004) discard;
  if (uPremult > .5) c.rgb /= max(c.a, 1e-3);
  c.rgb = decodeLayer(c.rgb);
  vec3 albedo = c.rgb;
  vec2 e = uTexel * exp2(uLodVolume) * .9;
  float hx = heightAt(vUv + vec2(e.x, 0.0)) - heightAt(vUv - vec2(e.x, 0.0));
  float hy = heightAt(vUv + vec2(0.0, e.y)) - heightAt(vUv - vec2(0.0, e.y));
  vec3 N = normalize(vec3(-hx * uGain, -hy * uGain, 1.0));
  vec3 wp = planeWorld(vUv);
  wp.z = uDepth;
  // Terra acima do pixel (amostras para cima na propria camada): usada pela
  // luz que entra pela superficie (uSky) e pela umidade (reentrancias e
  // baixos do torrao ficam mais molhados que a crosta exposta).
  float cover = 0.0;
  if (uSky > 0.0) {
    float above = 0.0;
    for (int k = 1; k <= 6; k++) {
      above += textureLod(uMap, vUv + vec2(0.0, .018 * float(k)), 2.0).a;
    }
    cover = above / 6.0;
  }
  vec3 rim;
  vec3 light = accumulateLight(wp, N, uWrap, uSpec, rim);
  // oclusao de cavidade: o miolo do volume recebe menos luz ambiente que a borda
  float dome = textureLod(uMap, vUv, uLodVolume + 1.0).a;
  float ao = mix(1.0, mix(.55, 1.0, 1.0 - dome * dome), uAO);
  // Profundidade dentro do bloco. A borda de cima fica clara e o miolo/baixo
  // escurece, como a luz da cena Unity entrando pela superficie do torrao.
  if (uSky > 0.0) {
    float sky = mix(1.0, .28, smoothstep(.15, 1.0, cover) * uSky);
    ao *= sky;
    light *= mix(1.0, sky, .8);
    rim *= sky;
  }
  float necroW = necroAt(wp);
  vec3 lit = albedo * (uAmbient * ao * (1.0 - .55 * necroW) + light) + rim * albedo * uRim * (1.0 - .6 * necroW);

  lit = necroTint(lit, necroW);
  float calmW = calmAt(wp);
  lit += albedo * CALM_AMBIENT * calmW * mix(1.0, ao, .5);
  // O que e translucido (halo de inoculacao, aura, nevoa desenhada pelo jogo)
  // recebe so a luz da cena, como no 2D original, onde a escuridao cobria os
  // halos. Antes 40% dele passava sem luz nenhuma e o halo verde dominava a tela.
  float litAmount = mix(1.0, uLit, smoothstep(.5, .9, c.a));
  vec3 col = mix(albedo * uBrightness, lit, litAmount * uLightingOn);
  // o que o jogo desenhou como brilho (exsudato, halo, aura) continua emitindo
  float lum = dot(albedo, vec3(.2126, .7152, .0722));
  float sat = max(albedo.r, max(albedo.g, albedo.b)) - min(albedo.r, min(albedo.g, albedo.b));
  // So emite o que e PEQUENO e mais claro que a vizinhanca (particula, nucleo
  // de exsudato, faisca do checkpoint). Halos grandes e translucidos, raizes
  // destacadas e topo de plataforma nao emitem: eram eles que, somados ao
  // bloom, lavavam os sprites em volta.
  vec4 around = textureLod(uMap, vUv, 4.5);
  float aroundLum = dot(decodeLayer(around.rgb), vec3(.2126, .7152, .0722));
  float pointLike = smoothstep(.12, .45, lum * c.a - aroundLum);
  float solid = smoothstep(.5, .9, c.a);
  col += albedo * uGlow * smoothstep(.45, .85, lum) * smoothstep(.15, .45, sat) * pointLike * solid;
  if (uDepth < 0.0) {
    vec3 fogged = applyFog(col, uDepth);
    col = mix(fogged, col, calmW);
    // fundo claro e quente dentro da calmaria: pessego em cima, rosa embaixo,
    // mantendo o desenho do fundo como textura
    vec3 sky = mix(vec3(.96, .46, .58), vec3(1.0, .66, .38), vUv.y);
    vec3 backdrop = sky * (.58 + .7 * lum);
    col = mix(col, backdrop, calmW * .82);
  }
  // Halos translucidos desenhados pelo jogo (nuvem de exsudato, difusao da
  // colonia) terminam num circulo/elipse: sem a escuridao do 2D por cima, essa
  // borda aparecia recortada. A cauda do alfa cai mais devagar ate zero.
  float tail = mix(smoothstep(0.0, .3, c.a), 1.0, smoothstep(.5, .9, c.a));
  gl_FragColor = vec4(col, c.a * tail);
}`;

const SPRITE_VERT = /* glsl */`
attribute vec2 aU;      // eixo u da imagem no mundo
attribute vec2 aV;      // eixo v (para baixo na imagem) no mundo
attribute float aAlpha;
varying vec2 vUv;
varying vec2 vU;
varying vec2 vV;
varying float vAlpha;
varying vec3 vWorld;
void main() {
  vUv = uv; vU = aU; vV = aV; vAlpha = aAlpha;
  vWorld = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const SPRITE_FRAG = /* glsl */`
${LIGHTING_GLSL}
uniform sampler2D uMap;
uniform sampler2D uNormal;
uniform float uHasNormal;
uniform float uFloor;     // piso de leitura: a arte nunca some no escuro
uniform float uRimGain;
uniform float uLightScale;
uniform float uShowNormal; // depuracao: mostra o normal map em vez da arte
uniform float uVolume;     // quanto o relevo do normal map modula a luz ambiente
varying vec2 vUv;
varying vec2 vU;
varying vec2 vV;
varying float vAlpha;
varying vec3 vWorld;
void main() {
  vec4 c = texture(uMap, vUv);           // textura pre-multiplicada: sem franja clara na borda
  float a = c.a * vAlpha;
  if (a < .01) discard;
  c.rgb /= max(c.a, 1e-4);
  vec3 n = uHasNormal > .5 ? texture(uNormal, vUv).xyz * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
  if (uShowNormal > .5) { gl_FragColor = vec4((n * .5 + .5) * a, a); return; }
  vec3 N = normalize(n.x * vec3(vU, 0.0) + n.y * vec3(vV, 0.0) + vec3(0.0, 0.0, n.z));
  vec3 rim;
  vec3 light = accumulateLight(vWorld + vec3(0.0, 0.0, 6.0), N, .55, .12, rim);
  // a arte e o ponto de partida: luz modula, nao substitui
  float necroW = necroAt(vWorld);
  // Volume pelo normal map mesmo sem luz lateral: ambiente hemisferico (de
  // cima mais claro), fator de forma (borda de perfil escurece) e uma luz-chave
  // fixa de cima/esquerda, como luz pintada. So modula o ambiente+piso.
  vec3 key = normalize(vec3(.12, .62, .75));
  float up = N.y * .5 + .5;
  float form = (.7 + .3 * max(0.0, N.z)) * (.82 + .18 * up);
  float keyD = max(0.0, dot(N, key));
  float shade = mix(1.0, form * (.78 + .5 * keyD), uVolume * uHasNormal);
  vec3 lit = c.rgb * ((uFloor + uAmbient * (1.0 - .45 * necroW)) * shade + light * .6 * uLightScale) + rim * c.rgb * uRimGain;
  lit = necroTint(lit, necroW * .8);
  lit += c.rgb * CALM_AMBIENT * .7 * calmAt(vWorld);
  vec3 col = mix(c.rgb, lit, uLightingOn);
  gl_FragColor = vec4(col * a, a);
}`;

const OCC_SCREEN_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uCutV;   // acima desta linha (teto de solo) nao bloqueia luz
varying vec2 vUv;
void main() {
  float o = smoothstep(.15, .7, texture(uMap, vUv).a) * (1.0 - smoothstep(uCutV - .03, uCutV, vUv.y));
  gl_FragColor = vec4(o, 0.0, 0.0, 1.0);
}`;

const OCC_SPRITE_FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv;
varying float vAlpha;
void main() {
  float a = texture(uMap, vUv).a * vAlpha;
  if (a < .3) discard;
  gl_FragColor = vec4(0.0, 1.0, 0.0, 1.0);
}`;

// Visibilidade de 4 luzes, marchando na mascara de oclusao em direcao a cada uma.
const VIS_FRAG = /* glsl */`
uniform sampler2D uOcc;
uniform vec4 uSlot[4];    // xy: luz em uv da tela, z: alcance em uv, w: 0 off / 1 terreno / 2 terreno+sprites
uniform float uAspect;
uniform float uTime;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 3.1) * 43758.5453); }
uniform float uCast;       // 1 = sombra projetada ligada; 0 = so a luz dentro do solo
uniform float uSoil;       // quanto a luz se apaga ao atravessar o solo
uniform float uPenumbra;   // 0 = sombra dura; 1 = penumbra que cresce com a distancia
float march(vec4 s) {
  if (s.w < .5) return 1.0;
  vec2 d = s.xy - vUv;
  vec2 da = d * vec2(uAspect, 1.0);
  float len = length(da);
  if (len < .004) return 1.0;
  float reach = min(len, s.z);
  vec2 dir = da / len / vec2(uAspect, 1.0);   // passo unitario em altura de tela
  float jitter = hash(vUv);

  // 1. Luz dentro do bloco de solo: quanto mais terra entre o pixel e a borda
  // virada para a luz, mais escuro. Gradiente continuo (sem a faixa dura que a
  // sombra do proprio bloco fazia), e independe da opcao "Sombras".
  float start = .004;
  float soil = 1.0;
  if (textureLod(uOcc, vUv, 0.0).r > .5) {
    const int IS = 14;
    const float ST = .012;
    float depth = 0.0;
    for (int k = 0; k < IS; k++) {
      float f = ST * (float(k) + jitter);
      if (f > reach) break;
      vec2 p = vUv + dir * f;
      if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) break;
      if (textureLod(uOcc, p, 1.0).r < .35) break;
      depth = f;
    }
    if (depth >= ST * float(IS - 1)) depth = .3;   // miolo de bloco grande
    soil = exp(-depth * uSoil);
    start = depth + ST;
  }
  if (uCast < .5) return mix(.12, 1.0, soil);

  // 2. Sombra projetada pelo que estiver entre a borda e a luz.
  // Penumbra: um oclusor longe do receptor (f grande) e lido num nivel de
  // mip mais borrado — a borda da sombra alarga com a distancia, como a de
  // uma fonte extensa; o oclusor encostado no receptor (f pequeno) continua
  // nitido (sombra de contato). Perto da propria luz o alargamento diminui
  // de novo: a geometria da penumbra e d_receptor/d_luz.
  const int STEPS = 22;
  float t = 1.0;
  for (int k = 0; k < STEPS; k++) {
    float f = start + (reach - start) * (float(k) + jitter) / float(STEPS);
    vec2 p = vUv + dir * f;
    if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) break;
    float spread = f * (len - f) / max(len, 1e-3);
    float lod = 1.0 + uPenumbra * min(3.2, spread * 16.0);
    vec2 o = textureLod(uOcc, p, lod).rg;
    float a = o.r + (s.w > 1.5 ? o.g : 0.0);
    t *= 1.0 - clamp(a, 0.0, 1.0) * .2;
  }
  return mix(.12, 1.0, soil) * mix(.08, 1.0, t);
}
void main() {
  gl_FragColor = vec4(march(uSlot[0]), march(uSlot[1]), march(uSlot[2]), march(uSlot[3]));
}`;

// Feixes volumetricos (dispersao em tela, a partir das luzes da superficie).
// Meia resolucao, 40 passos com jitter de ruido de gradiente intercalado e
// depois desfoque separavel: sem o serrilhado/bloco da primeira versao.
const VOL_FRAG = /* glsl */`
uniform sampler2D uOcc;
uniform vec4 uShaft[2];   // xy: fonte no mundo GL, z: intensidade, w: ativo
uniform vec4 uCam;
uniform vec3 uShaftColor;
uniform float uTime;
varying vec2 vUv;
${SHAFT_PROFILE_GLSL}
float ign(vec2 px) { return fract(52.9829189 * fract(dot(px, vec2(.06711056, .00583715)))); }
vec3 rays(vec4 s) {
  if (s.w < .5) return vec3(0.0);
  vec2 world = shaftWorldPoint(vUv);
  vec2 worldDelta = s.xy - world;
  if (worldDelta.y <= 0.0) return vec3(0.0);
  vec2 d = shaftReferenceDelta(worldDelta);
  const int N = 40;
  vec2 stepv = worldDelta / float(N) * .95;
  vec2 p = world + stepv * ign(floor(world * .5) + fract(uTime * 7.0) * 37.0);
  float decay = 1.0, acc = 0.0, wsum = 0.0;
  for (int k = 0; k < N; k++) {
    vec2 uv = shaftUv(p);
    // Outside the captured world we have no occlusion information. Replicating
    // the screen edge creates a false shaft/occluder that changes with zoom.
    vec2 o = vec2(0.0);
    if (all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)))) {
      o = textureLod(uOcc, uv, 1.0).rg;
    }
    float open = 1.0 - clamp(o.r + o.g * .8, 0.0, 1.0);
    acc += open * decay;
    wsum += decay;
    decay *= .97;
    p += stepv;
  }
  acc /= wsum;
  float dist = length(d * vec2(1.6, 1.0));
  float fall = exp(-dist * 1.6);
  float cone = shaftCone(worldDelta);
  // fissuras: variacao angular larga e lenta (nada de listras finas)
  float streak = shaftStreak(worldDelta, uTime);
  return uShaftColor * acc * acc * s.z * fall * cone * (.08 + 1.5 * streak);
}
void main() { gl_FragColor = vec4(rays(uShaft[0]) + rays(uShaft[1]), 1.0); }`;

const BLUR_FRAG = /* glsl */`
uniform sampler2D uSrc;
uniform vec2 uDir;
varying vec2 vUv;
void main() {
  vec3 c = texture(uSrc, vUv).rgb * .2270270;
  c += texture(uSrc, vUv + uDir * 1.3846154).rgb * .3162162;
  c += texture(uSrc, vUv - uDir * 1.3846154).rgb * .3162162;
  c += texture(uSrc, vUv + uDir * 3.2307692).rgb * .0702703;
  c += texture(uSrc, vUv - uDir * 3.2307692).rgb * .0702703;
  gl_FragColor = vec4(c, 1.0);
}`;

// Profundidade de campo dos planos de fundo: desfoque em disco (bokeh), num
// passe so, com peso maior nos pontos claros — e isso que faz as luzes do
// fundo virarem discos em vez de manchas. Cor pre-multiplicada entra e sai.
const BOKEH_FRAG = /* glsl */`
uniform sampler2D uSrc;
uniform vec2 uRadius;    // raio do disco em uv
uniform float uBright;
varying vec2 vUv;
void main() {
  vec4 sum = vec4(0.0);
  float wsum = 0.0;
  const int N = 28;
  for (int i = 0; i < N; i++) {
    float fi = float(i) + .5;
    float r = sqrt(fi / float(N));
    float a = fi * 2.39996323;
    vec2 off = vec2(cos(a), sin(a)) * r * uRadius;
    vec4 c = texture(uSrc, vUv + off);
    float l = dot(c.rgb, vec3(.2126, .7152, .0722));
    float w = 1.0 + uBright * l * l * 40.0;
    sum += c * w;
    wsum += w;
  }
  gl_FragColor = sum / max(wsum, 1e-4);
}`;

// Composicao de um plano desfocado na cena (cor pre-multiplicada).
const PLANE_FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv;
void main() {
  vec4 c = texture(uMap, vUv);
  if (c.a < .002) discard;
  gl_FragColor = c;
}`;

const VOL_COMPOSITE_FRAG = /* glsl */`
uniform sampler2D uVol;
uniform float uStrength;
varying vec2 vUv;
void main() { gl_FragColor = vec4(texture(uVol, vUv).rgb * uStrength, 1.0); }`;

const FINAL_FRAG = /* glsl */`
uniform sampler2D uScene;
uniform vec2 uShake;
uniform float uTime;
uniform float uExposure;
uniform float uGrade;
// clima da fase: tinta das sombras e das luzes, vinheta extra, saturacao
uniform vec3 uMoodShadow;
uniform vec3 uMoodLight;
uniform float uMoodVignette;
uniform float uMoodSat;
// calmaria: ate 4 halos, em pixels do jogo (x, y com origem no topo, raio,
// intensidade); uViewport = tamanho do jogo em pixels
uniform vec4 uCalm[4];
uniform vec2 uViewport;
// liquido necrotico: ate 4 faixas em pixels do jogo (x0, x1, y da superficie,
// profundidade do reflexo); a superficie reflete o que esta acima dela
uniform vec4 uLiquid[4];
uniform float uLiquidReflect;
varying vec2 vUv;
float calmWeight(vec2 uv) {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * uViewport;
  float w = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 z = uCalm[i];
    if (z.w <= 0.0) continue;
    float edge = max(60.0, z.z * .28);
    w = max(w, z.w * (1.0 - smoothstep(z.z - edge, z.z, distance(px, z.xy))));
  }
  return w;
}
// Ombro que preserva matiz e saturacao: abaixo de .72 a cor da arte passa
// intacta; so o que passa disso e comprimido, pelo canal mais alto. O ACES
// anterior lavava os sprites (dessatura e achata os medios).
vec3 shoulder(vec3 c) {
  float m = max(max(c.r, c.g), c.b);
  const float knee = .72;
  if (m <= knee) return c;
  float mm = knee + (1.0 - knee) * (1.0 - exp(-(m - knee) / (1.0 - knee)));
  return c * (mm / m);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + fract(uTime) * 91.7) * 43758.5453); }
void main() {
  vec2 uv = vUv + uShake;
  vec2 cc = uv - .5;
  float r2 = dot(cc, cc);
  // aberracao cromatica leve so nas bordas
  float ca = .0007 * r2 * 4.0 * uGrade;
  vec3 col;
  col.r = texture(uScene, uv + cc * ca).r;
  col.g = texture(uScene, uv).g;
  col.b = texture(uScene, uv - cc * ca).b;
  // reflexo na superficie do liquido necrotico: espelho vertical do que esta
  // acima, ondulado pelo tempo, mais forte junto da superficie e sumindo com
  // a profundidade; tingido de roxo porque o liquido absorve
  if (uLiquidReflect > 0.0) {
    vec2 px = vec2(uv.x, 1.0 - uv.y) * uViewport;
    for (int i = 0; i < 4; i++) {
      vec4 q = uLiquid[i];
      if (q.w <= 0.0) continue;
      if (px.x < q.x || px.x > q.y) continue;
      float below = px.y - q.z;
      if (below < 0.0 || below > q.w) continue;
      float wave = sin(px.x * .035 + uTime * 1.7) * 2.2 + sin(px.x * .011 - uTime * .9) * 3.5;
      float wobble = sin(px.x * .09 + uTime * 2.3 + below * .12) * (1.0 + below * .04);
      // espelho comprimido (1 px abaixo = 1,8 px acima): a faixa de liquido e
      // baixa e, a 1:1, so refletiria o que esta a poucos px da superficie
      vec2 rpx = vec2(px.x + wobble, q.z - below * 1.8 + wave);
      vec2 ruv = vec2(rpx.x / uViewport.x, 1.0 - rpx.y / uViewport.y);
      if (ruv.y < 0.0 || ruv.y > 1.0) continue;
      vec3 refl = texture(uScene, ruv).rgb;
      float k = (1.0 - smoothstep(0.0, q.w, below)) * uLiquidReflect;
      k *= .3 + .7 * smoothstep(0.0, 6.0, below);
      col = mix(col, refl * vec3(.95, .55, .85) + col * vec3(.2, .08, .18), k * .75);
    }
  }
  col *= uExposure;
  vec3 mapped = shoulder(col);
  // grade: sombras puxadas para verde-azulado, luzes levemente quentes
  float l = dot(mapped, vec3(.2126, .7152, .0722));
  vec3 shadowTint = uMoodShadow;
  vec3 lightTint = uMoodLight;
  mapped *= mix(mix(vec3(1.0), shadowTint, uGrade), mix(vec3(1.0), lightTint, uGrade), smoothstep(.15, .8, l));
  mapped = clamp(mix(vec3(l), mapped, (1.0 + .06 * uGrade) * mix(1.0, uMoodSat, uGrade)), 0.0, 1.0);
  // calmaria: a luz vem das camadas (ambiente quente, fundo claro, contraluz);
  // aqui so o acabamento: leve rosa nas sombras, laranja nas luzes e um veu
  // quente fino (nao denso: os organismos continuam legiveis)
  float calm = calmWeight(uv);
  if (calm > 0.0) {
    vec3 warmShadow = vec3(1.06, .95, .98);
    vec3 warmLight = vec3(1.05, 1.0, .9);
    mapped *= mix(vec3(1.0), mix(warmShadow, warmLight, smoothstep(.1, .7, l)), calm);
    mapped = mix(mapped, vec3(1.0, .78, .70), calm * .12 * (1.0 - l));
    mapped = clamp(mapped, 0.0, 1.0);
  }
  // vinheta: a base e .62 nas bordas; o clima da fase fecha mais (ate .40)
  float vig = smoothstep(.85, .25, r2 * mix(1.6, 2.0, uMoodVignette));
  float vigFloor = mix(.62, .38, uMoodVignette);
  mapped *= mix(1.0, mix(vigFloor, 1.0, vig), uGrade * (1.0 - calm * .75));
  vec3 outc = pow(max(mapped, 0.0), vec3(1.0 / 2.2));
  // curva S leve no espaco de exibicao: devolve o contraste que o ombro
  // (mais fiel a cor da arte) nao aplica
  outc = mix(outc, outc * outc * (3.0 - 2.0 * outc), .28 * uGrade);
  outc += (hash(vUv * 731.0) - .5) * .018 * uGrade;
  gl_FragColor = vec4(outc, 1.0);
}`;

// ---------------------------------------------------------------- helpers

function screenMesh(material) {
  const geo = new THREE.PlaneGeometry(2, 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return mesh;
}

function makeLayerCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function canvasTexture(canvas, { mips = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

const AGENT_COLORS = {
  rhizobium: [0.35, 1.0, 0.92],
  azospirillum: [0.42, 0.62, 1.0],
  myco: [0.82, 0.58, 1.0],
  bacillus: [0.7, 1.0, 0.45],
  pseudomonas: [0.3, 0.95, 0.85],
  trichoderma: [0.45, 1.0, 0.55],
  oportunista: [1.0, 0.35, 0.6],
  rhizoctonia: [1.0, 0.35, 0.5],
};

// ---------------------------------------------------------------- lote de sprites

// Worker que calcula os normal maps gerados fora da thread principal. Um so
// para todas as folhas; as tarefas saem em fila. Se o worker nao subir (ou
// falhar), generateSpriteNormalMapAsync faz a conta sincrona.
let normalWorker = null;
let normalJobId = 1;
const normalJobs = new Map();
function runNormalMapInWorker(data, w, h, options) {
  if (normalWorker === null) {
    try {
      normalWorker = new Worker(new URL('./sprite-normals-worker.js', import.meta.url), { type: 'module' });
      normalWorker.onmessage = e => {
        const job = normalJobs.get(e.data.id);
        if (!job) return;
        normalJobs.delete(e.data.id);
        if (e.data.error) job.reject(new Error(e.data.error)); else job.resolve(e.data.data);
      };
      normalWorker.onerror = () => {
        for (const job of normalJobs.values()) job.reject(new Error('worker'));
        normalJobs.clear();
        normalWorker = false;
      };
    } catch (_) {
      normalWorker = false;
    }
  }
  if (!normalWorker) return Promise.reject(new Error('sem worker'));
  const id = normalJobId++;
  return new Promise((resolve, reject) => {
    normalJobs.set(id, { resolve, reject });
    normalWorker.postMessage({ id, data, w, h, options }, [data.buffer]);
  });
}

function createSpriteBatch(image, shared, maxTexture, onNormalTexture = null) {
  const cap = 96;
  let source = image;
  // Folhas maiores que o limite da GPU sao reduzidas so para a textura.
  if (image.naturalWidth > maxTexture) {
    const s = maxTexture / image.naturalWidth;
    source = document.createElement('canvas');
    source.width = Math.floor(image.naturalWidth * s);
    source.height = Math.floor(image.naturalHeight * s);
    source.getContext('2d').drawImage(image, 0, 0, source.width, source.height);
  }
  const map = new THREE.Texture(source);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.premultiplyAlpha = true;
  map.needsUpdate = true;

  const pos = new Float32Array(cap * 4 * 3);
  const uv = new Float32Array(cap * 4 * 2);
  const aU = new Float32Array(cap * 4 * 2);
  const aV = new Float32Array(cap * 4 * 2);
  const aAlpha = new Float32Array(cap * 4);
  const idx = new Uint16Array(cap * 6);
  for (let i = 0; i < cap; i++) {
    const v = i * 4;
    idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
  }
  const geom = new THREE.BufferGeometry();
  const attrs = {
    position: new THREE.BufferAttribute(pos, 3),
    uv: new THREE.BufferAttribute(uv, 2),
    aU: new THREE.BufferAttribute(aU, 2),
    aV: new THREE.BufferAttribute(aV, 2),
    aAlpha: new THREE.BufferAttribute(aAlpha, 1),
  };
  for (const [k, a] of Object.entries(attrs)) { a.setUsage(THREE.DynamicDrawUsage); geom.setAttribute(k, a); }
  geom.setIndex(new THREE.BufferAttribute(idx, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      uMap: { value: map },
      uNormal: { value: null },
      uHasNormal: { value: 0 },
      uFloor: { value: .26 },
      uRimGain: { value: .3 },
      uLightScale: { value: 1 },
      uShowNormal: { value: 0 },
      uVolume: { value: 1 },
    },
    vertexShader: SPRITE_VERT,
    fragmentShader: SPRITE_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const occMaterial = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map } },
    vertexShader: SPRITE_VERT,
    fragmentShader: OCC_SPRITE_FRAG,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geom, material);
  const occMesh = new THREE.Mesh(geom, occMaterial);
  mesh.frustumCulled = occMesh.frustumCulled = false;
  mesh.renderOrder = 50;

  let count = 0;
  // normal map: pintado a mao (<folha>_n.png, listado em assets/normal-maps.json)
  // se existir, senao gerado da propria arte
  const info = { key: sheetKey(image.src), source: 'pendente', map: null, generated: null };
  (async () => {
    const mode = (location.search.match(/[?&]normais=(\w+)/) || [])[1];
    const listed = mode === 'gerado' ? false : (await authoredNormalSheets()).has(info.key);
    const wantsAuthored = mode === 'arquivo' || listed;
    const authored = wantsAuthored ? await loadAuthoredNormal(image.src) : null;
    if (listed && !authored) console.warn(`[2,5D] normal map listado em assets/normal-maps.json mas não encontrado: ${info.key.replace(/\.png$/i, '_n.png')}`);
    // gerado num worker: a conta (250-500 ms numa folha grande) nao segura o
    // quadro — antes isso era a engasgada ao aquecer as folhas no inicio da fase
    const run = async () => {
      const nm = authored || await generateSpriteNormalMapAsync(image, {}, runNormalMapInWorker);
      info.source = authored ? 'pintado' : 'gerado';
      info.map = nm;
      const nt = new THREE.Texture(nm);
      nt.colorSpace = THREE.NoColorSpace;
      nt.generateMipmaps = true;
      nt.minFilter = THREE.LinearMipmapLinearFilter;
      nt.needsUpdate = true;
      material.uniforms.uNormal.value = nt;
      material.uniforms.uHasNormal.value = 1;
      onNormalTexture?.(nt);
    };
    (window.requestIdleCallback || setTimeout)(run, { timeout: 600 });
  })();

  return {
    mesh, occMesh,
    info,
    // o normal map gerado como PNG, para servir de base a pintura a mao
    generatedBlob() {
      return new Promise(resolve => {
        const c = info.generated || (info.generated = generateSpriteNormalMap(image));
        c.toBlob(resolve, 'image/png');
      });
    },
    begin() { count = 0; },
    add(s, toWorld) {
      if (count >= cap) return;
      const W = image.naturalWidth, H = image.naturalHeight;
      const v = count * 4;
      const { p0, pu, pv } = writeSpritePlanePositions(pos, v * 3, s, toWorld);
      const u0 = s.src.x / W, u1 = (s.src.x + s.src.w) / W;
      const v0 = 1 - s.src.y / H, v1 = 1 - (s.src.y + s.src.h) / H;
      uv.set([u0, v0, u1, v0, u0, v1, u1, v1], v * 2);
      let ux = pu.x - p0.x, uy = pu.y - p0.y;
      let vx = pv.x - p0.x, vy = pv.y - p0.y;
      const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
      ux /= lu; uy /= lu; vx /= lv; vy /= lv;
      for (let k = 0; k < 4; k++) {
        aU.set([ux, uy], (v + k) * 2);
        aV.set([vx, vy], (v + k) * 2);
        aAlpha[v + k] = s.alpha;
      }
      count++;
    },
    end() {
      for (const a of Object.values(attrs)) a.needsUpdate = true;
      geom.setDrawRange(0, count * 6);
      mesh.visible = occMesh.visible = count > 0;
    },
  };
}

// Emissores: pontos de brilho em HDR (acima de 1) por cima de objetos que o
// jogo desenha como "brilhantes" mas em cor media — o Fe3+ laranja, por
// exemplo. A cor do jogo nao passa do limiar do bloom; o exsudato passa porque
// alem do desenho claro ele tem luz propria. Mesmo recurso da cena Unity
// (sprite de brilho com cor HDR para o bloom pegar).
const EMIT_VERT = /* glsl */`
attribute vec4 aGlow;     // rgb ja multiplicado pela intensidade, w = diametro no mundo
uniform float uPxPerUnit;
varying vec3 vCol;
void main() {
  vCol = aGlow.rgb;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aGlow.w * uPxPerUnit, 2.0, 512.0);
}`;
const EMIT_FRAG = /* glsl */`
varying vec3 vCol;
void main() {
  vec2 d = gl_PointCoord - .5;
  float r = dot(d, d) * 4.0;
  float core = exp(-r * 9.0);
  float halo = exp(-r * 2.6) * .35;
  float a = (core + halo) * smoothstep(1.0, .8, r);
  if (a < .004) discard;
  gl_FragColor = vec4(vCol * a, 1.0);   // AdditiveBlending usa SrcAlpha
}`;

function createEmitters(max = 160) {
  const pos = new Float32Array(max * 3);
  const glow = new Float32Array(max * 4);
  const geom = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(pos, 3);
  const aGlow = new THREE.BufferAttribute(glow, 4);
  geom.setAttribute('position', aPos);
  geom.setAttribute('aGlow', aGlow);
  const material = new THREE.ShaderMaterial({
    uniforms: { uPxPerUnit: { value: 1 } },
    vertexShader: EMIT_VERT, fragmentShader: EMIT_FRAG,
    transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geom, material);
  points.frustumCulled = false;
  points.renderOrder = 55;
  let n = 0;
  return {
    points,
    begin() { n = 0; },
    add(x, y, r, g, b, intensity, size) {
      if (n >= max) return;
      pos.set([x, y, .2], n * 3);
      glow.set([r * intensity, g * intensity, b * intensity, size], n * 4);
      n++;
    },
    end(pxPerUnit) {
      material.uniforms.uPxPerUnit.value = pxPerUnit;
      aPos.needsUpdate = aGlow.needsUpdate = true;
      geom.setDrawRange(0, n);
      points.visible = n > 0;
    },
  };
}

// ---------------------------------------------------------------- renderizador

const COLONY_GLOW = {
  bacillus: [.44, .9, .84], azospirillum: [.45, .91, .87], rhizobium: [.78, .65, 1.0],
  pseudomonas: [.55, .72, 1.0], myco: [.84, .69, 1.0],
};

// Nada aqui importa de src/: no site publicado o jogo vai embutido no HTML e
// src/ nao existe ao lado de vfx-25d/ (um import assim da 404 e derruba o
// modulo inteiro). O que o 2,5D precisa do jogo chega por estas opcoes —
// exudateDropletState vem de src/render/exudate-bud.js via app.js.
export function createRenderer25D({ mainCanvas, state, getAgents = () => null, getColonies = () => null, getBiology = () => null, quality = 'high', exudateDropletState = () => ({ visible: false, light: 0 }) }) {
  const realCtx = mainCanvas.getContext('2d');
  // O canvas WebGL vai para a pagina, ATRAS do canvas do jogo, com o mesmo
  // enquadramento CSS. A primeira versao copiava o quadro da GPU para o canvas
  // 2D a cada quadro (drawImage): isso obriga a GPU a devolver a imagem para a
  // CPU e travava em ~12 fps mesmo com placa de video.
  const glCanvas = document.createElement('canvas');
  glCanvas.setAttribute('aria-hidden', 'true');
  Object.assign(glCanvas.style, {
    position: 'fixed', left: '0', top: '0', width: '100vw', height: '100dvh',
    objectFit: 'contain', zIndex: '0', pointerEvents: 'none', display: 'none',
  });
  document.body.prepend(glCanvas);
  const mainCanvasStyle = { background: mainCanvas.style.background, position: mainCanvas.style.position, zIndex: mainCanvas.style.zIndex };
  let visible = false;
  function setVisible(on) {
    if (on === visible) return;
    visible = on;
    glCanvas.style.display = on ? 'block' : 'none';
    if (on) Object.assign(mainCanvas.style, { background: 'transparent', position: 'relative', zIndex: '1' });
    else Object.assign(mainCanvas.style, mainCanvasStyle);
  }
  const renderer = new THREE.WebGLRenderer({
    canvas: glCanvas, antialias: false, alpha: false,
    powerPreference: 'high-performance', preserveDrawingBuffer: false,
  });
  renderer.setPixelRatio(1);
  renderer.autoClear = false;
  const maxTexture = Math.min(8192, renderer.capabilities.maxTextureSize);

  const shared = createSharedUniforms();
  // Particles share the volume's angular ridges, excluding its broad halo.
  // The contrast mask lives in the same world coordinates at every depth.
  shared.uBeamCore = { value: [new THREE.Vector4(), new THREE.Vector4()] };
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 10, 8000);
  const scene = new THREE.Scene();
  const occScene = new THREE.Scene();
  const biofilmLayer = createBiofilmLayer({ scene, shared });
  const fsCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let W = 0, H = 0;
  // Resolucao da GPU (o canvas e esticado pelo CSS). O custo do 2,5D e por
  // pixel; o painel permite reduzir para testar.
  let GW = 0, GH = 0;
  const glInfo = renderer.getContext();
  const dbgInfo = glInfo.getExtension('WEBGL_debug_renderer_info');
  const gpuName = dbgInfo ? glInfo.getParameter(dbgInfo.UNMASKED_RENDERER_WEBGL) : 'desconhecida';
  const integratedGpu = /intel|uhd|iris|arc\(tm\) graphics|microsoft basic|swiftshader|llvmpipe/i.test(gpuName);
  // Resolucao cheia por padrao. So muda se for escolhida no painel (?painel=1).
  let renderScale = 1;
  try { const v = Number(localStorage.getItem('miguelito:25d:scale')); if (v >= .4 && v <= 1) renderScale = v; } catch (_) {}
  let builtScale = renderScale;
  // Resolucao das camadas 2D (o Canvas em que o jogo pinta antes de subir a
  // GPU). Diagnostico: se o fps acompanha esta escala e nao a da GPU, o custo
  // esta em rasterizar/enviar as camadas, nao nos shaders.
  let layerScale = 1;
  try { const v = Number(localStorage.getItem('miguelito:25d:layer-scale')); if (v >= .4 && v <= 1) layerScale = v; } catch (_) {}
  let builtLayerScale = layerScale;
  let layers = null;
  let rt = null;
  let bloom = null;
  const settings = {
    lighting: true, shadows: true, volumetric: true, bloom: true, growth: true,
    particles: true, grade: true, sprites: true,
    showNormals: false,
    // plancton procedural nadando em profundidade, e profundidade de campo
    // (fundo e raizes de fundo desfocados em disco, organismos borrados pelo z)
    plankton: true, dof: true,

    particlesBeam: (() => { try { return localStorage.getItem('miguelito:25d:particles-core') !== '0'; } catch (_) { return true; } })(),
    // Modo nativo: fundo e terreno desenhados pela GPU (imagens do jogo viram
    // texturas que sobem uma vez); so o vetor passa pelo Canvas 2D.
    native: /[?&]nativo=1/.test(location.search) || (() => { try { return localStorage.getItem('miguelito:25d:native') === '1'; } catch (_) { return false; } })(),
    // Envio pre-multiplicado: o Canvas guarda cor pre-multiplicada pelo alfa;
    // pedir a textura "desmultiplicada" (padrao do three.js) obriga o navegador
    // a converter cada pixel. Com isto ligado a textura sobe como esta e o
    // shader desfaz a multiplicacao (uPremult), como ja faz no modo nativo.
    premult: (() => { try { return localStorage.getItem('miguelito:25d:premult') === '1'; } catch (_) { return false; } })(),
    // Camadas como OffscreenCanvas + ImageBitmap: texImage2D a partir de um
    // <canvas> faz a GPU parar ~9 ms por envio no Chrome/Windows (medido:
    // 5 envios = 45 ms, 9 envios = 70-96 ms, qualquer tamanho). O caminho
    // transferToImageBitmap -> texImage2D nao tem essa parada.
    // (desligado por padrao: no Chrome o ImageBitmap chega invertido na vertical — a tratar)
    bitmap: typeof OffscreenCanvas !== 'undefined' && (() => { try { return localStorage.getItem('miguelito:25d:bitmap') === '1'; } catch (_) { return false; } })(),
    // Texturas das camadas como RGBA8 comum em vez de SRGB8_ALPHA8; a
    // conversao sRGB->linear fica no shader (uDecode). Medido (RTX 4070,
    // Chrome/ANGLE D3D11, 2/dez/2026): com SRGB8_ALPHA8 o caminho
    // canvas->textura custava ~44 ms de GPU por quadro (por pixel das camadas,
    // igual na Arc integrada); com RGBA8, 1,7 ms. 22 -> 62 fps, mesmo visual.
    // (a chave guarda a EXCECAO — voltar ao sRGB para comparar — para que uma
    // preferencia antiga de diagnostico nao vença o padrao novo)
    linearLayers: (() => { try { return localStorage.getItem('miguelito:25d:srgb-layers') !== '1'; } catch (_) { return true; } })(),
    // Mipmaps das camadas (o relevo da luz le niveis borrados; sem eles a luz
    // achata — so para medir o custo do generateMipmap por quadro).
    // (so para medir: nao e lembrado entre sessoes)
    layerMips: true,
  };
  let builtBitmap = settings.bitmap;
  let builtLinear = settings.linearLayers;
  let builtMips = settings.layerMips;
  const gpuTimer = createGpuTimer(renderer.getContext());
  const textures = createTextureCache(renderer);
  let nativeBg = null, nativeTerrain = null;
  // camadas nativas so existem quando o modo e ligado (memoria de video)
  function ensureNative() {
    if (nativeTerrain) return;
    installCanvasVersions();
    nativeBg = createNativeLayer({ renderer, textures, width: layers.bg.canvas.width, height: layers.bg.canvas.height, scale: layers.bg.scale, maxSegments: 4 });
    nativeTerrain = createNativeLayer({ renderer, textures, width: W, height: H, scale: 1, maxSegments: 4, onSprite: s => layers.captured.push(s), textTarget: () => realCtx });
  }
  // Controles finos (painel). Padrao entre a 1a versao (luz viva, estourava)
  // e a 2a (cor fiel, mas apagada).
  const tuning = {
    ...DEFAULT_TUNING,
  };
  try { Object.assign(tuning, JSON.parse(localStorage.getItem('miguelito:25d:tuning') || '{}')); } catch (_) {}

  // ---- camadas 2D do jogo -----------------------------------------------
  function buildLayers() {
    const useBitmap = Boolean(settings.bitmap) && typeof OffscreenCanvas !== 'undefined';
    builtBitmap = useBitmap;
    builtLinear = Boolean(settings.linearLayers);
    builtMips = Boolean(settings.layerMips);
    const make = (name, baseOpts, scale = 1) => {
      const opts = { ...baseOpts, srgb: !builtLinear, mips: builtMips };
      const w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(H * scale));
      const canvas = useBitmap ? new OffscreenCanvas(w, h) : makeLayerCanvas(w, h);
      // o jogo desenha em pixels logicos (W x H); a escala fica por conta do proxy
      const ctx = createScaledContext(canvas.getContext('2d'), scale, { width: W, height: H });
      let tex;
      if (useBitmap) {
        // a imagem da textura e trocada a cada quadro pelo ImageBitmap da camada
        tex = canvasTexture(canvas, opts);
        tex.image = null;
      } else {
        tex = canvasTexture(canvas, opts);
      }
      return { name, canvas, ctx, tex, scale, bitmap: useBitmap, lastBitmap: null };
    };
    // o fundo e desfocado e enevoado de qualquer forma: meia resolucao basta
    // e corta 3/4 do envio desta camada para a GPU
    const bg = make('bg', {}, Math.min(.5, layerScale));
    const terrain = make('terrain', {}, layerScale);
    const fx = make('fx', {}, layerScale);
    const equipment = make('equipment', {}, layerScale);
    const captured = [];
    // o canvas do jogo tem o mesmo tamanho das camadas (escala 1)
    const textTarget = () => (textOverlay ? realCtx : null);
    const terrainBridge = createBridgeContext(terrain.ctx, s => captured.push(s), { textTarget });
    const fxBridge = createBridgeContext(fx.ctx, s => captured.push(s), { textTarget });
    nativeBg?.dispose(); nativeTerrain?.dispose();
    nativeBg = nativeTerrain = null;
    // Camada de brilho: o que o jogo desenha como fonte de luz (a raiz-objetivo
    // e sua aura). Nao passa pela iluminacao: sob a luz da cena a aura virava
    // um tubo solido e a raiz parecia mais grossa.
    const glow = make('glow', {}, layerScale);
    fxBridge.ctx.__glPlayerEquipment = paint => paintEquipmentOverlay(fx.ctx, equipment.ctx, paint);
    fxBridge.ctx.__glBiofilm = packet => biofilmLayer.capture(fxBridge.ctx, packet);
    return { bg, terrain, fx, glow, equipment, captured, terrainBridge, fxBridge };
  }

  function layerMaterial(tex, o) {
    return new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uMap: { value: tex },
        uTexel: { value: new THREE.Vector2(1 / W, 1 / H) },
        uLodVolume: { value: o.lodVolume ?? 3.0 },
        uLodBlur: { value: o.lodBlur ?? 0 },
        uVolume: { value: o.volume ?? 1 },
        uDetail: { value: o.detail ?? .3 },
        uGain: { value: o.gain ?? 6 },
        uLit: { value: o.lit ?? 1 },
        uWrap: { value: o.wrap ?? .2 },
        uSpec: { value: o.spec ?? .2 },
        uDepth: { value: o.depth ?? 0 },
        uAO: { value: o.ao ?? 0 },
        uBrightness: { value: o.brightness ?? 1 },
        uRim: { value: o.rim ?? .6 },
        uGlow: { value: o.glow ?? 0 },
        uSky: { value: o.sky ?? 0 },
        uPremult: { value: 0 },
        uDecode: { value: 0 },
      },
      vertexShader: SCREEN_VERT,
      fragmentShader: LAYER_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
  }

  const meshes = {};
  const growth = [];
  let particles = [];
  const batches = new Map();
  const batchBySrc = new Map();
  // lotes unicos (duas imagens do mesmo arquivo apontam para o mesmo lote)
  const batchList = () => [...new Set(batches.values())];
  const goalOrbitQueue = [];
  const goalOrbitColors = new Map(['#d6afff', '#8ff2c1'].map(hex => [hex, new THREE.Color(hex)]));
  function captureGoalOrbit(particle) {
    // Capture the actual Canvas transform, including goal-system's camera
    // offset. No second orbit/camera model is introduced in the renderer.
    const m = this.getTransform();
    const x = m.a * particle.x + m.c * particle.y + m.e;
    const y = m.b * particle.x + m.d * particle.y + m.f;
    if (x < -80 || y < -80 || x > W + 80 || y > H + 80) return;
    goalOrbitQueue.push({ ...particle, x, y, radius: particle.radius * Math.hypot(m.a, m.b) });
  }
  // Fogos da comemoracao (physics-particles): claroes e faiscas brilhantes
  // chegam aqui como luz HDR na cor do fogo — e o bloom que espalha a cor.
  const fxEmitQueue = [];
  const fxColors = new Map();
  function captureFxEmitter(e) {
    const m = this.getTransform();
    const x = m.a * e.x + m.c * e.y + m.e;
    const y = m.b * e.x + m.d * e.y + m.f;
    if (x < -120 || y < -120 || x > W + 120 || y > H + 120) return;
    let tint = fxColors.get(e.color);
    if (!tint) { tint = new THREE.Color(e.color); fxColors.set(e.color, tint); }
    fxEmitQueue.push({ x, y, radius: e.radius * Math.hypot(m.a, m.b), tint, intensity: e.intensity });
  }
  let growthSeed = null;
  let shaftXs = [];
  let camAnchor = null;
  // a minhoca gigante do fundo (giant-worm.js): rara, enorme, na ultima camada
  // Vertical: presa ao MUNDO (follow 0) — no pulo do Miguelito ela nao se
  // mexe (Marco, 4/dez: acoplada a camera ficava errado). Horizontal: a
  // paralaxe falsa original (.5).
  const WORM_FOLLOW_X = .5;
  const WORM_FOLLOW_Y = 0;
  const worm = createGiantWorm({ shared, follow: 1 });
  worm.mesh.renderOrder = 4;   // atras das raizes distantes (5)
  scene.add(worm.mesh);
  // Quem decide SE e QUANDO ela passa e o evento compartilhado
  // (src/procgen/giant-worm-event.js, `state.giantWorm`): aqui so se desenha
  // o corpo quando o estagio e `passage`. `wormEventSeed` evita reiniciar a
  // mesma passagem; `?minhoca=N` agora e tratado pelo app/evento.
  let wormEventSeed = null;
  const textOverlay = true;

  function rebuildTargets() {
    rt?.scene.dispose(); rt?.occ.dispose(); rt?.vis.dispose(); rt?.vol.dispose(); rt?.volB.dispose();
    rt?.bgNative?.dispose(); rt?.terrainNative?.dispose();
    rt?.far?.dispose(); rt?.farB?.dispose(); rt?.mid?.dispose(); rt?.midB?.dispose();
    const hdr = { type: THREE.HalfFloatType, depthBuffer: false };
    rt = {
      scene: new THREE.WebGLRenderTarget(GW, GH, hdr),
      occ: new THREE.WebGLRenderTarget(GW >> 1, GH >> 1, {
        depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      }),
      vis: new THREE.WebGLRenderTarget(GW >> 1, GH >> 1, { depthBuffer: false }),
      vol: new THREE.WebGLRenderTarget(GW >> 1, GH >> 1, { depthBuffer: false, type: THREE.HalfFloatType }),
      volB: new THREE.WebGLRenderTarget(GW >> 1, GH >> 1, { depthBuffer: false, type: THREE.HalfFloatType }),
      // planos de fundo para a profundidade de campo (meia resolucao)
      far: new THREE.WebGLRenderTarget(GW >> 1, GH >> 1, hdr),
      farB: new THREE.WebGLRenderTarget(GW >> 1, GH >> 1, hdr),
      mid: new THREE.WebGLRenderTarget(GW >> 1, GH >> 1, hdr),
      midB: new THREE.WebGLRenderTarget(GW >> 1, GH >> 1, hdr),
    };
    // camadas desenhadas pela GPU no modo nativo (mipmaps: o relevo da luz vem do alfa borrado)
    const layerRT = (w, h) => new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    if (settings.native) {
      rt.bgNative = layerRT(Math.round(W * .5), Math.round(H * .5));
      rt.terrainNative = layerRT(W, H);
    }
    shared.uVis.value = rt.vis.texture;
    shared.uResolution.value.set(GW, GH);
    bloom?.dispose?.();
    bloom = new THREE.UnrealBloomPass(new THREE.Vector2(GW, GH), .5, .4, 1.0);
  }

  function rebuild() {
    W = mainCanvas.width; H = mainCanvas.height;
    builtScale = renderScale;
    builtLayerScale = layerScale;
    GW = Math.max(2, Math.round(W * renderScale)); GH = Math.max(2, Math.round(H * renderScale));
    renderer.setSize(GW, GH, false);
    camera.aspect = W / H;
    for (const m of Object.values(meshes)) { scene.remove(m); occScene.remove(m); }
    layers = buildLayers();
    meshes.bg = screenMesh(layerMaterial(layers.bg.tex, {
      depth: -420, lit: .45, volume: .25, detail: .5, gain: 3, lodBlur: .3, lodVolume: 2.5, wrap: .8, brightness: .36, rim: .2,
    }));
    meshes.bg.material.uniforms.uTexel.value.set(1 / layers.bg.canvas.width, 1 / layers.bg.canvas.height);
    meshes.terrain = screenMesh(layerMaterial(layers.terrain.tex, {
      depth: 0, lit: 1, volume: 1, detail: .35, gain: 7, lodVolume: 2.6, wrap: .25, spec: .35, ao: .9, rim: .9, sky: 1,
    }));
    meshes.fx = screenMesh(layerMaterial(layers.fx.tex, {
      depth: 0, lit: .6, volume: .35, detail: .2, gain: 3, lodVolume: 2.0, wrap: .7, spec: .3, rim: .5, glow: .7,
    }));
    meshes.equipment = screenMesh(layerMaterial(layers.equipment.tex, {
      depth: 0, lit: .6, volume: .35, detail: .2, gain: 3, lodVolume: 2.0, wrap: .7, spec: .3, rim: .5, glow: .7,
    }));
    // o texel segue o tamanho real do canvas de cada camada (podem estar em escala)
    for (const [mesh, L] of [[meshes.terrain, layers.terrain], [meshes.fx, layers.fx], [meshes.equipment, layers.equipment]]) {
      mesh.material.uniforms.uTexel.value.set(1 / L.canvas.width, 1 / L.canvas.height);
    }
    meshes.equipment.renderOrder = 52;
    scene.add(meshes.equipment);
    meshes.glow = screenMesh(new THREE.ShaderMaterial({
      uniforms: { uMap: { value: layers.glow.tex }, uPremult: { value: 0 }, uDecode: { value: 0 } },
      vertexShader: SCREEN_VERT,
      fragmentShader: `uniform sampler2D uMap; uniform float uPremult; uniform float uDecode; varying vec2 vUv;
        void main() { vec4 c = texture2D(uMap, vUv); if (c.a < .003) discard; if (uPremult > .5) c.rgb /= max(c.a, 1e-3); if (uDecode > .5) c.rgb = pow(c.rgb, vec3(2.2)); gl_FragColor = c; }`,
      transparent: true, depthTest: false, depthWrite: false,
    }));
    meshes.glow.renderOrder = 42;
    scene.add(meshes.glow);
    meshes.vol = screenMesh(new THREE.ShaderMaterial({
      uniforms: { uVol: { value: null }, uStrength: { value: 1 } },
      vertexShader: SCREEN_VERT, fragmentShader: VOL_COMPOSITE_FRAG,
      depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.AdditiveBlending,
    }));
    // planos desfocados (profundidade de campo): o fundo + raizes distantes
    // e as raizes intermediarias sao renderizados a parte e compostos aqui
    for (const key of ['planeFar', 'planeMid']) {
      meshes[key] = screenMesh(new THREE.ShaderMaterial({
        uniforms: { uMap: { value: null } },
        vertexShader: SCREEN_VERT, fragmentShader: PLANE_FRAG,
        transparent: true, depthTest: false, depthWrite: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      }));
      scene.add(meshes[key]);
    }
    meshes.planeFar.renderOrder = 1;
    meshes.planeMid.renderOrder = 13;
    meshes.bg.renderOrder = 0;
    meshes.terrain.renderOrder = 30;
    meshes.fx.renderOrder = 40;
    meshes.vol.renderOrder = 60;
    scene.add(meshes.bg, meshes.terrain, meshes.fx, meshes.vol);
    meshes.occTerrain = screenMesh(new THREE.ShaderMaterial({
      uniforms: { uMap: { value: layers.terrain.tex }, uCutV: { value: 2 } },
      vertexShader: SCREEN_VERT, fragmentShader: OCC_SCREEN_FRAG,
      depthTest: false, depthWrite: false,
    }));
    occScene.add(meshes.occTerrain);
    for (const b of batchList()) occScene.add(b.occMesh);
    rebuildTargets();
  }

  const visPass = new THREE.FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: {
      uOcc: { value: null }, uSlot: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
      uAspect: { value: 16 / 9 }, uTime: { value: 0 }, uCast: { value: 1 }, uSoil: { value: 9 },
      uPenumbra: { value: 1 },
    },
    vertexShader: SCREEN_VERT, fragmentShader: VIS_FRAG,
  }));
  const volPass = new THREE.FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: {
      uOcc: { value: null }, uShaft: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      uCam: shared.uCam,
      uShaftColor: { value: new THREE.Color(0.55, 0.85, 1.0) }, uTime: { value: 0 },
    },
    vertexShader: SCREEN_VERT, fragmentShader: VOL_FRAG,
  }));
  const blurPass = new THREE.FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uSrc: { value: null }, uDir: { value: new THREE.Vector2() } },
    vertexShader: SCREEN_VERT, fragmentShader: BLUR_FRAG,
  }));
  const bokehPass = new THREE.FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uSrc: { value: null }, uRadius: { value: new THREE.Vector2() }, uBright: { value: 1 } },
    vertexShader: SCREEN_VERT, fragmentShader: BOKEH_FRAG,
  }));
  const finalPass = new THREE.FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: {
      uScene: { value: null }, uShake: { value: new THREE.Vector2() }, uTime: { value: 0 },
      uExposure: { value: 1.0 }, uGrade: { value: 1 },
      uMoodShadow: { value: new THREE.Vector3(.92, 1.02, 1.06) },
      uMoodLight: { value: new THREE.Vector3(1.04, 1.0, .95) },
      uMoodVignette: { value: 0 }, uMoodSat: { value: 1 },
      uLiquid: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
      uLiquidReflect: { value: 1 },
      uCalm: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) },
      uViewport: { value: new THREE.Vector2(W, H) },
    },
    vertexShader: SCREEN_VERT, fragmentShader: FINAL_FRAG,
  }));

  // ---- particulas -------------------------------------------------------
  particles = [
    createParticleField({ shared, count: quality === 'low' ? 300 : 900, zMin: -650, depth: 640, size: 4, tint: '#ffe9c2', drift: -3, self: .006, seed: 7 }),
    createParticleField({ shared, count: quality === 'low' ? 60 : 160, zMin: -160, depth: 300, size: 5, tint: '#b9e6f0', drift: 6, self: .02, seed: 13 }),
    createParticleField({ shared, count: quality === 'low' ? 16 : 35, zMin: 60, depth: 240, size: 16, tint: '#c8b089', drift: -2, self: .0, seed: 29 }),
  ];
  particles[0].points.renderOrder = 10;
  particles[1].points.renderOrder = 45;
  particles[2].points.renderOrder = 80;
  for (const p of particles) scene.add(p.points);
  // plancton: atras das raizes intermediarias e na frente delas
  const plankton = createPlankton({ shared, count: quality === 'low' ? 70 : 150, seed: 11 });
  plankton.back.renderOrder = 6;
  plankton.front.renderOrder = 14;
  scene.add(plankton.back, plankton.front);
  const emitters = createEmitters();
  scene.add(emitters.points);

  // Separate fixed budget: these fourteen goal indicators cannot displace
  // biological emitters or disappear when their shared batch is full.
  const goalEmitters = createEmitters(28);
  scene.add(goalEmitters.points);
  const fxEmitters = createEmitters(420);
  scene.add(fxEmitters.points);

  // ---- crescimento organico ---------------------------------------------
  function setupGrowth(level) {
    for (const g of growth) { scene.remove(g.mesh); g.dispose?.(); }
    growth.length = 0;
    const seed = hashString(String(level?.seed ?? level?.phaseTitle ?? 'rizosfera'));
    growthSeed = seed;
    worm.stop();
    wormEventSeed = null;
    const endX = Number(level?.endX) || 5000;
    const ys = (level?.platforms || []).map(p => p.y).filter(Number.isFinite);
    const topY = ys.length ? Math.min(...ys) : 200;
    const bottomY = ys.length ? Math.max(...ys) : 700;
    shaftXs = [];
    // feixes espacados mais que uma tela: no maximo dois visiveis ao mesmo tempo
    for (let x = 300 + (seed % 400); x < endX + 600; x += 1150 + ((seed >> (x % 7)) % 550)) shaftXs.push(x);

    // Mesmos planos, tons e fatores de paralaxe da cena Unity
    // (Rizosfera25DBootstrap.cs): fundo segue 35% da camera, intermediario 18%,
    // tom .2/.34 e dessaturacao .55/.35. Desenhados no plano do jogo, sem a
    // compressao da perspectiva.
    const far = createGrowthLayer({ shared, z: -340, seed: seed ^ 0x51, dim: .28, desat: .55, follow: .35, opacity: 1, maxSegments: 14000, lightGain: .5 });
    // intermediaria (a mais clara): menos raizes, mais curtas e com menos laterais
    const mid = createGrowthLayer({ shared, z: -130, seed: seed ^ 0x77, dim: .4, desat: .35, follow: .18, opacity: 1, maxSegments: 6000, lightGain: .78, maxGeneration: 1, branchSpacing: 2.2 });
    far.mesh.renderOrder = 5; mid.mesh.renderOrder = 12;
    // Sem hifas decorativas: a micorriza que aparece e a do proprio jogo
    // (simulacao). Hifas so de enfeite confundiam com a mecanica.
    growth.push(far, mid);
    for (const g of growth) scene.add(g.mesh);

    const r = far.random;
    for (let x = -200; x < endX + 1400; x += 300 + r() * 300) {
      far.spawn({ x, y: -(topY - 420), angle: -Math.PI / 2 + (r() - .5) * .35, width: 6 + r() * 5, speed: 34, maxLength: 1500 + r() * 500 });
    }
    const r2 = mid.random;
    for (let x = 0; x < endX + 800; x += 700 + r2() * 600) {
      mid.spawn({ x, y: -(topY - 380), angle: -Math.PI / 2 + (r2() - .5) * .4, width: 8 + r2() * 4, speed: 26, maxLength: 850 + r2() * 300 });
    }
    far.prewarm(40); mid.prewarm(26);
    camAnchor = null;
  }

  // ---- luzes ------------------------------------------------------------
  const lights = [];
  function pushLight(x, y, z, r, cr, cg, cb, i, slot = 0, key = 0, spot = false, id = null) {
    i *= tuning.lights;
    lights.push({ x, y, z, r, cr: cr * i, cg: cg * i, cb: cb * i, slot, key, spot, id });
  }
  // Luzes entram e saem devagar (~0,3 s): sem isso, quando a lista das mais
  // proximas mudava (camera andando, bacterias se mexendo) a luz aparecia ou
  // sumia num quadro so — o "pisca".
  const lightFade = new Map();
  let lastLightTime = null;
  const agentIds = new WeakMap();
  let agentIdSeq = 0;
  const agentId = a => { let k = agentIds.get(a); if (!k) { k = 'a' + (++agentIdSeq); agentIds.set(a, k); } return k; };
  let stickyExudate = null;
  function fadeLights(time) {
    const dt = lastLightTime === null ? 1 : Math.min(.25, Math.max(0, time - lastLightTime));
    lastLightTime = time;
    const k = 1 - Math.exp(-dt / .12);
    const seen = new Set();
    for (const L of lights) {
      if (!L.id) continue;
      seen.add(L.id);
      const f = lightFade.get(L.id) || { v: 0 };
      f.v += (1 - f.v) * k;
      f.base = { ...L, weight: L.weight ?? 1 };   // valores cheios deste quadro
      lightFade.set(L.id, f);
      L.cr *= f.v; L.cg *= f.v; L.cb *= f.v;
      L.weight = f.base.weight * f.v;
    }
    for (const [id, f] of lightFade) {
      if (seen.has(id)) continue;
      f.v -= f.v * k;
      if (f.v < .02) { lightFade.delete(id); continue; }
      // saindo: mesma luz do ultimo quadro, apagando, sem canal de sombra
      const B = f.base;
      lights.push({ ...B, slot: 0, cr: B.cr * f.v, cg: B.cg * f.v, cb: B.cb * f.v, weight: B.weight * f.v });
    }
  }


  const NIGHT_AMBIENT = shared.uAmbient.value.clone();
  const DAY_AMBIENT = new THREE.Color(.36, .38, .39);
  const BASE_FOG = shared.uFogColor.value.clone();
  let daylight = 0;
  // clima de cor da fase (phase-moods.js), interpolado quadro a quadro
  const phaseMood = createPhaseMood(Number(state.campaign?.phase) || 0);

  // Luz que nasce da biologia (le os `view` dos sistemas, so leitura):
  // nodulo ativo emite rosa de leghemoglobina; sideroforo e luz fria varrendo
  // o solo; arbusculo brilha tenue dentro da raiz; biofilme tem reflexo umido;
  // Ralstonia e a zona necrotica apagam e esfriam (uNecroZones).
  const NODULE_STAGE = { 'young-nodule': 4, 'mature-nodule': 5 };
  function collectBiologyLights(time, camCX, visW) {
    const bio = getBiology() || {};
    const k = Math.max(0, tuning.bioLight);
    const before = lights.length;
    const near = x => Number.isFinite(x) && Math.abs(x - camCX) < visW * .75;
    const nz = shared.uNecroZones.value;
    let necroCount = 0;
    const pushNecro = (x, y, r, w) => { if (necroCount < nz.length) nz[necroCount++].set(x, -y, r, w); };

    // nodulos (ate 6 mais proximos; chave abaixo das bacterias para nao
    // expulsar as luzes delas do orcamento de 24 — com muitos nodulos a cena
    // ficava MAIS escura ao subir a luz da biologia)
    const sites = bio.nodulation?.sites;
    if (sites) {
      const picked = [...sites.values()]
        .filter(site => site.compatible && near(site.x) && NODULE_STAGE[site.stage] !== undefined)
        .sort((a, b) => Math.abs(a.x - camCX) - Math.abs(b.x - camCX))
        .slice(0, 6);
      for (const site of picked) {
        const stage = NODULE_STAGE[site.stage];
        const y = site.surfaceY + site.depth;
        const activity = Math.min(1.35, Number(site.activity) || 0);
        // leghemoglobina: o nodulo jovem ainda e palido; o maduro fixando
        // e rosa vivo e respira no ritmo da fixacao; sem atividade (senescente,
        // colonia dormente) a luz se apaga
        // Calibrado com o Marco (1,85 no slider antigo): o nucleo emissivo no
        // proprio nodulo e o que se le como "o nodulo brilha"; a luz no solo em
        // volta e mais curta, senao o que aparece e uma mancha deslocada para
        // onde ha terra (abaixo/ao lado), nao o nodulo.
        const grow = stage === 4 ? .5 + .7 * (site.progress || 0) : .4 + 1.9 * activity;
        const pulse = .88 + .12 * Math.sin(time * (1.1 + activity * .6) + (site.phase || 0));
        pushLight(site.x, -y, 34, (150 + 60 * activity) * Math.sqrt(k), 1.0, .5, .64, grow * pulse * k, 0, 9, false, 'n' + site.id);
        if (activity > .15 || stage === 4) emitters.add(site.x, -y, 1.0, .58, .7, (.35 + 1.1 * activity) * pulse * k * Math.min(1.6, tuning.bloom), 26 * Math.sqrt(k));
      }
    }
    // sideroforos (ate 6 mais proximos)
    const sids = bio.siderophores?.siderophores;
    if (Array.isArray(sids) && sids.length) {
      const picked = sids.filter(p => near(p.x) && p.state !== 'spent').slice(0, 6);
      for (const p of picked) {
        const carrying = (p.boundIron || 0) > 0;
        const flick = .85 + .15 * Math.sin(time * 5 + (p.phase || 0));
        if (carrying) pushLight(p.x, -p.y, 18, 120, 1.0, .62, .3, .55 * flick * k, 0, 16, false, p.id);
        else pushLight(p.x, -p.y, 18, 110, .35, .95, .78, .42 * flick * k, 0, 14, false, p.id);
      }
    }
    // arbusculos (ate 6)
    const nets = bio.mycorrhiza?.networks;
    if (Array.isArray(nets)) {
      let n = 0;
      for (const net of nets) {
        for (const a of net.arbuscules || []) {
          if (n >= 6) break;
          if (!near(a.x) || !(a.maturity > .05) || !(a.life > 0)) continue;
          pushLight(a.x, -a.y, 16, 110, .82, .58, 1.0, (.2 + .3 * a.maturity) * Math.min(1, a.life) * k, 0, 12, false, 'arb' + Math.round(a.x) + ':' + Math.round(a.y));
          n++;
        }
      }
    }
    // biofilmes (ate 4): reflexo umido, teal, baixo e largo
    const films = bio.gameplay?.biofilms;
    if (Array.isArray(films)) {
      let n = 0;
      for (const f of films) {
        if (n >= 4) break;
        if (!near(f.x) || !(f.growth > .05)) continue;
        const r = (f.radius || 18) * (f.growth || 0);
        pushLight(f.x, -(f.y - 6), 14, 70 + r * 1.4, .45, 1.0, .85, (.22 + .18 * f.growth) * k, 0, 13, false, 'bf' + Math.round(f.x));
        n++;
      }
    }
    // Ralstonia: cada foco ativo e uma zona de necrose em volta do ponto de
    // entrada, crescendo com a carga vascular; neutralizado, some.
    const foci = bio.ralstonia?.foci;
    if (Array.isArray(foci)) {
      for (const f of foci) {
        if (!f || f.neutralized || !f.root || !near(f.x)) continue;
        const load = Math.max(Number(f.surfaceLoad) || 0, Number(f.vascularLoad) || 0);
        if (load < .05) continue;
        const r = 90 + 170 * load;
        pushNecro(f.visualX ?? f.x, f.root.y, r, Math.min(1, .3 + .55 * load) * (f.contained ? .6 : 1));
      }
    }
    // zona necrotica (liquido do fundo): faixa fria acima da superficie dela
    for (const h of state.level?.hazards || []) {
      if (!near(h.x + h.w / 2)) continue;
      // faixa curta logo acima do liquido: nao pode apagar a plataforma inteira
      pushNecro(h.x + h.w / 2, h.y + 20, Math.max(h.w * .4, 110), .35);
    }
    for (let i = necroCount; i < nz.length; i++) nz[i].set(0, 0, 0, 0);
    stats.bioLights = lights.length - before;
  }

  function collectLights(time, camCX, camCY, visW, visH) {
    lights.length = 0;
    emitters.begin();
    const level = state.level || {};
    const player = state.player;
    // Superficie (abertura da fase 1 e cinematica final): ceu aberto, luz do
    // dia vinda de cima. Transicao suave para nao "acender" de uma vez.
    const introStage = state.introFall?.stage;
    const atSurface = introStage === 'title' || introStage === 'surface' || document.body.classList.contains('phase-finale');
    daylight += ((atSurface ? 1 : 0) - daylight) * .08;
    const mood = phaseMood.update(Number(state.campaign?.phase) || 0);
    shared.uAmbient.value.copy(NIGHT_AMBIENT).lerp(DAY_AMBIENT, daylight).multiplyScalar(tuning.ambient);
    // na superficie (dia) a tinta da fase quase nao entra
    const moodW = (1 - daylight * .85) * tuning.mood;
    shared.uAmbient.value.multiply(new THREE.Color(
      Math.max(.2, 1 + (mood.ambient[0] - 1) * moodW),
      Math.max(.2, 1 + (mood.ambient[1] - 1) * moodW),
      Math.max(.2, 1 + (mood.ambient[2] - 1) * moodW),
    ));
    shared.uFogColor.value.setRGB(
      Math.max(0, BASE_FOG.r + (mood.fog[0] - BASE_FOG.r) * moodW),
      Math.max(0, BASE_FOG.g + (mood.fog[1] - BASE_FOG.g) * moodW),
      Math.max(0, BASE_FOG.b + (mood.fog[2] - BASE_FOG.b) * moodW),
    );
    shared.uFogDensity.value = .0026 * tuning.fog * (1 + (mood.fogScale - 1) * moodW);
    if (daylight > .02) pushLight(camCX - visW * .3, camCY + visH * 1.4, 1400, 9000, 1, .95, .86, .72 * daylight, 0, 200);
    const ys = (level.platforms || []).map(p => p.y).filter(Number.isFinite);
    const topY = ys.length ? Math.min(...ys) : 200;
    // Feixes da superficie: alcance em unidades do mundo, independente do
    // zoom. Cada um mantem o MESMO
    // canal de sombra/volume enquanto existir (indice par/impar): antes o canal
    // ia para "o mais proximo", e quando dois trocavam de posicao o feixe piscava.
    const shafts = visibleShafts(shaftXs, camCX);
    // Fonte fixa acima do solo, inclusive quando o zoom revela mais do teto.
    // Desloca-la para fora do quadro mudava distancia, angulo e intensidade.
    const sourceY = shaftSourceY(topY);
    shafts.forEach(s => {
      const flick = .95 + .05 * Math.sin(time * .7 + s.x);
      // Culling decides which sources to draw; camera zoom never scales their
      // radiance. The same world point keeps the same source and brightness.
      const w = 1 - daylight;
      if (w <= .001) return;
      pushLight(s.x, sourceY, 320, 2300, .55, .82, 1.0, 1.9 * flick * w, (s.idx % 2) + 1, 100, true, 's' + s.idx);
      lights[lights.length - 1].weight = w;
    });
    if (player) {
      const px = player.x + player.w / 2, py = player.y + player.h * .35;
      pushLight(px + player.facing * 30, -(py - 14), 120, 440, 1.0, .82, .58, 1.0, 3, 90, false, 'p');
    }
    const ex = (level.exudates || [])
      .filter(e => !e.taken && Number.isFinite(e.x))
      .map(e => ({ e, d: Math.hypot(e.x - camCX, -e.y - camCY) }))
      .filter(o => o.d < visW)
      .sort((a, b) => a.d - b.d)
      .slice(0, 8);
    // o canal de sombra do exsudato so troca de dono se outro ficar bem mais perto
    const nearestEx = ex[0]?.e || null;
    const stickyEntry = ex.find(o => o.e === stickyExudate);
    if (!stickyEntry || (nearestEx && nearestEx !== stickyExudate && ex[0].d < stickyEntry.d * .7)) stickyExudate = nearestEx;
    ex.forEach(o => {
      // Gota brotando da parede: a luz nasce junto com ela (render/exudate-bud.js).
      const drop = exudateDropletState(o.e, time);
      if (!drop.visible || drop.light <= .02) return;
      const f = (.85 + .15 * Math.sin(time * 3 + o.e.x * .01)) * drop.light;
      pushLight(drop.x, -drop.y, 45 * drop.light, 260 * drop.light, .7, 1.0, .42, 1.0 * f, o.e === stickyExudate ? 4 : 0, 50, false, 'e' + Math.round(o.e.x) + ':' + Math.round(o.e.y));
    });
    // depositos de Fe3+: emitem (laranja), proporcional ao estoque. Antes da
    // fase em que a Pseudomonas estreia o jogo nao os desenha
    // (level.ironDepositsHidden, mesmo sinal que a luz 2D le): sem esta
    // leitura a luz e o nucleo acendiam sozinhos — a "bolinha laranja" dentro
    // do torrao nas fases 1–4.
    const iron = (level.ironDepositsHidden ? [] : (level.ironDeposits || []))
      .filter(d => d.stock > .08 && Number.isFinite(d.x) && Math.abs(d.x - camCX) < visW)
      .slice(0, 4);
    for (const d of iron) {
      const ratio = Math.min(1, d.stock / Math.max(.01, d.maxStock || 1));
      const pulse = .9 + .1 * Math.sin(time * 1.7 + (d.phase || 0));
      pushLight(d.x, -d.y, 30, 220, 1.0, .58, .26, (.9 + .8 * ratio) * pulse, 0, 45, false, 'i' + Math.round(d.x));
      // nucleo emissivo: so o bloom o espalha (desliga junto com o bloom)
      if (settings.bloom) emitters.add(d.x, -d.y, 1.0, .55, .22, (.4 + .5 * ratio) * pulse * Math.min(1.6, tuning.bloom), (d.radius || 14) * 2.4);
    }
    // Colonias: sem luz nem brilho permanente (o halo saiu). A inoculacao e
    // o vigor baixo aparecem como particulas transitorias com fisica
    // (physics-vfx-director.js): celulas e torroes na camada de efeitos,
    // esporos na camada de brilho.
    // The surface EPS owns its wet highlights. The former radial checkpoint
    // dots and dashed HDR ring would draw an unrelated flower over the film.
    for (const c of level.checkpoints || []) {
      if (!Number.isFinite(c.x) || Math.abs(c.x - camCX) > visW) continue;
      pushLight(c.x + 10, -(c.y + 10), 50, 240, .35, .95, .9, c.active ? 1.2 : .45, 0, 30, false, 'c' + Math.round(c.x));
    }
    const goal = level.goal;
    if (goal && Number.isFinite(goal.x)) pushLight(goal.x + (goal.w || 0) / 2, -(goal.y || 0), 80, 500, 1, .85, .4, 1.6, 0, 40);
    const agents = getAgents() || [];
    const near = [];
    for (const a of agents) {
      if (!Number.isFinite(a.x) || !AGENT_COLORS[a.type]) continue;
      const d = Math.hypot(a.x - camCX, -a.y - camCY);
      if (d < visW * .7) near.push({ a, d });
    }
    near.sort((p, q) => p.d - q.d);
    // colonia vira uma luz so: nove bacterias juntas nao podem somar nove luzes
    const picked = [];
    for (const o of near) {
      if (picked.length >= 6) break;
      if (picked.some(q => Math.hypot(q.a.x - o.a.x, q.a.y - o.a.y) < 110)) continue;
      picked.push(o);
    }
    for (const { a } of picked) {
      const [r, g, b] = AGENT_COLORS[a.type];
      pushLight(a.x, -a.y, 40, 170, r, g, b, .3 + .12 * Math.sin(time * 2.4 + (a.phase || 0)), 0, 10, false, agentId(a));
    }
    fadeLights(time);
    // calmaria: contraluz quente vindo de cima do halo (acende as bordas)
    {
      const cz = shared.uCalmZones.value;
      const zones = state.calmZones || [];
      for (let i = 0; i < cz.length; i++) {
        const zone = zones[i];
        if (!zone || !(zone.intensity > 0)) { cz[i].set(0, 0, 0, 0); continue; }
        cz[i].set(zone.x, -zone.y, zone.radius, zone.intensity);
        pushLight(zone.x, -(zone.y - zone.radius * .55), 260, zone.radius * 1.9, 1.0, .64, .46, 1.3 * zone.intensity, 0, 150, false, 'calm' + i);
      }
    }
    collectBiologyLights(time, camCX, visW);
    // pulso solubilizador: a bola de luz ilumina por onde passa (e na mao,
    // enquanto carrega)
    (level.phosphateShots || []).forEach((shot, i) => {
      pushLight(shot.x, -shot.y, 50, 240 + (shot.charge || 0) * 140, .9, .6, 1.0, 1.5, 0, 80, false, 'ps' + i);
    });
    if (player && (player.phosphateCharge || 0) > 0) {
      const hx = player.x + player.w / 2 + (player.facing || 1) * 18;
      const hy = player.y + player.h * .45;
      pushLight(hx, -hy, 40, 120 + player.phosphateCharge * 120, .9, .62, 1.0, .6 + player.phosphateCharge * .9, 0, 85, false, 'pc');
    }
    lights.sort((a, b) => b.key - a.key);
    const n = Math.min(MAX_LIGHTS, lights.length);
    shared.uLightCount.value = n;
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const L = lights[i];
      if (!L || i >= n) continue;
      shared.uLightPos.value[i].set(L.x, L.y, L.z, L.r);
      shared.uLightPos.value[i].w = L.spot ? -L.r : L.r;
      shared.uLightCol.value[i].set(L.cr, L.cg, L.cb, settings.lighting ? L.slot : 0);
    }
    return lights.slice(0, n);
  }

  // ---- quadro -----------------------------------------------------------
  let lastLevel = null;
  let lastTime = performance.now();
  const stats = { ms: 0, sprites: 0, lights: 0, segments: 0, fps: 0, goalSparks: 0, uploadMs: 0, gpuMs: null, gpuTimerAvailable: false, bioLights: 0 };
  let fpsAcc = 0, fpsN = 0;

  function toWorldFactory(zoom, camX, camY) {
    return p => ({ x: camX + p.x / zoom, y: -(camY + p.y / zoom) });
  }

  /**
   * @param {(target:{bg,terrain,fx})=>void} drawLayers o jogo desenha aqui,
   *        usando os contextos entregues (fundo, terreno, efeitos).
   */
  function renderFrame(drawLayers) {
    const t0 = performance.now();
    if (!layers || mainCanvas.width !== W || mainCanvas.height !== H || builtScale !== renderScale || builtLayerScale !== layerScale || builtBitmap !== Boolean(settings.bitmap) || builtLinear !== Boolean(settings.linearLayers) || builtMips !== Boolean(settings.layerMips)) rebuild();
    gpuTimer.begin();
    if (state.level !== lastLevel || (state.level?.seed !== undefined && growthSeed === null)) {
      lastLevel = state.level;
      setupGrowth(state.level);
    }
    const time = Number(state.time) || 0;
    shared.uTime.value = time;

    // 0. o canvas do jogo, por cima, comeca limpo: recebe so o texto do mundo
    // (abaixo) e o que o jogo desenhar depois do mundo (cartao da cinematica)
    realCtx.save();
    realCtx.setTransform(1, 0, 0, 1, 0, 0);
    realCtx.clearRect(0, 0, mainCanvas.width, mainCanvas.height);
    realCtx.restore();

    // 1. o jogo desenha nas tres camadas
    for (const L of settings.native ? [layers.fx, layers.glow, layers.equipment] : [layers.bg, layers.terrain, layers.fx, layers.glow, layers.equipment]) {
      L.ctx.setTransform(1, 0, 0, 1, 0, 0);
      L.ctx.clearRect(0, 0, W, H);
    }
    layers.captured.length = 0;
    biofilmLayer.begin();
    layers.terrainBridge.beginFrame();
    layers.fxBridge.beginFrame();
    goalOrbitQueue.length = 0;
    fxEmitQueue.length = 0;
    layers.glow.ctx.__glSoftFinalRootGlow = true;
    layers.glow.ctx.__glGoalOrbitParticle = captureGoalOrbit;
    layers.glow.ctx.__glFxEmitter = captureFxEmitter;
    layers.bg.ctx.__glDepthParticles = true;
    // com plancton na GPU, a camada 2D de organismos em cache (que girava inteira) sai
    layers.bg.ctx.__glPlankton = settings.plankton && tuning.plankton > 0;
    layers.terrainBridge.ctx.__glOrganicRoots = true;
    layers.terrainBridge.setCapture(settings.sprites);
    layers.fxBridge.setCapture(settings.sprites);
    const native = settings.native;
    if (native) {
      if (!rt.terrainNative) rebuildTargets();
      ensureNative();
      nativeBg.ctx.__glDepthParticles = true;
      nativeBg.ctx.__glPlankton = layers.bg.ctx.__glPlankton;
      nativeTerrain.ctx.__glOrganicRoots = true;
      nativeBg.begin(); nativeTerrain.begin();
      nativeTerrain.setCapture(settings.sprites);
      textures.resetStats();
      drawLayers({ bg: nativeBg.ctx, terrain: nativeTerrain.ctx, fx: layers.fxBridge.ctx, glow: layers.glow.ctx });
      layers.fx.tex.needsUpdate = true;
      layers.glow.tex.needsUpdate = true;
      layers.equipment.tex.needsUpdate = true;
      stats.nativeBg = nativeBg.render(rt.bgNative);
      stats.nativeTerrain = nativeTerrain.render(rt.terrainNative);
      stats.uploads = textures.uploads;
    } else {
      drawLayers({ bg: layers.bg.ctx, terrain: layers.terrainBridge.ctx, fx: layers.fxBridge.ctx, glow: layers.glow.ctx });
      for (const L of [layers.bg, layers.terrain, layers.fx, layers.glow, layers.equipment]) L.tex.needsUpdate = true;
    }
    // Envio das camadas a GPU, isolado e cronometrado (senao acontece dentro do
    // primeiro render que usa cada textura). O tempo aqui e o que o navegador
    // gasta aceitando texImage2D de um canvas: se for grande, e a copia/
    // conversao que esta pesando, nao o shader.
    const premult = Boolean(settings.premult);
    const tUp = performance.now();
    for (const L of settings.native ? [layers.fx, layers.glow, layers.equipment] : [layers.bg, layers.terrain, layers.fx, layers.glow, layers.equipment]) {
      if (L.tex.premultiplyAlpha !== premult) { L.tex.premultiplyAlpha = premult; L.tex.needsUpdate = true; }
      if (L.bitmap) {
        // o canvas fica em branco depois da transferencia (e limpo no proximo quadro de qualquer jeito)
        const bmp = L.canvas.transferToImageBitmap();
        L.tex.image = bmp;
        L.tex.needsUpdate = true;
        renderer.initTexture(L.tex);
        // o bitmap anterior ja subiu no quadro passado: libera a memoria
        L.lastBitmap?.close?.();
        L.lastBitmap = bmp;
      } else {
        renderer.initTexture(L.tex);
      }
    }
    stats.uploadMs = performance.now() - tUp;
    meshes.glow.material.uniforms.uPremult.value = premult ? 1 : 0;
    for (const m of [meshes.bg, meshes.terrain, meshes.fx, meshes.equipment, meshes.glow]) m.material.uniforms.uDecode.value = builtLinear ? 1 : 0;
    meshes.fx.material.uniforms.uPremult.value = premult ? 1 : 0;
    meshes.equipment.material.uniforms.uPremult.value = premult ? 1 : 0;
    const bgTex = native ? rt.bgNative.texture : layers.bg.tex;
    const terrainTex = native ? rt.terrainNative.texture : layers.terrain.tex;
    meshes.bg.material.uniforms.uMap.value = bgTex;
    meshes.bg.material.uniforms.uPremult.value = native || premult ? 1 : 0;
    meshes.terrain.material.uniforms.uMap.value = terrainTex;
    meshes.terrain.material.uniforms.uPremult.value = native || premult ? 1 : 0;
    meshes.occTerrain.material.uniforms.uMap.value = terrainTex;

    // 2. camera: o plano z=0 coincide exatamente com a vista 2D do jogo
    const zoom = Number(state.cameraZoom) || 1;
    const camX = Number(state.cameraX) || 0;
    const camY = Number(state.cameraY) || 0;
    const visW = W / zoom, visH = H / zoom;
    const dist = (visH / 2) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const cx = camX + visW / 2, cy = -(camY + visH / 2);
    camera.position.set(cx, cy, dist);
    shared.uEye.value.set(cx, cy, dist);
    camera.near = Math.max(10, dist * .05); camera.far = dist + 4000;
    camera.lookAt(cx, cy, 0);
    camera.updateProjectionMatrix();
    shared.uCam.value.set(camX, camY, visW, visH);
    shared.uLightingOn.value = settings.lighting ? 1 : 0;
    shared.uShadowsOn.value = settings.shadows ? 1 : 0;

    // 3. sprites capturados -> lotes iluminados
    const toWorld = toWorldFactory(zoom, camX, camY);
    biofilmLayer.update(toWorld);
    for (const b of batchList()) b.begin();
    for (const s of layers.captured) {
      let b = batches.get(s.image);
      if (!b) {
        // duas folhas com o MESMO arquivo (ex.: hurt.png usada por dois
        // estados) compartilham o lote: uma textura, um normal map
        b = batchBySrc.get(s.image.src) || createSpriteBatch(s.image, shared, maxTexture);
        if (!batchBySrc.has(s.image.src)) { batchBySrc.set(s.image.src, b); scene.add(b.mesh); occScene.add(b.occMesh); }
        batches.set(s.image, b);
      }
      b.add(s, toWorld);
    }
    for (const b of batchList()) b.end();

    // 4. crescimento e particulas
    const dtReal = Math.min(.1, (t0 - lastTime) / 1000);
    lastTime = t0;
    let segs = 0;
    if (!camAnchor) camAnchor = { x: cx, y: cy };
    const camDX = cx - camAnchor.x, camDY = cy - camAnchor.y;
    // minhoca gigante: entra por um lado do quadro, na altura da camera, e
    // atravessa devagar; coordenadas na camada (paralaxe `follow`) tais que a
    // posicao exibida seja a desejada
    worm.setPixelSize(visH / GH);
    worm.setCamDelta(camDX * WORM_FOLLOW_X, camDY * WORM_FOLLOW_Y);
    const gw = state.giantWorm;
    if (gw && gw.stage === 'passage' && !worm.active && wormEventSeed !== gw.seed) {
      // Pode entrar no MEIO da passagem (2,5D ligado depois que ela ja
      // apareceu): a corrida comeca `gw.t` segundos no passado, de modo que
      // a cabeca ja esteja onde o evento diz que ela esta.
      const dir = gw.dir || 1;
      const wx = cx - dir * (visW * .75);
      const wy = -cy + (gw.yFrac || 0) * visH;
      worm.start({ x0: wx - camDX * WORM_FOLLOW_X, y0: wy + camDY * WORM_FOLLOW_Y, dir, length: gw.length, width: gw.width, speed: gw.speed, seed: gw.seed || growthSeed, time: time - (Number(gw.t) || 0) });
      wormEventSeed = gw.seed;
    }
    if (gw && gw.stage !== 'passage' && worm.active && wormEventSeed === gw.seed && gw.stage !== 'trail') worm.stop();
    worm.update(dtReal, time);
    stats.worm = worm.active ? 1 : 0;
    for (const g of growth) {
      // 1 px de tela no plano z da camada
      g.setPixelSize(visH / GH);
      g.setCamDelta(camDX, camDY);
      g.mesh.visible = settings.growth;
      // a regiao visivel da camada esta deslocada pelo proprio fator de paralaxe
      const lx = cx - camDX * g.follow;
      if (settings.growth) g.step(dtReal, time, { x0: lx - visW * 1.2, x1: lx + visW * 1.2 });
      segs += g.segments;
    }
    for (const p of particles) { p.points.visible = settings.particles; p.setBeamOnly(settings.particlesBeam); p.update(camera, GH); }
    // na superficie (dia) nao ha plancton no ceu: daylight e o valor do quadro anterior (suave)
    plankton.back.visible = plankton.front.visible = settings.plankton && tuning.plankton > 0 && daylight < .5;
    if (plankton.back.visible) {
      plankton.update(dtReal, { camX, camY, visW, visH, dist });
      plankton.setCamera(camera, GH);
      plankton.setDof(settings.dof ? tuning.dof : 0);
      // minhoca: aqui ninguem some — o plancton DESVIA e FOGE do corpo dela
      // (o desaparecimento e so da camada unica do 2D)
      plankton.setDensity(tuning.plankton);
      plankton.setRepulsors(worm.active ? worm.samples() : []);
      plankton.setFocus(0);
    }

    // 5. luzes
    const active = collectLights(time, cx, cy, visW, visH);
    // A tinted halo + tiny bright core
    // share each original orbit and use the same individual twinkle as dust.
    goalEmitters.begin();
    for (const p of goalOrbitQueue) {
      const wp = toWorld(p);
      const radius = p.radius / zoom;
      const tint = goalOrbitColors.get(p.color);
      const sparkle = p.twinkle;
      const peak = Math.max(0, Math.min(1, (sparkle - .9) / .32));
      const energy = p.alpha * sparkle * tuning.emission;
      goalEmitters.add(wp.x, wp.y, tint.r, tint.g, tint.b, energy * .34, radius * 6);
      goalEmitters.add(wp.x, wp.y, .62 + tint.r * .38, .62 + tint.g * .38, .62 + tint.b * .38,
        energy * (1.2 + peak * 2.5), radius * 1.5);
    }
    goalEmitters.end(GH / visH);
    stats.goalSparks = goalOrbitQueue.length;
    fxEmitters.begin();
    for (const e of fxEmitQueue) {
      const wp = toWorld(e);
      const k = e.intensity * tuning.emission;
      fxEmitters.add(wp.x, wp.y, e.tint.r, e.tint.g, e.tint.b, k, (e.radius / zoom) * 2.4);
    }
    fxEmitters.end(GH / visH);
    for (const core of shared.uBeamCore.value) core.set(0, 0, 0, 0);
    for (const L of active) {
      if (L.spot && (L.slot === 1 || L.slot === 2)) {
        shared.uBeamCore.value[L.slot - 1].set(L.x, L.y, 48, L.weight ?? 1);
      }
    }
    emitters.end(GH / visH);
    // Na superficie o fundo repete partes do primeiro plano (planta, ceu):
    // desfoque e nevoa ali viravam um halo azul em volta das folhas.
    const dofOn = settings.dof && tuning.dof > 0 && daylight < .3;
    meshes.bg.material.uniforms.uLodBlur.value = (dofOn ? 0 : .3) * (1 - daylight);
    meshes.bg.material.uniforms.uDepth.value = -420 * (1 - daylight) - 1;
    meshes.terrain.material.uniforms.uRim.value = tuning.rim * (1 - .85 * daylight);
    meshes.terrain.material.uniforms.uSky.value = tuning.soil * (1 - .7 * daylight);
    // Na superficie o ceu esta na mesma camada que a planta: o relevo tirado da
    // luminancia inclinava as normais do ceu em volta de cada folha e fazia um
    // halo escuro ("sombra"). De dia o relevo vem so da forma, nao da cor.
    meshes.terrain.material.uniforms.uDetail.value = .35 * (1 - daylight);
    // Na superficie o ceu esta na mesma camada que a planta: o relevo tirado da
    // luminancia inclinava as normais do ceu em volta de cada folha e fazia um
    // halo escuro ("sombra"). De dia o relevo vem so da forma, nao da cor.
    meshes.terrain.material.uniforms.uDetail.value = .35 * (1 - daylight);
    const toUv = (x, y) => [ (x - camX) / visW, 1 - ((-y) - camY) / visH ];

    // O teto de solo aparece e some conforme a camera sobe: se ele fizesse
    // sombra, os feixes ligavam e desligavam no pulo. Fica fora da oclusao.
    {
      const ys = (state.level?.platforms || []).map(p => p.y).filter(Number.isFinite);
      const cutWorld = (ys.length ? Math.min(...ys) : -1e9) - 60;
      meshes.occTerrain.material.uniforms.uCutV.value = 1 - (cutWorld - camY) / visH;
    }
    // 6. oclusao (terreno + sprites) em meia resolucao
    renderer.setRenderTarget(rt.occ);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(occScene, camera);

    // 7. visibilidade por slot de sombra
    const slots = visPass.material.uniforms.uSlot.value;
    for (const s of slots) s.set(0, 0, 0, 0);
    for (const L of active) {
      if (!L.slot) continue;
      const [u, v] = toUv(L.x, L.y);
      const reach = (L.r / visH) * .9;
      // a lanterna do jogador nao e bloqueada pelo proprio Miguelito
      slots[L.slot - 1].set(u, v, reach, L.slot === 3 ? 1 : 2);
    }
    visPass.material.uniforms.uOcc.value = rt.occ.texture;
    visPass.material.uniforms.uAspect.value = W / H;
    visPass.material.uniforms.uTime.value = time;
    // na superficie (dia) nao ha sombra projetada dos feixes: ela virava uma
    // copia escura da planta deslocada no ceu ("visao dupla")
    visPass.material.uniforms.uCast.value = settings.shadows && daylight < .3 ? 1 : 0;
    visPass.material.uniforms.uPenumbra.value = tuning.penumbra;
    meshes.fx.material.uniforms.uGlow.value = .9 * tuning.emission;
    visPass.material.uniforms.uSoil.value = 9 * tuning.soil;
    renderer.setRenderTarget(rt.vis);
    visPass.render(renderer);

    // 8. feixes volumetricos
    meshes.vol.visible = settings.volumetric && settings.lighting;
    if (meshes.vol.visible) {
      const shaftU = volPass.material.uniforms.uShaft.value;
      shaftU[0].set(0, 0, 0, 0); shaftU[1].set(0, 0, 0, 0);
      active.filter(L => L.slot === 1 || L.slot === 2).forEach(L => {
        shaftU[L.slot - 1].set(L.x, L.y, .75 * (L.weight ?? 1), 1);
      });
      volPass.material.uniforms.uOcc.value = rt.occ.texture;
      volPass.material.uniforms.uTime.value = time;
      renderer.setRenderTarget(rt.vol);
      volPass.render(renderer);
      // desfoque separavel em dois passes (meia resolucao)
      // Fixed world radius: blur must not spread farther across the soil when
      // zooming out either. The Gaussian weights still sum to one.
      const bw = 2.5 / visW, bh = 2.5 / visH;
      blurPass.material.uniforms.uSrc.value = rt.vol.texture;
      blurPass.material.uniforms.uDir.value.set(bw, 0);
      renderer.setRenderTarget(rt.volB);
      blurPass.render(renderer);
      blurPass.material.uniforms.uSrc.value = rt.volB.texture;
      blurPass.material.uniforms.uDir.value.set(0, bh);
      renderer.setRenderTarget(rt.vol);
      blurPass.render(renderer);
      meshes.vol.material.uniforms.uVol.value = rt.vol.texture;
      meshes.vol.material.uniforms.uStrength.value = tuning.shafts * (1 - daylight);
    }

    // 8b. profundidade de campo: fundo + raizes distantes num plano, raizes
    // intermediarias noutro; cada um desfocado em disco com raio proporcional
    // a distancia ao plano do jogo. Na superficie (dia) fica tudo nitido.
    {
      // a minhoca so existe no plano desfocado (sem DOF — superficie — nao aparece)
      worm.mesh.visible = worm.active && settings.growth && dofOn;
      // com a minhoca na GPU, a silhueta 2D do paralaxe nao se desenha (e vice-versa)
      layers.bg.ctx.__glGiantWorm = settings.growth && dofOn;
      if (nativeBg?.ctx) nativeBg.ctx.__glGiantWorm = layers.bg.ctx.__glGiantWorm;
      const farObjs = [meshes.bg, ...(worm.mesh.visible ? [worm.mesh] : []), ...growth.filter(g => g.z <= -300).map(g => g.mesh)];
      const midObjs = growth.filter(g => g.z > -300).map(g => g.mesh);
      const wasVisible = new Map();
      if (dofOn) {
        for (const o of [...farObjs, ...midObjs]) { wasVisible.set(o, o.visible); }
        const renderPlane = (objs, target, targetB, radiusPx, out) => {
          for (const o of objs) o.layers.set(1);
          camera.layers.set(1);
          renderer.setRenderTarget(target);
          renderer.setClearColor(new THREE.Color(0, 0, 0), 0);
          renderer.clear();
          renderer.render(scene, camera);
          camera.layers.set(0);
          for (const o of objs) o.layers.set(0);
          bokehPass.material.uniforms.uSrc.value = target.texture;
          bokehPass.material.uniforms.uRadius.value.set(radiusPx / (GW >> 1), radiusPx / (GH >> 1));
          bokehPass.material.uniforms.uBright.value = 1.2;
          renderer.setRenderTarget(targetB);
          bokehPass.render(renderer);
          out.material.uniforms.uMap.value = targetB.texture;
        };
        const k = tuning.dof * (1 - daylight / .3) * (GH >> 1) / 360;
        renderPlane(farObjs, rt.far, rt.farB, 7 * k, meshes.planeFar);
        renderPlane(midObjs, rt.mid, rt.midB, 3.2 * k, meshes.planeMid);
        // os originais nao entram na cena principal: ja estao nos planos
        for (const o of [...farObjs, ...midObjs]) o.visible = false;
      }
      meshes.planeFar.visible = meshes.planeMid.visible = dofOn;
      // 9. cena principal em HDR
      renderer.setRenderTarget(rt.scene);
      renderer.setClearColor(new THREE.Color(0.006, 0.02, 0.026), 1);
      renderer.clear();
      renderer.render(scene, camera);
      for (const [o, v] of wasVisible) o.visible = v;
    }
    if (false) {
    renderer.setRenderTarget(rt.scene);
    renderer.setClearColor(new THREE.Color(0.006, 0.02, 0.026), 1);
    renderer.clear();
    renderer.render(scene, camera);
    }

    // 10. bloom + grade final
    if (settings.bloom) {
      bloom.strength = tuning.bloom * (1 - daylight);
      bloom.render(renderer, null, rt.scene, 0, false);
    }
    const shake = Number(state.shake) || 0;
    finalPass.material.uniforms.uShake.value.set(
      shake ? (Math.random() - .5) * shake * 24 / W : 0,
      shake ? (Math.random() - .5) * shake * 16 / H : 0,
    );
    finalPass.material.uniforms.uScene.value = rt.scene.texture;
    finalPass.material.uniforms.uTime.value = time;
    finalPass.material.uniforms.uGrade.value = settings.grade ? 1 : 0;
    finalPass.material.uniforms.uExposure.value = tuning.exposure;
    {
      const m = phaseMood.current;
      const w = (1 - daylight * .85) * tuning.mood;
      const fu = finalPass.material.uniforms;
      fu.uMoodShadow.value.set(1 + (m.shadow[0] - 1) * w, 1 + (m.shadow[1] - 1) * w, 1 + (m.shadow[2] - 1) * w);
      fu.uMoodLight.value.set(1 + (m.light[0] - 1) * w, 1 + (m.light[1] - 1) * w, 1 + (m.light[2] - 1) * w);
      fu.uMoodVignette.value = Math.min(1, m.vignette * w);
      fu.uMoodSat.value = 1 + (m.sat - 1) * w;
    }
    {
      // halos da calmaria em pixels do jogo (mesma conta do toWorld, ao contrario)
      const zoom = Number(state.cameraZoom) || 1;
      const camX = Number(state.cameraX) || 0;
      const camY = Number(state.cameraY) || 0;
      const zones = state.calmZones || [];
      const slots = finalPass.material.uniforms.uCalm.value;
      for (let i = 0; i < slots.length; i++) {
        const zone = zones[i];
        if (!zone || !(zone.intensity > 0)) { slots[i].set(0, 0, 0, 0); continue; }
        slots[i].set((zone.x - camX) * zoom, (zone.y - camY) * zoom, zone.radius * zoom, zone.intensity);
      }
      finalPass.material.uniforms.uViewport.value.set(W, H);
      const liq = finalPass.material.uniforms.uLiquid.value;
      const hazards = (state.level?.hazards || []).filter(h => h.x + h.w > camX && h.x < camX + W / zoom).slice(0, 4);
      for (let i = 0; i < liq.length; i++) {
        const h = hazards[i];
        if (!h) { liq[i].set(0, 0, 0, 0); continue; }
        liq[i].set((h.x - camX) * zoom, (h.x + h.w - camX) * zoom, (h.y - camY) * zoom, 90 * zoom);
      }
      finalPass.material.uniforms.uLiquidReflect.value = tuning.liquidReflect ?? 1;
    }
    for (const b of batchList()) {
      b.mesh.material.uniforms.uLightScale.value = tuning.spriteLight;
      b.mesh.material.uniforms.uVolume.value = tuning.spriteVolume;
      b.mesh.material.uniforms.uShowNormal.value = settings.showNormals ? 1 : 0;
    }
    renderer.setRenderTarget(null);
    finalPass.render(renderer);

    // 11. o canvas do jogo fica transparente por cima: so recebe o que o jogo
    // desenha depois do mundo (cartao da cinematica). Nada volta da GPU.
    setVisible(true);

    gpuTimer.end();
    stats.gpuMs = gpuTimer.ms;
    stats.gpuTimerAvailable = gpuTimer.available;
    stats.ms = performance.now() - t0;
    stats.sprites = layers.captured.length;
    stats.lights = active.length;
    stats.segments = segs;
    stats.biofilms = biofilmLayer.stats.visible;
    fpsAcc += dtReal; fpsN++;
    if (fpsAcc > .5) { stats.fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  }


  return {
    renderFrame,
    settings,
    tuning,
    get plankton() { return plankton; },
    // Aquece folhas de sprite ANTES do primeiro uso: cria o lote (textura
    // enviada a GPU agora) e deixa o normal map ser gerado em seguida. Sem
    // isto, a primeira aparicao de uma folha (celebrate na raiz final, hurt
    // no primeiro dano, run na primeira corrida) custava decodificacao +
    // normal map (~250-500 ms) + upload de duas texturas, no meio do jogo.
    warmSprites(images = []) {
      let created = 0;
      for (const image of images) {
        if (!image || batches.has(image) || !(image.naturalWidth > 0)) continue;
        if (batchBySrc.has(image.src)) { batches.set(image, batchBySrc.get(image.src)); continue; }
        const b = createSpriteBatch(image, shared, maxTexture, nt => { try { renderer.initTexture(nt); } catch (_) { /* contexto perdido */ } });
        batches.set(image, b);
        batchBySrc.set(image.src, b);
        scene.add(b.mesh);
        occScene.add(b.occMesh);
        try { renderer.initTexture(b.mesh.material.uniforms.uMap.value); } catch (_) { /* contexto perdido */ }
        created++;
      }
      return created;
    },
    saveTuning() { try { localStorage.setItem('miguelito:25d:tuning', JSON.stringify(tuning)); } catch (_) {} },
    setVisible,
    gpuName,
    integratedGpu,
    get renderScale() { return renderScale; },
    setRenderScale(v) {
      renderScale = Math.min(1, Math.max(.4, Number(v) || 1));
      try { localStorage.setItem('miguelito:25d:scale', String(renderScale)); } catch (_) {}
    },
    get layerScale() { return layerScale; },
    setLayerScale(v) {
      layerScale = Math.min(1, Math.max(.4, Number(v) || 1));
      try { localStorage.setItem('miguelito:25d:layer-scale', String(layerScale)); } catch (_) {}
    },
    stats,
    renderer,
    // folhas de sprite em uso e a origem do normal map de cada uma
    get spriteSheets() { return batchList().map(b => ({ key: b.info.key, source: b.info.source, batch: b })); },
    toggle(name) { if (name in settings) settings[name] = !settings[name]; return settings[name]; },
  };
}

// ---------------------------------------------------------------- painel de teste

const PANEL_ITEMS = [
  ['native', 'Fundo e terreno direto na GPU (teste)'],
  ['lighting', 'Luz dinâmica'],
  ['shadows', 'Sombras'],
  ['volumetric', 'Feixes volumétricos'],
  ['sprites', 'Sprites com normal map'],
  ['growth', 'Raízes de fundo crescendo'],
  ['particles', 'Partículas em profundidade'],
  ['plankton', 'Plâncton (organismos nadando no fundo)'],
  ['dof', 'Profundidade de campo (fundo desfocado)'],
  ['particlesBeam', 'Brilho só no núcleo do feixe'],
  ['bloom', 'Bloom'],
  ['grade', 'Correção de cor e vinheta'],
];

const PANEL_SLIDERS = [
  ['exposure', 'Exposição', .5, 2.5, .05],
  ['ambient', 'Luz ambiente', 0, 3, .05],
  ['lights', 'Intensidade das luzes', 0, 4, .05],
  ['spriteLight', 'Luz nos sprites', 0, 2, .05],
  ['spriteVolume', 'Volume dos sprites (normal map)', 0, 2, .05],
  ['rim', 'Contorno do terreno', 0, 4, .05],
  ['soil', 'Luz entrando no solo', 0, 3, .05],
  ['bloom', 'Bloom (espalhamento)', 0, 2.5, .05],
  ['emission', 'Brilho próprio (partículas, núcleos)', 0, 2.5, .05],
  ['shafts', 'Feixes', 0, 4, .05],
  ['fog', 'Névoa de profundidade', 0, 3, .05],
  ['penumbra', 'Penumbra das sombras (0 = dura)', 0, 2, .05],
  ['liquidReflect', 'Reflexo no líquido necrótico', 0, 2, .05],
  ['bioLight', 'Luz da biologia (nódulo, sideróforo, arbúsculo, biofilme)', 0, 3, .05],
  ['mood', 'Clima da fase (temperatura, névoa, vinheta)', 0, 3, .05],
  ['dof', 'Profundidade de campo (desfoque do fundo)', 0, 2.5, .05],
  ['plankton', 'Plâncton (densidade)', 0, 2, .05],
];

/**
 * Painel para comparar efeito por efeito e calibrar. G alterna 2,5D / 2D
 * original, V mostra ou esconde. FPS medido pela pagina nos dois modos.
 */
export function mount25DPanel({ renderer25D, isActive, setActive }) {
  const panel = document.createElement('section');
  panel.id = 'panel-25d';
  panel.setAttribute('aria-label', 'Painel do renderizador 2,5D');
  panel.innerHTML = `
    <style>
      #panel-25d{position:fixed;right:12px;bottom:12px;z-index:60;font:600 12px/1.35 Inter,system-ui,sans-serif;
        color:#dff7f4;background:rgba(4,18,22,.86);border:1px solid rgba(108,231,223,.35);border-radius:12px;
        padding:10px 12px;width:268px;max-height:calc(100dvh - 24px);overflow:auto;backdrop-filter:blur(6px);
        box-shadow:0 8px 30px rgba(0,0,0,.45)}
      #panel-25d h2{margin:0 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#6ce7df}
      #panel-25d .collapse{all:unset;cursor:pointer;display:flex;justify-content:space-between;width:100%}
      #panel-25d.closed .body{display:none}
      #panel-25d.closed h2{margin:0}
      #panel-25d label{display:flex;gap:8px;align-items:center;padding:2px 0;cursor:pointer}
      #panel-25d input[type=checkbox]{accent-color:#6ce7df}
      #panel-25d .mode{display:flex;gap:6px;margin:4px 0 8px}
      #panel-25d .mode button{flex:1;border:1px solid rgba(108,231,223,.45);background:transparent;color:#dff7f4;
        border-radius:8px;padding:6px;font:inherit;cursor:pointer}
      #panel-25d .mode button[aria-pressed=true]{background:#6ce7df;color:#062326}
      #panel-25d .phase{justify-content:space-between;margin-bottom:6px}
      #panel-25d select{font:inherit;background:#0b2a2f;color:#dff7f4;border:1px solid rgba(108,231,223,.45);border-radius:6px;padding:2px 4px}
      #panel-25d .sl{display:grid;grid-template-columns:1fr 38px;gap:2px 6px;align-items:center;margin:2px 0}
      #panel-25d .sl span{font-weight:500;color:#bfe3de}
      #panel-25d .sl output{text-align:right;font-variant-numeric:tabular-nums;color:#9fc9c4}
      #panel-25d .sl input{grid-column:1/3;width:100%;accent-color:#6ce7df}
      #panel-25d details{margin-top:6px}
      #panel-25d summary{cursor:pointer;color:#6ce7df}
      #panel-25d .row{display:flex;gap:6px;margin-top:6px}
      #panel-25d .row button{flex:1;border:1px solid rgba(108,231,223,.35);background:transparent;color:#dff7f4;border-radius:6px;padding:4px;font:inherit;cursor:pointer}
      #panel-25d .stats{margin-top:8px;color:#dff7f4;font-variant-numeric:tabular-nums}
      #panel-25d .gpu{color:#9fc9c4;font-weight:500;word-break:break-word}
      #panel-25d .warn{color:#ffd28a;font-weight:500}
      #panel-25d .hint{margin-top:4px;color:#7fa9a4;font-weight:500}
      #panel-25d .sheets{display:grid;grid-template-columns:1fr auto auto;gap:3px 8px;align-items:center;margin-top:6px}
      #panel-25d .sheets .src-pintado{color:#9ff0a6}
      #panel-25d .sheets .src-gerado{color:#c9d8d6}
      #panel-25d .sheets button{border:1px solid rgba(108,231,223,.35);background:transparent;color:#dff7f4;border-radius:6px;padding:2px 6px;font:inherit;font-size:11px;cursor:pointer}
      #panel-25d[hidden]{display:none}
    </style>
    <h2><button type="button" class="collapse" aria-expanded="true">Rizosfera 2,5D <span>▾</span></button></h2>
    <div class="body">
      <div class="mode">
        <button type="button" data-mode="25d">2,5D</button>
        <button type="button" data-mode="2d">2D original</button>
      </div>
      <label class="phase">Fase
        <select data-phase>
          <option value="">—</option>
          <option value="1">1 · Recrutar e estabelecer</option>
          <option value="2">2 · Rhizobium e FBN</option>
          <option value="3">3 · Azospirillum</option>
          <option value="4">4 · Micorriza</option>
          <option value="5">5 · Ferro e biocontrole</option>
          <option value="6">6 · Trichoderma × Rhizoctonia</option>
          <option value="7">7 · Fósforo</option>
          <option value="8">8 · Meloidogyne</option>
          <option value="9">9 · Ralstonia</option>
          <option value="10">10 · Ecossistema integrado</option>
        </select>
      </label>
      <label class="phase">Resolução da GPU
        <select data-scale>
          <option value="1">100%</option>
          <option value="0.85">85%</option>
          <option value="0.75">75%</option>
          <option value="0.6">60%</option>
          <option value="0.5">50%</option>
        </select>
      </label>
      <div class="toggles"></div>
      <details class="diag" open><summary>Diagnóstico das camadas 2D</summary>
        <div class="hint">O jogo pinta 4 camadas de Canvas por quadro e as envia à GPU. Se o fps acompanhar esta escala (e não a "Resolução da GPU"), o custo está aí.</div>
        <label class="phase">Resolução das camadas 2D
          <select data-layer-scale>
            <option value="1">100%</option>
            <option value="0.75">75%</option>
            <option value="0.6">60%</option>
            <option value="0.5">50%</option>
          </select>
        </label>
        <label><input type="checkbox" data-premult> Envio pré-multiplicado (sem conversão por pixel)</label>
        <label><input type="checkbox" data-bitmap> Camadas via ImageBitmap (teste; imagem invertida por ora)</label>
        <label><input type="checkbox" data-linear> Texturas das camadas sem sRGB (padrão; desmarcar mostra o custo antigo)</label>
        <label><input type="checkbox" data-mips> Mipmaps das camadas (desligar achata a luz; só para medir)</label>
      </details>
      <details class="cost"><summary>Teste de custo (2D original)</summary>
        <div class="hint">Desmarque uma parte e veja o FPS do 2D original subir: é quanto ela custa neste aparelho.</div>
        <div class="costs"></div>
      </details>
      <details class="normals"><summary>Normal maps dos sprites</summary>
        <div class="hint">Cada folha usa o <code>_n.png</code> pintado à mão quando está listada em <code>assets/normal-maps.json</code>; senão, o relevo gerado da própria arte. "Baixar gerado" entrega esse relevo como PNG para servir de base à pintura.</div>
        <label><input type="checkbox" data-show-normals> Mostrar normal maps no lugar da arte (depuração)</label>

        <div class="sheets"></div>
      </details>
      <details><summary>Calibrar luz</summary>
        <div class="sliders"></div>
        <div class="row"><button type="button" data-copy>Copiar valores</button><button type="button" data-reset>Padrão</button></div>
      </details>
      <div class="stats"></div>
      <div class="gpu"></div>
      <div class="hint">G alterna 2,5D/2D · V esconde · aparece com ?painel=1</div>
    </div>`;
  for (const type of ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'wheel']) {
    panel.addEventListener(type, e => e.stopPropagation(), { passive: true });
  }

  const collapse = panel.querySelector('.collapse');
  const setClosed = closed => {
    panel.classList.toggle('closed', closed);
    collapse.setAttribute('aria-expanded', String(!closed));
    collapse.querySelector('span').textContent = closed ? '▸' : '▾';
    try { localStorage.setItem('miguelito:25d:panel-closed', closed ? '1' : '0'); } catch (_) {}
  };
  collapse.addEventListener('click', () => { setClosed(!panel.classList.contains('closed')); collapse.blur(); });
  let startClosed = false;
  try { startClosed = localStorage.getItem('miguelito:25d:panel-closed') === '1'; } catch (_) {}
  setClosed(startClosed);

  const toggles = panel.querySelector('.toggles');
  for (const [key, label] of PANEL_ITEMS) {
    const row = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.id = `panel25d-${key}`;
    box.checked = renderer25D.settings[key];
    box.addEventListener('change', () => {
      renderer25D.settings[key] = box.checked;
      if (key === 'native') { try { localStorage.setItem('miguelito:25d:native', box.checked ? '1' : '0'); } catch (_) {} }
      if (key === 'particlesBeam') { try { localStorage.setItem('miguelito:25d:particles-core', box.checked ? '1' : '0'); } catch (_) {} }
      box.blur();
    });
    row.append(box, document.createTextNode(label));
    toggles.append(row);
  }

  const COSTS = [['fundo', 'Fundo (imagem + paralaxe)'], ['terreno', 'Terreno (solo e raízes)'], ['luz', 'Luz 2D do original'], ['efeitos', 'Organismos e efeitos']];
  // partes do terreno (nomes dos trechos em rhizosphere-geometry.js)
  const TERRAIN_PARTS = [
    ['terreno/raizes corpo (cache)', 'Corpo das raízes'], ['terreno/pelos radiculares', 'Pelos radiculares'],
    ['terreno/massas (cache)', 'Massas de solo'], ['terreno/agregados', 'Agregados (blocos ligados às raízes)'],
    ['terreno/teto', 'Teto de solo'], ['terreno/chao', 'Chão da superfície'], ['terreno/plantas', 'Plantas'], ['terreno/ceu', 'Céu'],
  ];
  globalThis.__terrenoPular = globalThis.__terrenoPular || new Set();
  const costs = panel.querySelector('.costs');
  for (const [key, label] of COSTS) {
    const row = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !(window.miguelitoCusto2D?.[key]);
    box.addEventListener('change', () => {
      if (window.miguelitoCusto2D) window.miguelitoCusto2D[key] = !box.checked;
      if (!box.checked && isActive()) { setActive(false); syncMode(); }
      box.blur();
    });
    row.append(box, document.createTextNode(label));
    costs.append(row);
  }
  // como o terreno guarda e copia as imagens prontas (cache)
  globalThis.__terrenoCache = globalThis.__terrenoCache || { scale: 1, smoothing: 'low' };
  const cacheOpts = document.createElement('div');
  cacheOpts.className = 'hint';
  cacheOpts.textContent = 'Imagens prontas do terreno (marcar = como era antes):';
  costs.append(cacheOpts);
  for (const [label, read, write] of [
    ['Cache em 2× (desmarcado: 1×)', () => globalThis.__terrenoCache.scale === 2, on => { globalThis.__terrenoCache.scale = on ? 2 : 1; }],
    ['Suavização alta (desmarcado: normal)', () => globalThis.__terrenoCache.smoothing === 'high', on => { globalThis.__terrenoCache.smoothing = on ? 'high' : 'low'; }],
  ]) {
    const row = document.createElement('label');
    row.style.paddingLeft = '14px';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = read();
    box.addEventListener('change', () => { write(box.checked); box.blur(); });
    row.append(box, document.createTextNode(label));
    costs.append(row);
  }
  const partsTitle = document.createElement('div');
  partsTitle.className = 'hint';
  partsTitle.textContent = 'Partes do terreno:';
  costs.append(partsTitle);
  for (const [key, label] of TERRAIN_PARTS) {
    const row = document.createElement('label');
    row.style.paddingLeft = '14px';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = !globalThis.__terrenoPular.has(key);
    box.addEventListener('change', () => {
      if (box.checked) globalThis.__terrenoPular.delete(key); else globalThis.__terrenoPular.add(key);
      box.blur();
    });
    row.append(box, document.createTextNode(label));
    costs.append(row);
  }

  const defaults = { ...renderer25D.tuning };
  const sliders = panel.querySelector('.sliders');
  const inputs = {};
  for (const [key, label, min, max, step] of PANEL_SLIDERS) {
    const wrap = document.createElement('div');
    wrap.className = 'sl';
    const name = document.createElement('span');
    name.textContent = label;
    const out = document.createElement('output');
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min, max, step, id: `panel25d-t-${key}` });
    input.value = renderer25D.tuning[key];
    out.textContent = Number(input.value).toFixed(2);
    input.addEventListener('input', () => {
      renderer25D.tuning[key] = Number(input.value);
      out.textContent = Number(input.value).toFixed(2);
      renderer25D.saveTuning();
    });
    inputs[key] = { input, out };
    wrap.append(name, out, input);
    sliders.append(wrap);
  }
  panel.querySelector('[data-reset]').addEventListener('click', e => {
    Object.assign(renderer25D.tuning, DEFAULT_TUNING);
    for (const [k, { input, out }] of Object.entries(inputs)) { input.value = DEFAULT_TUNING[k]; out.textContent = Number(DEFAULT_TUNING[k]).toFixed(2); }
    renderer25D.saveTuning();
    e.currentTarget.blur();
  });
  panel.querySelector('[data-copy]').addEventListener('click', async e => {
    const btn = e.currentTarget;
    const text = JSON.stringify(renderer25D.tuning);
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copiado'; }
    catch (_) { btn.textContent = text; }
    setTimeout(() => { btn.textContent = 'Copiar valores'; }, 2500);
    btn.blur();
  });
  void defaults;

  // Pular para uma fase: mesmo formato de campanha que o jogo guarda na sessao
  const phaseSelect = panel.querySelector('[data-phase]');
  try {
    const saved = JSON.parse(sessionStorage.getItem('miguelito:campaign:v2') || 'null');
    if (saved?.phase) phaseSelect.value = String(saved.phase);
  } catch (_) {}
  phaseSelect.addEventListener('change', () => {
    const phase = Number(phaseSelect.value);
    if (!phase) return;
    try {
      sessionStorage.setItem('miguelito:campaign:v2', JSON.stringify({
        seed: 'demo-25d', phase,
        unlocks: { doubleJump: true, dash: true, pulse: true, jetpack: true, phosphateSolubilization: true, mycorrhizaStructures: true, azospirillumRoots: true },
        totalScore: 0, history: [], narrationSeen: [],
      }));
    } catch (_) {}
    location.reload();
  });

  const scaleSelect = panel.querySelector('[data-scale]');
  scaleSelect.value = String(renderer25D.renderScale);
  if (scaleSelect.value === '') scaleSelect.value = '1';
  scaleSelect.addEventListener('change', () => { renderer25D.setRenderScale(Number(scaleSelect.value)); scaleSelect.blur(); });
  const layerScaleSelect = panel.querySelector('[data-layer-scale]');
  layerScaleSelect.value = String(renderer25D.layerScale);
  if (layerScaleSelect.value === '') layerScaleSelect.value = '1';
  layerScaleSelect.addEventListener('change', () => { renderer25D.setLayerScale(Number(layerScaleSelect.value)); layerScaleSelect.blur(); });
  const bitmapBox = panel.querySelector('[data-bitmap]');
  bitmapBox.checked = Boolean(renderer25D.settings.bitmap);
  bitmapBox.disabled = typeof OffscreenCanvas === 'undefined';
  bitmapBox.addEventListener('change', () => {
    renderer25D.settings.bitmap = bitmapBox.checked;
    try { localStorage.setItem('miguelito:25d:bitmap', bitmapBox.checked ? '1' : '0'); } catch (_) {}
    bitmapBox.blur();
  });
  {
    const linearBox = panel.querySelector('[data-linear]');
    linearBox.checked = Boolean(renderer25D.settings.linearLayers);
    linearBox.addEventListener('change', () => {
      renderer25D.settings.linearLayers = linearBox.checked;
      // guarda so a excecao (sRGB antigo); desmarcada a excecao, apaga a chave
      try { if (linearBox.checked) localStorage.removeItem('miguelito:25d:srgb-layers'); else localStorage.setItem('miguelito:25d:srgb-layers', '1'); } catch (_) {}
      linearBox.blur();
    });
    const mipsBox = panel.querySelector('[data-mips]');
    mipsBox.checked = Boolean(renderer25D.settings.layerMips);
    mipsBox.addEventListener('change', () => { renderer25D.settings.layerMips = mipsBox.checked; mipsBox.blur(); });
  }
  // chaves de diagnostico antigas: nao podem vencer o padrao novo
  try { localStorage.removeItem('miguelito:25d:linear-layers'); localStorage.removeItem('miguelito:25d:layer-mips'); } catch (_) {}
  const premultBox = panel.querySelector('[data-premult]');
  premultBox.checked = Boolean(renderer25D.settings.premult);
  premultBox.addEventListener('change', () => {
    renderer25D.settings.premult = premultBox.checked;
    try { localStorage.setItem('miguelito:25d:premult', premultBox.checked ? '1' : '0'); } catch (_) {}
    premultBox.blur();
  });

  const modeButtons = [...panel.querySelectorAll('[data-mode]')];
  const syncMode = () => modeButtons.forEach(b => b.setAttribute('aria-pressed', String((b.dataset.mode === '25d') === isActive())));
  modeButtons.forEach(b => b.addEventListener('click', () => { setActive(b.dataset.mode === '25d'); syncMode(); b.blur(); }));
  syncMode();
  document.body.append(panel);

  window.addEventListener('keydown', e => {
    if (e.repeat || e.target?.closest?.('input,textarea,select')) return;
    if (e.code === 'KeyG') setTimeout(syncMode, 50);   // o jogo trata a tecla G
    if (e.code === 'KeyV') panel.hidden = !panel.hidden;
  });

  // FPS medido pela propria pagina (requestAnimationFrame), igual nos dois
  // modos: assim da para comparar o 2D original com o 2,5D na mesma maquina.
  let frames = 0, since = performance.now(), fps = 0;
  const tick = now => { frames++; if (now - since >= 500) { fps = Math.round(frames * 1000 / (now - since)); frames = 0; since = now; } requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  // normal maps: lista as folhas em uso, a origem de cada uma e o botao de baixar
  {
    const showBox = panel.querySelector('[data-show-normals]');
    showBox.addEventListener('change', () => { renderer25D.settings.showNormals = showBox.checked; });

    const list = panel.querySelector('.sheets');
    let lastSig = '';
    setInterval(() => {
      const sheets = renderer25D.spriteSheets;
      const sig = sheets.map(sh => sh.key + ':' + sh.source).join('|');
      if (sig === lastSig) return;
      lastSig = sig;
      list.textContent = '';
      for (const sh of sheets) {
        const name = document.createElement('span');
        name.textContent = sh.key.replace(/^assets\//, '');
        const src = document.createElement('span');
        src.className = 'src-' + sh.source;
        src.textContent = sh.source;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'baixar gerado';
        btn.addEventListener('click', async () => {
          const blob = await sh.batch.generatedBlob();
          if (!blob) return;
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = sh.key.split('/').pop().replace(/\.png$/i, '_n.png');
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        });
        list.append(name, src, btn);
      }
    }, 1000);
  }
  const stats = panel.querySelector('.stats');
  const gpu = panel.querySelector('.gpu');
  const integrated = /intel|uhd|iris|arc\(tm\) graphics|microsoft basic|swiftshader|llvmpipe/i.test(renderer25D.gpuName);
  gpu.innerHTML = `GPU do navegador: ${renderer25D.gpuName.replace(/^ANGLE \((.*)\)$/, '$1')}` +
    (integrated ? '<div class="warn">O navegador está usando a GPU integrada. No Windows: Configurações › Sistema › Tela › Gráficos › navegador → Alto desempenho.</div>' : '');
  setInterval(() => {
    const s = renderer25D.stats;
    const gpuText = s.gpuTimerAvailable ? (s.gpuMs === null ? 'GPU …' : `GPU ${s.gpuMs.toFixed(1)} ms`) : 'GPU: sem timer';
    stats.textContent = isActive()
      ? `${fps} fps (2,5D${renderer25D.settings.native ? ' nativo' : ''}) · CPU ${s.ms.toFixed(1)} ms (envio ${(s.uploadMs || 0).toFixed(1)}) · ${gpuText} · ${s.lights} luzes (${s.bioLights || 0} da biologia) · ${s.sprites} sprites`
        + ` · camadas ${Math.round(renderer25D.layerScale * 100)}%${renderer25D.settings.bitmap ? ' bitmap' : ' canvas'}${renderer25D.settings.linearLayers ? ' rgba8' : ' srgb'}${renderer25D.settings.layerMips ? '' : ' sem-mips'}`
        + (renderer25D.settings.native && s.nativeTerrain ? ` · GPU: ${s.nativeBg.quads + s.nativeTerrain.quads} imagens, ${s.nativeBg.segmentsUsed + s.nativeTerrain.segmentsUsed} camadas de vetor, ${s.uploads} envios` : '')
      : `${fps} fps (2D original)`;
  }, 500);
  if (new URLSearchParams(location.search).get('painel') === '0') panel.hidden = true;
  return panel;
}
