// The film's own score generator (motion-film/src/score.html), shaped by this cut's timeline. node tools/score.mjs -> public/audio/score.wav
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = path.resolve(import.meta.dirname, "..");
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await b.newPage();
await p.goto(`file://${here}/../motion-film/src/score.html`);
const r = await p.evaluate((tl) => window.renderScore(tl), JSON.parse(fs.readFileSync(`${here}/tools/score-timeline.json`, "utf8")));
const pcm = Buffer.from(r.b64, "base64"), h = Buffer.alloc(44);
h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
h.writeUInt32LE(r.sr, 24); h.writeUInt32LE(r.sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
fs.writeFileSync(`${here}/public/audio/score.wav`, Buffer.concat([h, pcm]));
await b.close();
