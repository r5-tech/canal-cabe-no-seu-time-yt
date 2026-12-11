import React from "react";
import { Composition, Still } from "remotion";
import exemplo from "../../../fichas/exemplo/2026-w48-01.json";
import { exemploLongo } from "./exemploLongo";
import { Avatar, Banner, CapaDestaque, DESTAQUES, type Destaque, FolhaMarca, MarcaDagua } from "./Identidade";
import { LongoScout } from "./LongoScout";
import { fichaSchema, longoSchema } from "./schema";
import { ShortScout, type ShortScoutProps } from "./ShortScout";
import { THUMB_LONGO, THUMB_SHORT, ThumbLongo, ThumbShort } from "./Thumb";
import { THUMB_HERO_LARGO, THUMB_HERO_SHORT, ThumbHeroLargo, ThumbHeroShort } from "./ThumbHero";
import { ALTURA, duracaoTotalFrames, FPS, LARGURA } from "./timing";
import exemploX1 from "../../../fichas/x1/x1-01.json";
import { x1Schema } from "./x1/schemaX1";
import { marcacoesX1 } from "./x1/timingX1";
import { ALTURA_X1, LARGURA_X1, ThumbX1, X1Video } from "./x1/X1";
import { ALTURA_LONGO, capitulosLongo, LARGURA_LONGO, layoutLongo } from "./timingLongo";

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="ShortScout"
      component={ShortScout}
      schema={fichaSchema}
      defaultProps={fichaSchema.parse(exemplo) as ShortScoutProps}
      fps={FPS}
      width={LARGURA}
      height={ALTURA}
      durationInFrames={300}
      calculateMetadata={({ props }) => {
        const f = fichaSchema.parse(props);
        return { durationInFrames: duracaoTotalFrames(f), props: f };
      }}
    />
    <Composition
      id="LongoScout"
      component={LongoScout}
      schema={longoSchema}
      defaultProps={exemploLongo}
      fps={FPS}
      width={LARGURA_LONGO}
      height={ALTURA_LONGO}
      durationInFrames={300}
      calculateMetadata={({ props }) => {
        const l = longoSchema.parse(props);
        const lay = layoutLongo(l);
        return { durationInFrames: lay.total, props: { ...l, capitulos: capitulosLongo(lay) } };
      }}
    />
    {/* série "Quem é melhor no X1?": só vídeo, sem áudio (node scripts/render.mjs ../../fichas/x1/x1-01.json) */}
    <Composition
      id="X1"
      component={X1Video}
      schema={x1Schema}
      defaultProps={x1Schema.parse(exemploX1)}
      fps={FPS}
      width={LARGURA_X1}
      height={ALTURA_X1}
      durationInFrames={300}
      calculateMetadata={({ props }) => {
        const x = x1Schema.parse(props);
        const { marcacoes, total } = marcacoesX1(x);
        return { durationInFrames: total, props: { ...x, marcacoes } };
      }}
    />
    <Still
      id="ThumbX1"
      component={ThumbX1}
      defaultProps={{ x: x1Schema.parse(exemploX1) }}
      width={LARGURA_X1}
      height={ALTURA_X1}
      calculateMetadata={({ props }) => ({ props: { x: x1Schema.parse(props.x) } })}
    />
    {/* thumbnails do YouTube: node scripts/thumb.mjs <ficha pronta ou longo>.json */}
    <Still
      id="ThumbShort"
      component={ThumbShort}
      defaultProps={{ ficha: fichaSchema.parse(exemplo) as ShortScoutProps }}
      width={THUMB_SHORT.w}
      height={THUMB_SHORT.h}
      calculateMetadata={({ props }) => ({ props: { ficha: fichaSchema.parse(props.ficha) } })}
    />
    <Still
      id="ThumbHeroShort"
      component={ThumbHeroShort}
      defaultProps={{ ficha: fichaSchema.parse(exemplo) as ShortScoutProps }}
      width={THUMB_HERO_SHORT.w}
      height={THUMB_HERO_SHORT.h}
      calculateMetadata={({ props }) => ({ props: { ...props, ficha: fichaSchema.parse(props.ficha) } })}
    />
    <Still
      id="ThumbHeroLargo"
      component={ThumbHeroLargo}
      defaultProps={{ ficha: fichaSchema.parse(exemplo) as ShortScoutProps }}
      width={THUMB_HERO_LARGO.w}
      height={THUMB_HERO_LARGO.h}
      calculateMetadata={({ props }) => ({ props: { ...props, ficha: fichaSchema.parse(props.ficha) } })}
    />
    <Still
      id="ThumbLongo"
      component={ThumbLongo}
      defaultProps={{ longo: exemploLongo }}
      width={THUMB_LONGO.w}
      height={THUMB_LONGO.h}
      calculateMetadata={({ props }) => ({ props: { longo: longoSchema.parse(props.longo) } })}
    />
    {/* identidade digital: node scripts/identidade.mjs */}
    <Still id="Avatar" component={Avatar} width={800} height={800} />
    <Still id="Banner" component={Banner} width={2560} height={1440} />
    <Still id="MarcaDagua" component={MarcaDagua} width={150} height={150} />
    <Still id="FolhaMarca" component={FolhaMarca} width={1600} height={1000} />
    {(Object.keys(DESTAQUES) as Destaque[]).map((t) => (
      <Still key={t} id={`Destaque-${t}`} component={CapaDestaque} defaultProps={{ tipo: t }} width={1080} height={1920} />
    ))}
  </>
);
