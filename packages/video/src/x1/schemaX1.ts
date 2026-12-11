import { z } from "zod";

/**
 * Série "Quem é melhor no X1?": dois jogadores (ou dois reforços sondados pelo mesmo clube) lado a lado.
 * Só vídeo: a narração é gravada e editada à parte (CapCut). Cada cena traz o `roteiro` (o que falar),
 * e o render grava junto do mp4 o roteiro com o tempo de cada cena (.roteiro.md) e um .srt guia.
 */

/** Lado do duelo: "a" (laranja, à esquerda / em cima) ou "b" (azul, à direita / embaixo). */
export const LADOS = ["a", "b"] as const;
export type Lado = (typeof LADOS)[number];
const lado = z.enum(LADOS);
const vencedor = z.enum(["a", "b", "empate"]);

/** Posições que o campinho da cena `encaixe` sabe desenhar. */
export const FORMACOES = ["4-3-3", "4-2-3-1", "4-4-2", "4-1-4-1", "3-5-2", "3-4-3"] as const;
/** Códigos das vagas no campinho (os que existem dependem da formação; veja campo.ts). */
export const VAGAS = ["GOL", "LD", "ZD", "ZC", "ZE", "LE", "ALD", "ALE", "VOL", "VD", "VE", "MC", "MD", "ME", "MEI", "PD", "PE", "SA", "CA", "CD", "CE"] as const;
export type Vaga = (typeof VAGAS)[number];

/**
 * Onde cada vaga fica no campinho da cena `encaixe`, por formação.
 * Campo em pé, atacando para cima: x de 0 (esquerda) a 1 (direita), y de 0 (gol adversário) a 1 (o nosso).
 */
type Pos = [number, number];
const DEFESA4: Partial<Record<Vaga, Pos>> = { GOL: [0.5, 0.93], LD: [0.86, 0.72], ZD: [0.62, 0.79], ZE: [0.38, 0.79], LE: [0.14, 0.72] };
const DEFESA3: Partial<Record<Vaga, Pos>> = { GOL: [0.5, 0.93], ZD: [0.76, 0.78], ZC: [0.5, 0.81], ZE: [0.24, 0.78] };

export const FORMACAO: Record<(typeof FORMACOES)[number], Partial<Record<Vaga, Pos>>> = {
  "4-3-3": { ...DEFESA4, VOL: [0.5, 0.6], MD: [0.69, 0.46], ME: [0.31, 0.46], PD: [0.85, 0.22], CA: [0.5, 0.13], PE: [0.15, 0.22] },
  "4-2-3-1": { ...DEFESA4, VD: [0.62, 0.59], VE: [0.38, 0.59], PD: [0.85, 0.34], MEI: [0.5, 0.37], PE: [0.15, 0.34], CA: [0.5, 0.13] },
  "4-4-2": { ...DEFESA4, MD: [0.86, 0.47], VD: [0.6, 0.52], VE: [0.4, 0.52], ME: [0.14, 0.47], CD: [0.63, 0.17], CE: [0.37, 0.17] },
  "4-1-4-1": { ...DEFESA4, VOL: [0.5, 0.62], PD: [0.86, 0.4], MD: [0.64, 0.45], ME: [0.36, 0.45], PE: [0.14, 0.4], CA: [0.5, 0.14] },
  "3-5-2": { ...DEFESA3, ALD: [0.88, 0.47], VOL: [0.5, 0.6], MD: [0.68, 0.43], ME: [0.32, 0.43], ALE: [0.12, 0.47], CD: [0.63, 0.17], CE: [0.37, 0.17] },
  "3-4-3": { ...DEFESA3, ALD: [0.88, 0.5], VD: [0.62, 0.55], VE: [0.38, 0.55], ALE: [0.12, 0.5], PD: [0.82, 0.22], CA: [0.5, 0.13], PE: [0.18, 0.22] },
};

/** Campos comuns a toda cena: o roteiro (texto para você narrar) manda na duração. */
const base = {
  /** o que narrar nesta cena (não vira áudio nem legenda: vai para o .roteiro.md e o .srt) */
  roteiro: z.string().min(1),
  /** duração forçada em segundos; sem ela, sai do tamanho do roteiro */
  duracao: z.number().min(2).max(30).optional(),
  /** recado para a edição (corte, b-roll, efeito); só aparece no .roteiro.md */
  edicao: z.string().optional(),
};

/** Abertura: o contexto (quem sonda), os dois nomes e o VS. */
const abertura = z.object({
  tipo: z.literal("abertura"),
  topo: z.string().max(30),
  pergunta: z.string().max(24).default("QUEM É MELHOR NO X1?"),
  ...base,
});

/** Ficha técnica lado a lado ("tale of the tape"): idade, altura, pé, valor, contrato... */
const fichaTecnica = z.object({
  tipo: z.literal("fichaTecnica"),
  titulo: z.string().max(20).default("FICHA TÉCNICA"),
  linhas: z
    .array(z.object({ rotulo: z.string().max(16), a: z.string().max(14), b: z.string().max(14), vence: vencedor.optional() }))
    .min(2)
    .max(6),
  ...base,
});

/** Radar sobreposto: 5 ou 6 atributos de 0 a 100 (nota do canal, a partir dos números das fontes). */
const radar = z.object({
  tipo: z.literal("radar"),
  titulo: z.string().max(20).default("O PERFIL"),
  sub: z.string().max(34).optional(),
  eixos: z
    .array(z.object({ nome: z.string().max(12), a: z.number().min(0).max(100), b: z.number().min(0).max(100) }))
    .min(5)
    .max(6),
  ...base,
});

/** Números frente a frente, em barras espelhadas; quem vence cada linha acende. */
const duelo = z.object({
  tipo: z.literal("duelo"),
  titulo: z.string().max(16),
  sub: z.string().max(36).optional(),
  stats: z
    .array(
      z.object({
        nome: z.string().max(22),
        a: z.number(),
        b: z.number(),
        decimais: z.number().int().min(0).max(2).default(0),
        sufixo: z.string().max(3).default(""),
        /** faltas, perdas de posse...: o menor vence */
        menorMelhor: z.boolean().default(false),
      }),
    )
    .min(2)
    .max(5),
  ...base,
});

/** Pontos fortes e fracos de um dos dois (uma cena para cada). */
const fortesFracos = z.object({
  tipo: z.literal("fortesFracos"),
  lado,
  fortes: z.array(z.string().max(30)).min(1).max(3),
  fracos: z.array(z.string().max(30)).min(1).max(3),
  ...base,
});

/** Encaixe no time: o campinho na formação do clube, a vaga de cada um e uma nota de encaixe (0–100). */
const encaixe = z.object({
  tipo: z.literal("encaixe"),
  titulo: z.string().max(20).default("ENCAIXA NO TIME?"),
  a: z.object({ vaga: z.enum(VAGAS), nota: z.number().min(0).max(100), motivo: z.string().max(34) }),
  b: z.object({ vaga: z.enum(VAGAS), nota: z.number().min(0).max(100), motivo: z.string().max(34) }),
  ...base,
});

/** Placar das categorias: cada linha dá um ponto para um lado (ou empate). */
const placar = z.object({
  tipo: z.literal("placar"),
  titulo: z.string().max(18).default("O PLACAR"),
  categorias: z.array(z.object({ nome: z.string().max(18), vencedor })).min(3).max(7),
  ...base,
});

/** Fechamento: a opinião do canal (opcional) e a pergunta para o comentário. */
const veredito = z.object({
  tipo: z.literal("veredito"),
  topo: z.string().max(30).default("O VEREDITO"),
  /** quem o canal levaria; sem ele, o vídeo deixa a decisão para o público */
  escolha: lado.optional(),
  linha: z.string().max(34),
  pergunta: z.string().max(22).default("QUEM VOCÊ LEVA?"),
  ...base,
});

export const cenaX1Schema = z.discriminatedUnion("tipo", [abertura, fichaTecnica, radar, duelo, fortesFracos, encaixe, placar, veredito]);

const jogador = z.object({
  nome: z.string(),
  /** como aparece grande na tela (sobrenome ou apelido); padrão: o nome */
  curto: z.string().max(12).optional(),
  clube: z.string(),
  posicao: z.string().max(16),
  idade: z.number().int().optional(),
  /** sigla do país (BRA, COL...) */
  pais: z.string().max(3).optional(),
});

export const x1Schema = z
  .object({
    /** ex.: x1-01 (número do episódio) */
    id: z.string().regex(/^x1-\d{2,3}$/),
    formato: z.literal("x1"),
    episodio: z.number().int().min(1),
    /** o time da pergunta: quem sonda os dois, a formação e a vaga em disputa */
    time: z.object({
      nome: z.string().max(16),
      formacao: z.enum(FORMACOES),
      /** a vaga em disputa, para o cabeçalho ("PONTA") */
      vaga: z.string().max(16),
    }),
    a: jogador,
    b: jogador,
    /** cores dos dois lados; o padrão é laranja × azul (as duas se distinguem também para daltônicos) */
    cores: z.object({ a: z.string().regex(/^#[0-9A-Fa-f]{6}$/), b: z.string().regex(/^#[0-9A-Fa-f]{6}$/) }).optional(),
    cenas: z.array(cenaX1Schema).min(4).max(12),
    /** obrigatório: todo número do vídeo precisa de fonte */
    fontes: z.array(z.object({ titulo: z.string(), url: z.string().url() })).min(1),
    youtube: z
      .object({ titulo: z.string().optional(), descricao: z.string().optional(), tags: z.array(z.string()).optional() })
      .optional(),
    /** preenchido pelo calculateMetadata (Root.tsx): início e fim de cada cena, para o roteiro e o .srt */
    marcacoes: z.array(z.object({ inicio: z.number(), fim: z.number(), tipo: z.string() })).optional(),
  })
  .superRefine((f, ctx) => {
    if (f.cenas[0].tipo !== "abertura") ctx.addIssue({ code: "custom", message: "a primeira cena precisa ser a abertura" });
    if (f.cenas.at(-1)!.tipo !== "veredito") ctx.addIssue({ code: "custom", message: "a última cena precisa ser o veredito" });
    for (const l of LADOS) {
      if (!f.cenas.some((c) => c.tipo === "fortesFracos" && c.lado === l))
        ctx.addIssue({ code: "custom", message: `falta a cena fortesFracos do lado "${l}" (os dois precisam de pontos fracos)` });
    }
    if (!f.cenas.some((c) => c.tipo === "encaixe")) ctx.addIssue({ code: "custom", message: "falta a cena de encaixe no time" });
    for (const c of f.cenas) {
      if (c.tipo !== "encaixe") continue;
      const vagas = Object.keys(FORMACAO[f.time.formacao]);
      for (const l of LADOS)
        if (!vagas.includes(c[l].vaga))
          ctx.addIssue({ code: "custom", message: `vaga ${c[l].vaga} não existe no ${f.time.formacao} (use ${vagas.join(", ")})` });
    }
  });

export type X1 = z.infer<typeof x1Schema>;
export type CenaX1 = z.infer<typeof cenaX1Schema>;
export type JogadorX1 = z.infer<typeof jogador>;
