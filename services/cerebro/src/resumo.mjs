import { montarAgenda } from "./agenda.mjs";
import { eventosEntre } from "./calendario.mjs";
import { config, log } from "./config.mjs";
import { kv } from "./db.mjs";
import { dataLocal, formatarDia, somarDias } from "./semanas.mjs";
import * as tg from "./telegram.mjs";
import { lerWorker } from "./worker.mjs";
import { resumoViews } from "./youtube.mjs";

const esc = (s) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
export const num = (n) => (n == null ? "—" : Number(n).toLocaleString("pt-BR"));

/** O estado do canal agora: o que sai hoje, o que espera você, o que deu erro, o que falta planejar. */
export function situacao(agora = new Date()) {
  const w = lerWorker();
  const hoje = dataLocal(agora);
  const amanha = somarDias(hoje, 1);
  const eventos = eventosEntre(hoje, somarDias(hoje, 6), w);
  const agenda = montarAgenda(agora);

  const emRevisao = w.shorts.filter((s) => s.status === "in_review");
  const longosRevisao = w.longos.filter((l) => l.status === "in_review");
  const erros = [
    ...w.shorts.filter((s) => s.status === "erro").map((s) => ({ id: s.id, msg: s.erro, tipo: "render" })),
    ...w.shorts.filter((s) => s.status === "rejected").map((s) => ({ id: s.id, msg: "marcado para refazer: edite a ficha", tipo: "refazer" })),
    ...w.shorts.filter((s) => s.ig_status === "erro").map((s) => ({ id: s.id, msg: s.ig_erro, tipo: "instagram" })),
    ...w.longos.filter((l) => l.status === "erro").map((l) => ({ id: `${l.semana}-longo`, msg: l.erro, tipo: "longo" })),
  ];
  const semPauta = agenda.semanas.slice(0, config.alertaSemanasSemPauta).filter((s) => !s.pauta && !s.fichasNoRepositorio);
  const fila = w.shorts.filter((s) => ["draft", "audio_ok", "rendered"].includes(s.status));

  return {
    hoje,
    amanha,
    eventos,
    emRevisao,
    longosRevisao,
    erros,
    semPauta,
    filaRender: fila.length,
    pausado: w.pausado,
    workerOk: w.ok,
    filaSugestoes: agenda.fila.length,
    rumorHoje: (agenda.rumores ?? []).find((r) => r.dia === hoje) ?? null,
    views: resumoViews(),
  };
}

/** Texto do resumo diário no Telegram. */
export function textoResumo(s = situacao()) {
  const linhasDia = (dia) =>
    (s.eventos[dia] ?? []).filter((e) => e.tipo === "short" || e.tipo === "longo").map((e) => `• ${e.hora} ${e.tipo === "longo" ? "🎞" : "📱"} ${esc(e.titulo)} <i>(${esc(e.rotulo)})</i>`);
  const hoje = linhasDia(s.hoje);
  const amanha = linhasDia(s.amanha);
  const v = s.views;
  const partes = [
    `☀️ <b>Bom dia! Resumo de ${formatarDia(s.hoje)}</b>`,
    "",
    `<b>Hoje</b>`,
    ...(hoje.length ? hoje : ["• nada publica hoje"]),
    ...(amanha.length ? ["", `<b>Amanhã</b>`, ...amanha] : []),
  ];
  const pend = [];
  if (s.emRevisao.length) pend.push(`👀 ${s.emRevisao.length} short(s) esperando aprovação no Telegram`);
  if (s.longosRevisao.length) pend.push(`🎞 vídeo longo esperando aprovação (${s.longosRevisao.map((l) => l.semana).join(", ")})`);
  if (s.erros.length) pend.push(`⚠️ ${s.erros.length} com erro ou para refazer: ${s.erros.slice(0, 4).map((e) => esc(e.id)).join(", ")}`);
  if (s.rumorHoje && !s.rumorHoje.fichaNoRepositorio)
    pend.push(`🗞 rumor de hoje (${esc(s.rumorHoje.pauta.titulo)}) ainda sem ficha: rode a tarefa de rumores`);
  for (const sem of s.semPauta) pend.push(`🧠 semana de ${formatarDia(sem.segunda)} sem pauta (rotação: ${esc(sem.temaDaRotacaoNome)})`);
  if (s.pausado) pend.push("⏸ render pausado (/retomar)");
  if (!s.workerOk) pend.push("⚠️ não consegui ler o banco do worker");
  if (pend.length) partes.push("", "<b>Pendências</b>", ...pend);
  if (v.configurado && v.canal) {
    const top = v.videos.filter((x) => x.ganho24h > 0).sort((a, b) => b.ganho24h - a.ganho24h)[0];
    partes.push(
      "",
      "<b>Views</b>",
      `• canal: ${num(v.canal.views)} no total${v.ganhoCanal24h != null ? ` · +${num(v.ganhoCanal24h)} em 24 h` : ""}${v.ganhoCanal7d != null ? ` · +${num(v.ganhoCanal7d)} em 7 dias` : ""}`,
      v.canal.inscritos != null ? `• inscritos: ${num(v.canal.inscritos)}${v.inscritos7d != null ? ` (${v.inscritos7d >= 0 ? "+" : ""}${num(v.inscritos7d)} em 7 dias)` : ""}` : "",
      top ? `• destaque 24 h: ${esc(top.titulo ?? top.ref)} (+${num(top.ganho24h)})` : "",
    );
  }
  const link = tg.linkPainel("/", "Abrir o painel");
  if (link) partes.push("", link);
  return partes.filter((l) => l !== "").join("\n").replace(/\n(<b>)/g, "\n\n$1");
}

/** Manda o resumo uma vez por dia, na RESUMO_HORA (Brasília). */
export async function talvezResumoDiario(agora = new Date()) {
  const hora = Number(config.resumoHora);
  if (config.resumoHora === "" || config.resumoHora === "off" || !Number.isInteger(hora)) return;
  const hoje = dataLocal(agora);
  if (kv.get("resumo_enviado") === hoje) return;
  const horaAgora = Number(new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", hour12: false, timeZone: "America/Sao_Paulo" }).format(agora));
  if (horaAgora < hora) return;
  kv.set("resumo_enviado", hoje);
  await tg.enviar(textoResumo());
  log("resumo diário enviado");
}
