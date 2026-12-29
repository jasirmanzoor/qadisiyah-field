// node render.mjs still 45,90,... [scale]   -> out/f<frame>.jpg     (quick look)
// node render.mjs film [samples] [workers]  -> out/orb-poc.mp4      (default 4 shutter samples)
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition, openBrowser } from "@remotion/renderer";
import path from "node:path";
const [mode = "film", arg, arg2] = process.argv.slice(2);
const browserExecutable = process.env.CHROME ?? undefined;
const chromiumOptions = { gl: "swangle" };
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const inputProps = { samples: mode === "film" ? Number(arg ?? 4) : 1 };
const base = { serveUrl, inputProps, browserExecutable, chromiumOptions, chromeMode: "chrome-for-testing", timeoutInMilliseconds: 180000 };
const composition = await selectComposition({ ...base, id: "orb" });
if (mode === "still") {
  const puppeteerInstance = await openBrowser("chrome", { browserExecutable, chromiumOptions, chromeMode: "chrome-for-testing" });
  for (const f of arg.split(",").map(Number)) await renderStill({ ...base, puppeteerInstance, composition, frame: f, output: `out/f${f}.jpg`, imageFormat: "jpeg", jpegQuality: 88, scale: Number(arg2 ?? 1) });
  await puppeteerInstance.close({ silent: true });
} else {
  let last = -1;
  await renderMedia({ ...base, composition, codec: "h264", crf: 15, pixelFormat: "yuv420p", colorSpace: "bt709", audioCodec: "aac", audioBitrate: "256k", imageFormat: "jpeg", jpegQuality: 97, concurrency: Number(arg2 ?? 3), outputLocation: "out/orb-poc.mp4",
    onProgress: ({ progress }) => { const p = Math.floor(progress * 20); if (p !== last) { last = p; console.log(new Date().toISOString().slice(11, 19), `${p * 5}%`); } } });
}
process.exit(0);
