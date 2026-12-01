// Monta o vídeo longo da semana a partir das fichas já prontas (com voz) dos shorts.
// Só gera voz nova para a abertura e o ranking final; as cenas reaproveitam os áudios dos shorts.
// Uso: node scripts/preparar-longo.mjs 2026-w49 [--esperadas=10] [--sem-voz]
// Env: TTS_URL (padrão http://localhost:8000), DATA_DIR (padrão ../../data)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { narracaoAbertura, narracaoEncerramento } from "../src/textosLongo.ts";
import { narrar, versaoTts } from "./voz.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TTS_URL = process.env.TTS_URL ?? "http://localhost:8000";
const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(__dirname, "../../../data"));

const args = process.argv.slice(2);
const flags = Object.fromEntries(args.filter((a) => a.startsWith("--")).map((a) => [a.slice(2).split("=")[0], a.split("=")[1] ?? "1"]));
const semana = args.find((a) => !a.startsWith("--"));
if (!/^\d{4}-w\d{2}$/.test(semana ?? "")) throw new Error("uso: node scripts/preparar-longo.mjs 2026-w49");

const dirProntos = path.join(DATA_DIR, "prontos");
const fichas = fs
  .readdirSync(dirProntos)
  .filter((n) => new RegExp(`^${semana}-\\d{2}\\.json$`).test(n))
  .map((n) => JSON.parse(fs.readFileSync(path.join(dirProntos, n), "utf8")))
  .sort((a, b) => b.posicao - a.posicao);

const esperadas = Number(flags.esperadas ?? 10);
if (fichas.length !== esperadas) throw new Error(`${semana}: ${fichas.length} fichas prontas, esperava ${esperadas}`);
for (const f of fichas) {
  const semAudio = f.cenas.filter((c) => !c.audio || !fs.existsSync(path.join(DATA_DIR, "public", c.audio)));
  if (semAudio.length && !flags["sem-voz"]) throw new Error(`${f.id}: ${semAudio.length} cena(s) sem áudio; rode o preparar.mjs dessa ficha`);
}

const base = fichas[0];
const voz = base.voz ?? "narrador";
const velocidade = base.velocidade ?? 1.15;
const longo = {
  id: `${semana}-longo`,
  formato: "longo",
  semana,
  tema: base.tema,
  musica: base.musica ?? "scout-01",
  abertura: { narracao: narracaoAbertura(fichas) },
  fichas,
  encerramento: { narracao: narracaoEncerramento(fichas) },
};

if (!flags["sem-voz"]) {
  const versao = await versaoTts(TTS_URL);
  for (const parte of ["abertura", "encerramento"]) {
    const r = await narrar({ ttsUrl: TTS_URL, dataDir: DATA_DIR, rel: `audio/${longo.id}/${parte}`, texto: longo[parte].narracao, voz, velocidade, versao });
    Object.assign(longo[parte], { audio: r.audio, duracaoAudio: r.duracaoAudio, palavras: r.palavras });
    console.log(`${parte}: ${r.cache ? "cache " : ""}${r.duracaoAudio}s`);
  }
}

const saida = path.join(dirProntos, `${longo.id}.json`);
fs.writeFileSync(saida, JSON.stringify(longo, null, 2));
console.log(`\n${saida} · ${fichas.length} jogadores`);
