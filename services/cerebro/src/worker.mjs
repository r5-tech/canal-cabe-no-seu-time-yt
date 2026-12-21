import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { config, log } from "./config.mjs";

/**
 * Leitura (só leitura) do banco do worker: estado de cada short e de cada vídeo longo.
 * O worker é o único que escreve lá; o painel só mostra.
 */
export function lerWorker() {
  const vazio = { shorts: [], longos: [], movidos: {}, ok: false };
  if (!fs.existsSync(config.workerDbPath)) return vazio;
  let wdb;
  try {
    wdb = new DatabaseSync(config.workerDbPath, { readOnly: true });
    const shorts = wdb.prepare("SELECT * FROM shorts ORDER BY semana, posicao DESC").all();
    let longos = [];
    try {
      longos = wdb.prepare("SELECT * FROM longos ORDER BY semana").all();
    } catch {
      /* worker antigo, sem a tabela */
    }
    const pausado = wdb.prepare("SELECT valor FROM kv WHERE chave = 'pausado'").get()?.valor === "1";
    // horários escolhidos à mão no painel: { "2026-w51-07": ISO, "2026-w51-longo": ISO }
    const movidos = Object.fromEntries(
      wdb.prepare("SELECT chave, valor FROM kv WHERE chave LIKE 'mover:%'").all().map((r) => [r.chave.slice(6), r.valor]),
    );
    return { shorts, longos, pausado, movidos, ok: true };
  } catch (e) {
    log("aviso: não consegui ler o banco do worker:", e.message);
    return vazio;
  } finally {
    wdb?.close();
  }
}

/** Rótulo e grupo de cada estado do worker, para o painel. */
export const ESTADO_SHORT = {
  draft: ["na fila", "fila"],
  audio_ok: ["voz pronta", "fila"],
  rendered: ["renderizado", "fila"],
  in_review: ["esperando você", "revisao"],
  approved: ["aprovado", "ok"],
  scheduled: ["agendado no YouTube", "ok"],
  published: ["publicado", "pub"],
  so_longo: ["só no longo", "ok"],
  rejected: ["para refazer", "erro"],
  erro: ["erro", "erro"],
  vencido: ["rumor vencido", "erro"],
};
