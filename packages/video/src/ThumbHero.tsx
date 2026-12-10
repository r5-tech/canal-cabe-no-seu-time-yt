import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { corDaSemana, type Ficha } from "./schema";
import { caber, ComPaleta, Etiqueta, Grade, MONO, Nome, paletaDaSerie, Radar, TITULO, usePaleta, type Paleta } from "./visual";

/**
 * Capa "hero": o jogador grande com contorno neon, linhas de velocidade atrás
 * e o nome em bloco, no estilo das capas de "gols & skills", mas com o número de scout no lugar da temporada.
 * Sem foto e sem escudo (regra do canal): o jogador é a pixel art, e o selo é a marca do canal.
 * Se a ficha tiver `arte` (PNG transparente em public/), usa ela; senão, o busto genérico abaixo.
 * Gerar: node scripts/thumb.mjs <ficha>.json --hero  (short) · --hero --largo (16:9) · --estilo=silhueta|mascote
 */

/* ---------- busto em pixel art, uniforme genérico na cor da série ---------- */
// H cabelo · S pele · s sombra da pele · E olho · M boca · J camisa · j sombra da camisa · W gola
const BUSTO = [
  "........HHHHHHHH........",
  "......HHHHHHHHHHHH......",
  ".....HHHHHHHHHHHHHH.....",
  ".....HHHHHHHHHHHHHH.....",
  ".....HSSSSSSSSSSSSH.....",
  ".....SSSSSSSSSSSSSS.....",
  "....sSSEESSSSSSEESSs....",
  "....sSSSSSSSSSSSSSSs....",
  ".....SSSSSSsSSSSSSS.....",
  ".....SSSSSSsSSSSSSS.....",
  ".....sSSSSSSSSSSSSs.....",
  "......SSSsMMMMsSSS......",
  ".......sSSSSSSSSs.......",
  "........sSSSSSSs........",
  ".........ssSSss.........",
  ".........sSSSSs.........",
  "......JJJWsSSsWJJJ......",
  "....JJJJJJWWWWJJJJJJ....",
  "..JJJJJJJJJJJJJJJJJJJJ..",
  ".JJJJJJJJJJJJJJJJJJJJJJ.",
  ".jJJJJJJJJJJJJJJJJJJJJj.",
  "jjJJJJJJJJJJJJJJJJJJJJjj",
  "jjJJJJJJJJJJJJJJJJJJJJjj",
  "jjjJJJJJJJJJJJJJJJJJJjjj",
  "jjjJJJJJJJJJJJJJJJJJJjjj",
  "jjjJJJJJJJJJJJJJJJJJJjjj",
  "jjjjJJJJJJJJJJJJJJJJjjjj",
  "jjjjJJJJJJJJJJJJJJJJjjjj",
];

const Busto: React.FC<{ px: number; P: Paleta }> = ({ px, P }) => {
  const cores: Record<string, string> = {
    H: "#1A120C",
    S: "#9A6440",
    s: "#7A4C2E",
    E: "#120C08",
    M: "#5E3522",
    J: P.acento,
    j: `color-mix(in srgb, ${P.acento} 62%, #000)`,
    W: P.branco,
  };
  const w = BUSTO[0].length;
  return (
    <svg width={w * px} height={BUSTO.length * px} shapeRendering="crispEdges" style={{ display: "block" }}>
      {BUSTO.flatMap((linha, y) =>
        [...linha].map((c, x) => (cores[c] ? <rect key={`${x}-${y}`} x={x * px} y={y * px} width={px + 0.5} height={px + 0.5} fill={cores[c]} /> : null)),
      )}
    </svg>
  );
};


/* ---------- silhueta genérica: busto sem rosto, camisa na cor da série, número = posição no top 10 ---------- */
const Silhueta: React.FC<{ w: number; P: Paleta; numero: string }> = ({ w, P, numero }) => (
  <svg width={w} height={(w * 280) / 240} viewBox="0 0 240 280" style={{ display: "block" }}>
    <defs>
      <linearGradient id="silCamisa" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={P.acento} />
        <stop offset="1" stopColor={`color-mix(in srgb, ${P.acento} 55%, #000)`} />
      </linearGradient>
    </defs>
    <path d="M14,280 C14,205 48,172 98,160 L142,160 C192,172 226,205 226,280 Z" fill="url(#silCamisa)" />
    <path d="M98,160 L120,192 L142,160" fill="none" stroke={P.fundo} strokeWidth={6} strokeLinejoin="round" />
    <rect x={102} y={118} width={36} height={46} rx={10} fill={P.fundo2} />
    <ellipse cx={120} cy={80} rx={46} ry={54} fill={P.fundo2} />
    <ellipse cx={120} cy={80} rx={46} ry={54} fill="none" stroke={P.acento} strokeWidth={3} opacity={0.9} />
    <text x={120} y={258} textAnchor="middle" fontFamily={TITULO} fontWeight={800} fontSize={74} fill={P.fundo} opacity={0.85}>
      {numero}
    </text>
  </svg>
);

/* ---------- mascote: o olheiro (coruja com prancheta). Neutra; só o cachecol muda com a série ---------- */
const Mascote: React.FC<{ w: number; P: Paleta }> = ({ w, P }) => {
  const corpo = "#5B4637";
  const peito = "#CDB99B";
  const disco = "#EFE3CD";
  const tinta = "#1A120C";
  return (
    <svg width={w} height={(w * 280) / 240} viewBox="0 0 240 280" style={{ display: "block" }}>
      {/* corpo e asas */}
      <ellipse cx={120} cy={215} rx={92} ry={90} fill={corpo} />
      <ellipse cx={40} cy={215} rx={26} ry={58} fill="#4A382C" transform="rotate(12 40 215)" />
      <ellipse cx={120} cy={232} rx={56} ry={52} fill={peito} />
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M${96 + i * 16},${222 + (i % 2) * 14} q8,8 16,0`} fill="none" stroke={corpo} strokeWidth={3} strokeLinecap="round" />
      ))}
      {/* cabeça */}
      <path d="M38,64 L62,96 L50,40 Z" fill={corpo} />
      <path d="M202,64 L178,96 L190,40 Z" fill={corpo} />
      <ellipse cx={120} cy={112} rx={98} ry={84} fill={corpo} />
      <circle cx={80} cy={112} r={44} fill={disco} />
      <circle cx={160} cy={112} r={44} fill={disco} />
      {/* olhos: o esquerdo semicerrado, desconfiado como scout */}
      <circle cx={82} cy={114} r={27} fill="#FFFFFF" stroke={tinta} strokeWidth={3} />
      <circle cx={158} cy={114} r={27} fill="#FFFFFF" stroke={tinta} strokeWidth={3} />
      <circle cx={88} cy={118} r={13} fill={tinta} />
      <circle cx={164} cy={118} r={13} fill={tinta} />
      <circle cx={92} cy={113} r={4} fill="#FFFFFF" />
      <circle cx={168} cy={113} r={4} fill="#FFFFFF" />
      <path d="M54,104 Q82,86 110,98 L110,92 Q82,78 52,98 Z" fill={corpo} />
      <path d="M134,84 Q160,70 188,86" fill="none" stroke={tinta} strokeWidth={6} strokeLinecap="round" />
      {/* bico */}
      <path d="M120,138 L108,152 L120,172 L132,152 Z" fill="#FFB23F" stroke={tinta} strokeWidth={3} strokeLinejoin="round" />
      {/* cachecol na cor da série */}
      <path d="M44,176 Q120,206 196,176 L200,196 Q120,228 40,196 Z" fill={P.acento} stroke={tinta} strokeWidth={3} />
      <path d="M150,204 L170,206 L166,262 L146,258 Z" fill={P.acento} stroke={tinta} strokeWidth={3} />
      {/* prancheta */}
      <g transform="rotate(-10 196 232)">
        <rect x={160} y={188} width={70} height={90} rx={8} fill="#E9E2D3" stroke={tinta} strokeWidth={4} />
        <rect x={182} y={180} width={26} height={14} rx={4} fill="#8590B0" stroke={tinta} strokeWidth={3} />
        <text x={195} y={262} textAnchor="middle" fontFamily={TITULO} fontWeight={800} fontSize={60} fill={P.acento} stroke={tinta} strokeWidth={2}>
          ?
        </text>
        <line x1={172} y1={208} x2={218} y2={208} stroke={tinta} strokeWidth={3} />
        <line x1={172} y1={218} x2={208} y2={218} stroke={tinta} strokeWidth={3} />
      </g>
      <ellipse cx={206} cy={222} rx={22} ry={44} fill="#4A382C" transform="rotate(-28 206 222)" />
    </svg>
  );
};

export type EstiloJogador = "pixel" | "silhueta" | "mascote";

/** O jogador com o contorno neon (vários drop-shadows empilhados = o "glow" da referência). */
const Jogador: React.FC<{ ficha: Ficha; estilo?: EstiloJogador; px: number; largArte: number; style: React.CSSProperties; styleArte: React.CSSProperties }> = ({ ficha, estilo = "pixel", px, largArte, style, styleArte }) => {
  const P = usePaleta();
  const glow = `drop-shadow(0 0 ${px * 0.25}px ${P.branco}) drop-shadow(0 0 ${px * 0.6}px ${P.acento}) drop-shadow(0 0 ${px * 1.6}px ${P.acento})`;
  const arte = ficha.arte;
  return (
    <div style={{ position: "absolute", filter: glow, ...(arte ? styleArte : style) }}>
      {arte ? (
        <Img src={staticFile(arte)} style={{ width: largArte, display: "block" }} />
      ) : estilo === "silhueta" ? (
        <Silhueta w={BUSTO[0].length * px} P={P} numero={ficha.avulso ? "?" : `${ficha.posicao}`} />
      ) : estilo === "mascote" ? (
        <Mascote w={BUSTO[0].length * px} P={P} />
      ) : (
        <Busto px={px} P={P} />
      )}
    </div>
  );
};

/** Fundo: tinta da série, clarão atrás do jogador e raios de velocidade saindo dele. */
const Fundo: React.FC<{ w: number; h: number; cx: number; cy: number }> = ({ w, h, cx, cy }) => {
  const P = usePaleta();
  const raios = Array.from({ length: 44 }, (_, i) => {
    const a = (i / 44) * Math.PI * 2 + (i % 3) * 0.02;
    const larg = 0.012 + ((i * 7) % 5) * 0.006;
    const R = Math.hypot(w, h);
    const p = (ang: number, r: number) => `${cx + Math.cos(ang) * r},${cy + Math.sin(ang) * r}`;
    return <polygon key={i} points={`${p(a - larg, R)} ${p(a + larg, R)} ${p(a, 40)}`} opacity={0.05 + ((i * 5) % 4) * 0.03} />;
  });
  return (
    <>
      <AbsoluteFill style={{ background: P.fundo }} />
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at ${cx}px ${cy}px, color-mix(in srgb, ${P.acento} 55%, transparent) 0, color-mix(in srgb, ${P.acento} 18%, transparent) ${Math.min(w, h) * 0.45}px, transparent ${Math.max(w, h) * 0.75}px)`,
        }}
      />
      <svg width={w} height={h} style={{ position: "absolute" }}>
        <g fill={P.acento}>{raios}</g>
      </svg>
      <Grade w={w} h={h} opacidade={0.35} passo={w > h ? 40 : 60} />
    </>
  );
};

const textos = (ficha: Ficha) => {
  const g = ficha.cenas[0];
  const gancho = g.tipo === "gancho" ? g : null;
  const partes = ficha.jogador.nome.toUpperCase().split(/\s+/);
  // "Edison Negueba" → EDISON / NEGUEBA; nome único ("Albano") fica só no grande
  const sobrenome = partes.pop()!;
  const prenome = partes.join(" ");
  const tema = ficha.tema.replace(/^\s*top\s*\d+\s*(d[aoe]s?\s+)?/i, "").trim().toUpperCase();
  return {
    prenome,
    sobrenome,
    grande: ficha.capa?.grande ?? gancho?.numero ?? (ficha.avulso ? "?" : `#${ficha.posicao}`),
    linha: ficha.capa?.linha ?? gancho?.rotulo ?? "",
    tema,
    info: [ficha.jogador.posicao, ficha.jogador.clube, ficha.jogador.idade ? `${ficha.jogador.idade} anos` : null].filter(Boolean).join(" · ").toUpperCase(),
  };
};

const sombraTexto = "0 6px 0 rgba(0,0,0,.55), 0 0 30px rgba(0,0,0,.6)";

/* ---------- Short · 1080×1920 (essencial entre y 220 e 1450) ---------- */
export const THUMB_HERO_SHORT = { w: 1080, h: 1920 };

export const ThumbHeroShort: React.FC<{ ficha: Ficha; estilo?: EstiloJogador }> = ({ ficha, estilo }) => (
  <ComPaleta paleta={paletaDaSerie(ficha.cor ?? corDaSemana(ficha.semana))}>
    <HeroShort ficha={ficha} estilo={estilo} />
  </ComPaleta>
);

const HeroShort: React.FC<{ ficha: Ficha; estilo?: EstiloJogador }> = ({ ficha, estilo }) => {
  const P = usePaleta();
  const t = textos(ficha);
  const { w, h } = THUMB_HERO_SHORT;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Fundo w={w} h={h} cx={716} cy={960} />
      <Jogador ficha={ficha} estilo={estilo} px={28} style={{ left: 380, top: 730 }} largArte={780} styleArte={{ left: 290, top: 740, maskImage: "linear-gradient(to bottom, #000 80%, transparent 100%)" }} />

      {/* selo: a marca do canal no lugar do escudo */}
      <svg width={200} height={200} style={{ position: "absolute", right: 50, top: 230, filter: `drop-shadow(0 0 18px ${P.acento})` }}>
        <circle cx={100} cy={100} r={94} fill={P.fundo2} stroke={P.acento} strokeWidth={5} />
        <Radar cx={100} cy={102} r={66} />
      </svg>

      <div style={{ position: "absolute", left: 60, top: 240, width: 760 }}>
        <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
          {ficha.avulso ? null : (
            <Etiqueta tamanho={44} cheia>
              TOP 10 · #{ficha.posicao}
            </Etiqueta>
          )}
          <Etiqueta tamanho={36} cor={P.branco}>
            {t.tema}
          </Etiqueta>
        </div>
        {t.prenome ? (
          <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 96, lineHeight: 1, color: P.branco, marginTop: 34, textShadow: sombraTexto }}>{t.prenome}</div>
        ) : null}
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(t.sobrenome, 230, 7), lineHeight: 0.88, color: P.branco, textShadow: sombraTexto }}>
          {t.sobrenome}
        </div>
        <div style={{ fontFamily: MONO, fontWeight: 600, fontSize: 32, letterSpacing: 2, color: P.branco, opacity: 0.85, marginTop: 14 }}>// {t.info}</div>
      </div>

      {/* o número de scout no lugar da temporada: abaixo do rosto, por cima do peito */}
      <div
        style={{
          position: "absolute",
          left: 50,
          top: 1420,
          fontFamily: TITULO,
          fontWeight: 800,
          fontSize: caber(t.grande, 190, 9),
          lineHeight: 1,
          color: P.acento,
          WebkitTextStroke: `4px ${P.fundo}`,
          textShadow: `0 0 40px ${P.fundo}, ${sombraTexto}`,
        }}
      >
        {t.grande}
      </div>
      {t.linha ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 1630,
            background: P.branco,
            color: P.fundo,
            fontFamily: TITULO,
            fontWeight: 800,
            fontSize: caber(t.linha, 92, 20),
            lineHeight: 1,
            padding: "18px 60px",
            transform: "rotate(-3deg)",
            boxShadow: `0 0 50px ${P.acento}, 0 10px 0 ${P.acento}`,
          }}
        >
          {t.linha}
        </div>
      ) : null}
      <div style={{ position: "absolute", left: 60, top: 1775 }}>
        <Nome tamanho={74} style={{ background: P.fundo, border: `3px solid ${P.linha}`, borderRadius: 16, padding: "8px 28px" }} />
      </div>
    </AbsoluteFill>
  );
};

/* ---------- 16:9 · 1280×720 (canto de baixo à direita: a duração do YouTube) ---------- */
export const THUMB_HERO_LARGO = { w: 1280, h: 720 };

export const ThumbHeroLargo: React.FC<{ ficha: Ficha; estilo?: EstiloJogador }> = ({ ficha, estilo }) => (
  <ComPaleta paleta={paletaDaSerie(ficha.cor ?? corDaSemana(ficha.semana))}>
    <HeroLargo ficha={ficha} estilo={estilo} />
  </ComPaleta>
);

const HeroLargo: React.FC<{ ficha: Ficha; estilo?: EstiloJogador }> = ({ ficha, estilo }) => {
  const P = usePaleta();
  const t = textos(ficha);
  const { w, h } = THUMB_HERO_LARGO;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <Fundo w={w} h={h} cx={900} cy={380} />
      <Jogador ficha={ficha} estilo={estilo} px={19} style={{ left: 660, top: 210 }} largArte={580} styleArte={{ left: 640, top: 80, maskImage: "linear-gradient(to bottom, #000 88%, transparent 100%)" }} />
      <svg width={130} height={130} style={{ position: "absolute", right: 36, top: 30, filter: `drop-shadow(0 0 12px ${P.acento})` }}>
        <circle cx={65} cy={65} r={61} fill={P.fundo2} stroke={P.acento} strokeWidth={4} />
        <Radar cx={65} cy={66} r={43} />
      </svg>
      <div style={{ position: "absolute", left: 56, top: 70, width: 640 }}>
        <Etiqueta tamanho={28} cheia>
          {ficha.avulso ? t.tema : `TOP 10 · #${ficha.posicao} · ${t.tema}`}
        </Etiqueta>
        {t.prenome ? (
          <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 62, lineHeight: 1, color: P.branco, marginTop: 26, textShadow: sombraTexto }}>{t.prenome}</div>
        ) : null}
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(t.sobrenome, 150, 7), lineHeight: 0.88, color: P.branco, textShadow: sombraTexto }}>
          {t.sobrenome}
        </div>
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(t.grande, 110, 9), lineHeight: 1, color: P.acento, marginTop: 14, textShadow: sombraTexto }}>
          {t.grande}
        </div>
        {t.linha ? (
          <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(t.linha, 52, 20), color: P.branco, marginTop: 6, textShadow: sombraTexto }}>{t.linha}</div>
        ) : null}
      </div>
      <div style={{ position: "absolute", left: 56, bottom: 44 }}>
        <Nome tamanho={50} />
      </div>
    </AbsoluteFill>
  );
};
