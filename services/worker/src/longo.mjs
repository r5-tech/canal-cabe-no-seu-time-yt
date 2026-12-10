// Vídeo longo da semana: quando os shorts da semana estão todos aprovados, o worker monta o compilado
// horizontal (abertura, os jogadores do #10 ao #1 e o ranking final), manda uma prévia para aprovação
// no Telegram e agenda no YouTube para sexta às 18h (LONGO_DIA / LONGO_HORARIO).
import crypto from "node:crypto";
import fs from "node:fs";
import { dentroDaJanela, diaDoLongo, formatarLocal, horarioDoLongo } from "./agenda.mjs";
import { config, log } from "./config.mjs";
import { kv, lg, sh, movidoPara } from "./db.mjs";
import {
  caminhoCapitulos,
  caminhoPronto,
  caminhoProntoLongo,
  caminhoVideoLongo,
  duracaoSegundos,
  garantirThumb,
  gerarPrevia,
  gerarThumb,
  lerFicha,
  limparArquivosLongo,
  prepararLongo,
  renderizarLongo,
} from "./etapas.mjs";
import * as tg from "./telegram.mjs";
import * as yt from "./youtube.mjs";

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

/** Shorts aprovados (ou já agendados/publicados): a partir daí o longo pode ser montado. */
const LIBERADOS = ["approved", "scheduled", "published", "so_longo"];
/** Enquanto o longo está nesses estados, mudar uma ficha refaz o longo. */
const REFAZIVEIS = ["draft", "rendered", "in_review", "rejected", "erro"];
const PENDENTES_SHORT = ["draft", "audio_ok", "rendered"];

const hashSemana = (shorts) =>
  crypto
    .createHash("sha1")
    .update(shorts.map((s) => `${s.id}:${s.hash}`).sort().join("|"))
    .digest("hex");

const duracaoTexto = (seg) => `${Math.floor(seg / 60)}:${String(Math.round(seg % 60)).padStart(2, "0")}`;

/**
 * Cadastra o longo das semanas com todos os shorts aprovados e refaz o de semanas cujas fichas mudaram.
 * Semanas cuja data do longo já passou ficam de fora (não gera longo retroativo ao ligar o recurso).
 */
export function sincronizarLongos(agora = new Date()) {
  if (!config.longo) return;
  const semanas = [...new Set(sh.todos().map((s) => s.semana))];
  for (const semana of semanas) {
    const shorts = sh.daSemana(semana);
    if (shorts.length < 3 || !shorts.every((s) => LIBERADOS.includes(s.status))) continue;
    const hash = hashSemana(shorts);
    const atual = lg.get(semana);
    if (!atual) {
      const fimDoDia = new Date(`${diaDoLongo(semana)}T23:59:00${config.fusoOffset}`);
      if (fimDoDia < agora) continue;
      lg.inserir(semana, hash);
      log(`[${semana}-longo] os ${shorts.length} shorts estão aprovados: longo na fila`);
    } else if (atual.hash !== hash) {
      if (REFAZIVEIS.includes(atual.status)) {
        lg.atualizar(semana, { hash, status: "draft", tentativas: 0, erro: null });
        log(`[${semana}-longo] fichas mudaram, longo volta para a fila`);
      } else {
        lg.atualizar(semana, { hash });
      }
    }
  }
}

function legendaRevisao(semana, fichas, capitulos, dur, publishAt) {
  const m = yt.metadadosLongo(fichas, capitulos);
  const meta = 10 * 60;
  const avisoDur = dur < meta ? `⚠️ ${duracaoTexto(dur)} (abaixo de 10 min)` : `⏱ ${duracaoTexto(dur)}`;
  const cab = [
    `🎬 <b>Vídeo longo · ${esc(fichas[0].tema)}</b> (${semana})`,
    `${avisoDur} · sai em ${formatarLocal(publishAt)}`,
    "",
    `<b>Título:</b> ${esc(m.titulo)}`,
  ].join("\n");
  const caps = capitulos.map((c) => `${duracaoTexto(c.seg).padStart(5, "0")} ${esc(c.titulo)}`);
  const completo = `${cab}\n\n<b>Capítulos</b>\n${caps.join("\n")}`;
  return completo.replace(/<[^>]*>/g, "").length <= 1000 ? completo : cab;
}

/** Monta, renderiza e manda para revisão o próximo longo da fila. Retorna true se trabalhou. */
export async function processarLongo({ forcar = false } = {}) {
  if (!config.longo) return false;
  if (kv.get("pausado") === "1" && !forcar) return false;
  if (!forcar && !dentroDaJanela()) return false;
  // os shorts têm prioridade, e um Reel com horário chegando não pode esperar o render longo
  if (PENDENTES_SHORT.some((s) => sh.contar(s) > 0)) return false;
  if (config.instagram && sh.igEmBreve(2) > 0) return false;

  const e = lg.porStatus("draft", "rendered")[0];
  if (!e) return false;
  const { semana } = e;
  try {
    const shorts = sh.daSemana(semana);
    if (e.status === "draft" || !fs.existsSync(caminhoVideoLongo(semana))) {
      await prepararLongo(semana, shorts.length);
      const video = await renderizarLongo(semana);
      await gerarThumb(caminhoProntoLongo(semana), `${semana}-longo`);
      lg.atualizar(semana, { status: "rendered", video });
    }
    const thumb = await garantirThumb(caminhoProntoLongo(semana), `${semana}-longo`);
    const fichas = shorts.map((s) => lerFicha(fs.existsSync(caminhoPronto(s.id)) ? caminhoPronto(s.id) : s.arquivo));
    const capitulos = fs.existsSync(caminhoCapitulos(semana)) ? JSON.parse(fs.readFileSync(caminhoCapitulos(semana), "utf8")) : [];
    const publishAt = horarioDoLongo(semana, new Date(), movidoPara(`${semana}-longo`));
    let msg;
    if (config.dryRun) {
      const dur = await duracaoSegundos(caminhoVideoLongo(semana)).catch(() => 0);
      msg = await tg.enviarMensagem(legendaRevisao(semana, fichas, capitulos, dur, publishAt), { reply_markup: tg.botoesLongo(semana) });
    } else {
      const previa = await gerarPrevia(semana, config.previaMaxMb);
      const legenda = legendaRevisao(semana, fichas, capitulos, previa.dur, publishAt);
      msg =
        previa.mb <= 49
          ? await tg.enviarVideo(previa.arquivo, legenda, tg.botoesLongo(semana), { largura: 640, altura: 360, nome: `${semana}-longo.mp4` })
          : await tg.enviarMensagem(`${legenda}\n\n(prévia com ${previa.mb.toFixed(0)} MB não cabe no Telegram; o vídeo está em <code>${esc(caminhoVideoLongo(semana))}</code>)`, {
              reply_markup: tg.botoesLongo(semana),
            });
    }
    await tg.enviarFoto(thumb, `🖼 Capa do vídeo longo de <b>${semana}</b>`).catch((err) => log(`[${semana}-longo] aviso: capa não foi pro Telegram: ${err.message}`));
    lg.atualizar(semana, { status: "in_review", telegram_msg_id: msg?.message_id ?? null, tentativas: 0, erro: null });
    log(`[${semana}-longo] enviado para revisão`);
  } catch (err) {
    const tentativas = e.tentativas + 1;
    const falhou = tentativas >= config.maxTentativas;
    lg.atualizar(semana, { tentativas, erro: err.message.slice(0, 2000), ...(falhou ? { status: "erro" } : {}) });
    log(`[${semana}-longo] erro (tentativa ${tentativas}):`, err.message);
    if (falhou)
      await tg.enviarMensagem(
        `⚠️ Vídeo longo de <b>${semana}</b> falhou ${tentativas}x:\n<code>${esc(err.message.slice(0, 800))}</code>\nUse /longo_retentar ${semana}`,
      );
  }
  return true;
}

export async function aprovarLongo(semana, messageId, { via } = {}) {
  const e = lg.get(semana);
  if (!e || e.status !== "in_review") return `longo de ${semana} não está em revisão (${e?.status ?? "inexistente"})`;
  const publishAt = horarioDoLongo(semana, new Date(), movidoPara(`${semana}-longo`));
  lg.atualizar(semana, { status: "approved", publish_at: publishAt });
  const quando = formatarLocal(publishAt);
  if (messageId ?? e.telegram_msg_id) await tg.editarMensagem(messageId ?? e.telegram_msg_id, `✅ Vídeo longo de <b>${semana}</b> aprovado${via ? ` pelo ${via}` : ""} · publica em ${quando}`);
  log(`[${semana}-longo] aprovado para ${publishAt}`);
  return `✅ longo ${semana} · ${quando}`;
}

export async function rejeitarLongo(semana, messageId, { via, motivo } = {}) {
  const e = lg.get(semana);
  if (!e || e.status !== "in_review") return `longo de ${semana} não está em revisão (${e?.status ?? "inexistente"})`;
  lg.atualizar(semana, { status: "rejected" });
  if (messageId ?? e.telegram_msg_id)
    await tg.editarMensagem(
      messageId ?? e.telegram_msg_id,
      `🔁 Vídeo longo de <b>${semana}</b> para refazer${via ? ` (pelo ${via})` : ""}.${motivo ? `\n<i>${esc(motivo)}</i>\n` : ""} Ele volta sozinho quando uma ficha de <code>fichas/${semana}/</code> mudar, ou use /longo_retentar ${semana}.`,
    );
  return `🔁 longo de ${semana} marcado para refazer`;
}

/** Pronúncia ajustada no painel: o longo volta para a fila (abertura e ranking refazem só as falas afetadas). */
export async function refazerVozLongo(semana, { via, motivo } = {}) {
  const e = lg.get(semana);
  if (!e || !["in_review", "rejected", "erro"].includes(e.status)) return `longo de ${semana} não está em revisão (${e?.status ?? "inexistente"})`;
  lg.atualizar(semana, { status: "draft", tentativas: 0, erro: null });
  if (e.telegram_msg_id && e.status === "in_review")
    await tg.editarMensagem(
      e.telegram_msg_id,
      `🗣 Vídeo longo de <b>${semana}</b> voltou para a fila para refazer a voz${via ? ` (pelo ${via})` : ""}.${motivo ? `\n<i>${esc(motivo)}</i>` : ""}`,
    );
  log(`[${semana}-longo] de volta para a fila: refazer a voz${motivo ? ` (${motivo})` : ""}`);
  return `🗣 longo de ${semana} de volta para a fila: a voz é refeita e o vídeo novo volta para aprovação`;
}

/** Põe a thumb no longo já enviado; falha aqui não derruba o upload (reaplique com /thumb <semana>). */
async function aplicarThumbLongo(semana, youtubeId) {
  try {
    const thumb = await garantirThumb(caminhoProntoLongo(semana), `${semana}-longo`);
    await yt.definirThumb(youtubeId, thumb);
    return "🖼 capa aplicada";
  } catch (err) {
    log(`[${semana}-longo] aviso: thumb não aplicada: ${err.message}`);
    return `⚠️ capa não aplicada: ${esc(err.message.slice(0, 300))}\nDepois de resolver, use /thumb ${semana}`;
  }
}

/** /thumb <semana>: gera a capa do longo de novo e, se ele já subiu, reaplica no YouTube. */
export async function thumbLongo(semana) {
  const e = lg.get(semana);
  if (!e) return `longo: ainda não existe para ${semana}`;
  if (!fs.existsSync(caminhoProntoLongo(semana))) return `longo: ainda não foi montado (falta data/prontos/${semana}-longo.json)`;
  await gerarThumb(caminhoProntoLongo(semana), `${semana}-longo`);
  if (!e.youtube_id) return `🖼 capa do longo de ${semana} gerada; vai junto no upload`;
  return `Longo de ${semana}: ${await aplicarThumbLongo(semana, e.youtube_id)}`;
}

/** Sobe para o YouTube os longos aprovados (privado + publishAt). */
export async function publicarLongos() {
  for (const e of lg.porStatus("approved")) {
    try {
      let publishAt = e.publish_at;
      if (new Date(publishAt).getTime() < Date.now() + 15 * 60_000) publishAt = horarioDoLongo(e.semana, new Date(), movidoPara(`${e.semana}-longo`));
      const shorts = sh.daSemana(e.semana);
      const fichas = shorts.map((s) => lerFicha(s.arquivo));
      const capitulos = fs.existsSync(caminhoCapitulos(e.semana)) ? JSON.parse(fs.readFileSync(caminhoCapitulos(e.semana), "utf8")) : [];
      const m = yt.metadadosLongo(fichas, capitulos, shorts);
      const id = await yt.enviarLongo(e.video, m, e.semana, publishAt);
      lg.atualizar(e.semana, { status: "scheduled", youtube_id: id, publish_at: publishAt, erro: null });
      const capa = await aplicarThumbLongo(e.semana, id);
      await tg.enviarMensagem(`📅 Vídeo longo de <b>${e.semana}</b> no YouTube, publica em ${formatarLocal(publishAt)}\nhttps://youtu.be/${id}\n${capa}`);
    } catch (err) {
      lg.atualizar(e.semana, { erro: err.message.slice(0, 2000) });
      log(`[${e.semana}-longo] erro no upload:`, err.message);
      // um aviso por dia: o worker tenta de novo a cada minuto (cota do YouTube costuma voltar no dia seguinte)
      const hoje = new Date().toISOString().slice(0, 10);
      if (kv.get(`aviso_longo:${e.semana}`) !== hoje) {
        kv.set(`aviso_longo:${e.semana}`, hoje);
        await tg.enviarMensagem(`⚠️ Upload do longo de <b>${e.semana}</b> falhou (tento de novo sozinho):\n<code>${esc(err.message.slice(0, 800))}</code>`);
      }
      break;
    }
  }
}

export function marcarLongosPublicados() {
  for (const e of lg.porStatus("scheduled")) {
    if (new Date(e.publish_at).getTime() <= Date.now()) {
      lg.atualizar(e.semana, { status: "published" });
      log(`[${e.semana}-longo] publicado`);
    }
  }
  const limite = Date.now() - config.diasManterArquivos * 86_400_000;
  for (const e of lg.porStatus("published")) {
    if (e.video && new Date(e.publish_at).getTime() < limite) {
      limparArquivosLongo(e.semana);
      lg.atualizar(e.semana, { video: null });
    }
  }
}

const ROTULO = {
  draft: "📝 na fila",
  rendered: "🎞 renderizado",
  in_review: "👀 em revisão",
  approved: "✅ aprovado",
  scheduled: "📅 agendado",
  published: "📺 publicado",
  rejected: "🔁 para refazer",
  erro: "⚠️ erro",
};

/** Linha do /status e resposta do /longo. */
export function longoTexto(semana) {
  if (!config.longo) return "vídeo longo desligado (LONGO=0)";
  const linha = (e) =>
    `• ${e.semana}: ${ROTULO[e.status] ?? e.status}${e.publish_at ? ` · ${formatarLocal(e.publish_at)}` : ""}${e.youtube_id ? ` · https://youtu.be/${e.youtube_id}` : ""}`;
  if (semana) {
    const e = lg.get(semana);
    if (e) return `<b>Vídeo longo</b>\n${linha(e)}${e.erro ? `\n<code>${esc(e.erro.slice(0, 800))}</code>` : ""}`;
    const shorts = sh.daSemana(semana);
    const faltam = shorts.filter((s) => !LIBERADOS.includes(s.status)).length;
    const dia = diaDoLongo(semana).split("-").reverse().join("/");
    if (!shorts.length) return `nenhum short da semana ${semana}`;
    return faltam
      ? `Longo de ${semana} ainda não começou: faltam ${faltam} de ${shorts.length} shorts aprovados (sai ${dia})`
      : `Os ${shorts.length} shorts de ${semana} estão aprovados: o longo entra na fila no próximo ciclo (sai ${dia}, se der tempo de renderizar)`;
  }
  const ultimos = lg.todos().slice(-3);
  return `<b>Vídeo longo</b>\n${ultimos.length ? ultimos.map(linha).join("\n") : "nenhum ainda: sai quando os 10 shorts da semana forem aprovados"}`;
}

export function retentarLongo(semana) {
  const e = semana && lg.get(semana);
  if (!e) return "uso: /longo_retentar 2026-w49";
  lg.atualizar(semana, { status: "draft", tentativas: 0, erro: null });
  return `longo de ${semana} de volta para a fila (renderiza na próxima janela, ou agora com /render)`;
}
