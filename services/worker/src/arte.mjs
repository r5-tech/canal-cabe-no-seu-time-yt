// Arte do jogador em quadrinho (Nano Banana) para a capa "hero" dos shorts.
//
// Fluxo no Telegram:
//   1. /arte 2026-w51-03  e, em até 15 min, a foto do jogador (ou a foto com a legenda "/arte 2026-w51-03")
//   2. o worker corta o rosto, pede a arte à IA e manda a capa pronta com os botões Usar / Outra / Sem arte
//   3. "Usar" grava data/arte/<id>.png: daí em diante a capa do short sai no estilo hero com essa arte
//      (e, se o vídeo já subiu, a capa é trocada no YouTube na hora)
// Sem arte aprovada, a capa continua a de sempre. Fotos e artes ficam só em data/ (nunca no git).
import fs from "node:fs";
import path from "node:path";
import { config, log } from "./config.mjs";
import { kv, sh } from "./db.mjs";
import { caminhoArte, caminhoPronto, executar, lerFicha, rodar } from "./etapas.mjs";
import { reaplicarThumbShort } from "./acoes.mjs";
import * as tg from "./telegram.mjs";

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

const ESPERA_FOTO_MS = 15 * 60_000;
const DIR = () => path.join(config.dataDir, "arte");
const caminhoFoto = (id) => path.join(DIR(), "fotos", `${id}.jpg`);
const caminhoCandidata = (id) => path.join(DIR(), "candidatas", `${id}.png`);
const caminhoPrevia = (id) => path.join(DIR(), "candidatas", `${id}.capa.jpg`);
/** Ilustração de referência do traço do canal (opcional; fica só na VPS). */
const caminhoEstilo = () => path.join(DIR(), "estilo.png");

// O mesmo acento de cada série que packages/video/src/visual.tsx usa: é a cor da camisa na arte
const ACENTO = { verde: "#C6FF3D", laranja: "#FF8A3D", roxo: "#A98BFF", rosa: "#FF6AD5", azul: "#5B9BFF", dourado: "#FFD23F" };

const fichaDe = (id) => {
  const e = sh.get(id);
  if (!e) return null;
  return { e, f: lerFicha(fs.existsSync(caminhoPronto(id)) ? caminhoPronto(id) : e.arquivo) };
};

/** /arte <id>: espera a foto do jogador pelos próximos 15 min. */
export function pedirArte(id) {
  if (!process.env.GEMINI_API_KEY) return "⚠️ Falta a GEMINI_API_KEY em services/worker/.env (depois: docker compose up -d worker).";
  if (!id) return "uso: /arte 2026-w51-03 e depois mande a foto do jogador";
  const x = fichaDe(id);
  if (!x) return `não achei o short ${esc(id)}`;
  kv.set("esperando_arte", JSON.stringify({ id, desde: Date.now() }));
  return [
    `🎨 <b>Mande agora a foto de ${esc(x.f.jogador.nome)}</b> (${esc(id)}), nos próximos 15 min.`,
    "",
    "• de frente, rosto nítido, sem óculos escuros nem boné",
    "• pode ser a arte de apresentação do clube: o rosto é recortado e o escudo e os patrocinadores ficam de fora",
    "• mande como foto ou como arquivo (arquivo mantém a resolução)",
  ].join("\n");
}

/** Foto que chegou no chat. Devolve a resposta, ou null se ninguém pediu (foto solta é ignorada). */
export async function receberFoto(fileId, legenda) {
  let id = legenda.match(/^\/arte\s+(\S+)/)?.[1];
  if (!id) {
    const espera = JSON.parse(kv.get("esperando_arte", "null") ?? "null");
    if (!espera || Date.now() - espera.desde > ESPERA_FOTO_MS) return null;
    id = espera.id;
  }
  if (!process.env.GEMINI_API_KEY) return "⚠️ Falta a GEMINI_API_KEY em services/worker/.env.";
  if (!fichaDe(id)) return `não achei o short ${esc(id)}`;
  kv.set("esperando_arte", "null");
  await tg.baixarArquivo(fileId, caminhoFoto(id));
  await tg.enviarMensagem(`🎨 Gerando a arte de ${esc(id)} (leva até 1 min)…`);
  return gerarArte(id);
}

/** Pede a arte à IA a partir da foto guardada e manda a prévia da capa para aprovar. */
export async function gerarArte(id) {
  const x = fichaDe(id);
  if (!x) return `não achei o short ${esc(id)}`;
  if (!fs.existsSync(caminhoFoto(id))) return `não tenho foto de ${esc(id)}: mande /arte ${esc(id)} e a foto`;
  fs.mkdirSync(path.dirname(caminhoCandidata(id)), { recursive: true });
  const args = [
    path.join(config.repoDir, "tools/arte/quadrinho_ia.py"),
    caminhoFoto(id),
    "--recortar",
    "-o",
    caminhoCandidata(id),
    "--cor",
    ACENTO[x.f.cor] ?? ACENTO.laranja,
  ];
  if (fs.existsSync(caminhoEstilo())) args.push("--estilo-ref", caminhoEstilo());
  try {
    await executar("python3", args);
  } catch (err) {
    log(`[${id}] arte falhou: ${err.message}`);
    const recusou = /saiu com 3:/.test(err.message); // RECUSOU no quadrinho_ia.py
    return recusou
      ? `⚠️ A IA não quis gerar a arte de ${esc(id)} (recusou a pessoa real). A capa continua a de sempre. Pode tentar outra foto com /arte ${esc(id)}.`
      : `⚠️ A arte de ${esc(id)} falhou:\n<code>${esc(err.message.slice(-600))}</code>`;
  }
  // prévia: a capa vertical do short já com a arte
  await rodar("scripts/thumb.mjs", [x.e.arquivo, caminhoPrevia(id), `--arte=${caminhoCandidata(id)}`]);
  await tg.enviarFoto(caminhoPrevia(id), `🎨 <b>Arte de ${esc(x.f.jogador.nome)}</b> (${esc(id)})\nUsar na capa?`, tg.botoesArte(id));
  log(`[${id}] arte candidata enviada`);
  return null;
}

/** Botões da prévia: aok (usar), anova (gerar outra), ano (descartar). */
export async function botaoArte(acao, id, messageId) {
  if (acao === "anova") {
    await tg.editarMensagem(messageId, `🔁 ${esc(id)}: gerando outra versão…`);
    return gerarArte(id);
  }
  if (acao === "ano") {
    fs.rmSync(caminhoCandidata(id), { force: true });
    await tg.editarMensagem(messageId, `❌ ${esc(id)}: arte descartada; a capa continua a de sempre.`);
    return null;
  }
  if (!fs.existsSync(caminhoCandidata(id))) return `a arte de ${esc(id)} não está mais aqui; gere de novo com /arte ${esc(id)}`;
  fs.renameSync(caminhoCandidata(id), caminhoArte(id));
  await tg.editarMensagem(messageId, `✅ ${esc(id)}: arte aprovada.`);
  log(`[${id}] arte aprovada`);
  const x = fichaDe(id);
  return x ? reaplicarThumbShort(x.e) : null;
}
