// Plancton da rizosfera: organismos procedurais nadando em profundidade,
// com foco de campo (ideia do flOw: cada um vive num nivel, mergulha e sobe;
// quem esta longe do plano do jogo aparece borrado, maior e mais apagado).
//
// Cinematica na CPU (poucas dezenas de corpos); corpo e borrao no fragmento
// (SDF por tipo, sem textura). z e CONTINUO: o borrao acompanha o z em tempo
// real, entao um organismo que sobe fica nitido e um que mergulha se desfaz —
// e isso que faz a profundidade de campo ser lida como foco, nao como
// resolucao baixa. O foco fica no plano do jogo (uFocusZ = 0); pode deslizar
// para um organismo subindo (uFocusZ < 0) quando o renderer pedir.
//
// Tipos: 0 bastonete com flagelo (corre-e-cambalhota), 1 ciliado,
// 2 nematoide, 3 ameba, 4 diatomacea (afunda devagar, gira).
import * as THREE from '../vendor/three.bundle.min.js';
import { LIGHTING_GLSL } from './shading.js';

const TAU = Math.PI * 2;

const VERT = /* glsl */`
#define LIGHT_IN_VERTEX
${LIGHTING_GLSL}
attribute vec4 aInfo;    // tipo, fase, tamanho (px no mundo), semente
attribute vec2 aDir;     // direcao (rad), velocidade normalizada
uniform float uPixelScale;
uniform float uFocusZ;
uniform float uDofScale;  // quanto o borrao cresce com a distancia ao foco
uniform vec2 uZRange;     // so desenha organismos com z neste intervalo (ordem de pintura)
uniform float uDensity;
varying vec3 vCol;
varying float vType;
varying float vPhase;
varying float vBlur;
varying float vDir;
varying float vSpeed;
varying float vSeed;
varying float vAlpha;
void main() {
  vec3 p = position;
  vType = aInfo.x; vPhase = aInfo.y; vSeed = aInfo.w; vDir = aDir.x; vSpeed = aDir.y;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  // fora do intervalo deste lote: some (tamanho zero)
  float inRange = step(uZRange.x, p.z) * step(p.z, uZRange.y);
  // densidade: semente acima da densidade nao desenha
  inRange *= step(vSeed, uDensity);
  vec2 suv = clamp(gl_Position.xy / gl_Position.w * .5 + .5, 0.0, 1.0);
  vec3 rim;
  vec3 light = accumulateLightAt(p, vec3(0.0, 0.0, 1.0), 1.0, 0.0, suv, rim);
  // corpos quase transparentes: pouca luz propria, bastante da cena, e a
  // nevoa do solo apaga com a distancia
  // sem brilho proprio: so a luz da cena e o ambiente, e a nevoa inteira do
  // solo por cima (e ela que mantem o plancton no lugar de fundo)
  float fog = exp(-uFogDensity * max(0.0, -p.z));
  vec3 base = light * 1.0 + uAmbient * 3.2;
  vCol = mix(uFogColor * .6, base, fog);
  // circulo de confusao: distancia ao plano de foco, saturando
  float dz = abs(p.z - uFocusZ);
  vBlur = clamp(dz / (420.0 / max(.05, uDofScale)), 0.0, 1.0);
  // fora de foco a luz se espalha por uma area maior: cresce um pouco e
  // escurece com o quadrado do borrao (conservacao de energia)
  float size = aInfo.z * (1.0 + vBlur * .35) * uPixelScale / max(1.0, -mv.z);
  gl_PointSize = size * inRange;
  vAlpha = (1.0 - vBlur * vBlur * .75) * mix(.35, 1.0, fog) * inRange;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform float uTime;
varying vec3 vCol;
varying float vType;
varying float vPhase;
varying float vBlur;
varying float vDir;
varying float vSpeed;
varying float vSeed;
varying float vAlpha;

float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
float sdEllipse(vec2 p, vec2 r) {
  // aproximacao suficiente para sprites pequenos
  float k = length(p / r);
  return (k - 1.0) * min(r.x, r.y);
}

// devolve: x = distancia assinada do corpo, y = distancia de apendices (cilios, flagelo), z = cor interna (0..1)
vec3 body(vec2 p, float type, float t, float seed) {
  float d = 1.0, ap = 1.0, inner = 0.0;
  if (type < .5) {
    // bastonete com flagelo que ondula atras
    d = sdSegment(p, vec2(-.3, 0.0), vec2(.3, 0.0)) - .16;
    float fx = clamp((-.32 - p.x) / .6, 0.0, 1.0);
    float fy = .11 * sin(fx * 11.0 - t * 22.0 + seed * 6.0) * fx;
    float fl = abs(p.y - fy) - .025;
    ap = p.x < -.3 && p.x > -.95 ? fl : 1.0;
    inner = smoothstep(.0, -.08, d);
  } else if (type < 1.5) {
    // ciliado: elipse com franja de cilios batendo
    vec2 r = vec2(.52, .3);
    d = sdEllipse(p, r);
    float ang = atan(p.y, p.x);
    float beat = .5 + .5 * sin(ang * 22.0 + t * 9.0 + seed * 4.0);
    float ring = d - .085 * beat;
    ap = d > 0.0 && ring < 0.0 ? (abs(fract(ang * 3.5 + t * .6) - .5) - .18) : 1.0;
    // vacuolos
    float v = min(length(p - vec2(.18, .06)) - .08, length(p - vec2(-.2, -.05)) - .06);
    inner = smoothstep(0.0, -.06, d) * (.55 + .45 * smoothstep(.02, -.02, v));
  } else if (type < 2.5) {
    // nematoide: tubo senoidal, afinando nas pontas
    float x = clamp(p.x, -.9, .9);
    float y = .2 * sin(x * 3.3 - t * 7.0 + seed * 3.0);
    float rr = .09 * (1.0 - x * x * .9);
    d = abs(p.y - y) - rr;
    if (abs(p.x) > .9) d = length(p - vec2(sign(p.x) * .9, .2 * sin(sign(p.x) * .9 * 3.3 - t * 7.0 + seed * 3.0))) - .02;
    inner = smoothstep(0.0, -.05, d);
  } else if (type < 3.5) {
    // ameba: blob que respira, com nucleo
    float ang = atan(p.y, p.x);
    float r = .44 + .07 * sin(ang * 2.0 + t * .9 + seed * 5.0) + .05 * sin(ang * 3.0 - t * 1.3 + seed) + .025 * sin(ang * 5.0 + t * .5);
    d = length(p) - r;
    float nuc = length(p - vec2(.08 * sin(t * .4), .05)) - .12;
    inner = smoothstep(0.0, -.08, d) * .6 + smoothstep(.02, -.03, nuc) * .7;
  } else {
    // diatomacea: lente com estrias
    vec2 r = vec2(.6, .2);
    d = sdEllipse(p, r);
    float stri = abs(fract(p.x * 9.0 + .5) - .5) - .18;
    inner = smoothstep(0.0, -.03, d) * (.5 + .5 * smoothstep(.04, -.04, stri));
  }
  return vec3(d, ap, inner);
}

void main() {
  vec2 q = (gl_PointCoord - .5) * 2.0;
  q.y = -q.y;
  // orienta pelo rumo; corpos alongados "apontam" para onde vao
  float c = cos(vDir), s = sin(vDir);
  vec2 p = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
  // margem para o borrao: o corpo ocupa ~70% do sprite
  p /= .7;
  float t = uTime * (.6 + vSpeed * .8);
  vec3 b = body(p, vType, t, vSeed);
  float soft = mix(.035, .5, vBlur);
  float focus = 1.0 - vBlur;
  // espessura caracteristica do corpo: uma forma fina desfocada nao ganha
  // halo, ela some — a mesma luz espalhada numa area muito maior
  float thick = vType < .5 ? .16 : vType < 1.5 ? .3 : vType < 2.5 ? .09 : vType < 3.5 ? .4 : .2;
  float spread = thick / (thick + soft);
  float bodyA = (1.0 - smoothstep(-soft * .3, soft, b.x)) * spread;
  // a borda clara e o detalhe interno so existem em foco; desfocado, vira
  // uma mancha de contraste baixo
  float rimA = (1.0 - smoothstep(0.0, soft, abs(b.x))) * focus * focus;
  float apA = (1.0 - smoothstep(0.0, soft * 1.2, b.y)) * .7 * focus * (.06 / (.06 + soft)) * 4.0;
  float inner = mix(b.z * .5, b.z, focus);
  float a = max(bodyA * (.3 + .45 * inner), max(rimA * .9, apA));
  a *= vAlpha;
  if (a < .012) discard;
  // tons: ciliado/bastonete azul-esverdeado, nematoide bege, ameba lilas, diatomacea dourada
  vec3 tint = vType < .5 ? vec3(.55, .95, .9) : vType < 1.5 ? vec3(.62, .9, .98) : vType < 2.5 ? vec3(.66, .64, .54) : vType < 3.5 ? vec3(.7, .62, .82) : vec3(.95, .85, .55);
  vec3 col = vCol * tint * (1.0 + rimA * .5);
  gl_FragColor = vec4(col * a, a);
}`;

export function createPlankton({ shared, count = 110, seed = 11 }) {
  let s = seed;
  const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const pos = new Float32Array(count * 3);
  const info = new Float32Array(count * 4);
  const dir = new Float32Array(count * 2);
  const orgs = [];
  for (let i = 0; i < count; i++) {
    const r = rand();
    const type = r < .36 ? 0 : r < .58 ? 1 : r < .76 ? 2 : r < .9 ? 3 : 4;
    const size = [24, 40, 50, 37, 32][type] * (.75 + rand() * .6);
    const restZ = -110 - rand() * 460;
    orgs.push({
      type, size, seed: rand(), phase: rand() * TAU,
      x: rand() * 2600 - 600, y: rand() * 1200 - 300, z: restZ, restZ,
      heading: rand() * TAU, speed: [52, 34, 24, 4, 3][type] * (.7 + rand() * .6),
      run: rand() * 1.5, turn: 0, spin: (rand() - .5) * .6,
      zFrom: restZ, zTo: restZ, zT: 1, zDur: 1, nextDive: 3 + rand() * 14, approach: false,
    });
    info[i * 4] = type; info[i * 4 + 1] = orgs[i].phase; info[i * 4 + 2] = size; info[i * 4 + 3] = orgs[i].seed;
  }
  const geom = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(pos, 3); posAttr.setUsage(THREE.DynamicDrawUsage);
  const dirAttr = new THREE.BufferAttribute(dir, 2); dirAttr.setUsage(THREE.DynamicDrawUsage);
  geom.setAttribute('position', posAttr);
  geom.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  geom.setAttribute('aDir', dirAttr);

  function makeMaterial(zMin, zMax) {
    return new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uPixelScale: { value: 1000 },
        uFocusZ: { value: 0 },
        uDofScale: { value: 1 },
        uZRange: { value: new THREE.Vector2(zMin, zMax) },
        uDensity: { value: 1 },
      },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
  }
  // dois lotes: atras das raizes intermediarias (z < -130) e na frente delas
  const back = new THREE.Points(geom, makeMaterial(-2000, -130));
  const front = new THREE.Points(geom, makeMaterial(-130, 10));
  back.frustumCulled = front.frustumCulled = false;
  const materials = [back.material, front.material];

  let time = 0;
  const ease = u => u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;

  function update(dt, { camX, camY, visW, visH, dist }) {
    time += dt;
    const cx = camX + visW / 2, cy = camY + visH / 2;
    for (let i = 0; i < orgs.length; i++) {
      const o = orgs[i];
      // --- profundidade: niveis, mergulhos e aproximacoes
      o.nextDive -= dt;
      if (o.zT >= 1 && o.nextDive <= 0) {
        const r = rand();
        o.zFrom = o.z;
        if (!o.approach && (o.type === 0 || o.type === 1) && r < .14) {
          // aproximacao: sobe ate quase o plano do jogo, fica nitido, e volta
          o.zTo = -48 - rand() * 30; o.zDur = 3 + rand() * 2; o.approach = true; o.nextDive = 1.4 + rand();
        } else {
          o.zTo = o.approach ? o.restZ : -100 - rand() * 480;
          o.zDur = 3.5 + rand() * 4; o.approach = false; o.nextDive = 6 + rand() * 16;
        }
        o.zT = 0;
      }
      if (o.zT < 1) {
        o.zT = Math.min(1, o.zT + dt / o.zDur);
        o.z = o.zFrom + (o.zTo - o.zFrom) * ease(o.zT);
      }
      // --- locomocao por tipo
      if (o.type === 0) {
        o.run -= dt;
        if (o.run <= 0) { o.heading += (rand() - .5) * 2.4; o.run = .5 + rand() * 1.4; }
        o.x += Math.cos(o.heading) * o.speed * dt; o.y += Math.sin(o.heading) * o.speed * dt;
      } else if (o.type === 1) {
        o.turn += (rand() - .5) * 1.6 * dt; o.turn *= (1 - .8 * dt);
        o.heading += o.turn * dt * 4;
        o.x += Math.cos(o.heading) * o.speed * dt; o.y += Math.sin(o.heading) * o.speed * dt;
      } else if (o.type === 2) {
        o.heading += Math.sin(time * 1.3 + o.phase) * .5 * dt;
        o.x += Math.cos(o.heading) * o.speed * dt; o.y += Math.sin(o.heading) * o.speed * dt;
      } else if (o.type === 3) {
        o.heading += (rand() - .5) * .3 * dt;
        o.x += Math.cos(o.heading) * o.speed * dt; o.y += Math.sin(o.heading) * o.speed * dt;
      } else {
        o.heading += o.spin * dt;
        o.x += Math.sin(time * .4 + o.phase) * 6 * dt; o.y += o.speed * 1.8 * dt;
      }
      // --- volume que segue a camera (maior no fundo, pela perspectiva)
      const k = (dist - o.z) / dist;
      const hw = (visW / 2 + 160) * k, hh = (visH / 2 + 120) * k;
      if (o.x < cx - hw) o.x += hw * 2; else if (o.x > cx + hw) o.x -= hw * 2;
      if (o.y < cy - hh) o.y += hh * 2; else if (o.y > cy + hh) o.y -= hh * 2;
      pos[i * 3] = o.x; pos[i * 3 + 1] = -o.y; pos[i * 3 + 2] = o.z;
      dir[i * 2] = -o.heading; dir[i * 2 + 1] = o.speed / 60;
    }
    posAttr.needsUpdate = true; dirAttr.needsUpdate = true;
  }

  function setCamera(camera, viewportHeight) {
    const ps = viewportHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    for (const m of materials) m.uniforms.uPixelScale.value = ps;
  }
  function setFocus(z) { for (const m of materials) m.uniforms.uFocusZ.value = z; }
  function setDof(scale) { for (const m of materials) m.uniforms.uDofScale.value = scale; }
  function setDensity(d) { for (const m of materials) m.uniforms.uDensity.value = d; }
  // organismo mais proximo do plano do jogo que esta subindo (para o foco deslizar)
  function rising() {
    let best = null;
    for (const o of orgs) if (o.approach && o.zT < 1 && (!best || o.z > best.z)) best = o;
    return best;
  }

  return { back, front, update, setCamera, setFocus, setDof, setDensity, rising, orgs };
}
