import React from "react";
import { AbsoluteFill, interpolate, Sequence, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { br, caber, COR, Entra, Grade, Linha, MONO, TEXTO, TITULO, useEntrada } from "../visual";
import { FPS } from "../timing";
import { FORMACAO, type CenaX1, type JogadorX1, type Lado, type X1 } from "./schemaX1";
import { duracaoCenaX1Frames, FINAL_X1_SEG } from "./timingX1";

/**
 * "Quem é melhor no X1?" em 1080×1920, sem áudio (a narração entra na edição).
 * O lado A é laranja e fica à esquerda (ou em cima); o B é azul, à direita (ou embaixo).
 * O conteúdo fica entre y=290 e y=1400: embaixo sobra espaço para a legenda que você põe no CapCut.
 */
export const LARGURA_X1 = 1080;
export const ALTURA_X1 = 1920;
export const CORES_PADRAO = { a: "#FF8A3D", b: "#4DA3FF" };

type Ctx = { x: X1; cor: Record<Lado, string>; nome: Record<Lado, string> };
const X1Contexto = React.createContext<Ctx>(null as unknown as Ctx);
const useX1 = () => React.useContext(X1Contexto);

const curto = (j: JogadorX1) => (j.curto ?? j.nome).toUpperCase();
const linhaJogador = (j: JogadorX1) => [j.clube, j.posicao, j.idade ? `${j.idade} anos` : null, j.pais].filter(Boolean).join(" · ").toUpperCase();
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const easeOut = (p: number) => 1 - (1 - p) ** 3;

/** Título de cena: grande, branco, centralizado. */
const Titulo: React.FC<{ y?: number; children: string }> = ({ y = 320, children }) => (
  <Linha y={y} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(children, 112, 16), color: COR.branco, lineHeight: 1 }}>
    <Entra>{children}</Entra>
  </Linha>
);

/** "QUEM É MELHOR NO X1?" com o X na cor do A e o 1 na do B. */
const MarcaX1: React.FC<{ tamanho: number; style?: React.CSSProperties }> = ({ tamanho, style }) => {
  const { cor } = useX1();
  return (
    <span style={{ fontFamily: TITULO, fontWeight: 800, fontSize: tamanho, color: COR.branco, lineHeight: 1, whiteSpace: "nowrap", ...style }}>
      QUEM É MELHOR NO <span style={{ color: cor.a }}>X</span>
      <span style={{ color: cor.b }}>1</span>?
    </span>
  );
};

/** Nomes dos dois nas pontas (A à esquerda, B à direita), como cabeçalho de coluna. */
const Colunas: React.FC<{ y: number; atraso?: number }> = ({ y, atraso = 4 }) => {
  const { cor, nome } = useX1();
  const a = useEntrada(atraso, 12);
  const s = (l: Lado): React.CSSProperties => ({
    position: "absolute",
    top: y,
    [l === "a" ? "left" : "right"]: 70,
    width: 430,
    textAlign: l === "a" ? "left" : "right",
    fontFamily: TITULO,
    fontWeight: 800,
    fontSize: caber(nome[l], 64, 12),
    color: cor[l],
    opacity: a,
    transform: `translateX(${(l === "a" ? -1 : 1) * (1 - a) * 60}px)`,
  });
  return (
    <>
      <div style={s("a")}>{nome.a}</div>
      <div style={s("b")}>{nome.b}</div>
    </>
  );
};

/* --------------------------------------------------------------------------------- cenas */

const Abertura: React.FC<{ cena: Extract<CenaX1, { tipo: "abertura" }> }> = ({ cena }) => {
  const { x, cor, nome } = useX1();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ea = useEntrada(6, 14);
  const eb = useEntrada(14, 14);
  const vs = spring({ frame: f - 24, fps, config: { damping: 9, stiffness: 170 } });
  const flash = interpolate(f, [24, 27, 36], [0, 0.55, 0], clamp);
  const bloco = (l: Lado, e: number, y: number): React.CSSProperties => ({
    position: "absolute",
    top: y,
    left: 70,
    right: 70,
    textAlign: l === "a" ? "left" : "right",
    opacity: e,
    transform: `translateX(${(l === "a" ? -1 : 1) * (1 - e) * 220}px)`,
  });
  return (
    <>
      <AbsoluteFill style={{ background: COR.branco, opacity: flash }} />
      <Linha y={320} style={{ fontFamily: MONO, fontWeight: 600, fontSize: caber(cena.topo, 40, 30), letterSpacing: 3, color: COR.cinza }}>
        <Entra>{cena.topo}</Entra>
      </Linha>
      <div style={bloco("a", ea, 420)}>
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(nome.a, 190, 9), lineHeight: 1, color: cor.a }}>{nome.a}</div>
        <div style={{ fontFamily: MONO, fontWeight: 600, fontSize: caber(linhaJogador(x.a), 32, 34), letterSpacing: 2, color: COR.branco, marginTop: 10 }}>
          {linhaJogador(x.a)}
        </div>
      </div>
      <div style={{ position: "absolute", top: 700, left: 0, right: 0, display: "flex", justifyContent: "center", transform: `scale(${vs})` }}>
        <svg width={1080} height={240} viewBox="0 0 1080 240">
          <line x1={60} y1={200} x2={400} y2={40} stroke={cor.a} strokeWidth={8} strokeLinecap="round" />
          <line x1={680} y1={200} x2={1020} y2={40} stroke={cor.b} strokeWidth={8} strokeLinecap="round" />
          <text x={540} y={190} textAnchor="middle" fontFamily="Barlow Condensed" fontWeight={800} fontSize={230} fill={COR.branco} fontStyle="italic">
            VS
          </text>
        </svg>
      </div>
      <div style={bloco("b", eb, 980)}>
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(nome.b, 190, 9), lineHeight: 1, color: cor.b }}>{nome.b}</div>
        <div style={{ fontFamily: MONO, fontWeight: 600, fontSize: caber(linhaJogador(x.b), 32, 34), letterSpacing: 2, color: COR.branco, marginTop: 10 }}>
          {linhaJogador(x.b)}
        </div>
      </div>
      <Linha y={1280}>
        <Entra atraso={34}>
          <MarcaX1 tamanho={caber(cena.pergunta, 96, 20)} />
        </Entra>
      </Linha>
    </>
  );
};

const FichaTecnica: React.FC<{ cena: Extract<CenaX1, { tipo: "fichaTecnica" }> }> = ({ cena }) => {
  const { cor } = useX1();
  const passo = Math.min(140, 760 / cena.linhas.length);
  return (
    <>
      <Titulo>{cena.titulo}</Titulo>
      <Colunas y={470} />
      {cena.linhas.map((l, i) => {
        const y = 590 + i * passo;
        const atraso = 14 + i * 10;
        const valor = (lado: Lado): React.CSSProperties => {
          const ganhou = l.vence === lado;
          return {
            position: "absolute",
            top: 0,
            [lado === "a" ? "left" : "right"]: 70,
            width: 330,
            textAlign: lado === "a" ? "left" : "right",
            fontFamily: TITULO,
            fontWeight: 800,
            fontSize: caber(l[lado], 76, 8),
            color: ganhou ? cor[lado] : COR.branco,
            opacity: l.vence && l.vence !== "empate" && !ganhou ? 0.6 : 1,
          };
        };
        return (
          <Entra key={i} atraso={atraso} dy={20} style={{ position: "absolute", top: y, left: 0, right: 0, height: passo }}>
            <div style={{ position: "absolute", top: passo - 18, left: 70, right: 70, height: 2, background: COR.linha }} />
            <div style={valor("a")}>
              {l.vence === "a" ? "▲ " : ""}
              {l.a}
            </div>
            <div
              style={{
                position: "absolute",
                top: 24,
                left: 0,
                right: 0,
                textAlign: "center",
                fontFamily: MONO,
                fontWeight: 600,
                fontSize: caber(l.rotulo, 30, 12),
                letterSpacing: 2,
                color: COR.cinza,
              }}
            >
              {l.rotulo.toUpperCase()}
            </div>
            <div style={valor("b")}>
              {l.b}
              {l.vence === "b" ? " ▲" : ""}
            </div>
          </Entra>
        );
      })}
    </>
  );
};

/** Radar sobreposto: o A cresce primeiro, o B depois. */
const Radar: React.FC<{ cena: Extract<CenaX1, { tipo: "radar" }> }> = ({ cena }) => {
  const { cor, nome } = useX1();
  const f = useCurrentFrame();
  const n = cena.eixos.length;
  const cx = 540;
  const cy = 880;
  const r = 300;
  const pt = (i: number, v: number) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [cx + Math.cos(ang) * r * v, cy + Math.sin(ang) * r * v] as const;
  };
  const poli = (vals: number[]) => vals.map((v, i) => pt(i, v).join(",")).join(" ");
  const pa = easeOut(interpolate(f, [14, 40], [0, 1], clamp));
  const pb = easeOut(interpolate(f, [34, 60], [0, 1], clamp));
  const grade = useEntrada(4, 12);
  const camada = (l: Lado, p: number) => {
    const vals = cena.eixos.map((e) => (e[l] / 100) * p);
    return (
      <g opacity={p > 0 ? 1 : 0}>
        <polygon points={poli(vals)} fill={cor[l]} fillOpacity={0.22} stroke={cor[l]} strokeWidth={7} strokeLinejoin="round" />
        {vals.map((v, i) => {
          const [px, py] = pt(i, v);
          return <circle key={i} cx={px} cy={py} r={11} fill={cor[l]} />;
        })}
      </g>
    );
  };
  return (
    <>
      <Titulo>{cena.titulo}</Titulo>
      {cena.sub ? (
        <Linha y={445} style={{ fontFamily: MONO, fontWeight: 500, fontSize: caber(cena.sub, 30, 34), letterSpacing: 2, color: COR.cinza }}>
          <Entra atraso={4}>{cena.sub.toUpperCase()}</Entra>
        </Linha>
      ) : null}
      <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0 }}>
        <g fill="none" stroke={COR.cinza} strokeOpacity={0.35 * grade} strokeWidth={2}>
          {[1, 0.75, 0.5, 0.25].map((k) => (
            <polygon key={k} points={poli(Array(n).fill(k))} />
          ))}
          {cena.eixos.map((_, i) => {
            const [ex, ey] = pt(i, 1);
            return <line key={i} x1={cx} y1={cy} x2={ex} y2={ey} />;
          })}
        </g>
        {camada("a", pa)}
        {camada("b", pb)}
        {cena.eixos.map((e, i) => {
          const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
          const c = Math.cos(ang);
          const [lx, ly] = pt(i, 1.17);
          const ancora = Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end";
          const dx = Math.abs(c) < 0.2 ? 0 : c > 0 ? -30 : 30;
          const op = interpolate(f, [8 + i * 3, 18 + i * 3], [0, 1], clamp);
          return (
            <g key={i} opacity={op}>
              <text x={lx + dx} y={ly} textAnchor={ancora} fontFamily="Barlow Condensed" fontWeight={800} fontSize={44} fill={COR.branco}>
                {e.nome.toUpperCase()}
              </text>
              <text x={lx + dx} y={ly + 40} textAnchor={ancora} fontFamily="IBM Plex Mono" fontWeight={600} fontSize={30}>
                <tspan fill={cor.a} opacity={pa}>{Math.round(e.a)}</tspan>
                <tspan fill={COR.cinza} opacity={pb}> · </tspan>
                <tspan fill={cor.b} opacity={pb}>{Math.round(e.b)}</tspan>
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ position: "absolute", top: 1310, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 60 }}>
        {(["a", "b"] as const).map((l) => (
          <div key={l} style={{ display: "flex", alignItems: "center", gap: 16, opacity: l === "a" ? pa : pb }}>
            <div style={{ width: 34, height: 34, borderRadius: 8, background: cor[l] }} />
            <span style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 50, color: COR.branco }}>{nome[l]}</span>
          </div>
        ))}
      </div>
    </>
  );
};

/** Barras espelhadas: A cresce para a esquerda, B para a direita; quem vence acende. */
const Duelo: React.FC<{ cena: Extract<CenaX1, { tipo: "duelo" }> }> = ({ cena }) => {
  const { cor } = useX1();
  const f = useCurrentFrame();
  const MEIO = 540;
  const MAX = 400;
  const passo = Math.min(160, 760 / cena.stats.length);
  return (
    <>
      <Titulo>{cena.titulo}</Titulo>
      {cena.sub ? (
        <Linha y={445} style={{ fontFamily: MONO, fontWeight: 500, fontSize: caber(cena.sub, 30, 36), letterSpacing: 2, color: COR.cinza }}>
          <Entra atraso={4}>{cena.sub.toUpperCase()}</Entra>
        </Linha>
      ) : null}
      <Colunas y={520} />
      {cena.stats.map((s, i) => {
        const y = 640 + i * passo;
        const ini = 14 + i * 12;
        const p = easeOut(interpolate(f, [ini, ini + 22], [0, 1], clamp));
        const acende = interpolate(f, [ini + 22, ini + 28], [0, 1], clamp);
        const topo = Math.max(Math.abs(s.a), Math.abs(s.b)) || 1;
        const venc: Lado | "empate" = s.a === s.b ? "empate" : (s.a > s.b) !== s.menorMelhor ? "a" : "b";
        const barra = (l: Lado) => {
          const w = Math.max(6, (MAX * Math.abs(s[l])) / topo) * p;
          const ganhou = venc === l;
          const op = venc === "empate" ? 0.75 : ganhou ? 1 : 1 - 0.6 * acende;
          const txt = `${br(s[l] * p, s.decimais)}${s.sufixo}`;
          const dentro = w > 170;
          return (
            <div
              style={{
                position: "absolute",
                top: 52,
                height: 64,
                width: w,
                [l === "a" ? "right" : "left"]: l === "a" ? 1080 - MEIO + 8 : MEIO + 8,
                background: cor[l],
                opacity: op,
                borderRadius: l === "a" ? "12px 0 0 12px" : "0 12px 12px 0",
                boxShadow: ganhou ? `0 0 ${30 * acende}px ${cor[l]}` : undefined,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 2,
                  ...(dentro ? { [l === "a" ? "left" : "right"]: 16 } : { [l === "a" ? "right" : "left"]: w + 14 }),
                  fontFamily: TITULO,
                  fontWeight: 800,
                  fontSize: 52,
                  color: dentro ? COR.fundo : COR.branco,
                  whiteSpace: "nowrap",
                }}
              >
                {txt}
              </div>
            </div>
          );
        };
        return (
          <div key={i} style={{ position: "absolute", top: y, left: 0, right: 0, height: passo, opacity: Math.min(1, p * 3) }}>
            <div
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                textAlign: "center",
                fontFamily: TEXTO,
                fontWeight: 700,
                fontSize: caber(s.nome, 38, 22),
                color: COR.branco,
              }}
            >
              {s.nome}
              {s.menorMelhor ? <span style={{ color: COR.cinza, fontSize: 28 }}> (menos é melhor)</span> : null}
            </div>
            {barra("a")}
            {barra("b")}
            <div style={{ position: "absolute", top: 44, left: MEIO - 2, width: 4, height: 80, background: COR.branco, opacity: 0.6 }} />
          </div>
        );
      })}
    </>
  );
};

const FortesFracos: React.FC<{ cena: Extract<CenaX1, { tipo: "fortesFracos" }> }> = ({ cena }) => {
  const { x, cor, nome } = useX1();
  const c = cor[cena.lado];
  const j = x[cena.lado];
  const marca = (tipo: "forte" | "fraco") => (
    <svg width={54} height={54} viewBox="0 0 54 54" style={{ flexShrink: 0 }}>
      <circle cx={27} cy={27} r={27} fill={tipo === "forte" ? c : COR.vermelho} />
      {tipo === "forte" ? (
        <polyline points="14,28 23,37 40,18" fill="none" stroke={COR.fundo} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <>
          <line x1={17} y1={17} x2={37} y2={37} stroke={COR.fundo} strokeWidth={7} strokeLinecap="round" />
          <line x1={37} y1={17} x2={17} y2={37} stroke={COR.fundo} strokeWidth={7} strokeLinecap="round" />
        </>
      )}
    </svg>
  );
  const lista = (itens: string[], tipo: "forte" | "fraco", y: number, atraso: number) =>
    itens.map((it, i) => (
      <Entra key={`${tipo}${i}`} atraso={atraso + i * 9} dy={0} style={{ position: "absolute", top: y + i * 92, left: 90, right: 70 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 26, transform: `translateX(0)` }}>
          {marca(tipo)}
          <span style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: caber(it, 50, 26), color: COR.branco }}>{it}</span>
        </div>
      </Entra>
    ));
  const yFracos = 640 + cena.fortes.length * 92 + 70;
  return (
    <>
      <Linha y={310} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(nome[cena.lado], 150, 10), color: c, lineHeight: 1 }}>
        <Entra>{nome[cena.lado]}</Entra>
      </Linha>
      <Linha y={470} style={{ fontFamily: MONO, fontWeight: 600, fontSize: caber(linhaJogador(j), 30, 34), letterSpacing: 2, color: COR.cinza }}>
        <Entra atraso={4}>{linhaJogador(j)}</Entra>
      </Linha>
      <Entra atraso={8} style={{ position: "absolute", top: 560, left: 90, fontFamily: MONO, fontWeight: 600, fontSize: 34, letterSpacing: 4, color: c }}>
        PONTOS FORTES
      </Entra>
      {lista(cena.fortes, "forte", 640, 12)}
      <Entra
        atraso={14 + cena.fortes.length * 9}
        style={{ position: "absolute", top: yFracos - 80, left: 90, fontFamily: MONO, fontWeight: 600, fontSize: 34, letterSpacing: 4, color: COR.vermelho }}
      >
        PONTOS FRACOS
      </Entra>
      {lista(cena.fracos, "fraco", yFracos, 20 + cena.fortes.length * 9)}
    </>
  );
};

/** Campinho na formação do time, com a vaga de cada um acesa, e a nota de encaixe embaixo. */
const Encaixe: React.FC<{ cena: Extract<CenaX1, { tipo: "encaixe" }> }> = ({ cena }) => {
  const { x, cor, nome } = useX1();
  const f = useCurrentFrame();
  const W = 470;
  const H = 700;
  const X0 = (1080 - W) / 2;
  const Y0 = 450;
  const vagas = FORMACAO[x.time.formacao];
  const campo = useEntrada(4, 14);
  const mesma = cena.a.vaga === cena.b.vaga;
  const pulso = 1 + 0.12 * Math.sin((f / FPS) * Math.PI * 2);
  const destaque = (l: Lado, atraso: number) => {
    const pos = vagas[cena[l].vaga];
    if (!pos) return null;
    const e = spring({ frame: f - atraso, fps: FPS, config: { damping: 11, stiffness: 150 } });
    const px = X0 + pos[0] * W + (mesma ? (l === "a" ? -28 : 28) : 0);
    const py = Y0 + pos[1] * H;
    // o nome fica embaixo da bolinha (em cima, se a vaga for da defesa), centralizado nela
    const ly = py + (pos[1] < 0.5 ? 80 : -48);
    return (
      <g opacity={Math.min(1, e)}>
        <circle cx={px} cy={py} r={44 * pulso * e} fill="none" stroke={cor[l]} strokeWidth={6} opacity={0.6} />
        <circle cx={px} cy={py} r={28 * e} fill={cor[l]} />
        <text x={Math.min(Math.max(px, 160), 920)} y={ly} textAnchor="middle" fontFamily="Barlow Condensed" fontWeight={800} fontSize={44} fill={cor[l]} stroke={COR.fundo} strokeWidth={8} paintOrder="stroke">
          {nome[l]}
        </text>
      </g>
    );
  };
  const cartao = (l: Lado) => {
    const atraso = l === "a" ? 34 : 44;
    const p = easeOut(interpolate(f, [atraso, atraso + 24], [0, 1], clamp));
    const c = cena[l];
    return (
      <div style={{ position: "absolute", top: 1180, [l === "a" ? "left" : "right"]: 60, width: 450, opacity: Math.min(1, p * 2) }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontFamily: MONO, fontWeight: 600, fontSize: 28, letterSpacing: 2, color: COR.cinza }}>{c.vaga} · ENCAIXE</span>
          <span style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 64, color: cor[l] }}>{Math.round(c.nota * p)}</span>
        </div>
        <div style={{ height: 16, borderRadius: 8, background: COR.linha, marginTop: 4 }}>
          <div style={{ width: `${c.nota * p}%`, height: "100%", borderRadius: 8, background: cor[l] }} />
        </div>
        <div style={{ fontFamily: TEXTO, fontWeight: 600, fontSize: 30, lineHeight: 1.2, color: COR.branco, marginTop: 12 }}>{c.motivo}</div>
      </div>
    );
  };
  return (
    <>
      <Titulo>{cena.titulo}</Titulo>
      <Linha y={432} style={{ fontFamily: MONO, fontWeight: 500, fontSize: 28, letterSpacing: 3, color: COR.cinza }}>
        <Entra atraso={4}>{`${x.time.nome} · ${x.time.formacao}`.toUpperCase()}</Entra>
      </Linha>
      <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0 }}>
        <g opacity={campo} fill="none" stroke={COR.branco} strokeOpacity={0.28} strokeWidth={3}>
          <rect x={X0} y={Y0 + 30} width={W} height={H - 20} rx={8} fill="#FFFFFF" fillOpacity={0.03} />
          <line x1={X0} y1={Y0 + 30 + (H - 20) / 2} x2={X0 + W} y2={Y0 + 30 + (H - 20) / 2} />
          <circle cx={540} cy={Y0 + 30 + (H - 20) / 2} r={62} />
          <rect x={540 - 120} y={Y0 + 30} width={240} height={100} />
          <rect x={540 - 120} y={Y0 + H + 10 - 100} width={240} height={100} />
        </g>
        {Object.entries(vagas).map(([v, pos], i) => {
          const ocupada = v === cena.a.vaga || v === cena.b.vaga;
          const op = interpolate(f, [8 + i * 1.5, 16 + i * 1.5], [0, 1], clamp);
          return ocupada ? null : <circle key={v} cx={X0 + pos[0] * W} cy={Y0 + pos[1] * H} r={18} fill={COR.cinza} opacity={0.55 * op} />;
        })}
        {destaque("a", 18)}
        {destaque("b", 26)}
      </svg>
      {cartao("a")}
      {cartao("b")}
    </>
  );
};

/** Placar: cada categoria acende o lado que venceu, e o placar grande conta junto. */
const Placar: React.FC<{ cena: Extract<CenaX1, { tipo: "placar" }> }> = ({ cena }) => {
  const { cor } = useX1();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const PASSO_F = 14;
  const ini = 20;
  const revelados = cena.categorias.filter((_, i) => f >= ini + i * PASSO_F);
  const pts = (l: Lado) => revelados.filter((c) => c.vencedor === l).length;
  const passo = Math.min(92, 640 / cena.categorias.length);
  const pulo = (l: Lado) => {
    const ult = cena.categorias.map((c, i) => (c.vencedor === l && f >= ini + i * PASSO_F ? ini + i * PASSO_F : -1)).reduce((a, b) => Math.max(a, b), -1);
    if (ult < 0) return 1;
    return 1 + 0.25 * (1 - spring({ frame: f - ult, fps, config: { damping: 12, stiffness: 200 } }));
  };
  const total = useEntrada(4, 10);
  return (
    <>
      <Titulo>{cena.titulo}</Titulo>
      <div
        style={{
          position: "absolute",
          top: 430,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          gap: 70,
          fontFamily: TITULO,
          fontWeight: 800,
          fontSize: 240,
          lineHeight: 1,
          opacity: total,
        }}
      >
        <span style={{ color: cor.a, display: "inline-block", transform: `scale(${pulo("a")})` }}>{pts("a")}</span>
        <span style={{ color: COR.cinza, fontSize: 120 }}>×</span>
        <span style={{ color: cor.b, display: "inline-block", transform: `scale(${pulo("b")})` }}>{pts("b")}</span>
      </div>
      <Colunas y={680} atraso={6} />
      {cena.categorias.map((c, i) => {
        const a = interpolate(f, [ini + i * PASSO_F, ini + i * PASSO_F + 8], [0, 1], clamp);
        const y = 780 + i * passo;
        const marca = (l: Lado) => {
          const ganhou = c.vencedor === l;
          const emp = c.vencedor === "empate";
          return (
            <div
              style={{
                position: "absolute",
                top: 6,
                [l === "a" ? "left" : "right"]: 110,
                width: 48,
                height: 48,
                borderRadius: 24,
                border: `5px solid ${emp ? COR.cinza : cor[l]}`,
                background: ganhou ? cor[l] : "transparent",
                opacity: ganhou ? 1 : emp ? 0.8 : 0.3,
              }}
            />
          );
        };
        return (
          <div key={i} style={{ position: "absolute", top: y, left: 0, right: 0, height: passo, opacity: a, transform: `translateY(${(1 - a) * 20}px)` }}>
            {marca("a")}
            <div style={{ position: "absolute", top: 2, left: 0, right: 0, textAlign: "center", fontFamily: TEXTO, fontWeight: 700, fontSize: caber(c.nome, 46, 18), color: COR.branco }}>
              {c.nome}
              {c.vencedor === "empate" ? <span style={{ color: COR.cinza }}> =</span> : null}
            </div>
            {marca("b")}
          </div>
        );
      })}
    </>
  );
};

const Veredito: React.FC<{ cena: Extract<CenaX1, { tipo: "veredito" }> }> = ({ cena }) => {
  const { x, cor, nome } = useX1();
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const esc = cena.escolha;
  const decide = spring({ frame: f - 26, fps, config: { damping: 12, stiffness: 140 } });
  const cartao = (l: Lado) => {
    const e = useEntradaLocal(f, l === "a" ? 6 : 12);
    const escolhido = esc === l;
    const perdeu = esc && !escolhido;
    const escala = escolhido ? 1 + 0.08 * decide : perdeu ? 1 - 0.08 * decide : 1;
    return (
      <div
        style={{
          width: 440,
          height: 470,
          borderRadius: 28,
          border: `6px solid ${cor[l]}`,
          background: `linear-gradient(180deg, ${cor[l]}33, transparent 70%)`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
          opacity: e * (perdeu ? 1 - 0.55 * decide : 1),
          transform: `translateY(${(1 - e) * 60}px) scale(${escala})`,
          position: "relative",
        }}
      >
        <div style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(nome[l], 110, 8), color: cor[l], lineHeight: 1 }}>{nome[l]}</div>
        <div style={{ fontFamily: MONO, fontWeight: 600, fontSize: 26, letterSpacing: 2, color: COR.branco }}>{x[l].clube.toUpperCase()}</div>
        {escolhido ? (
          <div
            style={{
              position: "absolute",
              top: -34,
              background: cor[l],
              color: COR.fundo,
              borderRadius: 40,
              padding: "6px 28px",
              fontFamily: MONO,
              fontWeight: 600,
              fontSize: 28,
              letterSpacing: 2,
              transform: `scale(${decide})`,
            }}
          >
            O CANAL LEVA
          </div>
        ) : null}
      </div>
    );
  };
  return (
    <>
      <Linha y={320} style={{ fontFamily: MONO, fontWeight: 600, fontSize: caber(cena.topo, 40, 30), letterSpacing: 3, color: COR.cinza }}>
        <Entra>{cena.topo.toUpperCase()}</Entra>
      </Linha>
      <div style={{ position: "absolute", top: 450, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 60 }}>
        {cartao("a")}
        {cartao("b")}
      </div>
      <Linha y={990} style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: caber(cena.linha, 52, 30), color: COR.branco }}>
        <Entra atraso={30}>{cena.linha}</Entra>
      </Linha>
      <Linha y={1100} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(cena.pergunta, 130, 16), color: COR.branco }}>
        <Entra atraso={40}>{cena.pergunta}</Entra>
      </Linha>
      <Linha y={1270} style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 46, color: COR.cinza }}>
        <Entra atraso={50}>
          Comenta: <span style={{ color: cor.a }}>{nome.a}</span> ou <span style={{ color: cor.b }}>{nome.b}</span>
        </Entra>
      </Linha>
    </>
  );
};

/** useEntrada dentro de função auxiliar (sem hook condicional). */
const useEntradaLocal = (f: number, atraso: number) => easeOut(interpolate(f, [atraso, atraso + 14], [0, 1], clamp));

const CenaConteudoX1: React.FC<{ cena: CenaX1 }> = ({ cena }) => {
  switch (cena.tipo) {
    case "abertura":
      return <Abertura cena={cena} />;
    case "fichaTecnica":
      return <FichaTecnica cena={cena} />;
    case "radar":
      return <Radar cena={cena} />;
    case "duelo":
      return <Duelo cena={cena} />;
    case "fortesFracos":
      return <FortesFracos cena={cena} />;
    case "encaixe":
      return <Encaixe cena={cena} />;
    case "placar":
      return <Placar cena={cena} />;
    case "veredito":
      return <Veredito cena={cena} />;
  }
};

/* ------------------------------------------------------------------------- moldura do vídeo */

/** Fundo: grade do canal com um brilho de cada cor nos cantos (A em cima à esquerda, B embaixo à direita). */
const Fundo: React.FC = () => {
  const { cor } = useX1();
  return (
    <AbsoluteFill style={{ background: COR.fundo }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 0% 18%, ${cor.a}2E, transparent 45%), radial-gradient(circle at 100% 82%, ${cor.b}2E, transparent 45%)`,
        }}
      />
      <Grade w={1080} h={1920} opacidade={0.4} />
    </AbsoluteFill>
  );
};

const Cabecalho: React.FC = () => {
  const { x, cor } = useX1();
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const prog = Math.min(1, f / durationInFrames);
  return (
    <>
      <div style={{ position: "absolute", top: 104, left: 60, right: 60, display: "flex", alignItems: "center", gap: 18 }}>
        <MarcaX1 tamanho={60} />
        <div style={{ flex: 1 }} />
        <span
          style={{
            fontFamily: MONO,
            fontWeight: 600,
            fontSize: 32,
            letterSpacing: 2,
            color: COR.branco,
            border: `3px solid ${COR.branco}`,
            borderRadius: 6,
            padding: "4px 14px",
          }}
        >
          EP. {String(x.episodio).padStart(2, "0")}
        </span>
      </div>
      <div style={{ position: "absolute", top: 190, left: 60, right: 60, fontFamily: MONO, fontWeight: 500, fontSize: 28, letterSpacing: 2, color: COR.cinza, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {`// ${x.time.nome} · ${x.time.vaga}`.toUpperCase()}
      </div>
      <div style={{ position: "absolute", top: 240, left: 60, right: 60, height: 6, background: COR.linha, display: "flex" }}>
        <div style={{ width: `${Math.min(prog, 0.5) * 100}%`, height: "100%", background: cor.a }} />
        <div style={{ width: `${Math.max(0, prog - 0.5) * 100}%`, height: "100%", background: cor.b }} />
      </div>
    </>
  );
};

const Final: React.FC = () => {
  const { cor } = useX1();
  return (
    <>
      <Linha y={560}>
        <Entra>
          <MarcaX1 tamanho={110} />
        </Entra>
      </Linha>
      <Linha y={760} style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 58, color: COR.branco }}>
        <Entra atraso={6}>Comenta quem você leva</Entra>
      </Linha>
      <Linha y={880} style={{ fontFamily: TEXTO, fontWeight: 700, fontSize: 46, color: COR.cinza }}>
        <Entra atraso={12}>
          Segue o canal · toda semana tem <span style={{ color: cor.a }}>X</span>
          <span style={{ color: cor.b }}>1</span>
        </Entra>
      </Linha>
    </>
  );
};

export const X1Provider: React.FC<{ x: X1; children: React.ReactNode }> = ({ x, children }) => {
  const cor = x.cores ?? CORES_PADRAO;
  return <X1Contexto.Provider value={{ x, cor, nome: { a: curto(x.a), b: curto(x.b) } }}>{children}</X1Contexto.Provider>;
};

export const X1Video: React.FC<X1> = (x) => {
  let inicio = 0;
  const seqs = x.cenas.map((cena, i) => {
    const dur = duracaoCenaX1Frames(cena);
    const el = (
      <Sequence key={i} from={inicio} durationInFrames={dur} name={`${i + 1}. ${cena.tipo}`}>
        <CenaConteudoX1 cena={cena} />
      </Sequence>
    );
    inicio += dur;
    return el;
  });
  return (
    <X1Provider x={x}>
      <AbsoluteFill>
        <Fundo />
        {seqs}
        <Sequence from={inicio} durationInFrames={Math.round(FINAL_X1_SEG * FPS)} name="Final">
          <Final />
        </Sequence>
        <Cabecalho />
      </AbsoluteFill>
    </X1Provider>
  );
};

/** Capa (1080×1920): os dois nomes, o VS e a pergunta, tudo parado. */
export const ThumbX1: React.FC<{ x: X1 }> = ({ x }) => (
  <X1Provider x={x}>
    <ThumbX1Conteudo />
  </X1Provider>
);

const ThumbX1Conteudo: React.FC = () => {
  const { x, cor, nome } = useX1();
  return (
    <AbsoluteFill>
      <Fundo />
      <Linha y={330}>
        <MarcaX1 tamanho={104} />
      </Linha>
      <Linha y={500} style={{ fontFamily: MONO, fontWeight: 600, fontSize: 38, letterSpacing: 3, color: COR.cinza }}>
        {`${x.time.nome} · ${x.time.vaga}`.toUpperCase()}
      </Linha>
      <Linha y={600} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(nome.a, 230, 8), color: cor.a, lineHeight: 1 }}>
        {nome.a}
      </Linha>
      <Linha y={830} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 200, color: COR.branco, fontStyle: "italic", lineHeight: 1 }}>
        VS
      </Linha>
      <Linha y={1040} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: caber(nome.b, 230, 8), color: cor.b, lineHeight: 1 }}>
        {nome.b}
      </Linha>
      <Linha y={1310} style={{ fontFamily: TITULO, fontWeight: 800, fontSize: 92, color: COR.branco }}>
        QUEM CABE NO SEU TIME?
      </Linha>
    </AbsoluteFill>
  );
};
