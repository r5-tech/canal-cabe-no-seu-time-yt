// Narração no serviço de voz (services/tts), com cache por texto + voz + velocidade + versão do TTS.
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import path from "node:path";

/**
 * POST JSON sem prazo de resposta: o Chatterbox leva minutos numa cena longa em CPU,
 * e o fetch do Node desiste aos 5 min sem cabeçalho de resposta.
 */
function postJson(url, corpo) {
  const u = new URL(url);
  const dados = Buffer.from(JSON.stringify(corpo));
  return new Promise((resolve, reject) => {
    const req = (u.protocol === "https:" ? https : http).request(
      u,
      { method: "POST", headers: { "content-type": "application/json", "content-length": dados.length }, timeout: 0 },
      (res) => {
        let txt = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (txt += c));
        res.on("end", () => resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, txt }));
      },
    );
    req.on("error", reject);
    req.end(dados);
  });
}

// Quando o serviço de voz cai (ex.: falta de memória), o Docker o reinicia em ~1 min.
// Em vez de falhar na hora (e gastar as tentativas do worker), espera ele voltar.
const ESPERA_TTS_MS = Number(process.env.TTS_ESPERA_MIN ?? 10) * 60_000;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const erroDeConexao = (e) =>
  ["ENOTFOUND", "ECONNREFUSED", "ECONNRESET", "EAI_AGAIN", "EPIPE", "UND_ERR_SOCKET"].includes(e?.code ?? e?.cause?.code) ||
  e?.message === "fetch failed";

/** Repete `fn` enquanto o serviço de voz estiver fora do ar, por até TTS_ESPERA_MIN minutos. */
async function comEspera(fn, oQue) {
  const limite = Date.now() + ESPERA_TTS_MS;
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!erroDeConexao(e) || Date.now() > limite) throw e;
      console.warn(`⏳ serviço de voz fora do ar (${e.cause?.code ?? e.code ?? e.message}) em ${oQue}; tentando de novo em 20 s (${i})`);
      await dormir(20_000);
    }
  }
}

/**
 * O dicionário de pronúncia que o serviço de voz está usando (cerebro/pronuncia.json). Lido uma vez por
 * preparo. Serviço antigo, sem a rota: {} (o dicionário ainda estava no código e entrava na versão).
 */
const pronunciaPorUrl = new Map();
function pronunciaTts(ttsUrl) {
  if (!pronunciaPorUrl.has(ttsUrl))
    pronunciaPorUrl.set(
      ttsUrl,
      comEspera(async () => {
        const r = await fetch(`${ttsUrl}/pronuncia`);
        return r.ok ? ((await r.json()).nomes ?? {}) : {};
      }, "pronuncia"),
    );
  return pronunciaPorUrl.get(ttsUrl);
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** As entradas do dicionário que aparecem no texto (palavra inteira, a mesma regra do pronuncia.py). */
export function pronunciaUsada(texto, nomes) {
  return Object.keys(nomes)
    .filter((g) => new RegExp(`(?<![\\p{L}\\p{N}_])${escRe(g)}(?![\\p{L}\\p{N}_])`, "u").test(texto))
    .sort()
    .map((g) => `${g}=${nomes[g]}`)
    .join(";");
}

export async function versaoTts(ttsUrl) {
  return comEspera(async () => (await fetch(`${ttsUrl}/saude`).then((r) => r.json())).versao, "saude");
}

/**
 * Sintetiza `texto` em public/<rel>.wav (rel sem extensão) e devolve { duracao, palavras }.
 * Reaproveita o áudio se nada mudou.
 */
export async function narrar({ ttsUrl, dataDir, rel, texto, voz, velocidade, versao }) {
  const wav = `${rel}.wav`;
  const metaPath = path.join(dataDir, "public", `${rel}.json`);
  // só os nomes desta cena: ajustar a pronúncia de um jogador refaz só as cenas em que ele aparece
  const usada = pronunciaUsada(texto, await pronunciaTts(ttsUrl));
  const hash = crypto.createHash("sha1").update(`${texto}|${voz}|${velocidade}|${versao}${usada ? `|${usada}` : ""}`).digest("hex");
  let meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : null;
  const cache = meta && meta.hash === hash && fs.existsSync(path.join(dataDir, "public", wav));
  if (!cache) {
    const r = await comEspera(() => postJson(`${ttsUrl}/sintetizar`, { texto, arquivo: wav, voz, velocidade }), rel);
    if (!r.ok) throw new Error(`TTS falhou em ${rel}: ${r.status} ${r.txt}`);
    meta = { ...JSON.parse(r.txt), hash };
    for (const a of meta.avisos ?? []) console.warn(`⚠️ voz: ${a}`);
    fs.mkdirSync(path.dirname(metaPath), { recursive: true });
    fs.writeFileSync(metaPath, JSON.stringify(meta));
  }
  return { audio: wav, duracaoAudio: meta.duracao, palavras: meta.palavras, cache };
}
