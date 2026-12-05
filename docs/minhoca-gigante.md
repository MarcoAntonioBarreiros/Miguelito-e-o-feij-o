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
| presságio | 11 s | sub-grave `minhoca_3` toca inteiro, crescendo (nada some ainda) |
| tremor | 4 s | micro-tremor de câmera, grãos caindo da base dos torrões (partículas do nível), Miguelito parado vira para onde ela vem (a câmera acompanha pelo look-ahead), vibração no celular; `grãos_3` uma vez |
| passagem | comprimento ÷ velocidade (~2–3 min) | ela atravessa o fundo (2D: a camada de organismos some em 3 s; 2,5D: o plâncton desvia e foge dela); `minhoca_3` e `grãos_2` em loop, inteiros; a música da fase vira "The Weight of the Pulse" (inteira, em loop) e **fica até a fase acabar** |
| rastro | 30 s | coprólitos pastel no solo do fundo, esmaecendo; o fundo volta |

Áudio no manifesto: `musicGiantWorm`, `giantWormRumble`, `giantWormSoilBurst`
(uma vez, entrega crítica), `giantWormBody`, `giantWormSoilTrickle` (loops,
grupo `giantWorm`, prioridade 9). Nenhum arquivo foi cortado.

## Renderização

- **2,5D** (`experimental/2_5d/gl/giant-worm.js`): o corpo aprovado, agora
  iniciado pelo evento (`state.giantWorm.stage === 'passage'`), com o mesmo
  sentido/velocidade/comprimento. Pode começar no meio da passagem (2,5D
  ligado depois que ela entrou): a corrida nasce `gw.t` s no passado. O
  plâncton **não some**: `plankton.setRepulsors(worm.samples())` — cada
  organismo vê o eixo do corpo projetado no seu plano de profundidade, vira as
  costas e acelera para longe (`FLEE_REACH` 260 px além da meia-largura,
  `FLEE_SPEED` 170 px/s; amebas e diatomáceas a 45 %). Alcance maior, três
  pontos à frente da cabeça e reposicionar quem reentra no volume foram
  testados (0083) e revertidos: a tela inteira fugia, sem relação com ela.
- **2D** (`src/render/giant-worm-silhouette.js`, chamado pelo paralaxe): silhueta
  pastel na camada profunda (fator 0,055), um único polígono (bordas superior e
  inferior ao longo da curva, pontos em espaçamento cosseno para as calotas),
  dorso claro → ventre escuro, contorno fino e anéis discretos, `globalAlpha`
  0,55 (ajustável com `?minhocaAlpha=0.4` na URL para calibrar), sem desfoque
  (a versão de discos macios lia como névoa). Canvas de trabalho com margem
  vertical para o corpo nunca ser cortado em linha reta. Fica na faixa 74–90 %
  da altura porque o terreno costuma cobrir o meio; com a câmera na superfície
  (início da fase 1) ela passa atrás do solo. Quando o 2,5D desenha o corpo na
  GPU (`ctx.__glGiantWorm`), a silhueta não é desenhada. A camada de organismos
  do fundo 2D (bitmap único, não pode fugir) some nos 3 primeiros segundos da
  **passagem** (`backgroundFade`), não no presságio, e volta no rastro.

Teste: `node --test tests/giant-worm-event.test.js`.
