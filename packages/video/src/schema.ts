import { z } from "zod";

/** "narrador" = voz clonada (Chatterbox); as outras são do Kokoro, o motor reserva. */
export const VOZES = ["narrador", "pm_alex", "pm_santa", "pf_dora"] as const;
export const MUSICAS = ["scout-01", "nenhuma"] as const;
/** Cor de cada série nos shorts (valores em visual.tsx → SERIES). O vídeo longo usa sempre a cor do canal. */
export const CORES_SERIE = ["verde", "laranja", "roxo", "rosa", "azul", "dourado"] as const;
export type CorSerieNome = (typeof CORES_SERIE)[number];

/** Sem `cor` na ficha, a série ganha uma cor pela semana: semanas seguidas nunca repetem. */
export const corDaSemana = (semana: string): CorSerieNome => CORES_SERIE[Number(semana.slice(-2)) % CORES_SERIE.length];

export const palavraSchema = z.object({ palavra: z.string(), inicio: z.number(), fim: z.number() });

/** Campos comuns a toda cena: a narração manda na duração. */
const base = {
  narracao: z.string().min(1),
  /** duração forçada em segundos (opcional; senão vem do áudio ou da estimativa) */
  duracao: z.number().optional(),
  /** preenchidos pelo preparar.mjs (serviço de voz) */
  audio: z.string().optional(),
  duracaoAudio: z.number().optional(),
  palavras: z.array(palavraSchema).optional(),
};

/** Abertura: número grande que conta do zero, rótulo e um alerta em faixa vermelha. */
const gancho = z.object({
  tipo: z.literal("gancho"),
  numero: z.string().max(8),
  rotulo: z.string().max(28),
  sub: z.string().max(28).optional(),
  alerta: z.string().max(40).optional(),
  ...base,
});

/** Até 4 marcos na carreira (ano + duas linhas). */
const linhaDoTempo = z.object({
  tipo: z.literal("linhaDoTempo"),
  titulo: z.string().max(22).default("A HISTÓRIA"),
  itens: z
    .array(
      z.object({
        ano: z.string().max(6),
        linha1: z.string().max(28),
        linha2: z.string().max(30).optional(),
        destaque: z.boolean().default(false),
      }),
    )
    .min(2)
    .max(4),
  ...base,
});

/** Um número que conta até o valor (gols, assistências, desarmes...). */
const numero = z.object({
  tipo: z.literal("numero"),
  valor: z.number(),
  decimais: z.number().int().min(0).max(2).default(0),
  prefixo: z.string().max(4).default(""),
  sufixo: z.string().max(4).default(""),
  rotulo: z.string().max(22),
  sub: z.string().max(34).optional(),
  ...base,
});

/** Comparação em barras horizontais (ex.: xG+xA contra os outros da liga). */
const barras = z.object({
  tipo: z.literal("barras"),
  titulo: z.string().max(18),
  sub: z.string().max(30).optional(),
  decimais: z.number().int().min(0).max(2).default(2),
  barras: z
    .array(z.object({ nome: z.string().max(22), valor: z.number(), destaque: z.boolean().default(false) }))
    .min(2)
    .max(5),
  ...base,
});

/** Curiosidade/detalhe: um texto grande no meio com contexto embaixo. */
const destaque = z.object({
  tipo: z.literal("destaque"),
  topo: z.string().max(30).optional(),
  grande: z.string().max(10),
  linha: z.string().max(30),
  nota: z.string().max(34).optional(),
  alerta: z.string().max(34).optional(),
  ...base,
});

/** O lado ruim: toda ficha precisa de um, é o que dá credibilidade ao canal. */
const pontoFraco = z.object({
  tipo: z.literal("pontoFraco"),
  titulo: z.string().max(20).default("O PONTO FRACO"),
  itens: z.array(z.string().max(30)).min(1).max(3),
  ...base,
});

/** Fechamento: preço, contexto e a pergunta com ✅/❌. */
const veredito = z.object({
  tipo: z.literal("veredito"),
  topo: z.string().max(26),
  preco: z.string().max(10),
  conversao: z.string().max(26).optional(),
  tag: z.string().max(26).optional(),
  pergunta: z.string().max(20).default("CABE NO SEU TIME?"),
  ...base,
});

/**
 * Estágio do rumor: decide o que o texto pode afirmar.
 * especulacao = clube "monitora"/"avalia" · negociacao = conversas confirmadas por veículo ·
 * proposta = valor ou proposta reportada · oficial = anunciado pelo clube.
 */
export const ESTAGIOS_RUMOR = ["especulacao", "negociacao", "proposta", "oficial"] as const;

/**
 * Short de rumor de mercado (fichas/rumores/<dia>.json): o rumor é o gancho e a análise compara o
 * jogador com o titular da posição no clube interessado. Ver tecnico/spec-pauta-rumor.md no projeto.
 */
export const rumorSchema = z.object({
  clubeInteressado: z.string().min(1).max(30),
  estagio: z.enum(ESTAGIOS_RUMOR),
  /** veículo que deu o rumor (ex.: "ge", "TNH1"); precisa ser citado na narração */
  fonte: z.string().min(1).max(40),
  /** link da matéria; precisa estar também em `fontes` */
  url: z.string().url(),
  /** data da matéria (YYYY-MM-DD) */
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** titular atual da posição no clube interessado, ou "sem titular definido" */
  titularComparado: z.string().min(1).max(40),
  /** erick = pedido pelo /rumor ou pelo front; busca = achado pela tarefa diária */
  origem: z.enum(["erick", "busca"]).default("erick"),
});

export const cenaSchema = z.discriminatedUnion("tipo", [gancho, linhaDoTempo, numero, barras, destaque, pontoFraco, veredito]);

export const fichaSchema = z
  .object({
    /** ex.: 2026-w48-07; short avulso: avulso-2026-12-12; rumor: rumor-2026-12-22 */
    id: z.string().regex(/^(\d{4}-w\d{2}-\d{2}|(avulso|rumor)-\d{4}-\d{2}-\d{2})$/),
    /** semana ISO do lançamento, ex.: 2026-w48 */
    semana: z.string().regex(/^\d{4}-w\d{2}$/),
    /**
     * Short avulso: um jogador num dia sem short do top 10 (pauta do dia no painel). Fica em
     * fichas/avulsos/<dia>.json, não tem posição (#N), não entra no vídeo longo nem na playlist da semana.
     */
    avulso: z.boolean().optional(),
    /** Short de rumor de mercado: um avulso (avulso: true) em fichas/rumores/<dia>.json, com id rumor-<dia>. */
    rumor: rumorSchema.optional(),
    /** colocação no top 10 (o #10 abre, o #1 fecha); 0 no short avulso */
    posicao: z.number().int().min(0).max(10).default(0),
    /** título da série da semana, ex.: "Barganhas de fim de contrato" */
    tema: z.string().max(40),
    /**
     * Opcional: data (YYYY-MM-DD) em que o short sai, no HORARIO_DIARIO. Sem ela, o worker usa a regra
     * da semana (Seg #10 … Sex #6, Sáb #1, Dom #2; #5–#3 só no longo). Serve para semanas fora do padrão.
     */
    publicarEm: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    /** cor da série nos shorts e nas capas deles; a mesma nas dez fichas da semana */
    cor: z.enum(CORES_SERIE).optional(),
    jogador: z.object({
      nome: z.string(),
      clube: z.string(),
      posicao: z.string(),
      idade: z.number().int().optional(),
    }),
    voz: z.enum(VOZES).default("narrador"),
    velocidade: z.number().default(1.15),
    musica: z.enum(MUSICAS).default("scout-01"),
    cenas: z.array(cenaSchema).min(3).max(8),
    /** obrigatório: todo número do vídeo precisa de fonte */
    fontes: z.array(z.object({ titulo: z.string(), url: z.string().url() })).min(1),
    youtube: z
      .object({ titulo: z.string().optional(), descricao: z.string().optional(), tags: z.array(z.string()).optional() })
      .optional(),
    /**
     * Thumbnail (capa) do short no YouTube. Opcional: sem ela, a capa usa o número e o rótulo do gancho.
     * `grande` é o número/palavra em destaque; `linha` vai logo abaixo.
     */
    capa: z.object({ grande: z.string().max(10).optional(), linha: z.string().max(28).optional() }).optional(),
    /** Arte do jogador para a capa hero: PNG transparente em public/ (ex.: "arte/2026-w50-05.png"), feito de foto AUTORIZADA. */
    arte: z.string().optional(),
  })
  .superRefine((f, ctx) => {
    if (f.rumor && !f.avulso) ctx.addIssue({ code: "custom", message: 'rumor é um short avulso: falta "avulso": true' });
    if (f.avulso) {
      const prefixo = f.rumor ? "rumor" : "avulso";
      if (!f.publicarEm) ctx.addIssue({ code: "custom", message: `short ${prefixo} precisa de publicarEm (o dia)` });
      else if (f.id !== `${prefixo}-${f.publicarEm}`) ctx.addIssue({ code: "custom", message: `id do ${prefixo} precisa ser ${prefixo}-${f.publicarEm}` });
    } else {
      if (!f.id.startsWith(f.semana)) ctx.addIssue({ code: "custom", message: "id precisa começar pela semana" });
      if (f.posicao < 1) ctx.addIssue({ code: "custom", message: "falta a posição no top 10 (1 a 10)" });
    }
    if (f.cenas[0].tipo !== "gancho") ctx.addIssue({ code: "custom", message: "a primeira cena precisa ser o gancho" });
    if (f.cenas.at(-1)!.tipo !== "veredito") ctx.addIssue({ code: "custom", message: "a última cena precisa ser o veredito" });
    if (!f.cenas.some((c) => c.tipo === "pontoFraco")) ctx.addIssue({ code: "custom", message: "falta a cena de ponto fraco" });
    if (f.rumor) {
      if (!f.cenas.some((c) => c.tipo === "barras"))
        ctx.addIssue({ code: "custom", message: "rumor precisa de uma cena barras: o jogador contra o titular do clube interessado" });
      if (!f.fontes.some((x) => x.url === f.rumor!.url))
        ctx.addIssue({ code: "custom", message: "rumor.url (a matéria do rumor) precisa estar também em fontes" });
    }
  })
  // avulso: posição sempre 0. O Remotion mistura as props padrão da composição (uma ficha de exemplo, com
  // posição) nas da ficha, então a posição que vier junto é ignorada aqui; o validador cobra o campo ausente.
  .transform((f) => (f.avulso ? { ...f, posicao: 0 } : f));

export type Ficha = z.infer<typeof fichaSchema>;
export type Cena = z.infer<typeof cenaSchema>;
export type Palavra = z.infer<typeof palavraSchema>;

/** Trecho narrado do vídeo longo (abertura e ranking final), com a voz preenchida pelo preparar-longo.mjs. */
const trechoLongo = z.object(base);

/**
 * Vídeo longo da semana (1920×1080): abertura, os 10 jogadores com as mesmas cenas e áudios dos shorts
 * e o ranking final. Montado pelo scripts/preparar-longo.mjs a partir das fichas prontas.
 */
export const longoSchema = z.object({
  /** ex.: 2026-w49-longo */
  id: z.string().regex(/^\d{4}-w\d{2}-longo$/),
  formato: z.literal("longo"),
  semana: z.string().regex(/^\d{4}-w\d{2}$/),
  tema: z.string().max(40),
  musica: z.enum(MUSICAS).default("scout-01"),
  abertura: trechoLongo,
  /** em qualquer ordem; o vídeo vai do maior número para o #1 */
  fichas: z.array(fichaSchema).min(3).max(10),
  encerramento: trechoLongo,
  /** preenchido pelo calculateMetadata (Root.tsx): o render grava ao lado do mp4 para a descrição do YouTube */
  capitulos: z.array(z.object({ seg: z.number(), titulo: z.string() })).optional(),
});

export type Longo = z.infer<typeof longoSchema>;
export type TrechoLongo = z.infer<typeof trechoLongo>;
