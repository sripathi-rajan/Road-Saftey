import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const EXE = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = 'http://localhost:3000';
const OUT = path.resolve('clips');
const BEATS = path.resolve('beats.json');
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f));

const beats = [];
const clipFiles = [];
let clipIndex = -1;
let clipStart = 0;

function captionCSS() {
  return `
    #cc-subtitles{position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:2147483647;
      max-width:92%;padding:8px 14px;border-radius:12px;background:rgba(0,0,0,.78);color:#fff;
      font:600 14px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none;opacity:0;transition:opacity .25s}
    #cc-subtitles.show{opacity:1}`;
}

async function injectCC(page) {
  await page.addStyleTag({ content: captionCSS() });
  await page.evaluate(() => {
    if (document.getElementById('cc-subtitles')) return;
    const d = document.createElement('div');
    d.id = 'cc-subtitles';
    document.body.appendChild(d);
  });
}

async function beat(page, text, ms) {
  const t = Date.now();
  await page.evaluate(t2 => {
    const d = document.getElementById('cc-subtitles');
    if (d) { d.textContent = t2; d.classList.add('show'); }
  }, text);
  beats.push({ clip: clipIndex, t: (t - clipStart) / 1000, text });
  await page.waitForTimeout(ms);
}

async function hideCC(page) {
  await page.evaluate(() => document.getElementById('cc-subtitles')?.classList.remove('show'));
}

async function newClipPage(context) {
  clipIndex += 1;
  clipStart = Date.now();
  const page = await context.newPage();
  page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 200)));
  return page;
}

async function closeClip(page) {
  const video = page.video();
  await page.close();
  if (video) {
    try {
      const p = await video.path();
      const dest = path.join(OUT, `clip${clipIndex}.webm`);
      fs.copyFileSync(p, dest);
      clipFiles.push(dest);
    } catch (e) { console.log('video save failed', e); }
  }
}

// Open+close a page WITHOUT keeping its video (warmup / reset / probes).
async function tempPage(context, fn) {
  const page = await context.newPage();
  try { await fn(page); } catch (e) { console.log('tempPage error', String(e).slice(0, 160)); }
  const video = page.video();
  await page.close();
  if (video) { try { fs.unlinkSync(await video.path()); } catch {} }
}

const browser = await chromium.launch({ executablePath: EXE, headless: true });
const context = await browser.newContext({
  viewport: { width: 480, height: 860 },
  recordVideo: { dir: OUT, size: { width: 480, height: 860 } },
  geolocation: { latitude: 9.928, longitude: 78.115 },
  permissions: ['geolocation'],
});

/* ---------------- warmup: compile routes (videos discarded) --------------- */
for (const p of ['user?debug=1', 'ambulance', 'hospital', 'control']) {
  await tempPage(context, async w => {
    await w.goto(`${BASE}/${p}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await w.waitForTimeout(5000);
  });
}

/* ---------------- reset demo data + seed sessions ------------------------- */
await tempPage(context, async page => {
  await page.goto(`${BASE}/user`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { Object.keys(localStorage).forEach(k => localStorage.removeItem(k)); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    localStorage.setItem('setu112_user_session', JSON.stringify({ accountId: 'u1' }));
    localStorage.setItem('setu112_ambulance_session', JSON.stringify({ accountId: 'd1' }));
    localStorage.setItem('setu112_control_session', JSON.stringify({ accountId: 'ad1' }));
  });
});

/* ================= CLIP 0 — USER APP ================= */
{
  const page = await newClipPage(context);
  await page.goto(`${BASE}/user?debug=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await injectCC(page);
  await beat(page, 'SafeDrive — road safety, simplified', 3000);
  await beat(page, 'Crash detection is always armed while you drive', 3200);
  await page.mouse.wheel(0, 500);
  await beat(page, 'If a crash is detected, it is auto-notified to the department', 3400);
  await page.mouse.wheel(0, -500);
  await beat(page, 'Witnessed an accident? Report it with a photo — control verifies, then dispatches', 3000);
  await page.getByRole('button', { name: /Simulate crash/ }).first().click().catch(() => {});
  await beat(page, 'Crash detected — cancel window running…', 4200);
  await beat(page, 'Window expires → SOS sent automatically, ambulance dispatched', 6200);
  await page.waitForTimeout(1200);
  await hideCC(page);
  await closeClip(page);
}

/* ================= CLIP 1 — CONTROL ROOM ================= */
{
  const page = await newClipPage(context);
  await page.goto(`${BASE}/control`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4500);
  await injectCC(page);
  await beat(page, 'Control room — every incident, every step', 3000);
  await beat(page, 'Crash report → verified instantly → nearest ambulances offered; first to accept wins', 4600);
  await hideCC(page);
  await closeClip(page);
}

/* ================= CLIP 2 — AMBULANCE ================= */
{
  const page = await newClipPage(context);
  await page.goto(`${BASE}/ambulance`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await injectCC(page);
  const slider = page.locator('[role="slider"]').first();
  try {
    await slider.waitFor({ state: 'visible', timeout: 30000 });
    await beat(page, 'CRASH ALERT — like a ride request, nearest units first', 2800);
    await beat(page, 'Slide to accept — first driver to accept gets the case', 2400);
    await slider.press('Enter');
    await page.waitForTimeout(1800);
    await beat(page, 'Assigned! Route shows estimated time to scene → hospital, and traffic condition', 4000);
  } catch {
    await beat(page, 'Ambulance console — dispatch, routing and patient care report', 3500);
  }
  await page.getByRole('button', { name: 'On Scene' }).first().click().catch(() => {});
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: 'Care report' }).first().click().catch(() => {});
  await page.waitForTimeout(1200);
  await beat(page, 'On scene — crew fills a one-tap Patient Care Report in under a minute', 3200);
  const nameInput = page.locator('input[placeholder="Unknown"]').first();
  if (await nameInput.count()) await nameInput.fill('Ravi Kumar');
  const numInputs = page.locator('input[inputmode="numeric"]');
  if (await numInputs.count() > 0) await numInputs.nth(0).fill('110');
  if (await numInputs.count() > 1) await numInputs.nth(1).fill('90');
  const sendBtn = page.getByRole('button', { name: /Send report to hospital|Send update/ }).first();
  if (await sendBtn.count()) await sendBtn.click().catch(() => {});
  await beat(page, 'One tap — report goes straight to the hospital; ETA and prep checklist update instantly', 4000);
  await page.getByRole('button', { name: 'Route', exact: true }).first().click().catch(() => {});
  await page.waitForTimeout(1000);
  const selBtn = page.getByRole('button', { name: 'Select hospital' }).first();
  if (await selBtn.count()) { await selBtn.click().catch(() => {}); await page.waitForTimeout(800); }
  const enroute = page.getByRole('button', { name: /Picked Up — En Route|En Route/ }).first();
  if (await enroute.count()) { await enroute.click().catch(() => {}); await page.waitForTimeout(600); }
  const arrived = page.getByRole('button', { name: 'Arrived at ER' }).first();
  if (await arrived.count()) { await arrived.click().catch(() => {}); }
  await beat(page, 'Hospital prepares before arrival — crew confirms arrival at ER', 3400);
  await hideCC(page);
  await closeClip(page);
}

/* ---- which hospital received the case? ---- */
let hospNum = 2;
await tempPage(context, async page => {
  await page.goto(`${BASE}/user`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  const info = await page.evaluate(() => {
    const get = k => { try { return JSON.parse(localStorage.getItem('setu112_' + k) || 'null'); } catch { return null; } };
    const cases = get('cases') || [];
    const incidents = get('incidents') || [];
    // newest case with a hospital assigned
    const sorted = [...cases].sort((a, b) => Date.parse(b.created_at ?? '') - Date.parse(a.created_at ?? ''));
    const c = sorted.find(x => x.hospital_id);
    if (c) return { hospital_id: c.hospital_id };
    const inc = [...incidents].sort((a, b) => Date.parse(b.created_at ?? '') - Date.parse(a.created_at ?? '')).find(i => i.assigned_hospital_id);
    return inc ? { hospital_id: inc.assigned_hospital_id } : null;
  });
  if (info?.hospital_id) {
    const m = String(info.hospital_id).match(/(\d+)/);
    if (m) hospNum = Number(m[1]);
  }
  console.log('case hospital:', info?.hospital_id ?? 'none', '→ s' + hospNum);
});

/* ================= CLIP 3 — HOSPITAL ================= */
{
  const page = await newClipPage(context);
  await page.addInitScript(n => {
    try { localStorage.setItem('setu112_hospital_session', JSON.stringify({ accountId: 's' + n, staffRole: 'doctor' })); } catch {}
  }, hospNum);
  await page.goto(`${BASE}/hospital`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  await injectCC(page);
  await beat(page, 'Hospital portal — information only: who is coming, care report, ETA, what to prepare', 4400);
  await page.mouse.wheel(0, 500);
  await beat(page, 'Care report, vitals, requested resources and preparation checklist — visible the moment the crew sends it', 4400);
  await hideCC(page);
  await closeClip(page);
}

/* ================= CLIP 4 — CONTROL (wrap-up) ================= */
{
  const page = await newClipPage(context);
  await page.goto(`${BASE}/control`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4500);
  await injectCC(page);
  await beat(page, 'Control room tracks the full timeline — report, dispatch, care, hospital', 4000);
  await hideCC(page);
  await closeClip(page);
}

await browser.close();
fs.writeFileSync(BEATS, JSON.stringify({ beats, clips: clipFiles }, null, 2));
console.log('done. clips:', clipFiles);
