import React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { CenaConteudo } from "./Cenas";
import type { Cena, Ficha, Palavra } from "./schema";
import { duracaoCenaFrames, FINAL_SEG, FPS, tempoDasPalavras } from "./timing";
import { corDaSemana } from "./schema";
import { ComPaleta, COR, Entra, Etiqueta, Grade, Linha, MONO, Nome, paletaDaSerie, Radar, TEXTO, TITULO, usePaleta } from "./visual";

export type ShortScoutProps = Ficha;

const VOLUME_MUSICA = 0.12;

/** Fundo fixo do canal: grade de painel de dados. */
const Fundo: React.FC = () => {
  const COR = usePaleta();
  return (
  <AbsoluteFill style={{ background: COR.fundo }}>
    <Grade w={1080} h={1920} />
  </AbsoluteFill>
  );
};

/** Marca, posição no top 10, tema da semana e barra de progresso. */
const Cabecalho: React.FC<{ ficha: Ficha }> = ({ ficha }) => {
  const COR = usePaleta();
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const prog = Math.min(1, f / durationInFrames);
  return (
    <>
      <div style={{ position: "absolute", top: 104, left: 60, right: 60, display: "flex", alignItems: "center", gap: 18 }}>
        <svg width={74} height={74}>
          <Radar cx={37} cy={39} r={35} detalhe={false} corGrade={COR.branco} />
        </svg>
        <Nome tamanho={56} />
        <div style={{ flex: 1 }} />
        {/* o tema já aparece embaixo do nome: no avulso, a etiqueta fica curta para o nome caber numa linha */}
        <Etiqueta tamanho={34}>{ficha.rumor ? "RUMOR" : ficha.avulso ? "EXTRA" : `TOP 10 · #${ficha.posicao}`}</Etiqueta>
      </div>
      <div
        style={{
          position: "absolute",
          top: 190,
          left: 60,
          right: 60,
          fontFamily: MONO,
          fontWeight: 500,
          fontSize: 28,
          letterSpacing: 2,
          color: COR.cinza,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {"// " + ficha.tema.toUpperCase()}
      </div>
      <div style={{ position: "absolute", top: 240, left: 60, right: 60, height: 6, background: COR.linha }}>
        <div style={{ width: `${prog * 100}%`, height: "100%", background: COR.acento }} />
      </div>
    </>
  );
};

/**
 * Legenda palavra a palavra, em blocos de até 4 palavras. No short fica acima da área dos botões;
 * o vídeo longo passa `style` e `tamanho` para posicionar na coluna da esquerda.
 */
export const Legenda: React.FC<{ texto: string; palavras?: Palavra[]; duracao: number; style?: React.CSSProperties; tamanho?: number }> = ({
  texto,
  palavras,
  duracao,
  style,
  tamanho = 66,
}) => {
  const COR = usePaleta();
  const frame = useCurrentFrame();
  const tempos = tempoDasPalavras({ narracao: texto, palavras }, duracao);
  if (!tempos.length || frame < tempos[0].inicio - 3) return null;
  const idx = tempos.findIndex((t) => frame >= t.inicio && frame < t.fim);
  const atual = frame >= tempos.at(-1)!.fim ? tempos.length - 1 : Math.max(0, idx);
  const TAM = 4;
  const bloco = Math.floor(atual / TAM);
  const visiveis = tempos.slice(bloco * TAM, bloco * TAM + TAM);
  const pop = interpolate(frame - visiveis[0].inicio, [0, 4], [0.9, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div
      style={{
        position: "absolute",
        top: 1440,
        left: 50,
        right: 50,
        display: "flex",
        flexWrap: "wrap",
        justifyContent: "center",
        gap: "0 18px",
        transform: `scale(${pop})`,
        fontFamily: TITULO, fontWeight: 800,
        fontSize: tamanho,
        lineHeight: 1.15,
        ...style,
      }}
    >
      {visiveis.map((t, i) => {
        const ativa = bloco * TAM + i === atual;
        return (
          <span key={i} style={{ color: ativa ? COR.acento : COR.branco, textShadow: "0 4px 0 #000" }}>
            {t.palavra.toUpperCase()}
          </span>
        );
      })}
    </div>
  );
};

const CenaView: React.FC<{ cena: Cena; duracao: number; ficha: Ficha }> = ({ cena, duracao, ficha }) => (
  <AbsoluteFill>
    <CenaConteudo cena={cena} jogador={ficha.jogador} />
    <Legenda texto={cena.narracao} palavras={cena.palavras} duracao={duracao} />
    {cena.audio ? <Audio src={staticFile(cena.audio)} /> : null}
    <Audio src={staticFile("assets/sfx/whoosh.wav")} volume={0.35} />
    {(cena.tipo === "gancho" && cena.alerta) || cena.tipo === "pontoFraco" ? (
      <Sequence from={cena.tipo === "gancho" ? 44 : 0} layout="none">
        <Audio src={staticFile("assets/sfx/pop.wav")} volume={0.5} />
      </Sequence>
    ) : null}
  </AbsoluteFill>
);

/** Cartela final do short avulso: sem contagem, chama para o comentário. */
const FinalAvulso: React.FC = () => {
  const COR = usePaleta();
  return (
  <>
    <Linha y={520} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 200, color: COR.acento }}>
      <Entra>?</Entra>
    </Linha>
    <Linha y={800} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 90, color: COR.branco }}>
      <Entra atraso={5}>CABE OU NÃO CABE?</Entra>
    </Linha>
    <Linha y={920} style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 52, color: COR.cinza }}>
      <Entra atraso={10}>Comenta aí</Entra>
    </Linha>
    <Linha y={1060} style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 46, color: COR.acento }}>
      <Entra atraso={16}>Segue o canal · toda segunda tem top 10</Entra>
    </Linha>
  </>
  );
};

/** Cartela final: chama para a playlist da semana. */
const Final: React.FC<{ ficha: Ficha }> = ({ ficha }) => {
  const COR = usePaleta();
  if (ficha.avulso) return <FinalAvulso />;
  return (
  <>
    <Linha y={520} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 200, color: COR.acento }}>
      <Entra>#{ficha.posicao}</Entra>
    </Linha>
    <Linha y={800} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 90, color: COR.branco }}>
      <Entra atraso={5}>{ficha.posicao === 1 ? "FECHOU O TOP 10" : "TOP 10 COMPLETO"}</Entra>
    </Linha>
    <Linha y={920} style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 52, color: COR.cinza }}>
      <Entra atraso={10}>{ficha.posicao === 1 ? "Qual faltou? Comenta aí" : "na playlist da semana"}</Entra>
    </Linha>
    <Linha y={1060} style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 46, color: COR.acento }}>
      <Entra atraso={16}>Segue o canal · toda segunda tem top 10</Entra>
    </Linha>
  </>
  );
};

export const ShortScout: React.FC<ShortScoutProps> = (ficha) => {
  let inicio = 0;
  const seqs = ficha.cenas.map((cena, i) => {
    const dur = duracaoCenaFrames(cena);
    const el = (
      <Sequence key={i} from={inicio} durationInFrames={dur} name={`${i + 1}. ${cena.tipo}`}>
        <CenaView cena={cena} duracao={dur} ficha={ficha} />
      </Sequence>
    );
    inicio += dur;
    return el;
  });
  const finalDur = Math.round(FINAL_SEG * FPS);
  const total = inicio + finalDur;

  return (
    <ComPaleta paleta={paletaDaSerie(ficha.cor ?? corDaSemana(ficha.semana))}>
    <AbsoluteFill>
      <Fundo />
      {seqs}
      <Sequence from={inicio} durationInFrames={finalDur} name="Final">
        <Final ficha={ficha} />
        <Audio src={staticFile("assets/sfx/tum-tum.wav")} volume={0.6} />
      </Sequence>
      <Cabecalho ficha={ficha} />
      {ficha.musica !== "nenhuma" ? (
        <Audio
          src={staticFile(`assets/musica/${ficha.musica}.wav`)}
          loop
          volume={(f) =>
            interpolate(f, [0, 10, total - 20, total], [0, VOLUME_MUSICA, VOLUME_MUSICA, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      ) : null}
    </AbsoluteFill>
    </ComPaleta>
  );
};
