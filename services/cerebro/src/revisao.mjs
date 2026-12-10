import fs from "node:fs";
import path from "node:path";
import { tokenApi } from "./auth.mjs";
import { config, log } from "./config.mjs";
import { db } from "./db.mjs";

/**
 * Aprovação pelo painel. Quem aprova de fato é o worker (é ele que escreve no banco dele, agenda no YouTube
 * e atualiza a mensagem do Telegram); o painel pede pela porta interna dele, com o token compartilhado.
 * Cada decisão fica registrada aqui, com o motivo do refazer.
 */
db.exec(`CREATE TABLE IF NOT EXISTS revisoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alvo TEXT NOT NULL,          -- 2026-w51-07 ou 2026-w51 (semana inteira / longo)
  acao TEXT NOT NULL,
  motivo TEXT,
  resultado TEXT,
  em TEXT NOT NULL DEFAULT (datetime('now'))
)`);

async function worker(caminho, corpo) {
  const r = await fetch(`${config.workerUrl}${caminho}`, {
    method: corpo ? "POST" : "GET",
    headers: { "x-painel-token": tokenApi(), ...(corpo ? { "content-type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) throw new Error("o worker recusou o token (reinicie o worker depois do painel)");
  if (!r.ok && !j.texto) throw new Error(j.erro ?? `worker respondeu ${r.status}`);
  return j;
}

/** { shorts, longos } em revisão, ou { erro } se o worker não responder. */
export async function pendentes() {
  try {
    return await worker("/pendentes");
  } catch (e) {
    return { shorts: [], longos: [], erro: e.cause?.code === "ECONNREFUSED" || /fetch failed/.test(e.message) ? "o worker não respondeu (está rodando a versão nova?)" : e.message };
  }
}

/** Move um short ("2026-w51-07") ou longo ("2026-w51-longo") para `quando` (ISO). Fica no histórico como "mover". */
export async function mover({ alvo, quando, trocar }) {
  const j = await worker("/mover", { alvo, quando, trocar: !!trocar });
  db.prepare("INSERT INTO revisoes (alvo, acao, motivo, resultado) VALUES (?, ?, ?, ?)").run(alvo, "mover", null, j.texto ?? null);
  log(`mover pelo painel: ${alvo} → ${quando}: ${j.texto}`);
  return j;
}

/** acao: aprovar | refazer | aprovar_semana | aprovar_longo | refazer_longo */
export async function revisar({ acao, id, semana, motivo }) {
  const j = await worker("/revisao", { acao, id, semana, motivo });
  db.prepare("INSERT INTO revisoes (alvo, acao, motivo, resultado) VALUES (?, ?, ?, ?)").run(id ?? semana, acao, motivo || null, j.texto ?? null);
  log(`revisão pelo painel: ${acao} ${id ?? semana} → ${j.texto}`);
  return j;
}

export const historicoRevisoes = (alvo) =>
  db.prepare("SELECT * FROM revisoes WHERE alvo = ? OR alvo = substr(?, 1, 8) ORDER BY id DESC LIMIT 20").all(alvo, alvo);
export const ultimasRevisoes = (n = 15) => db.prepare("SELECT * FROM revisoes ORDER BY id DESC LIMIT ?").all(n);

// ── mídia: os vídeos e capas que o worker gera em data/out ──
const OUT = () => path.join(config.dataDir, "out");
/** Caminho do arquivo pedido em /midia/..., ou null. Só nomes conhecidos, nada de caminho livre. */
export function arquivoMidia(nome) {
  const m = String(nome).match(/^(\d{4}-w\d{2}(?:-\d{2}|-longo)|avulso-\d{4}-\d{2}-\d{2})(\.mp4|\.thumb\.jpg|\.previa\.mp4)$/);
  if (!m) return null;
  const arq = path.join(OUT(), `${m[1]}${m[2]}`);
  return fs.existsSync(arq) ? arq : null;
}

/** Serve um arquivo com suporte a Range (o <video> do navegador pede em pedaços). */
export function servirArquivo(req, res, arq, cabecalhos = {}) {
  const tamanho = fs.statSync(arq).size;
  const tipo = arq.endsWith(".mp4") ? "video/mp4" : "image/jpeg";
  const base = { "content-type": tipo, "accept-ranges": "bytes", "cache-control": "private, max-age=300", ...cabecalhos };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (range && (range[1] || range[2])) {
    let ini = range[1] ? Number(range[1]) : tamanho - Number(range[2]);
    let fim = range[1] && range[2] ? Number(range[2]) : tamanho - 1;
    ini = Math.max(0, ini);
    fim = Math.min(fim, tamanho - 1);
    if (ini > fim) {
      res.writeHead(416, { "content-range": `bytes */${tamanho}` });
      return res.end();
    }
    res.writeHead(206, { ...base, "content-range": `bytes ${ini}-${fim}/${tamanho}`, "content-length": fim - ini + 1 });
    return fs.createReadStream(arq, { start: ini, end: fim }).pipe(res);
  }
  res.writeHead(200, { ...base, "content-length": tamanho });
  fs.createReadStream(arq).pipe(res);
}
