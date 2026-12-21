import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config, log } from "./config.mjs";
import { pautas } from "./db.mjs";
import { caminhoAvulso, caminhoRumor, fichasRumores } from "./fichas.mjs";
import { TEMAS, dataLocal, proximasSemanas, semanaDe, temaDaRotacao } from "./semanas.mjs";

const temFichas = (semana) => {
  const dir = path.join(config.fichasDir, semana);
  return fs.existsSync(dir) && fs.readdirSync(dir).some((n) => n.endsWith(".json"));
};

/** O short (avulso-<dia> ou rumor-<dia>) já saiu? (banco do worker, só leitura) */
function shortPublicado(id) {
  if (!fs.existsSync(config.workerDbPath)) return false;
  let wdb;
  try {
    wdb = new DatabaseSync(config.workerDbPath, { readOnly: true });
    return wdb.prepare("SELECT status FROM shorts WHERE id = ?").get(id)?.status === "published";
  } catch {
    return false;
  } finally {
    wdb?.close();
  }
}

/** Status dos shorts da semana no banco do worker (só leitura). */
function semanaPublicada(semana) {
  if (!fs.existsSync(config.workerDbPath)) return false;
  let wdb;
  try {
    wdb = new DatabaseSync(config.workerDbPath, { readOnly: true });
    const r = wdb
      .prepare("SELECT COUNT(*) AS total, SUM(status IN ('published', 'so_longo')) AS pub FROM shorts WHERE semana = ?")
      .get(semana);
    return r.total > 0 && r.pub === r.total;
  } catch (e) {
    log("aviso: não consegui ler o banco do worker:", e.message);
    return false;
  } finally {
    wdb?.close();
  }
}

/** Avança o status das pautas pelo que já aconteceu no repositório e no worker. */
export function sincronizarStatus() {
  // ficha de rumor sem pauta: a busca automática da tarefa diária achou sozinha
  for (const f of fichasRumores()) if (!f.erro && f.rumor && f.publicarEm) pautas.registrarRumorDaBusca(f);
  for (const p of pautas.porStatus("agendada", "em_producao")) {
    if (p.dia) {
      const rumor = p.tipo === "rumor";
      if (shortPublicado(`${rumor ? "rumor" : "avulso"}-${p.dia}`)) {
        pautas.atualizar(p.id, { status: "publicada" });
        log(`pauta #${p.id} publicada (${rumor ? "rumor" : "avulso"} de ${p.dia})`);
      } else if (p.status === "agendada" && fs.existsSync(rumor ? caminhoRumor(p.dia) : caminhoAvulso(p.dia))) {
        pautas.atualizar(p.id, { status: "em_producao" });
        log(`pauta #${p.id} em produção: ficha ${rumor ? "de rumor" : "avulsa"} de ${p.dia} no repositório`);
      }
      continue;
    }
    if (!p.semana) continue;
    if (semanaPublicada(p.semana)) {
      pautas.atualizar(p.id, { status: "publicada" });
      log(`pauta #${p.id} publicada (${p.semana})`);
    } else if (p.status === "agendada" && temFichas(p.semana)) {
      pautas.atualizar(p.id, { status: "em_producao" });
      log(`pauta #${p.id} em produção: fichas de ${p.semana} no repositório`);
    }
  }
}

const resumo = (p) =>
  p && {
    id: p.id,
    titulo: p.titulo,
    tema: p.tema,
    temaNome: TEMAS[p.tema] ?? p.tema,
    descricao: p.descricao,
    sugeridaPor: p.sugerida_por,
    status: p.status,
    ...(p.fonte_url ? { fonteUrl: p.fonte_url } : {}),
  };

/** A agenda das próximas semanas + a fila de sugestões, no formato que a tarefa semanal lê. */
export function montarAgenda(agora = new Date()) {
  const semanas = proximasSemanas(config.semanasAFrente, agora).map((s) => {
    const p = pautas.daSemana(s.semana);
    const rot = temaDaRotacao(s.segunda);
    return {
      semana: s.semana,
      segunda: s.segunda,
      videoLongo: s.sexta,
      fichasNoRepositorio: temFichas(s.semana),
      pauta: resumo(p) ?? null,
      temaDaRotacao: rot,
      temaDaRotacaoNome: TEMAS[rot],
    };
  });
  const fila = pautas.porStatus("sugerida").map((p) => ({ ...resumo(p), criadaEm: p.criado_em }));
  // pautas do dia (shorts avulsos) de hoje em diante que ainda não saíram
  const hoje = dataLocal(agora);
  const avulsos = pautas
    .comDia()
    .filter((p) => p.dia >= hoje && p.status !== "publicada")
    .map((p) => ({
      dia: p.dia,
      semana: semanaDe(p.dia),
      arquivo: `fichas/avulsos/${p.dia}.json`,
      fichaNoRepositorio: fs.existsSync(caminhoAvulso(p.dia)),
      pauta: resumo(p),
    }));
  // rumores (um por dia) de hoje em diante que ainda não saíram; a tarefa diária faz a ficha dos que não têm
  const rumores = pautas
    .rumores()
    .filter((p) => p.dia >= hoje && p.status !== "publicada")
    .map((p) => ({
      dia: p.dia,
      semana: semanaDe(p.dia),
      arquivo: `fichas/rumores/${p.dia}.json`,
      fichaNoRepositorio: fs.existsSync(caminhoRumor(p.dia)),
      origem: p.origem === "busca" ? "busca" : "erick",
      pauta: resumo(p),
    }));
  return {
    comoUsar:
      "Gerado pelo cérebro na VPS. Para a semana que você vai produzir: se 'pauta' existir, ela é o tema da semana. " +
      "Se for null, escolha pelo momento, priorizando a 'fila' (sugestões do Erick) e o 'temaDaRotacao'. " +
      "'avulsos': shorts de um dia só (pauta do dia); faça a ficha de cada um sem 'fichaNoRepositorio' no 'arquivo' indicado. " +
      "'rumores': shorts de rumor (um por dia), pedidos pelo Erick com o link da matéria em 'pauta.fonteUrl'; quem faz a ficha é a tarefa diária de rumores (cerebro/PROMPT-RUMOR.md), não a semanal.",
    semanas,
    fila,
    avulsos,
    rumores,
  };
}

/** Grava cerebro/agenda.json só quando o conteúdo muda (o timestamp acompanha a mudança). */
export function exportar(agora = new Date()) {
  const agenda = montarAgenda(agora);
  let anterior = null;
  try {
    anterior = JSON.parse(fs.readFileSync(config.agendaPath, "utf8"));
  } catch {
    /* primeira vez */
  }
  const { atualizadoEm: _, ...semData } = anterior ?? {};
  if (anterior && JSON.stringify(semData) === JSON.stringify(agenda)) return false;
  fs.mkdirSync(path.dirname(config.agendaPath), { recursive: true });
  const tmp = `${config.agendaPath}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ atualizadoEm: agora.toISOString(), ...agenda }, null, 2) + "\n");
  fs.renameSync(tmp, config.agendaPath);
  log("agenda.json atualizado");
  return true;
}
