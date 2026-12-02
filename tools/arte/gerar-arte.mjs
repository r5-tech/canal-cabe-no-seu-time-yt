// Gera a arte do jogador por API de imagem (fal.ai), no estilo do canal.
//
// Modo foto (recomendado): estiliza uma FOTO AUTORIZADA (clube/empresário) com o FLUX Kontext.
//   node tools/arte/gerar-arte.mjs --slug=nene --foto=data/fotos/nene.jpg \
//     --credito="Foto: Botafogo-PB" --camisa="black and white vertical stripes" \
//     --fundo="red, white and black" --estilo=poster-facetado --variacoes=2
//
// Modo texto (barato, sem semelhança garantida): só descrição, FLUX schnell.
//   node tools/arte/gerar-arte.mjs --slug=nene --modo=texto \
//     --descricao="footballer in his 40s, light tan skin, full dark beard, short wavy dark hair" ...
//
// Env: FAL_KEY (obrigatória, exceto com --dry). Saída: data/arte/<slug>/<data>-<estilo>-<n>.png + .json
// As fotos de referência ficam em data/ (fora do git): o repositório é público e a autorização
// do clube cobre o uso no canal, não a redistribuição da foto.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, "../..");
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, ...v] = a.replace(/^--/, "").split("=");
    return [k, v.length ? v.join("=") : true];
  }),
);

const ajuda = () => {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\nimport")[0]);
  process.exit(1);
};
if (!args.slug) ajuda();

const modo = args.modo ?? "foto";
const estilos = JSON.parse(fs.readFileSync(path.join(__dirname, "estilos.json"), "utf8"));
const estilo = estilos[args.estilo ?? "poster-facetado"];
if (!estilo) throw new Error(`estilo desconhecido: ${args.estilo}. Opções: ${Object.keys(estilos).join(", ")}`);

const MODELOS = {
  foto: args.modelo ?? "fal-ai/flux-pro/kontext",
  texto: args.modelo ?? "fal-ai/flux/schnell",
};
const modelo = MODELOS[modo];
if (!modelo) throw new Error(`modo desconhecido: ${modo} (use foto ou texto)`);

let prompt = estilo.prompt
  .replaceAll("{cores_camisa}", args.camisa ?? "the club colors")
  .replaceAll("{cores_fundo}", args.fundo ?? "the club colors");

const entrada = { num_images: Number(args.variacoes ?? 1), output_format: "png" };

if (modo === "foto") {
  if (!args.foto) throw new Error("modo foto precisa de --foto=<caminho da foto autorizada>");
  if (!args.credito) throw new Error("informe --credito (quem autorizou/fotografou), vai para a descrição do vídeo");
  const arq = path.resolve(RAIZ, args.foto);
  const ext = path.extname(arq).slice(1).toLowerCase().replace("jpg", "jpeg");
  entrada.image_url = `data:image/${ext};base64,${fs.readFileSync(arq).toString("base64")}`;
  entrada.aspect_ratio = args.proporcao ?? "9:16";
  entrada.prompt = prompt;
} else {
  if (!args.descricao) throw new Error("modo texto precisa de --descricao");
  prompt = prompt.replace("Transform this photo into", "Create").replace("Redraw this photo as", "Create")
    .replace("Turn this photo into", "Create")
    .replace(/Keep the same person:[^.]*\./, `The subject: ${args.descricao}.`);
  entrada.prompt = prompt;
  entrada.image_size = "portrait_16_9";
}

if (args.dry) {
  console.log(JSON.stringify({ modelo, ...entrada, image_url: entrada.image_url ? "(base64 omitido)" : undefined }, null, 2));
  process.exit(0);
}

const chave = process.env.FAL_KEY;
if (!chave) throw new Error("FAL_KEY não definida (crie em fal.ai → Dashboard → Keys)");

const t0 = Date.now();
const r = await fetch(`https://fal.run/${modelo}`, {
  method: "POST",
  headers: { Authorization: `Key ${chave}`, "Content-Type": "application/json" },
  body: JSON.stringify(entrada),
});
const corpo = await r.text();
if (!r.ok) throw new Error(`fal.ai respondeu ${r.status}: ${corpo.slice(0, 800)}`);
const res = JSON.parse(corpo);
const imagens = res.images ?? [];
if (!imagens.length) throw new Error(`nenhuma imagem na resposta: ${corpo.slice(0, 800)}`);
if (res.has_nsfw_concepts?.some(Boolean)) console.warn("aviso: o filtro do provedor marcou alguma imagem");

const dir = path.join(RAIZ, "data", "arte", args.slug);
fs.mkdirSync(dir, { recursive: true });
const carimbo = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
for (const [i, img] of imagens.entries()) {
  const base = path.join(dir, `${carimbo}-${args.estilo ?? "poster-facetado"}-${modo}-${i + 1}`);
  const bin = Buffer.from(await (await fetch(img.url)).arrayBuffer());
  fs.writeFileSync(`${base}.png`, bin);
  fs.writeFileSync(
    `${base}.json`,
    JSON.stringify(
      { slug: args.slug, modo, modelo, estilo: args.estilo ?? "poster-facetado", prompt, credito: args.credito ?? null, foto: args.foto ?? null, seed: res.seed ?? null, geradoEm: new Date().toISOString() },
      null,
      2,
    ),
  );
  console.log(`${base}.png`);
}
console.log(`${imagens.length} imagem(ns) em ${((Date.now() - t0) / 1000).toFixed(1)}s com ${modelo}`);
