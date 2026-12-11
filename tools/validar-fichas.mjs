// Valida as fichas de uma semana contra o schema do vídeo, antes do commit.
// Uso: node tools/validar-fichas.mjs fichas/2026-w49
//      node tools/validar-fichas.mjs fichas/avulsos/2026-12-12.json   (short avulso; ou a pasta fichas/avulsos)
//      node tools/validar-fichas.mjs fichas/x1/x1-01.json             ("Quem é melhor no X1?"; ou a pasta fichas/x1)
// (precisa de `npm install` em packages/video, de onde vem o zod)
import fs from "node:fs";
import path from "node:path";
import { CORES_SERIE, corDaSemana, fichaSchema } from "../packages/video/src/schema.ts";
import { x1Schema } from "../packages/video/src/x1/schemaX1.ts";

const dir = process.argv[2];
if (!dir) throw new Error("uso: node tools/validar-fichas.mjs fichas/2026-w49 (ou fichas/avulsos/2026-12-12.json)");

/** Semana ISO ("2026-w50") de uma data YYYY-MM-DD. */
function semanaIso(ymd) {
  const t = new Date(`${ymd}T12:00:00Z`);
  const dia = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dia);
  const ano = t.getUTCFullYear();
  const sem = Math.ceil(((t - Date.UTC(ano, 0, 1)) / 86_400_000 + 1) / 7);
  return `${ano}-w${String(sem).padStart(2, "0")}`;
}

// "Quem é melhor no X1?": fichas/x1/x1-NN.json, só vídeo (a narração é gravada à parte)
if (path.basename(path.resolve(dir)) === "x1" || /(^|\/)x1-\d+\.json$/.test(dir)) {
  const lista = dir.endsWith(".json") ? [dir] : fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => path.join(dir, n));
  let ruins = 0;
  for (const arq of lista) {
    const nome = path.basename(arq);
    let json;
    try {
      json = JSON.parse(fs.readFileSync(arq, "utf8"));
    } catch (e) {
      console.log(`✗ ${nome}: JSON inválido (${e.message})`);
      ruins++;
      continue;
    }
    const r = x1Schema.safeParse(json);
    if (!r.success) {
      ruins++;
      console.log(`✗ ${nome}`);
      for (const i of r.error.issues) console.log(`   ${i.path.join(".") || "(raiz)"}: ${i.message}`);
      continue;
    }
    const x = r.data;
    const problemas = [];
    if (`${x.id}.json` !== nome) problemas.push(`nome do arquivo deveria ser ${x.id}.json`);
    if (x.id !== `x1-${String(x.episodio).padStart(2, "0")}`) problemas.push(`id deveria ser x1-${String(x.episodio).padStart(2, "0")} (o número do episódio)`);
    const palavras = x.cenas.reduce((a, c) => a + c.roteiro.split(/\s+/).filter(Boolean).length, 0);
    if (palavras > 420) problemas.push(`roteiro com ${palavras} palavras; acima de ~420 o vídeo passa dos 3 min do Shorts`);
    if (problemas.length) {
      ruins++;
      console.log(`✗ ${nome}\n   ${problemas.join("\n   ")}`);
    } else console.log(`✓ ${nome}  ${x.a.nome} × ${x.b.nome} · ${x.time.nome} · ${palavras} palavras`);
  }
  console.log(ruins ? `\n${ruins} problema(s)` : `\nok: ${lista.length} episódio(s) do X1 válido(s)`);
  process.exit(ruins ? 1 : 0);
}

// short avulso: um arquivo por dia em fichas/avulsos/, validado sozinho (sem contagem, sem série)
if (dir.endsWith(".json") || path.basename(path.resolve(dir)) === "avulsos") {
  const lista = dir.endsWith(".json") ? [dir] : fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort().map((n) => path.join(dir, n));
  let ruins = 0;
  for (const arq of lista) {
    const nome = path.basename(arq);
    const problemas = [];
    let json;
    try {
      json = JSON.parse(fs.readFileSync(arq, "utf8"));
    } catch (e) {
      console.log(`✗ ${nome}: JSON inválido (${e.message})`);
      ruins++;
      continue;
    }
    const r = fichaSchema.safeParse(json);
    if (!r.success) {
      ruins++;
      console.log(`✗ ${nome}`);
      for (const i of r.error.issues) console.log(`   ${i.path.join(".") || "(raiz)"}: ${i.message}`);
      continue;
    }
    const f = r.data;
    if (!f.avulso) problemas.push('falta "avulso": true (fichas do top 10 ficam na pasta da semana)');
    if ("posicao" in json) problemas.push("short avulso não tem posição (tire o campo posicao)");
    if (f.publicarEm && nome !== `${f.publicarEm}.json`) problemas.push(`nome do arquivo deveria ser ${f.publicarEm}.json`);
    if (f.publicarEm && f.semana !== semanaIso(f.publicarEm)) problemas.push(`semana deveria ser ${semanaIso(f.publicarEm)} (a do dia ${f.publicarEm})`);
    const palavras = f.cenas.reduce((a, c) => a + c.narracao.split(/\s+/).length, 0);
    if (palavras < 140 || palavras > 150) problemas.push(`narração com ${palavras} palavras; use de 140 a 150 para o short ficar entre 60 e 65 s`);
    if (!f.cor) problemas.push(`falta a cor ("cor": um de ${CORES_SERIE.join(", ")})`);
    if (problemas.length) {
      ruins++;
      console.log(`✗ ${nome}\n   ${problemas.join("\n   ")}`);
    } else console.log(`✓ ${nome}  avulso ${f.jogador.nome} · ${f.publicarEm} · ${palavras} palavras`);
  }
  console.log(ruins ? `\n${ruins} problema(s)` : `\nok: ${lista.length} avulso(s) válido(s)`);
  process.exit(ruins ? 1 : 0);
}

const arquivos = fs.readdirSync(dir).filter((n) => n.endsWith(".json")).sort();
const semana = path.basename(path.resolve(dir));
let erros = 0;
const posicoes = new Map();
const nomes = new Map();
const cores = new Set();

for (const nome of arquivos) {
  const arq = path.join(dir, nome);
  let json;
  try {
    json = JSON.parse(fs.readFileSync(arq, "utf8"));
  } catch (e) {
    console.log(`✗ ${nome}: JSON inválido (${e.message})`);
    erros++;
    continue;
  }
  const r = fichaSchema.safeParse(json);
  if (!r.success) {
    erros++;
    console.log(`✗ ${nome}`);
    for (const i of r.error.issues) console.log(`   ${i.path.join(".") || "(raiz)"}: ${i.message}`);
    continue;
  }
  const f = r.data;
  const problemas = [];
  if (f.semana !== semana) problemas.push(`semana "${f.semana}" diferente da pasta "${semana}"`);
  if (`${f.id}.json` !== nome) problemas.push(`nome do arquivo deveria ser ${f.id}.json`);
  if (f.id !== `${f.semana}-${String(f.posicao).padStart(2, "0")}`) problemas.push("id precisa terminar com a posição (ex.: -07)");
  const palavras = f.cenas.reduce((a, c) => a + c.narracao.split(/\s+/).length, 0);
  if (palavras < 140 || palavras > 150)
    problemas.push(`narração com ${palavras} palavras; use de 140 a 150 para o short ficar entre 60 e 65 s`);
  if (posicoes.has(f.posicao)) problemas.push(`posição #${f.posicao} repetida (${posicoes.get(f.posicao)})`);
  if (nomes.has(f.jogador.nome)) problemas.push(`jogador repetido (${nomes.get(f.jogador.nome)})`);
  if (!f.cor) problemas.push(`falta a cor da série ("cor": um de ${CORES_SERIE.join(", ")})`);
  else cores.add(f.cor);
  posicoes.set(f.posicao, nome);
  nomes.set(f.jogador.nome, nome);
  if (problemas.length) {
    erros++;
    console.log(`✗ ${nome}\n   ${problemas.join("\n   ")}`);
  } else {
    console.log(`✓ ${nome}  #${f.posicao} ${f.jogador.nome} · ${palavras} palavras`);
  }
}

// a cor é da série: a mesma nas dez, e diferente da semana anterior para o público ver que mudou
if (cores.size > 1) {
  console.log(`✗ cores diferentes na mesma série: ${[...cores].join(", ")} (use uma só nas dez fichas)`);
  erros++;
}
const anterior = fs
  .readdirSync(path.dirname(path.resolve(dir)))
  .filter((n) => /^\d{4}-w\d{2}$/.test(n) && n < semana)
  .sort()
  .at(-1);
if (anterior && cores.size === 1) {
  const arqs = fs.readdirSync(path.join(path.dirname(path.resolve(dir)), anterior)).filter((n) => n.endsWith(".json"));
  const corAnterior = arqs.length ? (JSON.parse(fs.readFileSync(path.join(path.dirname(path.resolve(dir)), anterior, arqs[0]), "utf8")).cor ?? corDaSemana(anterior)) : null;
  if (corAnterior && cores.has(corAnterior)) {
    console.log(`✗ a cor "${corAnterior}" é a mesma da série anterior (${anterior}); escolha outra`);
    erros++;
  }
}

const faltam = [...Array(10)].map((_, i) => i + 1).filter((p) => !posicoes.has(p));
if (faltam.length) {
  console.log(`✗ faltam as posições: ${faltam.map((p) => `#${p}`).join(", ")}`);
  erros++;
}
console.log(erros ? `\n${erros} problema(s)` : `\nsemana ${semana} ok: 10 fichas válidas`);
process.exit(erros ? 1 : 0);
