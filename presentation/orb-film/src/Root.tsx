import React from "react";
import { Composition } from "remotion";
import { Ad } from "./Ad";
import { Film } from "./Film";
import { AD_DURATION, DURATION, FPS } from "./timeline";

const ads = [["ad-169", 1920, 1080], ["ad-45", 1080, 1350], ["ad-916", 1080, 1920]] as const;
export const Root: React.FC = () => (
  <>
    <Composition id="orb" component={Film} width={1920} height={1080} fps={FPS} durationInFrames={DURATION * FPS} defaultProps={{ shutter: false }} />
    {ads.map(([id, width, height]) => <Composition key={id} id={id} component={Ad} width={width} height={height} fps={FPS} durationInFrames={AD_DURATION * FPS} defaultProps={{ shutter: false, partner: false }} />)}
  </>
);
