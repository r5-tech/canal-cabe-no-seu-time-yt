// Porta interna do worker para o painel (services/cerebro): lista o que espera aprovação, aprova ou
// manda refazer (pelas mesmas funções dos botões do Telegram) e move shorts e longos na agenda.
// Só na rede interna do Docker (nenhuma porta publicada) e só com o token de data/painel-api.token,
// que o painel cria e os dois leem.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { aprovar, aprovarSemana, refazerVoz, rejeitar } from "./acoes.mjs";
import { diaDoShort, formatarLocal, horarioDoLongo, horarioDoShort } from "./agenda.mjs";
import { config, log } from "./config.mjs";
import { lg, movidoPara, sh } from "./db.mjs";
import { caminhoCapitulos, caminhoPrevia, caminhoPronto, caminhoThumb, caminhoVideo, caminhoVideoLongo, lerFicha } from "./etapas.mjs";
import { aprovarLongo, refazerVozLongo, rejeitarLongo } from "./longo.mjs";
import { moverLongo, moverShort } from "./mover.mjs";
import { acaoArtePainel, arteDoPainel, fotoDoPainel } from "./arte.mjs";
import * as yt from "./youtube.mjs";

const PORTA = Number(process.env.WORKER_PAINEL_PORTA ?? 8081);
const arquivoToken = () => path.join(config.dataDir, "painel-api.token");
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();

function autorizado(req) {
  let token;
  try {
    token = fs.readFileSync(arquivoToken(), "utf8").trim();
  } catch {
    return false; // o painel ainda não subiu: ninguém entra
  }
  const t = req.headers["x-painel-token"];
  return typeof t === "string" && t.length > 0 && crypto.timingSafeEqual(sha(t), sha(token));
}

const lerJson = (arquivo) => {
  try {
    return JSON.parse(fs.readFileSync(arquivo, "utf8"));
  } catch {
    return null;
  }
};

/** O que está esperando aprovação, com o que o painel precisa mostrar (título do YouTube, duração, data prevista). */
function pendentes() {
  const ocupados = sh.publishAtsOcupados();
  const shorts = sh.porStatus("in_review").map((e) => {
    const f = lerFicha(e.arquivo);
    const pronto = lerJson(caminhoPronto(e.id));
    const m = yt.metadados(f);
    let quando = null;
    let vencido = false;
    try {
      const iso = horarioDoShort({ ...e, publicarEm: f.publicarEm, moverPara: movidoPara(e.id) }, ocupados);
      quando = iso ? formatarLocal(iso) : null;
      vencido = !iso && !!f.rumor;
    } catch {
      /* sem horário livre: o worker resolve na aprovação */
    }
    return {
      id: e.id,
      semana: e.semana,
      posicao: e.posicao,
      tema: f.tema,
      jogador: f.jogador?.nome,
      clube: f.jogador?.clube,
      titulo: m.titulo,
      descricao: m.descricao,
      duracao: pronto?.duracaoTotal ?? null,
      duracaoMeta: [config.duracaoMin, config.duracaoMax],
      dia: diaDoShort({ ...e, publicarEm: f.publicarEm, moverPara: movidoPara(e.id) }),
      quando, // null = só no vídeo longo (ou, no rumor, vencido)
      rumor: f.rumor ?? null,
      vencido,
      video: fs.existsSync(caminhoVideo(e.id)),
      thumb: fs.existsSync(caminhoThumb(e.id)),
    };
  });
  const longos = lg.porStatus("in_review").map((l) => ({
    semana: l.semana,
    quando: formatarLocal(horarioDoLongo(l.semana, new Date(), movidoPara(`${l.semana}-longo`))),
    capitulos: lerJson(caminhoCapitulos(l.semana)) ?? [],
    previa: fs.existsSync(caminhoPrevia(l.semana)),
    video: fs.existsSync(caminhoVideoLongo(l.semana)),
    thumb: fs.existsSync(caminhoThumb(`${l.semana}-longo`)),
  }));
  return { shorts, longos };
}

const RE_ID = /^(\d{4}-w\d{2}-\d{2}|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})$/;
const RE_SEMANA = /^\d{4}-w\d{2}$/;

async function rotear(req, res, aoAprovar) {
  const responder = (status, obj) => {
    res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(obj));
  };
  if (!autorizado(req)) return responder(401, { erro: "não autorizado" });
  const url = new URL(req.url, "http://worker");
  if (req.method === "GET" && url.pathname === "/pendentes") return responder(200, pendentes());
  // arte do jogador na capa (🎨 no painel)
  const arte = url.pathname.match(/^\/arte\/(\d{4}-w\d{2}-\d{2}|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})(\/foto|\/acao)?$/);
  if (arte) {
    const [, id, sub] = arte;
    if (req.method === "GET" && !sub) {
      const a = arteDoPainel(id);
      return a ? responder(200, a) : responder(404, { erro: "short não encontrado" });
    }
    if (req.method === "POST" && sub === "/foto") {
      const partes = [];
      let tam = 0;
      for await (const p of req) {
        tam += p.length;
        if (tam > 15 * 1024 * 1024) return responder(413, { erro: "foto grande demais (máx. 15 MB)" });
        partes.push(p);
      }
      const r = fotoDoPainel(id, Buffer.concat(partes));
      return responder(r.ok ? 200 : 409, r);
    }
    if (req.method === "POST" && sub === "/acao") {
      let corpo = "";
      for await (const p of req) {
        corpo += p;
        if (corpo.length > 1000) return responder(413, { erro: "grande demais" });
      }
      const r = await acaoArtePainel(JSON.parse(corpo || "{}").acao, id);
      log(`[painel] arte ${id}: ${r.texto}`);
      return responder(r.ok ? 200 : 409, r);
    }
    return responder(404, { erro: "não encontrado" });
  }
  if (req.method !== "POST" || !["/revisao", "/mover"].includes(url.pathname)) return responder(404, { erro: "não encontrado" });

  let corpo = "";
  for await (const parte of req) {
    corpo += parte;
    if (corpo.length > 10_000) return responder(413, { erro: "grande demais" });
  }
  if (url.pathname === "/mover") {
    const { alvo, quando, trocar } = JSON.parse(corpo || "{}");
    const longo = /^(\d{4}-w\d{2})-longo$/.exec(alvo ?? "");
    if (!(RE_ID.test(alvo) || longo) || typeof quando !== "string") return responder(400, { erro: "pedido inválido" });
    const texto = longo ? await moverLongo(longo[1], quando) : await moverShort(alvo, quando, { trocar: !!trocar });
    log(`[painel] mover ${alvo}: ${texto}`);
    const ok = texto.startsWith("📆");
    return responder(ok ? 200 : 409, { ok, texto });
  }
  const { acao, id, semana, motivo } = JSON.parse(corpo || "{}");
  const opts = { via: "painel", motivo: String(motivo ?? "").trim().slice(0, 500) || undefined };
  let texto;
  if (acao === "aprovar" && RE_ID.test(id)) texto = await aprovar(id, undefined, opts);
  else if (acao === "refazer" && RE_ID.test(id)) texto = await rejeitar(id, undefined, opts);
  else if (acao === "aprovar_semana" && RE_SEMANA.test(semana)) texto = await aprovarSemana(semana, opts);
  else if (acao === "aprovar_longo" && RE_SEMANA.test(semana)) texto = await aprovarLongo(semana, undefined, opts);
  else if (acao === "refazer_longo" && RE_SEMANA.test(semana)) texto = await rejeitarLongo(semana, undefined, opts);
  else if (acao === "refazer_voz" && RE_ID.test(id)) texto = await refazerVoz(id, opts);
  else if (acao === "refazer_voz_longo" && RE_SEMANA.test(semana)) texto = await refazerVozLongo(semana, opts);
  else return responder(400, { erro: "ação inválida" });
  log(`[painel] ${acao} ${id ?? semana}: ${texto.replace(/<[^>]+>/g, "")}`);
  const ok = /^(✅|🔁|🗣|<b>Semana)/.test(texto);
  if (ok && acao.startsWith("aprovar")) aoAprovar(); // sobe para o YouTube no ciclo, como no botão do Telegram
  return responder(ok ? 200 : 409, { ok, texto: texto.replace(/<[^>]+>/g, "") });
}

export function iniciarPainel(aoAprovar) {
  http
    .createServer((req, res) =>
      rotear(req, res, aoAprovar).catch((e) => {
        log("[painel] erro:", e.message);
        if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ erro: e.message.slice(0, 300) }));
      }),
    )
    .listen(PORTA, "0.0.0.0", () => log(`[painel] porta interna ${PORTA} (só rede do Docker, com token)`));
}
