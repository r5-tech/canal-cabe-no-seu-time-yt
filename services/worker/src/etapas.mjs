import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config, log } from "./config.mjs";

/** Roda um script do pacote de vídeo em processo separado (isola a memória do Chrome do render). */
export const rodar = (script, args) =>
  new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [script, ...args], {
      cwd: config.videoDir,
      env: { ...process.env, TTS_URL: config.ttsUrl, DATA_DIR: config.dataDir },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let saida = "";
    const guardar = (d) => {
      saida = (saida + d.toString()).slice(-4000);
    };
    p.stdout.on("data", guardar);
    p.stderr.on("data", guardar);
    p.on("close", (code) => (code === 0 ? resolve(saida) : reject(new Error(`${script} saiu com ${code}:\n${saida}`))));
  });

export const hashArquivo = (arquivo) => crypto.createHash("sha1").update(fs.readFileSync(arquivo)).digest("hex");

export const lerFicha = (arquivo) => JSON.parse(fs.readFileSync(arquivo, "utf8"));

export const caminhoPronto = (id) => path.join(config.dataDir, "prontos", `${id}.json`);
export const caminhoVideo = (id) => path.join(config.dataDir, "out", `${id}.mp4`);

export async function preparar(e) {
  log(`[${e.id}] gerando narração`);
  await rodar("scripts/preparar.mjs", [e.arquivo]);
}

/** Thumbnail do YouTube: data/out/<id>.thumb.jpg (o longo usa o id <semana>-longo). */
export const caminhoThumb = (id) => path.join(config.dataDir, "out", `${id}.thumb.jpg`);

/** Arte do jogador aprovada no Telegram (/arte): com ela, a capa do short sai no estilo hero. */
export const caminhoArte = (id) => path.join(config.dataDir, "arte", `${id}.png`);

/** Gera a thumb a partir da ficha (pronta ou crua) ou do JSON do longo. */
export async function gerarThumb(json, id) {
  const out = caminhoThumb(id);
  const arte = caminhoArte(id);
  await rodar("scripts/thumb.mjs", [json, out, ...(fs.existsSync(arte) ? [`--arte=${arte}`] : [])]);
  log(`[${id}] thumb gerada`);
  return out;
}

/** Thumb que já existe ou é gerada agora (ex.: short renderizado antes da thumb existir). */
export async function garantirThumb(json, id) {
  const out = caminhoThumb(id);
  return fs.existsSync(out) ? out : gerarThumb(json, id);
}

export async function renderizar(e) {
  log(`[${e.id}] renderizando`);
  const out = caminhoVideo(e.id);
  const t = await rodar("scripts/render.mjs", [caminhoPronto(e.id), out]);
  log(`[${e.id}] ${t.trim().split("\n").at(-1)}`);
  return out;
}

export const caminhoProntoLongo = (semana) => path.join(config.dataDir, "prontos", `${semana}-longo.json`);
export const caminhoVideoLongo = (semana) => path.join(config.dataDir, "out", `${semana}-longo.mp4`);
export const caminhoCapitulos = (semana) => caminhoVideoLongo(semana).replace(/\.mp4$/, ".capitulos.json");
export const caminhoPrevia = (semana) => caminhoVideoLongo(semana).replace(/\.mp4$/, ".previa.mp4");

/** Abertura e ranking com voz + as fichas prontas dos shorts → data/prontos/<semana>-longo.json */
export async function prepararLongo(semana, esperadas) {
  log(`[${semana}-longo] montando a partir das ${esperadas} fichas prontas`);
  await rodar("scripts/preparar-longo.mjs", [semana, `--esperadas=${esperadas}`]);
}

export async function renderizarLongo(semana) {
  log(`[${semana}-longo] renderizando (leva bem mais que um short)`);
  const out = caminhoVideoLongo(semana);
  const t = await rodar("scripts/render.mjs", [caminhoProntoLongo(semana), out]);
  log(`[${semana}-longo] ${t.trim().split("\n").at(-1)}`);
  return out;
}

export const executar = (cmd, args) =>
  new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let saida = "";
    p.stdout.on("data", (d) => (saida += d));
    p.stderr.on("data", (d) => (saida = (saida + d).slice(-4000)));
    p.on("close", (code) => (code === 0 ? resolve(saida) : reject(new Error(`${cmd} saiu com ${code}:\n${saida}`))));
  });

export async function duracaoSegundos(arquivo) {
  const out = await executar("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", arquivo]);
  return Number(out.trim());
}

/**
 * Prévia 640×360 para revisar no Telegram (a API de bots aceita até 50 MB).
 * O bitrate sai da duração, para o arquivo ficar abaixo de `maxMb`.
 */
export async function gerarPrevia(semana, maxMb) {
  const entrada = caminhoVideoLongo(semana);
  const saida = caminhoPrevia(semana);
  const dur = await duracaoSegundos(entrada);
  const totalKbps = Math.floor((maxMb * 8192 * 0.92) / dur);
  const video = Math.max(150, totalKbps - 64);
  await executar("ffmpeg", [
    "-y", "-loglevel", "error", "-i", entrada,
    "-vf", "scale=640:-2", "-c:v", "libx264", "-preset", "veryfast",
    "-b:v", `${video}k`, "-maxrate", `${video}k`, "-bufsize", `${video * 2}k`,
    "-c:a", "aac", "-b:a", "64k", "-ac", "1", "-movflags", "+faststart", saida,
  ]);
  return { arquivo: saida, dur, mb: fs.statSync(saida).size / 1_048_576 };
}

/** Apaga áudio e vídeo de shorts publicados há mais de N dias. */
export function limparArquivos(e) {
  fs.rmSync(path.join(config.dataDir, "public", "audio", e.id), { recursive: true, force: true });
  if (e.video) fs.rmSync(e.video, { force: true });
  fs.rmSync(caminhoThumb(e.id), { force: true });
}

/** Apaga o vídeo longo, a prévia, os capítulos e a voz da abertura e do ranking. */
export function limparArquivosLongo(semana) {
  fs.rmSync(path.join(config.dataDir, "public", "audio", `${semana}-longo`), { recursive: true, force: true });
  for (const a of [caminhoVideoLongo(semana), caminhoPrevia(semana), caminhoCapitulos(semana), caminhoThumb(`${semana}-longo`)]) fs.rmSync(a, { force: true });
}
