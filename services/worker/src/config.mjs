import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;

export const REPO_DIR = path.resolve(env.REPO_DIR ?? path.join(__dirname, "../../.."));
export const DATA_DIR = path.resolve(env.DATA_DIR ?? path.join(REPO_DIR, "data"));

const HORARIOS_PADRAO = "08:00,09:30,11:00,12:30,14:00,15:30,17:00,18:30,20:00,21:30";

export const config = {
  repoDir: REPO_DIR,
  dataDir: DATA_DIR,
  /** fichas/<semana>/<id>.json — a pasta fichas/exemplo é ignorada */
  fichasDir: path.join(REPO_DIR, "fichas"),
  videoDir: path.join(REPO_DIR, "packages/video"),
  dbPath: path.join(DATA_DIR, "worker.db"),
  ttsUrl: env.TTS_URL ?? "http://localhost:8000",

  telegramToken: env.TELEGRAM_TOKEN ?? "",
  telegramChatId: env.TELEGRAM_CHAT_ID ?? "",

  ytClientId: env.YT_CLIENT_ID ?? "",
  ytClientSecret: env.YT_CLIENT_SECRET ?? "",
  ytRefreshToken: env.YT_REFRESH_TOKEN ?? "",

  /**
   * "diaria" (padrão): um short por dia (Seg #10 … Sex #6, Sáb #1, Dom #2; #5–#3 só no longo).
   * "segunda": os 10 na segunda, nos HORARIOS_PUBLICACAO.
   */
  publicacao: env.PUBLICACAO === "segunda" ? "segunda" : "diaria",
  /** horário (Brasília) do short do dia no modo diário */
  horarioDiario: env.HORARIO_DIARIO ?? "19:00",
  /**
   * Short de rumor (fichas/rumores): sai no HORARIO_RUMOR do dia dele, um horário à parte do short do top 10.
   * Se perder esse horário, tenta de 30 em 30 min até RUMOR_ATE no mesmo dia; depois disso, vence.
   */
  horarioRumor: env.HORARIO_RUMOR ?? "13:00",
  rumorAte: env.RUMOR_ATE ?? "21:30",
  /** Modo "segunda": horários da segunda-feira, em ordem: o #10 usa o primeiro, o #1 o último. */
  horarios: (env.HORARIOS_PUBLICACAO ?? HORARIOS_PADRAO).split(",").map((s) => s.trim()).filter(Boolean).sort(),
  fusoOffset: env.FUSO_OFFSET ?? "-03:00", // Brasília (sem horário de verão desde 2019)
  janelaRender: env.JANELA_RENDER ?? "01-07",
  maxEmRevisao: Number(env.MAX_EM_REVISAO ?? 12),
  antecedenciaMinHoras: Number(env.ANTECEDENCIA_MIN_HORAS ?? 1),
  diasManterArquivos: Number(env.DIAS_MANTER_ARQUIVOS ?? 14),
  /** Instagram (Reels): publica no mesmo horário do YouTube */
  instagram: env.INSTAGRAM === "1",
  igUserId: env.IG_USER_ID ?? "",
  igToken: env.IG_TOKEN ?? "",
  /** graph.instagram.com (login do Instagram) ou graph.facebook.com (login do Facebook + Página) */
  igHost: env.IG_HOST ?? "graph.instagram.com",
  igVersao: env.IG_VERSAO ?? "v25.0",
  /** capa do Reel: momento do vídeo, em ms (2,5 s = o número do gancho já contou e o alerta já entrou) */
  igCapaMs: Number(env.IG_CAPA_MS ?? 2500),
  /** meta de duração do short (s): fora dela o Telegram mostra um aviso */
  duracaoMin: Number(env.DURACAO_MIN ?? 60),
  duracaoMax: Number(env.DURACAO_MAX ?? 65),
  playlistSemanal: (env.PLAYLIST_SEMANAL ?? "1") === "1",
  /** Vídeo longo da semana: compilado horizontal dos 10, montado depois que os 10 shorts são aprovados */
  longo: (env.LONGO ?? "1") === "1",
  /** dia da semana do longo (1 = segunda … 7 = domingo) e horário (Brasília) */
  longoDia: Number(env.LONGO_DIA ?? 5),
  longoHorario: env.LONGO_HORARIO ?? "18:00",
  /** MM-DD: se o dia do longo cair num desses, ele sai na véspera (ex.: Natal e Ano-Novo numa sexta) */
  feriados: (env.FERIADOS ?? "12-25,01-01").split(",").map((s) => s.trim()).filter(Boolean),
  /** a prévia do longo no Telegram precisa caber no limite de 50 MB da API de bots */
  previaMaxMb: Number(env.PREVIA_MAX_MB ?? 45),
  canalNome: env.CANAL_NOME ?? "Cabe No Seu Time",
  /** serviço cérebro (pautas): /pauta e /agenda no Telegram */
  cerebroUrl: env.CEREBRO_URL ?? "http://localhost:8080",
  maxTentativas: 3,
  dryRun: env.DRY_RUN === "1",
};

export const log = (...a) => console.log(new Date().toISOString(), ...a);
