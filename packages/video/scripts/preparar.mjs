// Gera a narração de cada cena no serviço de voz e grava a ficha "pronta para render".
// Uso: node scripts/preparar.mjs ../../fichas/2026-w48/2026-w48-01.json
// Env: TTS_URL (padrão http://localhost:8000), DATA_DIR (padrão ../../data)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { narrar, versaoTts } from "./voz.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TTS_URL = process.env.TTS_URL ?? "http://localhost:8000";
const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(__dirname, "../../../data"));

const epPath = process.argv[2];
if (!epPath) throw new Error("Informe o JSON da ficha");
const ep = JSON.parse(fs.readFileSync(epPath, "utf8"));
const voz = ep.voz ?? "narrador";
const velocidade = ep.velocidade ?? 1.15;

const versao = await versaoTts(TTS_URL);
const t0 = Date.now();
for (const [i, cena] of ep.cenas.entries()) {
  const nome = `cena-${String(i + 1).padStart(2, "0")}`;
  const r = await narrar({ ttsUrl: TTS_URL, dataDir: DATA_DIR, rel: `audio/${ep.id}/${nome}`, texto: cena.narracao, voz, velocidade, versao });
  console.log(r.cache ? `${nome}: cache (${r.duracaoAudio}s)` : `${nome}: ${r.duracaoAudio}s`);
  cena.audio = r.audio;
  cena.duracaoAudio = r.duracaoAudio;
  cena.palavras = r.palavras;
}

const saida = path.join(DATA_DIR, "prontos", `${ep.id}.json`);
fs.mkdirSync(path.dirname(saida), { recursive: true });
const total = ep.cenas.reduce((a, c) => a + c.duracaoAudio, 0);
// mesma conta do timing.ts: respiro de 0,35 s por cena, cena mínima de 2,2 s e cartela final de 2,5 s
ep.duracaoTotal = Number((ep.cenas.reduce((a, c) => a + Math.max(c.duracaoAudio + 0.35, 2.2), 0) + 2.5).toFixed(1));
fs.writeFileSync(saida, JSON.stringify(ep, null, 2));
console.log(`\n${saida}\nnarração total: ${total.toFixed(1)}s · vídeo: ${ep.duracaoTotal}s · em ${((Date.now() - t0) / 1000).toFixed(0)}s`);
