# Plataforma de gestão do canal

Hoje o canal anda sozinho, mas o estado dele está espalhado: pautas no SQLite do cérebro, fichas em JSON no repositório, estado de cada short no banco do worker, views só no YouTube Studio e as conversas no Telegram. A plataforma junta tudo num lugar só, o **painel**, e deixa o **Telegram** como o braço de comunicação: é por ele que as coisas chegam até você. Aprovar dá nos dois: pelo botão no Telegram ou assistindo o vídeo no painel.

## Princípios

- **Uma fonte de verdade para cada coisa.** O painel não copia dados: lê as fichas do repositório, o banco do worker (só leitura) e o YouTube. Só as pautas e o histórico de views moram no banco do painel.
- **O repositório continua sendo a interface com o cérebro de scout.** A tarefa semanal do Claude só enxerga o Git, então o painel segue exportando `cerebro/agenda.json`.
- **Aplicação web de verdade, aberta na internet.** Menu lateral e calendário completo no computador; no celular, as mesmas telas com o menu no topo e o calendário em lista.
- **Segura por padrão.** HTTPS automático (Caddy + Let's Encrypt), login com código de uso único no Telegram (e senha opcional antes), sessão em cookie `HttpOnly`/`Secure`/`SameSite`, bloqueio de POST de outra origem, limite de pedidos de código e de tentativas, cabeçalhos de segurança (CSP sem script, sem iframe, `noindex`) e a API interna fechada para fora.
- **Telegram para o que é urgente, painel para o que é consulta e revisão.** Aviso de vídeo pronto, erro e resumo do dia chegam no Telegram; assistir e aprovar com calma, a visão da semana, do mês e dos números ficam no painel.
- **Quem escreve no banco do worker é o worker.** O painel lê o `worker.db` só para leitura; para aprovar, ele pede ao worker por uma porta interna, e o worker faz exatamente o que faria com o botão do Telegram.
- **Sem dependências novas.** Node 22 puro (`node:sqlite`, `http`), HTML gerado no servidor, sem build. Roda no mesmo container do cérebro (256 MB).

## Acesso pela internet

O painel fica em `https://<nome da VPS>`, com HTTPS automático pelo **Caddy** (perfil `publico` do compose). Sem domínio próprio, o endereço é o nome que a Hostinger dá à VPS (`hostname -f`, algo como `srv123456.hstgr.cloud`), que já aponta para o IP dela: o Let's Encrypt emite o certificado para ele. Se um dia houver domínio, é só trocar `PAINEL_DOMINIO`.

```
internet ─HTTPS─> Caddy (80/443) ─> cerebro:8080 (rede interna do Docker)
worker ─(rede interna, com token)─> cerebro:8080/api/*
cerebro ─(rede interna, com token)─> worker:8081 (/pendentes, /revisao)
```

O Caddy precisa das portas 80 e 443 livres, e hoje elas estão livres porque o **Deslogar está pausado** nesta VPS. Se ele voltar, os dois não podem ter cada um o seu Caddy:
- **painel atrás do Caddy do Deslogar:** `deploy/compose.deslogar.yml` põe o cérebro na rede `deslogar_edge` e `deploy/Caddyfile.deslogar` é o bloco de site para o Caddyfile de lá (precisa de um nome diferente do `PUBLIC_HOST` do Deslogar, ou seja, um domínio);
- **plano B sem domínio:** túnel rápido da Cloudflare (perfil `tunel`), com endereço `https://<palavras>.trycloudflare.com` que muda quando o túnel reinicia; o painel manda o novo no Telegram.

A porta do painel no host é `127.0.0.1:8090` (a 8080 é do Keycloak do Deslogar, quando ele está no ar).

### Segurança (vale para qualquer caminho)

- Login: senha (se `PAINEL_SENHA` existir) → código de 6 dígitos no Telegram, válido por 10 min, no máximo 5 tentativas e 5 pedidos a cada 15 min → sessão de 30 dias em cookie `HttpOnly`/`Secure`/`SameSite=Lax`. Sem Telegram configurado, a senha sozinha entra.
- Todo login novo avisa no Telegram; a aba Telegram lista as sessões e tem "sair de todos os aparelhos".
- A `/api/` (usada pelo worker) exige o token de `data/painel-api.token`, criado sozinho na primeira subida e lido pelo worker no mesmo `./data`. Não depende do proxy bloquear nada (os proxies ainda bloqueiam, por garantia).
- POST de outra origem é recusado; CSP sem script, sem iframe, `noindex`.

## O que tem (v1)

| Aba | Para quê | De onde vem |
|---|---|---|
| **Aprovar** | os vídeos que esperam você, com player (shorts em 9:16, prévia do longo em 16:9), duração, data de publicação, título, descrição e capa; ✅ aprovar um, ✅ aprovar a semana, 🔁 refazer com motivo; últimas decisões | worker (porta interna) + data/out |
| **Hoje** | o que sai hoje e nos próximos 7 dias, o que espera sua aprovação, erros, semanas sem pauta, números rápidos | worker.db + fichas + pautas + views |
| **Agenda** | calendário do mês: cada short no dia e horário (real, se aprovado; previsto, em itálico, se não), o vídeo longo de sexta, as pautas das semanas que ainda não têm fichas e as semanas livres; 📆 em cada item para mover de dia | idem |
| **Pautas** | o front antigo do cérebro: sugerir, agendar, liberar, descartar, editar, fila e histórico | cerebro.db |
| **Produção** | cada semana com fichas; por semana, os 10 jogadores com estado, data de publicação, palavras da narração (meta 140–150) e views; por ficha, o roteiro cena a cena com a narração, as fontes e o JSON cru | fichas/ + worker.db |
| **Views** | inscritos, views do canal (total, 24 h, 7 dias), views por dia (30 dias), por semana (shorts + longo) e por vídeo | YouTube Data API, coleta a cada 3 h |
| **Telegram** | estado da integração, avisos automáticos, lista de comandos, botão "mandar o resumo agora" | — |

### Telegram

O bot continua sendo um só. O **worker** é o único que escuta (`getUpdates` só aceita um leitor por bot): comandos, botões de aprovação, áudio da voz. O **painel** só envia.

- **Resumo do dia** (`RESUMO_HORA`, padrão 9h): o que sai hoje e amanhã, aprovações pendentes, erros, semanas sem pauta nas próximas 3 e as views das últimas 24 h e 7 dias, com o link do painel.
- **Pauta criada ou agendada pelo painel**: confirmação com o link.
- **Comandos novos**: `/hoje` (o resumo, a qualquer hora), `/views` (mais vistos e por semana), `/painel` (link).

### Aprovar

A aba mostra um contador com o que espera revisão. Cada short aparece com o vídeo renderizado (`data/out/<id>.mp4`, servido em `/midia/` com suporte a avanço no player), a capa, a duração (com aviso fora da meta), o dia e a hora em que vai sair, o título e a descrição do YouTube e o link do roteiro.

- **✅ Aprovar** e **✅ Aprovar os N da semana** fazem o mesmo que o botão do Telegram: o worker agenda no YouTube (e no Instagram, se ligado) no próximo ciclo, que o painel dispara na hora. A mensagem no Telegram é atualizada com "aprovado pelo painel", para os dois lados não ficarem diferentes.
- **🔁 Refazer** pede um motivo opcional, que vai para a mensagem do Telegram e fica no histórico da ficha. Como hoje, o short volta para `rejected`: corrigir a ficha e `/retentar` (ou editar e subir a ficha de novo).
- O **vídeo longo** aparece com a prévia, os capítulos e os mesmos dois botões.
- **🎨 Arte na capa** (em cada short e na página da ficha) abre `/arte/<id>`: mandar a foto do jogador (JPG, PNG ou WebP, até 15 MB), esperar a arte do Nano Banana (a página se atualiza sozinha) e ver lado a lado a capa atual e a capa com a arte. **✅ Usar na capa** grava `data/arte/<id>.png` e refaz a capa (no YouTube também, se o vídeo já subiu); **🔁 Outra versão** gera de novo com a mesma foto; **❌ Descartar** apaga a candidata; **Tirar a arte** volta à capa de sempre. É o mesmo fluxo do `/arte` do Telegram, feito pelo worker; usar e tirar entram no histórico da ficha.
- Cada decisão fica na tabela `revisoes` do `cerebro.db` e aparece no fim da aba e na página da ficha.

Por baixo: o worker abre um servidor HTTP em `WORKER_PAINEL_PORTA` (padrão `8081`), só na rede interna do Docker (o compose não publica a porta), que exige o mesmo token de `data/painel-api.token`. Se o worker estiver fora do ar, a aba avisa e não deixa aprovar.

### Short de rumor

Ficha em `fichas/rumores/<dia>.json` (id `rumor-<dia>`, campo `rumor`). Aparece na agenda no `HORARIO_RUMOR` do dia, na Produção (bloco "Shorts de rumor") e na aba Aprovar como "Rumor ·". O worker renderiza antes de tudo e publica no `HORARIO_RUMOR` (13:00) ou na próxima meia hora livre até `RUMOR_ATE` (21:30) do mesmo dia; sem horário, o short fica "rumor vencido" até ser movido (📆) ou a ficha mudar. Ver `fichas/rumores/README.md`.

**Pedir um rumor:** `/rumor <link da matéria> [observação]` no Telegram, ou o formulário "Rumores" na página Pautas. Vira uma pauta `tipo = 'rumor'` para hoje (a partir do `RUMOR_CORTE`, 11:00, para amanhã), com o link em `fonte_url`. É um rumor por dia; o avulso do mesmo dia não conta. A pauta vai para a lista `rumores` do `agenda.json`, que a tarefa diária de rumores lê (a semanal ignora). Uma ficha em `fichas/rumores/` que chegue sem pauta (a busca automática da tarefa diária) ganha uma pauta sozinha, com origem "busca". O resumo do dia avisa quando o rumor de hoje ainda não tem ficha.

### Pauta do dia (short avulso)

Dias sem short do top 10 (o fim de uma semana fora do padrão, um dia liberado por um "mover") mostram **+ pauta do dia** na agenda. A pauta ganha o campo `dia` e vai para a lista `avulsos` do `agenda.json`. Na rodada semanal, o cérebro faz uma ficha avulsa para cada uma (`fichas/avulsos/<dia>.json`, sem `#N`, fora do longo, da playlist e do "aprovar a semana"). A partir daí o caminho é o de sempre: render, aprovação no Telegram ou no painel (grupo "Shorts avulsos" na aba Aprovar), publicação às `HORARIO_DIARIO` do dia.

- A pauta segue o mesmo fluxo de status: agendada → em produção (a ficha chegou) → publicada.
- Um dia por pauta: o painel recusa um dia que já tem pauta do dia e dias que já passaram.
- **Prazo:** como o cérebro roda uma vez por semana, peça com pelo menos uma semana de antecedência. Com menos de 8 dias, a página avisa que pode não dar tempo.
- Semanas que ainda esperam as fichas do top 10 não mostram "+ pauta do dia": os dias delas vão ser preenchidos pela rodada.
- Também dá para propor pela aba Pautas, escolhendo o dia.

### Mover na agenda

Cada short com dia próprio e cada vídeo longo que ainda não saiu tem um 📆 na agenda (e "mover" na página da ficha). A página de mover mostra onde ele está agora e os próximos 28 dias no mesmo horário: **Mover para cá** num dia livre, **⇄ Trocar com #X** num dia que já tem short (o outro vai para o horário atual deste), ou dia e hora à mão.

- **Ainda não aprovado:** o horário fica guardado e vale quando você aprovar (pelo Telegram ou pelo painel).
- **Aprovado, ainda não subiu:** muda o horário do agendamento.
- **Já agendado no YouTube:** reagenda lá (`videos.update`, continua privado até a hora). O Reel do Instagram segue o mesmo horário.
- **Já publicado** ou **só no longo** (#5, #4 e #3): não dá para mover.
- O horário precisa estar pelo menos `ANTECEDENCIA_MIN_HORAS` à frente. Cada mudança avisa no Telegram e entra no histórico da ficha.

O horário escolhido fica no `kv` do worker (`mover:<id>` ou `mover:<semana>-longo`) e sobrevive a um refazer da ficha.

### Views

O painel usa o mesmo OAuth do worker (o escopo `youtube` já permite ler). A cada `STATS_HORAS` ele lê as estatísticas dos vídeos que o worker subiu (`videos.list`, 50 por chamada) e as do canal (`channels.list`), e guarda um retrato com data. Cada coleta gasta 2 a 3 unidades da cota diária de 10.000 do YouTube. Como o histórico começa no dia em que o painel subir, os ganhos de 24 h e 7 dias aparecem depois desse tempo.

## Configuração

Tudo no `services/worker/.env`, que o compose agora passa também para o cérebro:

| Variável | Padrão | O que faz |
|---|---|---|
| `PAINEL_URL` | vazio | endereço do painel nos links do Telegram; vazio = `https://PAINEL_DOMINIO` |
| `PAINEL_SENHA` | vazio | senha pedida antes do código do Telegram |
| `PAINEL_SESSAO_DIAS` | `30` | quanto dura um login |
| `PAINEL_AUTH` | `1` | `0` desliga o login (só com o painel fechado no Tailscale) |
| `RESUMO_HORA` | `9` | hora do resumo diário; `off` desliga |
| `STATS_HORAS` | `3` | intervalo da coleta de views |
| `ALERTA_SEMANAS_SEM_PAUTA` | `3` | quantas semanas à frente o resumo confere |
| `WORKER_PAINEL_PORTA` | `8081` | porta interna do worker para a aba Aprovar |
| `WORKER_PAINEL_URL` | `http://worker:8081` | onde o painel acha o worker |

Subir (na VPS):

1. Pausar o Deslogar, para liberar as portas 80 e 443: no `/opt/deslogar`, `docker compose -f compose.prod.yml stop`.
2. `bash deploy/setup-vps.sh` (idempotente): põe `PAINEL_DOMINIO=$(hostname -f)` no `.env` da raiz, confere as portas e sobe tudo com o Caddy. Ou, à mão: `PAINEL_DOMINIO=...` no `.env` da raiz e `docker compose --profile publico up -d --build`.
3. Abrir `https://<PAINEL_DOMINIO>` e pedir o código no Telegram. O primeiro acesso pode levar alguns segundos, enquanto o Caddy tira o certificado.

## Próximos passos (ideias, em ordem de valor)

1. **Editar a ficha no painel.** Formulário por cena com contador de palavras ao vivo e o validador (`tools/validar-fichas.mjs`); salvar vira commit pela deploy key. Hoje o 🔁 Refazer do painel marca o short, mas corrigir ainda é editar o JSON no GitHub.
2. **Views mais ricas.** YouTube Analytics API (retenção, tempo assistido, origem do tráfego, inscritos ganhos por vídeo) para saber qual tema e qual tipo de gancho segura mais. Exige o escopo `yt-analytics.readonly` no `youtube-auth.mjs`.
3. **Instagram no painel.** Views e alcance dos Reels pela API do Instagram (já há token).
4. **Alertas de desempenho no Telegram.** "O #7 passou de 10 mil views", "o short de hoje está 50% abaixo da média de 24 h".
5. **Banco de ideias e jogadores.** Lista de nomes já usados (para não repetir em 8 semanas), observações de scout e links, que o cérebro de sábado também lê pelo agenda.json.
6. **Rankings da API-Football no painel.** As tabelas de `dados/stats/` navegáveis, com botão "virar pauta".
7. **Mais de um usuário.** Hoje o login é do dono do chat do bot. Para um editor ou sócio entrar, cadastro de usuários com o próprio chat do Telegram de cada um e permissões (só ver, sugerir pauta, aprovar).
