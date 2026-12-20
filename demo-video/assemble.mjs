import fs from 'node:fs';

const SPEED = 1.5;
// [clipIndex, trimHeadSec]
const SEGMENTS = [
  { clip: 0, trim: 1.0 },
  { clip: 2, trim: 0.0 },
  { clip: 3, trim: 0.5 },
  { clip: 4, trim: 0.5 },
];
const CLIP_DUR = { 0: 29.8, 1: 13.6, 2: 32.0, 3: 15.04, 4: 10.44 };

const data = JSON.parse(fs.readFileSync('beats.json', 'utf8'));

const segStart = [];
let acc = 0;
for (const s of SEGMENTS) {
  segStart.push(acc);
  acc += (CLIP_DUR[s.clip] - s.trim) / SPEED;
}
const total = acc;

const narration = [];
for (const b of data.beats) {
  const segIdx = SEGMENTS.findIndex(s => s.clip === b.clip);
  if (segIdx < 0) continue;
  const s = SEGMENTS[segIdx];
  const t = segStart[segIdx] + (b.t - s.trim) / SPEED;
  if (t < 0 || t > total) continue;
  narration.push({ t, text: b.text });
}

fs.writeFileSync('narration.json', JSON.stringify({ total, narration }, null, 2));
console.log('total', total.toFixed(2), 's,', narration.length, 'narration lines');
for (const n of narration) console.log(n.t.toFixed(2), n.text.slice(0, 70));
