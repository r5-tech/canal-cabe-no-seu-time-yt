// Valida as fichas de uma semana contra o schema do vídeo, antes do commit.
// Uso: node tools/validar-fichas.mjs fichas/2026-w49
//      node tools/validar-fichas.mjs fichas/avulsos/2026-12-12.json   (short avulso; ou a pasta fichas/avulsos)
//      node tools/validar-fichas.mjs fichas/rumores/2026-12-22.json   (short de rumor; ou a pasta fichas/rumores)
// (precisa de `npm install` em packages/video, de onde vem o zod)
import fs from "node:fs";
import path from "node:path";
import { CORES_SERIE, corDaSemana, fichaSchema } from "../packages/video/src/schema.ts";

const dir = process.argv[2];
if (!dir) throw new Error("uso: node tools/validar-fichas.mjs fichas/2026-w49 (ou fichas/avulsos/2026-12-12.json, fichas/rumores/2026-12-22.json)");

/** Semana ISO ("2026-w50") de uma data YYYY-MM-DD. */
function semanaIso(ymd) {
  const t = new Date(`${ymd}T12:00:00Z`);
  const dia = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dia);
  const ano = t.getUTCFullYear();
  const sem = Math.ceil(((t - Date.UTC(ano, 0, 1)) / 86_400_000 + 1) / 7);
  return `${ano}-w${String(sem).padStart(2, "0")}`;
}

const semAcento = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Todos os textos de um valor (cenas, capa...), para procurar palavras proibidas. */
const textos = (v) => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(textos) : v && typeof v === "object" ? Object.values(v).flatMap(textos) : []);

/** Enquanto o negócio não é oficial, o vídeo não pode dar a contratação como feita. */
const PROIBIDAS_SEM_OFICIAL = ["fechou", "fechado com", "fechada com", "acertou com", "acertado com", "assinou", "contratou", "contratado", "oficializou", "anunciou"];

/** Regras editoriais do short de rumor (as estruturais estão no schema). */
function problemasDoRumor(f) {
  const r = f.rumor;
  const problemas = [];
  const narracao = semAcento(f.cenas.map((c) => c.narracao).join(" "));
  if (!new RegExp(`(^|[^a-z0-9])${escapar(semAcento(r.fonte))}([^a-z0-9]|$)`).test(narracao))
    problemas.push(`a narração precisa citar o veículo do rumor ("${r.fonte}") pelo menos uma vez`);
  if (r.estagio !== "oficial") {
    const tela = [...textos(f.cenas), ...textos(f.capa ?? {}), f.youtube?.titulo ?? "", f.youtube?.descricao ?? ""].join(" \n ");
    const achadas = PROIBIDAS_SEM_OFICIAL.filter((p) => new RegExp(`(^|[^a-z])${escapar(p)}([^a-z]|$)`).test(semAcento(tela)));
    const clube = escapar(r.clubeInteressado.toLowerCase());
    for (const m of tela.toLowerCase().matchAll(new RegExp(`(é d[oa]|reforço d[oa]|novo jogador d[oa]) ${clube}`, "g"))) achadas.push(m[0]);
    if (achadas.length)
      problemas.push(`estágio "${r.estagio}": o texto dá o negócio como feito (${[...new Set(achadas)].join(", ")}); use "quer", "monitora", "fez proposta", "negocia"`);
  }
  return problemas;
}

// short avulso ou de rumor: um arquivo por dia em fichas/avulsos/ ou fichas/rumores/, validado sozinho (sem contagem, sem série)
const pastaAvulsa = (p) => ["avulsos", "rumores"].includes(path.basename(path.resolve(p)));
if (dir.endsWith(".json") || pastaAvulsa(dir)) {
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
    const pasta = path.basename(path.dirname(path.resolve(arq)));
    if (!f.avulso) problemas.push('falta "avulso": true (fichas do top 10 ficam na pasta da semana)');
    if ("posicao" in json) problemas.push("short avulso não tem posição (tire o campo posicao)");
    if (pasta === "rumores" && !f.rumor) problemas.push('ficha em fichas/rumores precisa do campo "rumor"');
    if (pasta === "avulsos" && f.rumor) problemas.push("short de rumor fica em fichas/rumores, não em fichas/avulsos");
    if (f.rumor) problemas.push(...problemasDoRumor(f));
    if (f.publicarEm && nome !== `${f.publicarEm}.json`) problemas.push(`nome do arquivo deveria ser ${f.publicarEm}.json`);
    if (f.publicarEm && f.semana !== semanaIso(f.publicarEm)) problemas.push(`semana deveria ser ${semanaIso(f.publicarEm)} (a do dia ${f.publicarEm})`);
    const palavras = f.cenas.reduce((a, c) => a + c.narracao.split(/\s+/).length, 0);
    if (palavras < 140 || palavras > 150) problemas.push(`narração com ${palavras} palavras; use de 140 a 150 para o short ficar entre 60 e 65 s`);
    if (!f.cor) problemas.push(`falta a cor ("cor": um de ${CORES_SERIE.join(", ")})`);
    if (problemas.length) {
      ruins++;
      console.log(`✗ ${nome}\n   ${problemas.join("\n   ")}`);
    } else
      console.log(
        `✓ ${nome}  ${f.rumor ? `rumor ${f.jogador.nome} → ${f.rumor.clubeInteressado} (${f.rumor.estagio})` : `avulso ${f.jogador.nome}`} · ${f.publicarEm} · ${palavras} palavras`,
      );
  }
  console.log(ruins ? `\n${ruins} problema(s)` : `\nok: ${lista.length} ficha(s) válida(s)`);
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
