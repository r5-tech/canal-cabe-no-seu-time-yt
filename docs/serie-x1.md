# Série "Quem é melhor no X1?"

A segunda série do canal: **dois jogadores frente a frente** (dois reforços que o mesmo clube sonda, ou dois nomes que caberiam no seu time) e a pergunta de sempre, agora com escolha: **qual dos dois encaixa melhor?**

Exemplo do episódio 1: *o Vasco sonda Kaio César e Henry Mosquera para 2027. Quem é o melhor para a posição? Qual caberia no seu time?*

## O que muda em relação ao top 10

| | Top 10 (shorts diários) | Quem é melhor no X1? |
|---|---|---|
| Formato | 1080×1920, 60–65 s | 1080×1920, ~2 a 2:30 min (cabe no Shorts, até 3 min) |
| Áudio | voz clonada + trilha, gerados no pipeline | **nenhum**: o vídeo sai mudo, a narração e a trilha entram no CapCut |
| Texto | `narracao` vira voz e legenda | `roteiro` é o texto para você gravar; não aparece no vídeo |
| Tempo das cenas | sai da duração do áudio | sai do tamanho do roteiro (ou de `duracao`, se você fixar) |
| Pipeline | worker, Telegram, YouTube automático | manual: render → CapCut → upload |
| Cor | uma cor por série/semana | fixa: **laranja = jogador A**, **azul = jogador B** (dá para trocar em `cores`) |

O worker e o painel não leem `fichas/x1/`: a série não entra na fila, no top 10 nem no vídeo longo.

## As cenas

Cada cena tem `roteiro` (obrigatório), `duracao` (opcional, em segundos) e `edicao` (opcional: um recado para a edição, que só aparece no roteiro).

| Cena | Para quê | Campos |
|---|---|---|
| `abertura` (1ª, obrigatória) | quem sonda, os dois nomes, o VS e a pergunta | `topo`, `pergunta` |
| `fichaTecnica` | idade, país, contrato, dono, pedida… lado a lado | `linhas[{rotulo, a, b, vence}]` (2 a 6) |
| `radar` | perfil sobreposto, 5 ou 6 atributos de 0 a 100 | `titulo`, `sub`, `eixos[{nome, a, b}]` |
| `duelo` | números em barras espelhadas; quem vence acende | `titulo`, `sub`, `stats[{nome, a, b, decimais, sufixo, menorMelhor}]` (2 a 5) |
| `fortesFracos` (uma para cada, obrigatórias) | pontos fortes ✓ e fracos ✕ | `lado` (`a`/`b`), `fortes[]`, `fracos[]` (1 a 3 cada) |
| `encaixe` (obrigatória) | campinho na formação do time, a vaga de cada um e uma nota de encaixe | `a{vaga, nota, motivo}`, `b{…}` |
| `placar` | categoria por categoria, o placar conta | `categorias[{nome, vencedor}]` (3 a 7; `a`, `b` ou `empate`) |
| `veredito` (última, obrigatória) | a opinião do canal (opcional) e o "quem você leva?" | `topo`, `escolha` (`a`/`b`, opcional), `linha`, `pergunta` |

Pode repetir cenas (dois `duelo`, por exemplo: ataque e defesa) até 12 no total.

**Formações do campinho:** `4-3-3`, `4-2-3-1`, `4-4-2`, `4-1-4-1`, `3-5-2`, `3-4-3`. **Vagas:** `GOL`, `LD`, `ZD`, `ZC`, `ZE`, `LE`, `ALD`, `ALE`, `VOL`, `VD`, `VE`, `MD`, `ME`, `MEI`, `PD`, `PE`, `CA`, `CD`, `CE` (o validador avisa quais existem na formação escolhida). Os dois podem disputar a mesma vaga: o campinho põe as duas bolinhas lado a lado.

**Radar:** a nota de 0 a 100 é do canal, tirada dos números das fontes; o vídeo diz "nota do canal". Os números de `duelo` e `fichaTecnica` precisam estar nas `fontes`.

## Fazer um episódio

1. Copie `fichas/x1/x1-01.json` para `fichas/x1/x1-02.json` (o `id` é `x1-` + o número do episódio) e preencha.
2. Valide: `node tools/validar-fichas.mjs fichas/x1/x1-02.json`
3. Só o roteiro, para gravar antes de renderizar (segundos):
   ```bash
   cd packages/video
   node scripts/render.mjs ../../fichas/x1/x1-02.json --roteiro
   ```
4. O vídeo (≈5 min para 2 min de vídeo) e a capa:
   ```bash
   node scripts/render.mjs ../../fichas/x1/x1-02.json
   node scripts/thumb.mjs ../../fichas/x1/x1-02.json
   ```
   Sai em `data/out/`: `x1-02.mp4` (mudo), `x1-02.roteiro.md`, `x1-02.srt` e `x1-02.thumb.jpg`.
   Para conferir quadros soltos: `--still=90,600`. No Studio (`npm run studio`), a composição `X1` abre o episódio 1.

## No CapCut

1. Importe `x1-NN.mp4` e grave a narração lendo `x1-NN.roteiro.md`: cada bloco tem o tempo em que a cena aparece (ex.: `00:44.6 → 01:01.3`).
2. Opcional: importe `x1-NN.srt` como legenda. Cada entrada é uma cena inteira, então ela serve de **marcador** na linha do tempo; apague depois de gerar as legendas automáticas da sua voz.
3. Legenda: o vídeo deixa livre a faixa de baixo (de ~73% da altura para baixo), acima dos botões do Shorts. É ali que entra a legenda do CapCut.
4. Se a sua fala de uma cena passar do tempo, ponha `"duracao": <segundos>` naquela cena e renderize de novo: as cenas seguintes andam junto e o roteiro sai com os tempos novos.
5. Trilha e efeitos: o `edicao` de cada cena (no roteiro) marca onde vale um impacto, como a pancada no VS da abertura.

## Pedir um episódio ao Claude

> Monte a ficha `fichas/x1/x1-NN.json` do "Quem é melhor no X1?" comparando **<jogador A>** e **<jogador B>** para o **<time>** (vaga: <posição>), seguindo `docs/serie-x1.md` e o modelo `fichas/x1/x1-01.json`. Pesquise matérias e sites de ligas e clubes (sem scraping de Sofascore/Transfermarkt/FotMob), ponha todo número nas `fontes`, escreva o `roteiro` de cada cena (~300 a 380 palavras no total, números por extenso, tom do canal) e rode o validador.
