import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { CUE, lin, span } from "./timeline";
import { createWorld, KAFD, Q, type World } from "./world";

const css = `
@font-face{font-family:Inter;font-weight:400;src:url(${staticFile("fonts/it400.ttf")})}
@font-face{font-family:Inter;font-weight:500;src:url(${staticFile("fonts/it500.ttf")})}
@font-face{font-family:Inter;font-weight:600;src:url(${staticFile("fonts/it600.ttf")})}`;
const PALE = "#e8f0ff";
const DIM = "#8ea3cc";

/** Words light as they are spoken: a dim line is set first, then the voice passes over it. */
function Spoken({ breaks, size, style, out }: { breaks: [string, number, number][]; size: number; style?: React.CSSProperties; out: [number, number] }) {
  const { fps } = useVideoConfig();
  const t = useCurrentFrame() / fps;
  if (t < breaks[0]![1] - 0.2 || t > out[1]) return null;
  const leave = span(t, ...out);
  return (
    <div style={{ position: "absolute", fontSize: size, fontWeight: 600, lineHeight: 1.06, letterSpacing: "-0.04em", color: PALE, opacity: 1 - leave, transform: `translateY(${-leave * 26}px)`, ...style }}>
      {breaks.map(([text, a, b], li) => {
        const words = text.split(" ");
        const total = text.length;
        let seen = 0;
        return (
          <div key={li} style={{ overflow: "hidden", paddingBottom: "0.14em", marginBottom: "-0.14em" }}>
            {words.map((word, i) => {
              const start = a + (seen / total) * (b - a);
              seen += word.length + 1;
              const k = span(t, start - 0.12, start + 0.3);
              return (
                <span key={i} style={{ display: "inline-block", marginRight: "0.24em", opacity: k, transform: `translateY(${(1 - k) * 62}%)` }}>{word}</span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function Pinned({ at, show, title, sub, big, dx = 0, dy = -58 }: { at: { x: number; y: number }; show: number; title: string; sub?: React.ReactNode; big?: boolean; dx?: number; dy?: number }) {
  if (show <= 0) return null;
  return (
    <div style={{ position: "absolute", left: at.x + dx, top: at.y + dy, transform: `translateY(-100%) translateY(${(1 - show) * 18}px)`, opacity: show, color: PALE, whiteSpace: "nowrap" }}>
      <div style={{ fontSize: big ? 64 : 54, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1.05 }}>{title}</div>
      {sub ? <div style={{ fontSize: 34, color: DIM, fontWeight: 500, marginTop: 8, letterSpacing: "-0.01em", fontVariantNumeric: "tabular-nums" }}>{sub}</div> : null}
    </div>
  );
}

export const Film: React.FC<{ shutter: boolean }> = ({ shutter }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [handle] = useState(() => delayRender("load world", { timeoutInMilliseconds: 120000 }));
  useEffect(() => {
    let live = true;
    Promise.all([createWorld(canvas.current!, staticFile, width, height), ...["400", "500", "600"].map((w) => document.fonts.load(`${w} 40px Inter`))])
      .then(([w]) => {
        if (!live) return;
        setWorld(w as World);
      })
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

  const t = frame / fps;
  const q = world?.project(t, Q.clone().setY(0.2)) ?? { x: 0, y: 0 };
  const k = world?.project(t, KAFD.clone().setY(0.3)) ?? { x: 0, y: 0 };
  const km = Math.round(19 * lin(t, CUE.line[0], CUE.line[1] - 0.1));
  const count = Math.round(309 * lin(t, CUE.doors[0], CUE.doors[1] + 0.25));
  const fade = 1 - span(t, ...CUE.out);
  const name = span(t, 13.45, 14.05);
  const toCount = span(t, 16.72, 17.1);
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Inter, sans-serif" }}>
      <style>{css}</style>
      <canvas ref={canvas} width={width} height={height} style={{ position: "absolute", inset: 0 }} />
      <AbsoluteFill style={{ opacity: fade }}>
        <Spoken size={84} out={[4.95, 5.45]} style={{ left: 120, top: 372 }} breaks={[["Riyadh’s independent", 1.0, 2.1], ["car market", 2.1, 2.7], ["trades billions", 3.0, 3.75], ["of riyals a year.", 3.75, 4.6]]} />
        <Spoken size={76} out={[7.55, 7.95]} style={{ left: 120, bottom: 112 }} breaks={[["Until now,", 5.45, 6.1], ["no one had counted it.", 6.35, 7.35]]} />
        {([["So we walked it.", 8.35, 8.95, 9.2], ["Door to door,", 9.37, 9.85, 9.95], ["by day", 10.05, 10.35, 10.5], ["and after dark.", 10.62, 11.2, 11.9]] as const).map(([text, a, b, end]) => (
          <Spoken key={text} size={76} out={[end, end + 0.22]} style={{ left: 0, right: 0, textAlign: "center", bottom: 96 }} breaks={[[text, a, b]]} />
        ))}
        <Pinned at={k} show={span(t, 14.5, 14.9) * (1 - span(t, 16.2, 16.6))} title="KAFD" dx={-20} dy={-34} />
        <Pinned at={q} show={name * (1 - toCount)} title="Al Qadisiyah" sub={t > CUE.line[0] ? `${km} km east of KAFD` : "\u00a0"} dx={26} dy={-40} />
        <div style={{ position: "absolute", left: 120, bottom: 104, opacity: toCount, transform: `translateY(${(1 - toCount) * 24}px)`, color: PALE }}>
          <div style={{ fontSize: 208, fontWeight: 600, letterSpacing: "-0.055em", lineHeight: 0.9, fontVariantNumeric: "tabular-nums" }}>{count}</div>
          <div style={{ fontSize: 44, fontWeight: 500, letterSpacing: "-0.02em", marginTop: 22 }}>showrooms in Al Qadisiyah</div>
        </div>
        <div style={{ position: "absolute", right: 48, bottom: 36, fontSize: 17, color: DIM, opacity: 0.8 * (span(t, 6.2, 6.8) * (1 - span(t, 8, 8.5)) + span(t, 13.8, 14.4)) }}>Imagery Esri. Buildings © OpenStreetMap contributors.</div>
      </AbsoluteFill>
      <Audio src={staticFile("audio/mix.wav")} />
    </AbsoluteFill>
  );
};
