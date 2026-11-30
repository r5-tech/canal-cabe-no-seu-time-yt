import React from "react";
import { Composition } from "remotion";
import exemplo from "../../../fichas/exemplo/2026-w48-01.json";
import { exemploLongo } from "./exemploLongo";
import { LongoScout } from "./LongoScout";
import { fichaSchema, longoSchema } from "./schema";
import { ShortScout, type ShortScoutProps } from "./ShortScout";
import { ALTURA, duracaoTotalFrames, FPS, LARGURA } from "./timing";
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
  </>
);
