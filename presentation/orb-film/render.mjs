// node render.mjs still 45,90,... [scale]        -> out/f<frame>.jpg   (quick look)
// node render.mjs film [workers] [from-to,...]   -> out/frames/*.jpg, checked, then out/orb-poc.mp4
// Every worker has a browser of its own: several tabs sharing one software GPU scramble each other's tiles.
import { bundle } from "@remotion/bundler";
import { openBrowser, renderFrames, renderStill, selectComposition } from "@remotion/renderer";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readdirSync, renameSync } from "node:fs";
import path from "node:path";
const [mode = "film", arg, arg2, arg3] = process.argv.slice(2);
const browserExecutable = process.env.CHROME ?? undefined;
const base = { browserExecutable, chromiumOptions: { gl: "swangle" }, chromeMode: "chrome-for-testing", timeoutInMilliseconds: 180000 };
const TOTAL = 600;
const FRAMES = "out/frames";
const name = (f) => `${FRAMES}/${String(f).padStart(4, "0")}.jpg`;

if (mode === "still") {
  const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
  const inputProps = { shutter: false };
  const composition = await selectComposition({ ...base, serveUrl, inputProps, id: "orb" });
  const puppeteerInstance = await openBrowser("chrome", base);
  for (const f of arg.split(",").map(Number)) await renderStill({ ...base, serveUrl, inputProps, puppeteerInstance, composition, frame: f, output: `out/f${f}.jpg`, imageFormat: "jpeg", jpegQuality: 88, scale: Number(arg2 ?? 1) });
  await puppeteerInstance.close({ silent: true });
} else if (mode === "worker") {
  // worker <serveUrl> <from-to,...>
  const inputProps = { shutter: true };
  const composition = await selectComposition({ ...base, serveUrl: arg, inputProps, id: "orb" });
  for (const range of arg2.split(",")) {
    const [from, to] = range.split("-").map(Number);
    const outputDir = path.resolve(`out/tmp-${process.pid}`);
    mkdirSync(outputDir, { recursive: true });
    const t0 = Date.now();
    await renderFrames({ ...base, serveUrl: arg, inputProps, composition, frameRange: [from, to ?? from], concurrency: 1, imageFormat: "jpeg", jpegQuality: 97, outputDir, muted: true, onStart: () => {}, onFrameUpdate: () => {} });
    for (const f of readdirSync(outputDir)) renameSync(`${outputDir}/${f}`, name(Number(f.match(/(\d+)\.jpe?g$/)[1])));
    console.log(range, `${((Date.now() - t0) / 1000 / ((to ?? from) - from + 1)).toFixed(2)} s/frame`);
  }
} else {
  mkdirSync(FRAMES, { recursive: true });
  const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
  const n = Number(arg ?? 3);
  // Short blocks, dealt round-robin, so slow stretches are shared out and finished work is kept.
  const blocks = arg2 ? arg2.split(",") : Array.from({ length: TOTAL / 20 }, (_, i) => `${i * 20}-${i * 20 + 19}`);
  const run = (list) => new Promise((ok, no) => list.length ? spawn(process.execPath, ["render.mjs", "worker", serveUrl, list.join(",")], { stdio: ["ignore", "inherit", "ignore"] }).on("exit", (c) => (c ? no(new Error(`worker exit ${c}`)) : ok())) : ok());
  await Promise.all(Array.from({ length: n }, (_, w) => run(blocks.filter((_, i) => i % n === w))));
  if (arg3 !== "frames-only") {
    execFileSync("python3", ["tools/check_frames.py", FRAMES, String(TOTAL)], { stdio: "inherit" });
    execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", `${FRAMES}/%04d.jpg`, "-i", "public/audio/mix.wav", "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-maxrate", "24M", "-bufsize", "48M", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-c:a", "aac", "-b:a", "256k", "-t", "20", "-movflags", "+faststart", "out/orb-poc.mp4"], { stdio: "inherit" });
  }
}
process.exit(0);
