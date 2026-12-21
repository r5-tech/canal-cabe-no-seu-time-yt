# Cabe No Seu Time — pipeline de shorts de scout

Um **short por dia** (60–65 s, um jogador com números, fechando com "cabe no seu time?") e, toda sexta, o **vídeo longo** com o top 10 completo: os dez num compilado horizontal de ~10 min, sem pesquisa nem dado extra.

| Seg | Ter | Qua | Qui | Sex | Sáb | Dom |
|---|---|---|---|---|---|---|
| #10 | #9 | #8 | #7 | #6 + **longo** (18:00) | #1 | #2 |

O #5, o #4 e o #3 não saem como short: aparecem só no longo. Shorts às 19:00 (`HORARIO_DIARIO`). Mesmo esqueleto da Novelinha (`r5-tech/daniel-gamer-yt`): voz clonada (Chatterbox, open source), Remotion, worker com aprovação no Telegram e agendamento no YouTube.

```
sempre    você sugere e agenda pautas no cérebro (front no celular, ou /pauta no Telegram); a VPS publica cerebro/agenda.json
sábado    cérebro de scout (tarefa agendada no Claude) lê a agenda, pesquisa e faz commit de fichas/<semana>/*.json
          a VPS faz git pull a cada 10 min
madrugada worker gera voz + vídeo dos 10, um por vez, e manda cada um pro Telegram
domingo   você aprova no Telegram ou no painel (um a um ou "✅ Aprovar os 10 da semana")
          aprovados os 10, o worker monta o vídeo longo e manda a prévia; você aprova
seg→dom   o YouTube publica um short por dia às 19:00 (#10 na segunda … #6 na sexta, #1 no sábado, #2 no domingo)
          #5, #4 e #3 ficam só no longo; com INSTAGRAM=1, cada short sai também como Reel, no mesmo horário
sexta     o YouTube publica o vídeo longo às 18:00, com capítulos e o link de cada short
```

## Estrutura

```
canal-cabe-no-seu-time-yt/
├─ fichas/<semana>/<semana>-NN.json   # uma ficha por short (NN = posição no top 10)
├─ fichas/avulsos/<dia>.json          # short avulso (pauta do dia), fora do top 10 e do longo
├─ fichas/rumores/<dia>.json         # short de rumor de mercado: 13:00 do dia, fura a fila de render (ver fichas/rumores/README.md)
├─ fichas/exemplo/                    # ficha modelo (Rômulo); o worker ignora esta pasta
├─ cerebro/PROMPT.md                  # instruções da tarefa semanal de scout
├─ cerebro/PROMPT-RUMOR.md            # instruções da tarefa diária de rumores (07:40, um por dia)
├─ cerebro/agenda.json                # gerado pela VPS: pauta de cada semana + fila de sugestões + avulsos + rumores
├─ cerebro/programacao-inicial.json   # pautas carregadas no primeiro start do cérebro
├─ packages/video/                    # Remotion: composição ShortScout
│  ├─ src/schema.ts                   # schema zod da ficha (tipos de cena e limites de texto)
│  ├─ src/Cenas.tsx                   # gancho, linhaDoTempo, numero, barras, destaque, pontoFraco, veredito
│  ├─ src/ShortScout.tsx              # cabeçalho TOP 10 · #N, legenda palavra a palavra, cartela final
│  ├─ src/LongoScout.tsx              # vídeo longo 1920×1080: abertura, os 10 com as cenas dos shorts, ranking final
│  ├─ src/{timingLongo,textosLongo}.ts # tempos e capítulos do longo; narração da abertura e do ranking
│  └─ scripts/{preparar,preparar-longo,render}.mjs   # voz → data/prontos ; vídeo → data/out
├─ identidade/                        # avatar, banner, marca d'água, destaques e textos do canal
├─ services/tts/                      # voz: Chatterbox (voz clonada) + Whisper; Kokoro de reserva
├─ services/worker/                   # fila, Telegram, YouTube
├─ services/cerebro/                  # painel web: agenda, pautas, produção, views, resumo no Telegram (HTTPS pelo Caddy, login no Telegram)
└─ tools/
   ├─ validar-fichas.mjs              # valida as 10 fichas da semana (ou um avulso) antes do commit
   └─ gerar_sons.py                   # trilha scout-01 e efeitos (procedurais, sem direitos de terceiros)
```

## Rodando local

```bash
docker compose up -d tts                    # voz em 127.0.0.1:8000
cd packages/video && npm install
node scripts/preparar.mjs ../../fichas/exemplo/2026-w48-01.json
node scripts/render.mjs ../../data/prontos/2026-w48-01.json                    # mp4 em data/out/
node scripts/render.mjs ../../data/prontos/2026-w48-01.json --still=95,600     # só alguns frames
npm run studio                                                                 # preview no navegador
```
Com Chrome instalado: `CHROME_PATH=/usr/bin/google-chrome`. Medido aqui: 64 s de vídeo em ~2 min.

Vídeo longo, depois de preparar as fichas da semana (ele reaproveita a voz delas e só gera a da abertura e do ranking):
```bash
node scripts/preparar-longo.mjs 2026-w49                                       # data/prontos/2026-w49-longo.json
node scripts/render.mjs ../../data/prontos/2026-w49-longo.json                 # mp4 + .capitulos.json em data/out/
node scripts/render.mjs ../../data/prontos/2026-w49-longo.json --still=400,19000
```
No Studio, a composição `LongoScout` abre com o top 10 da Série B (2026-w49), sem áudio.

## A ficha

| Cena | Para quê | Campos principais |
|---|---|---|
| `gancho` (1ª, obrigatória) | número que conta do zero + alerta | `numero`, `rotulo`, `sub`, `alerta` |
| `linhaDoTempo` | 2–4 marcos da carreira | `itens[{ano, linha1, linha2, destaque}]` |
| `numero` | um número grande | `valor`, `decimais`, `prefixo`, `sufixo`, `rotulo`, `sub` |
| `barras` | comparação com a liga | `titulo`, `sub`, `barras[{nome, valor, destaque}]` |
| `destaque` | curiosidade / contexto | `topo`, `grande`, `linha`, `nota`, `alerta` |
| `pontoFraco` (obrigatória) | o lado ruim | `itens[]` |
| `veredito` (última, obrigatória) | preço e a pergunta | `topo`, `preco`, `conversao`, `tag`, `pergunta` |

Toda cena tem `narracao` (números por extenso; 140 a 150 palavras no total, o que dá 60–65 s com a voz do canal). O `preparar.mjs` calcula a duração real depois da voz, e o Telegram avisa com ⚠️ se o short sair da meta (`DURACAO_MIN`/`DURACAO_MAX`). `fontes` é obrigatório: todo número do vídeo precisa de uma. `youtube.titulo/descricao/tags` são opcionais; sem eles o worker monta título, descrição com as fontes e hashtags. `capa.grande/linha` também é opcional: troca o número e o rótulo do gancho na thumbnail.

### Short avulso (pauta do dia)

Num dia sem short do top 10 (a agenda do painel mostra "+ pauta do dia"), dá para propor uma pauta de um dia só. O cérebro faz a ficha na rodada semanal em `fichas/avulsos/<dia>.json`, com `"avulso": true`, `id` = `avulso-<dia>`, `publicarEm` = `<dia>`, `semana` = a semana ISO do dia e sem `posicao`. O resto é igual a uma ficha do top 10. No vídeo e na capa, a contagem dá lugar a "EXTRA" e ao tema, e a cartela final chama para o comentário. O avulso não entra no vídeo longo, na playlist da semana nem no "aprovar a semana". Validação: `node tools/validar-fichas.mjs fichas/avulsos/<dia>.json`.

### Short de rumor

Um avulso em `fichas/rumores/<dia>.json`, com `id` = `rumor-<dia>` e o campo `rumor`: `clubeInteressado`, `estagio` (`especulacao`, `negociacao`, `proposta` ou `oficial`), `fonte` (o veículo), `url` (a matéria, também em `fontes`), `data`, `titularComparado` e `origem` (`erick` ou `busca`). O validador exige uma cena `barras` (o jogador contra o titular do clube interessado), a citação do veículo na narração e, enquanto o estágio não for `oficial`, nenhum texto que dê o negócio como feito ("fechou", "assinou", "é do <clube>"…). O worker renderiza o rumor antes de tudo (mesmo fora da janela), publica no `HORARIO_RUMOR` (13:00) do dia e, se não houver mais horário até `RUMOR_ATE` (21:30), marca como `vencido` em vez de passar para o dia seguinte. Detalhes em `fichas/rumores/README.md`.

A ficha do rumor é feita pela **tarefa diária de rumores** (tarefa agendada no Claude, todo dia às 07:40, rodando `cerebro/PROMPT-RUMOR.md`, com a mesma permissão de push da tarefa semanal). Ela atende o `/rumor` do dia, lido da lista `rumores` do `cerebro/agenda.json`; sem pedido, procura um rumor que passe nos critérios do prompt e, se nada passar, não faz ficha. Para um `/rumor` mandado depois das 07:40, rode a tarefa na hora ("Executar agora").

## Cor de cada série

Cada top 10 tem uma cor própria nos **shorts** e nas capas deles: o campo `cor` da ficha (`verde`, `laranja`, `roxo`, `rosa`, `azul` ou `dourado`), o mesmo nas dez fichas da semana. A cor troca o acento (números, palavra ativa da legenda, barra de progresso, selo, radar) e tinge o fundo e a grade. Vermelho (ponto fraco) e amarelo (alerta) continuam iguais em todas.

A identidade do canal (ciano sobre azul-noite) fica **só no vídeo longo** e na capa dele: as cenas dos shorts que entram no longo aparecem nas cores do canal.

- O validador recusa semana sem `cor`, com cores diferentes nas dez fichas ou com a mesma cor da semana anterior.
- Sem `cor` na ficha (fichas antigas), a cor sai da semana, e semanas seguidas nunca repetem.
- As paletas estão em `packages/video/src/visual.tsx` (`SERIES`). Para criar outra, acrescente lá e em `CORES_SERIE` (`schema.ts`).
- Série B 2026 (2026-w49): `verde`.

## Thumbnails (capas)

Sem capa, o YouTube mostra o primeiro frame, que no short é o gancho ainda contando do zero. Agora cada vídeo tem uma thumb própria, no visual do canal:

- **Short** (1080×1920), na cor da série: `TOP 10 #N`, nome do jogador, o número do gancho com o rótulo e "CABE NO SEU TIME?". O essencial fica no meio, longe de onde o Shorts põe o título.
- **Longo** (1280×720): `TOP 10`, o tema, "QUEM CABE NO SEU TIME?" e a marca com a vaga ("QUEM É O Nº 1?"), sem nada no canto da duração.

O worker gera a thumb logo depois do render (`data/out/<id>.thumb.jpg`), manda as 10 capas da semana num álbum junto do resumo para aprovação (e a do longo junto da prévia) e aplica no YouTube logo depois do upload (`thumbnails.set`). Se a capa falhar, o vídeo continua agendado e o Telegram avisa.

- **O canal precisa estar verificado por telefone** (youtube.com/verify) para aceitar thumbnail personalizada; senão o YouTube responde 403.
- `/thumb 2026-w49-07` gera de novo e reaplica a capa de um short; `/thumb 2026-w49` faz a semana toda, mais o longo. Serve para pôr capa no que subiu antes deste recurso.
- No Instagram, a API só aceita capa por URL pública; o worker escolhe o frame de 2,5 s (`IG_CAPA_MS`), com o gancho já completo.

```bash
node scripts/thumb.mjs ../../fichas/2026-w49/2026-w49-01.json     # a ficha crua serve; sai em data/out/2026-w49-01.thumb.jpg
node scripts/thumb.mjs ../../data/prontos/2026-w49-longo.json      # capa do longo
```
No Studio, as composições `ThumbShort` e `ThumbLongo`.

### Capa hero com o jogador em quadrinho (`/arte`)

Com uma arte aprovada, a capa do short sai no estilo "hero": o jogador em quadrinho com brilho na cor da série, o nome em bloco e o número de scout (composições `ThumbHeroShort` e `ThumbHeroLargo`).

1. No Telegram: `/arte 2026-w51-03` e, em até 15 min, a foto do jogador. Mande como foto ou como arquivo; o arquivo mantém a resolução. Também vale mandar a foto com a legenda `/arte 2026-w51-03`.
2. O worker corta o rosto e a gola (OpenCV), sem escudo e sem patrocinadores. Depois pede a arte ao Nano Banana (`tools/arte/quadrinho_ia.py`) com a camisa lisa na cor da série e manda a capa pronta.
3. **✅ Usar** grava `data/arte/<id>.png` e refaz a capa. Se o vídeo já subiu, troca a capa no YouTube na hora. **🔁 Outra** gera outra versão; **❌ Sem arte** mantém a capa de sempre.

Pelo painel dá no mesmo: **🎨 Arte na capa** no card do short (aba Aprovar) ou na página da ficha abre `/arte/<id>`, com upload da foto, a capa atual ao lado da capa com a arte, os mesmos três botões e **Tirar a arte** para desfazer uma arte aprovada.

O que precisa estar configurado:

- **Chave:** `GEMINI_API_KEY` em `services/worker/.env`, criada no Google AI Studio.
- **Modelo:** o padrão é `gemini-nano-banana-3`; troque com `GEMINI_IMAGE_MODEL`. O comando `python3 tools/arte/quadrinho_ia.py --modelos` lista os ids disponíveis.
- **Custo:** cerca de US$ 0,04 a 0,13 por imagem, conforme o modelo.
- **Referência de estilo (opcional):** `data/arte/estilo.png`, uma ilustração no traço que o canal quer. A IA copia o estilo dela, não a pessoa.
- **Recusa:** se a IA não gerar a imagem (por exemplo, recusa de pessoa real), o Telegram avisa e a capa continua a padrão.
- **Fotos e artes ficam só em `data/`, nunca no git:** o repositório é público, e a foto é de terceiros (clube ou fotógrafo).

À mão, sem o worker:
```bash
python3 tools/arte/quadrinho_ia.py foto.jpg --recortar -o jogador.png --cor "#FF8A3D" [--estilo-ref estilo.png] [--variacoes 2]
node scripts/thumb.mjs ../../fichas/2026-w50/2026-w50-05.json capa.jpg --arte=/caminho/jogador.png [--largo]
```

## Voz

A narração é a voz do canal clonada pelo **Chatterbox Multilingual** (open source, MIT, roda em CPU, custo zero). O serviço `services/tts` recebe o texto da cena e, frase a frase:

1. gera a fala e corta o silêncio que o modelo deixa nas pontas;
2. confere com o **Whisper**: palavra a mais ou faltando (o modelo às vezes "alucina") gera de novo;
3. em pergunta, gera 3 versões e fica a que mais sobe no fim (entonação de pergunta); se nenhuma subir, o Praat levanta o tom do final;
4. devolve o tempo real de cada palavra (o Whisper marca), que sincroniza a legenda.

Siglas (CRB → "cê érre bê"), algarismos e os nomes do dicionário `cerebro/pronuncia.json` são convertidos só no áudio; a legenda mantém a grafia real. O dicionário é editado no painel (página **Pronúncia**, com 🔊 para ouvir, ou **🗣 Ajustar pronúncia** no card do Aprovar, que já devolve o vídeo para a fila refazendo só as cenas com aquele nome) e o serviço de voz relê o arquivo sozinho. Para revisar antes do vídeo: a página da **semana** lista os nomes de todas as fichas (os de grafia estrangeira fora do dicionário em destaque) com 🔊 para ouvir vários de uma vez, e a página da **ficha** mostra a narração com os nomes marcados (verde: o dicionário troca; âmbar: confira) e o áudio de cada cena assim que a voz é gerada. Frases que não passaram na conferência aparecem como `⚠️ voz:` no log do preparo.

### Gravação de referência (uma vez)
A voz sai de uma gravação sua em `data/vozes/narrador.wav` na VPS. **Nunca coloque essa gravação no repositório** (ele é público: qualquer um clonaria a voz).

**Pelo Telegram (mais fácil):** mande `/voz` para o bot e, em até 15 min, grave uma mensagem de voz (ou mande um arquivo de áudio). O worker converte e salva em `data/vozes/narrador.wav`; a anterior fica em `narrador.wav.bak`. O serviço de voz lê a gravação a cada síntese, então não precisa reiniciar. Se o `.env` da raiz estiver com `TTS_MOTOR=kokoro`, tire a linha e rode `docker compose up -d tts`.

**Pelo terminal:** `scp gravacao.m4a root@VPS:/tmp/` e, na VPS, `ffmpeg -i /tmp/gravacao.m4a -ac 1 -ar 24000 /opt/canal-cabe-no-seu-time-yt/data/vozes/narrador.wav`.
- 15 a 30 s falando no ritmo do canal, com variação de tom, ênfase e pelo menos uma pergunta ("…cabe no seu time?").
- Sem música e sem eco; celular a ~20 cm da boca. O serviço limpa ruído e ajusta o volume sozinho.
- WAV (ou converta: `ffmpeg -i gravacao.m4a data/vozes/narrador.wav`). Trocou o arquivo? `docker compose restart tts`: os áudios em cache são refeitos no próximo preparo.

O Chatterbox põe uma marca d'água inaudível (Perth) em todo áudio que gera, que identifica a voz como sintética.

### Gemini TTS (para comparar)

O serviço de voz também fala com o **Gemini TTS** (API do Google). Ele não substitui nada sozinho: serve para comparar.

1. **Crie a sua voz no [Google AI Studio](https://aistudio.google.com)** (replicação de voz). O Google pede uma gravação de referência sua e uma gravação de consentimento, as duas com a sua voz. Copie o ID da voz (`voice_...`).
2. Em `services/worker/.env`: `GEMINI_API_KEY` (a mesma da arte) e `GEMINI_VOZ=voice_...`. Opcionais: `GEMINI_TTS_MODELO` (padrão `gemini-3.8-flash-tts`), `GEMINI_TTS_ESTILO` (a instrução de narração) e `GEMINI_VELOCIDADE`. Sem `GEMINI_VOZ`, ele usa a voz pronta "Orus", só para testar.
3. `docker compose up -d --build tts cerebro`.

No painel, na página da ficha, **🎙 Gerar a narração no Gemini** gera cada cena no Gemini e põe o player ao lado do áudio atual. Os botões **🎙 Gemini** da página Pronúncia e da prévia da voz leem os nomes nele. O dicionário de pronúncia vale para os dois motores. Para usar o Gemini na produção inteira: `TTS_MOTOR=gemini` no `.env` da raiz e `docker compose up -d tts`. Como a voz muda, todos os áudios são refeitos. O Gemini cobra por áudio gerado, e o Google marca os áudios com uma marca d'água inaudível (SynthID).

### Custo de máquina
| | Chatterbox (padrão) | Kokoro (reserva) |
|---|---|---|
| RAM do serviço | ~5 GB (limite padrão 6 GB) | ~1 GB |
| Tempo por short (2 CPUs) | ~10 min | ~20 s |
| 1º start | baixa ~3 GB de modelos para `data/modelos/` | nada |

Variáveis no `.env` da raiz: `TTS_CPUS` (padrão 2), `TTS_MEMORIA` (padrão `6G`), `WHISPER_MODELO` (`small`; `medium` confere melhor e pesa mais), `TTS_MOTOR=kokoro` para voltar à voz antiga sem gravação. Na VPS com menos de 8 GB de RAM, use o Kokoro ou aumente a swap.

## VPS

```bash
git clone https://github.com/r5-tech/canal-cabe-no-seu-time-yt.git /opt/canal-cabe-no-seu-time-yt
bash /opt/canal-cabe-no-seu-time-yt/deploy/setup-vps.sh      # Docker, swap, .env em DRY_RUN, cron de git pull, sobe tudo
```
Telegram e YouTube se configuram igual à Novelinha (veja o README de lá). Diferenças:
- O `youtube-auth.mjs` pede o escopo `youtube` (não só `youtube.upload`), porque cria a playlist da semana.
- Vídeos sobem como **não** "made for kids", categoria Esportes.
- **Mesma VPS da Novelinha?** Use uma janela de render diferente para não disputar CPU, por exemplo `JANELA_RENDER=08-14` aqui.

| Variável (`services/worker/.env`) | Padrão | O que faz |
|---|---|---|
| `PUBLICACAO` | `diaria` | `diaria`: um short por dia (tabela do topo). `segunda`: o modo antigo, os 10 na segunda |
| `HORARIO_DIARIO` | `19:00` | Horário do short do dia (e de fichas com `publicarEm`) |
| `HORARIOS_PUBLICACAO` | `08:00,09:30,…,21:30` | Só no modo `segunda`: os 10 horários, o #10 no primeiro, o #1 no último |
| `JANELA_RENDER` | `01-07` | Horas em que o worker pode renderizar (`sempre` desliga) |
| `MAX_EM_REVISAO` | `12` | Pausa o render se houver esse tanto esperando aprovação |
| `PLAYLIST_SEMANAL` | `1` | Cria a playlist pública da semana e põe os 10 nela |
| `INSTAGRAM` | `0` | `1` publica cada short também como Reel (veja abaixo) |
| `LONGO` | `1` | `1` monta o vídeo longo quando os 10 shorts da semana estão aprovados |
| `LONGO_DIA` / `LONGO_HORARIO` | `5` / `18:00` | Dia (1 = segunda … 5 = sexta) e horário do longo |
| `FERIADOS` | `12-25,01-01` | Datas (MM-DD) em que o longo não sai: vai para a véspera |
| `DRY_RUN` | `0` | `1` simula Telegram, YouTube e Instagram |

Se a aprovação atrasar e o dia do short já tiver passado, ele cai no próximo dia livre (nunca antes do dia previsto). Uma ficha com `"publicarEm": "2026-12-02"` sai nesse dia, no `HORARIO_DIARIO`: serve para semanas fora do padrão, como a transição da Série C (2026-w50), que sai de 02 a 11/12.

### Vídeo longo

Quando os 10 shorts de uma semana estão aprovados, o worker monta o vídeo longo, sempre dentro da `JANELA_RENDER` e só depois de não haver short na fila:

1. `preparar-longo.mjs` junta as 10 fichas prontas (com a voz dos shorts) e gera só a voz da abertura e do ranking final.
2. O render sai em 1920×1080: abertura com os números de impacto e "quem é o nº 1?", cada jogador com cartela `#N`, a ficha na coluna da esquerda, as cenas do short no painel da direita e o contador "faltam N até o nº 1" no topo, e o ranking final revelado junto com a narração. Medido aqui: ~9 frames/s, ou seja, ~35 min para 10 min de vídeo.
3. O Telegram recebe uma prévia em 640×360 (cabe no limite de 50 MB) com a duração, o título e os capítulos, e os botões ✅ / 🔁.
4. Aprovado, o vídeo sobe privado com `publishAt` na sexta às 18:00 (na véspera, se for feriado; se a aprovação atrasar, no próximo dia útil às 18:00). A descrição leva os capítulos, o link de cada short da semana e as fontes de todas as fichas.

Se uma ficha da semana mudar antes da aprovação do longo, ele volta para a fila sozinho. Ligar o recurso não gera longo de semanas cuja sexta já passou. Um Reel com horário nas próximas 2 h segura o render do longo, para o Instagram não atrasar.

Comandos: `/longo` (ou `/longo 2026-w49`), `/aprovar_longo 2026-w49`, `/longo_retentar 2026-w49`. `/render` também libera o longo fora da janela.

### Instagram (Reels)

A API do Instagram não agenda: o worker publica cada Reel quando chega o horário do short (o mesmo do YouTube) e avisa no Telegram com 📸.

1. Deixe a conta do canal como **Profissional** (Comercial ou Criador de conteúdo) nas configurações do Instagram.
2. Em developers.facebook.com, crie um app do tipo **Empresa** e adicione o produto **Instagram → API setup with Instagram login**. Permissões: `instagram_business_basic` e `instagram_business_content_publish`.
3. Em *Funções do app → Testadores do Instagram*, adicione a conta do canal e aceite o convite no app do Instagram (Configurações → Apps e sites). Publicando só na sua conta, o app pode ficar em modo de desenvolvimento.
4. No painel do produto, em *Generate access tokens*, conecte a conta e copie o token (já é o de 60 dias).
5. Descubra o ID: `curl "https://graph.instagram.com/v25.0/me?fields=user_id,username&access_token=SEU_TOKEN"`.
6. No `services/worker/.env`: `INSTAGRAM=1`, `IG_USER_ID=<user_id>`, `IG_TOKEN=<token>`, e reinicie (`docker compose up -d worker`).

O worker renova o token sozinho toda semana. Se a renovação falhar, ele avisa no Telegram, e aí é só gerar outro token (passo 4).
Se o upload direto der erro no login do Instagram, a alternativa documentada pela Meta é o login do Facebook: conta do Instagram ligada a uma Página, token de Página e `IG_HOST=graph.facebook.com`.
Limite da Meta: 100 posts via API por 24 h (o top 10 usa 10).

Comandos no bot: `/hoje` (resumo do dia), `/views`, `/painel`, `/pauta sua ideia` (manda para a fila do cérebro), `/rumor link [observação]` (rumor de hoje às 13:00; depois das 11:00, de amanhã), `/agenda`, `/voz` (troca a voz do canal), `/status`, `/fila`, `/render`, `/pausar`, `/retomar`, `/aprovar_semana 2026-w49`, `/retentar 2026-w49-07`, `/ig_retentar 2026-w49-07`, `/erro 2026-w49-07`, `/thumb 2026-w49-07` (ou a semana), `/longo`, `/aprovar_longo 2026-w49`, `/longo_retentar 2026-w49`.

## Painel e cérebro (pautas)

O `services/cerebro` é o **painel de gestão** do canal: uma aplicação web aberta na internet (HTTPS e login com código no Telegram), que funciona no computador e no celular, com sete abas: **Aprovar** (assistir cada short e a prévia do longo e aprovar ou mandar refazer, como no Telegram), **Hoje** (o que sai, o que espera aprovação, erros, semanas sem pauta), **Agenda** (calendário do mês com cada short e o longo; dá para mover qualquer um de dia, e o que já está agendado é reagendado no YouTube), **Pautas**, **Produção** (as fichas de cada semana, o roteiro e o estado de cada short, sem abrir JSON), **Views** (YouTube) e **Telegram**. Ele também manda o resumo do dia no Telegram e responde, via worker, a `/hoje`, `/views` e `/painel`. Visão, configuração e próximos passos em [`docs/plataforma.md`](docs/plataforma.md).

As pautas ficam num SQLite (`data/cerebro.db`): as próximas 10 semanas (com a pauta de cada uma ou o tema da rotação), o formulário para sugerir, a fila de sugestões e o histórico. Uma pauta anda sozinha: **sugerida → agendada → em produção** (quando as fichas da semana chegam no repositório) **→ publicada** (quando o worker publica os shorts da semana).

A tarefa semanal do Claude roda na nuvem e só enxerga o repositório, então o cérebro exporta `cerebro/agenda.json` a cada mudança, e o `deploy/sincronizar-repo.sh` (cron de 10 em 10 min) faz commit e push dele. O pull continua pelo https público; o push vai por SSH com uma deploy key.

No primeiro start com o banco vazio, o cérebro carrega `cerebro/programacao-inicial.json` (a programação até fevereiro de 2027).

### Configurar na VPS (uma vez)
1. **Deploy key:** rode de novo `bash deploy/setup-vps.sh` (é idempotente). Ele troca o cron de `git pull` pelo `sincronizar-repo.sh` e gera `/root/.ssh/cabe_deploy`. Cadastre a chave pública que ele imprime em GitHub → *Settings → Deploy keys → Add deploy key*, marcando **Allow write access**.
2. **Painel na internet:** com as portas 80 e 443 livres (o Deslogar, que dividia a VPS, está pausado), o `setup-vps.sh` põe `PAINEL_DOMINIO=$(hostname -f)` (o nome da VPS na Hostinger) no `.env` da raiz e sobe o Caddy, que tira o certificado HTTPS sozinho. O painel fica em `https://<nome da VPS>`. Detalhes e alternativas em [`docs/plataforma.md`](docs/plataforma.md#acesso-pela-internet).
3. **`services/worker/.env`:** se quiser senha além do código do Telegram, `PAINEL_SENHA=...`.

Para entrar, abra o endereço, (digite a senha, se houver) e peça o código: ele chega no chat do bot. Cada login novo avisa no Telegram, e a aba Telegram do painel lista os aparelhos conectados, com "sair de todos". A `/api/` do painel só responde ao worker, com o token de `data/painel-api.token` (criado sozinho).

Na VPS, a porta do painel fica em `127.0.0.1:8090`; de fora, o único caminho é o HTTPS do Caddy. Para conferir o export: `cat cerebro/agenda.json` e `git log -3 -- cerebro/agenda.json`.

## Fontes de dados
Sem scraping de Sofascore/Transfermarkt/FotMob (termos de uso). O cérebro usa matérias, sites de ligas e clubes, e cita tudo em `fontes`, que vai para a descrição do vídeo.

### Estatísticas: API-Football (plano free)
`tools/api-football.mjs` baixa as estatísticas de temporada de todos os jogadores das Séries B, C e D (`/players`, 20 por página) e compila rankings em `dados/stats/<temporada>/serie-b.json` etc.: nota média (ponderada por minutos, mínimo de metade dos jogos do mais assíduo), gols, assistências, passes decisivos, sub-23.

- Roda todo dia pelo GitHub Actions (`.github/workflows/coletar-stats.yml`), gasta até 95 das 100 requisições do dia, retoma de onde parou e faz commit em `dados/`. A VPS recebe pelo `git pull` de sempre.
- Uma carga completa das três séries leva uns 3 dias (a Série D, com 96 clubes, é a maior). Depois, cada liga é baixada de novo a cada 7 dias (`REFRESH_DIAS`).
- Configuração: crie a conta grátis em dashboard.api-football.com e salve a chave no secret `API_FOOTBALL_KEY` do repositório. Primeiro rode o workflow à mão com `comando = cobertura` (1 requisição): o log mostra se cada série tem estatística de jogador (`players=true`).
- A nota é a da API-Football, **não** a do Sofascore: no vídeo, "nota média" com a API-Football nas fontes.

```bash
API_FOOTBALL_KEY=... node tools/api-football.mjs cobertura
API_FOOTBALL_KEY=... node tools/api-football.mjs coletar
node tools/api-football.mjs compilar
```
