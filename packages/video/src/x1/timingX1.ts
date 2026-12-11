import { FPS } from "../timing";
import type { CenaX1, X1 } from "./schemaX1";

/** Ritmo de leitura do roteiro (palavras/segundo) para estimar a duração de cada cena. */
const PALAVRAS_POR_SEGUNDO = 2.8;
/** respiro depois da fala, antes do corte */
const RESPIRO_SEG = 0.6;
/** cartela final (comenta / segue) */
export const FINAL_X1_SEG = 3;

/** Tempo mínimo de cada cena, para as animações terminarem antes do corte. */
const minimo = (c: CenaX1) => {
  switch (c.tipo) {
    case "abertura":
      return 4.5;
    case "fichaTecnica":
      return 2 + c.linhas.length * 0.9;
    case "radar":
      return 6;
    case "duelo":
      return 2.5 + c.stats.length * 1.3;
    case "fortesFracos":
      return 6;
    case "encaixe":
      return 7;
    case "placar":
      return 3 + c.categorias.length * 0.8;
    case "veredito":
      return 5;
  }
};

export const palavrasRoteiro = (t: string) => t.split(/\s+/).filter(Boolean).length;

export const duracaoCenaX1Seg = (c: CenaX1) =>
  c.duracao ?? Math.max(minimo(c), palavrasRoteiro(c.roteiro) / PALAVRAS_POR_SEGUNDO + RESPIRO_SEG);

export const duracaoCenaX1Frames = (c: CenaX1) => Math.round(duracaoCenaX1Seg(c) * FPS);

export type Marcacao = { inicio: number; fim: number; tipo: string };

/** Início e fim (em segundos) de cada cena e da cartela final: vira o roteiro com tempos e o .srt. */
export function marcacoesX1(x: X1): { marcacoes: Marcacao[]; total: number } {
  let t = 0;
  const marcacoes: Marcacao[] = x.cenas.map((c) => {
    const d = duracaoCenaX1Frames(c);
    const m = { inicio: t / FPS, fim: (t + d) / FPS, tipo: c.tipo };
    t += d;
    return m;
  });
  const fim = Math.round(FINAL_X1_SEG * FPS);
  marcacoes.push({ inicio: t / FPS, fim: (t + fim) / FPS, tipo: "final" });
  return { marcacoes, total: t + fim };
}
