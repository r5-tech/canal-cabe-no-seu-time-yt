# Plataforma de gestão do canal

Hoje o canal anda sozinho, mas o estado dele está espalhado: pautas no SQLite do cérebro, fichas em JSON no repositório, estado de cada short no banco do worker, views só no YouTube Studio e as conversas no Telegram. A plataforma junta tudo num lugar só, o **painel**, e deixa o **Telegram** como o braço de comunicação: é por ele que as coisas chegam até você e é nele que você aprova.

## Princípios

- **Uma fonte de verdade para cada coisa.** O painel não copia dados: lê as fichas do repositório, o banco do worker (só leitura) e o YouTube. Só as pautas e o histórico de views moram no banco do painel.
- **O repositório continua sendo a interface com o cérebro de scout.** A tarefa semanal do Claude só enxerga o Git, então o painel segue exportando `cerebro/agenda.json`.
- **Aplicação web de verdade, aberta na internet.** Menu lateral e calendário completo no computador; no celular, as mesmas telas com o menu no topo e o calendário em lista.
- **Segura por padrão.** HTTPS automático (Caddy + Let's Encrypt), login com código de uso único no Telegram (e senha opcional antes), sessão em cookie `HttpOnly`/`Secure`/`SameSite`, bloqueio de POST de outra origem, limite de pedidos de código e de tentativas, cabeçalhos de segurança (CSP sem script, sem iframe, `noindex`) e a API interna fechada para fora.
- **Telegram para o que é urgente, painel para o que é consulta.** Aprovar vídeo, erro e resumo do dia chegam no Telegram; a visão da semana, do mês e dos números fica no painel.
- **Sem dependências novas.** Node 22 puro (`node:sqlite`, `http`), HTML gerado no servidor, sem build. Roda no mesmo container do cérebro (256 MB).

## Acesso pela internet

A VPS é a mesma do **Deslogar**, cujo Caddy (em Docker, projeto `deslogar`, rede `edge`) é o dono das portas 80 e 443. Por isso o painel não abre porta própria. Há três caminhos:

| | Como | Mexe no Deslogar? | Precisa de |
|---|---|---|---|
| **A. Atrás do Caddy do Deslogar** | o cérebro entra na rede `deslogar_edge` (`deploy/compose.deslogar.yml`) e o Caddyfile de lá ganha um bloco de site (`deploy/Caddyfile.deslogar`) | sim: um bloco a mais no Caddyfile e um restart do Caddy | subdomínio com registro A para a VPS; autorização do mantenedor do Deslogar |
| **B. Cloudflare Tunnel** | o container `cloudflared` (perfil `tunel`) abre um túnel de saída até a Cloudflare, que entrega o HTTPS | não | domínio com DNS na Cloudflare (plano grátis) e o token do túnel |
| **C. Caddy próprio** | perfil `publico`, com HTTPS próprio | — | VPS com 80/443 livres (não é o caso hoje) |

```
A:  internet ─HTTPS─> Caddy do Deslogar ─(rede deslogar_edge)─> cabe-painel:8080
B:  internet ─HTTPS─> Cloudflare ─(túnel de saída)─> cloudflared ─> cerebro:8080
    worker ─(rede interna do canal, com token)─> cerebro:8080/api/*
```

A porta do painel no host mudou de 8080 para **8090** (`127.0.0.1:8090`), porque o Keycloak do Deslogar já usa `127.0.0.1:8080`.

### Segurança (vale para qualquer caminho)

- Login: senha (se `PAINEL_SENHA` existir) → código de 6 dígitos no Telegram, válido por 10 min, no máximo 5 tentativas e 5 pedidos a cada 15 min → sessão de 30 dias em cookie `HttpOnly`/`Secure`/`SameSite=Lax`. Sem Telegram configurado, a senha sozinha entra.
- Todo login novo avisa no Telegram; a aba Telegram lista as sessões e tem "sair de todos os aparelhos".
- A `/api/` (usada pelo worker) exige o token de `data/painel-api.token`, criado sozinho na primeira subida e lido pelo worker no mesmo `./data`. Não depende do proxy bloquear nada (os proxies ainda bloqueiam, por garantia).
- POST de outra origem é recusado; CSP sem script, sem iframe, `noindex`.

## O que tem (v1)

| Aba | Para quê | De onde vem |
|---|---|---|
| **Hoje** | o que sai hoje e nos próximos 7 dias, o que espera sua aprovação, erros, semanas sem pauta, números rápidos | worker.db + fichas + pautas + views |
| **Agenda** | calendário do mês: cada short no dia e horário (real, se aprovado; previsto, em itálico, se não), o vídeo longo de sexta, as pautas das semanas que ainda não têm fichas e as semanas livres | idem |
| **Pautas** | o front antigo do cérebro: sugerir, agendar, liberar, descartar, editar, fila e histórico | cerebro.db |
| **Produção** | cada semana com fichas; por semana, os 10 jogadores com estado, data de publicação, palavras da narração (meta 140–150) e views; por ficha, o roteiro cena a cena com a narração, as fontes e o JSON cru | fichas/ + worker.db |
| **Views** | inscritos, views do canal (total, 24 h, 7 dias), views por dia (30 dias), por semana (shorts + longo) e por vídeo | YouTube Data API, coleta a cada 3 h |
| **Telegram** | estado da integração, avisos automáticos, lista de comandos, botão "mandar o resumo agora" | — |

### Telegram

O bot continua sendo um só. O **worker** é o único que escuta (`getUpdates` só aceita um leitor por bot): comandos, botões de aprovação, áudio da voz. O **painel** só envia.

- **Resumo do dia** (`RESUMO_HORA`, padrão 9h): o que sai hoje e amanhã, aprovações pendentes, erros, semanas sem pauta nas próximas 3 e as views das últimas 24 h e 7 dias, com o link do painel.
- **Pauta criada ou agendada pelo painel**: confirmação com o link.
- **Comandos novos**: `/hoje` (o resumo, a qualquer hora), `/views` (mais vistos e por semana), `/painel` (link).

### Views

O painel usa o mesmo OAuth do worker (o escopo `youtube` já permite ler). A cada `STATS_HORAS` ele lê as estatísticas dos vídeos que o worker subiu (`videos.list`, 50 por chamada) e as do canal (`channels.list`), e guarda um retrato com data. Cada coleta gasta 2 a 3 unidades da cota diária de 10.000 do YouTube. Como o histórico começa no dia em que o painel subir, os ganhos de 24 h e 7 dias aparecem depois desse tempo.

## Configuração

Tudo no `services/worker/.env`, que o compose agora passa também para o cérebro:

| Variável | Padrão | O que faz |
|---|---|---|
| `PAINEL_URL` | vazio | endereço público do painel (`https://painel.seudominio.com.br`), para os links do Telegram |
| `PAINEL_SENHA` | vazio | senha pedida antes do código do Telegram |
| `PAINEL_SESSAO_DIAS` | `30` | quanto dura um login |
| `PAINEL_AUTH` | `1` | `0` desliga o login (só com o painel fechado no Tailscale) |
| `RESUMO_HORA` | `9` | hora do resumo diário; `off` desliga |
| `STATS_HORAS` | `3` | intervalo da coleta de views |
| `ALERTA_SEMANAS_SEM_PAUTA` | `3` | quantas semanas à frente o resumo confere |

Subir, conforme o caminho escolhido:

- **A (Caddy do Deslogar):** `docker compose -f docker-compose.yml -f deploy/compose.deslogar.yml up -d --build cerebro worker`; depois, no `/opt/deslogar`, acrescentar o bloco de `deploy/Caddyfile.deslogar` ao `Caddyfile` e `docker compose -f compose.prod.yml restart caddy`.
- **B (Cloudflare Tunnel):** na Cloudflare, *Zero Trust → Networks → Tunnels → Create tunnel* (Cloudflared), copiar o token para `CLOUDFLARE_TUNNEL_TOKEN` no `.env` da raiz e, em *Public hostname*, apontar o subdomínio para `http://cerebro:8080`. Depois: `docker compose --profile tunel up -d --build cerebro worker cloudflared`.

## Próximos passos (ideias, em ordem de valor)

1. **Aprovar pelo painel.** Botões ✅ / 🔁 na página da semana e da ficha, com o vídeo e a capa embutidos. O worker é quem escreve no banco dele, então o caminho é uma fila de comandos (tabela no cerebro.db que o worker lê a cada ciclo) ou uma porta HTTP interna no worker.
2. **Editar a ficha no painel.** Formulário por cena com contador de palavras ao vivo e o validador (`tools/validar-fichas.mjs`); salvar vira commit pela deploy key. Hoje, para refazer um short, é preciso editar o JSON no GitHub.
3. **Views mais ricas.** YouTube Analytics API (retenção, tempo assistido, origem do tráfego, inscritos ganhos por vídeo) para saber qual tema e qual tipo de gancho segura mais. Exige o escopo `yt-analytics.readonly` no `youtube-auth.mjs`.
4. **Instagram no painel.** Views e alcance dos Reels pela API do Instagram (já há token).
5. **Alertas de desempenho no Telegram.** "O #7 passou de 10 mil views", "o short de hoje está 50% abaixo da média de 24 h".
6. **Banco de ideias e jogadores.** Lista de nomes já usados (para não repetir em 8 semanas), observações de scout e links, que o cérebro de sábado também lê pelo agenda.json.
7. **Rankings da API-Football no painel.** As tabelas de `dados/stats/` navegáveis, com botão "virar pauta".
8. **Mais de um usuário.** Hoje o login é do dono do chat do bot. Para um editor ou sócio entrar, cadastro de usuários com o próprio chat do Telegram de cada um e permissões (só ver, sugerir pauta, aprovar).
