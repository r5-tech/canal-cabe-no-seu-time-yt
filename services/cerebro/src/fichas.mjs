import fs from "node:fs";
import path from "node:path";
import { config } from "./config.mjs";

const RE_SEMANA = /^\d{4}-w\d{2}$/;

/** Semanas com pasta em fichas/ (a "exemplo" fica de fora), da mais nova para a mais antiga. */
export function semanasComFichas() {
  if (!fs.existsSync(config.fichasDir)) return [];
  return fs
    .readdirSync(config.fichasDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && RE_SEMANA.test(d.name))
    .map((d) => d.name)
    .sort()
    .reverse();
}

const palavras = (s) => String(s ?? "").trim().split(/\s+/).filter(Boolean).length;

/** Lê uma ficha e devolve o JSON mais um resumo pronto para o painel. Erro de JSON vira { erro }. */
export function lerFicha(arquivo) {
  try {
    const f = JSON.parse(fs.readFileSync(arquivo, "utf8"));
    const narracao = (f.cenas ?? []).map((c) => c.narracao ?? "").join(" ");
    return { ...f, arquivo, palavras: palavras(narracao) };
  } catch (e) {
    return { id: path.basename(arquivo, ".json"), arquivo, erro: e.message };
  }
}

/** As fichas de uma semana, do #10 ao #1 (a ordem de publicação). */
export function fichasDaSemana(semana) {
  if (!RE_SEMANA.test(semana ?? "")) return [];
  const dir = path.join(config.fichasDir, semana);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith(".json"))
    .map((n) => lerFicha(path.join(dir, n)))
    .sort((a, b) => (b.posicao ?? 0) - (a.posicao ?? 0));
}

/** Shorts avulsos: fichas/avulsos/<dia>.json, por dia. */
export const caminhoAvulso = (dia) => path.join(config.fichasDir, "avulsos", `${dia}.json`);
export function fichasAvulsas() {
  const dir = path.join(config.fichasDir, "avulsos");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))
    .sort()
    .map((n) => lerFicha(path.join(dir, n)));
}

/** Shorts de rumor: fichas/rumores/<dia>.json, por dia. */
export const caminhoRumor = (dia) => path.join(config.fichasDir, "rumores", `${dia}.json`);
export function fichasRumores() {
  const dir = path.join(config.fichasDir, "rumores");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n))
    .sort()
    .map((n) => lerFicha(path.join(dir, n)));
}

/** "#7" no top 10, "Rumor" no short de rumor, "Avulso" no short avulso. */
export const rotuloFicha = (f) => (f?.rumor || String(f?.id ?? "").startsWith("rumor-") ? "Rumor" : f?.avulso || f?.posicao === 0 ? "Avulso" : `#${f?.posicao}`);

/** Arquivo da ficha, relativo ao repositório (para mostrar no painel). */
export const arquivoDaFicha = (f) =>
  f.rumor ? `fichas/rumores/${f.publicarEm}.json` : f.avulso ? `fichas/avulsos/${f.publicarEm}.json` : `fichas/${f.semana}/${f.id}.json`;

/** Uma ficha pelo id ("2026-w50-07", "avulso-2026-12-12" ou "rumor-2026-12-22"). */
export function ficha(id) {
  const av = String(id ?? "").match(/^avulso-(\d{4}-\d{2}-\d{2})$/);
  if (av) return fs.existsSync(caminhoAvulso(av[1])) ? lerFicha(caminhoAvulso(av[1])) : null;
  const ru = String(id ?? "").match(/^rumor-(\d{4}-\d{2}-\d{2})$/);
  if (ru) return fs.existsSync(caminhoRumor(ru[1])) ? lerFicha(caminhoRumor(ru[1])) : null;
  const m = String(id ?? "").match(/^(\d{4}-w\d{2})-\d{2}$/);
  if (!m) return null;
  const arquivo = path.join(config.fichasDir, m[1], `${id}.json`);
  return fs.existsSync(arquivo) ? lerFicha(arquivo) : null;
}

/** Faixa de palavras da narração que dá 60–65 s com a voz do canal. */
export const META_PALAVRAS = [140, 150];
