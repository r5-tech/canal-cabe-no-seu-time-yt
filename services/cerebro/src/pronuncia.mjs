// Dicionário de pronúncia (cerebro/pronuncia.json): como a voz fala cada nome. Só o áudio muda; a legenda
// mantém a grafia. O serviço de voz relê o arquivo quando ele muda e o sincronizar-repo.sh faz commit e push.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config, log } from "./config.mjs";

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Palavra inteira, a mesma regra do serviço de voz (services/tts/pronuncia.py) e do voz.mjs. */
const temNome = (texto, grafia) => new RegExp(`(?<![\\p{L}\\p{N}_])${escRe(grafia)}(?![\\p{L}\\p{N}_])`, "u").test(texto);

const LEIA = "Como a voz fala cada nome (só o áudio; a legenda mantém a grafia). Editado pelo painel (Pronúncia) ou à mão.";

/** { nomes: [{ grafia, fala, nota?, em? }] }, em ordem alfabética de grafia. */
export function ler() {
  try {
    const d = JSON.parse(fs.readFileSync(config.pronunciaPath, "utf8"));
    return Array.isArray(d.nomes) ? d.nomes : [];
  } catch (e) {
    if (e.code !== "ENOENT") throw new Error(`pronuncia.json inválido: ${e.message}`);
    return [];
  }
}

function gravar(nomes) {
  nomes.sort((a, b) => a.grafia.localeCompare(b.grafia, "pt-BR"));
  const tmp = `${config.pronunciaPath}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify({ _leia: LEIA, nomes }, null, 2)}\n`);
  fs.renameSync(tmp, config.pronunciaPath); // troca de uma vez: o serviço de voz nunca lê pela metade
}

const limpar = (s, max) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Cria ou atualiza a entrada de `grafia`. `original`: a grafia antes da edição (para renomear).
 * Devolve o texto para o aviso do painel.
 */
export function salvar({ grafia, fala, nota, original }) {
  grafia = limpar(grafia, 60);
  fala = limpar(fala, 80);
  nota = limpar(nota, 200);
  original = limpar(original, 60);
  if (!grafia || !fala) throw new Error("preencha como se escreve e como se fala");
  if (grafia === fala) throw new Error("a pronúncia está igual à grafia: nada a trocar");
  if (/[\\{}[\]<>]/.test(grafia + fala)) throw new Error("use só letras, acentos, espaço, hífen e apóstrofo");
  const nomes = ler();
  const de = original || grafia;
  const atual = nomes.find((n) => n.grafia === de);
  if (de !== grafia && nomes.some((n) => n.grafia === grafia)) throw new Error(`"${grafia}" já está no dicionário`);
  const em = new Date().toISOString().slice(0, 10);
  if (atual) Object.assign(atual, { grafia, fala, em }, nota ? { nota } : { nota: undefined });
  else nomes.push({ grafia, fala, ...(nota ? { nota } : {}), em });
  gravar(nomes);
  log(`pronúncia: ${de !== grafia ? `${de} → ` : ""}${grafia} = ${fala}`);
  return atual ? `Pronúncia de "${grafia}" atualizada: ${fala}` : `"${grafia}" entrou no dicionário: ${fala}`;
}

export function remover(grafia) {
  const nomes = ler();
  const resto = nomes.filter((n) => n.grafia !== grafia);
  if (resto.length === nomes.length) throw new Error(`"${grafia}" não está no dicionário`);
  gravar(resto);
  log(`pronúncia: ${grafia} removido`);
  return `"${grafia}" saiu do dicionário`;
}

// ── 🔊 ouvir: uma frase curta no serviço de voz, gravada em data/public/teste-pronuncia ──
const PASTA_TESTE = () => path.join(config.dataDir, "public", "teste-pronuncia");
const nomeTeste = (frase) => crypto.createHash("sha1").update(frase).digest("hex").slice(0, 16);

/** A frase do teste: o nome numa frase de narração, para ouvir a tônica no meio da fala. */
export const fraseTeste = (grafia) => `E o destaque da rodada foi ${limpar(grafia, 60)}. Cabe no seu time?`;

/** Uma frase só com os nomes, separados por vírgula: ouvir a pronúncia de uma ficha (ou semana) de uma vez. */
export const fraseNomes = (nomes) => `${nomes.map((n) => limpar(n, 60)).filter(Boolean).slice(0, 15).join(", ")}.`;

/** 🔊 de um nome do dicionário: ele dentro de uma frase de narração. Devolve { nome, aviso }. */
export const ouvir = (grafia, motor) => sintetizarTeste(fraseTeste(grafia), motor);
/** 🔊 dos nomes de uma ficha ou semana. Devolve { nome, aviso }. */
export const ouvirNomes = (nomes, motor) => sintetizarTeste(fraseNomes(nomes), motor);

/**
 * O que, no serviço de voz, muda o áudio: a versão (código e motor da produção) e, no Gemini, voz e modelo.
 * Entra no nome dos testes, para um teste antigo não tocar depois de uma correção ou de trocar a voz.
 */
async function estadoVoz() {
  try {
    const r = await fetch(`${config.ttsUrl}/saude`, { signal: AbortSignal.timeout(3000) });
    return r.ok ? await r.json() : {};
  } catch {
    return {};
  }
}
const chaveEstado = (e, motor) => `${e.versao ?? ""}${motor === "gemini" ? `|${e.gemini?.voz ?? ""}|${e.gemini?.modelo ?? ""}` : ""}`;

/** Qual voz o Gemini usou: a pronta de teste avisa que a sua não está configurada. */
export function avisoVozGemini(e) {
  const g = e?.gemini;
  if (!g) return null;
  return g.vozPropria
    ? `Gemini com a sua voz (${g.voz})`
    : `⚠️ Gemini com a voz pronta "${g.voz}", não a sua: crie a sua voz no Google AI Studio e ponha o ID em GEMINI_VOZ (services/worker/.env), depois docker compose up -d tts`;
}

/**
 * Gera `frase` no serviço de voz (ou reaproveita, se nem a frase, nem o dicionário dos nomes dela, nem o
 * serviço de voz mudaram) e devolve { nome do wav, aviso de qual voz o Gemini usou }.
 */
async function sintetizarTeste(frase, motor) {
  motor = motor === "gemini" ? "gemini" : undefined; // undefined: o motor da produção
  const estado = await estadoVoz();
  const usados = ler().filter((n) => temNome(frase, n.grafia)).map((n) => `${n.grafia}=${n.fala}`).join(";");
  const nome = nomeTeste(`${frase}|${usados}${motor ? `|${motor}` : ""}|${chaveEstado(estado, motor)}`);
  const aviso = motor === "gemini" ? avisoVozGemini(estado) : null;
  if (fs.existsSync(path.join(PASTA_TESTE(), `${nome}.wav`))) return { nome, aviso };
  await pedirVoz({ texto: frase, arquivo: `teste-pronuncia/${nome}.wav`, ...(motor ? { motor } : {}) });
  // só os testes mais recentes ficam
  const velhos = fs.readdirSync(PASTA_TESTE()).filter((n) => n.endsWith(".wav")).map((n) => [n, fs.statSync(path.join(PASTA_TESTE(), n)).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(30);
  for (const [n] of velhos) fs.rmSync(path.join(PASTA_TESTE(), n), { force: true });
  return { nome, aviso };
}

/** POST /sintetizar no serviço de voz, com mensagens que fazem sentido no painel. */
async function pedirVoz(corpo) {
  const r = await fetch(`${config.ttsUrl}/sintetizar`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(290_000), // o Chatterbox em CPU pode estar ocupado com um vídeo
  }).catch((e) => {
    const cod = e.cause?.code ?? e.code;
    if (e.name === "TimeoutError") throw new Error("o serviço de voz está ocupado (renderizando ou carregando o modelo); tente daqui a pouco");
    if (cod === "ECONNREFUSED") throw new Error("o serviço de voz está iniciando; tente de novo em 1 ou 2 minutos (se continuar: docker compose logs --tail=50 tts)");
    if (cod === "ENOTFOUND" || cod === "EAI_AGAIN") throw new Error("o serviço de voz (container tts) não está rodando: docker compose ps tts e docker compose logs --tail=50 tts");
    throw new Error(`serviço de voz fora do ar (${cod ?? e.message})`);
  });
  if (!r.ok) {
    const txt = await r.text();
    let det = txt;
    try {
      det = JSON.parse(txt).detail ?? txt;
    } catch {}
    throw new Error(r.status === 422 && corpo.motor ? "o serviço de voz ainda não tem o motor Gemini (docker compose up -d --build tts)" : `serviço de voz respondeu ${r.status}: ${String(det).slice(0, 300)}`);
  }
  return r.json();
}

// ── 🎙 comparar: a narração de uma ficha no Gemini, cena a cena, ao lado da voz atual ──
const PASTA_COMPARAR = (id) => path.join(config.dataDir, "public", "teste-voz", id);
const MANIFESTO = (id) => path.join(PASTA_COMPARAR(id), "gemini.json");
const lerManifesto = (id) => {
  try {
    return JSON.parse(fs.readFileSync(MANIFESTO(id), "utf8"));
  } catch {
    return {};
  }
};
/** O que o áudio de uma cena diz: a narração e o dicionário dos nomes dela. */
function chaveTexto(texto, nomes) {
  const usados = nomes.filter((n) => temNome(texto, n.grafia)).map((n) => `${n.grafia}=${n.fala}`).join(";");
  return nomeTeste(`${texto}|${usados}`);
}

/**
 * As cenas da ficha com a versão Gemini da narração atual: Map cena -> nome do arquivo. Uma cena cuja
 * narração ou dicionário mudou some até ser gerada de novo.
 */
export function cenasGemini(id, narracoes, nomes = ler()) {
  const man = lerManifesto(id);
  const out = new Map();
  narracoes.forEach((t, i) => {
    const cena = `cena-${String(i + 1).padStart(2, "0")}`;
    const e = man[cena];
    if (e && e.texto === chaveTexto(t, nomes) && fs.existsSync(path.join(PASTA_COMPARAR(id), e.arquivo))) out.set(cena, e.arquivo);
  });
  return out;
}

/**
 * Gera no Gemini as cenas que faltam ou mudaram (narração, dicionário, serviço de voz, voz ou modelo do Gemini);
 * todas, com `forcar`. Devolve o texto do aviso.
 */
export async function compararGemini(id, narracoes, { forcar = false } = {}) {
  if (!/^(\d{4}-w\d{2}-\d{2}|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})$/.test(id)) throw new Error("ficha inválida");
  const nomes = ler();
  const pasta = PASTA_COMPARAR(id);
  fs.mkdirSync(pasta, { recursive: true });
  const estado = await estadoVoz();
  const man = lerManifesto(id);
  let feitas = 0;
  const avisos = [];
  for (const [i, texto] of narracoes.entries()) {
    const cena = `cena-${String(i + 1).padStart(2, "0")}`;
    const chave = chaveTexto(texto, nomes);
    const completa = nomeTeste(`${chave}|${chaveEstado(estado, "gemini")}`);
    const arq = `gemini-${cena}-${completa.slice(0, 10)}.wav`;
    if (!forcar && man[cena]?.completa === completa && fs.existsSync(path.join(pasta, arq))) continue;
    const r = await pedirVoz({ texto, arquivo: `teste-voz/${id}/${arq}`, motor: "gemini" });
    avisos.push(...(r.avisos ?? []));
    for (const n of fs.readdirSync(pasta)) if (n.startsWith(`gemini-${cena}-`) && n !== arq) fs.rmSync(path.join(pasta, n), { force: true });
    man[cena] = { arquivo: arq, texto: chave, completa };
    fs.writeFileSync(MANIFESTO(id), JSON.stringify(man));
    feitas++;
  }
  log(`comparar no Gemini: ${id}, ${feitas} cena(s)`);
  const base = feitas ? `Narração no Gemini pronta (${feitas} cena${feitas > 1 ? "s" : ""}): ouça ao lado da voz atual em cada cena` : "As cenas já estavam geradas no Gemini";
  return [avisos.length ? `${base}. ⚠️ ${avisos.length} cena(s) com conferência fraca` : base, avisoVozGemini(estado)].filter(Boolean).join(". ");
}

export function arquivoComparacao(id, nome) {
  if (!/^(\d{4}-w\d{2}-\d{2}|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})$/.test(id) || !/^gemini-cena-\d{2}-[0-9a-f]{10}\.wav$/.test(nome)) return null;
  const arq = path.join(PASTA_COMPARAR(id), nome);
  return fs.existsSync(arq) ? arq : null;
}

export function arquivoTeste(nome) {
  if (!/^[0-9a-f]{16}$/.test(nome)) return null;
  const arq = path.join(PASTA_TESTE(), `${nome}.wav`);
  return fs.existsSync(arq) ? arq : null;
}

// ── prévia da voz: o que do dicionário a narração usa e os nomes próprios que ela tem ──

// palavras que abrem frase com maiúscula sem ser nome
const COMUNS = new Set(
  "ele ela eles elas mas com sem na no nas nos em por para pra pro quem que esse essa isso este esta isto agora hoje cabe seu sua seus suas foi são tem teve gol um uma uns umas os as aos até dos das pelo pela pelos pelas se não sim já ainda então aqui lá mais menos depois antes quando onde como também só nenhum ninguém todo toda tudo cada muito pouco qual quais vai vem era fez faz olha veja sabe pois porque enquanto contra entre sobre desde nessa nesse naquela naquele essa número top time jogador clube série neste nesta nisso disso daí dali assim aí bem bom boa melhor pior grande primeiro primeira segundo segunda terceiro dois duas três quatro cinco seis sete oito nove dez".split(" "),
);

/** Grafia com cara de estrangeira: k/w/y, consoante dobrada (fora rr/ss), sch/th/ph/sh/gh/ck, ou final que o português não tem. */
export const pareceEstrangeiro = (w) => /[kwy]|([bcdfgjlmnpqtvz])\1|sch|th|ph|sh|gh|ck|[^aeiouáéíóúâêôãõàsrlmzx]$/i.test(w);

/**
 * { usados: [{grafia, fala}], nomes: [nomes próprios fora do dicionário, os de cara estrangeira primeiro],
 *   estrangeiros: [o subconjunto que mais vale conferir] }.
 * Palavra com maiúscula que só aparece abrindo frase não conta (pode ser só a maiúscula da frase).
 */
export function infoDoTexto(texto, nomes = ler()) {
  const usados = nomes.filter((n) => temNome(texto, n.grafia)).map(({ grafia, fala }) => ({ grafia, fala }));
  const meio = new Set(); // aparece no meio da frase
  const inicio = new Set();
  for (const m of texto.matchAll(/(?<![\p{L}\p{N}_])\p{Lu}[\p{Ll}'’-]{2,}(?![\p{L}\p{N}_])/gu)) {
    const w = m[0];
    const min = w.toLowerCase();
    if (COMUNS.has(min) || new RegExp(`(?<![\\p{L}])${escRe(min)}(?![\\p{L}])`, "u").test(texto)) continue; // aparece minúscula: palavra comum
    if (usados.some((u) => temNome(u.grafia, w))) continue; // já coberto por uma entrada ("Premier" de "Premier League")
    const antes = texto.slice(0, m.index).trimEnd();
    (antes === "" || /[.!?…:"“]$/.test(antes) ? inicio : meio).add(w);
  }
  const lista = [...meio, ...[...inicio].filter((w) => !meio.has(w) && pareceEstrangeiro(w))];
  const estrangeiros = lista.filter(pareceEstrangeiro);
  return { usados, nomes: [...estrangeiros, ...lista.filter((w) => !estrangeiros.includes(w))].slice(0, 30), estrangeiros };
}

/**
 * A narração em pedaços, para a prévia: { t } texto comum, { t, fala } nome trocado pelo dicionário,
 * { t, novo: true, estrangeiro } nome próprio que não está no dicionário (estrangeiro: vale conferir).
 */
export function marcarTexto(texto, nomes = ler()) {
  const fora = new Set(infoDoTexto(texto, nomes).nomes);
  const dic = new Map(nomes.map((n) => [n.grafia, n.fala]));
  const alts = [...dic.keys(), ...fora].sort((a, b) => b.length - a.length).map(escRe);
  if (!alts.length) return [{ t: texto }];
  const rx = new RegExp(`(?<![\\p{L}\\p{N}_])(${alts.join("|")})(?![\\p{L}\\p{N}_])`, "gu");
  const out = [];
  let ult = 0;
  for (const m of texto.matchAll(rx)) {
    if (m.index > ult) out.push({ t: texto.slice(ult, m.index) });
    out.push(dic.has(m[1]) ? { t: m[1], fala: dic.get(m[1]) } : { t: m[1], novo: true, estrangeiro: pareceEstrangeiro(m[1]) });
    ult = m.index + m[1].length;
  }
  if (ult < texto.length) out.push({ t: texto.slice(ult) });
  return out;
}

/** O áudio de uma cena já narrada (data/public/audio/<id>/cena-NN.wav), ou null. */
export function arquivoCena(id, cena) {
  if (!/^(\d{4}-w\d{2}-\d{2}|(?:avulso|rumor)-\d{4}-\d{2}-\d{2})$/.test(id) || !/^cena-\d{2}$/.test(cena)) return null;
  const arq = path.join(config.dataDir, "public", "audio", id, `${cena}.wav`);
  return fs.existsSync(arq) ? arq : null;
}
