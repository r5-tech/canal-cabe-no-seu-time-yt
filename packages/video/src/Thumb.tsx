import "@fontsource/anton";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import React from "react";
import { AbsoluteFill } from "remotion";
import { Marca } from "./Identidade";
import type { Ficha, Longo } from "./schema";
import { caber, COR, TEXTO, TITULO } from "./visual";

/**
 * Thumbnails (capas) do YouTube. Sem elas, o YouTube mostra o primeiro frame do vídeo, que no short é
 * o gancho ainda contando do zero ("R$ 0,0 mi") e, no longo, a abertura vazia.
 * Gerar: node scripts/thumb.mjs ../../data/prontos/2026-w49-01.json   (ou o <semana>-longo.json)
 */

/* ---------- Short · 1080×1920 ----------
 * O Shorts corta a capa no feed e põe o título por cima da parte de baixo: o essencial fica entre y 260 e 1450.
 */
export const THUMB_SHORT = { w: 1080, h: 1920 };

export const ThumbShort: React.FC<{ ficha: Ficha }> = ({ ficha }) => {
  const g = ficha.cenas[0];
  const gancho = g.tipo === "gancho" ? g : null;
  const grande = ficha.capa?.grande ?? gancho?.numero ?? `#${ficha.posicao}`;
  const linha = ficha.capa?.linha ?? gancho?.rotulo ?? "";
  const nome = ficha.jogador.nome.toUpperCase();
  const info = [ficha.jogador.posicao, ficha.jogador.clube, ficha.jogador.idade ? `${ficha.jogador.idade} anos` : null]
    .filter(Boolean)
    .join(" · ")
    .toUpperCase();
  return (
    <AbsoluteFill style={{ background: COR.fundo }}>
      <svg width={THUMB_SHORT.w} height={THUMB_SHORT.h} style={{ position: "absolute" }}>
        <polygon points="0,1180 1080,960 1080,1060 0,1280" fill={COR.fundo2} />
        <g opacity={0.18}>
          <Marca cx={900} cy={1650} r={260} contorno={false} opDots={0.6} />
        </g>
      </svg>

      {/* selo do top 10 */}
      <div style={{ position: "absolute", top: 250, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 26 }}>
        <div style={{ background: COR.acento, borderRadius: 16, padding: "6px 30px", fontFamily: TITULO, fontSize: 84, color: COR.fundo, lineHeight: 1.15 }}>
          TOP 10
        </div>
        <div style={{ fontFamily: TITULO, fontSize: 150, color: COR.branco, lineHeight: 1 }}>#{ficha.posicao}</div>
      </div>

      {/* jogador */}
      <div
        style={{
          position: "absolute",
          top: 470,
          left: 50,
          right: 50,
          textAlign: "center",
          fontFamily: TITULO,
          fontSize: caber(nome, 170, 10),
          lineHeight: 1.02,
          color: COR.branco,
        }}
      >
        {nome}
      </div>
      <div
        style={{
          position: "absolute",
          top: 700,
          left: 60,
          right: 60,
          textAlign: "center",
          fontFamily: TEXTO,
          fontWeight: 700,
          fontSize: caber(info, 40, 40),
          color: COR.cinza,
        }}
      >
        {info}
      </div>

      {/* o número do gancho */}
      <div
        style={{
          position: "absolute",
          top: 790,
          left: 40,
          right: 40,
          textAlign: "center",
          fontFamily: TITULO,
          fontSize: caber(grande, 330, 5),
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
            top: 1180,
            left: 60,
            right: 60,
            textAlign: "center",
            fontFamily: TITULO,
            fontSize: caber(linha, 84, 20),
            lineHeight: 1.1,
            color: COR.branco,
          }}
        >
          {linha}
        </div>
      ) : null}

      {/* a pergunta do canal */}
      <div style={{ position: "absolute", top: 1330, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div style={{ background: COR.vermelho, borderRadius: 18, padding: "10px 34px", fontFamily: TITULO, fontSize: 76, color: COR.fundo, lineHeight: 1.15 }}>
          CABE NO SEU TIME?
        </div>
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
      <svg width={THUMB_LONGO.w} height={THUMB_LONGO.h} style={{ position: "absolute" }}>
        <polygon points="0,560 1280,330 1280,400 0,630" fill={COR.fundo2} />
        <Marca cx={1020} cy={330} r={205} />
      </svg>
      <div style={{ position: "absolute", left: 56, top: 50, width: 700 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <div style={{ background: COR.acento, borderRadius: 12, padding: "2px 22px", fontFamily: TITULO, fontSize: 86, color: COR.fundo, lineHeight: 1.15 }}>
            TOP {n}
          </div>
          <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 30, color: COR.cinza, lineHeight: 1.2 }}>
            DO #{n}
            <br />
            AO #1
          </div>
        </div>
        <div style={{ fontFamily: TITULO, fontSize: caber(tema, 112, 18), lineHeight: 1.04, color: COR.branco, marginTop: 26 }}>{tema}</div>
      </div>
      <div style={{ position: "absolute", left: 56, bottom: 52, display: "flex" }}>
        <div style={{ background: COR.vermelho, borderRadius: 14, padding: "6px 26px", fontFamily: TITULO, fontSize: 64, color: COR.fundo, lineHeight: 1.15 }}>
          QUEM CABE NO SEU TIME?
        </div>
      </div>
      <div style={{ position: "absolute", left: 815, width: 410, top: 560, textAlign: "center", fontFamily: TITULO, fontSize: 54, color: COR.acento }}>
        QUEM É O Nº 1?
      </div>
    </AbsoluteFill>
  );
};
