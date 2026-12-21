import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.mjs";

/**
 * Estados de cada short:
 *   draft -> audio_ok -> rendered -> in_review -> approved -> scheduled -> published
 *   in_review -> so_longo (modo diário: #5, #4 e #3 aprovados não viram short, só entram no longo)
 *   in_review -> rejected (volta a draft quando o JSON da ficha mudar)
 *   rumor (rumor-<dia>): fila/in_review/approved -> vencido quando não há mais horário no dia dele
 *     (volta à fila se o JSON mudar ou se for movido no painel)
 *   qualquer etapa -> erro (após N tentativas; volta a draft quando o JSON mudar ou via /retentar)
 */
export const ESTADOS = ["draft", "audio_ok", "rendered", "in_review", "approved", "scheduled", "published", "so_longo", "rejected", "erro", "vencido"];

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
export const db = new DatabaseSync(config.dbPath);
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS shorts (
    id TEXT PRIMARY KEY,
    semana TEXT NOT NULL,
    posicao INTEGER NOT NULL,
    arquivo TEXT NOT NULL,
    hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    tentativas INTEGER NOT NULL DEFAULT 0,
    erro TEXT,
    video TEXT,
    telegram_msg_id INTEGER,
    youtube_id TEXT,
    publish_at TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now')),
    atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS kv (chave TEXT PRIMARY KEY, valor TEXT);
  -- vídeo longo da semana: draft -> rendered -> in_review -> approved -> scheduled -> published (ou rejected / erro)
  CREATE TABLE IF NOT EXISTS longos (
    semana TEXT PRIMARY KEY,
    hash TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    tentativas INTEGER NOT NULL DEFAULT 0,
    erro TEXT,
    video TEXT,
    telegram_msg_id INTEGER,
    youtube_id TEXT,
    publish_at TEXT,
    criado_em TEXT NOT NULL DEFAULT (datetime('now')),
    atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);
// Instagram: ig_status = pendente | publicado | erro (nulo = não vai pro Instagram)
for (const col of ["ig_status TEXT", "ig_media_id TEXT", "ig_erro TEXT", "ig_tentativas INTEGER NOT NULL DEFAULT 0"]) {
  try {
    db.exec(`ALTER TABLE shorts ADD COLUMN ${col}`);
  } catch {
    /* coluna já existe */
  }
}

/** Ordem de trabalho: semana mais antiga primeiro e, dentro dela, do #10 ao #1 (a ordem da contagem). */
const ORDEM = "ORDER BY semana, posicao DESC";

export const sh = {
  get: (id) => db.prepare("SELECT * FROM shorts WHERE id = ?").get(id),
  todos: () => db.prepare(`SELECT * FROM shorts ${ORDEM}`).all(),
  porStatus: (status) => db.prepare(`SELECT * FROM shorts WHERE status = ? ${ORDEM}`).all(status),
  /** Os shorts do top 10 da semana (o avulso, posicao 0, fica de fora: não conta para o longo nem para o lote). */
  daSemana: (semana) => db.prepare(`SELECT * FROM shorts WHERE semana = ? AND posicao > 0 ${ORDEM}`).all(semana),
  contar: (status) => db.prepare("SELECT COUNT(*) AS n FROM shorts WHERE status = ?").get(status).n,
  inserir: (f, arquivo, hash) =>
    db.prepare("INSERT INTO shorts (id, semana, posicao, arquivo, hash) VALUES (?, ?, ?, ?, ?)").run(f.id, f.semana, f.posicao ?? 0, arquivo, hash),
  atualizar: (id, campos) => {
    const chaves = Object.keys(campos);
    const sets = chaves.map((k) => `${k} = ?`).join(", ");
    db.prepare(`UPDATE shorts SET ${sets}, atualizado_em = datetime('now') WHERE id = ?`).run(...chaves.map((k) => campos[k] ?? null), id);
  },
  igParaPublicar: () =>
    db
      .prepare(
        "SELECT * FROM shorts WHERE ig_status = 'pendente' AND status IN ('scheduled','published') AND publish_at <= ? ORDER BY publish_at",
      )
      .all(new Date().toISOString()),
  publishAtsOcupados: () =>
    db
      .prepare("SELECT publish_at FROM shorts WHERE publish_at IS NOT NULL AND status IN ('approved','scheduled','published')")
      .all()
      .map((r) => r.publish_at),
  /** Reels que saem nas próximas `horas`: o render do longo espera, para não atrasar o Instagram. */
  igEmBreve: (horas) =>
    db
      .prepare("SELECT COUNT(*) AS n FROM shorts WHERE ig_status = 'pendente' AND publish_at <= ?")
      .get(new Date(Date.now() + horas * 3_600_000).toISOString()).n,
};

export const lg = {
  get: (semana) => db.prepare("SELECT * FROM longos WHERE semana = ?").get(semana),
  todos: () => db.prepare("SELECT * FROM longos ORDER BY semana").all(),
  porStatus: (...status) => db.prepare(`SELECT * FROM longos WHERE status IN (${status.map(() => "?").join(",")}) ORDER BY semana`).all(...status),
  contar: (status) => db.prepare("SELECT COUNT(*) AS n FROM longos WHERE status = ?").get(status).n,
  inserir: (semana, hash) => db.prepare("INSERT INTO longos (semana, hash) VALUES (?, ?)").run(semana, hash),
  atualizar: (semana, campos) => {
    const chaves = Object.keys(campos);
    const sets = chaves.map((k) => `${k} = ?`).join(", ");
    db.prepare(`UPDATE longos SET ${sets}, atualizado_em = datetime('now') WHERE semana = ?`).run(...chaves.map((k) => campos[k] ?? null), semana);
  },
};

export const kv = {
  get: (k, padrao = null) => db.prepare("SELECT valor FROM kv WHERE chave = ?").get(k)?.valor ?? padrao,
  set: (k, v) => db.prepare("INSERT INTO kv (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(k, String(v)),
};

/** "#7" no top 10, "rumor" no short de rumor, "extra" no short avulso (posicao 0). */
export const rotulo = (e) => (e.posicao ? `#${e.posicao}` : String(e.id).startsWith("rumor-") ? "rumor" : "extra");

/** Horário (ISO) escolhido à mão no painel para um short ("2026-w51-07") ou longo ("2026-w51-longo"), ou null. */
export const movidoPara = (alvo) => kv.get(`mover:${alvo}`);

