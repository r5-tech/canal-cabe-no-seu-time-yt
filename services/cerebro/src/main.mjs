import fs from "node:fs";
import http from "node:http";
import { exportar, montarAgenda, sincronizarStatus } from "./agenda.mjs";
import { config, log } from "./config.mjs";
import * as auth from "./auth.mjs";
import { importarProgramacaoInicial, pautas } from "./db.mjs";
import { ficha, fichasDaSemana } from "./fichas.mjs";
import { esc, paginaEditar, paginaEntrar, paginaPautas } from "./html.mjs";
import { paginaAgenda, paginaAprovar, paginaArte, paginaMover, paginaPautaDia, paginaFicha, paginaHoje, paginaProducao, paginaPronuncia, paginaSemana, paginaTelegram, paginaViews } from "./paginas.mjs";
import * as pron from "./pronuncia.mjs";
import { num, situacao, talvezResumoDiario, textoResumo } from "./resumo.mjs";
import * as tg from "./telegram.mjs";
import { urlPainel, verificarTunel } from "./tunel.mjs";
import { lerWorker } from "./worker.mjs";
import { coletarStats, resumoViews } from "./youtube.mjs";
import { acaoArte, arquivoPreviaArte, enviarFotoArte, estadoArte } from "./revisao.mjs";
import { arquivoMidia, historicoRevisoes, mover, pendentes, revisar, servirArquivo, ultimasRevisoes } from "./revisao.mjs";
import { eventosEntre } from "./calendario.mjs";
import { dataLocal, somarDias } from "./semanas.mjs";

const INTERVALO_MS = 60_000;

function ciclo() {
  try {
    sincronizarStatus();
    exportar();
  } catch (e) {
    log("erro no ciclo:", e.message);
  }
}

/** Tarefas que falam com a rede (views do YouTube, resumo no Telegram): não travam o ciclo das pautas. */
let ocupadoRede = false;
async function cicloRede() {
  if (ocupadoRede) return;
  ocupadoRede = true;
  try {
    await verificarTunel();
    await coletarStats();
    await talvezResumoDiario();
  } catch (e) {
    log("erro no ciclo de rede:", e.message);
  } finally {
    ocupadoRede = false;
  }
}

/** Views por ficha (id) ou semana (longo), para as páginas de produção. */
const statsPorRef = () => new Map(resumoViews().videos.map((v) => [v.ref, v]));

/** Texto do /views no Telegram. */
function textoViews() {
  const v = resumoViews();
  if (!v.configurado) return "📊 Views: o YouTube não está configurado no painel (YT_* em services/worker/.env).";
  if (!v.canal && !v.videos.length) return "📊 Views: ainda sem coleta. Ela roda a cada " + config.statsHoras + " h.";
  const top = v.videos.slice(0, 7).map((x) => `• ${esc(x.titulo ?? x.ref)}: <b>${num(x.views)}</b>${x.ganho24h ? ` (+${num(x.ganho24h)} em 24 h)` : ""}`);
  const sem = v.semanas.slice(0, 3).map((s) => `• ${s.semana}: ${num(s.total)} (shorts ${num(s.shorts)} · longo ${num(s.longo)})`);
  return [
    "📊 <b>Views</b>",
    v.canal ? `Canal: ${num(v.canal.views)} no total${v.ganhoCanal24h != null ? ` · +${num(v.ganhoCanal24h)} em 24 h` : ""}${v.ganhoCanal7d != null ? ` · +${num(v.ganhoCanal7d)} em 7 dias` : ""}` : "",
    v.canal?.inscritos != null ? `Inscritos: ${num(v.canal.inscritos)}` : "",
    "",
    "<b>Mais vistos</b>",
    ...top,
    sem.length ? "\n<b>Por semana</b>" : "",
    ...sem,
    tg.linkPainel("/views", "\nVer tudo no painel"),
  ]
    .filter(Boolean)
    .join("\n");
}

importarProgramacaoInicial();
ciclo();

if (process.argv.includes("--exportar")) process.exit(0);

const ultimaExportacao = () => {
  try {
    return JSON.parse(fs.readFileSync(config.agendaPath, "utf8")).atualizadoEm;
  } catch {
    return null;
  }
};

async function corpo(req) {
  let dados = "";
  for await (const parte of req) {
    dados += parte;
    if (dados.length > 20_000) throw new Error("corpo grande demais");
  }
  if ((req.headers["content-type"] ?? "").includes("application/json")) return dados ? JSON.parse(dados) : {};
  return Object.fromEntries(new URLSearchParams(dados));
}

/** Cabeçalhos de segurança: o painel pode estar aberto na internet. Nada de script; CSS inline. */
const SEGURANCA = {
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; media-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "same-origin",
  "x-robots-tag": "noindex, nofollow",
};
const enviar = (res, status, tipo, conteudo) => {
  res.writeHead(status, { "content-type": `${tipo}; charset=utf-8`, "cache-control": "no-store", ...SEGURANCA });
  res.end(conteudo);
};
const json = (res, status, obj) => enviar(res, status, "application/json", JSON.stringify(obj, null, 2));
const voltar = (res, destino, { msg, erro } = {}) => {
  const q = new URLSearchParams();
  if (msg) q.set("msg", msg);
  if (erro) q.set("erro", erro);
  res.writeHead(303, { location: `${destino}${q.size ? `${destino.includes("?") ? "&" : "?"}${q}` : ""}` });
  res.end();
};

/** Toda alteração já atualiza os status e o agenda.json (o push sai no próximo sincronizar-repo.sh). */
const aplicar = (fn) => {
  const r = fn();
  ciclo();
  return r;
};

/** Cada short do Aprovar ganha o que do dicionário a narração usa e os nomes próprios dela (🗣 no card). */
function comPronuncia(p) {
  let nomes;
  try {
    nomes = pron.ler();
  } catch {
    return p;
  }
  for (const s of p.shorts ?? []) {
    const f = ficha(s.id);
    if (f && !f.erro) s.pronuncia = pron.infoDoTexto((f.cenas ?? []).map((c) => c.narracao ?? "").join(" "), nomes);
  }
  return p;
}

/** Para onde um formulário de pronúncia pode voltar: só páginas conhecidas do painel. */
const voltarValido = (v) => (/^\/(aprovar|pronuncia|ficha\/(\d{4}-w\d{2}-\d{2}|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})|semana\/\d{4}-w\d{2})$/.test(String(v ?? "")) ? v : null);

/** O último 🔊 ouvir (?ouvir=...), se o arquivo ainda existe. */
const testeDaUrl = (url) => {
  const n = url.searchParams.get("ouvir");
  return n && pron.arquivoTeste(n) ? { nome: n } : null;
};

/** Prévia da voz da ficha: narração marcada por cena, nomes, áudios já gerados e o último teste. */
function vozDaFicha(f, url) {
  if (f.erro) return null;
  try {
    const nomes = pron.ler();
    const narr = (f.cenas ?? []).map((c) => c.narracao ?? "");
    const audios = new Set(narr.map((_, i) => `cena-${String(i + 1).padStart(2, "0")}`).filter((c) => pron.arquivoCena(f.id, c)));
    return { info: pron.infoDoTexto(narr.join(" "), nomes), partes: narr.map((t) => pron.marcarTexto(t, nomes)), audios, gemini: pron.cenasGemini(f.id, narr, nomes), teste: testeDaUrl(url) };
  } catch (e) {
    log("prévia da voz:", e.message);
    return null;
  }
}

/** Os nomes de todas as fichas da semana. */
function vozDaSemana(sem, url) {
  try {
    const nomes = pron.ler();
    const porFicha = fichasDaSemana(sem)
      .filter((f) => !f.erro)
      .map((f) => ({ f, info: pron.infoDoTexto((f.cenas ?? []).map((c) => c.narracao ?? "").join(" "), nomes) }));
    return { porFicha, teste: testeDaUrl(url) };
  } catch (e) {
    log("pronúncia da semana:", e.message);
    return null;
  }
}

const RE_ID_SHORT = "(\\d{4}-w\\d{2}-\\d{2}|(?:avulso|rumor)-\\d{4}-\\d{2}-\\d{2})";
const RE_ARTE = new RegExp(`^/arte/${RE_ID_SHORT}$`);
const RE_ARTE_FOTO = new RegExp(`^/arte/${RE_ID_SHORT}/foto$`);
const RE_ARTE_ACAO = new RegExp(`^/arte/${RE_ID_SHORT}/acao$`);

/** A foto de um formulário multipart/form-data (campo "foto"), sem dependências. */
async function lerFoto(req, max = 15 * 1024 * 1024) {
  const m = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(req.headers["content-type"] ?? "");
  if (!m) throw new Error("envio inválido (o formulário precisa ser multipart)");
  const fronteira = Buffer.from(`--${m[1] ?? m[2]}`);
  const partes = [];
  let tam = 0;
  for await (const p of req) {
    tam += p.length;
    if (tam > max + 64 * 1024) throw new Error("foto grande demais (máx. 15 MB)");
    partes.push(p);
  }
  const corpo = Buffer.concat(partes);
  for (let i = corpo.indexOf(fronteira); i !== -1; ) {
    const ini = i + fronteira.length;
    const prox = corpo.indexOf(fronteira, ini);
    if (prox === -1) break;
    const parte = corpo.subarray(ini, prox);
    const sep = parte.indexOf("\r\n\r\n");
    if (sep !== -1 && /name="foto"/.test(parte.subarray(0, sep).toString("utf8"))) return parte.subarray(sep + 4, parte.length - 2); // tira o \r\n antes da fronteira
    i = prox;
  }
  throw new Error("nenhuma foto no envio");
}

/** Versão (mtime) da capa em data/out, para a página de arte não mostrar a capa antiga do cache. */
const versaoCapa = (id) => {
  const arq = arquivoMidia(`${id}.thumb.jpg`);
  return arq ? Math.round(fs.statSync(arq).mtimeMs) : null;
};

const RE_MOVER = /^\/mover\/(\d{4}-w\d{2}-(?:\d{2}|longo)|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})$/;

/** Evento atual do alvo e os próximos 28 dias com o que tem em cada um (para a página de mover). */
function dadosMover(alvo) {
  const hoje = dataLocal();
  const todos = eventosEntre(somarDias(hoje, -7), somarDias(hoje, 180));
  const ev = Object.values(todos).flat().find((e) => e.alvo === alvo) ?? null;
  const dias = Array.from({ length: 28 }, (_, i) => somarDias(hoje, i)).map((d) => [d, todos[d] ?? []]);
  return [ev, dias];
}

async function rotear(req, res) {
  const url = new URL(req.url, "http://cerebro");
  const flash = { msg: url.searchParams.get("msg"), erro: url.searchParams.get("erro") };
  const m = (re) => url.pathname.match(re);
  let rota;

  if (url.pathname === "/saude") return json(res, 200, { ok: true });
  if (req.method === "POST" && auth.origemEstranha(req)) return enviar(res, 403, "text/plain", "origem não permitida");

  // ── login ──
  if (url.pathname === "/entrar" || url.pathname === "/entrar/codigo") {
    const tela = (extra) =>
      enviar(res, 200, "text/html", paginaEntrar({ senha: auth.senhaConfigurada(), telegram: tg.telegramConfigurado(), ...extra }));
    if (!auth.loginPossivel()) return tela({ erro: "Login indisponível: configure o Telegram (TELEGRAM_TOKEN e TELEGRAM_CHAT_ID) ou PAINEL_SENHA." });
    if (req.method === "GET") return tela({ etapa: url.pathname === "/entrar/codigo" ? "codigo" : "inicio" });
    const dados = await corpo(req);
    if (url.pathname === "/entrar") {
      const r = await auth.pedirCodigo(req, res, dados.senha);
      if (r.erro) return tela({ erro: r.erro });
      return voltar(res, r.entrou ? "/" : "/entrar/codigo");
    }
    const r = await auth.conferirCodigo(req, res, dados.codigo);
    return r.erro ? tela({ etapa: "codigo", erro: r.erro }) : voltar(res, "/");
  }
  if (req.method === "POST" && url.pathname === "/sair") {
    auth.sair(req, res);
    return voltar(res, "/entrar");
  }

  // ── daqui para baixo, só com sessão ──
  // a API interna (o worker) entra com o token de data/painel-api.token; o navegador, com a sessão
  const apiInterna = url.pathname.startsWith("/api/") && auth.tokenApiValido(req);
  if (auth.authLigada() && !apiInterna && !auth.sessaoValida(req)) {
    if (url.pathname.startsWith("/api/")) return json(res, 401, { erro: "não autenticado" });
    return voltar(res, "/entrar");
  }
  if (req.method === "POST" && url.pathname === "/sair-de-todos") {
    auth.sairDeTodas();
    auth.sair(req, res);
    return voltar(res, "/entrar");
  }

  if (req.method === "GET") {
    const html = (h) => enviar(res, 200, "text/html", h);
    if (url.pathname === "/") return html(paginaHoje(situacao(), montarAgenda(), flash));
    if (url.pathname === "/agenda") return html(paginaAgenda(url.searchParams.get("mes"), flash));
    if (url.pathname === "/pauta-do-dia") {
      const dia = url.searchParams.get("dia");
      return html(paginaPautaDia(dia, /^\d{4}-\d{2}-\d{2}$/.test(dia ?? "") ? pautas.doDia(dia) : null, flash));
    }
    if ((rota = m(RE_MOVER))) return html(paginaMover(rota[1], ...dadosMover(rota[1]), flash));
    if (url.pathname === "/pautas") return html(paginaPautas({ ...montarAgenda(), atualizadoEm: ultimaExportacao() }, pautas.historico(), flash));
    if (url.pathname === "/producao") return html(paginaProducao(lerWorker(), pautas));
    if (url.pathname === "/views") return html(paginaViews(resumoViews(), flash));
    if (url.pathname === "/aprovar") return html(paginaAprovar(comPronuncia(await pendentes()), ultimasRevisoes(), flash));
    if (url.pathname === "/pronuncia") {
      let nomes = [];
      try {
        nomes = pron.ler();
      } catch (e) {
        flash.erro = e.message;
      }
      const g = url.searchParams.get("g");
      const ouvir = url.searchParams.get("ouvir");
      const teste = ouvir && g && pron.arquivoTeste(ouvir) ? { grafia: g, nome: ouvir, frase: pron.fraseTeste(g) } : null;
      return html(paginaPronuncia(nomes, flash, { teste, editar: url.searchParams.get("editar"), busca: url.searchParams.get("busca") }));
    }
    if ((rota = m(/^\/audio\/([\w-]+)\/(cena-\d{2})\.wav$/))) {
      const arq = pron.arquivoCena(rota[1], rota[2]);
      if (!arq) return enviar(res, 404, "text/plain", "não encontrado");
      return servirArquivo(req, res, arq, SEGURANCA);
    }
    if ((rota = m(/^\/audio-gemini\/([\w-]+)\/([\w.-]+\.wav)$/))) {
      const arq = pron.arquivoComparacao(rota[1], rota[2]);
      if (!arq) return enviar(res, 404, "text/plain", "não encontrado");
      return servirArquivo(req, res, arq, SEGURANCA);
    }
    if ((rota = m(/^\/pronuncia\/teste\/([0-9a-f]{16})\.wav$/))) {
      const arq = pron.arquivoTeste(rota[1]);
      if (!arq) return enviar(res, 404, "text/plain", "não encontrado");
      return servirArquivo(req, res, arq, SEGURANCA);
    }
    if ((rota = m(/^\/midia\/([\w.-]+)$/))) {
      const arq = arquivoMidia(rota[1]);
      if (!arq) return enviar(res, 404, "text/plain", "não encontrado");
      return servirArquivo(req, res, arq, SEGURANCA);
    }
    if ((rota = m(RE_ARTE))) return html(paginaArte(rota[1], await estadoArte(rota[1]), versaoCapa(rota[1]), flash));
    if ((rota = m(/^\/arte-previa\/([\w-]+)\.jpg$/))) {
      const arq = arquivoPreviaArte(rota[1]);
      if (!arq) return enviar(res, 404, "text/plain", "não encontrado");
      return servirArquivo(req, res, arq, SEGURANCA);
    }
    if (url.pathname === "/telegram") return html(paginaTelegram(flash, auth.sessoesAtivas()));
    if ((rota = m(/^\/semana\/(\d{4}-w\d{2})$/))) return html(paginaSemana(rota[1], lerWorker(), pautas.daSemana(rota[1]), statsPorRef(), vozDaSemana(rota[1], url), flash));
    if ((rota = m(/^\/ficha\/(\d{4}-w\d{2}-\d{2}|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})(\.json)?$/))) {
      const f = ficha(rota[1]);
      if (!f) return voltar(res, "/producao", { erro: "ficha não encontrada" });
      if (rota[2]) return enviar(res, 200, "application/json", fs.readFileSync(f.arquivo, "utf8"));
      return html(paginaFicha(f, lerWorker().shorts.find((s) => s.id === f.id), statsPorRef().get(f.id), historicoRevisoes(f.id), vozDaFicha(f, url), flash));
    }
    if ((rota = m(/^\/pauta\/(\d+)$/))) {
      const p = pautas.get(rota[1]);
      if (!p) return voltar(res, "/pautas", { erro: "pauta não encontrada" });
      return html(paginaEditar(p, flash));
    }
  }
  if (req.method === "GET" && url.pathname === "/api/agenda") return json(res, 200, montarAgenda());
  // textos prontos (HTML do Telegram) para os comandos /hoje e /views do worker
  if (req.method === "GET" && url.pathname === "/api/hoje") return json(res, 200, { texto: textoResumo() });
  if (req.method === "GET" && url.pathname === "/api/views") return json(res, 200, { texto: textoViews() });
  if (req.method === "GET" && url.pathname === "/api/painel") return json(res, 200, { url: urlPainel() || null });

  if (req.method !== "POST") return enviar(res, 404, "text/plain", "não encontrado");
  // a foto da arte chega em multipart (binário): lida antes do corpo de formulário comum
  if ((rota = m(RE_ARTE_FOTO))) {
    const id = rota[1];
    try {
      const foto = await lerFoto(req);
      if (!foto.length) throw new Error("escolha uma foto");
      const r = await enviarFotoArte(id, foto);
      return voltar(res, `/arte/${id}`, r.ok ? { msg: r.texto } : { erro: r.texto });
    } catch (e) {
      return voltar(res, `/arte/${id}`, { erro: e.message });
    }
  }
  const dados = await corpo(req);
  if ((rota = m(RE_ARTE_ACAO))) {
    const id = rota[1];
    if (!["usar", "outra", "sem", "tirar"].includes(dados.acao)) return voltar(res, `/arte/${id}`, { erro: "ação inválida" });
    try {
      const r = await acaoArte(id, dados.acao);
      return voltar(res, `/arte/${id}`, r.ok ? { msg: r.texto } : { erro: r.texto });
    } catch (e) {
      return voltar(res, `/arte/${id}`, { erro: e.message });
    }
  }

  // API usada pelo worker (/rumor no Telegram): rumor de hoje (ou de amanhã depois do RUMOR_CORTE)
  if (url.pathname === "/api/rumores") {
    try {
      const r = aplicar(() => pautas.rumor({ url: dados.url, descricao: dados.descricao, origem: dados.origem ?? "api" }));
      return json(res, 201, r);
    } catch (e) {
      return json(res, 400, { erro: e.message });
    }
  }

  // API usada pelo worker (/pauta no Telegram)
  if (url.pathname === "/api/pautas") {
    try {
      const p = aplicar(() => pautas.sugerir({ ...dados, origem: dados.origem ?? "api" }));
      return json(res, 201, p);
    } catch (e) {
      return json(res, 400, { erro: e.message });
    }
  }

  if ((rota = m(RE_MOVER))) {
    const alvo = rota[1];
    const { dia, hora, trocar } = dados;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia ?? "") || !/^\d{2}:\d{2}$/.test(hora ?? "")) return voltar(res, `/mover/${alvo}`, { erro: "escolha dia e hora" });
    try {
      const quando = new Date(`${dia}T${hora}:00${config.fusoOffset}`).toISOString();
      const r = await mover({ alvo, quando, trocar: trocar === "1" });
      return r.ok ? voltar(res, `/agenda?mes=${dia.slice(0, 7)}`, { msg: r.texto }) : voltar(res, `/mover/${alvo}`, { erro: r.texto });
    } catch (e) {
      return voltar(res, `/mover/${alvo}`, { erro: e.message });
    }
  }
  if (url.pathname === "/pronuncia/salvar") {
    const voltarPara = voltarValido(dados.voltar) ?? "/pronuncia";
    try {
      const texto = pron.salvar(dados);
      if (dados.refazer !== "1" || !(dados.id || dados.semana)) return voltar(res, voltarPara, { msg: texto });
      const acao = dados.id ? "refazer_voz" : "refazer_voz_longo";
      try {
        const r = await revisar({ acao, id: dados.id || undefined, semana: dados.semana || undefined, motivo: `pronúncia: ${String(dados.grafia).trim()} → ${String(dados.fala).trim()}` });
        return voltar(res, voltarPara, r.ok ? { msg: `${texto}. ${r.texto}` } : { msg: texto, erro: r.texto });
      } catch (e) {
        return voltar(res, voltarPara, { msg: texto, erro: `não consegui mandar refazer a voz (${e.cause?.code ?? e.message}); a pronúncia ficou salva` });
      }
    } catch (e) {
      return voltar(res, voltarPara, { erro: e.message });
    }
  }
  if (url.pathname === "/pronuncia/remover") {
    try {
      return voltar(res, "/pronuncia", { msg: pron.remover(String(dados.grafia ?? "")) });
    } catch (e) {
      return voltar(res, "/pronuncia", { erro: e.message });
    }
  }
  if ((rota = m(/^\/voz\/comparar\/(\d{4}-w\d{2}-\d{2}|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})$/))) {
    const f = ficha(rota[1]);
    if (!f || f.erro) return voltar(res, "/producao", { erro: "ficha não encontrada" });
    try {
      const texto = await pron.compararGemini(f.id, (f.cenas ?? []).map((c) => c.narracao ?? ""), { forcar: dados.forcar === "1" });
      return voltar(res, `/ficha/${f.id}`, { msg: texto });
    } catch (e) {
      return voltar(res, `/ficha/${f.id}`, { erro: e.message });
    }
  }
  if (url.pathname === "/pronuncia/ouvir-nomes") {
    const destino = voltarValido(dados.voltar) ?? "/pronuncia";
    const nomes = String(dados.nomes ?? "").split("|").map((n) => n.trim()).filter(Boolean);
    try {
      if (!nomes.length) throw new Error("nenhum nome para ouvir");
      const { nome, aviso } = await pron.ouvirNomes(nomes, dados.motor);
      return voltar(res, `${destino}?${new URLSearchParams({ ouvir: nome, ...(aviso ? { msg: aviso } : {}) })}#voz`);
    } catch (e) {
      return voltar(res, destino, { erro: e.message });
    }
  }
  if (url.pathname === "/pronuncia/ouvir") {
    const g = String(dados.grafia ?? "").trim();
    try {
      const { nome, aviso } = await pron.ouvir(g, dados.motor);
      return voltar(res, `/pronuncia?${new URLSearchParams({ ouvir: nome, g, ...(aviso ? { msg: aviso } : {}) })}`);
    } catch (e) {
      return voltar(res, "/pronuncia", { erro: e.message });
    }
  }
  if (url.pathname === "/aprovar/acao") {
    const { acao, id, semana, motivo } = dados;
    if (!["aprovar", "refazer", "aprovar_semana", "aprovar_longo", "refazer_longo"].includes(acao)) return voltar(res, "/aprovar", { erro: "ação inválida" });
    try {
      const r = await revisar({ acao, id, semana, motivo });
      return voltar(res, "/aprovar", r.ok ? { msg: r.texto } : { erro: r.texto });
    } catch (e) {
      return voltar(res, "/aprovar", { erro: e.message });
    }
  }
  if (url.pathname === "/views/coletar") {
    const r = await coletarStats({ forcar: true });
    return voltar(res, "/views", r.ok ? { msg: `Views atualizadas (${r.videos} vídeos)` } : { erro: r.motivo });
  }
  if (url.pathname === "/telegram/resumo") {
    const r = await tg.enviar(textoResumo());
    return voltar(res, "/telegram", r ? { msg: "Resumo enviado no Telegram" } : { erro: "não consegui enviar (veja os logs do cérebro)" });
  }

  if (url.pathname === "/pautas/rumor") {
    try {
      const r = aplicar(() => pautas.rumor({ url: dados.url, descricao: dados.descricao, origem: "front" }));
      const quando = r.dia.split("-").reverse().join("/");
      tg.enviar(`🗞 Rumor de ${esc(quando)} pelo painel:\n<b>${esc(r.pauta.titulo)}</b>\n${esc(r.pauta.fonte_url)}\n${tg.linkPainel(`/pauta/${r.pauta.id}`)}`);
      return voltar(res, "/pautas", { msg: `Rumor #${r.pauta.id} para ${quando}${r.adiado ? ` (depois das ${config.rumorCorte} vai para amanhã)` : ""}` });
    } catch (e) {
      return voltar(res, "/pautas", { erro: e.message });
    }
  }

  if (url.pathname === "/pautas/dia") {
    const dia = String(dados.dia ?? "");
    try {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia <= dataLocal()) throw new Error("escolha um dia a partir de amanhã");
      const ocupada = pautas.doDia(dia);
      if (ocupada) throw new Error(`o dia já tem a pauta #${ocupada.id}: ${ocupada.titulo}`);
      const p = aplicar(() => {
        const nova = pautas.sugerir({ ...dados, origem: "front" });
        try {
          pautas.paraDia(nova.id, dia);
        } catch (e) {
          pautas.descartar(nova.id); // não deixa a sugestão solta na fila
          throw e;
        }
        return nova;
      });
      tg.enviar(`🧠 Pauta do dia ${esc(dia.split("-").reverse().join("/"))} (short avulso) pelo painel:\n<b>${esc(p.titulo)}</b>\nO cérebro gera a ficha na rodada semanal.\n${tg.linkPainel(`/pauta/${p.id}`)}`);
      return voltar(res, `/agenda?mes=${dia.slice(0, 7)}`, { msg: `Pauta #${p.id} agendada para o dia ${dia.split("-").reverse().join("/")} (short avulso)` });
    } catch (e) {
      return voltar(res, `/pauta-do-dia?dia=${encodeURIComponent(dia)}`, { erro: e.message });
    }
  }

  try {
    if (url.pathname === "/pautas") {
      const p = aplicar(() => {
        const nova = pautas.sugerir({ ...dados, origem: "front" });
        if (dados.semana) pautas.agendar(nova.id, dados.semana);
        return nova;
      });
      tg.enviar(`🧠 Pauta #${p.id} ${dados.semana ? `agendada para ${esc(dados.semana)}` : "na fila"} pelo painel:\n<b>${esc(p.titulo)}</b>\n${tg.linkPainel(`/pauta/${p.id}`)}`);
      return voltar(res, "/pautas", { msg: dados.semana ? `Pauta #${p.id} agendada` : `Pauta #${p.id} na fila` });
    }
    if (url.pathname === "/agendar") {
      aplicar(() => pautas.agendar(dados.id, dados.semana));
      const p = pautas.get(dados.id);
      tg.enviar(`📅 Pauta #${p.id} agendada para ${esc(dados.semana)}:\n<b>${esc(p.titulo)}</b>`);
      return voltar(res, "/pautas", { msg: "Pauta agendada" });
    }
    if ((rota = m(/^\/pautas\/(\d+)\/(liberar|descartar|editar)$/))) {
      const [, id, acao] = rota;
      if (acao === "liberar") aplicar(() => pautas.liberar(id));
      if (acao === "descartar") aplicar(() => pautas.descartar(id));
      if (acao === "editar") {
        const p = pautas.get(id);
        if (!p || !["sugerida", "agendada"].includes(p.status)) throw new Error("só dá para editar pautas sugeridas ou agendadas");
        aplicar(() => pautas.editar(id, dados));
      }
      return voltar(res, "/pautas", { msg: { liberar: "Semana liberada; a pauta voltou para a fila", descartar: "Pauta descartada", editar: "Pauta salva" }[acao] });
    }
  } catch (e) {
    return voltar(res, "/pautas", { erro: e.message });
  }
  return enviar(res, 404, "text/plain", "não encontrado");
}

http
  .createServer((req, res) =>
    rotear(req, res).catch((e) => {
      log("erro na requisição:", e.message);
      if (!res.headersSent) enviar(res, 500, "text/plain", "erro interno");
    }),
  )
  .listen(config.porta, config.host, () =>
    log(`painel em http://${config.host}:${config.porta} · YouTube ${config.ytRefreshToken ? "ligado" : "desligado"} · Telegram ${tg.telegramConfigurado() ? "ligado" : "desligado"}`),
  );

setInterval(ciclo, INTERVALO_MS);
cicloRede();
setInterval(cicloRede, INTERVALO_MS);
