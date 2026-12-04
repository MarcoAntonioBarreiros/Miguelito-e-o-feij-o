# Diretor de salas (fase 10)

A fase 10 é montada por uma receita decidida **antes** da geometria
(`src/procgen/phase-director.js`), em vez de gerar a rota e depois procurar
espaço para os desafios.

- **Salas** (geometria autoral, construída em `generateLevel`):
  - `ascent`: degrau de 240 a 330 px, aberto pela escada de Azospirillum;
  - `drop`: queda forte num passo só (170 a 260 px);
  - `nitrogenGate`: trio da FBN, que só o nódulo completa;
  - `dashTunnel`: túnel baixo com vão (anda → Dash/propulsor → anda);
  - `phosphateTunnel`: túnel bloqueado por cristal, com ou sem vão, e colônia de Bacillus pronta antes;
  - `bridge`: vão da ponte de micorriza.
- **Ligações:** 2 a 3 blocos entre salas, quase planos e com relevo local. O desnível fica dentro das salas, sem rampas lentas.
- **Regras da receita:**
  - sem a mesma sala duas vezes seguidas;
  - cada sala disponível aparece ao menos uma vez;
  - subida e queda se alternam conforme a altura.

  As salas evitam checkpoints, estreias e encontros de travessia.
- **Túneis:** o gerador reserva o par de blocos de terra (`tunnelRoomRole`), e `installLowTunnels` instala o teto e o cristal exatamente ali. A raiz nitrogenada e o desvio opcional não usam esses pares.
- `?v=silhueta` volta ao plano vertical antigo (zonas longas), para comparar.

## Combos (Etapa 2)

Salas encadeadas com 1 bloco entre elas, no máximo 2 por fase:
- torre: duas subidas seguidas;
- nodula-e-sobe: portão N e depois subida;
- cai-no-tunel: queda e depois túnel com Dash;
- dissolve-e-cai: túnel de fosfato e depois queda;
- ponte-e-fosfato: ponte e depois túnel de fosfato.

## Desvio opcional com lugar reservado (Etapa 2)

Em fases com espaço (fora da janela sobram 12 ou mais chunks), o diretor
reserva uma janela de 17 chunks perto do começo ou do fim da fase.
- Dentro dela só entram salas planas ou de queda: portão N, ponte e queda. Túnel e subida ficam de fora, porque o desvio passa por cima da rota.
- O gerador marca a partida (`detourSocket: 'start'`, raiz larga).
- O retorno (`'rejoin'`) é o primeiro bloco comum a 4300 px ou mais do centro da partida que não fique abaixo do bloco anterior.
- O planejador do desvio tenta esse par primeiro.

Medido em 60 sementes: 38 fases tiveram janela, e o desvio saiu em todas menos uma (no total, 39 das 60 fases têm desvio, cerca de 65%, contra cerca de 50% no sistema antigo). As fases curtas ficam sem desvio e com mais salas.

Se o sorteio não trouxe um dos túneis, uma sala plana fora da janela vira o
túnel que faltou.

## Focos de patógeno (Etapa 3)

O diretor marca até 2 raízes já infectadas em blocos de ligação (perto de
35% e 70% da fase), sem mudar a geometria. O bloco anterior recebe o
organismo de controle (`src/procgen/pathogen-focus-rooms.js`):
- **Ralstonia:** infecção vascular já instalada, o mesmo encontro de contenção da fase 9. Antes dela vêm Bacillus, Pseudomonas, 3 exsudatos e ferro.
- **Meloidogyne:** massa de ovos na raiz, que só começa a eclodir quando o jogador chega a 560 px. Antes dela vêm Trichoderma e 2 exsudatos.

As chegadas dinâmicas por pressão do solo continuam; os focos somam a elas.
Nenhum bloqueia a saída da fase 10 (o teste final é pontuação + raiz final).
O radar mostra os dois desde o começo da fase.

## Abastecimento dos portões (Etapa 4)

Decisão de 4/dez/2026: **reserva + dica, sem fallback** (`route-gate-supply.js`).

- **Escada viva nos portões de subida:** a raiz lateral do Azospirillum sai do
  ponto de inoculação e sobe com o estoque de N (curva da prova da fase 3: dois
  nódulos maduros na mesma raiz chegam ao bloco). Retrai se o N cair.
- **Reserva:** cada portão que exige inoculação (subida → Azospirillum, raiz
  subdesenvolvida → Rhizobium, vão → micorriza) ganha uma nuvem do organismo
  2–4 chunks antes do hospedeiro quando o saco embaralhado não deixou nenhuma
  a esse alcance. Fora do saco; nada é movido. Túneis e paredes de fosfato já
  recebem uma colônia autoral de Bacillus antes.
- **Dica:** a até uma tela do portão fechado, sem o organismo seguindo nem na
  raiz, o toast nomeia o que falta e onde está a nuvem mais próxima
  ("Raiz pede nódulo. Rhizobium: 2 telas atrás").
- **Sem socorro de organismo no portão:** quem passou pela nuvem sem recrutar
  volta. O socorro de exsudato (`renewable-exudates`) vale para todos esses
  portões, como já valia para a prova da fase 3.

Medição (`seeds 1–60`): 0 % de portões sem nuvem antes, 0 % com a nuvem a mais
de 6 chunks; ~2,6 nuvens reservadas por fase sobre ~19 do saco.

## Torre (Etapa 4)

Sempre **1 por fase** (decisão de 4/dez/2026): a sala onde o salto duplo
ensinado na fase 3 é cobrado, junto com a sinergia Rhizobium + Azospirillum.

- Degrau de 380–460 px acima do hospedeiro (`tower-room.js`,
  `TOWER_RISE_RANGE`). A escada viva para em `ladderCapacity` (≤ 340 px, o
  alcance máximo), afastada 130 px da parede do bloco; do último degrau um
  **salto duplo** pousa no bloco. A capacidade sai da física (`validateChunk`):
  salto duplo passa nos três timings, salto simples falha, nos dois extremos
  do hospedeiro. Sem capacidade válida ou sem pé-direito, vira subida comum.
- A escada da torre segue a curva global de N (`STOCK_FOR_FULL_REACH` 8 ≈ um
  nódulo com 4 rizóbios na mesma raiz, ou dois com 2) — só com N cheio chega
  ao alcance máximo; dica `azo.tower-ready` quando chega.
- No diretor a torre **não entra no sorteio**: uma subida já sorteada vira
  torre (a de maior pé-direito, preferindo fora de combo), para o resto da
  receita não mudar. Se nenhuma subida tem pé-direito para a torre e para as
  subidas seguintes, a mais baixa vira torre e as subidas posteriores que
  perderiam o pé-direito saem da receita (viram ligação).

Medição (`seeds 1–60`): 60/60 fases com torre construída; rise 380–459;
capacidade 332–340; nenhuma sala pulada pelo gerador; plataformas antes do
chunk da torre idênticas às de antes da regra (24 seeds).

## Fases 11, 12...

Ao concluir a fase 10, um painel oferece "Próxima fase". O botão gera a
fase 10 com semente nova (`campaign.extraPhase`, salvo), mostrada como
Fase 11, 12...
