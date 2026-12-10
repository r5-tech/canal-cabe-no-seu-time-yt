import React from "react";
import { AbsoluteFill } from "remotion";
import { corDaSemana, type Ficha, type Longo } from "./schema";
import { caber, ComPaleta, COR, Etiqueta, Grade, MONO, Nome, paletaDaSerie, Radar, TEXTO, TITULO, usePaleta } from "./visual";

/**
 * Thumbnails (capas) do YouTube, na identidade do painel de scout (visual.tsx).
 * Sem elas, o YouTube mostra o primeiro frame do vídeo, que no short é o gancho ainda contando
 * do zero ("R$ 0,0 mi") e, no longo, a abertura vazia.
 * Gerar: node scripts/thumb.mjs ../../data/prontos/2026-w49-01.json   (ou o <semana>-longo.json)
 */

/* ---------- Short · 1080×1920 ----------
 * O Shorts corta a capa no feed e põe o título por cima da parte de baixo: o essencial fica entre y 220 e 1450.
 */
export const THUMB_SHORT = { w: 1080, h: 1920 };

/** Capa do short nas cores da série (as mesmas do vídeo); a do longo fica com as do canal. */
export const ThumbShort: React.FC<{ ficha: Ficha }> = ({ ficha }) => (
  <ComPaleta paleta={paletaDaSerie(ficha.cor ?? corDaSemana(ficha.semana))}>
    <CapaShort ficha={ficha} />
  </ComPaleta>
);

const CapaShort: React.FC<{ ficha: Ficha }> = ({ ficha }) => {
  const COR = usePaleta();
  const g = ficha.cenas[0];
  const gancho = g.tipo === "gancho" ? g : null;
  const grande = ficha.capa?.grande ?? gancho?.numero ?? (ficha.avulso ? "?" : `#${ficha.posicao}`);
  const linha = ficha.capa?.linha ?? gancho?.rotulo ?? "";
  const nome = ficha.jogador.nome.toUpperCase();
  const info = [ficha.jogador.posicao, ficha.jogador.clube, ficha.jogador.idade ? `${ficha.jogador.idade} anos` : null]
    .filter(Boolean)
    .join(" · ")
    .toUpperCase();
  return (
    <AbsoluteFill style={{ background: COR.fundo }}>
      <Grade w={THUMB_SHORT.w} h={THUMB_SHORT.h} />
      <svg width={THUMB_SHORT.w} height={THUMB_SHORT.h} style={{ position: "absolute" }}>
        {/* o radar atrás do número, apagado: a marca sem disputar a leitura */}
        <g opacity={0.2}>
          <Radar cx={540} cy={960} r={430} />
        </g>
      </svg>

      {/* selo do top 10 (no avulso, o tema) */}
      <div style={{ position: "absolute", top: 230, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 28 }}>
        {ficha.avulso ? (
          <Etiqueta tamanho={58} cheia>
            {ficha.tema.toUpperCase()}
          </Etiqueta>
        ) : (
          <>
            <Etiqueta tamanho={58} cheia>
              TOP 10
            </Etiqueta>
            <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 170, color: COR.branco, lineHeight: 1 }}>#{ficha.posicao}</div>
          </>
        )}
      </div>

      {/* jogador */}
      <div
        style={{
          position: "absolute",
          top: 440,
          left: 50,
          right: 50,
          textAlign: "center",
          fontFamily: TITULO,
          fontWeight: 800,
          fontSize: caber(nome, 190, 10),
          lineHeight: 1,
          color: COR.branco,
        }}
      >
        {nome}
      </div>
      <div
        style={{
          position: "absolute",
          top: 680,
          left: 60,
          right: 60,
          textAlign: "center",
          fontFamily: MONO,
          fontWeight: 600,
          fontSize: caber(info, 34, 40),
          letterSpacing: 2,
          color: COR.cinza,
        }}
      >
        {info}
      </div>

      {/* o número do gancho */}
      <div
        style={{
          position: "absolute",
          top: 760,
          left: 40,
          right: 40,
          textAlign: "center",
          fontFamily: TITULO,
          fontWeight: 800,
          fontSize: caber(grande, 400, 5),
          lineHeight: 1.05,
          color: COR.acento,
        }}
      >
        {grande}
      </div>
      {linha ? (
        <div
          style={{
            position: "absolute",
            top: 1190,
            left: 60,
            right: 60,
            textAlign: "center",
            fontFamily: TITULO,
            fontWeight: 800,
            fontSize: caber(linha, 92, 20),
            lineHeight: 1.05,
            color: COR.branco,
          }}
        >
          {linha}
        </div>
      ) : null}

      {/* a pergunta do canal */}
      <div style={{ position: "absolute", top: 1330, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <Nome tamanho={96} style={{ background: COR.fundo2, border: `3px solid ${COR.linha}`, borderRadius: 18, padding: "10px 34px" }} />
      </div>
    </AbsoluteFill>
  );
};

/* ---------- Vídeo longo · 1280×720 (o tamanho que o YouTube recomenda) ----------
 * O canto de baixo à direita fica livre: é onde o YouTube põe a duração.
 */
export const THUMB_LONGO = { w: 1280, h: 720 };

export const ThumbLongo: React.FC<{ longo: Longo }> = ({ longo }) => {
  const n = longo.fichas.length;
  // o selo já diz "TOP 10": "Top 10 da Série B 2026" vira "SÉRIE B 2026"
  const tema = (longo.tema.replace(/^\s*top\s*\d+\s*(d[aoe]s?\s+)?/i, "").trim() || longo.tema).toUpperCase();
  return (
    <AbsoluteFill style={{ background: COR.fundo }}>
      <Grade w={THUMB_LONGO.w} h={THUMB_LONGO.h} passo={40} />
      <svg width={THUMB_LONGO.w} height={THUMB_LONGO.h} style={{ position: "absolute" }}>
        <Radar cx={1015} cy={315} r={225} />
      </svg>
      <div style={{ position: "absolute", left: 56, top: 52, width: 700 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <Etiqueta tamanho={44} cheia>
            TOP {n}
          </Etiqueta>
          <span style={{ fontFamily: MONO, fontWeight: 600, fontSize: 26, letterSpacing: 2, color: COR.cinza }}>
            // DO #{n} AO #1
          </span>
        </div>
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(tema, 150, 14), lineHeight: 0.95, color: COR.branco, marginTop: 30 }}>{tema}</div>
      </div>
      <div style={{ position: "absolute", left: 56, bottom: 56 }}>
        <Nome tamanho={92} />
        <div style={{ fontFamily: TEXTO, fontWeight: 600, fontSize: 30, color: COR.cinza, marginTop: 8 }}>
          Números, contexto e o veredito de cada um
        </div>
      </div>
      <div style={{ position: "absolute", left: 790, width: 450, top: 568, textAlign: "center" }}>
        <Etiqueta tamanho={34}>QUEM É O Nº 1?</Etiqueta>
      </div>
    </AbsoluteFill>
  );
};
