import "@fontsource/anton";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame } from "remotion";
import { CenaConteudo } from "./Cenas";
import type { Cena, Ficha, Longo, TrechoLongo } from "./schema";
import { Legenda } from "./ShortScout";
import { normalizar, ORDINAIS } from "./textosLongo";
import { FPS, tempoDasPalavras } from "./timing";
import { ALTURA_LONGO, type BlocoJogador, LARGURA_LONGO, layoutLongo, type LayoutLongo, ordemDaContagem } from "./timingLongo";
import { caber, COR, Entra, TEXTO, TITULO, useEntrada } from "./visual";

export type LongoScoutProps = Longo;

const VOLUME_MUSICA = 0.08;

/** Painel da direita: a faixa útil do short (y 290 a 1400 de 1080×1920) reduzida. */
const CORTE = { topo: 290, altura: 1110 };
const PAINEL = { escala: 0.78, direita: 60, topo: 178 };
const painelL = 1080 * PAINEL.escala;
const painelA = CORTE.altura * PAINEL.escala;
const painelX = LARGURA_LONGO - PAINEL.direita - painelL;
/** coluna da esquerda: do x 60 até antes do painel */
const COL = { x: 60, largura: painelX - 60 - 70 };

const Fundo: React.FC = () => (
  <AbsoluteFill style={{ background: COR.fundo }}>
    <svg width={LARGURA_LONGO} height={ALTURA_LONGO} style={{ position: "absolute" }}>
      <polygon points={`0,860 ${LARGURA_LONGO},640 ${LARGURA_LONGO},700 0,920`} fill={COR.fundo2} />
    </svg>
  </AbsoluteFill>
);

/** Em que parte do vídeo o frame está: muda o selo e o contador do topo. */
function momento(lay: LayoutLongo, f: number) {
  if (f < lay.abertura.dur) return { tipo: "abertura" as const };
  const j = lay.jogadores.find((b) => f >= b.inicio && f < b.inicio + b.dur);
  if (j) return { tipo: "jogador" as const, ficha: j.ficha };
  return { tipo: "final" as const };
}

const textoContador = (posicao: number) => (posicao === 1 ? "É O Nº 1" : `FALTAM ${posicao - 1} ATÉ O Nº 1`);

/** Marca, posição, contador "faltam N até o nº 1", tema e barra de progresso do vídeo inteiro. */
const Cabecalho: React.FC<{ longo: Longo; lay: LayoutLongo }> = ({ longo, lay }) => {
  const f = useCurrentFrame();
  const m = momento(lay, f);
  const maior = Math.max(...longo.fichas.map((x) => x.posicao));
  const selo = m.tipo === "jogador" ? `TOP ${maior} · #${m.ficha.posicao}` : `TOP ${maior}`;
  const contador = m.tipo === "jogador" ? textoContador(m.ficha.posicao) : m.tipo === "abertura" ? `DO #${maior} AO #1` : "RANKING FINAL";
  const ultimo = m.tipo === "jogador" && m.ficha.posicao === 1;
  return (
    <>
      <div style={{ position: "absolute", top: 40, left: 60, display: "flex", alignItems: "center", gap: 22 }}>
        <div style={{ background: COR.acento, borderRadius: 10, padding: "2px 18px", fontFamily: TITULO, fontSize: 40, color: COR.fundo }}>
          CABE NO SEU TIME
        </div>
        <div style={{ fontFamily: TITULO, fontSize: 40, color: COR.branco }}>{selo}</div>
        <div style={{ fontFamily: TEXTO, fontWeight: 600, fontSize: 26, color: COR.cinza, marginLeft: 8 }}>{longo.tema.toUpperCase()}</div>
      </div>
      <div
        style={{
          position: "absolute",
          top: 40,
          right: 60,
          border: `3px solid ${ultimo ? COR.acento : COR.branco}`,
          background: ultimo ? COR.acento : "transparent",
          borderRadius: 40,
          padding: "4px 26px",
          fontFamily: TITULO,
          fontSize: 36,
          color: ultimo ? COR.fundo : COR.branco,
        }}
      >
        {contador}
      </div>
      <div style={{ position: "absolute", top: 128, left: 60, right: 60, height: 6, background: COR.fundo2 }}>
        <div style={{ width: `${Math.min(1, f / lay.total) * 100}%`, height: "100%", background: COR.acento }} />
      </div>
    </>
  );
};

/** Gancho do longo: os números de impacto dos outros nove passam rápido e a pergunta fica no fim. */
const Abertura: React.FC<{ longo: Longo; dur: number }> = ({ longo, dur }) => {
  const f = useCurrentFrame();
  const flashes = ordemDaContagem(longo.fichas)
    .filter((x) => x.posicao !== 1)
    .map((x) => ({ posicao: x.posicao, gancho: x.cenas[0] as Extract<Cena, { tipo: "gancho" }> }));
  const inicioFlash = Math.round(1.2 * FPS);
  const pergunta = dur - Math.round(3 * FPS);
  const passo = Math.max(6, Math.floor((pergunta - inicioFlash) / Math.max(1, flashes.length)));
  const idx = Math.floor((f - inicioFlash) / passo);
  const atual = f >= inicioFlash && f < pergunta ? flashes[Math.min(idx, flashes.length - 1)] : null;
  const local = (f - inicioFlash) % passo;
  const pop = interpolate(local, [0, 5], [0.85, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const aPergunta = interpolate(f, [pergunta, pergunta + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const centro: React.CSSProperties = { position: "absolute", left: 0, right: 0, textAlign: "center" };
  return (
    <>
      {f < inicioFlash ? (
        <>
          <div style={{ ...centro, top: 250, fontFamily: TITULO, fontSize: 300, color: COR.acento, lineHeight: 1 }}>
            <Entra>TOP 10</Entra>
          </div>
          <div style={{ ...centro, top: 590, fontFamily: TITULO, fontSize: caber(longo.tema, 90, 28), color: COR.branco }}>
            <Entra atraso={6}>{longo.tema.toUpperCase()}</Entra>
          </div>
        </>
      ) : null}
      {atual ? (
        <AbsoluteFill style={{ transform: `scale(${pop})` }}>
          <div style={{ ...centro, top: 190, fontFamily: TEXTO, fontWeight: 700, fontSize: 40, color: COR.cinza }}>#{atual.posicao}</div>
          <div style={{ ...centro, top: 240, fontFamily: TITULO, fontSize: caber(atual.gancho.numero, 330, 4), color: COR.acento, lineHeight: 1.05 }}>
            {atual.gancho.numero}
          </div>
          <div style={{ ...centro, top: 640, fontFamily: TITULO, fontSize: caber(atual.gancho.rotulo, 80, 24), color: COR.branco }}>
            {atual.gancho.rotulo}
          </div>
        </AbsoluteFill>
      ) : null}
      {f >= pergunta ? (
        <div style={{ ...centro, top: 300, opacity: aPergunta, transform: `scale(${0.9 + 0.1 * aPergunta})` }}>
          <div style={{ fontFamily: TITULO, fontSize: 210, color: COR.branco, lineHeight: 1.1 }}>QUEM É O Nº 1?</div>
          <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 48, color: COR.acento, marginTop: 20 }}>fica até o final</div>
        </div>
      ) : null}
      {flashes.map((_, i) => (
        <Sequence key={i} from={inicioFlash + i * passo} durationInFrames={passo} layout="none">
          <Audio src={staticFile("assets/sfx/pop.wav")} volume={0.25} />
        </Sequence>
      ))}
      <Sequence from={pergunta} layout="none">
        <Audio src={staticFile("assets/sfx/tum-tum.wav")} volume={0.6} />
      </Sequence>
    </>
  );
};

const nomeLinha = (j: Ficha["jogador"]) => [j.posicao, j.clube, j.idade ? `${j.idade} anos` : null].filter(Boolean).join(" · ");

/** Entre um jogador e outro: o número da posição em tela cheia. */
const Cartela: React.FC<{ ficha: Ficha }> = ({ ficha }) => {
  const a = useEntrada(0, 10);
  const centro: React.CSSProperties = { position: "absolute", left: 0, right: 0, textAlign: "center" };
  return (
    <>
      <div style={{ ...centro, top: 170, fontFamily: TITULO, fontSize: 400, lineHeight: 1, color: COR.acento, opacity: a, transform: `scale(${0.8 + 0.2 * a})` }}>
        #{ficha.posicao}
      </div>
      <div style={{ ...centro, top: 620, fontFamily: TITULO, fontSize: caber(ficha.jogador.nome, 110, 22), color: COR.branco }}>
        <Entra atraso={5}>{ficha.jogador.nome.toUpperCase()}</Entra>
      </div>
      <div style={{ ...centro, top: 780, fontFamily: TEXTO, fontWeight: 700, fontSize: 40, color: COR.cinza }}>
        <Entra atraso={9}>{nomeLinha(ficha.jogador)}</Entra>
      </div>
      <Audio src={staticFile("assets/sfx/whoosh.wav")} volume={0.4} />
      <Sequence from={4} layout="none">
        <Audio src={staticFile("assets/sfx/tum-tum.wav")} volume={0.5} />
      </Sequence>
    </>
  );
};

/** A cena do short, recortada na faixa útil e reduzida para o painel da direita. */
const Painel: React.FC<{ cena: Cena; jogador: Ficha["jogador"] }> = ({ cena, jogador }) => (
  <div
    style={{
      position: "absolute",
      left: painelX,
      top: PAINEL.topo,
      width: painelL,
      height: painelA,
      overflow: "hidden",
      borderRadius: 28,
      border: `3px solid ${COR.fundo2}`,
      background: COR.fundo,
    }}
  >
    <div
      style={{
        position: "absolute",
        left: 0,
        top: -CORTE.topo * PAINEL.escala,
        width: 1080,
        height: 1920,
        transform: `scale(${PAINEL.escala})`,
        transformOrigin: "top left",
      }}
    >
      <CenaConteudo cena={cena} jogador={jogador} />
    </div>
  </div>
);

/** Coluna da esquerda: quem é o jogador. Fica parada enquanto as cenas passam no painel. */
const FichaLateral: React.FC<{ ficha: Ficha }> = ({ ficha }) => (
  <div style={{ position: "absolute", left: COL.x, top: 190, width: COL.largura }}>
    <div style={{ fontFamily: TITULO, fontSize: 170, lineHeight: 1, color: COR.acento }}>#{ficha.posicao}</div>
    <div style={{ fontFamily: TITULO, fontSize: caber(ficha.jogador.nome, 92, 16), color: COR.branco, marginTop: 10, lineHeight: 1.1 }}>
      {ficha.jogador.nome.toUpperCase()}
    </div>
    <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 34, color: COR.cinza, marginTop: 10 }}>{nomeLinha(ficha.jogador)}</div>
  </div>
);

const CenaLonga: React.FC<{ cena: Cena; dur: number; ficha: Ficha }> = ({ cena, dur, ficha }) => (
  <>
    <Painel cena={cena} jogador={ficha.jogador} />
    <Legenda
      texto={cena.narracao}
      palavras={cena.palavras}
      duracao={dur}
      tamanho={60}
      style={{ top: 660, left: COL.x, right: LARGURA_LONGO - COL.x - COL.largura, justifyContent: "flex-start" }}
    />
    {cena.audio ? <Audio src={staticFile(cena.audio)} /> : null}
    <Audio src={staticFile("assets/sfx/whoosh.wav")} volume={0.25} />
    {(cena.tipo === "gancho" && cena.alerta) || cena.tipo === "pontoFraco" ? (
      <Sequence from={cena.tipo === "gancho" ? 44 : 0} layout="none">
        <Audio src={staticFile("assets/sfx/pop.wav")} volume={0.5} />
      </Sequence>
    ) : null}
  </>
);

const Jogador: React.FC<{ bloco: BlocoJogador }> = ({ bloco }) => {
  const { ficha } = bloco;
  return (
    <>
      <Sequence durationInFrames={bloco.cartela} name="cartela">
        <Cartela ficha={ficha} />
      </Sequence>
      <Sequence from={bloco.cartela} name="ficha">
        <FichaLateral ficha={ficha} />
      </Sequence>
      {ficha.cenas.map((cena, i) => (
        <Sequence key={i} from={bloco.cenas[i].inicio} durationInFrames={bloco.cenas[i].dur} name={`${i + 1}. ${cena.tipo}`}>
          <CenaLonga cena={cena} dur={bloco.cenas[i].dur} ficha={ficha} />
        </Sequence>
      ))}
    </>
  );
};

/** Frame em que a narração diz o ordinal de cada posição ("décimo", "nono"...), para revelar a linha junto. */
function revelacoes(trecho: TrechoLongo, dur: number, fichas: Ficha[]) {
  const tempos = tempoDasPalavras(trecho, dur);
  const mapa = new Map<number, number>();
  let de = 0;
  for (const f of fichas) {
    const alvo = ORDINAIS[f.posicao];
    const i = tempos.findIndex((t, k) => k >= de && normalizar(t.palavra) === alvo);
    if (i >= 0) {
      mapa.set(f.posicao, tempos[i].inicio);
      de = i + 1;
    }
  }
  // sem a palavra (narração editada à mão): espalha pelo começo do trecho
  fichas.forEach((f, k) => {
    if (!mapa.has(f.posicao)) mapa.set(f.posicao, Math.round(12 + (k * (dur * 0.6)) / fichas.length));
  });
  const fimLista = Math.max(...mapa.values()) + Math.round(1.5 * FPS);
  return { mapa, fimLista };
}

const precoDo = (f: Ficha) => {
  const v = [...f.cenas].reverse().find((c) => c.tipo === "veredito");
  return v?.tipo === "veredito" ? v.preco : "";
};

const LinhaRanking: React.FC<{ ficha: Ficha; aparece: number }> = ({ ficha, aparece }) => {
  const f = useCurrentFrame();
  const a = interpolate(f, [aparece, aparece + 10], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const primeiro = ficha.posicao === 1;
  return (
    <div
      style={{
        height: 118,
        marginBottom: 14,
        display: "flex",
        alignItems: "center",
        gap: 24,
        padding: "0 28px",
        borderRadius: 18,
        background: primeiro ? COR.acento : COR.fundo2,
        opacity: a,
        transform: `translateX(${(1 - a) * -40}px)`,
      }}
    >
      <div style={{ width: 120, fontFamily: TITULO, fontSize: 72, color: primeiro ? COR.fundo : COR.acento }}>#{ficha.posicao}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontFamily: TITULO,
            fontSize: caber(ficha.jogador.nome, 48, 20),
            color: primeiro ? COR.fundo : COR.branco,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {ficha.jogador.nome.toUpperCase()}
        </div>
        <div
          style={{
            fontFamily: TEXTO,
            fontWeight: 600,
            fontSize: 26,
            color: primeiro ? COR.fundo : COR.cinza,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {ficha.jogador.clube}
        </div>
      </div>
      <div style={{ fontFamily: TITULO, fontSize: 44, color: primeiro ? COR.fundo : COR.branco, whiteSpace: "nowrap" }}>{precoDo(ficha)}</div>
    </div>
  );
};

/** Ranking final: os 10 em duas colunas, revelados conforme a narração, e a chamada para comentar. */
const Ranking: React.FC<{ longo: Longo; dur: number }> = ({ longo, dur }) => {
  const f = useCurrentFrame();
  const fichas = ordemDaContagem(longo.fichas);
  const { mapa, fimLista } = revelacoes(longo.encerramento, dur, fichas);
  const metade = Math.ceil(fichas.length / 2);
  const colunas = [fichas.slice(0, metade), fichas.slice(metade)];
  const aCta = interpolate(f, [fimLista, fimLista + 12], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <>
      <div style={{ position: "absolute", top: 170, left: 60, right: 60, display: "flex", gap: 40 }}>
        {colunas.map((col, i) => (
          <div key={i} style={{ flex: 1 }}>
            {col.map((x) => (
              <LinhaRanking key={x.posicao} ficha={x} aparece={mapa.get(x.posicao) ?? 0} />
            ))}
          </div>
        ))}
      </div>
      <div
        style={{
          position: "absolute",
          left: 60,
          right: 60,
          top: 870,
          textAlign: "center",
          fontFamily: TITULO,
          fontSize: 72,
          color: COR.branco,
          opacity: aCta,
          transform: `translateY(${(1 - aCta) * 30}px)`,
        }}
      >
        QUAL DELES CABE NO SEU TIME? <span style={{ color: COR.acento }}>COMENTA AÍ</span>
        <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 36, color: COR.cinza, marginTop: 6 }}>
          Toda segunda tem top 10 novo nos Shorts · inscreva-se
        </div>
      </div>
      {fichas.map((x) => (
        <Sequence key={x.posicao} from={mapa.get(x.posicao) ?? 0} layout="none">
          <Audio src={staticFile("assets/sfx/pop.wav")} volume={x.posicao === 1 ? 0.6 : 0.3} />
        </Sequence>
      ))}
    </>
  );
};

/** Legenda dos trechos de tela cheia (abertura e ranking): embaixo, no centro. */
const LegendaRodape: React.FC<{ trecho: TrechoLongo; dur: number; top: number }> = ({ trecho, dur, top }) => (
  <Legenda texto={trecho.narracao} palavras={trecho.palavras} duracao={dur} tamanho={58} style={{ top, left: 160, right: 160 }} />
);

export const LongoScout: React.FC<LongoScoutProps> = (longo) => {
  const lay = layoutLongo(longo);
  const { abertura, encerramento, total } = lay;
  return (
    <AbsoluteFill>
      <Fundo />
      <Sequence durationInFrames={abertura.dur} name="Abertura">
        <Abertura longo={longo} dur={abertura.dur} />
        <LegendaRodape trecho={longo.abertura} dur={abertura.dur} top={860} />
        {longo.abertura.audio ? <Audio src={staticFile(longo.abertura.audio)} /> : null}
      </Sequence>
      {lay.jogadores.map((b) => (
        <Sequence key={b.ficha.posicao} from={b.inicio} durationInFrames={b.dur} name={`#${b.ficha.posicao} ${b.ficha.jogador.nome}`}>
          <Jogador bloco={b} />
        </Sequence>
      ))}
      <Sequence from={encerramento.inicio} durationInFrames={encerramento.dur} name="Ranking final">
        <Ranking longo={longo} dur={encerramento.dur} />
        {longo.encerramento.audio ? <Audio src={staticFile(longo.encerramento.audio)} /> : null}
      </Sequence>
      <Cabecalho longo={longo} lay={lay} />
      {longo.musica !== "nenhuma" ? (
        <Audio
          src={staticFile(`assets/musica/${longo.musica}.wav`)}
          loop
          volume={(f) =>
            interpolate(f, [0, 10, total - 40, total], [0, VOLUME_MUSICA, VOLUME_MUSICA, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      ) : null}
    </AbsoluteFill>
  );
};
