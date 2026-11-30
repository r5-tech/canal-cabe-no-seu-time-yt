// Narração da abertura e do ranking final do vídeo longo, montada a partir das fichas da semana.
// Sem imports de propósito: o scripts/preparar-longo.mjs importa este arquivo direto no Node.

/** Ordinal por extenso (a voz lê melhor do que "#7"). */
export const ORDINAIS: Record<number, string> = {
  1: "primeiro",
  2: "segundo",
  3: "terceiro",
  4: "quarto",
  5: "quinto",
  6: "sexto",
  7: "sétimo",
  8: "oitavo",
  9: "nono",
  10: "décimo",
};

const CARDINAIS: Record<number, string> = {
  1: "um",
  2: "dois",
  3: "três",
  4: "quatro",
  5: "cinco",
  6: "seis",
  7: "sete",
  8: "oito",
  9: "nove",
  10: "dez",
};

type FichaMin = { posicao: number; jogador: { nome: string } };

const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Gancho do vídeo longo: promete o formato e segura o nº 1 para o fim. */
export function narracaoAbertura(fichas: FichaMin[]) {
  const n = fichas.length;
  const maior = Math.max(...fichas.map((f) => f.posicao));
  return [
    `${capitalizar(CARDINAIS[n] ?? String(n))} nomes, do ${ORDINAIS[maior]} ao primeiro.`,
    "Em cada um, o número que importa… e o veredito do scout: cabe ou não cabe no seu time.",
    "Quem é o número um? Só no final.",
  ].join(" ");
}

/**
 * Ranking final: lê os nomes na ordem da contagem e fecha com a chamada para comentar.
 * Cada ordinal aparece uma vez só, e o vídeo usa essas palavras para revelar cada linha na hora certa.
 */
export function narracaoEncerramento(fichas: FichaMin[]) {
  const ordem = [...fichas].sort((a, b) => b.posicao - a.posicao);
  const linhas = ordem.map((f) => (f.posicao === 1 ? `E em primeiro: ${f.jogador.nome}.` : `${capitalizar(ORDINAIS[f.posicao])}: ${f.jogador.nome}.`));
  return ["Recapitulando.", ...linhas, "Qual deles cabe no seu time? Comenta aí… e toda segunda tem top dez novo."].join(" ");
}

/** Normaliza uma palavra para comparar com o ordinal (tira pontuação e caixa). */
export const normalizar = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
