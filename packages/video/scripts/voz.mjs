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

export async function versaoTts(ttsUrl) {
  return (await fetch(`${ttsUrl}/saude`).then((r) => r.json())).versao;
}

/**
 * Sintetiza `texto` em public/<rel>.wav (rel sem extensão) e devolve { duracao, palavras }.
 * Reaproveita o áudio se nada mudou.
 */
export async function narrar({ ttsUrl, dataDir, rel, texto, voz, velocidade, versao }) {
  const wav = `${rel}.wav`;
  const metaPath = path.join(dataDir, "public", `${rel}.json`);
  const hash = crypto.createHash("sha1").update(`${texto}|${voz}|${velocidade}|${versao}`).digest("hex");
  let meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, "utf8")) : null;
  const cache = meta && meta.hash === hash && fs.existsSync(path.join(dataDir, "public", wav));
  if (!cache) {
    const r = await postJson(`${ttsUrl}/sintetizar`, { texto, arquivo: wav, voz, velocidade });
    if (!r.ok) throw new Error(`TTS falhou em ${rel}: ${r.status} ${r.txt}`);
    meta = { ...JSON.parse(r.txt), hash };
    for (const a of meta.avisos ?? []) console.warn(`⚠️ voz: ${a}`);
    fs.mkdirSync(path.dirname(metaPath), { recursive: true });
    fs.writeFileSync(metaPath, JSON.stringify(meta));
  }
  return { audio: wav, duracaoAudio: meta.duracao, palavras: meta.palavras, cache };
}
