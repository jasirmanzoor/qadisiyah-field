import React from "react";
import { Composition } from "remotion";
import { Film } from "./Film";
import { DURATION, FPS } from "./timeline";
export const Root: React.FC = () => <Composition id="orb" component={Film} width={1920} height={1080} fps={FPS} durationInFrames={DURATION * FPS} defaultProps={{ shutter: false }} />;
