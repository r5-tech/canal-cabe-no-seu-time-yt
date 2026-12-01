import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";

import "./fontes";

/**
 * Identidade visual do canal: painel de scout.
 * Fundo azul-noite de painel de dados, um acento ciano para o que importa,
 * Barlow Condensed nos títulos e números, IBM Plex Sans no texto e IBM Plex Mono nos rótulos de dado.
 */
export const COR = {
  fundo: "#070B18",
  fundo2: "#10172C",
  linha: "#1E2A4A",
  acento: "#2DE2E6",
  acento2: "#8B7CFF",
  branco: "#EEF2FA",
  cinza: "#8590B0",
  vermelho: "#FF4F6D",
  amarelo: "#FFB23F",
};
/** Títulos e números: sempre em caixa alta, peso 800. */
export const TITULO = "'Barlow Condensed', sans-serif";
export const TEXTO = "'IBM Plex Sans', sans-serif";
/** Rótulos, fontes, eixos e "etiquetas de dado". */
export const MONO = "'IBM Plex Mono', monospace";

/** Faixa útil do conteúdo: abaixo do cabeçalho e acima da legenda e dos botões do Shorts. */
export const AREA = { topo: 290, base: 1400 };

/** 0→1 com ease-out a partir de `atraso` frames, durante `dur` frames. */
export const useEntrada = (atraso = 0, dur = 12) => {
  const f = useCurrentFrame();
  return interpolate(f, [atraso, atraso + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
};

/** Bloco que entra com fade + deslize de baixo para cima. */
export const Entra: React.FC<{ atraso?: number; dur?: number; dy?: number; style?: React.CSSProperties; children: React.ReactNode }> = ({
  atraso = 0,
  dur = 12,
  dy = 36,
  style,
  children,
}) => {
  const a = useEntrada(atraso, dur);
  return <div style={{ opacity: a, transform: `translateY(${(1 - a) * dy}px)`, ...style }}>{children}</div>;
};

/** Texto centralizado numa linha absoluta. */
export const Linha: React.FC<{ y: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ y, style, children }) => (
  <div style={{ position: "absolute", top: y, left: 60, right: 60, textAlign: "center", ...style }}>{children}</div>
);

/** Formata número no padrão brasileiro (24,05). */
export const br = (v: number, decimais = 0) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: decimais, maximumFractionDigits: decimais });

/** Ajusta o tamanho da fonte ao comprimento do texto, para nada estourar a largura. */
export const caber = (texto: string, base: number, maxChars: number) =>
  texto.length <= maxChars ? base : Math.floor((base * maxChars) / texto.length);

/* ------------------------------------------------------------------------------------------
 * A marca: um gráfico de radar de scout.
 * O contorno tracejado é o que o seu time precisa; o perfil ciano é o jogador.
 * O tracejado fica inteiro dentro do perfil: ele cabe. É a pergunta do canal em forma de dado.
 * ------------------------------------------------------------------------------------------ */
const EIXOS = 6;
/** O que o time precisa (tracejado). */
const NECESSIDADE = [0.74, 0.46, 0.66, 0.36, 0.6, 0.52];
/** O perfil do jogador (preenchido): cobre a necessidade em todos os eixos. */
const PERFIL = [0.94, 0.6, 0.86, 0.5, 0.8, 0.7];

const ponto = (cx: number, cy: number, r: number, i: number, v: number) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / EIXOS;
  return [cx + Math.cos(a) * r * v, cy + Math.sin(a) * r * v] as const;
};
const poligono = (cx: number, cy: number, r: number, vals: number[]) =>
  vals.map((v, i) => ponto(cx, cy, r, i, v).join(",")).join(" ");

/**
 * Desenha a marca centrada em (cx, cy), raio r.
 * `grade`: anéis e eixos; `detalhe`: tracejado e pontos (some em tamanhos pequenos).
 * `progresso` (0→1) anima o perfil crescendo do centro.
 */
export const Radar: React.FC<{
  cx: number;
  cy: number;
  r: number;
  grade?: boolean;
  detalhe?: boolean;
  corGrade?: string;
  progresso?: number;
}> = ({ cx, cy, r, grade = true, detalhe = true, corGrade = COR.cinza, progresso = 1 }) => {
  const sw = Math.max(1, r * 0.022);
  const perfil = PERFIL.map((v) => v * progresso);
  return (
    <g>
      {grade ? (
        <g fill="none" stroke={corGrade} strokeOpacity={0.35} strokeWidth={sw * 0.7}>
          {[1, 0.66, 0.33].map((k) => (
            <polygon key={k} points={poligono(cx, cy, r, Array(EIXOS).fill(k))} />
          ))}
          {Array.from({ length: EIXOS }, (_, i) => {
            const [x, y] = ponto(cx, cy, r, i, 1);
            return <line key={i} x1={cx} y1={cy} x2={x} y2={y} />;
          })}
        </g>
      ) : null}
      <polygon points={poligono(cx, cy, r, perfil)} fill={COR.acento} fillOpacity={0.22} stroke={COR.acento} strokeWidth={sw * 1.6} strokeLinejoin="round" />
      {detalhe ? (
        <>
          <polygon
            points={poligono(cx, cy, r, NECESSIDADE)}
            fill="none"
            stroke={COR.branco}
            strokeWidth={sw * 1.1}
            strokeDasharray={`${r * 0.06} ${r * 0.045}`}
            strokeLinejoin="round"
            opacity={0.9}
          />
          {perfil.map((v, i) => {
            const [x, y] = ponto(cx, cy, r, i, v);
            return <circle key={i} cx={x} cy={y} r={sw * 2.4} fill={COR.acento} />;
          })}
        </>
      ) : null}
    </g>
  );
};

/** Fundo de painel: grade fina, com marcas de mira nos cruzamentos principais. */
export const Grade: React.FC<{ w: number; h: number; passo?: number; opacidade?: number }> = ({ w, h, passo = 60, opacidade = 0.5 }) => {
  const vs = Array.from({ length: Math.floor(w / passo) + 1 }, (_, i) => i * passo);
  const hs = Array.from({ length: Math.floor(h / passo) + 1 }, (_, i) => i * passo);
  const cruz = passo * 4;
  return (
    <svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0 }}>
      <g stroke={COR.linha} strokeWidth={1} opacity={opacidade}>
        {vs.map((x) => (
          <line key={`v${x}`} x1={x} y1={0} x2={x} y2={h} />
        ))}
        {hs.map((y) => (
          <line key={`h${y}`} x1={0} y1={y} x2={w} y2={y} />
        ))}
      </g>
      <g stroke={COR.cinza} strokeWidth={2} opacity={opacidade * 0.6}>
        {vs.filter((x) => x % cruz === 0).flatMap((x) =>
          hs.filter((y) => y % cruz === 0).map((y) => (
            <g key={`c${x}-${y}`}>
              <line x1={x - 8} y1={y} x2={x + 8} y2={y} />
              <line x1={x} y1={y - 8} x2={x} y2={y + 8} />
            </g>
          )),
        )}
      </g>
    </svg>
  );
};

/** O nome: "CABE NO SEU TIME" no branco e o "?" no acento. */
export const Nome: React.FC<{ tamanho: number; style?: React.CSSProperties }> = ({ tamanho, style }) => (
  <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: tamanho, lineHeight: 0.95, color: COR.branco, letterSpacing: tamanho * 0.005, ...style }}>
    CABE NO SEU TIME<span style={{ color: COR.acento }}>?</span>
  </div>
);

/** Etiqueta de dado: texto mono dentro de um contorno fino. */
export const Etiqueta: React.FC<{ children: React.ReactNode; tamanho?: number; cor?: string; cheia?: boolean; style?: React.CSSProperties }> = ({
  children,
  tamanho = 30,
  cor = COR.acento,
  cheia = false,
  style,
}) => (
  <span
    style={{
      fontFamily: MONO,
      fontWeight: 600,
      fontSize: tamanho,
      letterSpacing: tamanho * 0.06,
      color: cheia ? COR.fundo : cor,
      background: cheia ? cor : "transparent",
      border: `${Math.max(2, tamanho * 0.08)}px solid ${cor}`,
      borderRadius: tamanho * 0.18,
      padding: `${tamanho * 0.14}px ${tamanho * 0.45}px`,
      whiteSpace: "nowrap",
      ...style,
    }}
  >
    {children}
  </span>
);
