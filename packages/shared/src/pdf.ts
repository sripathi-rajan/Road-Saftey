// Client-side PDF generation (pdf-lib). Used for accident records and scheme packets.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { SchemeEligibility } from './schemes';
import type { PacketStatus } from './types';

function safeText(s: string): string {
  return s
    .replace(/₹/g, 'Rs. ')
    .replace(/→/g, '->')
    .replace(/[—–]/g, '-')
    .replace(/·/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x00-\xFF]/g, '?');
}

export interface PdfSection { heading: string; lines: string[] }
export interface PdfDocInput {
  title: string;
  subtitle?: string;
  sections: PdfSection[];
  footer?: string;
  generatedAt?: string;
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 48;

export async function buildPdf(input: PdfDocInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(safeText(input.title));
  doc.setProducer('SafeDrive');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const red = rgb(0.86, 0.15, 0.15);
  const ink = rgb(0.1, 0.1, 0.1);
  const muted = rgb(0.45, 0.45, 0.45);
  const rule = rgb(0.86, 0.87, 0.88);
  const maxW = PAGE_W - MARGIN * 2;

  let page: PDFPage = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const wrap = (text: string, size: number, f: PDFFont, width: number): string[] => {
    const words = safeText(text).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(test, size) > width && line) { lines.push(line); line = w; }
      else line = test;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  };

  const ensure = (space: number) => {
    if (y - space < MARGIN + 24) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      y = PAGE_H - MARGIN;
    }
  };

  // Header
  page.drawRectangle({ x: MARGIN, y: y - 3, width: 4, height: 12, color: red });
  page.drawText('SafeDrive', { x: MARGIN + 10, y: y, size: 10, font: bold, color: red });
  const stamp = safeText(`Generated ${input.generatedAt ?? new Date().toLocaleString()}`);
  page.drawText(stamp, { x: PAGE_W - MARGIN - font.widthOfTextAtSize(stamp, 8), y: y + 1, size: 8, font, color: muted });
  y -= 30;

  page.drawText(safeText(input.title), { x: MARGIN, y, size: 20, font: bold, color: ink });
  y -= 20;
  if (input.subtitle) {
    for (const l of wrap(input.subtitle, 10, font, maxW)) {
      page.drawText(l, { x: MARGIN, y, size: 10, font, color: muted });
      y -= 14;
    }
  }
  y -= 6;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 1, color: rule });
  y -= 20;

  for (const sec of input.sections) {
    ensure(34);
    page.drawText(safeText(sec.heading.toUpperCase()), { x: MARGIN, y, size: 9, font: bold, color: red });
    y -= 16;
    for (const raw of sec.lines) {
      const lines = wrap(raw, 10.5, font, maxW);
      for (const l of lines) {
        ensure(16);
        page.drawText(l, { x: MARGIN, y, size: 10.5, font, color: ink });
        y -= 15;
      }
    }
    y -= 12;
  }

  // Footers
  const footer = safeText(input.footer ?? 'SafeDrive demo document - generated client-side in sandbox mode. Not a legal or government record.');
  const pages = doc.getPages();
  pages.forEach((pg, i) => {
    pg.drawLine({ start: { x: MARGIN, y: 38 }, end: { x: PAGE_W - MARGIN, y: 38 }, thickness: 0.5, color: rule });
    pg.drawText(footer, { x: MARGIN, y: 26, size: 7.5, font, color: muted });
    const pn = `${i + 1} / ${pages.length}`;
    pg.drawText(pn, { x: PAGE_W - MARGIN - font.widthOfTextAtSize(pn, 7.5), y: 26, size: 7.5, font, color: muted });
  });

  return doc.save();
}

export function downloadPdf(filename: string, bytes: Uint8Array) {
  if (typeof window === 'undefined') return;
  const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ------------------------------------------------ Accident record PDF */

export interface AccidentRecordPdfData {
  caseId: string;
  incidentId: string;
  hospitalName: string;
  record: {
    auto_data?: Record<string, any>;
    mechanism?: string | null; injuries?: string | null; brought_by?: string | null;
    police_informed?: boolean | null; notes?: string | null;
    witnesses?: { name?: string; phone?: string; statement?: string }[];
    locked?: boolean; addenda?: { text?: string; by?: string; at?: string }[];
  };
  patientName?: string | null;
  generatedAt?: string;
}

export function buildAccidentRecordPdf(data: AccidentRecordPdfData): Promise<Uint8Array> {
  const auto = data.record.auto_data ?? {};
  const tri = auto.triage ?? {};
  const mist = auto.mist ?? {};
  const tel = auto.telemetry ?? {};
  const veh = auto.vehicle ?? {};
  const sections: PdfSection[] = [
    {
      heading: 'Incident',
      lines: [
        `Case: ${data.caseId}    Incident: ${data.incidentId}`,
        `Hospital: ${data.hospitalName}`,
        `Crash time: ${auto.crash_time ? new Date(auto.crash_time).toLocaleString() : 'n/a'}`,
        `Location: ${auto.lat ?? 'n/a'}, ${auto.lng ?? 'n/a'}    Source: ${auto.source ?? 'n/a'}`,
        `Severity: ${auto.severity ?? 'n/a'}    Shock index: ${auto.shock_index ?? 'n/a'}`,
      ],
    },
    {
      heading: 'Patient & vehicle',
      lines: [
        `Patient: ${data.patientName ?? auto.patient_name ?? 'Unknown'}    Blood group: ${auto.blood_group ?? 'n/a'}    Aadhaar last 4: ${auto.aadhaar_last4 ?? 'n/a'}`,
        `Vehicle: ${[veh.number, veh.make_model].filter(Boolean).join(' / ') || 'n/a'}`,
      ],
    },
    {
      heading: 'Crash telemetry (sensor)',
      lines: [
        `Peak g: ${tel.peak_g ?? 'n/a'}    Rotation delta: ${tel.rotation_delta ?? 'n/a'} rad    Speed: ${tel.speed_before ?? 'n/a'} -> ${tel.speed_after ?? 'n/a'} km/h`,
      ],
    },
    {
      heading: 'Triage & pre-hospital care',
      lines: [
        `AVPU: ${tri.avpu ?? 'n/a'}    Airway: ${tri.airway ?? 'n/a'}    Bleeding: ${tri.bleeding ?? 'n/a'}`,
        `HR: ${tri.hr ?? 'n/a'}    SBP: ${tri.sbp ?? 'n/a'}    SpO2: ${tri.spo2 ?? 'n/a'}`,
        `Mechanism: ${mist.mechanism ?? 'n/a'}    Injuries: ${mist.injuries ?? 'n/a'}`,
        `Signs: ${mist.signs ?? 'n/a'}    Treatment: ${mist.treatment ?? 'n/a'}`,
      ],
    },
    {
      heading: 'Hospital accident record',
      lines: [
        `Mechanism: ${data.record.mechanism || 'n/a'}`,
        `Injuries: ${data.record.injuries || 'n/a'}`,
        `Brought by: ${data.record.brought_by || 'n/a'}`,
        `Police informed: ${data.record.police_informed == null ? 'n/a' : data.record.police_informed ? 'Yes' : 'No'}`,
        `Notes: ${data.record.notes || 'n/a'}`,
        `Status: ${data.record.locked ? 'Locked (signed off)' : 'Open for edits'}`,
      ],
    },
  ];
  const witnesses = data.record.witnesses ?? [];
  if (witnesses.length) {
    sections.push({
      heading: 'Witnesses',
      lines: witnesses.map((w, i) => `${i + 1}. ${w.name || 'Unnamed'}${w.phone ? ` (${w.phone})` : ''} - ${w.statement || 'No statement'}`),
    });
  }
  const addenda = data.record.addenda ?? [];
  if (addenda.length) {
    sections.push({
      heading: 'Addenda (after lock)',
      lines: addenda.map(a => `[${a.at ? new Date(a.at).toLocaleString() : 'n/a'} - ${a.by ?? 'staff'}] ${a.text ?? ''}`),
    });
  }
  return buildPdf({
    title: 'Accident Record',
    subtitle: `${data.patientName ?? auto.patient_name ?? 'Unknown patient'} · ${data.hospitalName}`,
    sections,
    footer: 'SafeDrive accident record - sandbox demo document. Not a legal or government record.',
    generatedAt: data.generatedAt,
  });
}

/* -------------------------------------------------- Scheme packet PDF */

export interface SchemePacketPdfData {
  incidentId: string;
  hospitalName: string;
  patientName?: string | null;
  eligibility: SchemeEligibility[];
  packetStatuses?: Record<string, PacketStatus>;
  snapshot?: Record<string, any> | null;
  generatedAt?: string;
}

export function buildSchemePacketPdf(data: SchemePacketPdfData): Promise<Uint8Array> {
  const snap = data.snapshot ?? {};
  const vi = snap.vehicle_insurance ?? {};
  const hi = snap.health_insurance ?? {};
  const veh = snap.vehicle ?? {};
  const statusLabel: Record<SchemeEligibility['status'], string> = {
    eligible: 'ELIGIBLE', not_eligible: 'NOT ELIGIBLE', needs_info: 'NEEDS INFO',
  };
  const sections: PdfSection[] = [
    {
      heading: 'Scheme eligibility (sandbox evaluation)',
      lines: data.eligibility.map(e => `${e.scheme}: ${statusLabel[e.status]} - ${e.status === 'eligible' ? e.note : e.reason}`),
    },
    {
      heading: 'Packet status',
      lines: data.eligibility.map(e => `${e.scheme}: ${(data.packetStatuses?.[e.scheme] ?? 'draft').toUpperCase()}`),
    },
    {
      heading: 'Patient & insurance snapshot',
      lines: [
        `Patient: ${data.patientName ?? snap.full_name ?? 'Unknown'}    Blood group: ${snap.blood_group ?? 'n/a'}    Aadhaar last 4: ${snap.aadhaar_last4 ?? 'n/a'}`,
        `Vehicle: ${[veh.number, veh.make_model].filter(Boolean).join(' / ') || 'n/a'}`,
        `Motor insurance: ${[vi.provider, vi.policy_no, vi.expiry].filter(Boolean).join(' / ') || 'n/a'}`,
        `Health insurance: ${[hi.provider, hi.policy_no, hi.sum_insured].filter(Boolean).join(' / ') || 'n/a'}`,
      ],
    },
    {
      heading: 'Declaration',
      lines: [
        'Evaluated against mock government APIs in sandbox mode. Figures and eligibility are demo-only and are not a guarantee of sanction.',
        `Incident: ${data.incidentId}    Hospital: ${data.hospitalName}`,
      ],
    },
  ];
  return buildPdf({
    title: 'Scheme Packet',
    subtitle: `${data.patientName ?? snap.full_name ?? 'Unknown patient'} · ${data.hospitalName}`,
    sections,
    footer: 'SafeDrive scheme packet - sandbox demo document. Evaluated against mock government APIs.',
    generatedAt: data.generatedAt,
  });
}
