import type { Ficha, Longo } from "./schema";
import { duracaoCenaFrames, duracaoNarradaFrames, FPS } from "./timing";

export const LARGURA_LONGO = 1920;
export const ALTURA_LONGO = 1080;

/** cartela "#N · faltam X até o nº 1" antes de cada jogador */
export const CARTELA_SEG = 2;
/** a abertura dura no mínimo isso, para os flashes caberem */
const ABERTURA_MIN_SEG = 8;
/** depois da narração do ranking, a tela final fica parada mais um pouco */
const SOBRA_FINAL_SEG = 4;

export type Bloco = { inicio: number; dur: number };
export type BlocoJogador = Bloco & { ficha: Ficha; cartela: number; cenas: Bloco[] };
export type LayoutLongo = { abertura: Bloco; jogadores: BlocoJogador[]; encerramento: Bloco; total: number };

/** Do maior número para o #1, como nos shorts. */
export const ordemDaContagem = (fichas: Ficha[]) => [...fichas].sort((a, b) => b.posicao - a.posicao);

export function layoutLongo(l: Longo): LayoutLongo {
  let t = 0;
  const abertura = { inicio: t, dur: duracaoNarradaFrames(l.abertura, ABERTURA_MIN_SEG) };
  t += abertura.dur;
  const cartela = Math.round(CARTELA_SEG * FPS);
  const jogadores = ordemDaContagem(l.fichas).map((ficha) => {
    const inicio = t;
    let c = cartela;
    const cenas = ficha.cenas.map((cena) => {
      const b = { inicio: c, dur: duracaoCenaFrames(cena) };
      c += b.dur;
      return b;
    });
    t += c;
    return { ficha, inicio, dur: c, cartela, cenas };
  });
  const encerramento = { inicio: t, dur: duracaoNarradaFrames(l.encerramento) + Math.round(SOBRA_FINAL_SEG * FPS) };
  t += encerramento.dur;
  return { abertura, jogadores, encerramento, total: t };
}

export type Capitulo = { seg: number; titulo: string };

/** Capítulos do YouTube: começam em 00:00, e cada um tem bem mais que os 10 s mínimos. */
export const capitulosLongo = (lay: LayoutLongo): Capitulo[] => [
  { seg: 0, titulo: "Abertura" },
  ...lay.jogadores.map((j) => ({
    seg: Math.floor(j.inicio / FPS),
    titulo: `#${j.ficha.posicao} ${j.ficha.jogador.nome} · ${j.ficha.jogador.clube}`,
  })),
  { seg: Math.floor(lay.encerramento.inicio / FPS), titulo: "Ranking final" },
];
