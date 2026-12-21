// Builds levels.json: the note levels for a folder of songs, made with the
// game's own code in a headless browser. Only notes are written, never audio.
// Usage: node tools/build-levels.mjs <folder of songs> <url of the game, served locally>
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'fs'; import path from 'path';
const [dir, url = 'http://localhost:8099/index.html'] = process.argv.slice(2);
const files = fs.readdirSync(dir).filter(f => /\.(mp3|m4a|wav|flac|aac)$/i.test(f)).map(f => path.join(dir, f));
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const p = await b.newPage();
await p.goto(url);
await p.evaluate(() => localStorage.clear());
await p.reload(); await p.waitForTimeout(500);
await p.setInputFiles('#fileIn', files);
await p.waitForFunction(n => window.__ll.songs.length === n && window.__ll.songs.every(s => s.lv || s.err), files.length, { timeout: 30 * 60000, polling: 1000 });
const out = await p.evaluate(async () => {
  const { songs, idb, packLevel } = window.__ll, list = [];
  for (const s of songs) {
    if (s.err) continue;
    const l = await idb.get('l:' + s.id); delete l.lv;
    list.push({ id: s.id, file: s.file, size: s.size, title: s.title, artist: s.artist, album: s.album, bpm: s.bpm, dur: s.dur, level: packLevel(l) });
  }
  return { lv: songs[0] ? 1 : 0, songs: list };
});
out.lv = await p.evaluate(() => window.__ll.LV);
fs.writeFileSync('levels.json', JSON.stringify(out));
console.log(out.songs.length, 'levels;', (fs.statSync('levels.json').size / 1e6).toFixed(2), 'MB');
await b.close();
