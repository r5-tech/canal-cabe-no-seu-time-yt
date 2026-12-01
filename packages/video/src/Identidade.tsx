import React from "react";
import { AbsoluteFill } from "remotion";
import { COR, Etiqueta, Grade, MONO, Nome, Radar, TEXTO, TITULO } from "./visual";

/**
 * Identidade digital do canal: avatar, banner, marca d'água, capas de destaque e folha da marca.
 * Tudo sai da mesma paleta, das mesmas fontes e da mesma marca (o radar) dos vídeos: visual.tsx.
 * Gerar os PNGs: npm run identidade  → identidade/png/
 */

/* ---------- Avatar (YouTube e Instagram) · 800x800, seguro para o corte redondo ---------- */
export const Avatar: React.FC = () => (
  <AbsoluteFill style={{ background: COR.fundo }}>
    <svg width={800} height={800}>
      <circle cx={400} cy={400} r={400} fill={COR.fundo2} />
      <circle cx={400} cy={400} r={372} fill="none" stroke={COR.linha} strokeWidth={4} />
      <Radar cx={400} cy={408} r={270} />
    </svg>
  </AbsoluteFill>
);

/* ---------- Banner do YouTube · 2560x1440, conteúdo na área segura central 1546x423 ---------- */
const BANNER = { w: 2560, h: 1440, seguraW: 1546, seguraH: 423 };
export const Banner: React.FC = () => {
  const sx = (BANNER.w - BANNER.seguraW) / 2;
  const sy = (BANNER.h - BANNER.seguraH) / 2;
  return (
    <AbsoluteFill style={{ background: COR.fundo }}>
      <Grade w={BANNER.w} h={BANNER.h} passo={64} />
      {/* radares apagados nas bordas: aparecem na TV e no desktop, somem no celular sem fazer falta */}
      <svg width={BANNER.w} height={BANNER.h} style={{ position: "absolute" }}>
        <g opacity={0.22}>
          <Radar cx={260} cy={300} r={190} />
          <Radar cx={2300} cy={1140} r={210} />
        </g>
        <Radar cx={sx + 200} cy={BANNER.h / 2 + 8} r={185} />
      </svg>
      <div style={{ position: "absolute", left: sx + 450, top: sy + 40, width: BANNER.seguraW - 450 }}>
        <div style={{ fontFamily: MONO, fontWeight: 600, fontSize: 32, letterSpacing: 6, color: COR.acento }}>// SCOUT DE FUTEBOL</div>
        <Nome tamanho={140} style={{ marginTop: 10, whiteSpace: "nowrap" }} />
        <div style={{ fontFamily: TEXTO, fontWeight: 600, fontSize: 46, color: COR.branco, marginTop: 14 }}>
          Os números de quem foge do óbvio.
        </div>
        <div style={{ display: "flex", gap: 18, marginTop: 26 }}>
          <Etiqueta tamanho={30} cheia>
            TOP 10 · SEG
          </Etiqueta>
          <Etiqueta tamanho={30} cor={COR.cinza}>
            NÚMEROS · CONTEXTO · VEREDITO
          </Etiqueta>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- Marca d'água do YouTube · 150x150, fundo transparente ---------- */
export const MarcaDagua: React.FC = () => (
  <AbsoluteFill>
    <svg width={150} height={150}>
      <rect x={4} y={4} width={142} height={142} rx={26} fill={COR.fundo} fillOpacity={0.85} />
      <Radar cx={75} cy={78} r={56} detalhe={false} corGrade={COR.branco} />
    </svg>
  </AbsoluteFill>
);

/* ---------- Capas de destaque do Instagram · 1080x1920, ícone no círculo central ---------- */
export const DESTAQUES = {
  top10: { grande: "10", rotulo: "TOP 10" },
  sub20: { grande: "S20", rotulo: "SUB-20" },
  contratos: { grande: "FIM", rotulo: "CONTRATOS" },
  europa: { grande: "EU", rotulo: "NA EUROPA" },
  veredito: { grande: "?", rotulo: "VEREDITO" },
} as const;
export type Destaque = keyof typeof DESTAQUES;

export const CapaDestaque: React.FC<{ tipo: Destaque }> = ({ tipo }) => {
  const d = DESTAQUES[tipo];
  return (
    <AbsoluteFill style={{ background: COR.fundo, alignItems: "center", justifyContent: "center" }}>
      <Grade w={1080} h={1920} />
      <svg width={1080} height={1920} style={{ position: "absolute" }}>
        <circle cx={540} cy={960} r={320} fill={COR.fundo2} stroke={COR.acento} strokeWidth={10} />
        <g opacity={0.3}>
          <Radar cx={540} cy={968} r={270} detalhe={false} />
        </g>
      </svg>
      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center" }}>
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: d.grande.length > 2 ? 250 : 320, lineHeight: 1, color: COR.branco }}>{d.grande}</div>
        <div style={{ fontFamily: MONO, fontWeight: 600, fontSize: 48, letterSpacing: 6, color: COR.acento, marginTop: 4 }}>{d.rotulo}</div>
      </div>
    </AbsoluteFill>
  );
};

/* ---------- Folha da marca · 1600x1000, referência rápida para quem mexer no canal ---------- */
export const FolhaMarca: React.FC = () => {
  const cores: [string, string][] = [
    ["fundo", COR.fundo], ["fundo2", COR.fundo2], ["linha", COR.linha], ["acento", COR.acento], ["acento2", COR.acento2],
    ["branco", COR.branco], ["cinza", COR.cinza], ["vermelho", COR.vermelho], ["amarelo", COR.amarelo],
  ];
  return (
    <AbsoluteFill style={{ background: COR.fundo, padding: 80 }}>
      <Grade w={1600} h={1000} opacidade={0.35} />
      <svg width={1600} height={1000} style={{ position: "absolute", left: 0, top: 0 }}>
        <Radar cx={1330} cy={215} r={150} />
      </svg>
      <div style={{ position: "relative" }}>
        <div style={{ fontFamily: MONO, fontWeight: 600, fontSize: 24, letterSpacing: 4, color: COR.acento }}>// FOLHA DA MARCA</div>
        <Nome tamanho={120} style={{ marginTop: 6 }} />
        <div style={{ fontFamily: TEXTO, fontWeight: 500, fontSize: 30, color: COR.cinza, marginTop: 16, width: 880 }}>
          Um radar de scout. O tracejado é o que o seu time precisa; o perfil ciano é o jogador. Se o perfil cobre o tracejado, ele cabe.
        </div>
        <div style={{ marginTop: 44, display: "flex", alignItems: "baseline", gap: 40 }}>
          <span style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 70, color: COR.branco }}>BARLOW CONDENSED 800</span>
          <span style={{ fontFamily: TEXTO, fontWeight: 600, fontSize: 36, color: COR.branco }}>IBM Plex Sans</span>
          <span style={{ fontFamily: MONO, fontWeight: 600, fontSize: 32, color: COR.cinza }}>IBM PLEX MONO</span>
        </div>
        <div style={{ display: "flex", gap: 18, marginTop: 50 }}>
          {cores.map(([nome, hex]) => (
            <div key={nome} style={{ width: 142 }}>
              <div style={{ height: 110, borderRadius: 10, background: hex, border: `2px solid ${COR.linha}` }} />
              <div style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 22, color: COR.branco, marginTop: 10 }}>{nome}</div>
              <div style={{ fontFamily: MONO, fontWeight: 500, fontSize: 20, color: COR.cinza }}>{hex}</div>
            </div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};
