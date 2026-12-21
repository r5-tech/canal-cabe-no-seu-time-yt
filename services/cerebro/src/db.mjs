import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config, log } from "./config.mjs";
import { TEMAS, dataLocal, somarDias } from "./semanas.mjs";

/**
 * Pauta: uma ideia de top 10.
 *   sugerida -> agendada (ganha uma semana) -> em_producao (fichas da semana commitadas) -> publicada
 *   sugerida -> descartada · agendada -> sugerida (liberar a semana)
 */
export const STATUS = ["sugerida", "agendada", "em_producao", "publicada", "descartada"];

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
export const db = new DatabaseSync(config.dbPath);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS pautas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    titulo TEXT NOT NULL,
    tema TEXT NOT NULL DEFAULT 'livre',
    descricao TEXT NOT NULL DEFAULT '',
    sugerida_por TEXT NOT NULL DEFAULT 'Erick',
    origem TEXT NOT NULL DEFAULT 'front',
    semana TEXT,
    status TEXT NOT NULL DEFAULT 'sugerida',
    criado_em TEXT NOT NULL DEFAULT (datetime('now')),
    atualizado_em TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS pautas_semana_ativa
    ON pautas(semana) WHERE semana IS NOT NULL AND status IN ('agendada','em_producao','publicada');
  CREATE TABLE IF NOT EXISTS kv (chave TEXT PRIMARY KEY, valor TEXT);

  -- Views: uma linha por vídeo a cada coleta (STATS_HORAS), para ver o crescimento ao longo do tempo
  CREATE TABLE IF NOT EXISTS videos (
    video_id TEXT PRIMARY KEY,
    tipo TEXT NOT NULL,            -- short | longo
    ref TEXT NOT NULL,             -- id da ficha (2026-w50-07) ou semana do longo (2026-w50)
    semana TEXT NOT NULL,
    titulo TEXT,
    publicado_em TEXT
  );
  CREATE TABLE IF NOT EXISTS stats_videos (
    video_id TEXT NOT NULL,
    coletado_em TEXT NOT NULL,
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    comentarios INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (video_id, coletado_em)
  );
  CREATE TABLE IF NOT EXISTS stats_canal (
    coletado_em TEXT PRIMARY KEY,
    inscritos INTEGER,
    views INTEGER,
    videos INTEGER
  );
`);

// pauta do dia: um short avulso num dia sem short do top 10 (fichas/avulsos/<dia>.json)
try {
  db.exec("ALTER TABLE pautas ADD COLUMN dia TEXT");
} catch {
  /* coluna já existe */
}
// tipo da pauta: semana (top 10) | avulso (pauta do dia) | rumor (short de rumor, fichas/rumores/<dia>.json)
// fonte_url: no rumor, o link da matéria
for (const col of ["tipo TEXT NOT NULL DEFAULT 'semana'", "fonte_url TEXT"]) {
  try {
    db.exec(`ALTER TABLE pautas ADD COLUMN ${col}`);
  } catch {
    /* coluna já existe */
  }
}
// pautas do dia criadas antes da coluna tipo eram todas avulsas
db.exec("UPDATE pautas SET tipo = 'avulso' WHERE dia IS NOT NULL AND tipo = 'semana'");
// um avulso e um rumor podem cair no mesmo dia; dois do mesmo tipo, não
db.exec(`DROP INDEX IF EXISTS pautas_dia_ativa;
  CREATE UNIQUE INDEX IF NOT EXISTS pautas_dia_tipo_ativa
  ON pautas(dia, tipo) WHERE dia IS NOT NULL AND status IN ('agendada','em_producao','publicada')`);

const limpar = (s, max) => String(s ?? "").trim().replace(/\s+/g, " ").slice(0, max);

export const pautas = {
  get: (id) => db.prepare("SELECT * FROM pautas WHERE id = ?").get(Number(id)),
  /** A pauta do dia (short avulso) de um dia. */
  doDia: (dia) => db.prepare("SELECT * FROM pautas WHERE dia = ? AND tipo = 'avulso' AND status IN ('agendada','em_producao','publicada')").get(dia),
  /** Pautas do dia (shorts avulsos) ainda vivas, por dia. */
  comDia: () =>
    db.prepare("SELECT * FROM pautas WHERE dia IS NOT NULL AND tipo = 'avulso' AND status IN ('agendada','em_producao','publicada') ORDER BY dia").all(),
  /** O rumor de um dia (no máximo um por dia). */
  rumorDoDia: (dia) => db.prepare("SELECT * FROM pautas WHERE dia = ? AND tipo = 'rumor' AND status IN ('agendada','em_producao','publicada')").get(dia),
  /** Rumores ainda vivos, por dia. */
  rumores: () =>
    db.prepare("SELECT * FROM pautas WHERE tipo = 'rumor' AND status IN ('agendada','em_producao','publicada') ORDER BY dia").all(),
  daSemana: (semana) =>
    db.prepare("SELECT * FROM pautas WHERE semana = ? AND status IN ('agendada','em_producao','publicada')").get(semana),
  porStatus: (...status) =>
    db
      .prepare(`SELECT * FROM pautas WHERE status IN (${status.map(() => "?").join(",")}) ORDER BY COALESCE(semana, dia, ''), id`)
      .all(...status),
  historico: (n = 20) =>
    db.prepare("SELECT * FROM pautas WHERE status IN ('publicada','descartada') ORDER BY atualizado_em DESC LIMIT ?").all(n),
  contar: () => db.prepare("SELECT COUNT(*) AS n FROM pautas").get().n,

  sugerir({ titulo, tema, descricao, sugerida_por, origem }) {
    const t = limpar(titulo, 120);
    if (!t) throw new Error("a pauta precisa de um título");
    const r = db
      .prepare("INSERT INTO pautas (titulo, tema, descricao, sugerida_por, origem) VALUES (?, ?, ?, ?, ?)")
      .run(t, TEMAS[tema] ? tema : "livre", String(descricao ?? "").trim().slice(0, 1000), limpar(sugerida_por, 40) || "Erick", limpar(origem, 20) || "front");
    log(`pauta #${r.lastInsertRowid} sugerida: ${t}`);
    return pautas.get(r.lastInsertRowid);
  },

  agendar(id, semana) {
    const p = pautas.get(id);
    if (!p) throw new Error(`pauta ${id} não existe`);
    if (!/^\d{4}-w\d{2}$/.test(semana ?? "")) throw new Error("semana inválida");
    if (!["sugerida", "agendada"].includes(p.status)) throw new Error(`pauta ${id} está ${p.status}`);
    const ocupada = pautas.daSemana(semana);
    if (ocupada && ocupada.id !== p.id) throw new Error(`a semana ${semana} já tem a pauta #${ocupada.id}`);
    pautas.atualizar(id, { status: "agendada", semana, dia: null, tipo: "semana" });
    log(`pauta #${id} agendada para ${semana}`);
  },

  /** Agenda a pauta para um dia: vira um short avulso, que o cérebro gera na rodada semanal. */
  paraDia(id, dia) {
    const p = pautas.get(id);
    if (!p) throw new Error(`pauta ${id} não existe`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia ?? "") || Number.isNaN(Date.parse(dia))) throw new Error("dia inválido");
    if (!["sugerida", "agendada"].includes(p.status)) throw new Error(`pauta ${id} está ${p.status}`);
    const ocupada = pautas.doDia(dia);
    if (ocupada && ocupada.id !== p.id) throw new Error(`o dia ${dia} já tem a pauta #${ocupada.id}`);
    pautas.atualizar(id, { status: "agendada", dia, semana: null, tipo: "avulso" });
    log(`pauta #${id} agendada para o dia ${dia} (short avulso)`);
  },

  /**
   * Rumor pedido pelo Erick (/rumor no Telegram ou o formulário do painel): vira a pauta de rumor de hoje
   * ou, a partir do RUMOR_CORTE (11:00), de amanhã. Um rumor por dia. A tarefa diária de rumores faz a ficha.
   * Devolve { pauta, dia, adiado }.
   */
  rumor({ url, descricao, origem, sugerida_por }, agora = new Date()) {
    const link = String(url ?? "").trim();
    let host;
    try {
      const u = new URL(link);
      if (!/^https?:$/.test(u.protocol)) throw new Error();
      host = u.hostname.replace(/^www\./, "");
    } catch {
      throw new Error("mande o link da matéria do rumor (http ou https)");
    }
    if (link.length > 500) throw new Error("link longo demais");
    const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).format(agora);
    const adiado = hora >= config.rumorCorte;
    const dia = adiado ? somarDias(dataLocal(agora), 1) : dataLocal(agora);
    const ocupado = pautas.rumorDoDia(dia);
    if (ocupado) throw new Error(`o dia ${dia.split("-").reverse().join("/")} já tem o rumor #${ocupado.id} (${ocupado.titulo}); é um por dia`);
    const obs = String(descricao ?? "").trim().slice(0, 1000);
    const titulo = limpar(obs ? obs.split("\n")[0] : `Rumor de ${host}`, 120);
    const r = db
      .prepare("INSERT INTO pautas (titulo, tema, descricao, sugerida_por, origem, tipo, dia, fonte_url, status) VALUES (?, 'mercado', ?, ?, ?, 'rumor', ?, ?, 'agendada')")
      .run(titulo, obs, limpar(sugerida_por, 40) || "Erick", limpar(origem, 20) || "front", dia, link);
    log(`pauta #${r.lastInsertRowid}: rumor de ${dia} (${link})`);
    return { pauta: pautas.get(r.lastInsertRowid), dia, adiado };
  },

  /** Ficha de rumor que chegou sem pauta (a busca automática da tarefa diária achou sozinha): registra. */
  registrarRumorDaBusca(f) {
    const dia = f.publicarEm;
    if (!dia || pautas.rumorDoDia(dia)) return null;
    const titulo = limpar(`${f.rumor?.clubeInteressado ?? "?"} quer ${f.jogador?.nome ?? "?"}`, 120);
    const r = db
      .prepare("INSERT INTO pautas (titulo, tema, descricao, sugerida_por, origem, tipo, dia, fonte_url, status) VALUES (?, 'mercado', ?, 'Claude', 'busca', 'rumor', ?, ?, 'em_producao')")
      .run(titulo, `Achado pela busca automática (${f.rumor?.fonte ?? "?"}, ${f.rumor?.estagio ?? "?"}).`, dia, f.rumor?.url ?? null);
    log(`pauta #${r.lastInsertRowid}: rumor de ${dia} registrado da busca automática`);
    return pautas.get(r.lastInsertRowid);
  },

  liberar(id) {
    const p = pautas.get(id);
    if (p?.status !== "agendada") throw new Error(`pauta ${id} não está agendada`);
    if (p.tipo === "rumor") throw new Error("rumor não volta para a fila: descarte se não for sair");
    pautas.atualizar(id, { status: "sugerida", semana: null, dia: null, tipo: "semana" });
  },

  descartar(id) {
    const p = pautas.get(id);
    if (!p || !["sugerida", "agendada"].includes(p.status)) throw new Error(`pauta ${id} não pode ser descartada`);
    pautas.atualizar(id, { status: "descartada", semana: null, dia: null });
  },

  editar(id, { titulo, tema, descricao }) {
    const t = limpar(titulo, 120);
    if (!t) throw new Error("a pauta precisa de um título");
    pautas.atualizar(id, { titulo: t, tema: TEMAS[tema] ? tema : "livre", descricao: String(descricao ?? "").trim().slice(0, 1000) });
  },

  atualizar(id, campos) {
    const chaves = Object.keys(campos);
    db.prepare(`UPDATE pautas SET ${chaves.map((k) => `${k} = ?`).join(", ")}, atualizado_em = datetime('now') WHERE id = ?`).run(
      ...chaves.map((k) => campos[k] ?? null),
      Number(id),
    );
  },
};

export const kv = {
  get: (k, padrao = null) => db.prepare("SELECT valor FROM kv WHERE chave = ?").get(k)?.valor ?? padrao,
  set: (k, v) => db.prepare("INSERT INTO kv (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(k, String(v)),
};

/** Na primeira vez (banco vazio), carrega cerebro/programacao-inicial.json. */
export function importarProgramacaoInicial() {
  if (pautas.contar() > 0 || !fs.existsSync(config.programacaoInicial)) return 0;
  const lista = JSON.parse(fs.readFileSync(config.programacaoInicial, "utf8"));
  for (const item of lista) {
    const p = pautas.sugerir({ ...item, origem: "importada" });
    if (item.semana) pautas.agendar(p.id, item.semana);
  }
  log(`programação inicial importada: ${lista.length} pautas`);
  return lista.length;
}
