# A minhoca gigante

Evento raro do fundo, nas duas versões (2D da escola e 2,5D). Decisões de
4/dez/2026: ela tem **função** e tem **pistas**, e nada escrito — a criança
percebe e fica maravilhada.

## Função: bioindicadora de solo vivo

- Aparece quando a pontuação ecológica da fase (`level.ecologicalScore`) fica
  ≥ 0,6 por 10 s seguidos, depois de 25 s de fase. Quem cuida do solo "ganha"
  o evento; quem deixa o patógeno tomar conta não a vê.
- Raridade: 35 % das fases elegíveis (sorteio pela semente da fase), com
  garantia por campanha — quem chegou à fase 7 com solo vivo e nunca viu, vê
  (`localStorage` `mig.giantWorm`).
- Recompensa: **+50 % de moedas na colheita** da fase em que apareceu; o
  relatório de colheita diz o porquê (ali texto é normal).
- `?minhoca=N` força a aparição em N segundos de fase (teste), ignorando a
  condição de solo.

## Pistas, em sequência (`src/procgen/giant-worm-event.js`)

| estágio | duração | o que acontece |
| --- | --- | --- |
| presságio | 11 s | o fundo esvazia (2D: camada de biologia esmaece; 2,5D: plâncton some); sub-grave `minhoca_3` toca inteiro, crescendo |
| tremor | 4 s | micro-tremor de câmera, grãos caindo da base dos torrões (partículas do nível), Miguelito parado vira para onde ela vem (a câmera acompanha pelo look-ahead), vibração no celular; `grãos_3` uma vez |
| passagem | comprimento ÷ velocidade (~2–3 min) | ela atravessa o fundo; `minhoca_3` e `grãos_2` em loop, inteiros; a música da fase vira "The Weight of the Pulse" (inteira, em loop) e **fica até a fase acabar** |
| rastro | 30 s | coprólitos pastel no solo do fundo, esmaecendo; o fundo volta |

Áudio no manifesto: `musicGiantWorm`, `giantWormRumble`, `giantWormSoilBurst`
(uma vez, entrega crítica), `giantWormBody`, `giantWormSoilTrickle` (loops,
grupo `giantWorm`, prioridade 9). Nenhum arquivo foi cortado.

## Renderização

- **2,5D** (`experimental/2_5d/gl/giant-worm.js`): o corpo aprovado, agora
  iniciado pelo evento (`state.giantWorm.stage === 'passage'`), com o mesmo
  sentido/velocidade/comprimento; o plâncton usa `backgroundFade`.
- **2D** (`src/render/giant-worm-silhouette.js`, chamado pelo paralaxe): silhueta
  leitosa na camada profunda (fator 0,055), cor pastel com `globalAlpha` 0,17,
  peristalse só de espessura; disco macio pré-renderizado uma vez e carimbado
  num canvas de trabalho (sem `shadowBlur`/`filter`). Fica no terço inferior da
  tela porque o terreno costuma cobrir o meio; com a câmera na superfície
  (início da fase 1) ela passa atrás do solo. Quando o 2,5D desenha o corpo na
  GPU (`ctx.__glGiantWorm`), a silhueta não é desenhada.

Teste: `node --test tests/giant-worm-event.test.js`.
