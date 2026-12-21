import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

export const REPO_DIR = path.resolve(env.REPO_DIR ?? path.join(__dirname, "../../.."));
export const DATA_DIR = path.resolve(env.DATA_DIR ?? path.join(REPO_DIR, "data"));

export const config = {
  repoDir: REPO_DIR,
  dataDir: DATA_DIR,
  dbPath: path.join(DATA_DIR, "cerebro.db"),
  /** banco do worker, só leitura: diz quais semanas já foram publicadas */
  workerDbPath: path.join(DATA_DIR, "worker.db"),
  fichasDir: path.join(REPO_DIR, "fichas"),
  /** arquivo que a tarefa semanal do Claude lê; o sincronizar-repo.sh faz commit e push dele */
  agendaPath: path.join(REPO_DIR, "cerebro", "agenda.json"),
  /** dicionário de pronúncia: o painel edita, o serviço de voz lê, o sincronizar-repo.sh faz commit e push */
  pronunciaPath: path.join(REPO_DIR, "cerebro", "pronuncia.json"),
  programacaoInicial: path.join(REPO_DIR, "cerebro", "programacao-inicial.json"),
  host: env.CEREBRO_HOST ?? "0.0.0.0",
  porta: Number(env.CEREBRO_PORTA ?? 8080),
  /** quantas semanas a agenda mostra e exporta */
  semanasAFrente: Number(env.CEREBRO_SEMANAS ?? 10),
  fusoOffset: env.FUSO_OFFSET ?? "-03:00",

  /** endereço público do painel (links do Telegram): PAINEL_URL ou, sem ele, https://PAINEL_DOMINIO (o do Caddy) */
  painelUrl: (env.PAINEL_URL || (env.PAINEL_DOMINIO ? `https://${env.PAINEL_DOMINIO}` : "")).replace(/\/$/, ""),

  // Calendário de publicação: as mesmas variáveis do worker (o compose passa o services/worker/.env)
  publicacao: env.PUBLICACAO === "segunda" ? "segunda" : "diaria",
  horarioDiario: env.HORARIO_DIARIO ?? "19:00",
  /** short de rumor: horário previsto no calendário (o mesmo HORARIO_RUMOR do worker) */
  horarioRumor: env.HORARIO_RUMOR ?? "13:00",
  /** /rumor a partir deste horário (Brasília) vai para o dia seguinte: não daria tempo de pesquisar, renderizar e aprovar */
  rumorCorte: env.RUMOR_CORTE ?? "11:00",
  longo: (env.LONGO ?? "1") === "1",
  longoDia: Number(env.LONGO_DIA ?? 5),
  longoHorario: env.LONGO_HORARIO ?? "18:00",
  feriados: (env.FERIADOS ?? "12-25,01-01").split(",").map((s) => s.trim()).filter(Boolean),

  // Telegram: o cérebro só ENVIA (avisos e resumo do dia). Quem escuta os comandos é o worker.
  telegramToken: env.TELEGRAM_TOKEN ?? "",
  telegramChatId: env.TELEGRAM_CHAT_ID ?? "",
  /** hora (Brasília, 0-23) do resumo diário no Telegram; vazio ou "off" desliga */
  resumoHora: env.RESUMO_HORA ?? "9",
  /** avisa no Telegram quando uma das próximas N semanas está sem pauta */
  alertaSemanasSemPauta: Number(env.ALERTA_SEMANAS_SEM_PAUTA ?? 3),

  // YouTube: leitura de estatísticas (mesmo OAuth do worker; o escopo "youtube" já permite ler)
  ytClientId: env.YT_CLIENT_ID ?? "",
  ytClientSecret: env.YT_CLIENT_SECRET ?? "",
  ytRefreshToken: env.YT_REFRESH_TOKEN ?? "",
  /** de quantas em quantas horas coleta views, likes e comentários */
  statsHoras: Number(env.STATS_HORAS ?? 3),
  dryRun: env.DRY_RUN === "1",
  /** porta interna do worker (aprovar e refazer pelo painel) */
  /** serviço de voz (🔊 ouvir na página Pronúncia) */
  ttsUrl: (env.TTS_URL ?? "http://tts:8000").replace(/\/$/, ""),
  workerUrl: (env.WORKER_PAINEL_URL ?? "http://worker:8081").replace(/\/$/, ""),
};

export const log = (...a) => console.log(new Date().toISOString(), "[cerebro]", ...a);
