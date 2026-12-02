# Separação entre lógica e desenho

Regra: **`src/procgen` simula; `src/render` desenha.** Nenhum módulo de
`src/procgen` toca num `CanvasRenderingContext2D` (exceções: `app.js`, que é o
compositor de quadros, e `camera-view.js`, que aplica a transformação da câmera).

## Como um sistema expõe o que precisa ser desenhado

Cada sistema de `src/procgen` que tem coisa visível publica um objeto `view`,
congelado, só com *getters* para os dados vivos que o desenho usa:

```js
// src/procgen/rhizobium-nodulation.js
const view = Object.freeze({
  get sites() { return sites; },
  get state() { return state; },
  get stageIndex() { return stageIndex; },
});
function render(ctx) {
  return renderRhizobiumNodulation(ctx, view);
}
return { /* ... */ update, render, view };
```

O desenho Canvas 2D correspondente mora em `src/render/systems/<sistema>-canvas.js`
e recebe `(ctx, view)`:

```js
// src/render/systems/rhizobium-nodulation-canvas.js
export function renderRhizobiumNodulation(ctx, view) {
  return createPainter(view).render(ctx);
}
function createPainter(view) {
  const { sites, state, stageIndex } = view;
  function drawRootHair(ctx, site) { /* ... */ }
  function render(ctx) { /* ... */ }
  return { render };
}
```

`createPainter` é chamado por quadro: a desestruturação lê os getters na hora,
então uma variável `let` do sistema que foi trocada (num `reset`, por exemplo)
chega atualizada. O custo são alguns closures por quadro — desprezível.

O `render(ctx)` continua existindo no sistema por compatibilidade com `app.js`
e com os testes; é uma linha que delega. Um segundo renderizador (PixiJS, WebGL)
desenha a partir do mesmo `view`, sem tocar no sistema.

## O que é `view` e o que não é

- São dados vivos, só leitura por convenção: `Map`s, arrays, o `state`, funções
  puras de consulta (`stageIndex`, `distanceToRoot`, `depositsVisible`) e
  constantes do sistema (`CONFIG`, `PROFILES`).
- Duas funções passadas por `view` ainda **mutam** estado durante o desenho:
  `ensure` (rhizoctonia-control) e `ensureMyceliumAnchor` (microbe-ecology).
  Foram mantidas assim para não mudar comportamento na separação; são o próximo
  alvo — o lugar delas é no `update`.

## Ciclos de import são proibidos

`scripts/build.cjs` transforma `import { X } from` em
`const { X } = __require(...)`, lido na hora em que o módulo roda. Num ciclo,
o módulo do meio ainda não publicou nada e `X` vira `undefined` em `dist/`,
embora funcione nos módulos ESM de `src/`. O build agora falha com a lista do
ciclo. Por isso um `*-canvas.js` **nunca importa do sistema que o usa**: o que
precisar vem pelo `view` ou de um módulo de dados compartilhado
(`src/procgen/microbe-shared.js`).

## Módulos de desenho que saíram de `src/procgen`

- `platform-visuals.js` → `src/render/platform-visuals.js`
- `world-label.js` → `src/render/world-label.js`
- `tutorial-microscope.js` → `src/render/tutorial-microscope.js`
- `renderHyphalNetwork`/`drawArbuscule` → `src/render/hyphal-canvas.js`
  (a simulação das hifas continua em `src/procgen/hyphal-growth.js`)

## Verificações

- `npm test` inclui `tests/canvas-state-balance.test.js`, que agora varre
  também `src/render/systems`.
- `npm run build` falha se houver ciclo de import.
