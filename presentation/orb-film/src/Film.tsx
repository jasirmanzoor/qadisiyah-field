import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import records from "../public/showrooms.json";
import sets from "./sets.json";
import { DISC, groupTop, rowAt, S, SHEET } from "./stage";
import { CUE, lin, RING_STEPS, span } from "./timeline";
import { createWorld, KAFD, Q, type World } from "./world";

export const css = `
@font-face{font-family:Inter;font-weight:400;src:url(${staticFile("fonts/it400.ttf")})}
@font-face{font-family:Inter;font-weight:500;src:url(${staticFile("fonts/it500.ttf")})}
@font-face{font-family:Inter;font-weight:600;src:url(${staticFile("fonts/it600.ttf")})}`;
export const PALE = "#e8f0ff";
export const DIM = "#8ea3cc";
export const num = (v: number) => Math.round(v).toLocaleString("en-US");
const useT = () => useCurrentFrame() / useVideoConfig().fps;

export type Break = [text: string, from: number, to: number];
/** Words rise as they are spoken. */
export function Spoken({ breaks, size, style, out }: { breaks: Break[]; size: number; style?: React.CSSProperties; out: [number, number] }) {
  const t = useT();
  if (t < breaks[0]![1] - 0.2 || t > out[1]) return null;
  const leave = span(t, ...out);
  return (
    <div style={{ position: "absolute", fontSize: size, fontWeight: 600, lineHeight: 1.06, letterSpacing: "-0.04em", color: PALE, opacity: 1 - leave, transform: `translateY(${-leave * 26}px)`, ...style }}>
      {breaks.map(([text, a, b], li) => {
        let seen = 0;
        return (
          <div key={li} style={{ overflow: "hidden", paddingBottom: "0.14em", marginBottom: "-0.14em" }}>
            {text.split(" ").map((word, i) => {
              const start = a + (seen / text.length) * (b - a);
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

export function Pinned({ at, show, title, sub, dx = 0, dy = -58, size = 54 }: { at: { x: number; y: number }; show: number; title: string; sub?: React.ReactNode; dx?: number; dy?: number; size?: number }) {
  if (show <= 0) return null;
  return (
    <div style={{ position: "absolute", left: at.x + dx, top: at.y + dy, transform: `translateY(-100%) translateY(${(1 - show) * 18}px)`, opacity: show, color: PALE, whiteSpace: "nowrap" }}>
      <div style={{ fontSize: size, fontWeight: 600, letterSpacing: "-0.035em", lineHeight: 1.05 }}>{title}</div>
      {sub ? <div style={{ fontSize: 34, color: DIM, fontWeight: 500, marginTop: 8, letterSpacing: "-0.01em", fontVariantNumeric: "tabular-nums" }}>{sub}</div> : null}
    </div>
  );
}

/** A figure and what it counts. */
export function Figure({ show, value, label, note, style, size = 208 }: { show: [number, number, number, number]; value: string; label: React.ReactNode; note?: React.ReactNode; style?: React.CSSProperties; size?: number }) {
  const t = useT();
  const k = span(t, show[0], show[1]), leave = span(t, show[2], show[3]);
  if (k <= 0 || leave >= 1) return null;
  return (
    <div style={{ position: "absolute", left: 120, bottom: 104, opacity: k * (1 - leave), transform: `translateY(${(1 - k) * 24 - leave * 26}px)`, color: PALE, ...style }}>
      <div style={{ fontSize: size, fontWeight: 600, letterSpacing: "-0.055em", lineHeight: 0.9, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{value}</div>
      <div style={{ fontSize: 44, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.2, marginTop: 22 }}>{label}</div>
      {note ? <div style={{ fontSize: 28, color: DIM, fontWeight: 500, letterSpacing: "-0.01em", lineHeight: 1.35, marginTop: 14 }}>{note}</div> : null}
    </div>
  );
}

/** The record behind the print in front. */
function RingRecord() {
  const t = useT();
  return (
    <>
      {(sets.ring as [string, string][]).map(([, id], i) => {
        const a = i ? RING_STEPS[i - 1]! + 0.4 : 26.75, b = i < RING_STEPS.length ? RING_STEPS[i]! : 35.0;
        const k = span(t, a, a + 0.35) * (1 - span(t, b, b + 0.28));
        const r = records.find((s) => s.id === id);
        if (!r) throw new Error(`no record ${id}`);
        if (k <= 0) return null;
        return (
          <div key={id} style={{ position: "absolute", left: 0, right: 0, bottom: 74, textAlign: "center", opacity: k, transform: `translateY(${(1 - k) * 14}px)`, color: PALE }}>
            <div style={{ fontSize: 50, fontWeight: 600, letterSpacing: "-0.035em" }}>{r.name}</div>
            <div style={{ fontSize: 34, fontWeight: 500, color: DIM, marginTop: 6, letterSpacing: "-0.01em" }}>{num(r.cars)} cars on the floor, SAR {num(r.price ?? 0)} average asking price</div>
          </div>
        );
      })}
    </>
  );
}

/** Names on the sheet, readable only while the camera is close. */
function SheetNames({ world, h }: { world: World; h: number }) {
  const t = useT();
  if (t < 39.8 || t > 43.4) return null;
  const pitch = world.project(t, rowAt(1)).y - world.project(t, rowAt(0)).y;
  const near = span(t, 39.9, 40.8) * span(pitch, 17, 34);
  if (near <= 0) return null;
  return (
    <>
      {records.slice(0, SHEET.rows).map((r, i) => {
        const p = world.project(t, rowAt(i));
        if (p.y < -60 || p.y > h + 60) return null;
        return (
          <div key={r.id} style={{ position: "absolute", left: p.x, top: p.y, transform: "translateY(-50%)", opacity: near * (1 - span(p.y, h * 0.7, h * 0.79) * span(t, 39.2, 39.7) * (1 - span(t, 41.4, 42))), fontSize: pitch * 0.5, whiteSpace: "nowrap", color: PALE, fontWeight: 500, letterSpacing: "-0.015em", width: pitch * 15 }}>
            <span style={{ display: "inline-block", width: pitch * 10.9, overflow: "hidden", textOverflow: "ellipsis", verticalAlign: "bottom" }}>{r.name}</span>
            <span style={{ display: "inline-block", width: pitch * 3.6, textAlign: "right", color: DIM, fontVariantNumeric: "tabular-nums" }}>{r.cars ? num(r.cars) : ""}</span>
          </div>
        );
      })}
    </>
  );
}

const Shade: React.FC<{ show: number; background: string }> = ({ show, background }) => (show > 0 ? <AbsoluteFill style={{ opacity: show, background }} /> : null);

export const Film: React.FC<{ shutter: boolean }> = ({ shutter }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [handle] = useState(() => delayRender("load world", { timeoutInMilliseconds: 170000 }));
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
  const pin = (p: THREE.Vector3) => world?.project(t, p) ?? { x: 0, y: 0 };
  const q = pin(Q.clone().setY(0.2)), s = pin(S.clone().setY(0.2)), k = pin(KAFD.clone().setY(0.3));
  const km = Math.round(19 * lin(t, CUE.line[0], CUE.line[1] - 0.1));
  const kmS = Math.round(24 * lin(t, CUE.lineS[0], CUE.lineS[1] - 0.1));
  const name = span(t, 13.45, 14.05), toCount = span(t, 16.72, 17.1);
  const local = (x: number, y: number, z: number) => pin(new THREE.Vector3(S.x + x, y, S.z + z));
  const title = { left: 120, top: 104 } as const;
  return (
    <AbsoluteFill style={{ background: "#000", fontFamily: "Inter, sans-serif" }}>
      <style>{css}</style>
      <canvas ref={canvas} width={width} height={height} style={{ position: "absolute", inset: 0 }} />
      <Shade show={span(t, 39.2, 39.7) * (1 - span(t, 41.4, 42.0))} background="linear-gradient(0deg, rgba(0,0,0,1) 0%, rgba(0,0,0,.97) 21%, rgba(0,0,0,0) 40%)" />
      <Shade show={span(t, 88.7, 89.4) * (1 - span(t, 94.2, 95.0))} background="linear-gradient(90deg, rgba(0,0,0,.95) 0%, rgba(0,0,0,.86) 34%, rgba(0,0,0,0) 62%)" />
      <AbsoluteFill style={{ opacity: 1 - span(t, ...CUE.out) }}>
        {/* 01 Intelligence awakens */}
        <Spoken size={84} out={[4.95, 5.45]} style={{ left: 120, top: 372 }} breaks={[["Riyadh’s independent", 1.0, 2.1], ["car market", 2.1, 2.7], ["trades billions", 3.0, 3.75], ["of riyals a year.", 3.75, 4.6]]} />
        {/* 02 Riyadh revealed */}
        <Spoken size={76} out={[7.55, 7.95]} style={{ left: 120, bottom: 112 }} breaks={[["Until now,", 5.45, 6.1], ["no one had counted it.", 6.35, 7.35]]} />
        {([["So we walked it.", 8.35, 8.95, 9.2], ["Door to door,", 9.37, 9.85, 9.95], ["by day", 10.05, 10.35, 10.5], ["and after dark.", 10.62, 11.2, 11.9]] as const).map(([text, a, b, end]) => (
          <Spoken key={text} size={76} out={[end, end + 0.22]} style={{ left: 0, right: 0, textAlign: "center", bottom: 96 }} breaks={[[text, a, b]]} />
        ))}
        <Pinned at={k} show={span(t, 14.5, 14.9) * (1 - span(t, 16.2, 16.6)) + span(t, 20.9, 21.4) * (1 - span(t, 22.9, 23.3))} title="KAFD" dx={-20} dy={-34} />
        <Pinned at={q} show={name * (1 - toCount)} title="Al Qadisiyah" sub={t > CUE.line[0] ? `${km} km east of KAFD` : " "} dx={26} dy={-40} />
        <Figure show={[16.72, 17.1, 18.9, 19.4]} value={num(309 * lin(t, CUE.doors[0], CUE.doors[1] + 0.25))} label="showrooms in Al Qadisiyah" />
        <Pinned at={q} show={span(t, 20.2, 20.8) * (1 - span(t, 22.4, 22.8))} title="Al Qadisiyah" size={38} dx={20} dy={-20} />
        <Pinned at={s} show={span(t, 20.5, 21.1) * (1 - span(t, 23.0, 23.35))} title="Al Shifa" sub={t > CUE.lineS[0] ? `${kmS} km south of KAFD` : " "} dx={34} dy={30} />
        <Figure show={[23.3, 23.7, 25.2, 25.7]} value={num(211 * lin(t, CUE.doorsS[0], CUE.doorsS[1] + 0.2))} label="showrooms in Al Shifa" />
        {/* 03 Showroom census */}
        {world ? <RingRecord /> : null}
        <Spoken size={76} out={[38.6, 39.1]} style={title} breaks={[["Every showroom,", 36.6, 37.4], ["pinned at its coordinates.", 37.4, 38.6]]} />
        <Pinned at={local(-0.2, 0, 0.95)} show={span(t, 36.6, 37.2) * (1 - span(t, 38.5, 38.9))} title="Al Shifa" size={34} dy={64} />
        <Pinned at={local(2.75, 0, 0.95)} show={span(t, 36.8, 37.4) * (1 - span(t, 38.5, 38.9))} title="Al Qadisiyah" size={34} dy={64} />
        {world ? <SheetNames world={world} h={height} /> : null}
        <Spoken size={76} out={[41.4, 41.8]} style={{ left: 120, bottom: 96 }} breaks={[["Logged on one master sheet.", 39.5, 40.7]]} />
        <Figure show={[42.3, 42.8, 44.3, 44.6]} value={num(520 * lin(t, 42.3, 43.5))} label="showrooms" style={{ bottom: undefined, top: 400 }} />
        <Figure show={[44.5, 44.9, 46.7, 47.1]} value="514" label="pinned on the map" style={{ bottom: undefined, top: 400 }} />
        <Figure show={[47.7, 48.2, 51.4, 51.9]} value={num(31869 * lin(t, 47.7, 50.3))} label="cars on the floor" style={{ bottom: undefined, top: 104 }} />
        <Figure show={[52.05, 52.5, 54.9, 55.4]} value={`SAR ${(3.6 * lin(t, 52.05, 53.2)).toFixed(1)} billion`} label="of stock, at the dealers’ asking prices" style={{ bottom: undefined, top: 104 }} size={150} />
        {/* 04 Intelligence visualized */}
        <Figure show={[56.1, 56.5, 58.3, 58.8]} value="25" label={<>owners opened<br />their books</>} style={{ bottom: undefined, top: 370 }} />
        <Figure show={[60.6, 61.1, 67.9, 68.4]} value={`SAR ${(15.7 * lin(t, 60.7, 62.6)).toFixed(1)} billion`} label={<>of cars sold a year,<br />in Al Qadisiyah alone</>} note={<>Conservative estimate, from owners’<br />own sales figures</>} style={{ bottom: undefined, top: 104 }} size={132} />
        <Pinned at={local(DISC.x - 0.55, DISC.y, DISC.r)} show={span(t, 65.3, 65.9) * (1 - span(t, 67.9, 68.3))} title="SAR 28.5 billion at full pace" size={32} dx={0} dy={56} />
        <Spoken size={84} out={[71.3, 71.7]} style={title} breaks={[["We found where", 69.6, 70.3], ["the money leaks.", 70.3, 71.0]]} />
        <Figure show={[71.8, 72.3, 75.4, 75.8]} value="11 of 13" label="floors have no bank on site" style={{ bottom: undefined, top: 104 }} size={150} />
        <Figure show={[76.2, 76.7, 79.9, 80.3]} value="194 of 210" label="floors in Al Shifa sell for cash only" style={{ bottom: undefined, top: 84 }} size={150} />
        <Figure show={[83.0, 83.5, 87.6, 88.1]} value={`SAR ${(1.4 * lin(t, 83.05, 84.6)).toFixed(1)} billion`} label={<>a year walks away from<br />24 floors, for want of a loan</>} style={{ bottom: undefined, top: 380 }} size={132} />
        <Spoken size={76} out={[90.75, 91.1]} style={{ left: 120, top: 430 }} breaks={[["No one else", 89.4, 89.95], ["holds this.", 89.95, 90.5]]} />
        <Spoken size={68} out={[94.0, 94.5]} style={{ left: 120, top: 390 }} breaks={[["The largest", 91.02, 91.6], ["sub-dealer mapping", 91.6, 92.5], ["of its kind,", 92.5, 93.1], ["on one standard.", 93.35, 94.1]]} />
        <Spoken size={84} out={[98.3, 98.7]} style={{ left: 120, top: 430 }} breaks={[["And it is", 96.4, 96.8], ["already moving.", 96.8, 97.5]]} />
        {([[0, 20, <>signed with AutoLink<br />in one month</>, 99.3], [1, 16, <>out for<br />signature</>, 101.95], [2, 64, <>in the pipeline</>, 104.55]] as const).map(([g, n, label, a]) => {
          const p = world ? world.project(t, groupTop(g)) : { x: 0, y: 0 };
          const show = span(t, a, a + 0.45) * (1 - span(t, 106.5, 106.95));
          return show > 0 ? (
            <div key={g} style={{ position: "absolute", left: p.x, top: p.y, transform: `translateY(-100%) translateY(${(1 - show) * 18}px)`, opacity: show, color: PALE }}>
              <div style={{ fontSize: 112, fontWeight: 600, letterSpacing: "-0.055em", lineHeight: 0.95 }}>{n}</div>
              <div style={{ fontSize: 32, fontWeight: 500, letterSpacing: "-0.015em", lineHeight: 1.2, marginTop: 10, whiteSpace: "nowrap" }}>{label}</div>
            </div>
          ) : null;
        })}
        <Spoken size={76} out={[111.7, 112.1]} style={title} breaks={[["At the table with 18 banks", 107.7, 109.6], ["and finance companies.", 109.6, 110.8]]} />
        <Spoken size={84} out={[119.7, 120.2]} style={title} breaks={[["And the lenders are coming with us.", 112.9, 114.4]]} />
        <div style={{ position: "absolute", left: 120, right: 120, bottom: 92, fontSize: 32, fontWeight: 500, color: DIM, letterSpacing: "-0.01em", opacity: span(t, 116.6, 117.3) * (1 - span(t, 119.7, 120.2)) }}>Banks and finance companies. Partnerships in progress.</div>
        <Spoken size={84} out={[123.45, 123.8]} style={{ left: 120, bottom: 112 }} breaks={[["We are not here", 121.8, 122.5], ["to map a market.", 122.5, 123.3]]} />
        <Spoken size={84} out={[126.1, 126.7]} style={{ left: 120, bottom: 112 }} breaks={[["We are here", 123.7, 124.15], ["to move it.", 124.15, 124.7]]} />
        <div style={{ position: "absolute", left: 0, right: 0, top: 236, textAlign: "center", opacity: span(t, 127.5, 128.3), transform: `translateY(${(1 - span(t, 127.5, 128.3)) * 20}px)` }}>
          <Img src={staticFile("autolink-lockup.png")} style={{ width: 760 }} />
        </div>
        <Spoken size={54} out={[140, 141]} style={{ left: 0, right: 0, top: 500, textAlign: "center" }} breaks={[["From the showroom floor, to KAFD.", 128.5, 129.9]]} />
        <div style={{ position: "absolute", right: 48, bottom: 36, fontSize: 17, color: DIM, opacity: 0.8 * (span(t, 6.2, 6.8) * (1 - span(t, 8, 8.5)) + span(t, 13.8, 14.4) * (1 - span(t, 25.2, 25.8)) + span(t, 121.2, 121.8) * (1 - span(t, 124, 124.6))) }}>Imagery Esri. Buildings © OpenStreetMap contributors.</div>
      </AbsoluteFill>
      <Audio src={staticFile("audio/mix.wav")} />
    </AbsoluteFill>
  );
};
