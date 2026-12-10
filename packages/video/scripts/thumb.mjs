// Thumbnail (capa) do YouTube a partir da ficha (short) ou do JSON do longo.
// Uso: node scripts/thumb.mjs ../../data/prontos/2026-w49-01.json [saida.jpg]
//      node scripts/thumb.mjs ../../fichas/2026-w49/2026-w49-01.json          (a ficha crua também serve: não precisa de voz)
//      node scripts/thumb.mjs ../../data/prontos/2026-w49-longo.json
//      --hero: capa estilo "hero" (jogador com glow); --hero --largo: a mesma em 16:9
// Saída padrão: data/out/<id>.thumb.jpg. O YouTube aceita até 2 MB: a qualidade do JPEG desce até caber.
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const [jsonPath, saidaArg] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!jsonPath) throw new Error("Informe o JSON da ficha ou do longo");

const hero = process.argv.includes("--hero");
const largo = process.argv.includes("--largo");
const dados = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(__dirname, "../../../data"));
const saida = path.resolve(saidaArg ?? path.join(DATA_DIR, "out", `${dados.id}.thumb${hero && dados.formato !== "longo" ? (largo ? ".hero-169" : ".hero") : ""}.jpg`));
fs.mkdirSync(path.dirname(saida), { recursive: true });
const browserExecutable = process.env.CHROME_PATH || null;

const longo = dados.formato === "longo";
const id = longo ? "ThumbLongo" : hero ? (largo ? "ThumbHeroLargo" : "ThumbHeroShort") : "ThumbShort";
const estilo = process.argv.find((a) => a.startsWith("--estilo="))?.split("=")[1];
const inputProps = longo ? { longo: dados } : estilo ? { ficha: dados, estilo } : { ficha: dados };

const serveUrl = await bundle({ entryPoint: path.resolve(__dirname, "../src/index.ts") });
const composition = await selectComposition({ serveUrl, id, inputProps, browserExecutable });

const LIMITE = 2 * 1024 * 1024 - 50_000;
for (const qualidade of [92, 85, 75, 65]) {
  await renderStill({ serveUrl, composition, inputProps, output: saida, imageFormat: "jpeg", jpegQuality: qualidade, browserExecutable });
  if (fs.statSync(saida).size <= LIMITE) break;
}
console.log(`${saida} (${composition.width}×${composition.height}, ${(fs.statSync(saida).size / 1024).toFixed(0)} KB)`);
