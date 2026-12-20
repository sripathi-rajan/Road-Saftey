import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const FF = process.env.FFMPEG;
const { total, narration } = JSON.parse(fs.readFileSync('narration.json', 'utf8'));
const totalMs = Math.ceil(total * 1000);

// 1) video: trim + 1.5x speed, concat
const vArgs = [
  '-y',
  '-ss', '1.0', '-i', 'clips/clip0.webm',
  '-i', 'clips/clip2.webm',
  '-ss', '0.5', '-i', 'clips/clip3.webm',
  '-ss', '0.5', '-i', 'clips/clip4.webm',
  '-filter_complex',
  '[0:v]setpts=PTS/1.5[v0];[1:v]setpts=PTS/1.5[v1];[2:v]setpts=PTS/1.5[v2];[3:v]setpts=PTS/1.5[v3];[v0][v1][v2][v3]concat=n=4:v=1:a=0[v]',
  '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-r', '30',
  'video.mp4',
];
console.log('muxing video…');
execFileSync(FF, vArgs, { stdio: 'inherit' });

// 2) narration track
const args = ['-y', '-f', 'lavfi', '-t', String(total + 1), '-i', 'anullsrc=r=44100:cl=mono'];
narration.forEach((n, i) => args.push('-i', `tts_${i}.wav`));
const parts = [];
narration.forEach((n, i) => {
  const ms = Math.round(n.t * 1000);
  parts.push(`[${i + 1}:a]aresample=44100,adelay=${ms}|${ms}[a${i}]`);
});
const labels = narration.map((_, i) => `[a${i}]`).join('');
parts.push(`[0:a]${labels}amix=inputs=${narration.length + 1}:normalize=0,atrim=0:${total.toFixed(2)}[out]`);
args.push('-filter_complex', parts.join(';'), '-map', '[out]', '-c:a', 'pcm_s16le', 'narration.wav');
console.log('mixing narration…');
execFileSync(FF, args, { stdio: 'inherit' });

// 3) final mux
console.log('final mux…');
execFileSync(FF, ['-y', '-i', 'video.mp4', '-i', 'narration.wav', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-shortest', 'safedrive-demo.mp4'], { stdio: 'inherit' });
console.log('DONE → safedrive-demo.mp4');
