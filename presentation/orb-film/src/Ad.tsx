import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { css, DIM, Figure, num, PALE, Pinned, Spoken } from "./Film";
import { beside, S } from "./stage";
import { AD_CUTS, lin, span } from "./timeline";
import { createWorld, type World } from "./world";

/** Type sizes and the clear area per screen. The tall layout keeps out of the bands where apps draw their own buttons. */
const LAYOUT = {
  wide: { x: 120, top: 104, say: 84, big: 208, money: 150, label: 44, low: 96, open: 372, logo: 760, logoTop: 214, sub: 54, fine: 24 },
  feed: { x: 72, top: 84, say: 84, big: 200, money: 132, label: 44, low: 110, open: 84, logo: 720, logoTop: 250, sub: 50, fine: 24 },
  tall: { x: 84, top: 290, say: 82, big: 210, money: 130, label: 46, low: 430, open: 290, logo: 760, logoTop: 470, sub: 50, fine: 26 },
};

export const Ad: React.FC<{ shutter: boolean; partner: boolean }> = ({ shutter, partner }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [handle] = useState(() => delayRender("load world", { timeoutInMilliseconds: 170000 }));
  useEffect(() => {
    let live = true;
    Promise.all([createWorld(canvas.current!, staticFile, width, height, true), ...["400", "500", "600"].map((w) => document.fonts.load(`${w} 40px Inter`))])
      .then(([w]) => live && setWorld(w as World))
      .catch(cancelRender);
    return () => {
      live = false;
    };
  }, [width, height]);
  useLayoutEffect(() => {
    if (!world) return;
    world.draw(frame, fps, shutter);
    continueRender(handle);
  }, [world, frame, fps, shutter, handle]);

  const t = frame / fps, shape = width / height;
  const l = LAYOUT[shape > 1.5 ? "wide" : shape > 0.7 ? "feed" : "tall"], narrow = shape < 1.5;
  const local = (x: number, z: number) => world?.project(t, new THREE.Vector3(S.x + x, 0, S.z + z)) ?? { x: 0, y: 0 };
  const [qx, qz] = beside(narrow);
  const at = { left: l.x, top: l.top, bottom: undefined };
  const labels = span(t, 12.3, 12.8) * (1 - span(t, 13.3, 13.6));
  const fine = { position: "absolute", left: l.x, right: l.x, bottom: narrow ? l.low - 50 : 44, fontSize: l.fine, fontWeight: 500, color: DIM, letterSpacing: "-0.005em", lineHeight: 1.3 } as const;
  const ends = [40, 41] as [number, number];
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Inter, sans-serif" }}>
      <style>{css}</style>
      <canvas ref={canvas} width={width} height={height} style={{ position: "absolute", inset: 0 }} />
      <Spoken size={l.say} out={[4.25, 4.7]} style={{ left: l.x, top: l.open }} breaks={[["Riyadh’s independent", 0.3, 1.4], ["car market", 1.4, 2.0], ["trades billions", 2.3, 3.05], ["of riyals a year.", 3.05, 3.9]]} />
      <Spoken size={l.say} out={[6.95, 7.3]} style={narrow ? { left: l.x, top: l.top } : { left: l.x, bottom: 112 }} breaks={[["Until now,", 4.75, 5.4], ["no one had counted it.", 5.65, 6.65]]} />
      {([["So we walked it.", 7.65, 8.25, 8.5], ["Door to door,", 8.67, 9.15, 9.25], ["by day", 9.35, 9.65, 9.8], ["and after dark.", 9.92, 10.5, 10.95]] as const).map(([text, a, b, end]) => (
        <Spoken key={text} size={l.say} out={[end, end + 0.22]} style={{ left: 0, right: 0, textAlign: "center", bottom: l.low, textShadow: "0 2px 30px rgba(0,0,0,.55)" }} breaks={[[text, a, b]]} />
      ))}
      <Figure show={[11.4, 11.75, 13.4, 13.75]} value={num(520 * lin(t, 11.4, 12.6))} label="showrooms" style={at} size={l.big} />
      <Pinned at={local(0, 0.95 - (narrow ? 0.1 : 0))} show={labels} title="Al Shifa" size={34} dy={64} />
      <Pinned at={local(qx - 0.2, qz + 0.95)} show={labels} title="Al Qadisiyah" size={34} dx={narrow ? 330 : 0} dy={narrow ? 0 : 64} />
      <Figure show={[13.85, 14.3, 17.55, 17.95]} value={num(31869 * lin(t, 13.85, 16.3))} label="cars on the floor" style={at} size={l.big} />
      <Figure show={[18.15, 18.5, 20.4, 20.62]} value={`SAR ${(3.6 * lin(t, 18.15, 19.3)).toFixed(1)} billion`} label="of stock, at asking prices" style={at} size={l.money} />
      <Spoken size={l.say} out={[22.55, 22.85]} style={{ left: l.x, ...(narrow ? { top: l.top } : { bottom: 112 }) }} breaks={[["We are not here", 21.0, 21.7], ["to map a market.", 21.7, 22.5]]} />
      <Spoken size={l.say} out={[25.2, 25.7]} style={{ left: l.x, ...(narrow ? { top: l.top } : { bottom: 112 }) }} breaks={[["We are here", 22.9, 23.35], ["to move it.", 23.35, 23.9]]} />
      <div style={{ ...fine, bottom: undefined, top: narrow ? l.top + l.big + 100 : l.top - 50, opacity: span(t, 12.0, 12.4) * (1 - span(t, 20.35, 20.62)) }}>AutoLink field census of Al Qadisiyah and Al Shifa, Riyadh</div>
      <div style={{ ...fine, textAlign: narrow ? "left" : "right", fontSize: l.fine - 4, opacity: 0.85 * (span(t, 5.5, 6.1) * (1 - span(t, 7.0, 7.3)) + span(t, AD_CUTS[1], 21.0) * (1 - span(t, 23.2, 23.8))) }}><span style={{ background: "rgba(0,0,0,.72)", padding: "4px 10px", borderRadius: 6, color: PALE }}>Map data © OpenStreetMap contributors</span></div>
      <div style={{ position: "absolute", left: 0, right: 0, top: l.logoTop + (partner ? 10 : 34), textAlign: "center", color: PALE }}>
        <Img src={staticFile("autolink-lockup.png")} style={{ width: l.logo, opacity: span(t, 26.15, 26.6), transform: `translateY(${(1 - span(t, 26.15, 26.7)) * 20}px)` }} />
        {partner ? (
          <div style={{ marginTop: 48, opacity: span(t, 26.6, 27.1), transform: `translateY(${(1 - span(t, 26.6, 27.2)) * 16}px)` }}>
            <div style={{ fontSize: l.sub * 0.62, fontWeight: 500, color: DIM, letterSpacing: "-0.01em" }}>in association with</div>
            <div style={{ fontSize: l.sub * 1.3, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1.2 }}>MSG Horizons</div>
          </div>
        ) : null}
        <div style={{ position: "relative", height: l.sub * 2.4, marginTop: partner ? 44 : 52 }}>
          <Spoken size={partner ? l.sub * 0.8 : l.sub} out={ends} style={{ left: 0, right: 0, top: 0, textAlign: "center" }} breaks={narrow && !partner ? [["From the showroom floor,", 27.35, 28.05], ["to KAFD.", 28.25, 28.75]] : [["From the showroom floor, to KAFD.", 27.35, 28.75]]} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
