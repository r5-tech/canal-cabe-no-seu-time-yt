// Thumbnail (capa) do YouTube a partir da ficha (short) ou do JSON do longo.
// Uso: node scripts/thumb.mjs ../../data/prontos/2026-w49-01.json [saida.jpg]
//      node scripts/thumb.mjs ../../fichas/2026-w49/2026-w49-01.json          (a ficha crua também serve: não precisa de voz)
//      node scripts/thumb.mjs ../../data/prontos/2026-w49-longo.json
//      node scripts/thumb.mjs ../../fichas/x1/x1-01.json                     (capa do "Quem é melhor no X1?")
//      --hero: capa estilo "hero" (jogador com glow); --hero --largo: a mesma em 16:9
//      --arte=/caminho/jogador.png: PNG transparente do jogador (gerado por tools/arte/quadrinho_ia.py); liga o --hero
// Saída padrão: data/out/<id>.thumb.jpg. O YouTube aceita até 2 MB: a qualidade do JPEG desce até caber.
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [jsonPath, saidaArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!jsonPath) throw new Error("Informe o JSON da ficha ou do longo");

const arteArg = process.argv.find((a) => a.startsWith("--arte="))?.slice("--arte=".length);
const hero = process.argv.includes("--hero") || Boolean(arteArg);
const largo = process.argv.includes("--largo");
const dados = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(__dirname, "../../../data"));
const saida = path.resolve(saidaArg ?? path.join(DATA_DIR, "out", `${dados.id}.thumb${hero && dados.formato !== "longo" ? (largo ? ".hero-169" : ".hero") : ""}.jpg`));
fs.mkdirSync(path.dirname(saida), { recursive: true });
const browserExecutable = process.env.CHROME_PATH || null;

const longo = dados.formato === "longo";
const x1 = dados.formato === "x1";
const id = x1 ? "ThumbX1" : longo ? "ThumbLongo" : hero ? (largo ? "ThumbHeroLargo" : "ThumbHeroShort") : "ThumbShort";
const estilo = process.argv.find((a) => a.startsWith("--estilo="))?.split("=")[1];
// A arte vai numa pasta pública só dela: não copia os áudios do data/public para cada capa
let publicDir;
if (arteArg) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  publicDir = fs.mkdtempSync(path.join(DATA_DIR, "tmp-thumb-"));
  fs.mkdirSync(path.join(publicDir, "arte"));
  fs.copyFileSync(path.resolve(arteArg), path.join(publicDir, "arte", "jogador.png"));
  dados.arte = "arte/jogador.png";
}
const inputProps = x1 ? { x: dados } : longo ? { longo: dados } : estilo ? { ficha: dados, estilo } : { ficha: dados };

const serveUrl = await bundle({ entryPoint: path.resolve(__dirname, "../src/index.ts"), ...(publicDir ? { publicDir } : {}) });
const composition = await selectComposition({ serveUrl, id, inputProps, browserExecutable });

const LIMITE = 2 * 1024 * 1024 - 50_000;
for (const qualidade of [92, 85, 75, 65]) {
  await renderStill({ serveUrl, composition, inputProps, output: saida, imageFormat: "jpeg", jpegQuality: qualidade, browserExecutable });
  if (fs.statSync(saida).size <= LIMITE) break;
}
if (publicDir) fs.rmSync(publicDir, { recursive: true, force: true });
console.log(`${saida} (${composition.width}×${composition.height}, ${(fs.statSync(saida).size / 1024).toFixed(0)} KB)`);
