// Narração no serviço de voz (Kokoro), com cache por texto + voz + velocidade + versão do TTS.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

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
    const r = await fetch(`${ttsUrl}/sintetizar`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ texto, arquivo: wav, voz, velocidade }),
    });
    if (!r.ok) throw new Error(`TTS falhou em ${rel}: ${r.status} ${await r.text()}`);
    meta = { ...(await r.json()), hash };
    fs.mkdirSync(path.dirname(metaPath), { recursive: true });
    fs.writeFileSync(metaPath, JSON.stringify(meta));
  }
  return { audio: wav, duracaoAudio: meta.duracao, palavras: meta.palavras, cache };
}
