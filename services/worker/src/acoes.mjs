import fs from "node:fs";
import path from "node:path";
import { dentroDaJanela, diaDoShort, ehRumor, formatarLocal, horarioDoShort, proximoHorario } from "./agenda.mjs";
import { config, log } from "./config.mjs";
import { kv, movidoPara, rotulo, sh } from "./db.mjs";
import { caminhoPronto, caminhoVideo, duracaoSegundos, executar, garantirThumb, gerarThumb, hashArquivo, lerFicha, limparArquivos, preparar, renderizar } from "./etapas.mjs";
import * as tg from "./telegram.mjs";
import * as ig from "./instagram.mjs";
import * as yt from "./youtube.mjs";
import { aprovarLongo, longoTexto, retentarLongo, thumbLongo } from "./longo.mjs";
import { pedirArte } from "./arte.mjs";

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const escAttr = (s) => esc(s).replace(/"/g, "&quot;");

/** Tamanho que o Telegram conta: o texto visível, sem tags e com entidades desfeitas. */
const tamanhoVisivel = (html) =>
  [...html.replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot);/g, "x")].length;

/**
 * Monta a legenda sem passar de 1024 caracteres visíveis. Nunca corta no meio de uma tag:
 * vai incluindo as fontes inteiras enquanto couberem e avisa quantas ficaram de fora.
 */
function legendaQueCabe(cabecalho, linhas, limite = 1024) {
  let texto = cabecalho;
  for (let i = 0; i < linhas.length; i++) {
    const resto = linhas.length - i - 1;
    const candidato = `${texto}\n${linhas[i]}`;
    const comAviso = resto ? `${candidato}\n<i>+${resto} fonte(s)</i>` : candidato;
    if (tamanhoVisivel(comAviso) > limite) {
      const faltam = linhas.length - i;
      return `${texto}\n<i>+${faltam} fonte(s) na ficha</i>`;
    }
    texto = candidato;
  }
  return texto;
}

const PENDENTES =["draft", "audio_ok", "rendered"];

/** Arquivos fichas/<semana>/*.json, fichas/avulsos/*.json e fichas/rumores/*.json (a pasta "exemplo" fica de fora). */
function listarFichas() {
  if (!fs.existsSync(config.fichasDir)) return [];
  return fs
    .readdirSync(config.fichasDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && (/^\d{4}-w\d{2}$/.test(d.name) || d.name === "avulsos" || d.name === "rumores"))
    .flatMap((d) =>
      fs
        .readdirSync(path.join(config.fichasDir, d.name))
        .filter((n) => n.endsWith(".json"))
        .map((n) => path.join(config.fichasDir, d.name, n)),
    )
    .sort();
}

/** Lê fichas/: cadastra novas e reabre rejeitadas/erros cujo JSON mudou. */
export function sincronizar() {
  for (const arquivo of listarFichas()) {
    let f;
    try {
      f = lerFicha(arquivo);
    } catch (e) {
      log(`JSON inválido em ${arquivo}: ${e.message}`);
      continue;
    }
    if (!f.id || !f.semana || (!f.posicao && !f.avulso)) {
      log(`ficha sem id/semana/posicao: ${arquivo}`);
      continue;
    }
    const hash = hashArquivo(arquivo);
    const atual = sh.get(f.id);
    if (!atual) {
      sh.inserir(f, arquivo, hash);
      log(`[${f.id}] nova ficha na fila (${f.rumor ? `rumor de ${f.publicarEm}` : f.avulso ? `avulso de ${f.publicarEm}` : `#${f.posicao} de ${f.semana}`})`);
    } else if (atual.hash !== hash) {
      if (["rejected", "erro", "vencido", ...PENDENTES].includes(atual.status)) {
        sh.atualizar(f.id, { hash, arquivo, posicao: f.posicao ?? 0, status: "draft", tentativas: 0, erro: null });
        log(`[${f.id}] JSON alterado, volta para a fila`);
      } else {
        sh.atualizar(f.id, { hash });
      }
    }
  }
}

const pausado = () => kv.get("pausado") === "1";

/** Rumor sem horário possível no dia dele: vence (não passa sozinho para o dia seguinte). */
async function marcarVencido(e, motivo, messageId) {
  sh.atualizar(e.id, { status: "vencido", publish_at: null, ig_status: null });
  log(`[${e.id}] rumor vencido: ${motivo}`);
  const texto = `⌛ <b>Rumor</b> ${esc(e.id)} venceu: ${esc(motivo)}.\nPara sair em outro dia, mova pelo painel (📆) ou mude o <code>publicarEm</code> da ficha.`;
  const msg = messageId ?? (e.status === "in_review" ? e.telegram_msg_id : null);
  try {
    if (msg) await tg.editarLegenda(msg, texto);
    else await tg.enviarMensagem(texto);
  } catch (err) {
    log("aviso: Telegram:", err.message);
  }
}

/** A cada ciclo: rumores na fila ou em revisão que já não têm horário no dia deles vencem. */
export async function vencerRumores() {
  const ocupados = sh.publishAtsOcupados();
  for (const e of sh.todos().filter((x) => ehRumor(x) && [...PENDENTES, "in_review"].includes(x.status))) {
    let publicarEm;
    try {
      publicarEm = lerFicha(e.arquivo).publicarEm;
    } catch {
      continue;
    }
    if (!horarioDoShort({ ...e, publicarEm, moverPara: movidoPara(e.id) }, ocupados))
      await marcarVencido(e, `não há mais horário livre no dia até ${config.rumorAte}`);
  }
}

/** Quando a semana inteira está em revisão, manda um resumo com o botão de aprovar todos. */
async function talvezResumoDaSemana(semana) {
  const todos = sh.daSemana(semana);
  if (todos.some((s) => PENDENTES.includes(s.status))) return;
  const emRevisao = todos.filter((s) => s.status === "in_review");
  if (!emRevisao.length || kv.get(`resumo:${semana}`) === String(emRevisao.length)) return;
  const f = lerFicha(emRevisao[0].arquivo);
  // as capas da semana num álbum, do #10 ao #1, para conferir lado a lado
  try {
    const thumbs = [];
    for (const s of todos) thumbs.push(await garantirThumb(fs.existsSync(caminhoPronto(s.id)) ? caminhoPronto(s.id) : s.arquivo, s.id));
    await tg.enviarAlbum(thumbs, `🖼 <b>Capas da semana</b> (${semana}), do #${todos[0].posicao} ao #${todos.at(-1).posicao}`);
  } catch (err) {
    log(`[${semana}] aviso: álbum de capas não saiu: ${err.message}`);
  }
  const linhas = todos.map((s) => {
    const fi = lerFicha(s.arquivo);
    const dia = diaDoShort({ ...s, publicarEm: fi.publicarEm, moverPara: movidoPara(s.id) });
    const quando = dia ? `sai ${dia.slice(8, 10)}/${dia.slice(5, 7)}` : "só no longo";
    return `#${s.posicao} ${esc(fi.jogador.nome)} (${esc(fi.jogador.clube)}) · ${quando} · ${s.status === "in_review" ? "👀" : s.status}`;
  });
  const regra =
    config.publicacao === "diaria"
      ? "Aprovar agenda um short por dia, nas datas acima; quem está \"só no longo\" aparece só no vídeo de sexta."
      : "Aprovar agenda todos na segunda, do #10 ao #1.";
  await tg.enviarMensagem(
    `<b>Top 10 · ${esc(f.tema)}</b> (${semana})\n\n${linhas.join("\n")}\n\n${regra}`,
    { reply_markup: tg.botoesLote(semana, emRevisao.length) },
  );
  kv.set(`resumo:${semana}`, emRevisao.length);
}

/**
 * Pega o próximo short da fila e leva até a revisão no Telegram.
 * O rumor fura a fila: vai primeiro, mesmo fora da JANELA_RENDER e com a revisão cheia (só a pausa o segura).
 */
export async function processarProximo({ forcar = false } = {}) {
  if (pausado() && !forcar) return false;
  const rumor = PENDENTES.flatMap((s) => sh.porStatus(s))
    .filter(ehRumor)
    .sort((a, b) => a.id.localeCompare(b.id))[0];
  if (!rumor) {
    if (!forcar && !dentroDaJanela()) return false;
    if (sh.contar("in_review") >= config.maxEmRevisao) return false;
  }

  const e = rumor ?? PENDENTES.map((s) => sh.porStatus(s)[0]).filter(Boolean).sort((a, b) => a.semana.localeCompare(b.semana) || b.posicao - a.posicao)[0];
  if (!e) return false;

  try {
    if (e.status === "draft") {
      await preparar(e);
      sh.atualizar(e.id, { status: "audio_ok" });
    }
    if (["draft", "audio_ok"].includes(e.status) || !fs.existsSync(caminhoVideo(e.id))) {
      const video = await renderizar(e);
      await gerarThumb(caminhoPronto(e.id), e.id);
      sh.atualizar(e.id, { status: "rendered", video });
    }
    await garantirThumb(caminhoPronto(e.id), e.id);
    const atual = sh.get(e.id);
    const f = lerFicha(atual.arquivo);
    const m = yt.metadados(f);
    const dur = fs.existsSync(caminhoPronto(e.id)) ? lerFicha(caminhoPronto(e.id)).duracaoTotal : undefined;
    const avisoDur =
      dur === undefined
        ? ""
        : dur < config.duracaoMin || dur > config.duracaoMax
          ? `⚠️ ${dur.toFixed(1)} s (meta ${config.duracaoMin}–${config.duracaoMax} s)`
          : `⏱ ${dur.toFixed(1)} s`;
    const etiqueta = f.rumor
      ? `Rumor · ${f.rumor.estagio}${f.rumor.origem === "busca" ? " · busca automática" : ""}`
      : f.avulso
        ? "Avulso"
        : `#${f.posicao}`;
    const linhaRumor = f.rumor
      ? `\n🗞 <a href="${escAttr(f.rumor.url)}">${esc(f.rumor.fonte)}</a> · ${esc(f.rumor.clubeInteressado)} · comparado com ${esc(f.rumor.titularComparado)}`
      : "";
    const cabecalho = `<b>${esc(etiqueta)}</b> ${esc(f.jogador.nome)} · ${esc(f.tema)}${linhaRumor}\n${avisoDur}\n\n<b>Título:</b> ${esc(m.titulo)}\n\n<b>Fontes</b>`;
    const fontes = f.fontes.map((x) => `• <a href="${escAttr(x.url)}">${esc(x.titulo)}</a>`);
    const msg = await tg.enviarVideo(atual.video, legendaQueCabe(cabecalho, fontes), tg.botoesRevisao(atual.id));
    sh.atualizar(e.id, { status: "in_review", telegram_msg_id: msg.message_id, tentativas: 0, erro: null });
    log(`[${e.id}] enviado para revisão`);
    await talvezResumoDaSemana(e.semana);
  } catch (err) {
    const tentativas = e.tentativas + 1;
    const falhou = tentativas >= config.maxTentativas;
    sh.atualizar(e.id, { tentativas, erro: err.message.slice(0, 2000), ...(falhou ? { status: "erro" } : {}) });
    log(`[${e.id}] erro (tentativa ${tentativas}):`, err.message);
    if (falhou) await tg.enviarMensagem(`⚠️ <b>${esc(e.id)}</b> falhou ${tentativas}x:\n<code>${esc(err.message.slice(0, 800))}</code>`);
  }
  return true;
}

/** `via`: "painel" quando a aprovação veio do painel (aparece na mensagem do Telegram). */
export async function aprovar(id, messageId, { via } = {}) {
  const pelo = via ? ` pelo ${via}` : "";
  const e = sh.get(id);
  if (!e || e.status !== "in_review") return `${id} não está em revisão (${e?.status ?? "inexistente"})`;
  const { publicarEm } = lerFicha(e.arquivo);
  const publishAt = horarioDoShort({ ...e, publicarEm, moverPara: movidoPara(id) }, sh.publishAtsOcupados());
  if (!publishAt && ehRumor(e)) {
    await marcarVencido(e, `aprovado tarde: não há mais horário livre no dia até ${config.rumorAte}`, messageId ?? e.telegram_msg_id);
    return `⌛ rumor ${id} venceu (aprovado tarde)`;
  }
  if (!publishAt) {
    // modo diário: #5, #4 e #3 não viram short publicado, aparecem só no vídeo longo
    sh.atualizar(id, { status: "so_longo", publish_at: null, ig_status: null });
    if (messageId ?? e.telegram_msg_id) await tg.editarLegenda(messageId ?? e.telegram_msg_id, `✅ <b>${rotulo(e)}</b> ${esc(id)} aprovado${pelo} · só no vídeo longo`);
    log(`[${id}] aprovado (só no longo)`);
    return `✅ ${rotulo(e)} ${id} · só no longo`;
  }
  sh.atualizar(id, { status: "approved", publish_at: publishAt, ...(config.instagram ? { ig_status: "pendente", ig_tentativas: 0, ig_erro: null } : {}) });
  const quando = formatarLocal(publishAt);
  if (messageId ?? e.telegram_msg_id) await tg.editarLegenda(messageId ?? e.telegram_msg_id, `✅ <b>${rotulo(e)}</b> ${esc(id)} aprovado${pelo} · publica em ${quando}`);
  log(`[${id}] aprovado para ${publishAt}`);
  return `✅ ${rotulo(e)} ${id} · ${quando}`;
}

/** Aprova de uma vez todos os shorts da semana que estão em revisão. */
export async function aprovarSemana(semana, opts = {}) {
  const lista = sh.daSemana(semana).filter((s) => s.status === "in_review");
  if (!lista.length) return `nada em revisão na semana ${semana}`;
  const linhas = [];
  for (const s of lista) linhas.push(await aprovar(s.id, undefined, opts));
  return `<b>Semana ${semana} aprovada</b>\n${linhas.join("\n")}`;
}

/** `motivo`: o que refazer (vem do painel); `via`: "painel". */
export async function rejeitar(id, messageId, { via, motivo } = {}) {
  const e = sh.get(id);
  if (!e || e.status !== "in_review") return `${id} não está em revisão (${e?.status ?? "inexistente"})`;
  sh.atualizar(id, { status: "rejected" });
  kv.set(`resumo:${e.semana}`, "");
  const msg = messageId ?? (via ? e.telegram_msg_id : null);
  if (msg)
    await tg.editarLegenda(
      msg,
      `🔁 <b>${rotulo(e)}</b> ${esc(id)} para refazer${via ? ` (pelo ${via})` : ""}.${motivo ? `\n<i>${esc(motivo)}</i>\n` : " "}Edite <code>${esc(path.relative(config.repoDir, e.arquivo))}</code> que ele volta pra fila.`,
    );
  return `🔁 ${id} marcado para refazer`;
}

/**
 * Pronúncia ajustada no painel: o short volta para a fila sem mexer na ficha. O preparo refaz só as cenas
 * com os nomes que mudaram (o cache de cada cena leva as entradas do dicionário que ela usa) e renderiza de novo.
 */
export async function refazerVoz(id, { via, motivo } = {}) {
  const e = sh.get(id);
  if (!e || !["in_review", "rejected", "erro"].includes(e.status)) return `${id} não está em revisão (${e?.status ?? "inexistente"})`;
  sh.atualizar(id, { status: "draft", tentativas: 0, erro: null });
  kv.set(`resumo:${e.semana}`, "");
  if (e.telegram_msg_id && e.status === "in_review")
    await tg.editarLegenda(
      e.telegram_msg_id,
      `🗣 <b>${rotulo(e)}</b> ${esc(id)} voltou para a fila para refazer a voz${via ? ` (pelo ${via})` : ""}.${motivo ? `\n<i>${esc(motivo)}</i>` : ""}\nO vídeo novo chega aqui quando ficar pronto.`,
    );
  log(`[${id}] de volta para a fila: refazer a voz${motivo ? ` (${motivo})` : ""}`);
  return `🗣 ${id} de volta para a fila: a voz é refeita e o vídeo novo volta para aprovação`;
}

/** Sobe para o YouTube os aprovados (privado + publishAt). */
export async function publicarAprovados() {
  for (const e of sh.porStatus("approved")) {
    try {
      // horário pode ter ficado no passado (ex.: worker parado); reagenda
      let publishAt = e.publish_at;
      if (new Date(publishAt).getTime() < Date.now() + 15 * 60_000) {
        const ocupados = sh.publishAtsOcupados().filter((p) => p !== e.publish_at);
        if (ehRumor(e)) {
          // rumor: só no mesmo dia; sem horário, vence
          publishAt = horarioDoShort({ ...e, publicarEm: lerFicha(e.arquivo).publicarEm, moverPara: null }, ocupados);
          if (!publishAt) {
            await marcarVencido(e, `o horário passou antes do upload e não há outro no dia até ${config.rumorAte}`);
            continue;
          }
        } else publishAt = proximoHorario(ocupados);
      }
      const id = await yt.enviar(e.video, lerFicha(e.arquivo), publishAt);
      sh.atualizar(e.id, { status: "scheduled", youtube_id: id, publish_at: publishAt, erro: null });
      const capa = await aplicarThumb(e, id);
      await tg.enviarMensagem(
        `📅 <b>${rotulo(e)}</b> ${esc(e.id)} no YouTube, publica em ${formatarLocal(publishAt)}\nhttps://youtu.be/${id}\n${capa}${config.instagram ? "\n📸 Instagram sai no mesmo horário" : ""}`,
      );
    } catch (err) {
      sh.atualizar(e.id, { erro: err.message.slice(0, 2000) });
      log(`[${e.id}] erro no upload:`, err.message);
      await tg.enviarMensagem(`⚠️ Upload de <b>${esc(e.id)}</b> falhou:\n<code>${esc(err.message.slice(0, 800))}</code>`);
      break; // provavelmente credencial/cota: não insiste nos outros agora
    }
  }
}

/**
 * Põe a thumb no vídeo já enviado. Falha aqui não derruba o upload: o vídeo fica agendado
 * e a capa pode ser reaplicada com /thumb. Devolve a linha para o Telegram.
 */
async function aplicarThumb(e, youtubeId) {
  try {
    const thumb = await garantirThumb(fs.existsSync(caminhoPronto(e.id)) ? caminhoPronto(e.id) : e.arquivo, e.id);
    await yt.definirThumb(youtubeId, thumb);
    return "🖼 capa aplicada";
  } catch (err) {
    log(`[${e.id}] aviso: thumb não aplicada: ${err.message}`);
    return `⚠️ capa não aplicada: ${esc(err.message.slice(0, 300))}\nDepois de resolver, use /thumb ${esc(e.id)}`;
  }
}

/** Gera a capa de novo e, se o vídeo já subiu, reaplica no YouTube. */
export async function reaplicarThumbShort(e) {
  await gerarThumb(fs.existsSync(caminhoPronto(e.id)) ? caminhoPronto(e.id) : e.arquivo, e.id);
  if (!e.youtube_id) return `${rotulo(e)} ${esc(e.id)}: 🖼 capa gerada; vai junto no upload`;
  return `${rotulo(e)} ${esc(e.id)}: ${await aplicarThumb(e, e.youtube_id)}`;
}

/**
 * /thumb 2026-w49-07: um short. /thumb 2026-w49: os shorts da semana e o vídeo longo
 * (serve para pôr capa no que já subiu antes de a thumb existir).
 */
async function reaplicarThumb(arg) {
  if (!arg) return "uso: /thumb 2026-w49-07 (um short) ou /thumb 2026-w49 (a semana toda, com o longo)";
  if (/^\d{4}-w\d{2}$/.test(arg)) {
    const shorts = sh.daSemana(arg);
    if (!shorts.length) return `nenhum short da semana ${esc(arg)}`;
    const linhas = [];
    for (const e of shorts) linhas.push(await reaplicarThumbShort(e));
    if (config.longo) linhas.push(await thumbLongo(arg));
    return `<b>Capas de ${esc(arg)}</b>\n${linhas.join("\n")}`;
  }
  const e = sh.get(arg);
  return e ? reaplicarThumbShort(e) : `não achei o short ${esc(arg)}`;
}

/** Publica no Instagram os Reels cujo horário chegou (o YouTube publica sozinho; o Instagram, não). */
export async function publicarInstagram() {
  if (!config.instagram) return;
  try {
    await ig.renovarTokenSeNecessario();
  } catch (e) {
    log(e.message);
    if (kv.get("ig_aviso_token") !== new Date().toISOString().slice(0, 10)) {
      kv.set("ig_aviso_token", new Date().toISOString().slice(0, 10));
      await tg.enviarMensagem(`⚠️ ${esc(e.message)}
Gere um token novo e coloque em IG_TOKEN no .env.`);
    }
  }
  for (const e of sh.igParaPublicar()) {
    try {
      const id = await ig.publicarReel(e.video, lerFicha(e.arquivo));
      sh.atualizar(e.id, { ig_status: "publicado", ig_media_id: id, ig_erro: null });
      await tg.enviarMensagem(`📸 <b>${rotulo(e)}</b> ${esc(e.id)} publicado no Instagram`);
      log(`[${e.id}] publicado no Instagram (${id})`);
    } catch (err) {
      const t = (e.ig_tentativas ?? 0) + 1;
      const falhou = t >= config.maxTentativas;
      sh.atualizar(e.id, { ig_tentativas: t, ig_erro: err.message.slice(0, 2000), ...(falhou ? { ig_status: "erro" } : {}) });
      log(`[${e.id}] erro no Instagram (tentativa ${t}):`, err.message);
      if (falhou)
        await tg.enviarMensagem(
          `⚠️ Instagram de <b>${esc(e.id)}</b> falhou ${t}x:\n<code>${esc(err.message.slice(0, 800))}</code>\nUse /ig_retentar ${esc(e.id)}`,
        );
      break; // provavelmente token/limite: não insiste nos outros agora
    }
  }
}

export function marcarPublicados() {
  for (const e of sh.porStatus("scheduled")) {
    if (new Date(e.publish_at).getTime() <= Date.now()) {
      sh.atualizar(e.id, { status: "published" });
      log(`[${e.id}] publicado`);
    }
  }
  const limite = Date.now() - config.diasManterArquivos * 86_400_000;
  for (const e of sh.porStatus("published")) {
    if (e.video && new Date(e.publish_at).getTime() < limite && e.ig_status !== "pendente") {
      limparArquivos(e);
      sh.atualizar(e.id, { video: null });
    }
  }
}

export function statusTexto() {
  const n = (s) => sh.contar(s);
  const prox = sh
    .todos()
    .filter((e) => ["approved", "scheduled"].includes(e.status))
    .sort((a, b) => a.publish_at.localeCompare(b.publish_at))
    .slice(0, 10)
    .map((e) => `• ${rotulo(e)} ${e.id} → ${formatarLocal(e.publish_at)}`)
    .join("\n");
  return [
    `<b>Fila</b>${pausado() ? " (⏸ pausada)" : ""}`,
    `📝 na fila: ${PENDENTES.reduce((a, s) => a + n(s), 0)}`,
    `👀 em revisão: ${n("in_review")}`,
    `✅ aprovados: ${n("approved")} · 📅 agendados: ${n("scheduled")} · 📺 publicados: ${n("published")} · 🎞 só no longo: ${n("so_longo")}`,
    `🔁 para refazer: ${n("rejected")} · ⚠️ erro: ${n("erro")} · ⌛ rumores vencidos: ${n("vencido")}`,
    config.instagram
      ? `📸 Instagram: ${sh.todos().filter((e) => e.ig_status === "pendente").length} na fila · ${sh.todos().filter((e) => e.ig_status === "publicado").length} publicados · ${sh.todos().filter((e) => e.ig_status === "erro").length} com erro`
      : "",
    prox ? `\n<b>Próximas publicações</b>\n${prox}` : "",
    config.longo ? `\n${longoTexto()}` : "",
  ].join("\n");
}

/** Cérebro (services/cerebro): fila de pautas e agenda das próximas semanas. */
async function cerebro(caminho, corpo) {
  // token da API interna: o painel cria data/painel-api.token na primeira subida (o ./data é compartilhado)
  let token = "";
  try {
    token = fs.readFileSync(path.join(config.dataDir, "painel-api.token"), "utf8").trim();
  } catch {
    /* painel ainda não subiu: ele responde 401 e o comando avisa */
  }
  const r = await fetch(`${config.cerebroUrl}${caminho}`, {
    method: corpo ? "POST" : "GET",
    headers: { "x-painel-token": token, ...(corpo ? { "content-type": "application/json" } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    signal: AbortSignal.timeout(10_000),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.erro ?? `cérebro respondeu ${r.status}`);
  return j;
}

const diaMes = (ymd) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;

async function sugerirPauta(texto) {
  if (!texto) return "uso: /pauta Top 10 estrangeiros do futebol brasileiro que cabem no seu time";
  try {
    const p = await cerebro("/api/pautas", { titulo: texto, origem: "telegram" });
    return `🧠 Pauta #${p.id} na fila do cérebro:\n<b>${esc(p.titulo)}</b>\nAgende uma semana no front, ou deixe o cérebro de sábado escolher.`;
  } catch (e) {
    return `⚠️ Não consegui falar com o cérebro: ${esc(e.message)}`;
  }
}

/** /rumor <link> [observação]: rumor de hoje (ou de amanhã depois do RUMOR_CORTE) no cérebro. */
async function pedirRumor(texto) {
  const [url, ...resto] = texto.split(/\s+/).filter(Boolean);
  if (!url) return "uso: /rumor https://link-da-materia observação opcional\nEx.: /rumor https://ge.globo.com/... comparar com o lateral titular";
  try {
    const r = await cerebro("/api/rumores", { url, descricao: resto.join(" "), origem: "telegram" });
    const quando = `${r.dia.slice(8, 10)}/${r.dia.slice(5, 7)}`;
    return [
      `🗞 <b>Rumor #${r.pauta.id}</b> para ${r.adiado ? "amanhã" : "hoje"} (${quando}), às ${esc(config.horarioRumor)}`,
      r.adiado ? "<i>Depois do horário de corte, o rumor vai para o dia seguinte.</i>" : "",
      "A tarefa de rumores faz a ficha; o vídeo chega aqui para você aprovar.",
    ]
      .filter(Boolean)
      .join("\n");
  } catch (e) {
    return `⚠️ Rumor não registrado: ${esc(e.message)}`;
  }
}

async function agendaTexto() {
  try {
    const a = await cerebro("/api/agenda");
    const linhas = a.semanas.map(
      (s) => `• ${diaMes(s.segunda)}: ${s.pauta ? esc(s.pauta.titulo) : `<i>livre (rotação: ${esc(s.temaDaRotacaoNome)})</i>`}`,
    );
    return `<b>Agenda</b>\n${linhas.join("\n")}\n\n🧠 ${a.fila.length} pauta(s) na fila`;
  } catch (e) {
    return `⚠️ Não consegui falar com o cérebro: ${esc(e.message)}`;
  }
}

/**
 * Voz do canal: /voz deixa o bot esperando um áudio por 15 min (ou mande o áudio com a legenda /voz).
 * O áudio vira data/vozes/narrador.wav, que o serviço de voz lê a cada síntese: não precisa reiniciar.
 * A gravação anterior fica como narrador.wav.bak (fora do *.wav, para não entrar na assinatura da voz).
 */
const ESPERA_VOZ_MS = 15 * 60_000;
const VOZ_MIN_S = 10;
const VOZ_MAX_S = 60;

function pedirVoz() {
  kv.set("esperando_voz", Date.now());
  return [
    "🎙 <b>Mande agora a gravação da voz do canal</b> (mensagem de voz ou arquivo), nos próximos 15 min.",
    "",
    "• 15 a 30 s falando no ritmo do canal, com variação de tom e pelo menos uma pergunta (\"…cabe no seu time?\")",
    "• lugar silencioso, sem música e sem eco, celular a ~20 cm da boca",
    "• vale a mensagem de voz do próprio Telegram (segure o microfone)",
  ].join("\n");
}

export async function receberAudio(fileId, legenda, mime) {
  const esperando = Date.now() - Number(kv.get("esperando_voz", 0)) < ESPERA_VOZ_MS;
  if (!esperando && !legenda.startsWith("/voz")) return null; // áudio solto: ignora
  if (mime && !/^(audio|video)\//.test(mime) && !/ogg|wav|mpeg|mp4|m4a|aac|opus|flac|webm/.test(mime))
    return `⚠️ Esse arquivo não parece áudio (${esc(mime)}). Mande uma mensagem de voz ou um .wav/.m4a/.mp3.`;
  kv.set("esperando_voz", 0);
  const dir = path.join(config.dataDir, "vozes");
  const bruto = path.join(config.dataDir, "tmp", `voz-${Date.now()}`);
  const novo = path.join(dir, "narrador.novo.tmp");
  try {
    fs.mkdirSync(dir, { recursive: true });
    await tg.baixarArquivo(fileId, bruto);
    // mono, 24 kHz, PCM: o formato que o serviço de voz espera; a limpeza de ruído e volume é feita lá
    await executar("ffmpeg", ["-loglevel", "error", "-y", "-i", bruto, "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", "-f", "wav", novo]);
    const dur = await duracaoSegundos(novo);
    if (!(dur >= VOZ_MIN_S && dur <= VOZ_MAX_S)) {
      fs.rmSync(novo, { force: true });
      return `⚠️ A gravação tem ${dur.toFixed(1)} s; precisa ter de ${VOZ_MIN_S} a ${VOZ_MAX_S} s (o ideal é 15 a 30). Mande /voz e grave de novo.`;
    }
    const atual = path.join(dir, "narrador.wav");
    if (fs.existsSync(atual)) fs.copyFileSync(atual, path.join(dir, "narrador.wav.bak"));
    fs.renameSync(novo, atual);
    log(`voz do canal trocada (${dur.toFixed(1)} s)`);
    return [
      `✅ <b>Voz do canal atualizada</b> (${dur.toFixed(1)} s).`,
      "Os próximos shorts já saem com ela; os áudios em cache são refeitos no próximo preparo.",
      "A anterior ficou guardada como narrador.wav.bak.",
      "",
      "Se o .env da raiz na VPS tiver <code>TTS_MOTOR=kokoro</code>, tire essa linha e rode <code>docker compose up -d tts</code> para a voz clonada (Chatterbox) entrar.",
    ].join("\n");
  } catch (e) {
    fs.rmSync(novo, { force: true });
    return `⚠️ Não consegui salvar a voz: <code>${esc(e.message.slice(0, 500))}</code>`;
  } finally {
    fs.rmSync(bruto, { force: true });
  }
}

/** Textos prontos do painel (services/cerebro): /hoje, /views e /painel. */
async function doPainel(caminho) {
  try {
    const j = await cerebro(caminho);
    return j.texto ?? (j.url ? `🖥 Painel: ${j.url}` : "🖥 O painel ainda não tem endereço público: defina PAINEL_DOMINIO no .env da raiz e suba o Caddy (docker compose --profile publico up -d).");
  } catch (e) {
    return `⚠️ Não consegui falar com o painel: ${esc(e.message)}`;
  }
}

export async function comando(texto) {
  const [cmd, arg] = texto.split(/\s+/);
  switch (cmd) {
    case "/pauta":
      return sugerirPauta(texto.slice(cmd.length).trim());
    case "/rumor":
      return pedirRumor(texto.slice(cmd.length).trim());
    case "/agenda":
      return agendaTexto();
    case "/hoje":
      return doPainel("/api/hoje");
    case "/views":
      return doPainel("/api/views");
    case "/painel":
      return doPainel("/api/painel");
    case "/voz":
      return pedirVoz();
    case "/status":
    case "/start":
      return statusTexto();
    case "/fila":
      return (
        sh
          .todos()
          .filter((e) => !["published", "so_longo", "vencido"].includes(e.status))
          .map((e) => `${rotulo(e)} ${e.id}: ${e.status}${e.erro ? " ⚠️" : ""}`)
          .join("\n") || "fila vazia"
      );
    case "/pausar":
      kv.set("pausado", "1");
      return "⏸ render pausado";
    case "/retomar":
      kv.set("pausado", "0");
      return "▶️ render retomado";
    case "/render":
      kv.set("forcar", "1");
      return "🎬 vou renderizar a fila agora, fora da janela (shorts primeiro, depois o vídeo longo, se estiver na fila)";
    case "/aprovar_semana":
      return arg ? aprovarSemana(arg) : "uso: /aprovar_semana 2026-w48";
    case "/retentar": {
      const e = arg && sh.get(arg);
      if (!e) return "uso: /retentar 2026-w48-07";
      sh.atualizar(e.id, { status: "draft", tentativas: 0, erro: null });
      return `${e.id} de volta para a fila`;
    }
    case "/ig_retentar": {
      const e = arg && sh.get(arg);
      if (!e) return "uso: /ig_retentar 2026-w48-07";
      sh.atualizar(e.id, { ig_status: "pendente", ig_tentativas: 0, ig_erro: null });
      return `${e.id} volta para a fila do Instagram`;
    }
    case "/thumb":
      return reaplicarThumb(arg);
    case "/arte":
      return pedirArte(arg);
    case "/longo":
      return longoTexto(arg);
    case "/aprovar_longo":
      return arg ? aprovarLongo(arg) : "uso: /aprovar_longo 2026-w49";
    case "/longo_retentar":
      return retentarLongo(arg);
    case "/erro": {
      const e = arg && sh.get(arg);
      const txt = [e?.erro, e?.ig_erro && `Instagram: ${e.ig_erro}`].filter(Boolean).join("\n\n");
      return txt ? `<code>${esc(txt.slice(0, 3500))}</code>` : "sem erro registrado";
    }
    default:
      return "Comandos: /hoje · /views · /painel · /pauta sua ideia · /rumor link [obs] · /agenda · /voz (trocar a voz do canal) · /status /fila /render /pausar /retomar /aprovar_semana 2026-w48 /retentar 2026-w48-07 /ig_retentar 2026-w48-07 /erro 2026-w48-07 /thumb 2026-w48-07 /arte 2026-w48-07 (arte do jogador na capa) · vídeo longo: /longo [2026-w48] /aprovar_longo 2026-w48 /longo_retentar 2026-w48";
  }
}
